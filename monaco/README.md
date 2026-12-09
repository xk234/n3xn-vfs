# Complete local Monaco Editor distribution

n3xn vendors the official **Monaco Editor 0.52.0** npm distribution locally. There is no Monaco CDN fallback.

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

Worker URLs are bootstrapped from the same-origin `/monaco/` root. Keep the minified `vs/` tree at exactly this path; do not nest it under another `min/` directory. The editor registers all 89 language IDs from `/monaco/languages.json` and loads each AMD tokenizer/configuration module lazily when a file using that language is opened. The additional dev, ESM, and source-map distributions are preserved for future use and are not downloaded by the editor unless requested.

## Offline behavior and Chromebook memory

The service worker routes all `/monaco/` requests through its local-vendor cache. It warms only the small set of core runtime files during installation, then caches additional language modules, workers, fonts, CSS, and other package files as they are requested. It intentionally does **not** eagerly load the full 94 MB unpacked package into cache at install time; this avoids a large first-install memory/network spike on low-memory Chromebooks. Once a file has been successfully cached, it can be served offline.

## Package provenance and license

- Package: `monaco-editor`
- Version: `0.52.0`
- Upstream: https://github.com/microsoft/monaco-editor
- npm archive: https://registry.npmjs.org/monaco-editor/-/monaco-editor-0.52.0.tgz

Keep the upstream MIT license and third-party notices with the vendored package.
