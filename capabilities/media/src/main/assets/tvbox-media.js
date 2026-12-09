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
            if (kind === "video" && constraints && typeof constraints === "object") {
                constraints = {...constraints};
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

    const camera = capture("video");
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
