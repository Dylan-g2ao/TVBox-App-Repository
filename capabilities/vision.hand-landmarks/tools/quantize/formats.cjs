'use strict';

// Small readers/writers for the pinned two-entry MediaPipe bundle and the static
// TFLite v3 tables used by its landmark graph. No Python or flatc installation.
const assert = require('node:assert/strict');
const {crc32} = require('node:zlib');

// Offsets in an associated-file ZIP are absolute within the .tflite that owns it.
function unzip(bytes) {
    const end = bytes.lastIndexOf(Buffer.from('504b0506', 'hex'));
    assert.ok(end >= 0 && end + 22 === bytes.length, 'missing ZIP directory');
    const files = new Map();
    let cursor = bytes.readUInt32LE(end + 16);
    for (let n = bytes.readUInt16LE(end + 10); n; n--) {
        assert.equal(bytes.readUInt32LE(cursor), 0x02014b50);
        assert.equal(bytes.readUInt16LE(cursor + 10), 0, 'expected stored entries');
        const nameSize = bytes.readUInt16LE(cursor + 28);
        const name = bytes.toString('utf8', cursor + 46, cursor + 46 + nameSize);
        const local = bytes.readUInt32LE(cursor + 42);
        assert.equal(bytes.readUInt32LE(local), 0x04034b50);
        const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
        const size = bytes.readUInt32LE(cursor + 24);
        const data = bytes.subarray(start, start + size);
        assert.equal(data.length, size);
        assert.equal(crc32(data), bytes.readUInt32LE(cursor + 16));
        assert.ok(!files.has(name));
        files.set(name, data);
        cursor += 46 + nameSize + bytes.readUInt16LE(cursor + 30) + bytes.readUInt16LE(cursor + 32);
    }
    return files;
}

function zip(entries, prefix = Buffer.alloc(0), alignment = 1) {
    const local = [prefix], central = [], offsets = new Map();
    let cursor = prefix.length;
    for (const [name, data] of entries) {
        const filename = Buffer.from(name);
        // Match the original .task alignment by padding before the local header.
        const pad = (alignment - (cursor + 30 + filename.length) % alignment) % alignment;
        local.push(Buffer.alloc(pad));
        cursor += pad;
        const header = Buffer.alloc(30);
        header.writeUInt32LE(0x04034b50);
        header.writeUInt16LE(20, 4);
        header.writeUInt16LE(33, 12); // Fixed ZIP date, independent of local timezone.
        header.writeUInt32LE(crc32(data), 14);
        header.writeUInt32LE(data.length, 18);
        header.writeUInt32LE(data.length, 22);
        header.writeUInt16LE(filename.length, 26);
        const record = Buffer.alloc(46);
        record.writeUInt32LE(0x02014b50);
        record.writeUInt16LE(0x0314, 4);
        header.copy(record, 6, 4);
        record.writeUInt32LE(0x81800000, 38);
        record.writeUInt32LE(cursor, 42);
        central.push(record, filename);
        local.push(header, filename, data);
        cursor += header.length + filename.length;
        offsets.set(name, cursor);
        cursor += data.length;
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50);
    end.writeUInt16LE(offsets.size, 8);
    end.writeUInt16LE(offsets.size, 10);
    end.writeUInt32LE(central.reduce((s, x) => s + x.length, 0), 12);
    end.writeUInt32LE(cursor, 16);
    return {data: Buffer.concat([...local, ...central, end]), offsets};
}

function parse(data) {
    assert.equal(data.toString('ascii', 4, 8), 'TFL3');
    const i = p => data.readInt32LE(p);
    const s = p => data.readUInt16LE(p);
    const byte = p => data[p];
    const ref = p => p + i(p);
    function val(t, n, get = i, otherwise = 0) {
        const vt = t - i(t);
        const slot = 4 + n * 2;
        const offset = slot < s(vt) ? s(vt + slot) : 0;
        return offset ? get(t + offset) : otherwise;
    }
    function vector(t, n, get = i, size = 4) {
        const start = val(t, n, ref);
        return start ? Array.from({length: i(start)}, (_, j) => get(start + 4 + j * size)) : [];
    }
    function bytes(t, n) {
        const start = val(t, n, ref);
        return start ? data.subarray(start + 4, start + 4 + i(start)) : Buffer.alloc(0);
    }
    const root = ref(0);
    assert.equal(val(root, 0), 3);
    const graphs = vector(root, 2, ref);
    assert.equal(graphs.length, 1);
    const graph = graphs[0];
    const codes = vector(root, 1, ref).map(t => val(t, 3) || val(t, 0, byte));
    const buffers = vector(root, 4, ref).map(t => bytes(t, 0));
    const tensors = vector(graph, 0, ref).map((t, id) => {
        const buffer = val(t, 2);
        const q = val(t, 4, ref);
        return {
            id, type: val(t, 1, byte), dims: vector(t, 0), buffer, data: buffers[buffer],
            name: bytes(t, 3).toString(),
            scale: q ? vector(q, 2, p => data.readFloatLE(p))[0] : undefined,
            zero: q ? vector(q, 3, p => Number(data.readBigInt64LE(p)), 8)[0] : undefined,
        };
    });
    const ops = vector(graph, 3, ref).map(t => ({
        code: codes[val(t, 0)], inputs: vector(t, 1), outputs: vector(t, 2),
        tag: val(t, 3, byte), opt: val(t, 4, ref),
    }));
    const metadata = vector(root, 6, ref).map(t => [bytes(t, 0).toString(), val(t, 1)]);
    return {
        buffers, tensors, ops, inputs: vector(graph, 1), outputs: vector(graph, 2), val, byte,
        name: bytes(graph, 4).toString(), description: bytes(root, 3).toString(),
        metadata, extra: vector(root, 5), files: unzip(data),
    };
}

// A table is an ordered list of 32-bit scalar slots, omitted fields (null),
// or callbacks producing a forward offset. Byte enums use the low byte.
function flatbuffer() {
    const buf = Buffer.alloc(8 << 20);
    let pos = 8;
    buf.write('TFL3', 4);
    function pad(multiple, add = 0) {
        pos += (multiple - (pos + add) % multiple) % multiple;
    }
    function references(start, fields) {
        fields.forEach((x, i) => {
            const loc = start + i * 4;
            if (typeof x === 'function') buf.writeUInt32LE(x() - loc, loc);
            else if (x != null) buf.writeInt32LE(x, loc);
        });
    }
    const table = fields => () => {
        pad(2);
        const vt = pos;
        const size = 4 + 2 * fields.length;
        buf.writeUInt16LE(size, vt);
        buf.writeUInt16LE(4 + 4 * fields.length, vt + 2);
        fields.forEach((field, i) => {
            if (field != null) buf.writeUInt16LE(4 + 4 * i, vt + 4 + 2 * i);
        });
        pos += size;
        pad(4);
        const start = pos;
        buf.writeInt32LE(start - vt, pos);
        pos += 4 + 4 * fields.length;
        references(start + 4, fields);
        return start;
    };
    const vector = elements => () => {
        pad(4);
        const start = pos;
        buf.writeUInt32LE(elements.length, pos);
        pos += 4 + elements.length * 4;
        references(start + 4, elements);
        return start;
    };
    const array = (data, align, length, nul, record) => () => {
        pad(align, 4);
        const start = pos;
        buf.writeUInt32LE(length, pos);
        pos += 4;
        if (record) record(pos);
        assert.equal(data.copy(buf, pos), data.length);
        pos += data.length + (nul ? 1 : 0);
        return start;
    };
    const str = text => array(Buffer.from(text), 4, Buffer.byteLength(text), true);
    const bytes = (b, record) => array(b, 16, b.length, false, record);
    const quant = (scale, zp) => {
        const f = Buffer.alloc(4), z = Buffer.alloc(8);
        f.writeFloatLE(scale);
        z.writeBigInt64LE(BigInt(zp));
        return table([null, null, array(f, 4, 1), array(z, 8, 1)]);
    };
    function finish(root) {
        buf.writeUInt32LE(root(), 0);
        pad(16);
        return buf.subarray(0, pos);
    }
    return {table, vector, str, bytes, quant, finish};
}

module.exports = {parse, flatbuffer, unzip, zip};
