'use strict';

// Model-specific, offline calibration for the bundled MediaPipe landmark model.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {unzip, parse} = require('../formats.cjs');
const {half} = require('../model.cjs');
const {evaluator} = require('./landmarks.cjs');
const {hand} = require('./hand.cjs');

function measure(infer, graph) {
    const ranges = {}, peaks = {};
    const layers = graph.ops.filter(o => o.code === 4).map(op => op.inputs[0]);
    for (const id of layers) peaks[id] = Array(graph.tensors[id].dims[3]).fill(0);
    function observe(id, values) {
        let [lo, hi] = ranges[id] || [Infinity, -Infinity];
        const channels = peaks[id];
        for (let i = 0; i < values.length; i++) {
            const v = values[i];
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
            if (channels) {
                const ch = i % channels.length;
                channels[ch] = Math.max(channels[ch], v);
            }
        }
        assert.ok(Number.isFinite(lo) && Number.isFinite(hi));
        ranges[id] = [lo, hi];
    }
    let positive = 0;
    for (let seed = 0; seed < 24; seed++) {
        if (infer(hand(seed), observe)[63] >= .5) positive++;
    }
    assert.equal(Object.keys(ranges).length, 64);
    assert.equal(layers.length, 16);
    // Cover low-confidence / out-of-frame poses and depth relative to the wrist.
    ranges[0] = [0, 1];
    for (const [id, low, high] of [[161, -10, 10], [163, -10, 10], [165, -56, 224], [166, -.12, .12]]) {
        ranges[id] = [Math.min(low, ranges[id][0]), Math.max(high, ranges[id][1])];
    }
    ranges[162] = ranges[164] = [0, 1];
    return {ranges, peaks, positive};
}

function equalization(graph, peaks) {
    const scales = {};
    const ops = graph.ops.filter(o => o.code !== 6);
    const constants = new Map(graph.ops.filter(o => o.code === 6)
        .map(op => [op.outputs[0], graph.tensors[op.inputs[0]].data]));
    function maxPerChannel(bytes, count, depthwise) {
        const max = Array(count).fill(0);
        const perChannel = bytes.length / 2 / count;
        assert.ok(Number.isInteger(perChannel));
        for (let i = 0; i < bytes.length / 2; i++) {
            const ch = depthwise ? i % count : Math.floor(i / perChannel);
            max[ch] = Math.max(max[ch], Math.abs(half(bytes, i * 2)));
        }
        return max;
    }
    for (const [index, dw] of ops.entries()) {
        if (dw.code !== 4) continue;
        const conv = ops[index - 1];
        const [id] = dw.inputs, peak = peaks[id];
        assert.equal(conv.code, 3);
        assert.equal(graph.val(conv.opt, 3, graph.byte), 3); // ReLU6
        assert.equal(conv.outputs[0], id);
        assert.equal(ops.filter(op => op.inputs.includes(id)).length, 1);
        const w = maxPerChannel(constants.get(conv.inputs[1]), peak.length, false);
        const v = maxPerChannel(constants.get(dw.inputs[1]), peak.length, true);
        const limit = Math.max(...w);
        // Aim for |depthwise weight| <= 4. Limit amplification so the observed
        // ReLU6 output stays at or below 4.5 if amplified, and avoid increasing
        // the preceding layer's maximum absolute weight. Never prune channels.
        scales[id] = v.map((value, ch) => Math.max(1, Math.min(
            value / 4, 4.5 / Math.max(peak[ch], .0001), limit / Math.max(w[ch], .0001), 32,
        )));
    }
    return scales;
}

function main(args) {
    const [task, dir, samples] = args;
    if (!task || !dir || args.length > 3 || (samples && samples !== '--samples')) {
        throw Error('Usage: node calibrate.cjs hand_landmarker.task output-directory [--samples]');
    }
    const bytes = unzip(fs.readFileSync(task)).get('hand_landmarks_detector.tflite');
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),
        '6acda74af3fbf40e68265c20c7394b2bad81a16a481dcd79ad7a081887c3d6b9');
    const graph = parse(bytes), infer = evaluator(bytes);
    const {ranges, peaks, positive} = measure(infer, graph);
    const scales = equalization(graph, peaks);
    fs.mkdirSync(dir, {recursive: true});
    fs.writeFileSync(path.join(dir, 'ranges.json'), JSON.stringify(ranges, null, 1));
    fs.writeFileSync(path.join(dir, 'scales.json'), JSON.stringify(scales));
    console.log('Calibration seeds with FP32 presence >= 0.5:', positive, '/ 24');
    if (samples) require('./samples.cjs').write(infer, dir);
}

if (require.main === module) main(process.argv.slice(2));
module.exports = {measure, equalization};
