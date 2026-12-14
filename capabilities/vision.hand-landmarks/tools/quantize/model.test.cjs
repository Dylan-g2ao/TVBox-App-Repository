'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const {parse, unzip} = require('./formats.cjs');
const {buildModel} = require('./model.cjs');
const {buildPalm} = require('./palm-model.cjs');
const {calibrate} = require('./calibration/palm.cjs');
const ranges = require('./ranges.json');
const scales = require('./scales.json');

const moduleDir = path.resolve(__dirname, '../..');
const task = process.env.TVBOX_HAND_TASK ||
    path.join(moduleDir, 'build/generated/assets/prepareDebugHandModelAssets/hand_landmarker.task');
const original = fs.readFileSync(task);
const fromTask = unzip(original);
const palm = 'hand_detector.tflite', landmark = 'hand_landmarks_detector.tflite';
const src = fromTask.get(landmark);
const reference = parse(src);
const rebuilt = buildModel(src, ranges, true, scales);
const floatIO = parse(rebuilt.result);
const detector = fromTask.get(palm);
const palmCalibration = calibrate(task);
const rebuiltPalm = buildPalm(detector, palmCalibration, true);

test('MediaPipe can use the same input and four named outputs', () => {
    assert.deepEqual(floatIO.inputs, reference.inputs);
    assert.deepEqual(floatIO.outputs, reference.outputs);
    for (const id of [...reference.inputs, ...reference.outputs]) {
        const t = floatIO.tensors[id];
        assert.equal(t.type, 0);
        assert.equal(t.name, reference.tensors[id].name);
        assert.deepEqual(t.dims, reference.tensors[id].dims);
    }
    assert.equal(floatIO.ops[0].code, 114);
    assert.deepEqual(floatIO.ops.slice(-4).map(o => o.code), [6, 6, 6, 6]);
    assert.deepEqual(floatIO.ops.slice(1, -4).map(o => o.code),
        reference.ops.filter(o => o.code !== 6).map(o => o.code));
    assert.deepEqual(floatIO.files, reference.files);
});

test('all operands are available before use and biases match each effective kernel', () => {
    const graph = parse(buildModel(src, ranges, false, scales).result);
    const seen = new Set([...graph.inputs, ...graph.tensors.filter(t => t.data.length).map(t => t.id)]);
    assert.equal(graph.ops.length, 63);
    for (const op of graph.ops) {
        for (const id of op.inputs) assert.ok(seen.has(id), 'missing operand ' + id);
        const [input, weight, bias] = op.inputs.map(id => graph.tensors[id]);
        const output = graph.tensors[op.outputs[0]];
        assert.equal(input.type, 3);
        assert.equal(output.type, 3);
        if ([3, 4, 9].includes(op.code)) {
            assert.equal(weight.type, 3);
            assert.equal(weight.zero, 128);
            assert.equal(bias.type, 2);
            assert.equal(bias.zero, 0);
            assert.equal(bias.scale, Math.fround(input.scale * weight.scale));
            assert.equal(weight.data.length, weight.dims.reduce((a, x) => a * x, 1));
            assert.equal(bias.data.length, output.dims.at(-1) * 4);
        }
        if (op.code === 14) {
            assert.equal(output.scale, 1 / 256);
            assert.equal(output.zero, 0);
        }
        seen.add(output.id);
    }
    assert.equal(seen.size, graph.tensors.length);
});

test('the palm graph retains both SSD heads, labels and pixel sampling', () => {
    const src = parse(detector), graph = parse(rebuiltPalm);
    assert.deepEqual(graph.inputs, src.inputs);
    assert.deepEqual(graph.outputs, src.outputs);
    assert.deepEqual(graph.files, src.files);
    for (const id of [...graph.inputs, ...graph.outputs]) {
        const tensor = graph.tensors[id];
        assert.equal(tensor.type, 0);
        assert.equal(tensor.name, src.tensors[id].name);
        assert.deepEqual(tensor.dims, src.tensors[id].dims);
    }
    assert.equal(graph.ops[0].code, 114);
    assert.deepEqual(graph.ops.slice(-2).map(op => op.code), [6, 6]);
    assert.deepEqual(graph.ops.slice(1, -2).map(op => op.code),
        src.ops.filter(op => op.code !== 6).map(op => op.code));
    for (const op of graph.ops.filter(op => op.code === 23)) {
        assert.equal(graph.val(op.opt, 2, graph.byte), 0);
        assert.equal(graph.val(op.opt, 3, graph.byte), 1);
    }
});

test('palm UINT8 tensors use compatible scales across skip connections and shared biases', () => {
    const graph = parse(buildPalm(detector, palmCalibration, false));
    const seen = new Set([...graph.inputs, ...graph.tensors.filter(t => t.data.length).map(t => t.id)]);
    assert.equal(graph.ops.length, 139);
    for (const op of graph.ops) {
        for (const id of op.inputs) assert.ok(seen.has(id), 'missing operand ' + id);
        const [input, weight, bias] = op.inputs.map(id => graph.tensors[id]);
        const output = graph.tensors[op.outputs[0]];
        assert.equal(input.type, 3);
        assert.equal(output.type, 3);
        if (op.code === 3 || op.code === 4) {
            assert.equal(weight.type, 3);
            assert.equal(weight.zero, 128);
            assert.equal(bias.type, 2);
            assert.equal(bias.zero, 0);
            assert.equal(bias.scale, Math.fround(input.scale * weight.scale));
            assert.equal(bias.data.length, 4 * output.dims.at(-1));
        } else if (op.code === 54) {
            assert.equal(weight.type, 3);
            assert.equal(weight.data.length, input.dims.at(-1));
        } else if ([2, 17, 22, 23, 34].includes(op.code)) {
            for (const source of op.code === 2 ? [input, weight] : [input]) {
                assert.equal(output.scale, source.scale);
                assert.equal(output.zero, source.zero);
            }
        }
        seen.add(output.id);
    }
    assert.equal(seen.size, graph.tensors.length);
});

test('the packaged X5 template reproduces the two calibrated graphs byte for byte', () => {
    const asset = ext => fs.readFileSync(path.join(moduleDir, 'src/main/assets/hand-hybrid.task.' + ext));
    const model = zlib.gunzipSync(asset('zero.gz'));
    const originalWeights = new DataView(src.buffer, src.byteOffset, src.length);
    const map = asset('map');
    assert.ok(map.length <= 65536);
    let end = 0;
    for (const line of map.toString().trim().split(/\r?\n/)) {
        const [to, from, count, bits] = line.split(/\s+/).map(Number);
        assert.ok(to >= end && count > 0 && to + count <= model.length);
        end = to + count;
        if (!bits) {
            fromTask.get(palm).copy(model, to, from, from + count);
            continue;
        }
        const word = new DataView(new ArrayBuffer(4));
        word.setUint32(0, bits);
        const scale = word.getFloat32(0);
        for (let i = 0; i < count; ++i) {
            const value = originalWeights.getFloat16(from + i * 2, true);
            model[to + i] = Math.min(255, Math.max(0, Math.round(value / scale) + 128));
        }
    }
    const sha = data => crypto.createHash('sha256').update(data).digest('hex');
    assert.equal(sha(model), asset('sha256').toString().trim());
    const result = unzip(model);
    assert.deepEqual([...result.keys()], [palm, landmark]);
    assert.equal(sha(result.get(landmark)), sha(rebuilt.result));
    assert.equal(sha(result.get(palm)), sha(rebuiltPalm));
});
