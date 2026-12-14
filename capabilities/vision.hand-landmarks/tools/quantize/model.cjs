'use strict';

const assert = require('node:assert/strict');
const {parse, flatbuffer, zip} = require('./formats.cjs');

const FLOAT = 0, INT32 = 2, UINT8 = 3;
const clamp = x => Math.min(255, Math.max(0, x));
const bits = x => {
    const bytes = Buffer.alloc(4);
    bytes.writeFloatLE(x);
    return bytes.readUInt32LE();
};

function half(bytes, offset) {
    const v = bytes.readUInt16LE(offset);
    const exponent = (v >> 10) & 31, mantissa = v & 1023;
    if (exponent === 31) throw Error('Non-finite FP16 parameter');
    return (v & 32768 ? -1 : 1) * (exponent === 0
        ? mantissa / 16777216 : (mantissa + 1024) * 2 ** (exponent - 25));
}

function activation(id, op, ranges, source) {
    if (!op) return [1 / 255, 0];
    if (op.code === 14) return [1 / 256, 0]; // Quantized LOGISTIC.
    if (op.code === 40) return [source.scale, source.zero];
    if (op.activation === 3) return [6 / 255, 0]; // Fused RELU6.
    let [lo, hi] = ranges[id];
    lo = Math.min(lo, 0) * 1.08;
    hi = Math.max(hi, 0) * 1.08;
    if (id === 161 || id === 163) {
        lo = Math.min(lo, -10);
        hi = Math.max(hi, 10);
    }
    assert.ok(Number.isFinite(hi - lo) && hi > lo, 'missing calibration for ' + id);
    const scale = Math.fround((hi - lo) / 255);
    return [scale, clamp(Math.round(-lo / scale))];
}

function affine(lo, hi) {
    assert.ok(Number.isFinite(hi - lo) && hi > lo && lo <= 0 && hi >= 0);
    const scale = Math.fround((hi - lo) / 255);
    return [scale, clamp(Math.round(-lo / scale))];
}

function palmActivation(id, op, ranges, source) {
    // Pooling, padding, reshaping and bilinear upsampling preserve quantization.
    if ([17, 34, 22, 23].includes(op.code)) return [source.scale, source.zero];
    // Both scales of each SSD head are concatenated without requantization.
    const head = [258, 274].includes(id) ? 276 : [260, 277].includes(id) ? 279 : id;
    const [lo, hi] = ranges[head];
    return affine(Math.min(0, lo) * 1.05, Math.max(0, hi) * 1.05);
}

// The pinned sources store each kernel and bias as an FP16 tensor followed by
// DEQUANTIZE. Fold those constant conversions without renumbering graph outputs.
function buildModel(source, ranges, floatIO, gains = {}, {palm = false} = {}) {
    const g = parse(source);
    const buffers = g.buffers.slice();
    const tensors = g.tensors.slice(0, palm ? 280 : 167).map(t => ({...t}));
    const operations = [], aliases = new Map(), kernels = new Map();
    const {table, vector, bytes, str, quant, finish} = flatbuffer();
    const opCodes = palm ? [3, 4, 0, 54, 17, 34, 23, 22, 2] : [3, 4, 0, 40, 9, 14];
    const range = palm ? palmActivation : activation;
    function add(op, inputIds, outputIds, options) {
        if (!opCodes.includes(op.code)) opCodes.push(op.code);
        operations.push(table([
            opCodes.indexOf(op.code), vector(inputIds), vector(outputIds),
            op.tag || null, options || null,
        ]));
    }
    function setQuant(t, [scale, zero], type = UINT8) {
        assert.ok(!t.scale && scale > 0);
        Object.assign(t, {scale: Math.fround(scale), zero, type});
    }
    function parameters(input, filter, bias, op) {
        const w = filter.data, b = bias.data;
        const depthwise = op.code === 4;
        const ratio = gains[depthwise ? op.inputs[0] : op.outputs[0]];
        const stride = w.length / b.length;
        if (ratio) {
            assert.equal(ratio.length, b.length / 2);
            assert.ok(ratio.every(x => Number.isFinite(x) && x >= 1));
        }
        // Pair neighboring Conv/DW layers. Expand the earlier output channels
        // when calibration shows headroom under RELU6, dividing the matching
        // depthwise weights by the same factor before quantization.
        function weight(index) {
            const original = half(w, index * 2);
            if (!ratio) return original;
            return Math.f16round(depthwise ? original / ratio[index % ratio.length]
                : original * ratio[Math.floor(index / stride)]);
        }
        let peak = 0;
        for (let i = 0; i < w.length / 2; i++) peak = Math.max(peak, Math.abs(weight(i)));
        setQuant(filter, [peak / 127, 128]);
        const quantized = Buffer.alloc(w.length / 2);
        for (let i = 0; i < quantized.length; i++) {
            quantized[i] = clamp(Math.round(weight(i) / filter.scale) + 128);
        }
        buffers[filter.buffer] = quantized;
        // Compact only runs that the loader can reproduce byte for byte from
        // original FP16 values. Keep interleaved depthwise weights, rounding
        // exceptions and short runs in the compressed template.
        const runs = [];
        const from = w.byteOffset - source.byteOffset;
        if (!ratio || ratio.every(x => x === 1)) {
            runs.push([0, from, quantized.length, bits(filter.scale)]);
        } else if (!depthwise) {
            let start = 0, scale;
            for (let i = 0; i <= quantized.length; i++) {
                const factor = ratio[Math.floor(i / stride)];
                const effective = factor && Math.fround(filter.scale / factor);
                const matches = effective &&
                    clamp(Math.round(half(w, 2 * i) / effective) + 128) === quantized[i];
                if (matches && effective === scale) continue;
                if (i - start >= 96) runs.push([start, from + 2 * start, i - start, bits(scale)]);
                start = matches ? i : i + 1;
                scale = effective;
            }
        }
        kernels.set(filter.buffer, runs);
        setQuant(bias, [input.scale * filter.scale, 0], INT32);
        const integers = Buffer.alloc(b.length * 2);
        for (let i = 0; i < b.length; i += 2) {
            const f = half(b, i);
            const adjusted = ratio && !depthwise ? Math.f16round(f * ratio[i / 2]) : f;
            integers.writeInt32LE(Math.round(adjusted / bias.scale), 2 * i);
        }
        buffers[bias.buffer] = integers;
    }
    const io = [...g.inputs, ...g.outputs];
    if (floatIO) {
        for (const id of io) {
            const t = tensors[id];
            aliases.set(id, tensors.length);
            tensors.push({...t, id: tensors.length, buffer: 0, name: t.name + '/uint8'});
        }
        add({code: 114}, g.inputs, g.inputs.map(id => aliases.get(id))); // QUANTIZE
    }
    const mapped = id => aliases.get(id) ?? id;
    setQuant(tensors[mapped(0)], activation(0));
    for (const op of g.ops) {
        if (op.code === 6) {
            assert.equal(g.tensors[op.inputs[0]].type, 1);
            aliases.set(op.outputs[0], op.inputs[0]);
            continue;
        }
        const inputs = op.inputs.map(mapped), outputs = op.outputs.map(mapped);
        const [x, w] = inputs.map(id => tensors[id]);
        let b = tensors[inputs[2]];
        if (palm && op.code === 4 && b.scale) {
            // The detector shares a zero bias per resolution, but each depthwise
            // layer needs its own INT32 scale (input scale times weight scale).
            assert.ok(b.data.every(value => value === 0));
            b = {...b, id: tensors.length, buffer: buffers.length, scale: undefined};
            inputs[2] = b.id;
            tensors.push(b);
        }
        const u8 = n => g.val(op.opt, n, g.byte);
        const int = (n, d = 0) => g.val(op.opt, n, undefined, d);
        let options;
        switch (op.code) {
        case 3: // CONV_2D
        case 4: { // DEPTHWISE_CONV_2D
            const dw = op.code === 4;
            op.activation = u8(dw ? 4 : 3);
            const fields = [u8(0), int(1), int(2)];
            if (dw) fields.push(int(3));
            fields.push(op.activation, int(dw ? 5 : 4, 1), int(dw ? 6 : 5, 1));
            options = table(fields);
            parameters(x, w, b, op);
            break;
        }
        case 9: // FULLY_CONNECTED
            parameters(x, w, b, op);
            options = table([u8(0), u8(1), u8(2)]);
            break;
        case 0: // ADD
        case 40: // MEAN
            options = table([u8(0)]);
            break;
        case 14: break; // LOGISTIC
        case 54: { // PRELU, one slope per channel
            const slopes = Array.from({length: w.data.length / 2}, (_, i) => half(w.data, 2 * i));
            setQuant(w, affine(Math.min(0, ...slopes), Math.max(0, ...slopes)));
            buffers[w.buffer] = Buffer.from(slopes.map(v => clamp(Math.round(v / w.scale) + w.zero)));
            break;
        }
        case 17: // MAX_POOL_2D
            options = table([u8(0), int(1), int(2), int(3), int(4), u8(5)]);
            break;
        case 34: options = table([]); break; // PAD
        case 23: // RESIZE_BILINEAR
            options = table([null, null, u8(2), u8(3)]);
            break;
        case 22: break; // RESHAPE with constant shape operand
        case 2: // CONCATENATION
            options = table([int(0), u8(1)]);
            break;
        default: throw Error('Unexpected operator ' + op.code);
        }
        setQuant(tensors[outputs[0]], range(op.outputs[0], op, ranges, x));
        add(op, inputs, outputs, options);
    }
    if (floatIO) {
        for (const id of g.outputs) add({code: 6}, [mapped(id)], [id]); // DEQUANTIZE
    }
    assert.equal(kernels.size, palm ? 63 : 51);
    assert.equal(operations.length, (palm ? 139 : 63) + (floatIO ? io.length : 0));
    const graph = table([
        vector(tensors.map(t => table([
            vector(t.dims), t.type, t.buffer, str(t.name), t.scale ? quant(t.scale, t.zero) : null,
        ]))),
        vector(g.inputs), vector(g.outputs), vector(operations), str(g.name),
    ]);
    const rows = [];
    const model = finish(table([
        3, vector(opCodes.map(code => table([code, null, code === 23 ? 3 : 1, code]))),
        vector([graph]), str(g.description),
        vector(buffers.map((data, id) => table([data.length ? bytes(data, offset => {
            for (const [start, ...fields] of kernels.get(id) || []) rows.push([offset + start, ...fields]);
        }) : null]))),
        vector(g.extra), vector(g.metadata.map(([name, id]) => table([str(name), id]))),
    ]));
    const result = zip(g.files, model).data;
    const verified = parse(result);
    assert.deepEqual(verified.metadata, g.metadata);
    assert.deepEqual(verified.files, g.files);
    for (const [, buffer] of g.metadata) assert.deepEqual(verified.buffers[buffer], buffers[buffer]);
    for (const id of io) {
        assert.equal(verified.tensors[id].type, floatIO ? FLOAT : UINT8);
        assert.deepEqual(verified.tensors[id].dims, g.tensors[id].dims);
        assert.equal(verified.tensors[id].name, g.tensors[id].name);
    }
    for (const t of verified.tensors) {
        assert.equal(t.scale, tensors[t.id].scale);
        assert.equal(t.zero, tensors[t.id].zero);
        assert.ok(t.type !== UINT8 || t.scale > 0);
    }
    return {result, rows};
}

module.exports = {buildModel, half};
