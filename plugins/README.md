# n3xn VFS plugins

n3xn VFS 4.0 has a local-first plugin host.

## Built-in plugins

- `crt-visual` — activates the unified CRT phosphor visual layer and registers the `theme.crt` command.
- `monaco-workbench` — adds editor context actions for minimap and word-wrap toggles.
- `p5-runtime` — loads the optional p5.js library from the same-origin service-worker cache only when a p5 command is requested.

Built-in modules are shipped with the app and included in the service-worker shell cache.

## Installing a local plugin

Open **Plugins** in the VFS workbench and choose a `.js` or `.mjs` file from the device. The source is copied into the encrypted VFS at `/.n3xn/plugins/`; the OPFS-backed VFS stores the encrypted payload locally. The plugin manifest is stored alongside it.

A plugin must be a self-contained ES module with a default initializer:

```js
export default async function init(api) {
  api.registerPlugin({
    id: "my-plugin",
    name: "My Plugin",
    version: "1.0.0",
    description: "A local n3xn extension"
  });

  api.registerCommand("my-plugin.hello", () => {
    console.log("Hello from n3xn");
  });

  api.registerEditorAction({
    id: "my-plugin.editor-action",
    label: "My editor action",
    run(editor) {
      editor.trigger("my-plugin", "editor.action.formatDocument", null);
    }
  });
}
```

Available API methods: `registerPlugin`, `registerCommand`, `runCommand`, `registerEditorAction`, `registerTheme`, `on`, and `emit`.

## Security and offline behavior

Plugins run with the same page privileges as n3xn itself. They are not sandboxed. Only install code you trust.

The host, built-ins, and plugin manifest are local-first. No plugin is fetched from a third-party CDN. A locally installed plugin remains available offline after it has been installed.

p5.js, Three.js, PixiJS, and similar creative libraries should be optional local plugin dependencies, not unconditional shell dependencies. The core CRT effects are CSS-only to avoid a permanent animation loop and unnecessary memory use.
