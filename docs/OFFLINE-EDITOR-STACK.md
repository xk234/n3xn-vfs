# n3xn editor offline stack

## Monaco 0.52.2

- Exact package: [monaco-editor 0.52.2](https://www.npmjs.com/package/monaco-editor/v/0.52.2)
- Source and integration documentation: [Monaco Editor](https://github.com/microsoft/monaco-editor)
- Runtime URL space: same-origin `/monaco/min/`.
- Service-worker cache: `n3xn-monaco-cdn-v7`.

The editor waits for the n3xn service worker to warm and verify the Monaco core assets before loading the AMD loader. The optional full-package warm downloads the exact pinned npm package inventory and caches it under the same-origin route.

**Runtime is local-only.** `monacoAssetProxy()` returns cached assets or a committed same-origin override. A missing asset returns HTTP 503; it does not fall back to jsDelivr or unpkg. External package hosts are used only by the explicit warm/install messages.

## What Monaco includes versus what it does not

Monaco includes editor features, language definitions/tokenizers and built-in language services. Its built-in IntelliSense/validation is strongest for JavaScript/TypeScript, JSON, CSS/SCSS/LESS and HTML. Basic-language contributions for other languages provide syntax/tokenization and language metadata; they do not provide a compiler, formatter, debugger or full semantic IntelliSense for every language.

The n3xn Intelligence layer adds separate providers without replacing Monaco's native JS/TS services. The intended expansion is diagnostics, code actions, completion, hover, project symbols, import resolution, references and navigation.

Useful references:
- [Monaco language providers and concepts](https://github.com/microsoft/monaco-editor#concepts)
- [Monaco Language Client](https://github.com/TypeFox/monaco-languageclient)
- [Language Server Protocol](https://microsoft.github.io/language-server-protocol/)

## n3xn Intelligence foundation

The `intelligence/` directory contains:

- `core/detect.js`: filename, extension, shebang, content and project-hint language detection.
- `core/registry.js`: tool capabilities and readiness hydrated from IndexedDB install records.
- `core/editor-manager.js`: Monaco model lifecycle and normalized diagnostics.
- `offline/database.js`: IndexedDB metadata and OPFS helpers.
- `offline/worker-loader.js`: same-origin worker loading and cache verification.
- `offline/biome-installer.js`: exact-version npm package download, SHA-512 verification, tar extraction and local Cache API installation.
- `workers/analysis.worker.js`: Biome WASM worker protocol.

### Biome 2.6.11 first engine

Package: [`@biomejs/wasm-web@2.6.11`](https://www.npmjs.com/package/@biomejs/wasm-web). The editor toolbar exposes:

- **Install tools**: explicitly downloads and verifies the exact npm tarball, then stores the JS glue and WASM under `/__n3xn_intelligence__/biome/2.6.11/`.
- **Check**: runs syntax, lint and action diagnostics in the dedicated worker.
- **Format**: formats the active supported file.
- **Safe fix**: applies Biome's safe fixes without applying unsafe transformations.

The runtime worker imports the package only from the same-origin virtual URL served by the root service worker. No runtime CDN fallback is used. Monaco markers are written under their own marker owner so the native JS/TS diagnostics remain intact.

Supported initial file families are JavaScript, TypeScript, JSX/TSX, JSON/JSONC, CSS, HTML, GraphQL, YAML and Markdown. The worker maps Biome's UTF-8 byte spans to Monaco's UTF-16 line/column coordinates.

Biome is installable but is not prebundled in the repository. The first installation requires network access; after installation, diagnostics and formatting are intended to work with the network disabled.

## Next engines

- **ESLint:** a separately version-pinned worker adapter for ESLint-specific rules/plugins. This is an isolated JavaScript runtime exception, not WASM.
- **Tree-sitter:** pinned web runtime and grammar WASM for incremental syntax trees, structural parsing and symbol queries.
- **Project indexer:** cross-file imports, exports, symbols, references and workspace graph.
- **Language services:** richer completion, hover, signature help and code actions built on the registry and model lifecycle.

These are planned; they are not represented as active until their local assets, workers and Monaco integrations are present.

## Eruda plugin inventory

Eruda's official plugin list and API:
- [Eruda documentation](https://eruda.liriliri.io/docs/)
- [Plugin API](https://eruda.liriliri.io/docs/plugin.html)

The app loads pinned browser plugins through `/eruda-plugins/` and caches them in the service worker:
- eruda-code
- eruda-monitor
- eruda-features
- eruda-timing
- eruda-benchmark
- eruda-geolocation
- eruda-orientation
- eruda-touches
- eruda-vue

Build-time plugins such as Webpack/Vite integrations are not browser runtime panels.

## Offline acceptance tests

1. Load the VFS online once and wait for the Monaco core/full package warm to finish.
2. Install Biome using the editor toolbar and confirm its install status.
3. Reload the VFS and disable network access.
4. Open JS, TS, JSX, JSON, CSS and HTML files; verify worker startup, diagnostics, formatting and safe fixes.
5. Inspect the network panel: Monaco and Biome runtime requests must stay same-origin.
6. Remove/rename a cached tool asset in a test profile and confirm the system reports a clear local-install error rather than requesting a CDN.
7. Repeat after a full browser restart.

## Migration status

XDebug remains a legacy heuristic debugger while the new diagnostics pipeline is built. Its callers and UI will be migrated in stages; it will not be removed until equivalent parser-backed behavior is available and verified.
