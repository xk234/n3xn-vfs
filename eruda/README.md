# n3xn Eruda vendor integration

All n3xn surfaces use the same Eruda 3.4.3 integration:

- /eruda/eruda.js — committed official Eruda 3.4.3 browser bundle (the bundle banner identifies v3.4.3).
- /eruda/n3xn-eruda.css — n3xn theme/context-menu styling.
- /js/penguin-eruda.js — early diagnostic capture, full n3xn tool initialization, Sources/Console Monaco editors, and proxy-safe blob injection.
- /js/eruda-controls.js — shell toolbar and pointer-based floating-entry drag behavior.
- /js/eruda.js — shared public open/toggle API and pinned optional Eruda plugins.

The root service worker serves the committed same-origin bundle first, validates and caches it, and falls back to the exact pinned package URL https://cdn.jsdelivr.net/npm/eruda@3.4.3/eruda.js only if the local asset is unavailable. Proxied HTML responses load the same penguin-eruda.js integration as ordinary n3xn HTML previews. That integration fetches the bundle through the trusted shell, creates a persistent blob: URL, and executes it inside the page frame so Scramjet does not rewrite Eruda's bundled modules.

For first-use offline readiness, install/update the root service worker while online so it can warm the Eruda bundle and its pinned plugins.

Keep the upstream Eruda license and package attribution with the vendored bundle.
