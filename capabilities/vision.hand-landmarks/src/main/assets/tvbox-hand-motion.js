(() => {
    "use strict";
    if (window !== window.top || window.TVBoxHandMotion) return;

    function create({
        width = 1, height = 1, mirrorX = true, maxGapMs = 250, maxStep = 0.6,
        minDistance = 0.004 * Math.max(width, height),
        swipeDistance = 0.08 * Math.max(width, height),
        swipeSpeed = 0.6 * Math.max(width, height),
    } = {}) {
        if (![width, height, maxGapMs, maxStep, swipeDistance, swipeSpeed].every(
            value => Number.isFinite(value) && value > 0
        ) || !Number.isFinite(minDistance) || minDistance < 0 || typeof mirrorX !== "boolean") {
            throw new RangeError("Invalid hand motion options");
        }
        let lastTime = -Infinity;
        let previous, anchor, swipe;

        function disconnect() {
            previous = anchor = swipe = null;
        }
        function reset() {
            disconnect();
            lastTime = -Infinity;
        }
        function movement(point) {
            const dx = point.x - anchor.x, dy = point.y - anchor.y;
            const distance = Math.hypot(dx, dy);
            // Preserve the anchor through tiny movements. Only net displacement counts.
            if (distance <= minDistance + Number.EPSILON * Math.max(width, height) * 4) {
                swipe = null;
                return null;
            }
            const durationMs = point.timeMs - anchor.timeMs;
            const speed = 1000 * distance / durationMs;
            const direction = Math.abs(dx) >= Math.abs(dy)
                ? (dx < 0 ? "left" : "right") : (dy < 0 ? "up" : "down");
            if (speed < swipeSpeed) swipe = null;
            else if (!swipe || swipe.direction !== direction) {
                swipe = {direction, start: anchor, emitted: false};
            }
            const fired = !!swipe && !swipe.emitted &&
                Math.hypot(point.x - swipe.start.x, point.y - swipe.start.y) >= swipeDistance;
            if (fired) swipe.emitted = true;
            const from = {x: anchor.x, y: anchor.y};
            anchor = point;
            return {from, to: {x: point.x, y: point.y}, dx, dy, distance,
                durationMs, speed, direction, swipe: fired};
        }
        function update(frame) {
            if (!frame || frame.type !== "frame" || !Number.isFinite(frame.timeMs) ||
                frame.timeMs < 0 || frame.timeMs <= lastTime) return null;
            const {timeMs, points} = frame;
            // Even a loss frame advances the clock, so late points cannot reconnect the stroke.
            lastTime = timeMs;
            const tip = Array.isArray(points) && points.length === 21 && points[8];
            if (!Array.isArray(tip) || !Number.isFinite(tip[0]) || !Number.isFinite(tip[1]) ||
                tip[0] < 0 || tip[0] > 1 || tip[1] < 0 || tip[1] > 1) {
                disconnect();
                return {present: false, timeMs, discontinuity: true, segment: null};
            }
            const x = (mirrorX ? 1 - tip[0] : tip[0]) * width;
            const y = tip[1] * height;
            const arrival = performance.now();
            if (previous && (timeMs - previous.timeMs >= maxGapMs ||
                arrival - previous.arrival >= maxGapMs ||
                Math.hypot((x - previous.x) / width, (y - previous.y) / height) > maxStep)) {
                disconnect();
            }
            const point = {x, y, timeMs, arrival};
            const discontinuity = !previous;
            const segment = discontinuity ? null : movement(point);
            if (discontinuity) anchor = point;
            previous = point;
            return {present: true, x, y, timeMs, discontinuity, segment};
        }
        return Object.freeze({update, reset});
    }
    Object.defineProperty(window, "TVBoxHandMotion", {value: Object.freeze({create})});
})();
