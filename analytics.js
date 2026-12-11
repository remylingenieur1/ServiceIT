(function () {
    const code = window.SWISSIT_GOATCOUNTER_CODE;

    if (!code || !/^[a-z0-9][a-z0-9-]*$/.test(code) || navigator.doNotTrack === "1") {
        return;
    }

    const script = document.createElement("script");
    script.async = true;
    script.src = "https://gc.zgo.at/count.js";
    script.dataset.goatcounter = `https://${code}.goatcounter.com/count`;
    document.head.appendChild(script);
})();
