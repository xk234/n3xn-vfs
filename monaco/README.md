# Complete local Monaco Editor distribution

n3xn targets the official **Monaco Editor 0.52.0** npm distribution. While the full package waits for upload, the service worker uses a cache-first same-origin `/monaco/` route with a pinned jsDelivr fallback. Eruda remains fully local under `/eruda/` and never falls back to a CDN.

## Upload the complete package

Open [the browser-based package uploader](./upload.html) (or `/monaco/upload.html` on the deployed site), choose the official `monaco-editor-0.52.0.tgz` archive, and provide a short-lived GitHub classic token with `public_repo` access. The uploader:

- streams and unpacks the gzip/tar archive in the browser;
- validates the package name and version;
- uploads every distribution file through GitHub's Git Data API;
- creates one tree and one commit on the selected branch;
- keeps the token in memory only and clears it after the run.

The complete npm distribution is 1,467 files. The uploader also derives a compact `languages.json` registry from the upstream ESM contribution modules, covering 89 built-in language IDs. Uploading each file as a Git blob can take a while and may be throttled by GitHub; the page displays progress and retries rate limits. Do not close the tab during upload. If the branch changes while the upload is running, it aborts before creating a commit.

## Repository layout

The uploader preserves all four published distribution variants:

| npm package path | n3xn path | Purpose |
|---|---|---|
| `min/vs/` | `/monaco/vs/` | Minified AMD browser runtime; this is the active editor runtime |
| `dev/vs/` | `/monaco/dev/vs/` | Development/debug AMD distribution |
| `esm/vs/` | `/monaco/esm/vs/` | ES module distribution for bundlers and module-based integrations |
| `min-maps/vs/` | `/monaco/min-maps/vs/` | Source maps for the minified distribution |

It also includes `monaco.d.ts`, `package.json`, the upstream README and changelog, `LICENSE`, and `ThirdPartyNotices.txt`.

## Runtime entry points

The existing n3xn loader uses:

- `/monaco/vs/loader.js`
- `/monaco/vs/editor/editor.main.js`
- `/monaco/vs/base/worker/workerMain.js`

Worker URLs are bootstrapped from the same-origin `/monaco/` root. Keep the minified `vs/` tree at exactly this path; do not nest it under another `min/` directory. The editor registers all 89 language IDs from the committed `/monaco/languages.json` registry, generated from Monaco 0.52.0's upstream ESM language contributions, and loads each AMD tokenizer/configuration module lazily when a file using that language is opened. The additional dev, ESM, and source-map distributions are preserved for future use and are not downloaded by the editor unless requested.

## Offline behavior and Chromebook memory

The service worker uses separate persistent caches for repository-hosted Monaco files and CDN fallbacks. For each `/monaco/` request it checks the local-vendor cache, tries the same-origin repository path, checks the CDN cache, and only then fetches the exact matching file from `https://cdn.jsdelivr.net/npm/monaco-editor@0.52.0/min/`. This ordering means a future full local upload automatically takes precedence over previously cached CDN copies. AMD modules and workers continue to use stable same-origin paths. The small core runtime set is warmed during service-worker installation; language tokenizers, workers, themes, CSS, fonts, and other assets are cached lazily when requested. It does **not** eagerly download the full 94 MB package. After each asset has been fetched once successfully, it is available offline. If an asset has not yet been fetched and the device is offline, that first request cannot be fulfilled.

## Package provenance and license

- Package: `monaco-editor`
- Version: `0.52.0`
- Upstream: https://github.com/microsoft/monaco-editor
- npm archive: https://registry.npmjs.org/monaco-editor/-/monaco-editor-0.52.0.tgz

Keep the upstream MIT license and third-party notices with the vendored package.


## Temporary CDN-backed runtime

Until the full npm archive is uploaded, the `/monaco/` path is a same-origin virtual vendor tree backed by jsDelivr. The service worker pins the source to Monaco 0.52.0 and caches successful responses under their local `/monaco/` request URLs. It prefers actual repository files before using the CDN, so the later full upload can be deployed without changing the editor loader. Repository-hosted Monaco assets and CDN-backed assets are stored separately, so a later full local upload can take precedence without deleting the cached CDN fallback.

Eruda is independent: `/eruda/eruda.js` and `/eruda/n3xn-eruda.css` are served only from the repository and its local cache.


## Monaco loader recovery (4.0.22-beta)

The service worker install phase no longer waits for optional heavyweight packs; it warms only the Monaco core, local Eruda, and JSZip before activation. Monaco CDN requests now try cdnjs first and jsDelivr second, rejecting HTML error pages. The main editor uses the same-origin cache-first route only when the service worker actually controls the page; otherwise it loads from cdnjs. Penguin's Eruda Console and Sources editor use cdnjs directly so blob-backed previews are not dependent on service-worker control.
