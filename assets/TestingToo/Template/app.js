(function () {

    var container = document.querySelector("#unity-container");
    var canvas = document.querySelector("#unity-canvas");
    var loader= document.querySelector("#loader");
    var loaderFill= document.querySelector("#fill");

    function onProgress(progress) {
        loaderFill.style.width = progress * 100 + "%";
    }

    function onComplete(unityInstance) {
        loader.remove();
    }
    var buildUrl = "Build";
    var loaderUrl = buildUrl + "/WebGL.loader.js";
    var config = {
        // Brotli, not gzip: the player has been on Brotli since the build-size pass, and
        // these names have to match PlayerSettings > Publishing Settings > Compression
        // Format in the Unity project. Point them at an encoding the build did not produce
        // and the page just hangs on the loading bar. server.js serves both.
        dataUrl: buildUrl + "/WebGL.data.br",
        frameworkUrl: buildUrl + "/WebGL.framework.js.br",
        codeUrl: buildUrl + "/WebGL.wasm.br",
        streamingAssetsUrl: "StreamingAssets",
        companyName: "SynthLabs",
        productName: "VRtistry",
        productVersion: "0.1",
    };

    // Every build ships under the same file names, and the framework and the wasm only work as
    // the pair built together: the framework's table of functions the wasm calls is keyed by
    // minified names that change from build to build (424 of 523 differed between two builds
    // 20 minutes apart). Safari has served the previous build's wasm from its cache beside a
    // fresh framework, and the old wasm's start-up code then called whatever the new framework
    // keeps under that name — "TypeError: undefined is not an object (evaluating
    // 'GL.currentContext.version')" in _emscripten_glBufferSubData, before anything is shown.
    //
    // So ask the server, past every cache, which build is live, and put it in the URLs: a cached
    // file is then only ever reused by the build it belongs to. The ETag changes with every
    // deploy. If the request fails, load the way we always did.
    function liveBuildVersion() {
        return fetch(buildUrl + "/WebGL.wasm.br", { method: "HEAD", cache: "no-store" })
            .then((r) => (r.ok && (r.headers.get("ETag") || r.headers.get("Last-Modified"))) || "")
            .catch(() => "");
    }

    var script = document.createElement("script");
    script.onload = () => {
        createUnityInstance(canvas, config, onProgress)
            .then((unityInstance) => {
            console.log("Creating Unity Instance");
            window.unityInstance = unityInstance;
        }).then(onComplete).catch((message) => {
                alert(message);
        });
                  
    };
    liveBuildVersion().then((version) => {
        var query = version ? "?v=" + encodeURIComponent(version.replace(/^W\//, "").replace(/"/g, "")) : "";
        config.frameworkUrl += query;
        config.codeUrl += query;
        script.src = loaderUrl + query;
        document.body.appendChild(script);
    });

    // No resize handler: Unity sizes the drawing buffer itself (clientSize x devicePixelRatio).
    // The old one set it to 1x CSS pixels on every resize, fighting Unity and clearing the canvas.

})();
