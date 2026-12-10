# Monaco Editor 0.52.0 offline distribution

n3xn pins the official **Monaco Editor 0.52.0** npm package. The active AMD runtime is loaded from the same-origin /monaco/min/ tree first; the service worker falls back to the exact pinned jsDelivr package and caches successful responses under the same local URLs.

## Full package upload

Open [the browser-based package uploader](./upload.html) (or /monaco/upload.html on the deployed site), choose the official monaco-editor-0.52.0.tgz archive, and provide a short-lived GitHub token with public_repo access. The uploader streams and unpacks the archive in the browser, validates the package/version, uploads the distribution files through GitHub's Git Data API, and commits the complete tree to the selected branch. The token stays in memory and is cleared when the run ends.

The complete npm distribution contains 1,467 files. The uploader also generates languages.json from the upstream ESM language contributions. It validates required AMD, dev, and ESM entry points before creating the commit.

**Repository state:** the current branch has the language registry and uploader, but does not yet contain the 1,467-file vendor tree. Until that archive is uploaded, missing assets are served from the pinned CDN when online and cached lazily. Do not describe the entire package as locally vendored/offline until the uploader completes.

## Repository layout

| npm package path | n3xn path | Purpose |
|---|---|---|
| min/vs/ | /monaco/min/vs/ | Minified AMD browser runtime used by the editor |
| dev/vs/ | /monaco/dev/vs/ | Development/debug AMD distribution |
| esm/vs/ | /monaco/esm/vs/ | ES module distribution |
| min-maps/vs/ | /monaco/min-maps/vs/ | Source maps for the minified distribution |

The archive also includes monaco.d.ts, package.json, upstream documentation, LICENSE, and ThirdPartyNotices.txt.

## Runtime and workers

The n3xn Eruda Console and Sources integrations use:

- /monaco/min/vs/loader.js
- /monaco/min/vs/editor/editor.main.js
- /monaco/min/vs/base/worker/workerMain.js

The loader validates the local response before execution, then falls back to pinned jsDelivr and cdnjs mirrors if needed. Worker bootstrap URLs use the same validated base as the loader, rather than silently switching to a different package root. The worker is Monaco's supported JavaScript worker runtime; Monaco 0.52.0 does not ship an official WASM worker entry point.

The 89 language IDs in /monaco/languages.json are registered centrally. Individual language tokenizers/configuration modules load only when that language is used.

## Offline behavior and repeated downloads

The root service worker warms the small Monaco core set during install. The complete 1,467-file package is an explicit warm operation, not part of every page load. It uses a persisted completion marker and a bounded four-request worker pool:
- already-cached assets are skipped;
- a fully completed package warm is recognized immediately on later requests;
- partial/quota-failed runs do not mark the package complete and can resume by skipping assets already cached;
- HTML/challenge responses are rejected instead of being cached as JavaScript.

After the full warm succeeds, the package is available from Cache Storage offline. Browser storage eviction can still remove cached assets; a committed vendor tree is the durable offline option.

## Provenance

- Package: monaco-editor
- Version: 0.52.0
- Upstream: https://github.com/microsoft/monaco-editor
- npm archive: https://registry.npmjs.org/monaco-editor/-/monaco-editor-0.52.0.tgz
- License: MIT; retain the upstream license and third-party notices.
