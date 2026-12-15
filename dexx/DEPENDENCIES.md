# DexX dependency inventory

This inventory distinguishes code shipped with DexX from services that must remain reachable over the network.

## Vendored runtime and UI dependencies

| Component | Local path | Version / source | License / notes |
|---|---|---|---|
| DexX browser UI | `dexx/*.js`, `dexx/*.css` | Ported from the n3xn-vfs `beta` branch | YukiOS-derived UI attribution retained in `dexx/YUKIOS-LICENSE.txt` |
| DexX Scramjet controller/worker bundle | `dexx/scramjet.all.js`, `dexx/scramjet.sync.js` | Pinned bundle from the DexX source branch | Retain upstream Scramjet and embedded dependency notices |
| Scramjet WebAssembly | `scramjet.wasm.wasm` | Pinned DexX WASM build | Local; served as `application/wasm` |
| Bare-Mux client | `bare-mux/bare-mux.js` | Bare-Mux 2.1.9 bundle | MIT; see `bare-mux/LICENSE.txt` |
| Bare-Mux worker | `dexx/bareworker.js` | Bare-Mux 2.1.9 protocol worker | Same Bare-Mux attribution |
| WISP/libcurl transport | `transport/libcurl.mjs` | Bundled transport from the existing repo | Includes embedded upstream notices; used by the standalone WISP runtime |
| Eruda | `eruda/eruda.js` | Eruda 3.4.3 | MIT; see `eruda/LICENSE.txt` |
| DexX Eruda bootstrap and controls | `js/penguin-eruda.js`, `js/eruda.js`, `js/eruda-controls.js` | Local integration | Monaco and remote optional Eruda plugins are disabled in the standalone build |
| Font Awesome | `vendor/fontawesome/` | Font Awesome 6.7.2 | CSS/icons/fonts retain their respective notices; see `vendor/fontawesome/LICENSE.txt` |
| PWA manifest and icons | `dexx/manifest.webmanifest`, `dexx/icons/` | DexX project assets | Local |
| Pop-out shell | `dexx/popout.html`, `dexx/popout.css`, `js/proxy-page-shell-controller.js` | DexX UI integration | Local |

## Runtime network services (not bundled libraries)

| Service | Purpose | Policy |
|---|---|---|
| WISP relay | Carries proxied requests and WebSocket traffic | Configurable; default transport. Relay operator may observe connection metadata and traffic according to its implementation. |
| Search provider | Search queries from the address bar | Currently Google; can be changed to a configurable provider. |
| Destination websites | Pages the user chooses to visit | Naturally remote; their own scripts, fonts, images and APIs are loaded as part of those sites. |
| User-selected proxy endpoints | Optional CORS/native/other transports planned for future work | Manual opt-in only, with a privacy warning. Never automatic fallback. |

## Deployment boundary

Cloudflare Pages serves static assets and the service worker over HTTPS. The app intentionally does not set COOP, COEP, or blanket CORS response headers, because those policies can break remote sites and embedded resources; SharedArrayBuffer-dependent features may consequently be unavailable. The client uses a persistent WSS connection to a configured WISP relay through Bare-Mux/libcurl. Pages itself does not run that relay and cannot open arbitrary outbound TCP sockets as a static-site host; the relay must be separately operated and reachable. If a relay is unavailable, the browser cannot proxy arbitrary destination traffic merely by virtue of being deployed on Pages.

## External code policy

The DexX browser shell does not load Font Awesome, Eruda, Bare-Mux, Scramjet, or the WISP transport library from a CDN. Those assets are served from this repository. Third-party content loaded by websites the user visits is not an app dependency.

The root service worker was ported from the DexX integration in n3xn-vfs and has been configured to precache only DexX shell assets. It still contains legacy helper code from that source tree; unrelated n3xn application routes are not part of the standalone browser's supported feature set and should be removed in a later worker cleanup pass.
