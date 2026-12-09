# Local Eruda vendor files

This directory is the single source of truth for Eruda in n3xn VFS and all injected HTML/game preview documents.

## Required manual vendor file

Copy the official Eruda 3.4.3 browser bundle to:

`/eruda/eruda.js`

Source package: `eruda@3.4.3`, package entry `eruda.js`.

Do not rename it. The runtime loads only this same-origin path and intentionally has no CDN fallback.

## n3xn-owned files

- `n3xn-eruda.css` — n3xn styling and the functional console right-click menu skin.
- `README.md` — this vendor-file setup note.

The service worker caches these same-origin files on first successful request. For full offline readiness, make sure `eruda.js` is committed before installing/updating the PWA service worker.

## License

Keep the upstream Eruda license and package attribution alongside any vendored distribution. Do not strip its license banner.
