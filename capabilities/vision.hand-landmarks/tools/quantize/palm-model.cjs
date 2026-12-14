'use strict';

const assert = require('node:assert/strict');
const {parse} = require('./formats.cjs');
const {buildModel} = require('./model.cjs');

// The depthwise output feeds a single 1×1 convolution. Multiplying each
// depthwise channel by a positive gain and dividing the corresponding input
// column of the next layer by that gain preserves the floating-point graph.
function equalize(source, ranges, channels) {
    const g = parse(source);
    const constants = new Map(g.ops.filter(op => op.code === 6)
        .map(op => [op.outputs[0], op.inputs[0]]));
    function weights(id) {
        const bytes = g.tensors[constants.get(id)].data;
        return new Float16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
    }
    function normalized(peaks) {
        const peak = Math.max(...peaks);
        assert.ok(peak > 0);
        return peaks.map(v => Math.max(1e-4, v / peak));
    }
    function weightPeaks(data, size) {
        const maxima = Array(size).fill(0);
        for (let i = 0; i < data.length; i++) {
            maxima[i % size] = Math.max(maxima[i % size], Math.abs(data[i]));
        }
        return normalized(maxima);
    }
    for (const op of g.ops.filter(op => op.code === 4)) {
        const [id] = op.outputs;
        const consumers = g.ops.filter(next => next.inputs.includes(id));
        assert.equal(consumers.length, 1);
        assert.equal(consumers[0].code, 3);
        assert.deepEqual(g.tensors[consumers[0].inputs[1]].dims.slice(1, 3), [1, 1]);
        assert.ok(weights(op.inputs[2]).every(value => value === 0));
        const limits = channels[id], size = g.tensors[id].dims.at(-1);
        assert.equal(limits.length, size);
        const depth = weights(op.inputs[1]), point = weights(consumers[0].inputs[1]);
        const activation = normalized(limits.map(([lo, hi]) => Math.max(-lo, hi)));
        const dw = weightPeaks(depth, size), pw = weightPeaks(point, size);
        // Balance channel weight peaks and calibrated activations. The cap
        // prevents an almost unused channel from amplifying rounding noise.
        const gains = pw.map((v, i) => Math.min(6, Math.max(1 / 6,
            Math.sqrt(v / (Math.sqrt(activation[i]) * Math.sqrt(dw[i]))))));
        for (let i = 0; i < depth.length; i++) depth[i] *= gains[i % size];
        for (let i = 0; i < point.length; i++) point[i] /= gains[i % size];
        ranges[id] = [
            Math.min(...gains.map((gain, i) => limits[i][0] * gain)),
            Math.max(...gains.map((gain, i) => limits[i][1] * gain)),
        ];
    }
}

function buildPalm(original, calibration, floatIO) {
    const source = Buffer.from(original);
    const ranges = {...calibration.ranges};
    equalize(source, ranges, calibration.dw);
    // Clip activation outliers before applying the 5% margin. Never clip
    // the normalized input, the learned weights or the landmark network.
    for (let id = 141; id <= 279; id++) ranges[id] = ranges[id].map(value => value * .75);
    return buildModel(source, ranges, floatIO, {}, {palm: true}).result;
}

module.exports = {buildPalm};
