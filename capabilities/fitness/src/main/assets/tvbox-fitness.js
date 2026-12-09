(() => {
    if (window !== window.top) return;

    // Derive elapsed time from a monotonic clock, independent of rendering cadence.
    let phase = "idle";
    let duration = null;
    let accumulated = 0;
    let since = 0;
    function read() {
        let elapsedMs = accumulated;
        if (phase === "running") elapsedMs += performance.now() - since;
        if (duration !== null && elapsedMs >= duration) {
            accumulated = elapsedMs = duration;
            phase = "finished";
        }
        return {state: phase, elapsedMs, remainingMs: duration === null ? null : duration - elapsedMs};
    }
    function pause() {
        const current = read();
        if (phase === "running") {
            accumulated = current.elapsedMs;
            phase = "paused";
        }
        return read();
    }
    const timer = {
        start(durationMs = null) {
            if (durationMs !== null && (!Number.isFinite(durationMs) || durationMs <= 0)) {
                throw new RangeError("durationMs must be positive");
            }
            if (document.hidden) throw new Error("inactive");
            duration = durationMs;
            accumulated = 0;
            since = performance.now();
            phase = "running";
            return read();
        },
        read, pause,
        resume() {
            if (phase === "paused" && !document.hidden) {
                since = performance.now();
                phase = "running";
            }
            return read();
        },
        reset() { duration = null; accumulated = 0; phase = "idle"; return read(); }
    };

    function angle(frame, a, b, c, minConfidence = 0.6) {
        if (!frame || !(frame.width > 0 && frame.height > 0) ||
            !Number.isFinite(minConfidence) || minConfidence < 0 || minConfidence > 1) return null;
        const joints = [a, b, c].map(index => frame.points?.[index]);
        if (joints.some(p => !p || !p.every(Number.isFinite) || !(p[2] >= minConfidence) ||
            p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1)) return null;
        const [first, pivot, last] = joints;
        const ax = (first[0] - pivot[0]) * frame.width;
        const ay = (first[1] - pivot[1]) * frame.height;
        const cx = (last[0] - pivot[0]) * frame.width;
        const cy = (last[1] - pivot[1]) * frame.height;
        const length = Math.hypot(ax, ay) * Math.hypot(cx, cy);
        if (!length) return null;
        return Math.acos(Math.max(-1, Math.min(1, (ax * cx + ay * cy) / length))) * 180 / Math.PI;
    }

    function createCounter({low, high, minHoldMs = 120, maxGapMs = 1000}) {
        if (![low, high, minHoldMs, maxGapMs].every(Number.isFinite) ||
            low < 0 || low >= high || high > 180 || minHoldMs < 0 || maxGapMs <= 0) {
            throw new RangeError("Invalid thresholds or timing");
        }
        let count = 0;
        let stage = "awaitHigh";
        let entered = null;
        let previous = null;
        function loseTracking() { stage = "awaitHigh"; entered = null; }
        return Object.freeze({
            get count() { return count; },
            interrupt() { previous = null; loseTracking(); },
            reset() { count = 0; previous = null; loseTracking(); },
            update(degrees, timeMs) {
                if (!Number.isFinite(timeMs) || (previous !== null && timeMs <= previous)) return count;
                if (previous !== null && timeMs - previous > maxGapMs) loseTracking();
                previous = timeMs;
                if (!Number.isFinite(degrees) || degrees < 0 || degrees > 180) {
                    loseTracking();
                    return count;
                }
                const crossed = stage === "awaitLow" ? degrees <= low : degrees >= high;
                if (!crossed) entered = null;
                else {
                    if (entered === null) entered = timeMs;
                    if (timeMs - entered >= minHoldMs) {
                        if (stage === "returnHigh") count++;
                        stage = stage === "awaitLow" ? "returnHigh" : "awaitLow";
                        entered = null;
                    }
                }
                return count;
            }
        });
    }
    Object.defineProperties(window, {
        TVBoxTimer: {value: Object.freeze(timer)},
        TVBoxReps: {value: Object.freeze({angle, create: createCounter})}
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
    window.addEventListener("pagehide", pause);

    const channel = window.TVBoxPoseChannel;
    if (!channel) return;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", {willReadFrequently: true});
    let serial = 0;
    let pending = null;
    channel.onmessage = event => {
        const reply = JSON.parse(event.data);
        if (!pending || reply.id !== pending.id) return;
        const {resolve, reject, width, height, timeMs} = pending;
        pending = null;
        if (reply.error) reject(new Error(reply.error));
        else resolve({width, height, timeMs, points: reply.points});
    };

    async function detect(source) {
        if (pending) throw new Error("busy");
        if (document.hidden) throw new Error("inactive");
        const video = source instanceof HTMLVideoElement;
        if (!context || (!video && !(source instanceof HTMLCanvasElement)) || (video && source.readyState < 2)) {
            throw new Error("frame-not-ready");
        }
        const w = video ? source.videoWidth : source.width;
        const h = video ? source.videoHeight : source.height;
        if (!w || !h) throw new Error("frame-not-ready");
        const scale = Math.min(1, 480 / Math.max(w, h));
        const width = Math.max(1, Math.round(w * scale));
        const height = Math.max(1, Math.round(h * scale));
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        const timeMs = performance.now();
        context.drawImage(source, 0, 0, width, height);
        const pixels = context.getImageData(0, 0, width, height).data;
        // Three little-endian int32s precede the tightly packed RGBA pixels.
        const packet = new ArrayBuffer(12 + pixels.byteLength);
        const header = new DataView(packet);
        const id = ++serial;
        header.setInt32(0, id, true);
        header.setInt32(4, width, true);
        header.setInt32(8, height, true);
        new Uint8Array(packet, 12).set(pixels);
        return new Promise((resolve, reject) => {
            pending = {id, width, height, timeMs, resolve, reject};
            try { channel.postMessage(packet); }
            catch (error) { pending = null; reject(error); }
        });
    }
    function stop() {
        if (pending) pending.reject(new Error("stopped"));
        pending = null;
        channel.postMessage("stop");
    }
    Object.defineProperty(window, "TVBoxPose", {value: Object.freeze({detect, stop})});
    document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
    window.addEventListener("pagehide", stop);
})();
