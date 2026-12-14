'use strict';

// Reference evaluator scoped to the pinned landmark graph. FP32 activations,
// JS numeric accumulation and TFLite NHWC layout. No image or runtime dependency.
const assert = require('node:assert/strict');
const {parse} = require('../formats.cjs');
const {half} = require('../model.cjs');

function dense(x, w, b, y, ci, co) {
    assert.equal(w.length, ci * co);
    assert.equal(x.length / ci, y.length / co);
    for (let p = 0, q = 0; p < x.length; p += ci) {
        for (let o = 0, j = 0; o < co; o++) {
            let acc = b[o];
            for (let k = p; k < p + ci; k++, j++) acc += x[k] * w[j];
            y[q++] = acc;
        }
    }
}

// All spatial convolutions in this model use SAME padding. Odd padding
// belongs on the bottom/right. Depthwise filters have multiplier one.
function spatial(x, w, b, y, input, output, kernel, sx, sy, depthwise) {
    const [, h, width, ci] = input;
    const [, oh, ow, co] = output;
    const [, kh, kw] = kernel;
    const padY = Math.max(0, ((oh - 1) * sy + kh - h) >> 1);
    const padX = Math.max(0, ((ow - 1) * sx + kw - width) >> 1);
    if (depthwise) assert.equal(co, ci);
    assert.equal(w.length, kh * kw * co * (depthwise ? 1 : ci));
    for (let y0 = 0; y0 < oh; y0++) {
        for (let x0 = 0; x0 < ow; x0++) {
            const top = y0 * sy - padY, left = x0 * sx - padX;
            const base = (y0 * ow + x0) * co;
            y.set(b, base);
            for (let dy = Math.max(0, -top); dy < kh && dy + top < h; dy++) {
                for (let dx = Math.max(0, -left); dx < kw && dx + left < width; dx++) {
                    const offset = ((dy + top) * width + dx + left) * ci;
                    const wi = (dy * kw + dx) * ci;
                    if (depthwise) {
                        for (let c = 0; c < co; c++) y[base + c] += x[offset + c] * w[wi + c];
                    } else {
                        for (let c = 0; c < co; c++) {
                            let acc = y[base + c], k = wi + c * kh * kw * ci;
                            for (let j = 0; j < ci; j++) acc += x[offset + j] * w[k + j];
                            y[base + c] = acc;
                        }
                    }
                }
            }
        }
    }
}

// Simulate the quantized tensor boundaries in a floating-point evaluator.
// Hardware integer multipliers and tie-breaking can give different results.
function requantize(values, tensor) {
    const {type, scale, zero} = tensor;
    assert.equal(type, 3);
    assert.ok(scale > 0 && Number.isInteger(zero));
    for (let i = 0; i < values.length; i++) {
        const q = Math.min(255, Math.max(0, Math.round(values[i] / scale) + zero));
        values[i] = (q - zero) * scale;
    }
}

function evaluator(bytes) {
    const g = parse(bytes);
    assert.deepEqual(g.inputs, [0]);
    assert.deepEqual(g.outputs, [165, 164, 162, 166]);
    assert.deepEqual(g.tensors[0].dims, [1, 224, 224, 3]);
    const data = g.tensors.map(t => new Float32Array(t.dims.reduce((n, d) => n * d, 1)));
    const ops = g.ops.filter(op => op.code !== 6);
    assert.equal(ops.length, 63);
    const quantized = g.tensors[0].type === 3;
    if (quantized) {
        for (const t of g.tensors) {
            if (!t.data.length || !t.scale) continue; // Includes unscaled MEAN axes.
            const values = data[t.id];
            assert.ok(t.type === 3 || t.type === 2);
            assert.equal(t.data.length, values.length * (t.type === 3 ? 1 : 4));
            for (let i = 0; i < values.length; i++) {
                const q = t.type === 3 ? t.data[i] : t.data.readInt32LE(i * 4);
                values[i] = (q - t.zero) * t.scale;
            }
        }
    }
    for (const op of g.ops) {
        if (op.code !== 6) continue;
        const src = g.tensors[op.inputs[0]], out = data[op.outputs[0]];
        assert.equal(src.type, 1);
        assert.equal(src.data.length, 2 * out.length);
        for (let i = 0; i < out.length; i++) out[i] = half(src.data, 2 * i);
    }

    return function infer(input, observe) {
        assert.equal(input.length, data[0].length);
        data[0].set(input);
        if (quantized) requantize(data[0], g.tensors[0]);
        observe?.(0, data[0]);
        for (const op of ops) {
            const [i, weight, bias] = op.inputs, [id] = op.outputs;
            const x = data[i], w = data[weight], b = data[bias], y = data[id];
            const field = n => g.val(op.opt, n, g.byte);
            const dims = g.tensors[i].dims, [, h, width, ci] = dims;
            switch (op.code) {
            case 3:
            case 4: {
                const out = g.tensors[id].dims, kernel = g.tensors[weight].dims;
                const dw = op.code === 4;
                assert.equal(field(0), 0);
                if (dw) assert.equal(field(3), 1);
                if (!dw && kernel[1] === 1 && kernel[2] === 1) dense(x, w, b, y, ci, out[3]);
                else spatial(x, w, b, y, dims, out, kernel, field(1), field(2), dw);
                const activation = field(dw ? 4 : 3);
                if (activation === 3) {
                    for (let z = 0; z < y.length; z++) y[z] = Math.max(0, Math.min(6, y[z]));
                } else assert.equal(activation, 0);
                break;
            }
            case 0: // Elementwise ADD.
                assert.equal(field(0), 0);
                assert.equal(x.length, w.length);
                for (let z = 0; z < y.length; z++) y[z] = x[z] + w[z];
                break;
            case 40: // Spatial MEAN.
                assert.equal(g.tensors[weight].data.readInt32LE(0), 1);
                assert.equal(g.tensors[weight].data.readInt32LE(4), 2);
                for (let k = 0; k < ci; k++) {
                    let acc = 0;
                    for (let j = k; j < x.length; j += ci) acc += x[j];
                    y[k] = acc / (width * h);
                }
                break;
            case 9:
                assert.equal(field(0), 0);
                dense(x, w, b, y, x.length, y.length);
                break;
            case 14:
                for (let z = 0; z < y.length; z++) y[z] = 1 / (1 + Math.exp(-x[z]));
                break;
            default:
                throw Error('Unexpected operator ' + op.code);
            }
            if (quantized) requantize(y, g.tensors[id]);
            observe?.(id, y);
        }
        return g.outputs.flatMap(i => Array.from(data[i]));
    };
}

module.exports = {evaluator, dense, spatial, requantize};
