# n3xn Eruda vendor integration

All n3xn surfaces use the same Eruda 3.4.3 integration:

- /js/penguin-eruda.js captures early diagnostics, initializes the full n3xn tool set, installs the Sources/Console Monaco editors, and adds n3xn enhancements.
- /js/eruda-controls.js handles the shell toolbar and pointer-based floating-entry drag behavior.
- /eruda/eruda.js is the official Eruda 3.4.3 browser bundle.
- /eruda/n3xn-eruda.css is the n3xn theme/context-menu styling.

The root service worker first checks the repository/cache for /eruda/eruda.js, then retrieves the exact pinned package entry https://cdn.jsdelivr.net/npm/eruda@3.4.3/eruda.js, validates it as JavaScript, and caches it at the same-origin path. This keeps proxy pages on the same blob-injection path as ordinary n3xn HTML previews and prevents Scramjet from rewriting Eruda's bundle internals.

For reliable first-use offline operation, install/update the root service worker while online so it can warm Eruda 3.4.3 and its pinned plugins. The repository currently contains the n3xn CSS and integration scripts; the vendor bundle is supplied by the pinned CDN fallback unless it is later committed directly.

Keep the upstream Eruda license and package attribution with any vendored bundle.
