# n3xn editor offline stack

## Monaco 0.52.2: authoritative package inventory

- npm package: https://www.npmjs.com/package/monaco-editor/v/0.52.2
- Exact published file inventory (JSON): https://data.jsdelivr.com/v1/package/npm/monaco-editor@0.52.2/flat
- CDN package root: https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/
- Official repository and integration documentation: https://github.com/microsoft/monaco-editor
- Official ESM integration guide: https://github.com/microsoft/monaco-editor/blob/main/docs/integrate-esm.md
- Monaco playground: https://microsoft.github.io/monaco-editor/

The jsDelivr flat endpoint is the package inventory used by sw.js. It is version-pinned and enumerates the files actually published in the npm package. n3xn stores each package path under the same-origin /monaco/ URL space. The service worker fetches the inventory, caches every listed package file, and serves cache-first with a pinned-network fallback. It reports per-file progress and quota failures rather than presenting a partial cache as complete.

The package includes both the AMD min/ distribution and the ESM esm/ distribution, plus language contributions, workers, CSS, fonts, declarations, source maps, and package metadata. The full-package warm is started when the editor first initializes; it is background work and does not block the editor from opening.

## What Monaco includes versus what it does not

Monaco includes editor features, language definitions/tokenizers, and built-in language services. Its built-in IntelliSense/validation services are strongest for JavaScript/TypeScript, JSON, CSS/SCSS/LESS, and HTML. The basic-language contributions for other languages provide syntax/tokenization and language metadata; they do not magically provide a compiler, formatter, debugger, or full semantic IntelliSense for every language.

For semantic support beyond the built-in services, n3xn needs language-specific providers or a language server connected through the Language Server Protocol (LSP). A language server is a separate runtime and may itself require WASM, a Worker, or a network endpoint. Monaco's provider APIs are the direct way to add completions, hover, diagnostics, formatting, symbols, and code actions.

Useful references:
- Monaco language providers and concepts: https://github.com/microsoft/monaco-editor#concepts
- Monaco Language Client (LSP): https://github.com/TypeFox/monaco-languageclient
- Language Server Protocol: https://microsoft.github.io/language-server-protocol/

## Useful Monaco ecosystem add-ons

These are separate packages, not files inside monaco-editor:
- monaco-languageclient: LSP integration.
- monaco-editor-textmate plus vscode-textmate and vscode-oniguruma: TextMate grammars and richer syntax highlighting.
- monaco-vim: Vim keybindings.
- monaco-yaml: YAML schema validation and completion.
- monaco-graphql: GraphQL language support.
- monaco-sql-languages: SQL dialect language support.
- monaco-editor-webpack-plugin: build-time Webpack asset/worker integration; not a browser runtime plugin.
- Vite integration: use Monaco's worker integration with Vite's ?worker modules or configure Monaco's worker URL mapping. A Vite plugin is build tooling, not a language service or a plugin that runs inside Monaco.

Each add-on needs its own pinned package manifest and dependency closure before it can be honestly called offline-ready. They are not all bundled by the core Monaco npm package.

## Eruda plugin inventory

Eruda's official plugin list and API:
- https://eruda.liriliri.io/docs/
- https://eruda.liriliri.io/docs/plugin.html

The app now loads these pinned browser plugins through /eruda-plugins/ and caches them in the service worker:
- eruda-code
- eruda-monitor
- eruda-features
- eruda-timing
- eruda-benchmark
- eruda-geolocation
- eruda-orientation
- eruda-touches
- eruda-vue

Eruda's eruda-webpack-plugin and third-party Vite plugins are build-time integrations. They cannot simply be loaded as browser panels in a static deployed page. The runtime plugins above are the correct category for the Eruda console itself.

## Offline guarantees and limits

- Monaco AMD modules and worker bootstrap URLs used by n3xn now point to same-origin /monaco/min/... paths.
- The worker bootstrap imports workerMain.js from the same-origin path, so it is also service-worker controlled.
- The first editor open starts a full package warm from the pinned jsDelivr package file list.
- All package files are attempted with bounded concurrency. Existing cache entries are reused.
- A browser may refuse the full cache if its storage quota is insufficient, the device is under storage pressure, or network access is blocked. The service worker reports the exact completion/partial/quota state. Offline completeness is only achieved after the status reports complete.
- A language's syntax highlighting does not imply semantic IntelliSense. That requires an appropriate built-in service, provider, or language server.