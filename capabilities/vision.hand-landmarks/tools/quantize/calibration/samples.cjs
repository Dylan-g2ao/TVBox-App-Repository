'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {hand} = require('./hand.cjs');

function uint(n) {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
}

function chunk(name, data) {
    const body = Buffer.concat([Buffer.from(name), data]);
    return Buffer.concat([uint(data.length), body, uint(zlib.crc32(body))]);
}

// Encode RGB8 scanlines with filter type zero for a dependency-free Android test image.
function png(width, height, rgb) {
    const stride = width * 3;
    const rows = Buffer.alloc((stride + 1) * height);
    for (let y = 0; y < height; y++) {
        rgb.copy(rows, 1 + y * (stride + 1), y * stride, (y + 1) * stride);
    }
    return Buffer.concat([
        Buffer.from('89504e470d0a1a0a', 'hex'),
        chunk('IHDR', Buffer.concat([uint(width), uint(height), Buffer.from([8, 2, 0, 0, 0])])),
        chunk('IDAT', zlib.deflateSync(rows, {level: 9})),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

function preview(rgb) {
    const frame = Buffer.alloc(640 * 480 * 3);
    const coord = x => Math.max(0, Math.min(223, Math.floor(112 + x * 224 / 426)));
    for (let y = 0; y < 480; y++) {
        const row = coord(y - 240) * 224;
        for (let x = 0; x < 640; x++) {
            const from = (row + coord(x - 320)) * 3, to = (y * 640 + x) * 3;
            for (let c = 0; c < 3; c++) frame[to + c] = rgb[from + c];
        }
    }
    return frame;
}

function write(infer, dir) {
    // Separate seeds from the range-fitting loop. No sample is dropped based on its score.
    for (const id of [25, 30, 35, 45, 50, 55, 65, 70]) {
        const rgb = Buffer.from(hand(id, true).map(x => Math.round(x * 255)));
        const prefix = path.join(dir, 'hand-' + id);
        const outputs = infer(Float32Array.from(rgb, x => x / 255));
        fs.writeFileSync(prefix + '-224.rgb', rgb);
        fs.writeFileSync(prefix + '-224.png', png(224, 224, rgb));
        fs.writeFileSync(prefix + '-640.png', png(640, 480, preview(rgb)));
        fs.writeFileSync(prefix + '-fp32.json', JSON.stringify(outputs));
    }
}

module.exports = {write};
