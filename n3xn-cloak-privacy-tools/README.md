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


## Local Eruda and Monaco vendor trees (4.0.19-beta)

- Eruda now loads only from `/eruda/eruda.js`. Both the main VFS DevTools button and the injected Eruda used by generated HTML/game previews share this local bundle path.
- Add the official Eruda 3.4.3 browser bundle at `eruda/eruda.js`; see `eruda/README.md`. The repo includes n3xn's isolated `eruda/n3xn-eruda.css` for selection, focus, scrollbar, and console context-menu styling.
- Monaco now loads only from `/monaco/vs/`. The main editor and Monaco editors embedded inside Eruda use the same path and version (0.52.0). Copy the full `min/vs/` tree from the Monaco npm package into `monaco/vs/`; see `monaco/README.md`.
- The service worker caches these same-origin vendor files as they are requested and warms the Eruda bundle/theme plus Monaco's core loader/editor/worker files during installation. Monaco's dynamically requested language modules and workers are cached on first use.
- Neither Eruda nor Monaco has a CDN fallback. Missing vendor files produce local-path errors instead of silently depending on an external CDN.
- Right-click inside Eruda's Console opens an n3xn menu with Copy, Paste, Select all, Copy all console text, Save console text, Clear console, Clear network, Copy element HTML/selector, Inspect element, View page source, Open Elements/Sources/Network, Copy page URL, Reload, and Hide Eruda. Clipboard operations remain subject to browser permission/security rules.
- Web pages cannot extend ChromeOS/Chrome's native context menu. The custom menu applies only inside Eruda; the browser's normal context menu remains available elsewhere.
- Global text selection and Monaco selection now use n3xn's red CRT accent.
- Vendor files retain their upstream licenses and notices. The actual Eruda bundle and complete Monaco `vs/` tree are intentionally left for manual vendor upload; the directory READMEs describe exact destinations.


## Top-level proxied-page shell and URL route codec (4.0.73-beta)

- Scramjet HTML responses receive a lightweight bootstrap for the existing PenguinProxy-style blob/iframe shell. It activates only when the proxied HTML is a top-level HTTPS document; pages already inside an iframe are left alone, preventing recursive wrappers in the Scramjet browser and VFS previews.
- The shell keeps the original proxied URL in its inner frame and uses the same cloak implementation as the VFS installed-app shell. This is a presentation/framing layer, not encryption, anonymity, or a way to override browser/device security policy.
- New proxy route payloads use the versioned `~n2` codec: a fresh nonce per encode, byte-level stream scrambling, deterministic Fisher–Yates position shuffling, four reversible alphabet-transform rounds, and an FNV-1a corruption check. The service worker and browser controller share matching synchronous logic so request routing can decode before Scramjet handles the request.
- Existing `~n1` URLs remain readable for backward compatibility. The checksum detects accidental corruption; the codec is obfuscation, not cryptographic confidentiality or authentication.


## Rammerhead-style route shuffling (4.0.74-beta)

The previous whole-payload `~n2` wrapper changed the shape of Scramjet's destination path. The new `_n3` format follows the compatibility strategy in Rammerhead's StrShuffler:

- Transform the existing Scramjet destination segment in place instead of wrapping it in a new encoded blob.
- Use a per-route shuffled character dictionary with a reversible position offset.
- Preserve valid `%XX` escape triplets byte-for-byte, especially encoded delimiters such as `%2F`, `%3A`, and `%3F`.
- Leave characters outside the safe alphabet unchanged.
- Unshuffle in the controller's decode boundary and in the root service worker before Scramjet route parsing.
- Continue decoding legacy `~n1` and `~n2` links.

This borrows the URL-rewriting compatibility approach, not Rammerhead's server/session implementation. The nonce-derived dictionary is obfuscation, not encryption.


## Scramjet-native Rammerhead-inspired URL codec (4.0.75-beta)

The route shuffler now lives in Scramjet's own `config.codec.encode/decode` pair, rather than monkey-patching only `controller.encodeUrl`. Scramjet uses this codec for navigation and URLs emitted by its HTML/CSS/JavaScript rewriter, keeping every rewrite on the same format.

The `_n3` codec uses a per-URL nonce-derived shuffled dictionary and a reversible position offset. It preserves valid `%XX` escape triplets byte-for-byte, following the key compatibility technique in Rammerhead's StrShuffler. Empty strings remain empty, and codec output contains no raw query or fragment delimiters. The root service worker pre-decodes only legacy `~n1`/`~n2` routes; new routes are decoded by Scramjet's configured codec.

The shuffle toggle is synchronized to the Scramjet worker. Legacy `~n1` and `~n2` request decoding remains available. This is URL obfuscation, not encryption.
