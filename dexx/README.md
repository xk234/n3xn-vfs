# n3xn Dexx Proxy backend

The Dexx browser UI and all static engine files live at **/dexx/**. The root service worker reserves **/scramjet/** for proxy traffic only; it is not a browser-shell or static-asset directory.

Proxy URLs can use either /dexx/ or /scramjet/ as their visible route prefix. The root n3xn service worker owns the origin-wide fetch scope and normalizes proxy requests to the currently initialized engine config at the final routing boundary. **Do not register a second service worker under either path.**

## Modular browser layout

- index.html, app.css: browser shell and styling, served directly from /dexx/.
- app.js: browser orchestration and tab lifecycle.
- modules/settings.js: transport selection and Security Shuffling controls.
- ../js/offline-proxy.js: controller, Wisp/Bare-Mux transport, route codec, and frame API.
- api.js: public n3xn application facade.
- bareworker.js: Bare-Mux SharedWorker.
- scramjet.all.js, scramjet.sync.js: pinned Dexx engine bundles.
- ../scramjet.wasm.wasm: root WASM asset used by the engine.
- ../sw.js: single origin-wide service worker for both route prefixes, response rewriting, caching, and VFS/WorkSpaces routing.

## Eruda integration

Both the Dexx browser shell and proxied HTML responses use the same /js/penguin-eruda.js integration as ordinary n3xn HTML previews. In proxied documents, the root service worker injects that script and the integration fetches the Eruda bundle through the trusted shell, creates a persistent blob: URL, and executes the bundle inside the page frame. This keeps Eruda's modules out of the proxy URL rewriter while retaining the full n3xn tool set and enhancements.

The root worker pins the official Eruda 3.4.3 bundle and caches it at /eruda/eruda.js; see /eruda/README.md.

## Security Shuffling

The Dexx settings panel has a dedicated **Disable Security Shuffling** / **Enable Security Shuffling** control. This toggles the reversible route codec. Shuffling is URL obfuscation, not encryption, access control, or a browser-security feature. Existing shuffled URLs remain decodable after the setting is disabled.

## Monaco

The Eruda Console and Sources tools use the same pinned Monaco 0.52.0 runtime. They prefer the same-origin /monaco/min/ package tree and its worker bootstrap, then fall back to the exact CDN version. The root worker caches core files on install. The full 1,467-file distribution is warmed only on explicit request and a completion marker prevents repeated package downloads. The complete package is not yet committed to this branch; see /monaco/README.md and /monaco/upload.html.

Monaco uses its supported JavaScript worker runtime; there is no official Monaco WASM worker in this package version.

## Local VFS URLs and API

The browser accepts vfs:/// and n3xn:/// paths. These map to /__n3xn__/vfs/ and ask the signed-in n3xn root page to read/write files through the existing VFS module.

The module /js/offline-proxy.js exposes window.n3xn.proxy and window["$n3xn-proxy"]:

- initialize({ wisp }), setWisp(url)
- createFrame(container, url, options) / openUrl(...)
- injectScript(frame, source, options), injectStyle(frame, css, options)
- evaluate(frame, source), registerInitScript(source, id), onFrameLoad(callback)
- getStatus(), getController(), getBareMuxConnection(), vfsUrl(path)

The root worker remains the sole service-worker owner. Static UI assets are ordinary same-origin files; proxy traffic is isolated under the matching visible prefix.
