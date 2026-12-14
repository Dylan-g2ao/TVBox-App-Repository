(() => {
    if (window !== window.top) return;

    function capture(kind) {
        let stream = null;
        let pending = null;
        let session = 0;

        function stop() {
            session++;
            pending = null;
            stream?.getTracks().forEach(track => track.stop());
            stream = null;
        }

        function start(constraints = true) {
            if (stream?.active) return Promise.resolve(stream);
            if (pending) return pending;
            if (document.hidden || !navigator.mediaDevices?.getUserMedia) {
                return Promise.reject(new DOMException("Capture unavailable", "NotAllowedError"));
            }
            if (kind === "video" && (constraints === true || (constraints && typeof constraints === "object"))) {
                // Prefer the HIK's 30 fps mode without excluding slower USB cameras or
                // overriding the application's own frame rate / power budget.
                constraints = {frameRate: {ideal: 30}, ...constraints};
                // A saved lens preference must not exclude the box's only attached camera.
                for (const key of ["facingMode", "deviceId"]) {
                    const exact = constraints[key]?.exact;
                    if (exact !== undefined) constraints[key] = {ideal: exact};
                }
            }
            const current = ++session;
            pending = navigator.mediaDevices.getUserMedia({[kind]: constraints}).then(result => {
                if (current !== session || document.hidden) {
                    result.getTracks().forEach(track => track.stop());
                    throw new DOMException("Capture stopped", "AbortError");
                }
                stream = result;
                return stream;
            }).finally(() => {
                if (current === session) pending = null;
            });
            return pending;
        }
        return Object.freeze({start, stop});
    }

    const videoCapture = capture("video");
    let preview = null;
    let cameraGeneration = 0;

    function stopCamera() {
        cameraGeneration++;
        if (preview) preview.stop();
        else videoCapture.stop();
    }

    function startPreview(video, {constraints = true, onState} = {}) {
        const generation = ++cameraGeneration;
        preview?.stop();
        const aborted = () => new DOMException("Preview stopped", "AbortError");
        // A previous session's stopped callback can synchronously start its own preview.
        if (cameraGeneration !== generation || document.hidden) return Promise.reject(aborted());

        return new Promise((resolve, reject) => {
            let stream, track, openTimer, watchdog, frameCallback;
            let previousSequence = null;
            let live = false;
            let lastFrameAt;
            const session = {stop: () => finish()};
            preview = session;

            function notify(state, details = {}) {
                try { onState?.({state, ...details}); }
                catch (error) { console.warn("Camera preview state callback failed", error); }
            }
            function finish(code, cause) {
                if (preview !== session) return;
                preview = null;
                clearTimeout(openTimer);
                clearInterval(watchdog);
                if (frameCallback != null) video.cancelVideoFrameCallback?.(frameCallback);
                track?.removeEventListener("ended", ended);
                if (stream && video.srcObject === stream) {
                    video.pause();
                    video.srcObject = null;
                }
                videoCapture.stop();
                reject(code ? Object.assign(new Error(cause?.message || code), {code}) : aborted());
                if (code) notify("error", {code});
                else notify("stopped");
            }
            function ended() { finish("ended"); }
            function ownsVideo() {
                if (preview !== session) return false;
                if (video.srcObject === stream) return true;
                finish();
                return false;
            }
            function observe(sequence, width, height) {
                if (track.muted || track.readyState !== "live" || video.readyState < 2 ||
                    !(width > 2 && height > 2) || !Number.isFinite(sequence)) {
                    previousSequence = null;
                    return;
                }
                const advancing = previousSequence !== null && sequence > previousSequence;
                previousSequence = sequence;
                if (!advancing) return;
                lastFrameAt = performance.now();
                if (!live) {
                    live = true;
                    resolve(stream);
                    notify("live", {width, height});
                }
            }
            function frameArrived(_, metadata) {
                if (!ownsVideo()) return;
                observe(metadata.mediaTime, metadata.width, metadata.height);
                if (preview === session) frameCallback = video.requestVideoFrameCallback(frameArrived);
            }
            function poll() {
                if (!ownsVideo()) return;
                if (track.readyState !== "live") return ended();
                if (frameCallback == null) {
                    const quality = video.getVideoPlaybackQuality?.();
                    const count = quality ? quality.totalVideoFrames - quality.droppedVideoFrames : video.webkitDecodedFrameCount;
                    observe(count > 0 ? count : NaN, video.videoWidth, video.videoHeight);
                }
                if (performance.now() - lastFrameAt >= (live ? 4000 : 12000)) {
                    finish(live ? "stalled" : "no-frames");
                }
            }
            async function open() {
                notify("opening");
                if (preview !== session) return;
                if (!navigator.mediaDevices?.getUserMedia || typeof video?.play !== "function" ||
                    (typeof video.requestVideoFrameCallback !== "function" &&
                     typeof video.getVideoPlaybackQuality !== "function" && typeof video.webkitDecodedFrameCount !== "number")) {
                    return finish("unsupported");
                }
                const initialSource = video.srcObject;
                openTimer = setTimeout(() => finish("open-timeout"), 45000);
                try {
                    const result = await videoCapture.start(constraints);
                    if (preview !== session) return;
                    clearTimeout(openTimer);
                    if (video.srcObject !== initialSource) return finish();
                    stream = result;
                    track = stream.getVideoTracks()[0];
                    if (!track || track.readyState !== "live") return ended();
                    track.addEventListener("ended", ended);
                    video.muted = true;
                    video.playsInline = true;
                    video.srcObject = stream;
                    lastFrameAt = performance.now();
                    if (typeof video.requestVideoFrameCallback === "function") {
                        frameCallback = video.requestVideoFrameCallback(frameArrived);
                    }
                    watchdog = setInterval(poll, 250);
                    notify("waiting");
                    if (ownsVideo()) await video.play();
                } catch (error) {
                    if (stream && video.srcObject !== stream) return finish();
                    const codes = {NotFoundError: "no-device", DevicesNotFoundError: "no-device",
                        NotAllowedError: "permission-denied", SecurityError: "permission-denied"};
                    finish(codes[error.name] || "open-failed", error);
                }
            }
            open();
        });
    }

    const camera = Object.freeze({start: videoCapture.start, startPreview, stop: stopCamera});
    const microphone = capture("audio");
    let player = null;
    function stopSound() {
        if (!player) return;
        player.pause();
        player.removeAttribute("src");
        player.load();
        player = null;
    }
    const speaker = Object.freeze({
        async play(src) {
            stopSound();
            if (document.hidden) throw new DOMException("Page is hidden", "NotAllowedError");
            const audio = new Audio(src);
            player = audio;
            try {
                await audio.play();
            } catch (error) {
                if (player === audio) stopSound();
                throw error;
            }
        },
        stop: stopSound
    });
    Object.defineProperties(window, {
        TVBoxCamera: {value: camera},
        TVBoxMicrophone: {value: microphone},
        TVBoxSpeaker: {value: speaker}
    });
    function stopAll() {
        camera.stop();
        microphone.stop();
        stopSound();
    }
    window.addEventListener("pagehide", stopAll);
    document.addEventListener("visibilitychange", () => { if (document.hidden) stopAll(); });
})();
