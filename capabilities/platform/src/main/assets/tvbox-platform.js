(() => {
    if (window !== window.top || !window.TVBoxPlatformChannel) return;
    const channel = window.TVBoxPlatformChannel;
    let sequence = 0;
    const pending = new Map();
    channel.onmessage = event => {
        const {id, value, error} = JSON.parse(event.data);
        const request = pending.get(id);
        if (!request) return;
        pending.delete(id);
        if (error) request.reject(new Error(error));
        else request.resolve(value);
    };
    function request(action, fields = {}) {
        return new Promise((resolve, reject) => {
            if (document.hidden) throw new Error("应用不在前台");
            const id = ++sequence;
            const message = JSON.stringify({id, action, ...fields});
            pending.set(id, {resolve, reject});
            try { channel.postMessage(message); }
            catch (error) { pending.delete(id); reject(error); }
        });
    }
    Object.defineProperties(window, {
        TVBoxSpeech: {value: Object.freeze({recognize: () => request("recognize")})},
        TVBoxTTS: {value: Object.freeze({speak: text => request("speak", {text}), stop: () => request("stopSpeech")})},
        TVBoxAppStorage: {value: Object.freeze({
            get: key => request("get", {key}),
            set: (key, value) => request("set", {key, value}),
            remove: key => request("remove", {key})
        })}
    });
    window.addEventListener("pagehide", () => {
        for (const {reject} of pending.values()) reject(new Error("页面已关闭"));
        pending.clear();
    });
})();
