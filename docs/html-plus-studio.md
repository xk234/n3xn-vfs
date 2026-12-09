# HTML+ Studio

HTML+ Studio is the modular, multi-file website editor at `/html-editor/`. The main n3xn shell opens it in a same-origin iframe and owns the privileged VFS bridge. The editor page does not receive the account key or direct database access.

## Modules

- `src/bridge.js` — request/response protocol to the shell host.
- `src/project.js` — project root, file list, path helpers, and file operations.
- `src/editor.js` — Monaco models, multi-file tabs, dirty state, and save-all.
- `src/preview.js` — isolated preview and relative asset URL resolution.
- `src/tools.js` — reusable HTML snippets, metadata helpers, and JS Paint actions.
- `src/workspaces.js` — publish a site into a first-class N3XN WorkSpace.
- `../js/html-editor-host.js` — host-side VFS, WorkSpaces, visual-builder, and Paint adapter.
- `css/editor.css` — editor layout and responsive shell styles.

The older visual DOM editor remains available as **Visual designer**. It is kept separate so the code editor, preview, and future design tools can evolve independently.

## Current capabilities

- Monaco editing for HTML, CSS, JavaScript, JSON, Markdown, SVG/XML, TypeScript, SCSS, and related text files.
- Multiple open file tabs, dirty markers, save-all, new pages/files, directory creation through file paths, multi-file and folder import, and ZIP export.
- Live preview with local image, stylesheet, font, and other asset URL mapping; local CSS `url()` and `@import` references are rewritten to preview object URLs.
- Desktop/tablet/mobile preview widths.
- Insertable navigation, hero, grid, card, button, image, form, and footer snippets.
- Quick checks for title, viewport metadata, image alt text, main landmark, and H1 presence. This is a convenience check, not a complete accessibility audit.
- JS Paint integration for creating a drawing asset, saving it under the project assets directory, and inserting it into the active HTML file. Existing VFS images can be opened for editing.
- Publish the project as a VFS-backed WorkSpace and launch it in an embedded runtime.

The preview is intentionally sandboxed. Browser restrictions and external services still apply. Static preview resolves normal relative asset references, but it is not a full server runtime: complex module graphs, server-side routes, build tools, and backend code should be tested through a WorkSpace runtime.

## Host API for other n3xn apps

The shell exposes `window.n3xn.htmlEditor` after startup:

```js
// Open HTML+ Studio at a VFS file.
window.n3xn.htmlEditor.openFile("/Sites/example/index.html");

// Open a project folder and optional entry file.
window.n3xn.htmlEditor.openProject("/Sites/example", "index.html");

// Create a project folder and starter entry page.
const project = await window.n3xn.htmlEditor.createProject({
  name: "My site",
  entry: "index.html",
  entryContent: "<!doctype html><title>My site</title><h1>Hello</h1>"
});

// Open with explicit options.
window.n3xn.htmlEditor.open({
  root: "/Sites/example",
  path: "/Sites/example/index.html"
});

// Open the legacy visual DOM designer.
window.n3xn.htmlEditor.openVisual("/Sites/example/index.html");

// Open JS Paint from another first-party app.
window.n3xn.htmlEditor.draw({
  fileName: "drawing.png",
  saveDirectory: "/Sites/example/assets"
});

// Close HTML+ Studio.
window.n3xn.htmlEditor.close();
```

The host owns the encrypted VFS session. Child editor requests are same-origin, source-checked, and constrained to the active project root. The host adapter exposes a narrow set of file operations rather than exposing the filesystem module or database to the editor iframe.

## JS Paint integration

HTML+ uses the existing JS Paint bridge. It opens Paint above the editor, lets the user save into the current project's assets directory, and receives the final VFS path when Paint closes. The saved drawing is inserted at the active Monaco cursor as an image reference.

The bridge uses JS Paint's documented `systemHooks.showSaveFileDialog`, `showOpenFileDialog`, `writeBlobToHandle`, and `readBlobFromHandle` contract. See the [JS Paint embedding documentation](https://github.com/1j01/jspaint#embedding) for the upstream API.

## WorkSpaces integration

**WorkSpace** creates a project from the current folder, copies all files into the workspace VFS, writes a manifest whose entry points to the active HTML page, and offers to launch it. The WorkSpace runtime provides the richer virtual-origin execution path for relative URLs, workers, and app APIs.

## Planned expansion

The module boundaries are intended to support later tools without turning `main.js` into a monolith:

- Visual block/page designer with undoable layout operations.
- Component and reusable-section library.
- Site-wide navigation/page manager, themes, and global styles.
- Accessibility, SEO, broken-link, and responsive-layout audits.
- Form builder and submission adapters.
- Media manager, image optimization, and asset references.
- WorkSpace templates, publish profiles, and deploy/export targets.
- Shared integration events for other first-party n3xn apps.

These are roadmap items, not claims that they already exist.
