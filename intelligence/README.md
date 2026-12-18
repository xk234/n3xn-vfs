# n3xn Intelligence

Offline-first language tooling for the n3xn VFS editor.

## Current stage: foundation connected to Monaco

The editor loads the Intelligence manifest and attaches opened Monaco models to the shared model manager. Biome 2.6.11 now has an explicit SHA-512-verified installer, local Cache API asset route, dedicated WASM worker, Monaco diagnostics, formatting and safe-fix controls. It becomes ready only after the user installs its exact assets and the worker initializes successfully.

## Runtime rules

- Runtime analysis executes in dedicated workers.
- WASM is preferred. ESLint's JavaScript runtime is an explicitly isolated exception.
- WebGPU is not used.
- No runtime CDN fallback. Online access is reserved for explicit asset installation or updates.
- Worker scripts, WASM binaries, grammars, configs and plugins must be pinned same-origin assets under service-worker control.
- IndexedDB stores tool manifests, settings, compact results and project metadata.
- OPFS stores larger indexes, tool data and project analysis artifacts.
- A missing/corrupt tool is reported as unavailable; the system must not silently substitute heuristic checks.

## Modules

- `core/detect.js`: extension, filename, shebang, content and project-hint detection.
- `core/registry.js`: language/tool capability registry and manifest loading.
- `core/editor-manager.js`: Monaco model attach/detach, change tracking and normalized diagnostics.
- `offline/database.js`: IndexedDB stores and OPFS file helpers.
- `offline/worker-loader.js`: same-origin dedicated worker creation and cache verification.
- `offline/biome-installer.js`: explicit npm tarball install, SHA-512 verification, tar extraction and same-origin Cache API storage.
- `workers/analysis.worker.js`: Biome WASM worker with syntax/lint diagnostics, formatting and safe fixes.
- `manifest.json`: target engines, versions, languages and runtime policy.

## Engine plan

| Engine | Role | Runtime |
|---|---|---|
| Biome WASM 2.6.11 | First real lint/format engine for JS/TS/JSX/TSX, JSON, CSS, HTML, GraphQL, YAML, Markdown and MDX | Dedicated worker + locally installed WASM |
| ESLint | Compatibility for ESLint-specific rules and plugins | Dedicated worker; JavaScript runtime exception |
| Tree-sitter | Incremental syntax trees, structural parsing and symbol queries | Dedicated worker + pinned WASM runtime and grammars |
| Monaco native JS/TS | Existing language services | Retained; no duplicate provider registration |

Biome 2.6.11 is the first engine target. Use the editor toolbar's **Install tools** action while online; the installer verifies the npm tarball's SHA-512 integrity and caches `biome_wasm.js` and `biome_wasm_bg.wasm` under a same-origin virtual URL. The worker imports only those local assets afterward. See the [package](https://www.npmjs.com/package/@biomejs/wasm-web) and [Biome documentation](https://biomejs.dev/).

## Monaco plugin host

The editor also loads local Monaco API plugins from `/plugins/monaco/manifest.json`. Add a manifest entry with an ID, version and module path under `/plugins/` (list relative-import dependencies or other required files in its optional `assets` array); the module must export a default activation function (or `activate(api)`). The host exposes the Monaco namespace, active editor, editor-action registration, theme registration, disposable tracking and typed language-provider registration (completion, hover, definition, references, code actions, formatting, symbols, folding, rename, inlay hints and related providers).

Plugins are same-origin JavaScript modules and are cached by the service worker for offline startup. This is a Monaco API plugin host, not a complete VS Code extension host: VS Code extensions that depend on the VS Code extension API, Node.js, remote extension hosts or unsupported services must be adapted rather than loaded unchanged. Only install modules you trust; a plugin runs with the page's origin privileges.

## Filetype coverage

Language detection now maps common web, config, scripting, systems and JVM-family extensions to IDs present in the pinned Monaco 0.52.0 language registry. JSX and TSX intentionally use Monaco's native `javascript` and `typescript` IDs, so editor services and Biome receive the same language identifiers. Unsupported or binary formats remain plaintext/blob-open rather than being assigned a nonexistent language ID.

## Diagnostic contract

All engines publish normalized diagnostics through `core/editor-manager.js`:

- source and rule/code id
- message and severity
- Monaco model path
- start/end line and column
- optional related information and fix metadata as adapters mature

Each engine owns its own worker adapter and diagnostics namespace so clearing one engine's results cannot erase another engine's findings.

## Offline acceptance test

1. Install the exact versioned engine package and all required WASM/worker/grammar assets into the service-worker-owned same-origin cache.
2. Verify the installed manifest, asset hashes and service-worker cache entries.
3. Reload the VFS and open a project with network disabled.
4. Confirm the worker starts, WASM loads locally, diagnostics appear and formatting/code actions work.
5. Repeat after a browser restart.
6. Confirm there are no external runtime requests and missing/corrupt assets produce explicit errors.

## XDebug migration

XDebug remains a legacy debugger during this transition. Its callers and UI will be moved to parser-backed adapters in stages. Do not remove it until equivalent functionality is available and the editor diagnostics UI is verified.
