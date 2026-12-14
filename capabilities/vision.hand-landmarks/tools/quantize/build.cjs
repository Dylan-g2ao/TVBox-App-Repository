'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {parseArgs} = require('node:util');
const {gzipSync, gunzipSync} = require('node:zlib');
const {createHash} = require('node:crypto');
const {unzip, zip} = require('./formats.cjs');
const {buildModel, half} = require('./model.cjs');
const {buildPalm} = require('./palm-model.cjs');
const {calibrate} = require('./calibration/palm.cjs');

const moduleDir = path.resolve(__dirname, '../..');
const {values} = parseArgs({options: {
    task: {type: 'string', default: path.join(moduleDir, 'build/generated/assets/prepareDebugHandModelAssets/hand_landmarker.task')},
    ranges: {type: 'string', default: path.join(__dirname, 'ranges.json')},
    scales: {type: 'string', default: path.join(__dirname, 'scales.json')},
    palm: {type: 'boolean', default: false},
    out: {type: 'string', default: path.join(moduleDir, 'build/quantized')},
    io: {type: 'string', default: 'both'},
}});
assert.ok(['float', 'uint8', 'both'].includes(values.io), 'Use --io float, uint8 or both');
const sha = b => createHash('sha256').update(b).digest('hex');
const task = unzip(fs.readFileSync(values.task));
const palmName = 'hand_detector.tflite', landmarkName = 'hand_landmarks_detector.tflite';
const palm = task.get(palmName), landmark = task.get(landmarkName);
assert.equal(sha(landmark), '6acda74af3fbf40e68265c20c7394b2bad81a16a481dcd79ad7a081887c3d6b9');
assert.equal(sha(palm), '945f713bc23570bd4ed60f848c401dc8eaf95713183d43ba14cf12e467d27a7d');
const ranges = JSON.parse(fs.readFileSync(values.ranges, 'utf8'));
const gains = JSON.parse(fs.readFileSync(values.scales, 'utf8'));
const calibration = values.palm && calibrate(values.task);
fs.mkdirSync(values.out, {recursive: true});

// Each row specifies destination, source, count and float32 scale bits. Scale 0
// copies unmodified palm bytes in the baseline. Quantized palm parameters
// stay in the template. Other rows read FP16 landmark kernels in order.
function emit(name, original, rows) {
    const file = path.join(values.out, name);
    const empty = Buffer.from(original);
    let end = 0;
    for (const [dst, src, n, bits] of rows) {
        assert.ok(dst >= end && dst + n <= original.length);
        assert.ok(src >= 0 && (bits ? src + 2 * n <= landmark.length : src + n <= palm.length));
        empty.fill(0, dst, dst + n);
        end = dst + n;
    }
    const compact = gzipSync(empty, {level: 9});
    const check = gunzipSync(compact);
    for (const [dst, src, n, bits] of rows) {
        if (!bits) {
            palm.copy(check, dst, src, src + n);
            continue;
        }
        const b = Buffer.alloc(4);
        b.writeUInt32LE(bits);
        const scale = b.readFloatLE();
        for (let i = 0; i < n; i++) {
            const weight = half(landmark, src + i * 2);
            check[dst + i] = Math.min(255, Math.max(0, Math.round(weight / scale) + 128));
        }
    }
    assert.equal(sha(check), sha(original));
    fs.writeFileSync(file, original);
    fs.writeFileSync(file + '.map', rows.map(row => row.join(' ')).join('\n') + '\n');
    fs.writeFileSync(file + '.zero.gz', compact);
    fs.writeFileSync(file + '.sha256', sha(original) + '\n');
    console.log(name, sha(original), 'compressed bytes', compact.length);
}

for (const io of ['float', 'uint8']) {
    if (values.io !== 'both' && io !== values.io) continue;
    const name = (values.palm ? 'palm-' : 'landmark-') + io + 'io';
    const {result, rows} = buildModel(landmark, ranges, io === 'float', gains);
    const detector = values.palm ? buildPalm(palm, calibration, io === 'float') : palm;
    const {data, offsets} = zip([[palmName, detector], [landmarkName, result]], Buffer.alloc(0), 4);
    assert.deepEqual(unzip(data).get(palmName), detector);
    assert.deepEqual(unzip(data).get(landmarkName), result);
    if (values.palm) fs.writeFileSync(path.join(values.out, name + '.tflite'), detector);
    else emit(name + '.tflite', result, rows);
    emit(name + '.task', data, [
        ...(values.palm ? [] : [[offsets.get(palmName), 0, palm.length, 0]]),
        ...rows.map(([dst, ...fields]) => [dst + offsets.get(landmarkName), ...fields]),
    ]);
}
