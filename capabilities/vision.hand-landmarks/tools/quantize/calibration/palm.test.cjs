'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {decode, summary} = require('./palm-check.cjs');
const {scene} = require('./palm.cjs');

function output() {
    return {
        boxes: new Float32Array(2016 * 18),
        scores: new Float32Array(2016).fill(-2),
    };
}

test('letterbox keeps the same black bars for translated hands', () => {
    const input = scene(24, 340, 110, 35);
    const bar = 192 * 24 * 3;
    assert.equal(input.length, 192 * 192 * 3);
    assert.ok(input.subarray(0, bar).every(v => v === 0));
    assert.ok(input.subarray(-bar).every(v => v === 0));
    assert.ok(input.subarray(bar, -bar).some(v => v > 0));
});

test('no detection below the probability threshold or with a degenerate box', () => {
    const pred = output();
    assert.equal(decode(pred), null);
    pred.scores[0] = 2;
    assert.equal(decode(pred), null);
});

test('both SSD feature maps are decoded and distant candidates are excluded', () => {
    const pred = output();
    const fine = 2 * (24 + 1);
    const coarse = 1152;
    pred.scores[fine] = pred.scores[coarse] = 0;
    pred.boxes.set([0, 0, 32, 32], 18 * fine);
    pred.boxes.set([0, 0, 32, 32], 18 * coarse);
    pred.scores[2015] = 0;
    pred.boxes.set([0, 0, 16, 16], 18 * 2015);
    assert.deepEqual(decode(pred), {x: 10, y: 10, w: 32, h: 32, score: .5});
});

test('counting detections alone does not hide a missed region', () => {
    const fp = {x: 20, y: 30, w: 16, h: 16};
    const result = summary([{fp, q: fp}, {fp, q: {...fp, x: 90}}, {fp, q: null}]);
    assert.equal(result.fpPositive, 3);
    assert.equal(result.paired, 2);
    assert.equal(result.pairedAtIoU50, 1);
    assert.equal(result.meanBoxIoU, .5);
    assert.equal(result.maxCenterDistance, 70);
});
