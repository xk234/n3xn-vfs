/**
 * n3xn Monaco plugin host.
 * Loads only same-origin modules listed in /plugins/monaco/manifest.json.
 * Plugins may register Monaco language providers, themes, and editor actions.
 */
const loaded = new Map();
const disposables = [];
const registered = new Set();

function assertLocalModule(value, baseUrl) {
  const url = new URL(String(value || ""), baseUrl);
  if (url.origin !== location.origin || !url.pathname.startsWith("/plugins/") || !(url.pathname.endsWith(".js") || url.pathname.endsWith(".mjs"))) {
    throw new Error("Monaco plugins must be JavaScript modules served locally from /plugins/");
  }
  return url;
}
function safeId(value) {
  const id = String(value || "").trim();
  if (!/^[a-z0-9][a-z0-9._-]{1,79}$/i.test(id)) throw new Error("Invalid Monaco plugin contribution ID");
  return id;
}

export async function loadMonacoPlugins(monaco, editor, options = {}) {
  if (!monaco?.editor || !monaco?.languages || !editor) return { loaded: 0, skipped: 0 };
  const manifestUrl = new URL(options.manifest || "/plugins/monaco/manifest.json", location.origin);
  if (manifestUrl.origin !== location.origin || !manifestUrl.pathname.startsWith("/plugins/")) throw new Error("Plugin manifest must be same-origin and local");
  const response = await fetch(manifestUrl.href, { cache: "no-cache", credentials: "same-origin" });
  if (!response.ok) throw new Error("Monaco plugin manifest unavailable: HTTP " + response.status);
  const manifest = await response.json();
  if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.plugins)) throw new Error("Unsupported Monaco plugin manifest");
  const api = {
    monaco,
    editor,
    registerPlugin(descriptor) {
      const id = safeId(descriptor?.id);
      if (registered.has(id)) return false;
      registered.add(id);
      return true;
    },
    registerDisposable(disposable) {
      if (disposable && typeof disposable.dispose === "function") disposables.push(disposable);
      return disposable;
    },
    registerEditorAction(descriptor) {
      if (!descriptor || typeof descriptor.run !== "function") throw new TypeError("Editor action requires a run(editor) function");
      const id = safeId(descriptor.id);
      if (registered.has("action:" + id)) return null;
      registered.add("action:" + id);
      return api.registerDisposable(editor.addAction({ ...descriptor, id }));
    },
    registerTheme(id, definition) {
      monaco.editor.defineTheme(safeId(id), definition);
    },
    registerLanguage(definition) {
      const id = safeId(definition?.id);
      if (!monaco.languages.getLanguages().some(item => item.id === id)) {
        monaco.languages.register({
          id,
          extensions: (definition.extensions || []).map(value => String(value).startsWith(".") ? String(value) : "." + String(value)),
          aliases: definition.aliases || undefined
        });
      }
      const tokens = definition.monarch || definition.tokens;
      if (tokens) monaco.languages.setMonarchTokensProvider(id, tokens);
      if (definition.configuration) monaco.languages.setLanguageConfiguration(id, definition.configuration);
      return id;
    },
    registerLanguageProvider(kind, language, provider) {
      const method = {
        completion: "registerCompletionItemProvider",
        hover: "registerHoverProvider",
        definition: "registerDefinitionProvider",
        references: "registerReferenceProvider",
        implementation: "registerImplementationProvider",
        typeDefinition: "registerTypeDefinitionProvider",
        codeAction: "registerCodeActionProvider",
        formatting: "registerDocumentFormattingEditProvider",
        rangeFormatting: "registerDocumentRangeFormattingEditProvider",
        onTypeFormatting: "registerOnTypeFormattingEditProvider",
        signatureHelp: "registerSignatureHelpProvider",
        codeLens: "registerCodeLensProvider",
        documentSymbol: "registerDocumentSymbolProvider",
        foldingRange: "registerFoldingRangeProvider",
        rename: "registerRenameProvider",
        color: "registerColorProvider",
        inlayHints: "registerInlayHintsProvider",
        links: "registerLinkProvider"
      }[kind];
      if (!method || typeof monaco.languages[method] !== "function") throw new Error("Unsupported Monaco provider: " + kind);
      return api.registerDisposable(monaco.languages[method](language, provider));
    }
  };
  let skipped = 0;
  for (const item of manifest.plugins) {
    if (!item || item.enabled === false || !item.module) { skipped++; continue; }
    const id = safeId(item.id);
    if (loaded.has(id)) continue;
    try {
      const moduleUrl = assertLocalModule(item.module, manifestUrl);
      const module = await import(moduleUrl.href);
      const activate = typeof module.default === "function" ? module.default : module.activate;
      if (typeof activate !== "function") throw new Error("Plugin must export a default function or activate(api)");
      await activate(api);
      loaded.set(id, { id, version: String(item.version || "0"), module: moduleUrl.pathname, loadedAt: Date.now() });
      console.info("[n3xn Monaco] Plugin loaded:", id);
    } catch (error) {
      skipped++;
      console.warn("[n3xn Monaco] Plugin skipped:", id, error);
    }
  }
  window.__n3xnMonacoPlugins = [...loaded.values()];
  return { loaded: loaded.size, skipped, plugins: window.__n3xnMonacoPlugins.slice() };
}

export function getLoadedMonacoPlugins() { return [...loaded.values()]; }
export function disposeMonacoPlugins() {
  for (const disposable of disposables.splice(0)) { try { disposable.dispose(); } catch (_) {} }
  loaded.clear();
  registered.clear();
  if (typeof window !== "undefined") window.__n3xnMonacoPlugins = [];
}
