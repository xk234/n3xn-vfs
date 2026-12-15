# n3xn Intelligence

Offline-first language tooling foundation for the VFS editor.

## Current stage: foundation only

This stage adds the shared contracts, language detection, editor/model lifecycle manager, worker host, and persistent metadata stores. It does **not** install or execute Biome, ESLint, Tree-sitter, or replace XDebug yet.

## Runtime rules

- Runtime tool code and WASM must be installed under same-origin paths and loaded from the service-worker-controlled origin.
- No runtime CDN fallback. Network access may be used by a future explicit installer/update flow only.
- Expensive analysis runs in dedicated workers. WASM is preferred; ESLint's JS runtime is an explicitly isolated exception.
- WebGPU is not used.
- IndexedDB stores manifests, installation metadata, settings, and compact results.
- OPFS is reserved for larger indexes and tool/project data.
- Missing tools are reported as unavailable; no heuristic substitute is silently run.

## Modules

- `core/detect.js`: filename, extension, shebang, and content-based language detection.
- `core/registry.js`: language/tool capability registry.
- `core/editor-manager.js`: attaches and detaches Monaco models and publishes normalized diagnostics.
- `offline/database.js`: IndexedDB metadata store and OPFS access helpers.
- `offline/worker-loader.js`: same-origin, service-worker-backed dedicated worker creation.
- `workers/analysis.worker.js`: worker protocol shell; tool adapters are added in later stages.
- `index.js`: public API.

## Offline acceptance test

1. Install/pin tool assets into the VFS-owned same-origin paths.
2. Wait for the service worker to cache them and verify the install manifest.
3. Reload with network disabled.
4. Reopen a project and verify the worker, WASM, grammar, and config assets resolve locally.
5. Confirm missing or corrupt assets fail with an explicit offline error, not a CDN request.
