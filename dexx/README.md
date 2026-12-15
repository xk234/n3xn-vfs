# DexX Browser integration in n3xn VFS

The browser UI and the proxy engine are separate layers:

- The UI under `/dexx/` is the YukiOS-derived browser interface, adapted to the n3xn VFS application and retaining its attribution in [YUKIOS-LICENSE.txt](YUKIOS-LICENSE.txt).
- The proxy engine is adapted from the newer [`xk234/dexx` main branch](https://github.com/xk234/dexx/tree/main).
- The root `/sw.js` is the **only service worker** for this origin. It owns VFS, WorkSpaces, DexX and Scramjet routing. Do not register another worker under `/dexx/` or `/scramjet/`.

## Layout

| Path | Responsibility |
|---|---|
| `index.html`, `app.css` | Browser shell and styling |
| `app.js` | Browser orchestration, tab lifecycle, navigation and YukiOS store adapter |
| `browser-view.js`, `browser-native.css` | YukiOS-derived native browser UI |
| `browser-compat.js`, `browser-dom.js`, `browser-tab-menu.js` | Compatibility and DOM helpers |
| `window-controls.js`, `modules/settings.js`, `settings-page.js` | Per-site settings, window controls, transport and route settings |
| `../js/offline-proxy.js` | Updated DexX controller bridge, route codec, Bare-Mux and WISP lifecycle |
| `../js/proxy-page-shell-controller.js` | Title/favicon bridge, Cloaked window controls and page integration |
| `bareworker.js` | DexX Bare-Mux SharedWorker entry point |
| `scramjet.all.js`, `scramjet.sync.js` | Scramjet browser/controller bundles |
| `../scramjet.wasm.wasm` | Local Scramjet WASM runtime |
| `../bare-mux/` | Locally vendored Bare-Mux browser bundle and worker |
| `../transport/libcurl.mjs` | Locally vendored libcurl/WISP transport |
| `../sw.js` | Single origin-wide worker: proxy routing, database setup, failover and offline shell cache |

## Updated engine integration

The VFS branch adapts the newer standalone DexX engine rather than copying its standalone application architecture wholesale.

Ported engine updates include:

- Local Bare-Mux bundle loading instead of the previous CDN module import.
- Local libcurl transport asset path.
- Updated WISP pool selection and transport lifecycle.
- Stable `name` and `id` values for each managed proxy iframe.
- A bounded one-time retry when a restored proxy tab remains on `about:blank` / `about:srcdoc`.
- Updated Cloaked proxied-page controller and per-site controls.
- Route-mode settings aligned with the newer engine.

The browser adapter retains n3xn-specific behavior: `vfs:///`, `n3xn:///` and `file:///` routes; VFS file access; the shared YukiOS UI; root-worker DexX database/config initialization; WorkSpaces integration; and n3xn Eruda hooks. Do not replace `sw.js` with the standalone repository's worker.

## Frame and navigation lifecycle

- Each tab owns one persistent Scramjet iframe in the shared YukiOS viewport.
- The iframe has a stable browsing-context name and DOM id.
- Tab switching changes visibility; it does not recreate the proxy iframe.
- If a restored navigation is still blank after the recovery delay, DexX retries it once.
- Local VFS routes bypass remote proxy navigation and continue through the root worker's VFS bridge.

## Eruda and Cloaked windows

The VFS Eruda integration uses the exact Hacked Eruda bundle and stylesheet from `xk234/fetch-proxy` branch `s` (`/eruda/eruda.js`, `/eruda/n3xn-eruda.css`, `/js/penguin-eruda.js`, and `/js/eruda-controls.js`). The VFS root page, HTML+ Studio, JSPaint, WorkSpaces run-file frames, and DexX proxied-page frames share this bootstrap. Its DexX visual editor dependencies are vendored under `/xk/runtime/` and precached by the single root worker. The Monaco loader is adapted to VFS's local-only Monaco 0.52.2 path; no CDN fallback is used.

Cloaked windows use the shared DexX route and proxied-page shell controller. The VFS integration keeps its own popup writing/bootstrapping flow and VFS-aware route handling; standalone-only assumptions must not be copied over it.

## Offline and network boundaries

The browser shell, Scramjet bundle, WASM, Bare-Mux bundle, libcurl transport and UI assets are same-origin assets and are included in the root worker's shell cache list.

That does **not** make web browsing itself offline. A WISP relay must be reachable, and destination websites require network access. Cloudflare Pages serves static app files; it does not provide the WISP relay or arbitrary outbound TCP.

No runtime CDN fallback is intended for the vendored DexX engine dependencies. If a local asset is missing, the engine should fail clearly rather than silently changing its runtime source.

## Updating from standalone DexX

When syncing `xk234/dexx`:

1. Compare `js/offline-proxy.js`, `js/proxy-page-shell-controller.js`, `dexx/window-controls.js`, and relevant browser navigation changes.
2. Port engine fixes while preserving the VFS-specific URL schemes and root-worker contract.
3. Update local Bare-Mux/transport/Scramjet assets and their licenses as needed.
4. Add every new executable asset to the root `SHELL_URLS` cache list and bump the service-worker shell/cache versions.
5. Bump module query versions in `dexx/index.html`, `dexx/popout.html` and imports.
6. Run syntax, path and offline-cache checks. Then test the deployed browser with two tabs, restored tabs, VFS routes, Cloaked windows and Eruda.

## Licensing

The n3xn VFS core license remains MIT. The adapted DexX source is GPL-3.0; see [DEXX-LICENSE.txt](DEXX-LICENSE.txt). The copied dependency inventory is [DEPENDENCIES.md](DEPENDENCIES.md), and Bare-Mux's local notice is [../bare-mux/LICENSE.txt](../bare-mux/LICENSE.txt). YukiOS-derived browser UI attribution remains in [YUKIOS-LICENSE.txt](YUKIOS-LICENSE.txt). Keep every applicable license and attribution file with copied or adapted code.
