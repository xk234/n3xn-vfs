# Monaco Editor 0.52.0 offline distribution

## Pinned runtime

- npm package: [monaco-editor 0.52.0](https://www.npmjs.com/package/monaco-editor/v/0.52.0)
- Official repository: [microsoft/monaco-editor](https://github.com/microsoft/monaco-editor)
- Same-origin runtime namespace: `/monaco/min/`
- Hand-maintained language registry: `/monaco/languages.json`
- Service-worker package cache: `n3xn-monaco-cdn-v9-0.52.0`

The editor waits only for the essential pinned Monaco core (AMD loader, editor entry/CSS, worker bootstrap and language registry) before it inserts the AMD loader. Optional workers, tokenizers and the full package inventory warm in the background. If an AMD dependency is missing while online, the Service Worker fetches that exact 0.52.0 package path and caches it locally; the same asset then works offline.

## Runtime versus installation

**Runtime requests are local-first.** The service worker's `monacoAssetProxy()` serves a cache hit or a committed same-origin override first. If an asset is absent and the browser is online, it fetches only the exact pinned `monaco-editor@0.52.0` path and caches it under `/monaco/`. If offline and still missing, it returns HTTP 503 with a local-install error. It never uses a floating/latest version.

The exact pinned npm package host is used by the explicit service-worker warm/install messages and by local-first on-demand repair:

- `WARM_MONACO`: warms the core loader and worker assets needed to start the editor.
- `N3XN_MONACO_WARM_ALL`: fetches the exact published package inventory and caches the full package.

The package is not committed as a 1,467-file repository subtree. It is stored in Cache API after the warm completes. The service worker records completion and progress; partial downloads, quota failures and missing files are not reported as complete.

## What Monaco includes versus what it does not

Monaco includes editor features, language definitions/tokenizers and built-in language services. Its strongest built-in IntelliSense/validation support is JavaScript/TypeScript, JSON, CSS/SCSS/LESS and HTML. Basic-language contributions for other languages provide syntax/tokenization and language metadata; they do not automatically provide a compiler, formatter, debugger or full semantic IntelliSense for every language.

n3xn keeps Monaco's native JS/TS services and layers the new `intelligence/` system beside them. See [the offline editor stack](../docs/OFFLINE-EDITOR-STACK.md) and [n3xn Intelligence](../intelligence/README.md).

## Worker bootstrap

Monaco's AMD modules and worker bootstrap URLs use the same-origin `/monaco/min/` path. `MonacoEnvironment.getWorkerUrl` creates a small same-origin blob bootstrap that imports `vs/base/worker/workerMain.js` from that local path. The worker source itself remains service-worker controlled.

## Offline acceptance

1. Open the editor while online and wait for the core and full-package warm to report complete.
2. Reload the VFS.
3. Disable network access.
4. Open JavaScript, TypeScript, JSON, CSS, HTML and other supported files.
5. Confirm the editor and workers load from same-origin `/monaco/` URLs.
6. In a test profile, remove one cached package file and verify that the service worker returns a clear 503 instead of a CDN request.

A browser may evict Cache API data or refuse the full package because of quota pressure. Offline availability is guaranteed only while the required assets remain cached.
