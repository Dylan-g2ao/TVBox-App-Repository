'use strict';

// Numerical regression only. A synthetic hand and the float detector output
// are not ground truth. Coordinates use the 192×192 detector input.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {evaluator, original, scene} = require('./palm.cjs');

function overlap(a, b) {
    const w = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
    const h = Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2);
    const area = Math.max(0, w) * Math.max(0, h);
    return area / (a.w * a.h + b.w * b.h - area);
}

// Decode the dominant cluster for a single hand. Two anchors at stride 8,
// then six at stride 16. Reject logits below zero (probability below .5).
function decode({boxes, scores}) {
    assert.ok(scores.every(Number.isFinite) && boxes.every(Number.isFinite));
    const candidates = [];
    for (let i = 0; i < scores.length; i++) {
        const j = 18 * i;
        if (scores[i] < 0 || boxes[j + 2] <= 0 || boxes[j + 3] <= 0) continue;
        const cell = i < 1152 ? i >> 1 : Math.floor((i - 1152) / 6);
        const width = i < 1152 ? 24 : 12;
        const stride = 192 / width;
        candidates.push({
            x: ((cell % width) + .5) * stride + boxes[j],
            y: (Math.floor(cell / width) + .5) * stride + boxes[j + 1],
            w: boxes[j + 2], h: boxes[j + 3],
            score: 1 / (1 + Math.exp(-scores[i])),
        });
    }
    if (!candidates.length) return null;
    const best = candidates.reduce((a, b) => b.score > a.score ? b : a);
    const group = candidates.filter(c => overlap(best, c) > .3);
    const weight = group.reduce((sum, c) => sum + c.score, 0);
    const result = {score: best.score};
    for (const k of ['x', 'y', 'w', 'h']) {
        result[k] = group.reduce((sum, c) => sum + c.score * c[k], 0) / weight;
    }
    return result;
}

function* samples() {
    for (const seed of [25, 30, 35, 45, 50, 55, 65, 70]) {
        yield {group: 'centered', seed, rgb: scene(seed)};
    }
    for (let i = 0; i < 16; i++) {
        const seed = i + 80;
        const side = [218, 307, 381, 489][i % 4];
        const dx = [-150, 126, -50, 90][(i + Math.floor(i / 4)) % 4];
        const dy = (i * 33 % 99) - 33;
        yield {group: 'translated', seed, rgb: scene(seed, side, dx, dy)};
    }
    for (let i = 0; i < 4; i++) {
        const rgb = scene(-1);
        for (let y = 24; y < 168; y++) {
            for (let x = 0; x < 192; x++) {
                const level = [x / 192, (x + y) % 41 / 40, (y >> 5) % 2, Math.hypot(x - 96, y - 96) / 125][i];
                const index = (y * 192 + x) * 3;
                rgb.fill(level, index, index + 3);
            }
        }
        yield {group: 'empty', seed: -5 - i, rgb};
    }
    // Additional uniform, noisy, low-light, gradient and structured backgrounds.
    let state = 1423;
    for (let i = 0; i < 13; i++) {
        const rgb = scene(-1);
        for (let y = 24; y < 168; y++) {
            for (let x = 0; x < 192; x++) {
                state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
                const r = state / 4294967296;
                const level = [0, .15, .6, 1, r, .1 + r * .05, .6 + r * .05, (x + y) / 360,
                    x > 91 ? .6 : .2, .7 + .15 * Math.sin(y * .5), y / 192, (x >> 4) % 2,
                    .3 + .2 * (((x >> 5) ^ (y >> 5)) & 1)][i];
                const index = (y * 192 + x) * 3;
                rgb.fill(level, index, index + 3);
            }
        }
        yield {group: 'background', seed: -9 - i, rgb};
    }
}

function summary(rows) {
    const matched = rows.filter(r => r.fp && r.q);
    const distances = matched.map(r => Math.hypot(r.fp.x - r.q.x, r.fp.y - r.q.y));
    const average = a => a.length ? a.reduce((s, n) => s + n, 0) / a.length : null;
    return {
        count: rows.length,
        fpPositive: rows.filter(r => r.fp).length,
        u8Positive: rows.filter(r => r.q).length,
        paired: matched.length,
        pairedAtIoU50: matched.filter(r => overlap(r.fp, r.q) >= .5).length,
        maxCenterDistance: distances.length ? Math.max(...distances) : null,
        meanCenterDistance: average(distances),
        meanBoxIoU: average(matched.map(r => overlap(r.fp, r.q))),
    };
}

function compare(task, models) {
    const reference = evaluator(original(task));
    const candidates = models.map(m => ({model: m, infer: evaluator(fs.readFileSync(m)), rows: []}));
    for (const {group, seed, rgb} of samples()) {
        const fp = decode(reference(rgb));
        for (const candidate of candidates) {
            candidate.rows.push({group, seed, fp, q: decode(candidate.infer(rgb))});
        }
    }
    return candidates.map(({model, rows}) => {
        const result = {model};
        for (const name of ['centered', 'translated', 'empty', 'background']) {
            result[name] = summary(rows.filter(row => row.group === name));
        }
        result.mismatchedSeeds = rows.filter(r => !!r.fp !== !!r.q).map(r => r.seed);
        result.lowOverlapSeeds = rows.filter(r => r.fp && r.q && overlap(r.fp, r.q) < .5).map(r => r.seed);
        return result;
    });
}

if (require.main === module) {
    const [task, ...models] = process.argv.slice(2);
    if (!task || !models.length) throw Error('Usage: node palm-check.cjs hand_landmarker.task palm-uint8io.tflite [...]');
    console.log(JSON.stringify(compare(task, models), null, 2));
}
module.exports = {decode, summary, compare};
