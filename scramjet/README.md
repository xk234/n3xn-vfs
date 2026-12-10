# n3xn Dexx Proxy backend

The Dexx Proxy runtime lives under `/scramjet/` and uses a pinned rewriting core internally. The single root n3xn service worker owns the origin-wide fetch scope; **do not register `/scramjet/sw.js` as a second worker**. Proxy routes are isolated under `/scramjet/proxy/`, while the browser shell and runtime assets stay at `/scramjet/`.

## Runtime layout

- `index.html`, `app.js`, `app.css`: n3xn browser shell.
- `scramjet.all.js`, `scramjet.sync.js`, `scramjet.sync.js.map`: uploaded PenguinProxy Scramjet build.
- `bareworker.js`: uploaded PenguinProxy Bare-Mux worker.
- `../scramjet.wasm.wasm`: uploaded WASM binary retained at the repository root; the runtime points to this exact asset.
- `penguinproxy-sw.reference.js`: the uploaded PenguinProxy SW retained as reference, **not registered**.
- `penguinproxy-script.reference.js`: the linked PenguinProxy browser/transport source retained as reference; n3xn uses its transport setup ideas with a separate UI.
- `../sw.js`: n3xn's root service worker, which initializes Scramjet, owns proxy fetches, caches public responses, and keeps VFS/WorkSpaces routes available.

## Start the browser

Open `/scramjet/`. The browser waits for the root service worker's Scramjet bootstrap, initializes the local controller bundle, starts Bare-Mux, and selects the saved Wisp endpoint. Wisp is configurable from the status area.

## App API

The module `/js/offline-proxy.js` exposes `window.n3xn.proxy` and `window.n3xnOfflineProxy`:

- Import the public facade from `./api.js` (or `../scramjet/api.js` from an n3xn app).
- `initialize({ wisp })`
- `setWisp(url)`
- `createFrame(container, url, options)` / `openUrl(...)`
- `injectScript(frame, source, options)`
- `injectStyle(frame, css, options)`
- `evaluate(frame, source)`
- `registerInitScript(source, id)`
- `onFrameLoad(callback)`
- `getStatus()`, `getController()`, `getBareMuxConnection()`, `createApp({ container, url, script, style, onLoad })`, `vfsUrl(path)`

Example:

```js
import * as proxy from "/scramjet/api.js";

const dexx = window["$n3xn-proxy"];
await sj.initialize();
const frame = await sj.createFrame(document.querySelector("#app"), "https://example.com");
sj.injectScript(frame, "window.myAppHook = true;", { id: "my-app-hook" });
sj.injectStyle(frame, "body { outline: 2px solid #54a7ff; }");
const localProject = sj.vfsUrl("/Workspaces/demo/index.html");
```

Injected code runs in the proxied frame's document. Cross-origin or not-yet-loaded frames are rejected rather than silently pretending injection succeeded. Site CSP may still restrict inline injection.

## Local VFS URLs

The browser accepts `vfs:///` and `n3xn:///` paths. These map to the same-origin virtual route `/__n3xn__/vfs/`, which asks the signed-in n3xn root page to read/write files through the existing VFS module. Keep the n3xn VFS page open and signed in while browsing local files. Directory URLs serve `index.html` when present or a simple directory listing otherwise. GET/HEAD/PUT/POST/DELETE are supported by the bridge.

Example: `vfs:///Workspaces/demo/index.html`.

## Service-worker ownership

The root worker uses `/scramjet/proxy/` as Dexx Proxy's encoded request prefix. Static backend assets at `/scramjet/*` are ordinary same-origin files. This avoids a nested worker scope conflict and preserves n3xn's existing VFS, WorkSpaces, Monaco, Eruda, and offline caches.

## Notes

- The pinned rewriting and Bare-Mux assets are the exact uploaded PenguinProxy build; do not silently replace them with a different version.
- A successful Bare-Mux setup only confirms local transport configuration. The remote Wisp must still accept WebSocket connections.
- Eruda is n3xn's local bundle and is initialized by the browser shell.
- This is the first integrated browser/backend layer. Additional browser features (downloads UI, bookmarks/history manager, permissions, app packaging, richer injection lifecycle) can build on this API.


## URL compatibility and route shuffling

- `file:///Workspaces/project/index.html` is accepted as an alias for the n3xn VFS virtual origin. It does **not** grant access to arbitrary files on the Chromebook; keep the signed-in VFS host open.
- Dexx Proxy paths can be shuffled with the browser setting. The codec is reversible and is decoded by the rewriting engine during its native URL pipeline. It is cosmetic URL obfuscation, not encryption or access control.
- The route codec leaves ordinary Scramjet requests unchanged when the setting is disabled and continues to decode already-shuffled routes.

The root service worker records the currently active Wisp endpoint and passes it into request failover, so a failed relay can be excluded explicitly rather than relying on an implicit page-side value.


## Dexx Proxy integration notes

- The WASM shim route is handled by the proxy worker so the browser receives the expected JavaScript bootstrap (`self.WASM`) rather than raw `application/wasm` in a script tag.
- Rewriter helper globals use the `$n3xnProxy` namespace. The engine's private worker protocol and IndexedDB storage remain internal.
- The browser shell exposes the public API as `window.n3xn.proxy` and `window["$n3xn-proxy"]`.


## Dexx route aliases

- `/scramjet/` remains the canonical asset directory during the beta comparison.
- `/dexx/` is an optional same-origin alias for the browser shell, served through the Pages rewrite and the root service worker.
- `/dexx/proxy/` is an alternate proxy route prefix. The worker normalizes it to the canonical engine prefix before request handling, so either visible route can be tested without changing the rewriting core.
- Engine-facing identifiers use the numbered `dexx_XX` namespace; the public app API is `window.n3xn.proxy` and `window["$n3xn-proxy"]`.
