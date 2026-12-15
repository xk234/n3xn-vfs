/**
 * N3XN WorkSpaces — application configuration, VFS-backed project registry,
 * and runtime API facade.
 *
 * Workspaces are projects, not editor previews. The config is deliberately
 * descriptive: browser-enforced capabilities are never silently represented
 * as successful bypasses. The SW virtual-origin transport is implemented by
 * the service-worker runtime layer.
 */
import * as fs from "./fs.js";
import { runPython } from "./python.js";
import * as offlineProxy from "./offline-proxy.js";

export const WORKSPACE_ROOT = "/Workspaces";
export const WORKSPACE_CONFIG = "n3xn.app.json";
export const WORKSPACE_FORMAT = "n3xn-workspace";
export const WORKSPACE_VERSION = 1;

const ORIGIN_MODES = new Set(["https", "http", "blob", "about:blank", "srcdoc", "external"]);
const CORS_MODES = new Set(["native", "same-origin", "n3xn-proxy", "opaque", "disabled"]);
const SW_MODES = new Set(["managed", "native", "disabled", "compatibility"]);
const workspaceWindows = new WeakMap();
const workspaceRuntimeTargets = new Map();
if (typeof window !== "undefined") window.__n3xnWorkspaceRuntimeTargets = workspaceRuntimeTargets;
let workspaceSwToken = null;
const workspaceDiag = (stage,detail,level="info") => { try { window.__n3xnWorkspaceDiag?.log(stage,detail,level); } catch (_) {} };
const DEFAULT_CONFIG = {
  format: WORKSPACE_FORMAT,
  version: WORKSPACE_VERSION,
  app: { id: "", name: "New N3XN App", version: "1.0.0", description: "", author: "" },
  project: { root: ".", entry: "index.html", type: "application", files: "folder" },
  runtime: {
    document: "srcdoc",
    origin: { mode: "virtual", url: null, inherit: "workspace", opaque: false },
    launch: { target: "window", width: 1100, height: 760, resizable: true, fullscreen: false },
    iframe: { enabled: true, sandbox: [], allow: ["fullscreen", "autoplay", "clipboard-read", "clipboard-write"], referrerPolicy: "no-referrer" },
    srcdoc: { enabled: true, inheritOrigin: true, sandbox: [], baseUrl: null }
  },
  network: {
    enabled: true,
    cors: { mode: "native", rewrite: false, preflight: "native", credentials: "same-origin", allowedOrigins: [] },
    proxy: { enabled: false, provider: "none", url: null, route: "fetch" },
    wisp: { enabled: false, endpoint: null, transport: "epoxy", reconnect: true, protocols: [] },
    request: { headers: {}, removeHeaders: [], credentials: "same-origin", redirect: "follow", referrerPolicy: "strict-origin-when-cross-origin" },
    response: { headers: {}, removeHeaders: [], exposeHeaders: [], contentSecurityPolicy: "preserve", mimeOverrides: {} },
    rewrite: { enabled: false, html: true, css: true, javascript: true, workers: true, wasm: false, preserveRelativePaths: true },
    rules: []
  },
  serviceWorker: {
    mode: "managed",
    enabled: true,
    scope: "./",
    allowRegistration: false,
    script: "sw.js",
    updateViaCache: "none",
    actions: ["cache.clear", "cache.keys"],
    caches: { enabled: true, namespace: "default", maxEntries: 500, maxBytes: 268435456 }
  },
  security: {
    vfs: { encryption: "required", algorithm: "AES-GCM-256", exposeKeys: false, plaintextExport: false, directOpfsAccess: false },
    filesystem: { scope: "workspace-only", allowConfigWrite: false, allowWorkspaceDelete: false, denyPaths: ["n3xn.app.json", ".n3xn/**"] },
    isolation: { level: "sandboxed-opaque", warnOnTrustedMode: true }
  },
  storage: {
    persistent: true,
    backend: "encrypted-vfs",
    keyValue: true,
    namespace: null,
    localStorage: false,
    sessionStorage: false,
    indexedDB: false,
    cacheStorage: false,
    opfs: false,
    quotaBytes: null
  },
  apis: {
    filesystem: true, workspace: true, python: true, network: true, proxy: true,
    wisp: true, cache: true, serviceWorker: true, windows: true, terminal: false
  },
  python: { enabled: true, engine: "pyodide", version: "0.26.2", packages: [], startup: null, exposeAs: "n3xn.python" },
  permissions: {
    prompts: ["camera", "microphone", "geolocation", "notifications", "clipboard-read", "clipboard-write"],
    allow: ["fullscreen", "autoplay"],
    deny: [],
    userGestureRequired: true
  },
  headers: { request: {}, response: {}, navigation: {} },
  overrides: { global: {}, origin: {}, document: {}, path: [], rules: [] },
  debugging: { enabled: true, console: true, network: true, errors: true, verbose: false }
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
function isObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function merge(base, patch) {
  if (!isObject(base) || !isObject(patch)) return patch === undefined ? clone(base) : clone(patch);
  const out = clone(base);
  for (const [key, value] of Object.entries(patch)) {
    out[key] = isObject(value) && isObject(out[key]) ? merge(out[key], value) : clone(value);
  }
  return out;
}
function cleanId(value) {
  const id = String(value || "").toLowerCase().trim().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!id || id === "." || id === "..") throw new Error("Workspace ID must contain letters or numbers.");
  return id.slice(0, 80);
}
function normalizePath(path) {
  const parts = String(path || "").replace(/\\/g, "/").split("/");
  const out = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!out.length) throw new Error("Workspace path escapes its root.");
      out.pop();
    } else out.push(part);
  }
  return out.join("/");
}
function workspacePath(id, path = "") {
  const clean = normalizePath(path);
  return WORKSPACE_ROOT + "/" + cleanId(id) + (clean ? "/" + clean : "");
}
function validateHeaders(headers, label, errors) {
  if (!isObject(headers)) {
    errors.push(label + " must be an object of header-name/header-value pairs.");
    return;
  }
  for (const [name, value] of Object.entries(headers)) {
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) errors.push(label + " contains an invalid header name: " + name);
    if (typeof value !== "string" && typeof value !== "number") errors.push(label + "." + name + " must be a string or number.");
    if (/^(host|content-length|connection|transfer-encoding|upgrade|origin|referer|cookie2?|accept-encoding|accept-charset|access-control-request-headers|access-control-request-method|date|dnt|expect|keep-alive|permissions-policy|te|trailer|via|set-cookie2?|sec-.*|proxy-.*)$/i.test(name)) {
      errors.push(label + "." + name + " is browser-controlled and cannot be overridden by page JavaScript.");
    }
  }
}
export function validateWorkspaceConfig(input) {
  const errors = [];
  if (!isObject(input)) return { valid: false, errors: ["Workspace config must be a JSON object."] };
  if (input.format !== WORKSPACE_FORMAT) errors.push("format must be '" + WORKSPACE_FORMAT + "'.");
  if (input.version !== WORKSPACE_VERSION) errors.push("Unsupported workspace config version.");
  if (!isObject(input.app) || !input.app.id) errors.push("app.id is required.");
  if (!isObject(input.runtime)) errors.push("runtime settings are required.");
  const mode = input.runtime && input.runtime.document;
  if (!ORIGIN_MODES.has(mode)) errors.push("runtime.document must be one of: " + [...ORIGIN_MODES].join(", ") + ".");
  const cors = input.network && input.network.cors && input.network.cors.mode;
  if (cors && !CORS_MODES.has(cors)) errors.push("Unsupported CORS mode: " + cors);
  const swMode = input.serviceWorker && input.serviceWorker.mode;
  if (swMode && !SW_MODES.has(swMode)) errors.push("Unsupported service-worker mode: " + swMode);
  const security = input.security || {};
  const vfsSecurity = merge(DEFAULT_CONFIG.security.vfs, security.vfs || {});
  if (vfsSecurity.encryption !== "required" || vfsSecurity.algorithm !== "AES-GCM-256") errors.push("VFS encryption is mandatory and cannot be changed by a workspace.");
  if (vfsSecurity.exposeKeys !== false || vfsSecurity.plaintextExport !== false || vfsSecurity.directOpfsAccess !== false) errors.push("Workspace configuration cannot expose VFS keys, plaintext storage, or direct OPFS access.");
  if (input.storage && input.storage.backend && input.storage.backend !== "encrypted-vfs") errors.push("Workspace key-value storage must use the encrypted VFS backend.");
  const fsSecurity = merge(DEFAULT_CONFIG.security.filesystem, security.filesystem || {});
  if (fsSecurity.scope !== "workspace-only" || fsSecurity.allowConfigWrite !== false || fsSecurity.allowWorkspaceDelete !== false) errors.push("Workspace filesystem security cannot be weakened.");
  if (input.network) {
    validateHeaders(input.network.request && input.network.request.headers || {}, "network.request.headers", errors);
    validateHeaders(input.network.response && input.network.response.headers || {}, "network.response.headers", errors);
    validateHeaders(input.headers && input.headers.request || {}, "headers.request", errors);
    validateHeaders(input.headers && input.headers.response || {}, "headers.response", errors);
  }
  if (mode === "http" && input.serviceWorker && input.serviceWorker.enabled && input.serviceWorker.mode === "native") {
    errors.push("HTTP remote documents cannot register service workers. Use managed N3XN routing or HTTPS.");
  }
  if (mode === "blob" && input.serviceWorker && input.serviceWorker.mode === "native") {
    errors.push("A blob: document cannot be the script URL/scope host for a native service-worker registration.");
  }
  const isolation = input.security && input.security.isolation && input.security.isolation.level || "same-origin-path";
  if (!["same-origin-path","sandboxed-opaque"].includes(isolation)) errors.push("Unsupported workspace isolation level: " + isolation);
  if (isolation === "sandboxed-opaque" && mode !== "srcdoc") errors.push("sandboxed-opaque isolation currently requires runtime.document=srcdoc.");
  if (isolation === "sandboxed-opaque" && input.storage && ["localStorage","sessionStorage","indexedDB","cacheStorage","opfs"].some(name => input.storage[name] === true)) errors.push("Opaque sandbox mode cannot enable direct browser storage APIs; use encrypted n3xn.storage instead.");
  if (mode === "about:blank" && input.runtime && input.runtime.origin && input.runtime.origin.opaque) {
    errors.push("about:blank inherits its creator's origin; it cannot be configured as an arbitrary opaque origin.");
  }
  return { valid: errors.length === 0, errors };
}
export function createWorkspaceConfig(metadata = {}, overrides = {}) {
  const config = merge(DEFAULT_CONFIG, overrides);
  config.app = merge(config.app, metadata);
  config.app.id = cleanId(config.app.id || config.app.name);
  config.storage.namespace = config.storage.namespace || config.app.id;
  config.network.wisp.enabled = !!config.network.wisp.enabled;
  return config;
}
async function readText(path) {
  const file = await fs.readFile(path);
  if (typeof file === "string") return file;
  if (file instanceof Blob) return file.text();
  if (file && typeof file.text === "function") return file.text();
  if (file instanceof ArrayBuffer) return new TextDecoder().decode(file);
  if (file instanceof Uint8Array) return new TextDecoder().decode(file);
  throw new Error("Could not decode workspace config at " + path);
}
async function writeText(path, value) {
  await fs.writeFile(path, String(value), { mime: "application/json" });
}
export async function listWorkspaces() {
  if (!fs.isDir(WORKSPACE_ROOT)) return [];
  return fs.ls(WORKSPACE_ROOT).filter(item => item.type === "dir").map(item => ({
    id: item.name,
    path: workspacePath(item.name),
    configPath: workspacePath(item.name, WORKSPACE_CONFIG)
  }));
}
export async function createWorkspace(metadata = {}, options = {}) {
  const config = createWorkspaceConfig(metadata, options.config || {});
  const check = validateWorkspaceConfig(config);
  if (!check.valid) throw new Error(check.errors.join("\n"));
  const root = workspacePath(config.app.id);
  if (fs.exists(root)) throw new Error("Workspace already exists: " + config.app.id);
  await fs.mkdir(root, { parents: true });
  await writeText(root + "/" + WORKSPACE_CONFIG, JSON.stringify(config, null, 2));
  if (options.entryContent != null) {
    const entry = normalizePath(config.project.entry || "index.html");
    const entryPath = root + "/" + entry;
    const parent = entryPath.slice(0, entryPath.lastIndexOf("/"));
    if (parent && !fs.exists(parent)) await fs.mkdir(parent, { parents: true });
    await fs.writeFile(entryPath, options.entryContent, { mime: "text/html" });
  }
  return openWorkspace(config.app.id);
}
export async function readWorkspaceConfig(id) {
  const path = workspacePath(id, WORKSPACE_CONFIG);
  const parsed = JSON.parse(await readText(path));
  const check = validateWorkspaceConfig(parsed);
  if (!check.valid) throw new Error("Invalid workspace config:\n" + check.errors.join("\n"));
  const merged = merge(DEFAULT_CONFIG, parsed);
  // v1 manifests created before opaque sandbox defaults remain explicit trusted compatibility projects.
  if (!parsed.security || !parsed.security.isolation || !parsed.security.isolation.level) merged.security.isolation.level = "same-origin-path";
  return merged;
}
export async function saveWorkspaceConfig(id, patch) {
  const current = await readWorkspaceConfig(id);
  const next = merge(current, patch);
  next.app.id = cleanId(next.app.id || id);
  const check = validateWorkspaceConfig(next);
  if (!check.valid) throw new Error(check.errors.join("\n"));
  await writeText(workspacePath(id, WORKSPACE_CONFIG), JSON.stringify(next, null, 2));
  return next;
}
export async function openWorkspace(id) {
  const config = await readWorkspaceConfig(id);
  const check = validateWorkspaceConfig(config);
  if (!check.valid) throw new Error(check.errors.join("\n"));
  const idClean = cleanId(id);
  return createWorkspaceHandle(idClean, config);
}
function createWorkspaceHandle(id, config) {
  const root = workspacePath(id);
  const storagePrefix = "n3xn:workspace:" + id + ":";
  const assertApi = (name) => {
    if (!config.apis || config.apis[name] !== true) throw new Error("Workspace API disabled by config: " + name);
  };
  const path = (p = "") => workspacePath(id, p);
  const fileSystem = {
    async read(pathname) { assertApi("filesystem"); return fs.readFile(path(pathname)); },
    async readText(pathname) { assertApi("filesystem"); return readText(path(pathname)); },
    async write(pathname, data, meta = {}) {
      assertApi("filesystem");
      const full = path(pathname);
      const parent = full.slice(0, full.lastIndexOf("/"));
      if (parent && !fs.exists(parent)) await fs.mkdir(parent, { parents: true });
      return fs.writeFile(full, data, meta);
    },
    async mkdir(pathname) { assertApi("filesystem"); return fs.mkdir(path(pathname), { parents: true }); },
    list(pathname = "") { assertApi("filesystem"); return fs.ls(path(pathname)); },
    exists(pathname) { assertApi("filesystem"); return fs.exists(path(pathname)); },
    async remove(pathname, recursive = false) {
      assertApi("filesystem");
      const full = path(pathname);
      return recursive ? fs.removeRecursive(full) : fs.remove(full);
    }
  };
  const storage = {
    get(key) { assertApi("workspace"); try { const v = localStorage.getItem(storagePrefix + key); return v == null ? null : JSON.parse(v); } catch (_) { return null; } },
    set(key, value) { assertApi("workspace"); localStorage.setItem(storagePrefix + key, JSON.stringify(value)); return true; },
    delete(key) { assertApi("workspace"); localStorage.removeItem(storagePrefix + key); },
    clear() { assertApi("workspace"); for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith(storagePrefix)) localStorage.removeItem(k); } }
  };
  const python = {
    async run(code) { assertApi("python"); if (!config.python || !config.python.enabled) throw new Error("Python is disabled in this workspace."); return runPython(String(code)); },
    async runFile(pathname) { assertApi("python"); return python.run(await fileSystem.readText(pathname)); }
  };
  const network = {
    async fetch(url, init = {}) {
      assertApi("network");
      const target = new URL(String(url), location.href);
      const corsMode = config.network.cors && config.network.cors.mode || "native";
      if (corsMode === "same-origin" && target.origin !== location.origin) throw new Error("Workspace CORS policy allows same-origin requests only.");
      if (corsMode === "disabled") throw new Error("Workspace network access is disabled by CORS policy.");
      if (corsMode === "n3xn-proxy") throw new Error("N3XN proxy-mediated fetch is not yet available for this request type; use n3xn.proxy.open() for proxied browsing.");
      const rules = config.network.rules || [];
      const rule = rules.find(item => item && item.match && target.href.startsWith(item.match));
      const headers = new Headers(config.network.request && config.network.request.headers || {});
      new Headers(init.headers || {}).forEach((v, k) => headers.set(k, v));
      for (const name of (config.network.request && config.network.request.removeHeaders || [])) headers.delete(name);
      const response = await fetch(target.href, { ...init, headers, credentials: init.credentials || config.network.request.credentials || "same-origin" });
      // Response header overrides are only enforceable on N3XN-controlled responses.
      // Keep this API explicit instead of pretending arbitrary remote headers changed.
      if (rule && rule.response && response.type !== "opaque") {
        const body = await response.arrayBuffer();
        const outHeaders = new Headers(response.headers);
        Object.entries(rule.response.headers || {}).forEach(([k, v]) => outHeaders.set(k, String(v)));
        return new Response(body, { status: response.status, statusText: response.statusText, headers: outHeaders });
      }
      return response;
    }
  };
  const proxy = {
    async open(url, container, options = {}) { assertApi("proxy"); return offlineProxy.openUrl(container, url, { ...options, wisp: config.network.wisp.endpoint || undefined }); },
    async initialize() { assertApi("proxy"); return offlineProxy.initialize({ wisp: config.network.wisp.endpoint || undefined }); },
    setWisp(endpoint) { assertApi("wisp"); return offlineProxy.setWisp(endpoint); },
    status() { return offlineProxy.getStatus(); }
  };
  const serviceWorker = {
    async action(name, data = {}) {
      assertApi("serviceWorker");
      if (!config.serviceWorker.enabled || config.serviceWorker.mode === "disabled") throw new Error("Workspace service-worker API is disabled.");
      if (!(config.serviceWorker.actions || []).includes(String(name))) throw new Error("Service-worker action is not allowed by this workspace manifest.");
      let controller = navigator.serviceWorker && navigator.serviceWorker.controller;
      if (!controller && navigator.serviceWorker) {
        const registration = await navigator.serviceWorker.ready;
        controller = registration.active;
      }
      if (!controller) throw new Error("N3XN service worker is not active.");
      return new Promise((resolve, reject) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => { channel.port1.close(); reject(new Error("Workspace SW action timed out.")); }, 10000);
        channel.port1.onmessage = event => {
          clearTimeout(timer); channel.port1.close();
          event.data && event.data.error ? reject(new Error(event.data.error)) : resolve(event.data && event.data.result);
        };
        controller.postMessage({ type: "N3XN_WORKSPACE_ACTION", workspaceId: id, token: workspaceSwToken, action: String(name), data }, [channel.port2]);
      });
    }
  };
  const cache = {
    async prefetch(urls) { assertApi("cache"); const prefix = "/__n3xn__/workspace/" + encodeURIComponent(id) + "/"; const list = (Array.isArray(urls) ? urls : [urls]).map(value => { const relative = String(value); return new URL(relative.startsWith("/") ? relative.slice(1) : relative, location.origin + prefix).href; }); return serviceWorker.action("cache.prefetch", { namespace: id, urls: list }); },
    async keys() { assertApi("cache"); return serviceWorker.action("cache.keys", { namespace: config.storage.namespace }); },
    async clear() { assertApi("cache"); return serviceWorker.action("cache.clear", { namespace: config.storage.namespace }); }
  };
  return Object.freeze({
    id, config, root,
    fs: Object.freeze(fileSystem), storage: Object.freeze(storage),
    python: Object.freeze(python), network: Object.freeze(network),
    proxy: Object.freeze(proxy), serviceWorker: Object.freeze(serviceWorker),
    cache: Object.freeze(cache),
    resolve(pathname = "") { return path(pathname); },
    async refresh() { return openWorkspace(id); },
    async launch(options = {}) {
      const report = (stage, detail = "", level = "info") => { try { if (typeof options.onProgress === "function") options.onProgress(stage,detail,level); } catch (_) {} };
      const entry = normalizePath(options.entry || config.project.entry || "index.html");
      const mode = options.mode || config.runtime.document;
      report("runtime.launch.begin",{id,entry,mode,isolation:config.security?.isolation?.level||"same-origin-path"});
      if (!ORIGIN_MODES.has(mode)) throw new Error("Unsupported document mode: " + mode);
      report("runtime.config.validated",{document:mode,network:config.network?.enabled,proxy:config.network?.proxy?.enabled,wisp:config.network?.wisp?.enabled});
      report("security.review.module.load","Loading security review module.");
      const securityReview = await import("./security-review.js");
      report("security.review.module.ready");
      const isolation = config.security && config.security.isolation && config.security.isolation.level || "same-origin-path";
      const reviewNotice = (mode === "http" || mode === "https" || mode === "external")
        ? (mode === "http" ? "This WorkSpace opens a top-level HTTP page. HTTP does not encrypt transport, and browser extensions with permission for the site may inspect or modify the page. N3XN cannot fully inspect remote page code before it loads." : "This WorkSpace opens a top-level HTTP(S) page. HTTPS protects transport, not against malicious scripts or browser extensions with permission for the site. Extensions may inspect or modify page content; N3XN cannot fully isolate the page from them. External remote code cannot be fully inspected before it loads.")
        : isolation === "same-origin-path"
          ? "This WorkSpace uses trusted same-origin compatibility mode. It is not an origin security boundary and may share access to N3XN-origin resources."
          : (mode === "blob" || mode === "about:blank")
            ? "This document inherits its creator's origin. It is not a separate origin security boundary, and extension access to the inherited site may still apply."
            : null;
      report("security.review.open",{root,noticeRequired:!!reviewNotice});
      const mayRun = await securityReview.reviewWorkspace(root, { title: "WorkSpace: " + id, notice: reviewNotice });
      report("security.review.result",mayRun?"approved":"cancelled",mayRun?"info":"warn");
      if (!mayRun) return { cancelled: true };
      const routeRoot = new URL("/__n3xn__/workspace/" + encodeURIComponent(id) + "/", location.origin).href;
      const virtualUrl = routeRoot + entry.split("/").map(encodeURIComponent).join("/");
      const embeddedFrame = options.frame && options.frame.tagName === "IFRAME" ? options.frame : null;
      const openTarget = embeddedFrame ? "same-tab-iframe" : (options.target || config.runtime.launch.target || "_blank");
      const opened = embeddedFrame ? embeddedFrame.contentWindow : (options.window || window.open("about:blank", openTarget));
      if (!opened) throw new Error("The browser could not create the workspace runtime target.");
      report("runtime.window.available",{sameTab:!!embeddedFrame,embeddedFrame:!!embeddedFrame,opener:!!opened.opener,target:openTarget,sameOrigin:(()=>{try{return opened.location.origin===location.origin;}catch(_){return false;}})()});
      const runtimeId = id + "@" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2,8);
      workspaceWindows.set(opened, { id, runtimeId, config: clone(config) });
      workspaceRuntimeTargets.set(runtimeId, opened);
      if (mode === "http" || mode === "external") {
        // Remote origins never inherit the privileged workspace bridge.
        workspaceWindows.delete(opened);
        workspaceRuntimeTargets.delete(runtimeId);
        const external = config.runtime.origin && config.runtime.origin.url;
        if (!external) throw new Error("Set runtime.origin.url to the external HTTP/HTTPS application URL for this mode.");
        const parsed = new URL(external);
        if (mode === "http" && parsed.protocol !== "http:") throw new Error("HTTP mode requires an http:// runtime.origin.url.");
        if (mode === "external" && !/^https?:$/.test(parsed.protocol)) throw new Error("External mode currently accepts HTTP or HTTPS URLs.");
        try { opened.opener = null; } catch (_) {}
        opened.location.href = parsed.href;
        return { mode, url: parsed.href, window: opened };
      }
      report("vfs.entry.read.start",path(entry));
      const source = await readText(path(entry));
      report("vfs.entry.read.complete",{path:path(entry),characters:source.length});
      if (!/^\s*(?:<!doctype|<html|<head)/i.test(source)) throw new Error("The configured entry file is not an HTML document.");
      const baseTag = '<base href="' + routeRoot.replace(/&/g, "&amp;").replace(/"/g, "&quot;") + '">';
      const safeInlineJson = value => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
      const safeConfig = safeInlineJson(config);
      const bridgeScript = `<script data-n3xn-workspace-bridge="1">
(() => {
  const id = ${safeInlineJson(id)};
  const base = ${safeInlineJson(routeRoot)};
  const config = ${safeConfig};
  const host = () => window.parent && window.parent !== window ? window.parent : (window.top && window.top.opener ? window.top.opener : window.opener);
  let rpcSequence = 0;
  const diag = (stage,detail="",level="info") => { try { const target=host(); if(target)target.postMessage({type:"N3XN_WORKSPACE_DIAGNOSTIC",workspaceId:id,stage,detail,level,ts:Date.now()},"*"); } catch (_) {} };
  const rpc = (type,payload={},transfer=[]) => new Promise((resolve,reject)=>{
    const target=host(),requestId=++rpcSequence,started=Date.now();
    if(!target){diag("rpc.host.missing",{type,requestId},"error");return reject(new Error("N3XN workspace host is unavailable."));}
    diag("rpc.send",{type,requestId,method:payload.method||null});
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();diag("rpc.timeout",{type,requestId,elapsed:Date.now()-started,timeoutMs:15000},"error");reject(new Error("N3XN workspace API timed out after 15000ms ("+type+")."));},15000);
    channel.port1.onmessage=event=>{
      clearTimeout(timer);channel.port1.close();const value=event.data||{};
      if(value.error){diag("rpc.remote.error",{type,requestId,elapsed:Date.now()-started,error:value.error},"error");reject(new Error(value.error));}
      else{diag("rpc.ack",{type,requestId,elapsed:Date.now()-started});resolve(value.result);}
    };
    channel.port1.onmessageerror=()=>{clearTimeout(timer);channel.port1.close();diag("rpc.messageerror",{type,requestId},"error");reject(new Error("Workspace message channel returned an unreadable response."));};
    try{target.postMessage({type,workspaceId:id,requestId,...payload},"*",[channel.port2,...transfer]);}
    catch(error){clearTimeout(timer);channel.port1.close();diag("rpc.postmessage.error",{type,requestId,error:error.message||String(error)},"error");reject(error);}
  });
  diag("runtime.bridge.started",{origin:location.origin,secureContext:!!window.isSecureContext,serviceWorkerAvailable:!!navigator.serviceWorker,serviceWorkerController:!!navigator.serviceWorker?.controller,controllerScript:navigator.serviceWorker?.controller?.scriptURL||null,frameSandbox:window.frameElement?.getAttribute("sandbox")||null});
  window.addEventListener("error",event=>diag("runtime.window.error",{message:event.message,source:event.filename,line:event.lineno,column:event.colno},"error"));
  window.addEventListener("unhandledrejection",event=>diag("runtime.unhandledrejection",{reason:String(event.reason?.stack||event.reason?.message||event.reason)},"error"));
  const forward = event => {
    const data = event.data || {}, incoming = event.ports && event.ports[0];
    if (data.type === "N3XN_WORKSPACE_DIAGNOSTIC") { diag(data.stage||"sw.diagnostic",data.detail||"",data.level||"info"); return; }
    if (data.type !== "N3XN_WORKSPACE_READ" || !incoming) return;
    const body = data.body;
    rpc("N3XN_WORKSPACE_PROXY_READ", { path:data.path, method:data.method, contentType:data.contentType, body }, body ? [body] : [])
      .then(result => { try { incoming.postMessage(result, result && result.body ? [result.body] : []); } catch (_) { incoming.postMessage({ok:false,status:500,error:"Could not relay VFS response."}); } })
      .catch(error => incoming.postMessage({ok:false,status:503,error:error.message}));
  };
  if(navigator.serviceWorker){
    navigator.serviceWorker.addEventListener("message",forward);
    navigator.serviceWorker.ready.then(reg=>diag("runtime.service-worker.ready",{scope:reg.scope,active:!!reg.active,controller:!!navigator.serviceWorker.controller,controllerScript:navigator.serviceWorker.controller?.scriptURL||null})).catch(error=>diag("runtime.service-worker.ready.failed",error.message||String(error),"error"));
  }else diag("runtime.service-worker.unavailable","This frame has no ServiceWorkerContainer; virtual-origin fetches may not be intercepted.","warn");
  const apiFetch = (path, init = {}) => fetch(new URL(String(path).replace(/^\\/+/, ""), base), init);
  const fsApi = {
    async read(path) { return rpc("N3XN_WORKSPACE_API",{method:"fs.read",path}); },
    async readText(path) { return rpc("N3XN_WORKSPACE_API",{method:"fs.readText",path}); },
    async write(path, value, mime = "application/octet-stream") {
      const body = value instanceof Blob ? await value.arrayBuffer() : value instanceof Uint8Array ? value.buffer.slice(value.byteOffset,value.byteOffset+value.byteLength) : value;
      return rpc("N3XN_WORKSPACE_API",{method:"fs.write",path,body,mime},body instanceof ArrayBuffer ? [body] : []);
    },
    async remove(path) { return rpc("N3XN_WORKSPACE_API",{method:"fs.remove",path}); },
    async list(path = "") { return rpc("N3XN_WORKSPACE_API", {method:"fs.list",path}); },
    async exists(path) { return rpc("N3XN_WORKSPACE_API",{method:"fs.exists",path}); }
  };
  const networkApi = {
    async fetch(url, init = {}) {
      if (!config.apis || config.apis.network !== true || !config.network || config.network.enabled === false) throw new Error("Workspace network API is disabled.");
      const target = new URL(String(url), base);
      const cors = config.network.cors || {};
      const corsMode = cors.mode || "native";
      const workspaceOrigin = new URL(base).origin;
      if (corsMode === "same-origin" && target.origin !== workspaceOrigin) throw new Error("Workspace CORS policy allows workspace-origin requests only.");
      if (corsMode === "disabled") throw new Error("Workspace network access is disabled by config.");
      if (corsMode === "n3xn-proxy") throw new Error("Proxy-mediated fetch is not yet available for this request type; use n3xn.proxy.open() for proxied browsing.");
      const allowed = Array.isArray(cors.allowedOrigins) ? cors.allowedOrigins : [];
      if (allowed.length && target.origin !== workspaceOrigin && !allowed.includes(target.origin)) throw new Error("Target origin is not listed in network.cors.allowedOrigins.");
      const request = config.network.request || {};
      const headers = new Headers(request.headers || {});
      new Headers(init.headers || {}).forEach((value,key)=>headers.set(key,value));
      (request.removeHeaders || []).forEach(name=>headers.delete(name));
      const isolated = config.security && config.security.isolation && config.security.isolation.level === "sandboxed-opaque";
      const fetchInit = {...init,headers,credentials:init.credentials || (isolated ? "omit" : cors.credentials || request.credentials || "same-origin")};
      if (corsMode === "opaque") fetchInit.mode = "no-cors";
      const response = await fetch(target.href,fetchInit);
      if (response.type === "opaque") return response;
      const rule = (config.network.rules || []).find(item => item && item.match && target.href.startsWith(item.match));
      const responseConfig = (rule && rule.response) || config.network.response || {};
      const overrides = {...(responseConfig.headers || {}),...(config.headers && config.headers.response || {})};
      const removals = [...(responseConfig.removeHeaders || []),...(config.headers && config.headers.removeResponseHeaders || [])];
      if (!Object.keys(overrides).length && !removals.length) return response;
      const body = await response.arrayBuffer();
      const outHeaders = new Headers(response.headers);
      for (const [name,value] of Object.entries(overrides)) outHeaders.set(name,String(value));
      for (const name of removals) outHeaders.delete(name);
      return new Response(body,{status:response.status,statusText:response.statusText,headers:outHeaders});
    }
  };
  const storage = {
    get(key) { return rpc("N3XN_WORKSPACE_API",{method:"storage.get",key}); },
    set(key,value) { return rpc("N3XN_WORKSPACE_API",{method:"storage.set",key,value}); },
    delete(key) { return rpc("N3XN_WORKSPACE_API",{method:"storage.delete",key}); },
    clear() { return rpc("N3XN_WORKSPACE_API",{method:"storage.clear"}); }
  };
  function makeCompatStore(namespace) {
    const indexKey=namespace+":__keys";
    return Object.freeze({
      async get(key){return storage.get(namespace+":"+String(key));},
      async set(key,value){const name=String(key),index=await storage.get(indexKey)||[];await storage.set(namespace+":"+name,value);if(!index.includes(name)){index.push(name);await storage.set(indexKey,index);}return value;},
      async delete(key){const name=String(key),index=await storage.get(indexKey)||[];await storage.delete(namespace+":"+name);await storage.set(indexKey,index.filter(item=>item!==name));},
      async keys(){return(await storage.get(indexKey)||[]).slice();},
      async values(){const keys=await storage.get(indexKey)||[];return Promise.all(keys.map(key=>storage.get(namespace+":"+key)));},
      async clear(){const keys=await storage.get(indexKey)||[];await Promise.all(keys.map(key=>storage.delete(namespace+":"+key)));await storage.delete(indexKey);}
    });
  }
  const storageCompat=Object.freeze({
    indexedDB:Object.freeze({open(databaseName="default",storeName="default"){return makeCompatStore("compat:idb:"+String(databaseName)+":"+String(storeName));}}),
    localStorage:makeCompatStore("compat:localStorage"),
    sessionStorage:makeCompatStore("compat:sessionStorage"),
    opfs:Object.freeze({
      readFile(path){return fsApi.read(path);},
      readText(path){return fsApi.readText(path);},
      writeFile(path,value,mime){return fsApi.write(path,value,mime);},
      removeEntry(path){return fsApi.remove(path);},
      list(path=""){return fsApi.list(path);}
    }),
    async nativeCapabilities(){let ls=false,ss=false;try{ls=!!window.localStorage;}catch(_){}try{ss=!!window.sessionStorage;}catch(_){}return{indexedDB:!!window.indexedDB,opfs:!!(navigator.storage&&navigator.storage.getDirectory),cacheStorage:!!window.caches,localStorage:ls,sessionStorage:ss,secureContext:!!window.isSecureContext,encryptedVfsFallback:true};}
  });
  storage.compat=storageCompat;
  let workspacePyodide = null, workspacePyodideLoading = null;
  async function ensureWorkspacePyodide() {
    if (workspacePyodide) return workspacePyodide;
    if (workspacePyodideLoading) return workspacePyodideLoading;
    workspacePyodideLoading = (async () => {
      const version = String(config.python && config.python.version || "0.26.2");
      const bases = [new URL("/__pyodide__/" + version + "/full/", base).href, "https://cdn.jsdelivr.net/pyodide/" + version + "/full/"];
      let lastError;
      for (const indexURL of bases) {
        try {
          if (!window.loadPyodide) await new Promise((resolve,reject) => {
            const script = document.createElement("script");
            script.src = indexURL + "pyodide.js";
            script.onload = resolve;
            script.onerror = () => reject(new Error("Could not load Pyodide from " + indexURL));
            document.head.appendChild(script);
          });
          workspacePyodide = await window.loadPyodide({ indexURL });
          const packages = config.python && Array.isArray(config.python.packages) ? config.python.packages : [];
          if (packages.length) await workspacePyodide.loadPackage(packages);
          return workspacePyodide;
        } catch (error) { lastError = error; }
      }
      throw lastError || new Error("Pyodide failed to initialize.");
    })();
    try { return await workspacePyodideLoading; }
    finally { workspacePyodideLoading = null; }
  }
  const python = {
    async run(code) {
      if (!config.apis || config.apis.python !== true || !config.python || !config.python.enabled) throw new Error("Python disabled by workspace config.");
      const py = await ensureWorkspacePyodide();
      const value = await py.runPythonAsync(String(code));
      if (value && typeof value.toJs === "function") {
        const converted = value.toJs();
        if (typeof value.destroy === "function") value.destroy();
        return converted;
      }
      return value == null ? null : value;
    },
    async runFile(path) { return python.run(await fsApi.readText(path)); },
    async loadPackage(packages) {
      if (!config.apis || config.apis.python !== true || !config.python || !config.python.enabled) throw new Error("Python disabled by workspace config.");
      return (await ensureWorkspacePyodide()).loadPackage(packages);
    },
    version() { return config.python && config.python.version || "0.26.2"; }
  };
  const proxy = {
    setWisp(endpoint) { window.dispatchEvent(new CustomEvent("n3xn-wisp-config",{detail:{endpoint:String(endpoint||"")}})); return rpc("N3XN_WORKSPACE_API",{method:"proxy.setWisp",endpoint}); },
    status() { return rpc("N3XN_WORKSPACE_API",{method:"proxy.status"}); },
    open(url, selector = "#n3xn-proxy-container", options = {}) { return rpc("N3XN_WORKSPACE_API",{method:"proxy.open",url:String(url),selector,options}); }
  };
  const serviceWorker = {
    action(name,data={}) { if(!config.serviceWorker || !config.serviceWorker.enabled) return Promise.reject(new Error("Workspace SW API disabled.")); return rpc("N3XN_WORKSPACE_API",{method:"serviceWorker.action",action:name,data}); }
  };
  window.n3xn = window.n3xn || {};
  Object.assign(window.n3xn,{app:config.app,workspace:{id,config,root:base},fs:fsApi,storage,python,network:networkApi,proxy,wisp:{set:endpoint=>proxy.setWisp(endpoint),status:()=>proxy.status()},serviceWorker,cache:{prefetch:urls=>serviceWorker.action("cache.prefetch",{urls:(Array.isArray(urls)?urls:[urls]).map(value=>new URL(String(value),base).href)}),keys:()=>serviceWorker.action("cache.keys"),clear:()=>serviceWorker.action("cache.clear")}});
  diag("runtime.bridge.ready",{apiNames:Object.keys(window.n3xn),workspaceId:id});
})();
</script>`;
      const wellFormed = value => {
        const input = String(value || "").replace(/^\uFEFF/, "");
        if (typeof input.toWellFormed === "function") return input.toWellFormed();
        let output = "";
        for (let index = 0; index < input.length; index++) {
          const code = input.charCodeAt(index);
          if (code >= 0xD800 && code <= 0xDBFF) {
            const next = input.charCodeAt(index + 1);
            if (next >= 0xDC00 && next <= 0xDFFF) output += input[index] + input[++index];
            else output += String.fromCharCode(0xFFFD);
          } else if (code >= 0xDC00 && code <= 0xDFFF) output += String.fromCharCode(0xFFFD);
          else output += input[index];
        }
        return output;
      };
      const htmlSource = wellFormed(source);
      const charset = '<meta charset="utf-8">';
const runtimeAgent = `<script src="${new URL("./runtime-agent.js", import.meta.url).href}" data-n3xn-runtime-agent="1" data-runtime-id="${encodeURIComponent(runtimeId)}" data-workspace-id="${encodeURIComponent(id)}"></script>`;
      const devtoolsAgent = `<script src="${new URL("./penguin-eruda.js", import.meta.url).href}" data-penguin-eruda-host="1"></script>`;
      const devtoolsControls = '<script src="' + new URL("./eruda-controls.js", import.meta.url).href + '" data-n3xn-eruda-controls="1"></script>';
            const html = /<head(?:\s[^>]*)?>/i.test(htmlSource)
        ? htmlSource.replace(/<head(?:\s[^>]*)?>/i, match => match + charset + baseTag + bridgeScript + devtoolsAgent + devtoolsControls + runtimeAgent)
        : '<!doctype html><html><head>' + charset + baseTag + bridgeScript + devtoolsAgent + devtoolsControls + runtimeAgent + '</head><body>' + htmlSource + '</body></html>';
      if (mode === "blob") {
        const blobUrl = URL.createObjectURL(new Blob([html], { type: "text/html;charset=UTF-8" }));
        opened.addEventListener("pagehide", () => URL.revokeObjectURL(blobUrl), { once: true });
        opened.location.replace(blobUrl);
        return { mode, url: blobUrl, baseUrl: routeRoot, window: opened };
      }
      if (mode === "srcdoc") {
        const iframeConfig = config.runtime.iframe || {};
        const isolation = config.security && config.security.isolation && config.security.isolation.level;
        const frame = embeddedFrame || opened.document.createElement("iframe");
        frame.title = config.app.name || "N3XN workspace";
        if (isolation === "sandboxed-opaque") {
          const requested = Array.isArray(iframeConfig.sandbox) ? iframeConfig.sandbox : [];
          const safeTokens = requested.filter(token => token !== "allow-same-origin");
          if (!safeTokens.includes("allow-scripts")) safeTokens.push("allow-scripts");
          frame.setAttribute("sandbox", safeTokens.join(" "));
        } else if (Array.isArray(iframeConfig.sandbox) && iframeConfig.sandbox.length) {
          frame.setAttribute("sandbox", iframeConfig.sandbox.join(" "));
        }
        if (Array.isArray(iframeConfig.allow) && iframeConfig.allow.length) frame.setAttribute("allow", iframeConfig.allow.join("; "));
        frame.style.cssText = embeddedFrame
          ? "position:absolute;inset:0;width:100%;height:100%;border:0"
          : "position:fixed;inset:0;width:100%;height:100%;border:0";
        frame.addEventListener("load",()=>report("runtime.iframe.load",{srcdoc:true,sameTab:!!embeddedFrame,sandbox:frame.getAttribute("sandbox")||"none"}),{once:true});
        frame.addEventListener("error",event=>report("runtime.iframe.error",{message:event.message||"iframe load error"},"error"));
        if (!embeddedFrame) {
          opened.document.open();
          opened.document.write("<!doctype html><html><head><meta charset=\"utf-8\"><title>N3XN srcdoc host</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}</style><script src=\"" + new URL("./workspace-relay.js", import.meta.url).href + "\"></script></head><body></body></html>");
          opened.document.close();
          opened.document.documentElement.style.cssText = "margin:0;width:100%;height:100%;overflow:hidden";
          opened.document.body.style.cssText = "margin:0;width:100%;height:100%";
          opened.document.body.appendChild(frame);
        }
        frame.srcdoc = html;
        // In same-tab mode the srcdoc frame posts directly to its parent N3XN
        // document. Authorize that exact WindowProxy; no popup relay is needed.
        const runtimeWindow = frame.contentWindow;
        workspaceWindows.set(runtimeWindow, { id, runtimeId, config: clone(config) });
        workspaceRuntimeTargets.set(runtimeId, runtimeWindow);
        report("runtime.iframe.created",{sandbox:frame.getAttribute("sandbox")||"none",allow:frame.getAttribute("allow")||"",srcdocCharacters:html.length,sameTab:!!embeddedFrame,bridgeTarget:"iframe.contentWindow"});
        report("runtime.launch.complete",{mode,url:"same-tab iframe (srcdoc)",routeRoot,runtimeId});
        return { mode, url: "same-tab iframe (srcdoc)", baseUrl: routeRoot, window: runtimeWindow, frame };
      }
      opened.document.open();
      opened.document.write(html);
      opened.document.close();
      if (mode === "https") {
        // Keep the active document/client while giving it a stable HTTPS URL.
        opened.history.replaceState({ n3xnWorkspace: id }, config.app.name || "N3XN workspace", virtualUrl);
        report("runtime.launch.complete",{mode,url:virtualUrl,runtimeId});
        return { mode, url: virtualUrl, window: opened };
      }
      report("runtime.launch.complete",{mode,url:"about:blank",routeRoot,runtimeId});
      return { mode, url: "about:blank", baseUrl: routeRoot, window: opened };
    }
  });
}
/**
 * Serve encrypted VFS workspace files to the service worker on demand.
 * Only controlled same-origin N3XN clients receive these requests.
 */
export function installWorkspaceVfsBridge() {
  if (typeof window === "undefined") return;
  workspaceDiag("workspace.bridge.install.begin",{alreadyInstalled:!!window.__n3xnWorkspaceBridgeInstalled,serviceWorker:!!navigator.serviceWorker,controller:!!navigator.serviceWorker?.controller});
  if (!window.__n3xnRuntimeMetricsBridgeInstalled) {
    window.__n3xnRuntimeMetricsBridgeInstalled = true;
    window.addEventListener("message", event => {
      const data = event.data || {};
      if (data.type !== "N3XN_RUNTIME_METRICS") return;
      const record = workspaceWindows.get(event.source);
      if (record && record.id === data.workspaceId && window.__n3xnRuntimeMonitor)
        window.__n3xnRuntimeMonitor.ingestWorkspace(record.runtimeId || record.id, data.metrics);
    });
  }
  if (typeof navigator === "undefined" || !navigator.serviceWorker || window.__n3xnWorkspaceBridgeInstalled) { workspaceDiag("workspace.bridge.install.skipped",{serviceWorker:!!navigator?.serviceWorker,alreadyInstalled:!!window.__n3xnWorkspaceBridgeInstalled},"warn"); return; }
  window.__n3xnWorkspaceBridgeInstalled = true;
  workspaceSwToken = workspaceSwToken || (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2,"0")).join(""));
  const registerWorkspaceSwHost = () => {
    const controller = navigator.serviceWorker.controller;
    workspaceDiag("workspace.sw-auth.register",{controller:!!controller,scriptURL:controller?.scriptURL||null,tokenPresent:!!workspaceSwToken});
    if (controller) controller.postMessage({ type:"N3XN_WORKSPACE_AUTH", token:workspaceSwToken });
    else navigator.serviceWorker.ready.then(registration => {
      const active = registration.active;
      if (active) active.postMessage({ type:"N3XN_WORKSPACE_AUTH", token:workspaceSwToken });
    }).catch(() => {});
  };
  registerWorkspaceSwHost();
  navigator.serviceWorker.addEventListener("controllerchange", registerWorkspaceSwHost);
  navigator.serviceWorker.ready.then(registerWorkspaceSwHost).catch(() => {});
  window.addEventListener("message", async event => {
    const data = event.data || {};
    const port = event.ports && event.ports[0];
    if (!data.type || !String(data.type).startsWith("N3XN_WORKSPACE_")) return;
    workspaceDiag("workspace.host.message.received",{type:data.type,workspaceId:data.workspaceId,hasPort:!!port});
    if (!port) { workspaceDiag("workspace.host.message.missing-port",{type:data.type},"error"); return; }
    const workspaceRecord = workspaceWindows.get(event.source);
    const allowedId = workspaceRecord && workspaceRecord.id;
    const launchConfig = workspaceRecord && workspaceRecord.config;
    if (!allowedId || allowedId !== data.workspaceId || !launchConfig) {
      workspaceDiag("workspace.host.authorization.failed",{workspaceId:data.workspaceId,allowedId},"error");
      port.postMessage({ error: "Workspace window is not authorized for this VFS project." });
      return;
    }
    try {
      let result;
      if (data.type === "N3XN_WORKSPACE_PROXY_READ") {
        const method = String(data.method || "GET").toUpperCase();
        if (!["GET","HEAD","PUT","POST","DELETE"].includes(method)) throw new Error("Unsupported workspace VFS method.");
        const relative = normalizePath(data.path || "index.html");
        if (relative.toLowerCase().startsWith(".n3xn/") || relative.toLowerCase() === ".n3xn") throw new Error("Internal workspace metadata is not directly accessible to applications.");
        if (["PUT","POST","DELETE"].includes(method)) {
          if (!launchConfig.apis || launchConfig.apis.filesystem !== true) throw new Error("Workspace filesystem writes are disabled.");
          if (!relative || relative.toLowerCase() === WORKSPACE_CONFIG.toLowerCase()) throw new Error("Workspace manifest and root paths are protected.");
          const deny = launchConfig.security && launchConfig.security.filesystem && launchConfig.security.filesystem.denyPaths || [];
          if (deny.some(pattern => pattern === relative || (pattern.endsWith("/**") && relative.startsWith(pattern.slice(0,-3))))) throw new Error("This path is protected by workspace filesystem policy: " + relative);
        }
        const forwarded = new MessageEvent("message", { data: { type:"N3XN_WORKSPACE_READ", workspaceId:allowedId, path:relative, method, contentType:data.contentType, body:data.body }, ports:[port] });
        navigator.serviceWorker.dispatchEvent(forwarded);
        return;
      }
      if (data.type !== "N3XN_WORKSPACE_API") throw new Error("Unknown workspace host API.");
      const requireApi = name => { if (!launchConfig.apis || launchConfig.apis[name] !== true) throw new Error("Workspace API disabled by policy: " + name); };
      const safeWorkspacePath = (value, operation = "read") => {
        const relative = normalizePath(value || "");
        const lower = relative.toLowerCase();
        if (lower.startsWith(".n3xn/") || lower === ".n3xn") throw new Error("Internal workspace metadata is not directly accessible to applications.");
        if (lower === WORKSPACE_CONFIG.toLowerCase() && operation !== "read") throw new Error("Workspace manifests are host-managed and read-only to applications.");
        if (!relative && operation !== "read") throw new Error("Applications cannot modify or delete the workspace root.");
        const deny = launchConfig.security && launchConfig.security.filesystem && launchConfig.security.filesystem.denyPaths || [];
        if (deny.some(pattern => pattern === relative || (pattern.endsWith("/**") && relative.startsWith(pattern.slice(0,-3))))) {
          if (operation !== "read") throw new Error("This path is protected by workspace filesystem policy: " + relative);
        }
        return relative;
      };
      if (["storage.get","storage.set","storage.delete","storage.clear"].includes(data.method)) {
        requireApi("workspace");
        if (!launchConfig.storage || launchConfig.storage.keyValue === false) throw new Error("Workspace storage is disabled.");
      }
      if (["proxy.open","proxy.status","proxy.setWisp"].includes(data.method)) {
        requireApi(data.method === "proxy.setWisp" ? "wisp" : "proxy");
        if (data.method === "proxy.setWisp" && (!launchConfig.network.wisp || !launchConfig.network.wisp.enabled)) throw new Error("Wisp is disabled by workspace policy.");
        if (data.method !== "proxy.setWisp" && (!launchConfig.network.proxy || !launchConfig.network.proxy.enabled)) throw new Error("Proxy access is disabled by workspace policy.");
      }
      if (data.method === "serviceWorker.action") {
        requireApi("serviceWorker");
        if (!launchConfig.serviceWorker || !launchConfig.serviceWorker.enabled || launchConfig.serviceWorker.mode === "disabled") throw new Error("Workspace service-worker API is disabled.");
        if (!(launchConfig.serviceWorker.actions || []).includes(String(data.action))) throw new Error("Service-worker action is not allowed by this workspace manifest.");
      }
      if (["fs.list","fs.exists","fs.remove","fs.write","fs.readText","fs.read"].includes(data.method)) requireApi("filesystem");
      if (["storage.get","storage.set","storage.delete","storage.clear"].includes(data.method)) {
        const storagePath = workspacePath(allowedId, ".n3xn/storage.json");
        let values = {};
        if (fs.exists(storagePath)) {
          try { values = JSON.parse(await readText(storagePath)); }
          catch (_) { throw new Error("Encrypted workspace storage is corrupt or unreadable."); }
        }
        if (data.method === "storage.get") {
          result = Object.prototype.hasOwnProperty.call(values, String(data.key)) ? values[String(data.key)] : null;
        } else {
          if (data.method === "storage.set") values[String(data.key)] = data.value;
          else if (data.method === "storage.delete") delete values[String(data.key)];
          else values = {};
          const parent = storagePath.slice(0, storagePath.lastIndexOf("/"));
          if (!fs.exists(parent)) await fs.mkdir(parent, { parents: true });
          await fs.writeFile(storagePath, JSON.stringify(values), { mime: "application/json" });
          result = data.method === "storage.set" ? data.value : true;
        }
      }
      else if (data.method === "serviceWorker.action") {
        const cfg = await readWorkspaceConfig(allowedId);
        if (!cfg.serviceWorker.enabled || cfg.serviceWorker.mode === "disabled") throw new Error("Workspace service-worker API is disabled.");
        const controller = navigator.serviceWorker && navigator.serviceWorker.controller;
        if (!controller) throw new Error("N3XN service worker is not controlling the shell.");
        result = await new Promise((resolve,reject)=>{ const channel = new MessageChannel(); const timer=setTimeout(()=>{channel.port1.close();reject(new Error("Workspace SW action timed out."));},10000); channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();e.data&&e.data.error?reject(new Error(e.data.error)):resolve(e.data&&e.data.result);}; controller.postMessage({type:"N3XN_WORKSPACE_ACTION",workspaceId:allowedId,token:workspaceSwToken,action:String(data.action),data:{...(data.data||{}),namespace:cfg.storage.namespace||allowedId}},[channel.port2]); });
      }
      else if (data.method === "fs.list") result = fs.ls(workspacePath(allowedId, safeWorkspacePath(data.path || "", "read"))).filter(item => item.name !== ".n3xn");
      else if (data.method === "fs.exists") result = fs.exists(workspacePath(allowedId, safeWorkspacePath(data.path || "", "read")));
      else if (data.method === "fs.remove") { const relative = safeWorkspacePath(data.path || "", "delete"); await fs.removeRecursive(workspacePath(allowedId, relative)); result = true; }
      else if (data.method === "fs.write") {
        const relative = safeWorkspacePath(data.path || "", "write");
        const target = workspacePath(allowedId, relative);
        const parent = target.slice(0, target.lastIndexOf("/"));
        if (parent && !fs.exists(parent)) await fs.mkdir(parent, { parents: true });
        await fs.writeFile(target, data.body == null ? "" : data.body, { mime: data.mime || "application/octet-stream" });
        result = { path: data.path, saved: true };
      }
      else if (data.method === "fs.readText") result = await readText(workspacePath(allowedId, safeWorkspacePath(data.path || "", "read")));
      else if (data.method === "fs.read") {
        const file = await fs.readFile(workspacePath(allowedId, safeWorkspacePath(data.path || "", "read")));
        result = file instanceof Blob ? await file.arrayBuffer() : file instanceof Uint8Array ? file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength) : file instanceof ArrayBuffer ? file : new TextEncoder().encode(String(file)).buffer;
      }
      else if (data.method === "proxy.setWisp") result = await offlineProxy.setWisp(String(data.endpoint || ""));
      else if (data.method === "proxy.status") result = offlineProxy.getStatus();
      else if (data.method === "proxy.open") {
        const targetDocument = event.source.document;
        let container = targetDocument && targetDocument.querySelector(data.selector || "#n3xn-proxy-container");
        if (!container && targetDocument && targetDocument.body) {
          container = targetDocument.createElement("div");
          container.id = "n3xn-proxy-container";
          container.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:#000";
          targetDocument.body.appendChild(container);
        }
        if (!container) throw new Error("Proxy container is unavailable in this workspace document.");
        result = await offlineProxy.openUrl(container, String(data.url || ""), data.options || {});
      } else throw new Error("Unsupported N3XN workspace API: " + data.method);
      const payload = result == null ? null : typeof result === "object" && result.frame ? { ready:true } : result;
      workspaceDiag("workspace.host.api.complete",{method:data.method,workspaceId:allowedId});
      port.postMessage({ result: payload }, payload instanceof ArrayBuffer ? [payload] : []);
    } catch (error) {
      workspaceDiag("workspace.host.api.failed",{method:data.method,name:error.name,message:error.message,stack:error.stack},"error");
      try { port.postMessage({ error: error.message || String(error) }); } catch (_) {}
    }
  });

  navigator.serviceWorker.addEventListener("message", async event => {
    const data = event.data || {};
    const port = event.ports && event.ports[0];
    if (data.type !== "N3XN_WORKSPACE_READ" || !port) return;
    workspaceDiag("workspace.sw-vfs.request",{workspaceId:data.workspaceId,path:data.path,method:data.method||"GET"});
    try {
      const id = cleanId(data.workspaceId);
      const relative = normalizePath(data.path || "index.html") || "index.html";
      const root = workspacePath(id);
      let target = root + "/" + relative;
      const method = String(data.method || "GET").toUpperCase();
      const config = await readWorkspaceConfig(id);
      if (method === "PUT" || method === "POST") {
        const parent = target.slice(0, target.lastIndexOf("/"));
        if (parent && !fs.exists(parent)) await fs.mkdir(parent, { parents: true });
        await fs.writeFile(target, new Uint8Array(data.body || new ArrayBuffer(0)), { mime: data.contentType || mimeForWorkspacePath(target) });
        port.postMessage({ ok: true, status: 201, headers: { "Content-Type": "application/json" }, body: new TextEncoder().encode(JSON.stringify({ path: relative, saved: true })).buffer }, []);
        return;
      }
      if (method === "DELETE") {
        if (!fs.exists(target)) { port.postMessage({ ok: false, status: 404, error: "Workspace file not found: " + relative }); return; }
        await fs.removeRecursive(target);
        port.postMessage({ ok: true, status: 204, headers: {}, body: null });
        return;
      }
      if (fs.isDir(target)) target += "/index.html";
      if (!fs.isFile(target)) {
        port.postMessage({ ok: false, status: 404, error: "Workspace file not found: " + relative });
        return;
      }
      const file = await fs.readFile(target);
      let body;
      const mime = file && file.type || mimeForWorkspacePath(target);
      if (file instanceof Blob) body = await file.arrayBuffer();
      else if (file instanceof ArrayBuffer) body = file;
      else if (file instanceof Uint8Array) body = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
      else if (typeof file === "string") body = new TextEncoder().encode(file).buffer;
      else if (file && typeof file.arrayBuffer === "function") body = await file.arrayBuffer();
      else throw new Error("Unsupported VFS file payload.");
      const headers = { "Content-Type": mime || "application/octet-stream" };
      const overrides = config.network && config.network.response && config.network.response.headers || {};
      for (const [name, value] of Object.entries(overrides)) {
        if (!/^(host|content-length|connection|transfer-encoding|upgrade|sec-|proxy-)/i.test(name)) headers[name] = String(value);
      }
      for (const name of config.network && config.network.response && config.network.response.removeHeaders || []) delete headers[name];
      workspaceDiag("workspace.sw-vfs.complete",{workspaceId:id,path:relative,status:200,bytes:body?.byteLength||0});
      port.postMessage({ ok: true, status: 200, headers, body: method === "HEAD" ? null : body }, body ? [body] : []);
    } catch (error) {
      workspaceDiag("workspace.sw-vfs.failed",{workspaceId:data.workspaceId,path:data.path,name:error.name,message:error.message,stack:error.stack},"error");
      try { port.postMessage({ ok: false, status: 500, error: error.message || String(error) }); } catch (_) {}
    }
  });
}
function mimeForWorkspacePath(path) {
  const ext = String(path).split(".").pop().toLowerCase();
  return ({
    html:"text/html; charset=utf-8", htm:"text/html; charset=utf-8",
    js:"text/javascript; charset=utf-8", mjs:"text/javascript; charset=utf-8",
    css:"text/css; charset=utf-8", json:"application/json; charset=utf-8",
    svg:"image/svg+xml", txt:"text/plain; charset=utf-8", xml:"application/xml",
    wasm:"application/wasm", png:"image/png", jpg:"image/jpeg", jpeg:"image/jpeg",
    gif:"image/gif", webp:"image/webp", ico:"image/x-icon", woff:"font/woff",
    woff2:"font/woff2", ttf:"font/ttf", mp3:"audio/mpeg", mp4:"video/mp4",
    webmanifest:"application/manifest+json", pdf:"application/pdf"
  })[ext] || "application/octet-stream";
}

export function installWorkspaceGlobal() {
  const api = {
    version: WORKSPACE_VERSION,
    root: WORKSPACE_ROOT,
    list: listWorkspaces,
    create: createWorkspace,
    open: openWorkspace,
    readConfig: readWorkspaceConfig,
    saveConfig: saveWorkspaceConfig,
    validate: validateWorkspaceConfig,
    defaults: () => clone(DEFAULT_CONFIG)
  };
  window.n3xn = window.n3xn || {};
  window.n3xn.workspaces = api;
  window.n3xn.workspace = api;
  window.n3xnWorkspaces = api;
  workspaceDiag("workspace.global.ready",{version:WORKSPACE_VERSION,root:WORKSPACE_ROOT});
  return api;
}
