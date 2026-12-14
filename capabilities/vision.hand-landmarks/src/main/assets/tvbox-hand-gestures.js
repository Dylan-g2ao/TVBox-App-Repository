(() => {
    if (window !== window.top || "TVBoxHandGestures" in window) return;

    const UNKNOWN = "unknown";
    const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const coordinate = x => Number.isFinite(x) && x >= 0 && x <= 1;

    // Use reach and the length along the joints, independent of handedness and rotation.
    function finger(points, base, palm) {
        const [root, middle, distal, tip] = points.slice(base, base + 4);
        const path = distance(root, middle) + distance(middle, distal) + distance(distal, tip);
        if (path < 0.18 * palm || path > 2 * palm) return UNKNOWN;
        const reach = distance(root, tip);
        const outward = distance(points[0], tip) - distance(points[0], middle);
        if (reach >= 0.86 * path && reach > 0.4 * palm && outward > 0.09 * palm) return "straight";
        if (reach < 0.72 * palm && (outward < -0.06 * palm || reach < 0.55 * path)) return "bent";
        return UNKNOWN;
    }

    function classify(points, pinching) {
        if (!Array.isArray(points) || points.length !== 21) return null;
        for (const point of points) {
            if (!Array.isArray(point) || point.length !== 2 ||
                !coordinate(point[0]) || !coordinate(point[1])) return null;
        }
        const width = distance(points[5], points[17]);
        const height = distance(points[0], points[9]);
        const palm = Math.max(width, height);
        if (palm < 0.02 || Math.min(width, height) < 0.25 * palm) return null;

        const fingers = [5, 9, 13, 17].map(i => finger(points, i, palm));
        const [index, middle, ring, pinky] = fingers;
        const thumbNearPalm = distance(points[4], points[5]) < 0.85 * palm;
        // A closed fist can also bring the thumb and index fingertips together.
        if (fingers.every(f => f === "bent")) return thumbNearPalm ? "fist" : UNKNOWN;
        if (distance(points[4], points[8]) <= (pinching ? 0.3 : 0.22) * palm &&
            distance(points[8], points[0]) > 0.8 * palm) return "pinch";
        if (fingers.every(f => f === "straight")) return "open_palm";
        if (index === "straight" && middle === "straight" && ring === "bent" && pinky === "bent" &&
            thumbNearPalm && distance(points[8], points[12]) > Math.max(0.34 * palm, 1.3 * distance(points[5], points[9]))) {
            return "victory";
        }
        return UNKNOWN;
    }

    function create({minHoldMs = 100, maxGapMs = 250} = {}) {
        if (!Number.isFinite(minHoldMs) || minHoldMs < 0 ||
            !Number.isFinite(maxGapMs) || maxGapMs <= 0) throw new RangeError("Invalid gesture timing");
        let previous = null, lastArrival = 0, candidate = UNKNOWN, since = 0, stable = UNKNOWN;
        function clear() { candidate = stable = UNKNOWN; since = 0; }
        function reset() { previous = null; clear(); }
        function update(frame) {
            const timeMs = frame?.timeMs;
            if (frame?.type !== "frame" || !Number.isFinite(timeMs) || timeMs < 0) {
                clear();
                return null;
            }
            if (previous !== null && timeMs <= previous) return null;
            const now = performance.now();
            if (previous !== null && (timeMs - previous >= maxGapMs || now - lastArrival >= maxGapMs)) clear();
            previous = timeMs;
            lastArrival = now;
            const result = classify(frame.points, candidate === "pinch");
            const next = result ?? UNKNOWN;
            if (next !== candidate) {
                candidate = next;
                since = timeMs;
            }
            const gesture = timeMs - since >= minHoldMs ? candidate : UNKNOWN;
            const changed = gesture !== stable;
            stable = gesture;
            return {present: result !== null, gesture, changed, timeMs};
        }
        return Object.freeze({update, reset});
    }

    Object.defineProperty(window, "TVBoxHandGestures", {value: Object.freeze({create})});
})();
