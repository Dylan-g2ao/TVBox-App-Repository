(() => {
    if (window !== window.top || window.TVBoxHandPointer) return;

    function create({width = 1, height = 1, mirrorX = true, dwellMs = 500, maxGapMs = 250} = {}) {
        if (![width, height, dwellMs, maxGapMs].every(n => Number.isFinite(n) && n > 0)) {
            throw new RangeError("Pointer size and time thresholds must be positive finite numbers");
        }

        let previousTime = null, previousArrival = null;
        let target = null, held = 0;

        function reset() {
            previousTime = previousArrival = target = null;
            held = 0;
        }

        function update(frame, hitTest) {
            if (frame?.type !== "frame") return null;
            const {timeMs, points} = frame;
            if (!Number.isFinite(timeMs) || timeMs < 0 ||
                (previousTime !== null && timeMs <= previousTime)) return null;

            const tip = Array.isArray(points) && points.length === 21 && points[8];
            const active = Array.isArray(tip) && tip.length === 2 && tip.every(Number.isFinite);
            const x = active ? Math.min(1, Math.max(0, mirrorX ? 1 - tip[0] : tip[0])) * width : null;
            const y = active ? Math.min(1, Math.max(0, tip[1])) * height : null;
            const id = active && hitTest ? hitTest(x, y) : null;
            const next = Number.isFinite(id) || (typeof id === "string" && id.length) ? id : null;

            // Native frame times measure the hold. WebView arrival times only detect stalls.
            const now = performance.now();
            const continuous = next !== null && next === target && previousTime !== null &&
                timeMs - previousTime < maxGapMs && now - previousArrival < maxGapMs;
            const before = held;
            held = continuous ? Math.min(dwellMs, held + timeMs - previousTime) : 0;
            previousTime = timeMs;
            previousArrival = now;
            target = next;
            return {active, x, y, timeMs, target, dwellMs: held, progress: held / dwellMs,
                triggered: before < dwellMs && held >= dwellMs};
        }

        return Object.freeze({update, reset});
    }

    Object.defineProperty(window, "TVBoxHandPointer", {value: Object.freeze({create})});
})();
