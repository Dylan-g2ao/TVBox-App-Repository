'use strict';

// Check numerical agreement only. The synthetic fixtures have no annotated truth.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {unzip, parse} = require('../formats.cjs');
const {evaluator} = require('./landmarks.cjs');
const {hand} = require('./hand.cjs');

function compare(fp, u8) {
    const reference = evaluator(fp), candidate = evaluator(u8);
    const mean = a => a.reduce((sum, v) => sum + v, 0) / a.length;
    const rows = [];
    for (const seed of [25, 30, 35, 45, 50, 55, 65, 70]) {
        // Same rounded RGB8 sample as samples.cjs, normalized before both passes.
        const input = hand(seed, true).map(v => Math.round(v * 255) / 255);
        const a = reference(input), b = candidate(input);
        assert.ok(a.length === 128 && b.length === 128 && a.every(Number.isFinite) && b.every(Number.isFinite));
        const xy = Array.from({length: 21}, (_, i) => {
            const x = 3 * i;
            return Math.hypot(a[x] - b[x], a[x + 1] - b[x + 1]);
        });
        rows.push({seed, fp32Presence: a[63], uint8Presence: b[63], meanXY: mean(xy), indexTipXY: xy[8]});
    }
    return {
        samples: rows.length,
        fp32Positive: rows.filter(row => row.fp32Presence >= .5).length,
        uint8Positive: rows.filter(row => row.uint8Presence >= .5).length,
        meanXY: mean(rows.map(row => row.meanXY)),
        indexTipXY: mean(rows.map(row => row.indexTipXY)),
        rows,
    };
}

if (require.main === module) {
    const [task, model] = process.argv.slice(2);
    if (!task || !model) throw Error('Usage: node check.cjs hand_landmarker.task landmark-uint8io.tflite');
    const fp = unzip(fs.readFileSync(task)).get('hand_landmarks_detector.tflite');
    const u8 = fs.readFileSync(model);
    assert.equal(parse(fp).tensors[0].type, 0, 'Reference task must contain the original float model');
    assert.equal(parse(u8).tensors[0].type, 3, 'Candidate must have UINT8 inputs');
    console.log(JSON.stringify(compare(fp, u8), null, 2));
}

module.exports = {compare};
