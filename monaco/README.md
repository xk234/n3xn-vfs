# Local Monaco vendor files

n3xn loads Monaco exclusively from this directory. There is intentionally no CDN fallback.

## Required manual vendor tree

Use Monaco Editor **0.52.0**. Copy the contents of the npm package's `min/vs/` directory into this repository's `/monaco/vs/` directory, preserving the directory tree.

Required entry point:

`/monaco/vs/loader.js`

The complete `vs/` tree is required, not just the loader. Monaco dynamically loads editor modules, language contributions, CSS, fonts, and workers.

Expected examples:

- `/monaco/vs/loader.js`
- `/monaco/vs/editor/editor.main.js`
- `/monaco/vs/editor/editor.main.css`
- `/monaco/vs/base/worker/workerMain.js`
- `/monaco/vs/language/`
- `/monaco/vs/basic-languages/`
- `/monaco/vs/base/browser/ui/`

Do not put the npm package's outer `min/` folder in the path. The final path must be `/monaco/vs/loader.js`.

The service worker caches same-origin files on first successful request. Commit the complete vendor tree before expecting first-run offline operation.

## License

Preserve Monaco's upstream license and third-party notices in the vendor tree.
