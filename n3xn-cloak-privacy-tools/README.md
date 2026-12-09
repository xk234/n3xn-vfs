# n3xn Cloak / Privacy Tools

This folder contains n3xn's device-capability, privacy-diagnostic, VFS-frame,
and installed-app shell helpers.

The PenguinProxy-style shell is a presentation and frame architecture. It
keeps n3xn branding, mirrors the real n3xn document title and favicon, and
does not impersonate another site or bypass browser/device-management
controls.

## Modules

- `device-support.js` — browser/platform hints and feature detection for OPFS,
  IndexedDB, service workers, File System Access, input modes, display modes,
  WebCrypto, WebGL2, and related APIs.
- `app-mode.js` — browser-reported display-mode detection via `matchMedia`,
  with the `navigator.standalone` compatibility fallback for iOS Safari.
- `privacy-tools.js` — privacy signal reporting and URL redaction for logs.
- `shell-frame.js` — reusable iframe construction and same-origin metadata
  inspection for n3xn's own VFS previews.
- `cloak-shell.js` — installed-app-only PenguinProxy-style shell. It turns the
  top-level document into a `blob:` shell, recreates the nested same-origin
  iframe structure, and synchronizes the real HTTPS app title and favicon.
- `index.js` — aggregate exports.

## Startup behavior

The main `index.html` loads `cloak-shell.js` before the application bootstrap.
In browser-reported installed/app display modes, the HTTPS entry document is
replaced by a blob URL. The real HTTPS n3xn application then runs in the
innermost frame. The embedded app is still served from the n3xn HTTPS origin,
so its relative assets, service worker, OPFS, and IndexedDB continue to use
that origin.

The shell mirrors the embedded n3xn document's current title and favicon,
including changes observed after the page loads. Cross-origin documents are
not read.

## Compatibility and boundaries

- The shell activates only from an HTTPS top-level document in an
  installed-like display mode.
- Ordinary browser tabs remain on the normal HTTPS app entry point.
- Nested app frames do not launch another shell.
- Same-origin framing preserves n3xn's storage origin; it does not create
  separate storage silos.
- Cross-origin iframe metadata is not assumed to be readable.
- Wisp remains separate from the shell and is not a shell dependency.
- The shell does not include anti-close, anti-monitoring, webdriver-spoofing,
  or content-removal scripts.


## Immersive PWA and XD shell

Installed n3xn launches prefer the `fullscreen` display mode, then fall back to `window-controls-overlay`, `standalone`, and `minimal-ui` according to browser support. The manifest includes launcher shortcuts for Workspace, Python Studio, Dreamland Studio, and Settings, plus a launch handler that prefers reusing an existing app window where supported.

The installed-app shell first navigates to a `blob:` top-level document, then probes PenguinProxy's `xd://` shell by attempting to gain and write its iframe document. If that runtime probe succeeds, the XD document hosts the existing nested srcdoc layers; if it fails, the shell falls back to a writable `about:blank` iframe. The actual n3xn application remains loaded from its HTTPS URL, preserving its service-worker, IndexedDB, and OPFS origin. Title and favicon updates are relayed to the blob top through `postMessage`, so they continue to work even if the XD layer has a distinct origin.

The XD shell is a best-effort browser capability, not a platform-name assumption. Unsupported browsers retain the existing blob/iframe shell. The browser may ignore unsupported manifest display modes or launcher shortcuts. Runtime validation is still required on ChromeOS installed-app windows.


## Adaptive OPFS compression and streaming writes

New file saves compress before AES-GCM encryption. Small files use the adaptive N3C1 envelope; large Blob/File payloads are read and written in bounded 4 MiB OPFS chunks, with compression attempted independently for each chunk and skipped whenever the envelope would not reduce its size. New large-file writes use the N3XNCH02 chunk format. The reader continues to accept the previous N3XNCH01 format and legacy non-chunked encrypted records. Large files do not silently fall back to a full-memory IndexedDB write if OPFS is unavailable or a chunked write fails. The selected compression level is controlled by Settings → Storage compression, and save progress is emitted as `n3xn-storage-progress` events.

## Static Scramjet offline proxy

The repository vendors PenguinProxy's static Scramjet runtime files under `scramjet/`. The root service worker loads the Scramjet worker runtime, obtains the WASM asset from the pinned PenguinProxy source commit during installation, and serves the local WASM URL from Cache Storage. The optional browser-side API is exposed as `window.n3xnOfflineProxy` with `initialize()`, `setWisp()`, `createFrame(container, url, options)`, `openUrl(container, url, options)`, and `getStatus()`. It initializes lazily so ordinary VFS startup does not establish a Wisp connection.

Scramjet rewrites proxied documents and subresource URLs into the same-origin `/__n3xn_scramjet__/` route. The root service worker caches successful rewritten HTML, JavaScript, CSS, JSON, image, font, and WASM responses in `n3xn-scramjet-offline-v1`; previously visited resources can replay offline. First-time navigation and uncached dynamic requests still require a working Wisp endpoint. WebSockets, authenticated/private APIs, live services, and resources that were never cached are not made offline automatically.

The service worker also warms Eruda and JSZip independently of optional CDN settings, and caches public cross-origin static subresources from scripts, stylesheets, images, fonts, and workers for later offline use. This is a best-effort asset cache, not a universal cross-origin network bypass.


## Eruda + per-file offline run settings (4.0.18-beta)

- Eruda defaults to AMOLED, 0.71 transparency, and display size 46; saved Eruda preferences override those defaults.
- Eruda's Monaco AMD loader, editor CSS, and workers use the same-origin `/__monaco__/` service-worker route warmed by the VFS, rather than a direct Monaco CDN URL.
- Monaco's Eruda editor theme is generated from the active Eruda panel's computed foreground/background colors.
- Sources HTML Apply preserves existing image/media resource URLs and live loading state instead of resetting `src` / `srcset` attributes during the DOM patch.
- Per-file run settings are AES-GCM encrypted with the account password and keyed by a stable file ID. The settings survive rename moves, are included in encrypted full exports, and are cleaned up when the final file record is deleted.
- HTML run rewriting now rewrites jsDelivr `<base href>` URLs to the same-origin `/__cdn__/jsdelivr/` route. Relative siblings such as `offlineClient.js`, `c2.js`, image/audio files, and data files therefore pass through the existing CDN cache/proxy rather than bypassing it.
- The per-file Run config button controls public asset saving and base URL rewriting independently. Runtime availability still depends on first fetching each asset while online; dynamic endpoints, WebSockets, and uncached resources are not made magically available offline.
