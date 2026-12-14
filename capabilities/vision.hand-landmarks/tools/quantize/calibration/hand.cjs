'use strict';

// Generate hand-shaped 224×224 RGB tensors without photographs, camera access,
// or external assets. Distances use the same pixel space as the landmark model.
function hand(seed, smooth = false) {
    let state = (seed * 11517 + 1) >>> 0;
    const random = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296);
    const w = 224, h = 224, n = w * h, depth = new Float32Array(n);
    const angle = seed === 0 ? 0 : (random() - .5) * .67;
    const scale = seed === 0 ? 1 : .78 + random() * .34;
    const cx = seed === 0 ? 112 : 112 + 28 * (random() - .5);
    const cy = seed === 0 ? 112 : 112 + 28 * (random() - .5);
    const mirror = seed % 2 ? -1 : 1;
    const spread = seed === 0 ? 1 : .25 + random() * .97;

    function transform(x, y) {
        x = (x - 112) * mirror * scale;
        y = (y - 112) * scale;
        return [cx + Math.cos(angle) * x - Math.sin(angle) * y, cy + Math.sin(angle) * x + Math.cos(angle) * y];
    }
    // A tapered capsule adds the visible surface of one segment to the depth map.
    function capsule(x0, y0, x1, y1, r0, r1, rise = 0, width = 1) {
        [x0, y0] = transform(x0, y0);
        [x1, y1] = transform(x1, y1);
        r0 *= scale;
        r1 *= scale;
        const dx = x1 - x0, dy = y1 - y0, denom = dx * dx + dy * dy || 1;
        const max = Math.max(r0, r1) * Math.max(width, 1) + 2;
        const xMin = Math.max(0, Math.floor(Math.min(x0, x1) - max));
        const xMax = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + max));
        const yMin = Math.max(0, Math.floor(Math.min(y0, y1) - max));
        const yMax = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + max));
        for (let y = yMin; y <= yMax; y++) {
            for (let x = xMin; x <= xMax; x++) {
                const t = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / denom));
                const rad = r0 + (r1 - r0) * t;
                const d = ((x - x0 - t * dx) / width) ** 2 + (y - y0 - t * dy) ** 2;
                const z = rad * rad - d;
                if (z > 0) depth[y * w + x] = Math.max(depth[y * w + x], Math.sqrt(z) + rise);
            }
        }
    }
    capsule(114, 166, 118, 251, 20, 24, 1, 1.12);
    capsule(114, 149, 114, 105, 28, 31, -1, 1.14);
    capsule(96, 124, 102, 151, 17, 17, 5);
    capsule(96, 134, 72, 119, 14, 10, 3);
    capsule(72, 119, 60, 99, 10, 8, 3);
    capsule(60, 99, 50 - (spread - .6) * 11, 89, 8, 7, 3);
    const fingers = [[87, 69, -19, 8.8], [105.5, 80, -4, 9.2], [124, 71, 13, 8.8], [140, 53, 29, 7.5]];
    for (const [j, [px, length, dx, rad]] of fingers.entries()) {
        const sy = j === 3 ? 106 : 98;
        const bend = seed > 2 && seed % 4 === 0 && j > 0 ? .28 : seed === 0 ? 1 : .84 + random() * .21;
        const ex = px + spread * dx, ey = sy - length * bend;
        const mx = px + (ex - px) * .49 + (random() - .5) * 4, my = sy + (ey - sy) * .5;
        capsule(px, sy + 5, mx, my, rad, rad * .9, 4);
        capsule(mx, my, ex, ey, rad * .9, rad * .76, 4);
    }
    const out = new Float32Array(n * 3), level = seed === 0 ? .93 : .56 + random() * .43;
    const bg = (seed % 5 === 0) ? .15 : random() * .6 + .15, light = random() * 2 - 1;
    const color = [[1, .74, .59], [1, .79, .68], [.89, .61, .46]][seed % 3];
    for (let i = 0; i < n; i++) {
        const x = i % w, y = i / w | 0;
        const sx = ((depth[i - 1] || 0) - (depth[i + 1] || 0)) * .5;
        const sy = ((depth[i - w] || 0) - (depth[i + w] || 0)) * .5;
        const surface = (.62 + .21 * (1 / Math.sqrt(1 + sx * sx + sy * sy))
            + .12 * Math.tanh(light * sx - sy) + .035 * Math.sin(x / 18) + .03 * Math.sin(y / 7)) * level;
        const background = bg + .08 * (x - 112) / 112 + .04 * Math.cos(y / 27);
        const noise = smooth ? 0 : (random() - .5) * .045;
        for (let c = 0; c < 3; c++) {
            const value = depth[i] > 0 ? surface * color[c] : background * (.91 + c * .05);
            out[i * 3 + c] = Math.min(1, Math.max(0, value + noise));
        }
    }
    return out;
}

module.exports = {hand};
