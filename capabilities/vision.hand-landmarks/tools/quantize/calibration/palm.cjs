'use strict';

// Offline reference for the 192×192 palm graph. The integer simulation uses
// dequantized constants and requantizes activations at each tensor boundary.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {parse, unzip} = require('../formats.cjs');
const {half} = require('../model.cjs');
const {dense, spatial, requantize} = require('./landmarks.cjs');
const {hand} = require('./hand.cjs');

function resize(x, y, h, w, c) {
    // Exactly 2x, half_pixel_centers=true, align_corners=false.
    for (let i = 0; i < 2 * h; i++) {
        const sy = Math.max(0, i * .5 - .25), iy = Math.floor(sy), wy = sy - iy;
        for (let j = 0; j < 2 * w; j++) {
            const sx = Math.max(0, j * .5 - .25), ix = Math.floor(sx), wx = sx - ix;
            const a = (iy * w + ix) * c;
            const b = a + (ix + 1 < w ? c : 0);
            const d = iy + 1 < h ? w * c : 0;
            const dst = (i * 2 * w + j) * c;
            for (let k = 0; k < c; k++) {
                y[dst + k] = (1 - wy) * ((1 - wx) * x[a + k] + wx * x[b + k])
                    + wy * ((1 - wx) * x[a + d + k] + wx * x[b + d + k]);
            }
        }
    }
}

function evaluator(bytes) {
    const g = parse(bytes);
    const t = g.tensors;
    assert.deepEqual(t[g.inputs[0]].dims, [1, 192, 192, 3]);
    const data = t.map(v => new Float32Array(v.dims.reduce((n, d) => n * d, 1)));
    for (const v of t) {
        if (!v.data.length || !v.scale) continue;
        assert.ok(v.type === 3 || v.type === 2);
        const out = data[v.id];
        for (let i = 0; i < out.length; i++) {
            const q = v.type === 3 ? v.data[i] : v.data.readInt32LE(i * 4);
            out[i] = (q - v.zero) * v.scale;
        }
    }
    const ops = g.ops.filter(o => {
        if (o.code !== 6 || t[o.inputs[0]].type !== 1) return true;
        const src = t[o.inputs[0]].data, out = data[o.outputs[0]];
        for (let i = 0; i < out.length; i++) out[i] = half(src, 2 * i);
        return false;
    });
    return function infer(rgb, observe) {
        const first = g.inputs[0];
        assert.equal(rgb.length, data[first].length);
        data[first].set(rgb);
        if (t[first].type === 3) requantize(data[first], t[first]);
        observe?.(first, data[first]);
        for (const op of ops) {
            const [i, weight, bias] = op.inputs, [id] = op.outputs;
            const x = data[i], w = data[weight], y = data[id];
            const dims = t[i].dims, [, h, width, ci] = dims, out = t[id].dims;
            const field = n => g.val(op.opt, n, g.byte);
            switch (op.code) {
            case 3: case 4: {
                const kernel = t[weight].dims, dw = op.code === 4;
                assert.equal(field(dw ? 4 : 3), 0);
                if (!dw && kernel[1] === 1 && kernel[2] === 1) dense(x, w, data[bias], y, ci, out[3]);
                else {
                    assert.equal(field(0), 0);
                    spatial(x, w, data[bias], y, dims, out, kernel, field(1), field(2), dw);
                }
                break;
            }
            case 0:
                assert.equal(w.length, x.length);
                for (let j = 0; j < x.length; j++) y[j] = x[j] + w[j];
                break;
            case 54:
                assert.equal(w.length, ci);
                for (let j = 0; j < x.length; j++) y[j] = x[j] < 0 ? x[j] * w[j % ci] : x[j];
                break;
            case 17: { // 2×2 MAX_POOL_2D
                assert.deepEqual([field(1), field(2), field(3), field(4)], [2, 2, 2, 2]);
                const row = ci * width;
                let dst = 0;
                for (let r = 0; r < h; r += 2) {
                    for (let col = 0; col < width; col += 2) {
                        const p = row * r + ci * col;
                        for (let k = p; k < p + ci; k++) {
                            y[dst++] = Math.max(x[k], x[k + ci], x[k + row], x[k + row + ci]);
                        }
                    }
                }
                break;
            }
            case 34: // Append the same number of zero channels.
                assert.equal(out[3], 2 * ci);
                for (let j = 0; j < x.length; j += ci) y.set(x.subarray(j, j + ci), j * 2);
                break;
            case 23:
                assert.equal(field(3), 1);
                resize(x, y, h, width, ci);
                break;
            case 2:
                assert.equal(field(0), 1);
                y.set(x);
                y.set(w, x.length);
                break;
            case 22: case 114: case 6:
                y.set(x);
                break;
            default: throw Error('Unexpected operator ' + op.code);
            }
            if (t[id].type === 3) requantize(y, t[id]);
            observe?.(id, y);
        }
        const [boxes, scores] = g.outputs.map(i => data[i]);
        assert.equal(scores.length, 2016);
        assert.equal(boxes.length, 2016 * 18);
        return {boxes, scores};
    };
}

// Emulate 640×480 RGB letterboxed to 192×192 with a translated and scaled
// procedural hand. Negative seeds generate empty scenes with no hands.
function scene(seed, side = 426, dx = 0, dy = 0) {
    const rgb = new Float32Array(192 * 192 * 3);
    const source = seed >= 0 ? hand(seed, true) : null;
    const coord = (v, shift) => Math.min(223, Math.max(0, Math.floor(112 + ((v - 95.5) / .3 - shift) * 224 / side)));
    for (let y = 24; y < 168; y++) {
        const row = coord(y, dy) * 224;
        for (let x = 0; x < 192; x++) {
            const from = (row + coord(x, dx)) * 3, to = (y * 192 + x) * 3;
            for (let c = 0; c < 3; c++) {
                rgb[to + c] = source ? Math.round(source[from + c] * 255) / 255
                    : seed === -1 ? 0 : seed === -2 ? .5 : seed === -3 ? 1 : ((x >> 4) + (y >> 4)) % 2 * .5 + .25;
            }
        }
    }
    return rgb;
}

function original(task) {
    const bytes = unzip(fs.readFileSync(task)).get('hand_detector.tflite');
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),
        '945f713bc23570bd4ed60f848c401dc8eaf95713183d43ba14cf12e467d27a7d');
    return bytes;
}

function calibrate(task, dir) {
    const ranges = {}, dw = {};
    const bytes = original(task);
    const graph = parse(bytes);
    for (const op of graph.ops.filter(op => op.code === 4)) {
        const [id] = op.outputs;
        dw[id] = Array.from({length: graph.tensors[id].dims[3]}, () => [0, 0]);
    }
    function observe(id, values) {
        let [lo, hi] = ranges[id] || [0, 0];
        const channels = dw[id];
        for (let j = 0; j < values.length; j++) {
            lo = Math.min(lo, values[j]);
            hi = Math.max(hi, values[j]);
            if (channels) {
                const limits = channels[j % channels.length];
                limits[0] = Math.min(limits[0], values[j]);
                limits[1] = Math.max(limits[1], values[j]);
            }
        }
        assert.ok(Number.isFinite(lo) && Number.isFinite(hi));
        ranges[id] = [lo, hi];
    }
    const infer = evaluator(bytes);
    const scores = [];
    for (let seed = -4; seed < 20; seed++) {
        const rgb = seed < 0 ? scene(seed)
            : scene(seed, [426, 240, 340, 478][seed % 4], (seed * 61 % 301) - 150, (seed * 35 % 127) - 63);
        scores.push(Math.max(...infer(rgb, observe).scores).toFixed(2));
    }
    assert.equal(Object.keys(ranges).length, 140);
    ranges[0] = [0, 1];
    if (dir) {
        fs.mkdirSync(dir, {recursive: true});
        fs.writeFileSync(path.join(dir, 'palm-ranges.json'), JSON.stringify(ranges, null, 1));
        fs.writeFileSync(path.join(dir, 'dw-ranges.json'), JSON.stringify(dw));
        console.log('Peak logits for 4 negative and 20 hand scenes:', scores.join(' '));
    }
    return {ranges, dw};
}

if (require.main === module) {
    const [task, dir] = process.argv.slice(2);
    if (!task || !dir) throw Error('Usage: node palm.cjs hand_landmarker.task output-directory');
    calibrate(task, dir);
}
module.exports = {evaluator, original, scene, calibrate};
