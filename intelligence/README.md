# n3xn Intelligence

Offline-first language tooling for the n3xn VFS editor.

## Current stage: foundation connected to Monaco

The editor loads the Intelligence manifest and attaches opened Monaco models to the shared model manager. This is the foundation only: no external parser/linter engine is marked ready until its local runtime, worker and WASM assets are installed and tested.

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
- `workers/analysis.worker.js`: versioned request/cancel/response protocol shell.
- `manifest.json`: target engines, versions, languages and runtime policy.

## Engine plan

| Engine | Role | Runtime |
|---|---|---|
| Biome WASM 2.6.11 | First real lint/format engine for JS/TS/JSX/TSX, JSON, CSS, HTML, GraphQL, YAML and Markdown | Dedicated worker + locally installed WASM |
| ESLint | Compatibility for ESLint-specific rules and plugins | Dedicated worker; JavaScript runtime exception |
| Tree-sitter | Incremental syntax trees, structural parsing and symbol queries | Dedicated worker + pinned WASM runtime and grammars |
| Monaco native JS/TS | Existing language services | Retained; no duplicate provider registration |

Biome 2.6.11 is the selected first target, not an installed tool yet. The package is `@biomejs/wasm-web`; see the [package](https://www.npmjs.com/package/@biomejs/wasm-web) and [Biome documentation](https://biomejs.dev/). The package version must be pinned exactly in the installer and manifest.

## Diagnostic contract

All engines publish normalized diagnostics through `core/editor-manager.js`:

- source and rule/code id
- message and severity
- Monaco model path
- start/end line and column
- optional related information and fix metadata as adapters mature

Each engine owns its own worker adapter and diagnostics namespace so clearing one engine's results cannot erase another engine's findings.

## Offline acceptance test

1. Install the exact versioned engine package and all required WASM/worker/grammar assets into same-origin VFS paths.
2. Verify the installed manifest, asset hashes and service-worker cache entries.
3. Reload the VFS and open a project with network disabled.
4. Confirm the worker starts, WASM loads locally, diagnostics appear and formatting/code actions work.
5. Repeat after a browser restart.
6. Confirm there are no external runtime requests and missing/corrupt assets produce explicit errors.

## XDebug migration

XDebug remains a legacy debugger during this transition. Its callers and UI will be moved to parser-backed adapters in stages. Do not remove it until equivalent functionality is available and the editor diagnostics UI is verified.
