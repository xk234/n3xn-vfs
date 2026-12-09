/* n3xn VFS 4.0 — local-first first-party plugin host.
   Installed plugin modules are stored inside the encrypted VFS (OPFS-backed).
   Plugins execute with app privileges; only install code you trust. */

import * as securityReview from "./security-review.js";

const API_VERSION = 1;
const MANIFEST_PATH = "/.n3xn/plugins/manifest.json";
const plugins = new Map();
const commands = new Map();
const editorActions = [];
const listeners = new Map();
let context = {};
let bootPromise = null;

function emit(name, detail) {
  (listeners.get(name) || []).forEach((fn) => {
    try { fn(detail); } catch (error) { console.error("[n3xn plugin event]", name, error); }
  });
}

function apiFor(pluginId) {
  return Object.freeze({
    apiVersion: API_VERSION,
    context,
    registerPlugin(meta = {}) {
      const id = String(meta.id || pluginId || "").trim();
      if (!id) throw new Error("Plugin id is required");
      plugins.set(id, { ...meta, id, source: pluginId === id ? "builtin" : "local", active: true });
      emit("plugins:changed", getPlugins());
      return id;
    },
    registerCommand(id, handler, meta = {}) {
      if (typeof handler !== "function") throw new TypeError("Command handler must be a function");
      const key = String(id);
      commands.set(key, { id: key, handler, pluginId, ...meta });
      emit("commands:changed", [...commands.keys()]);
    },
    runCommand(id, ...args) {
      const command = commands.get(String(id));
      if (!command) throw new Error("Unknown n3xn command: " + id);
      return command.handler(...args);
    },
    registerEditorAction(action) {
      if (!action || !action.id || typeof action.run !== "function") throw new TypeError("Editor action requires id and run()");
      editorActions.push({ ...action, pluginId });
      attachEditorActions();
    },
    registerTheme(id, definition) {
      if (!window.monaco?.editor) throw new Error("Monaco is not initialized");
      window.monaco.editor.defineTheme(String(id), definition);
    },
    on(name, handler) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(handler);
      return () => listeners.get(name)?.delete(handler);
    },
    emit
  });
}

function attachEditorActions() {
  const editor = window.__n3xnEditor;
  if (!editor) return;
  const attached = editor.__n3xnPluginActionIds || (editor.__n3xnPluginActionIds = new Map());
  editorActions.forEach((action) => {
    if (attached.has(action.id)) return;
    try {
      const disposable = editor.addAction({
        id: action.id,
        label: action.label || action.id,
        keybindings: action.keybindings || [],
        contextMenuGroupId: action.contextMenuGroupId || "navigation",
        contextMenuOrder: action.contextMenuOrder || 1,
        run: (ed) => action.run(ed, context)
      });
      attached.set(action.id, { pluginId: action.pluginId, disposable });
    } catch (error) {
      console.warn("[n3xn plugin] Could not attach editor action", action.id, error);
    }
  });
}

async function readManifest(fs) {
  try {
    const file = await fs.readFile(MANIFEST_PATH);
    return JSON.parse(new TextDecoder().decode(file.content));
  } catch (_) {
    return { version: 1, plugins: [] };
  }
}

async function loadLocalPlugin(fs, entry) {
  const file = await fs.readFile(entry.path);
  const source = new TextDecoder().decode(file.content);
  const mayRun = await securityReview.reviewSource(source, entry.path, { title: "Local plugin: " + entry.id });
  if (!mayRun) throw Object.assign(new Error("Plugin launch cancelled after security review"), { code: "N3XN_RUN_CANCELLED" });
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  try {
    const mod = await import(url);
    if (typeof mod.default !== "function") throw new Error("Plugin must default-export an initializer");
    await mod.default(apiFor(entry.id), entry);
    plugins.set(entry.id, { ...entry, source: "local", active: true });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function bootLocalPlugins(appContext = {}) {
  if (bootPromise) return bootPromise;
  context = appContext;
  bootPromise = (async () => {
    const builtins = [
      ["crt-visual", () => import("../plugins/crt-visual.js")],
      ["monaco-workbench", () => import("../plugins/monaco-workbench.js")],
      ["p5-runtime", () => import("../plugins/p5-runtime.js")]
    ];
    for (const [id, load] of builtins) {
      try {
        const mod = await load();
        await mod.default(apiFor(id));
      } catch (error) {
        console.error("[n3xn plugin] Built-in plugin failed:", id, error);
      }
    }
    if (context.fs) {
      const manifest = await readManifest(context.fs);
      for (const entry of manifest.plugins || []) {
        if (!entry || !entry.id || !entry.path) continue;
        try { await loadLocalPlugin(context.fs, entry); }
        catch (error) { console.warn("[n3xn plugin] Local plugin failed:", entry.id, error); }
      }
    }
    attachEditorActions();
    emit("app:plugins-ready", getPlugins());
    return getPlugins();
  })();
  return bootPromise;
}

export function getPlugins() {
  return [...plugins.values()].map(({ id, name, version, description, source, active }) => ({
    id, name: name || id, version: version || "0.0.0", description: description || "",
    source: source || "builtin", active: active !== false
  }));
}

export async function installLocalPlugin(file, fs) {
  if (!file || !/\.m?js$/i.test(file.name || "")) throw new Error("Choose a .js or .mjs plugin file");
  if (file.size > 2 * 1024 * 1024) throw new Error("Plugin source is limited to 2 MiB");
  const id = String(file.name).replace(/\.m?js$/i, "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!id) throw new Error("Invalid plugin filename");
  const dir = "/.n3xn/plugins";
  await fs.mkdir(dir, { parents: true });
  const path = dir + "/" + id + ".js";
  await fs.writeFile(path, await file.text(), { mime: "text/javascript" });
  const manifest = await readManifest(fs);
  manifest.plugins = (manifest.plugins || []).filter((p) => p.id !== id);
  manifest.plugins.push({ id, name: id, path, version: "local" });
  await fs.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2), { mime: "application/json" });
  await loadLocalPlugin(fs, { id, name: id, path, version: "local" });
  emit("plugins:changed", getPlugins());
  return id;
}

export async function removeLocalPlugin(id, fs) {
  const manifest = await readManifest(fs);
  const entry = (manifest.plugins || []).find((p) => p.id === id);
  if (!entry) throw new Error("Local plugin not found");
  await fs.remove(entry.path).catch(() => {});
  manifest.plugins = manifest.plugins.filter((p) => p.id !== id);
  await fs.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2), { mime: "application/json" });
  plugins.delete(id);
  for (const [key, command] of commands) if (command.pluginId === id) commands.delete(key);
  const editor = window.__n3xnEditor;
  const attached = editor && editor.__n3xnPluginActionIds;
  if (attached) {
    for (const [actionId, item] of attached) {
      if (item.pluginId !== id) continue;
      try { item.disposable?.dispose?.(); } catch (_) {}
      attached.delete(actionId);
    }
  }
  for (let i = editorActions.length - 1; i >= 0; i--) {
    if (editorActions[i].pluginId === id) editorActions.splice(i, 1);
  }
  emit("plugins:changed", getPlugins());
}

export function openPluginManager(fs) {
  let panel = document.getElementById("n3xn-plugin-manager");
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "n3xn-plugin-manager";
    panel.className = "n3xn-plugin-overlay";
    panel.innerHTML = '<section class="n3xn-plugin-window"><header><div><strong>n3xn Plugin Center</strong><small>Local-first · OPFS-backed · Offline</small></div><button type="button" data-close aria-label="Close">×</button></header><div class="n3xn-plugin-body"><div class="n3xn-plugin-list"></div><div class="n3xn-plugin-install"><label for="n3xn-plugin-file">Install local plugin (.js / .mjs)</label><input id="n3xn-plugin-file" type="file" accept=".js,.mjs,text/javascript"/><p>Plugins execute with application privileges. Only install code you trust.</p><button type="button" class="btn primary" data-install>Install from device</button></div><output></output></div></section>';
    document.body.appendChild(panel);
    panel.addEventListener("click", (event) => { if (event.target === panel || event.target.closest("[data-close]")) panel.classList.remove("open"); });
    panel.querySelector("[data-install]").addEventListener("click", async () => {
      const input = panel.querySelector("#n3xn-plugin-file");
      const output = panel.querySelector("output");
      try {
        if (!input.files?.[0]) throw new Error("Choose a plugin file first");
        const id = await installLocalPlugin(input.files[0], fs);
        output.textContent = "Installed " + id;
        input.value = "";
        render();
      } catch (error) { output.textContent = error.message || String(error); }
    });
  }
  function render() {
    const list = panel.querySelector(".n3xn-plugin-list");
    list.innerHTML = "";
    getPlugins().forEach((plugin) => {
      const row = document.createElement("article");
      const name = document.createElement("strong");
      name.textContent = plugin.name;
      const desc = document.createElement("p");
      desc.textContent = plugin.description || plugin.id + " · " + plugin.source;
      const meta = document.createElement("small");
      meta.textContent = plugin.source.toUpperCase() + " · " + plugin.version;
      row.append(name, desc, meta);
      if (plugin.source === "local") {
        const remove = document.createElement("button");
        remove.className = "btn small ghost";
        remove.textContent = "Uninstall";
        remove.addEventListener("click", async () => {
          await removeLocalPlugin(plugin.id, fs);
          render();
        });
        row.appendChild(remove);
      }
      list.appendChild(row);
    });
  }
  render();
  panel.classList.add("open");
}

export const pluginAPI = {
  bootLocalPlugins, getPlugins, installLocalPlugin, removeLocalPlugin, openPluginManager,
  runCommand(id, ...args) {
    const command = commands.get(String(id));
    if (!command) throw new Error("Unknown n3xn command: " + id);
    return command.handler(...args);
  },
  listCommands() { return [...commands.values()].map(({ id, pluginId, label }) => ({ id, pluginId, label: label || id })); }
};
if (typeof window !== "undefined") window.__n3xnPlugins = pluginAPI;
