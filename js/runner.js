/** Bridge snippet for blob HTML/React previews — limited VFS-ish API (read-only by default) */
export function n3xnStorageBridgeScript() {
  return `<script>
window.n3xn = window.n3xn || {};
window.n3xn.storage = {
  backend: function(){ return "preview-sandbox"; },
  note: "Full IDB/OPFS APIs only inside n3xn shell. Preview has blob assets only.",
  assets: window.n3xn && window.n3xn.assets || []
};
window.n3xn.perf = {
  now: function(){ return performance.now(); },
  memory: function(){
    var m = performance.memory;
    return m ? { used: m.usedJSHeapSize, total: m.totalJSHeapSize } : null;
  }
};
</script>`;
}

/**
 * n3xn VFS v2 — Runners
 *
 * Every run creates a typed Blob, opens it, and logs the blob: URL in the terminal.
 * HTML / games use unrestricted iframes (no sandbox) with full allow= + allowfullscreen.
 */

import * as fs from "./fs.js";
import * as securityReview from "./security-review.js";
import * as db from "./db.js";
import { createVfsFrame } from "../n3xn-cloak-privacy-tools/shell-frame.js";
import { openN3xnRuntimeWindow } from "./runtime-window.js";

let previewVisible = false;
const blobRegistry = []; // { url, path, mime, created }

const MIME = {
  html: "text/html",
  htm: "text/html",
  js: "text/javascript",
  mjs: "text/javascript",
  cjs: "text/javascript",
  css: "text/css",
  json: "application/json",
  md: "text/markdown",
  markdown: "text/markdown",
  txt: "text/plain",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  ico: "image/x-icon",
  pdf: "application/pdf",
  wasm: "application/wasm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  webm: "video/webm",
};

// Full permissions for games / rich HTML (no sandbox)
const IFRAME_ALLOW = [
  "accelerometer", "ambient-light-sensor", "autoplay", "battery", "bluetooth",
  "camera", "clipboard-read", "clipboard-write", "display-capture",
  "encrypted-media", "fullscreen", "gamepad", "geolocation", "gyroscope",
  "hid", "idle-detection", "magnetometer", "microphone", "midi", "payment",
  "picture-in-picture", "publickey-credentials-get", "screen-wake-lock",
  "serial", "usb", "web-share", "xr-spatial-tracking"
].map((feature) => feature + " *").join("; ");

function extOf(path) {
  return (path || "").split(".").pop()?.toLowerCase() || "";
}

function mimeFor(path, fallback) {
  return MIME[extOf(path)] || fallback || "application/octet-stream";
}

function termPrint(msg, cls = "out") {
  const el = document.getElementById("terminal-output");
  if (!el) return;
  const line = document.createElement("div");
  line.className = cls;
  line.textContent = msg;
  el.appendChild(line);
  el.scrollTop = el.scrollHeight;
}

function termPrintLink(label, url) {
  const el = document.getElementById("terminal-output");
  if (!el) {
    console.log(label, url);
    return;
  }
  const line = document.createElement("div");
  line.className = "ok";
  line.innerHTML = `${escapeHtml(label)} <a href="${url}" target="_blank" rel="noopener" style="color:#8cf;word-break:break-all">${escapeHtml(url)}</a>`;
  el.appendChild(line);
  el.scrollTop = el.scrollHeight;
}

export function openRuntimeWindow(url, label, features) {
  const target = openN3xnRuntimeWindow(url, label || "n3xn-window", features);
  if (target) window.__n3xnRuntimeMonitor?.registerStandaloneTarget(label || "n3xn-window", target);
  return target;
}

export const openBlobWindow = openRuntimeWindow;

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Create typed blob, register, log to terminal, return { blob, url, mime } */
export async function createBlobFromPath(path, overrideMime) {
  const f = await fs.readFile(path);
  if (!f) throw new Error("File not found: " + path);
  const mime = overrideMime || f.mime || mimeFor(path);
  // Preserve the stored file bytes exactly. Runtime-window chrome is never
  // injected into user HTML; the opened Blob is the actual top-level document.
  const data = f.content;
  const blobType = /html/i.test(mime) ? "text/html;charset=UTF-8" : mime;
  const blob = new Blob([data], { type: blobType });
  const url = URL.createObjectURL(blob);
  blobRegistry.push({ url, path, mime, created: Date.now(), size: typeof data === "string" ? data.length : data.length });
  termPrintLink(`[blob] ${path} (${mime}, ${blob.size}b) →`, url);
  return { blob, url, mime, size: blob.size };
}

export function createBlobFromText(text, mime, label = "inline") {
  // Keep caller-provided HTML unchanged; no toolbar markup or DevTools script
  // is inserted by the runtime-window path.
  const body = text;
  const blobType = /html/i.test(mime || "text/html") ? "text/html;charset=UTF-8" : (mime || "text/html");
  const blob = new Blob([body], { type: blobType });
  const url = URL.createObjectURL(blob);
  blobRegistry.push({ url, path: label, mime: mime || "text/html", created: Date.now(), size: body.length });
  termPrintLink(`[blob] ${label} (${mime || "text/html"}, ${body.length}b) →`, url);
  return { blob, url, mime: mime || "text/html" };
}

export function listBlobs() {
  return blobRegistry.slice();
}

export function revokeBlob(url) {
  const i = blobRegistry.findIndex((b) => b.url === url);
  if (i >= 0) blobRegistry.splice(i, 1);
  try { URL.revokeObjectURL(url); } catch {}
}

export function detectRunner(path) {
  const e = extOf(path);
  if (["html", "htm"].includes(e)) return "html-window";
  if (["js", "mjs", "cjs"].includes(e)) return "js";
  if (e === "py") return "python";
  if (e === "n3-site") return "n3-site";
  if (e === "jsx" || e === "tsx") return "react";
  if (e === "nexc") return "nexc";
  if (e === "lua") return "lua";
  if (e === "c" || e === "h") return "c";
  if (e === "cpp" || e === "cc" || e === "cxx" || e === "hpp" || e === "hh") return "cpp";
  if (e === "rs") return "rust";
  if (e === "go") return "go";
  if (e === "sql") return "sql";
  if (e === "scm" || e === "ss") return "scheme";
  if (e === "bf" || e === "b") return "bf";
  if (e === "nmath") return "nmath";
  if (e === "kaboom" || (path || "").toLowerCase().includes("kaboom")) return "kaboom";
  if ((path || "").toLowerCase().includes("phaser")) return "phaser";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico"].includes(e)) return "image";
  if (["md", "markdown"].includes(e)) return "markdown";
  if (e === "json") return "json";
  if (["css", "scss", "less"].includes(e)) return "css";
  if (["mp4", "webm", "mp3", "wav", "ogg", "pdf"].includes(e)) return "blob-open";
  return "blob-open";
}

async function readText(path) {
  const f = await fs.readFile(path);
  if (!f) throw new Error("File not found: " + path);
  return f.text();
}

/* ========== In-app preview panel (side, fixed layout) ========== */
function showPreview(innerHtml, title, blobUrl) {
  if (activeRuntimeBridgeCleanup) { activeRuntimeBridgeCleanup(); activeRuntimeBridgeCleanup = null; }
  const container = document.getElementById("preview-container");
  const monaco = document.getElementById("monaco-container");
  const split = document.getElementById("editor-split");
  if (!container || !monaco) return;

  container.classList.remove("hidden");
  monaco.classList.add("preview-split");
  if (split) split.classList.add("has-preview");
  previewVisible = true;

  container.innerHTML = `
    <div class="preview-toolbar">
      <span class="preview-title">${escapeHtml(title)}</span>
      <div class="preview-actions">
        ${blobUrl ? `<a class="btn small ghost" href="${blobUrl}" target="_blank" rel="noopener">Open blob</a>` : ""}
        <button class="btn small ghost" id="btn-preview-fullscreen" title="Fullscreen">⛶</button>
        <button class="btn small ghost" id="btn-preview-close" title="Close">✕</button>
      </div>
    </div>
    <div class="preview-body">${innerHtml}</div>
  `;

  const runtimeFrame = container.querySelector(".preview-body iframe");
  if (runtimeFrame && blobUrl) window.__n3xnRuntimeMonitor?.registerStandaloneTarget(title || "n3xn-preview", runtimeFrame.contentWindow);

  document.getElementById("btn-preview-close").onclick = hidePreview;
  document.getElementById("btn-preview-fullscreen").onclick = () => {
    const body = container.querySelector(".preview-body");
    const frame = body?.querySelector("iframe, img, video");
    if (frame?.requestFullscreen) frame.requestFullscreen();
    else if (body?.requestFullscreen) body.requestFullscreen();
  };

  requestAnimationFrame(() => {
    if (window.__n3xnEditor) window.__n3xnEditor.layout();
    // second pass after flex settles
    setTimeout(() => {
      if (window.__n3xnEditor) window.__n3xnEditor.layout();
    }, 50);
  });
}

let activeRuntimeBridgeCleanup = null;

function showPreviewFrame(frame, title, blobUrl) {
  showPreview("", title, blobUrl);
  const body = document.querySelector("#preview-container .preview-body");
  if (body) body.replaceChildren(frame);
}

function runtimeToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

function runtimeBridgeScript(token) {
  return [
    "(() => {",
    "const token = " + JSON.stringify(token) + ";",
    "const send = (kind, values) => { try { const text = (values || []).map(value => { if (typeof value === 'string') return value; try { return JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? String(item) + 'n' : item instanceof Error ? {name:item.name,message:item.message,stack:item.stack} : item, 2); } catch (_) { return String(value); } }).join(' '); parent.postMessage({__n3xnRuntime:true, token, kind, text:String(text).slice(0,12000)}, '*'); } catch (_) {} };",
    "['log','info','warn','error','debug','dir','table'].forEach(method => { const original = console[method]?.bind(console); console[method] = (...args) => { send(method, args); try { original?.(...args); } catch (_) {} }; });",
    "addEventListener('error', event => send('error', [event.message || 'Runtime error', event.filename, event.lineno ? event.lineno + ':' + event.colno : '']));",
    "addEventListener('unhandledrejection', event => send('error', ['Unhandled promise rejection', event.reason?.stack || event.reason]));",
    "send('info', ['Runtime bridge connected']);",
    "})();"
  ].join("\n");
}

function pythonRuntimeBootstrap(token) {
  return [
    "(async () => {",
    "const scripts = Array.from(document.querySelectorAll('script[type=\"n3xn/pyodide\"]')); if (!scripts.length) return;",
    "const send = (kind, text) => { try { parent.postMessage({__n3xnRuntime:true, token:" + JSON.stringify(token) + ", kind, text:String(text).slice(0,12000)}, '*'); } catch (_) {} };",
    "try {",
    "const mapped = !!document.querySelector('base[data-n3xn-vfs-base]');",
    "const base = mapped ? new URL('/__pyodide__/v0.26.2/full/', document.baseURI).href : 'https://cdn.jsdelivr.net/pyodide/v0.26.2/full/';",
    "send('info', 'Loading isolated Pyodide runtime…');",
    "await new Promise((resolve, reject) => { if (window.loadPyodide) return resolve(); const script = document.createElement('script'); script.src = base + 'pyodide.js'; script.onload = resolve; script.onerror = () => reject(new Error('Could not load Pyodide from ' + base)); document.head.appendChild(script); });",
    "const pyodide = await loadPyodide({indexURL:base, stdout:text=>send('log',text), stderr:text=>send('error',text)});",
    "for (const node of scripts) { let code = node.textContent || ''; if (node.hasAttribute('src')) { const url = new URL(node.getAttribute('src'), document.baseURI); const response = await fetch(url.href); if (!response.ok) throw new Error('Python source request failed (' + response.status + '): ' + url.href); code = await response.text(); } send('info', 'Running Python ' + (node.getAttribute('src') || '(inline)')); const result = await pyodide.runPythonAsync(code); if (result !== undefined && result !== null) { try { send('result', result.toString()); } catch (_) {} try { result.destroy?.(); } catch (_) {} } }",
    "send('info', 'Python execution complete');",
    "} catch (error) { send('error', error?.stack || error?.message || String(error)); }",
    "})();"
  ].join("\n");
}

function languageRuntimeBootstrap(token) {
  return [
    "(async () => {",
    "const nodes = ['lua','sql','scheme','bf'].flatMap(lang => Array.from(document.querySelectorAll('script[type=\"n3xn/' + lang + '\"]')).map(node => ({lang,node}))); if (!nodes.length) return;",
    "const send = (kind, text) => { try { parent.postMessage({__n3xnRuntime:true, token:" + JSON.stringify(token) + ", kind, text:String(text).slice(0,12000)}, '*'); } catch (_) {} };",
    "const mapped = !!document.querySelector('base[data-n3xn-vfs-base]');",
    "const asset = (path, remote) => mapped ? new URL('/__cdn__/jsdelivr/' + path, document.baseURI).href : remote;",
    "const load = src => new Promise((resolve,reject) => { const old = Array.from(document.scripts).find(s => s.src === src); if (old) { if (old.dataset.loaded === '1') return resolve(); old.addEventListener('load',resolve,{once:true}); old.addEventListener('error',reject,{once:true}); return; } const s=document.createElement('script'); s.src=src; s.onload=()=>{s.dataset.loaded='1';resolve();}; s.onerror=()=>reject(new Error('Runtime dependency failed: '+src)); document.head.appendChild(s); });",
    "try {",
    "for (const item of nodes) { const code=item.node.textContent || '';",
    "if (item.lang === 'lua') { const src=asset('npm/wasmoon@1.16.0/dist/index.js','https://cdn.jsdelivr.net/npm/wasmoon@1.16.0/dist/index.js'); await load(src); const LuaFactory=window.Wasmoon?.LuaFactory || window.wasmoon?.LuaFactory || window.LuaFactory; if (!LuaFactory) throw new Error('Wasmoon LuaFactory unavailable'); const lua=await (new LuaFactory()).createEngine(); lua.global.set('print',(...args)=>send('log',args.join('\\t'))); await lua.doString(code); }",
    "else if (item.lang === 'sql') { const base=asset('npm/sql.js@1.11.0/dist/','https://cdn.jsdelivr.net/npm/sql.js@1.11.0/dist/'); await load(base+'sql-wasm.js'); const SQL=await window.initSqlJs({locateFile:file=>base+file}); const db=new SQL.Database(); try { const rows=db.exec(code); if (!rows.length) send('log','(no result sets)'); for (const result of rows) { send('info',(result.columns||[]).join('\\t')); for (const row of result.values||[]) send('log',row.join('\\t')); } } finally { db.close(); } }",
    "else if (item.lang === 'scheme') { const src=asset('npm/biwascheme@0.8.0/release/biwascheme-min.js','https://cdn.jsdelivr.net/npm/biwascheme@0.8.0/release/biwascheme-min.js'); await load(src); const Biwa=window.BiwaScheme; if (!Biwa) throw new Error('BiwaScheme unavailable'); const interpreter=new Biwa.Interpreter(value=>send('log',String(value))); await new Promise((resolve,reject)=>{ try { interpreter.evaluate(code,resolve); } catch(error) { reject(error); } }); }",
    "else if (item.lang === 'bf') { const ops=code.replace(/[^<>+\\-.,\\[\\]]/g,''); const jumps=new Map(), stack=[]; for(let i=0;i<ops.length;i++){if(ops[i]==='[')stack.push(i);else if(ops[i]===']'){const j=stack.pop();if(j===undefined)throw new Error('Unmatched ] at '+i);jumps.set(i,j);jumps.set(j,i);} } if(stack.length)throw new Error('Unmatched [ at '+stack.pop()); const tape=new Uint8Array(30000);let p=0,pc=0,steps=0,out='';while(pc<ops.length){if(++steps>10000000)throw new Error('Brainfuck step limit reached');const op=ops[pc];if(op==='>')p=(p+1)%tape.length;else if(op==='<')p=(p+tape.length-1)%tape.length;else if(op==='+')tape[p]=(tape[p]+1)&255;else if(op==='-')tape[p]=(tape[p]-1)&255;else if(op==='.')out+=String.fromCharCode(tape[p]);else if(op==='['&&tape[p]===0)pc=jumps.get(pc);else if(op===']'&&tape[p]!==0)pc=jumps.get(pc);pc++;} send('log',out); }",
    "send('info',item.lang.toUpperCase()+' execution complete'); }",
    "} catch(error) { send('error',error?.stack || error?.message || String(error)); }",
    "})();"
  ].join("\n");
}

function injectRuntimeScript(source, scriptText, atEnd = false) {
  const tag = "<script>" + scriptText.replace(/<\/script/gi, "<\\/script") + "</script>";
  if (atEnd) return /<\/body\s*>/i.test(source) ? source.replace(/<\/body\s*>/i, tag + "</body>") : source + tag;
  return /<head\b[^>]*>/i.test(source) ? source.replace(/(<head\b[^>]*>)/i, "$1" + tag) : tag + source;
}

function normalizeRuntimeMarkup(source) {
  return String(source)
    .replace(/<stylesheet\b([^>]*)\/?\s*>/gi, (_match, attrs) => '<link rel="stylesheet"' + attrs + ">")
    .replace(/<\/stylesheet\s*>/gi, "")
    // Be forgiving of the common XML-style self-closing external script form.
    .replace(/<script\b([^>]*?\bsrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)[^>]*?)\s*\/>/gi, "<script$1></script>");
}

async function createRuntimePreview(path, source, title, runSettings = {}) {
  const token = runtimeToken();
  let html = normalizeRuntimeMarkup(String(source));
  if (path) html = await prepareVfsMappedHtml(path, html, runSettings);
  html = html.replace(/<html\b([^>]*)>/i, (_match, attrs) => '<html' + attrs + ' data-n3xn-token="' + token + '">');
  html = injectRuntimeScript(html, runtimeBridgeScript(token));
  if (/type\s*=\s*["']?n3xn\/pyodide["']?/i.test(html)) html = injectRuntimeScript(html, pythonRuntimeBootstrap(token), true);
  if (/type\s*=\s*["']?n3xn\/(?:lua|sql|scheme|bf)["']?/i.test(html)) html = injectRuntimeScript(html, languageRuntimeBootstrap(token), true);
  // If a VFS capability base was injected, publish the finished document
  // at its same-origin run URL. This makes the runtime page service-worker
  // controlled, so relative JS/CSS/images are served from the encrypted VFS
  // instead of relying on fetches initiated by a blob: document.
  const mappedBaseTag = html.match(/<base\b[^>]*data-n3xn-vfs-base=["']1["'][^>]*>/i)?.[0] || "";
  const mappedBaseHref = mappedBaseTag.match(/\bhref=["']([^"']+)["']/i)?.[1] || "";
  let url = "";
  let targetUrl = "";
  if (mappedBaseHref) {
    const route = new URL(mappedBaseHref, location.href);
    const parts = route.pathname.split("/").filter(Boolean);
    const token = parts[2] || "";
    if (/^[a-f0-9]{32}$/i.test(token)) {
      const cache = await caches.open("n3xn-vfs-run-map-v2");
      const documentKey = new URL("/__n3xn__/run-document/" + token, location.origin);
      await cache.put(documentKey.href, new Response(html, {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-N3XN-VFS-Run-Document": "1" }
      }));
      targetUrl = route.href;
    }
  }
  if (!targetUrl) {
    const blob = createBlobFromText(html, "text/html", "runtime:" + (path || title));
    url = blob.url;
    targetUrl = url;
  }
  const target = openRuntimeWindow(targetUrl, title || "n3xn Runtime");
  if (!target) {
    if (url) revokeBlob(url);
    throw new Error("The n3xn runtime popout was blocked. Allow popups for this site and run again.");
  }
  if (activeRuntimeBridgeCleanup) activeRuntimeBridgeCleanup();
  const listener = event => {
    if (event.source !== target || !event.data || event.data.__n3xnRuntime !== true || event.data.token !== token) return;
    const kind = String(event.data.kind || "log");
    const cls = kind === "error" ? "err" : kind === "info" || kind === "result" ? "ok" : "out";
    termPrint("[" + kind + "] " + String(event.data.text || ""), cls);
  };
  window.addEventListener("message", listener);
  activeRuntimeBridgeCleanup = () => window.removeEventListener("message", listener);
  window.__n3xnRuntimeMonitor?.registerStandaloneTarget(title || "n3xn-runtime", target);
  termPrint("Opened in the n3xn runtime popout: " + (path || title), "ok");
  return targetUrl;
}

export function hidePreview() {
  if (activeRuntimeBridgeCleanup) { activeRuntimeBridgeCleanup(); activeRuntimeBridgeCleanup = null; }
  const container = document.getElementById("preview-container");
  const monaco = document.getElementById("monaco-container");
  const split = document.getElementById("editor-split");
  if (container) {
    container.classList.add("hidden");
    container.innerHTML = "";
  }
  if (monaco) monaco.classList.remove("preview-split");
  if (split) split.classList.remove("has-preview");
  previewVisible = false;
  requestAnimationFrame(() => {
    if (window.__n3xnEditor) window.__n3xnEditor.layout();
    setTimeout(() => {
      if (window.__n3xnEditor) window.__n3xnEditor.layout();
    }, 50);
  });
}

export function isPreviewVisible() {
  return previewVisible;
}

function iframeHtml(src) {
  // NO sandbox — full capabilities for games / Unity / WebGL / etc.
  return `<iframe class="preview-iframe"
    src="${src}"
    allowfullscreen
    allow="${IFRAME_ALLOW}"
    referrerpolicy="no-referrer"
  ></iframe>`;
}

function htmlEscapeAttribute(value) {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}
async function createVfsRunBaseHref(path, runSettings = {}) {
  if (runSettings.vfsMapping === false || !navigator.serviceWorker?.controller || !globalThis.caches) return null;
  const normalized = "/" + String(path || "").replace(/\\/g, "/").replace(/^\/+/, "");
  const segments = normalized.split("/").filter(Boolean);
  if (!segments.length || segments.some(part => part === "." || part === ".." || part.includes("\\") || /[\u0000-\u001f\u007f]/.test(part))) {
    throw new Error("Invalid VFS run file path");
  }
  const entryPath = "/" + segments.join("/");
  const directory = segments.length > 1 ? "/" + segments.slice(0, -1).join("/") : "/";
  // A root-level file is self-only. Subfolder files receive exactly their
  // containing directory and descendants; parent directories are never mapped.
  const selfOnly = directory === "/";
  const random = new Uint8Array(16);
  try { crypto.getRandomValues(random); } catch (_) { return null; }
  const token = Array.from(random, value => value.toString(16).padStart(2, "0")).join("");
  const cache = await caches.open("n3xn-vfs-run-map-v2");
  const key = new URL("/__n3xn__/run-map/" + token, location.origin);
  await cache.put(key.href, new Response(JSON.stringify({
    rootPath: directory,
    entryPath,
    selfOnly,
    createdAt: Date.now(),
    expiresAt: Date.now() + 12 * 60 * 60 * 1000
  }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }));
  return new URL("/__n3xn__/run/" + token + "/", location.origin).href;
}
function injectVfsBaseHref(source, href) {
  if (!href) return source;
  if (/<base\b[^>]*\bhref\s*=/i.test(source)) return source;
  const tag = '<base href="' + htmlEscapeAttribute(href) + '" data-n3xn-vfs-base="1">';
  if (/<head\b[^>]*>/i.test(source)) return source.replace(/<head\b[^>]*>/i, match => match + tag);
  if (/<html\b[^>]*>/i.test(source)) return source.replace(/<html\b[^>]*>/i, match => match + "<head>" + tag + "</head>");
  if (/^\s*<!doctype\b[^>]*>/i.test(source)) return source.replace(/^\s*<!doctype\b[^>]*>/i, match => match + "<head>" + tag + "</head>");
  return "<head>" + tag + "</head>" + source;
}
function rewriteProjectRootAssetReferences(source) {
  const excluded = /^\/(?:\/|__n3xn__(?:\/|$)|dexx(?:\/|$)|scramjet(?:\/|$)|api(?:\/|$))/i;
  const rewrite = value => {
    if (!value || value[0] !== "/" || excluded.test(value)) return value;
    return value.slice(1);
  };
  let html = String(source);
  // In a VFS project, a leading slash means the project root rather than
  // the Cloudflare Pages origin root. Rebase common HTML resource attributes.
  html = html.replace(/\b(src|href|poster|data|action|formaction|cite|manifest)\s*=\s*(["'])(\/[^"']*)\2/gi,
    (match, attribute, quote, value) => match.replace(value, rewrite(value)));
  // CSS URLs and imports follow the same project-root convention.
  html = html.replace(/url\(\s*(["']?)(\/[^)'"]+)\1\s*\)/gi,
    (match, quote, value) => match.replace(value, rewrite(value)));
  html = html.replace(/@import\s+(["'])(\/[^"']+)\1/gi,
    (match, quote, value) => match.replace(value, rewrite(value)));
  return html;
}

async function prepareVfsMappedHtml(path, source, runSettings = {}) {
  // An explicit user base is an intentional mapping and always wins.
  if (/<base\b[^>]*\bhref\s*=/i.test(String(source))) return source;
  const href = await createVfsRunBaseHref(path, runSettings).catch(error => {
    console.warn("[n3xn VFS run] Relative asset mapping unavailable:", error);
    return null;
  });
  if (href) {
    const rooted = rewriteProjectRootAssetReferences(String(source));
    const mapped = injectVfsBaseHref(rooted, href);
    if (mapped !== source) termPrint("VFS relative/project-root asset mapping enabled: " + path, "ok");
    return mapped;
  }
  return source;
}

/* ========== 1. HTML → new window (raw blob, correct type) ========== */
export async function runHtmlWindow(path) {
  // Keep HTML execution inside the application workspace so it can receive
  // the same isolated runtime and permission policy as every other run mode.
  return runHtml(path);
}

/* ========== 2. HTML → in-app fullscreen-capable iframe ========== */
export async function runHtml(path) {
  const file = await fs.readFile(path);
  if (!file) throw new Error("File not found: " + path);
  let runSettings = {};
  try { runSettings = await db.getFileRunSettings(path) || {}; }
  catch (error) { console.warn("[n3xn] Run settings unavailable; using safe defaults:", error); }
  let source = file.text();
  try {
    const gr = await import("./game-runner.js");
    source = gr.rewriteCdnImports(source, runSettings);
  } catch (error) {
    console.warn("[n3xn] CDN offline rewrite skipped:", error);
  }
  const url = await createRuntimePreview(path, source, `HTML · ${path}`, runSettings);
  termPrint(`HTML preview (in-app): ${path}`, "ok");
  return url;
}


/* ========== JS REPL helpers (terminal logger) ========== */
export function inspectValue(val, depth = 0) {
  if (val === undefined) return "undefined";
  if (val === null) return "null";
  if (typeof val === "string") return JSON.stringify(val);
  if (typeof val === "number" || typeof val === "boolean" || typeof val === "bigint") return String(val);
  if (typeof val === "symbol") return val.toString();
  if (typeof val === "function") {
    const name = val.name || "anonymous";
    const src = Function.prototype.toString.call(val);
    const short = src.length > 120 ? src.slice(0, 117) + "..." : src;
    return `[Function ${name}] ${short}`;
  }
  if (val instanceof Error) return val.stack || String(val);
  if (val instanceof Date) return val.toISOString();
  if (typeof Element !== "undefined" && val instanceof Element) {
    return `<${val.tagName.toLowerCase()}${val.id ? "#" + val.id : ""}>`;
  }
  try {
    return JSON.stringify(val, (_k, v) => {
      if (typeof v === "function") return `[Function ${v.name || "anonymous"}]`;
      if (typeof v === "bigint") return v.toString() + "n";
      if (v instanceof Error) return { name: v.name, message: v.message };
      return v;
    }, 2);
  } catch (_) {
    try {
      return Object.prototype.toString.call(val) + " " + String(val);
    } catch {
      return Object.prototype.toString.call(val);
    }
  }
}

function formatConsoleArgs(args) {
  return args.map((a) => {
    if (typeof a === "string") return a;
    return inspectValue(a);
  }).join(" ");
}

/** Intercept console.* → terminal (and optional extra sink) during fn() */
export async function withConsoleCapture(fn, log = termPrint) {
  const methods = ["log", "info", "warn", "error", "dir", "debug", "table"];
  const orig = {};
  for (const m of methods) {
    orig[m] = console[m];
    console[m] = (...args) => {
      const prefix =
        m === "log" ? "" :
        m === "info" ? "[info] " :
        m === "warn" ? "[warn] " :
        m === "error" ? "[error] " :
        m === "dir" ? "[dir] " :
        m === "debug" ? "[debug] " :
        m === "table" ? "[table] " : `[${m}] `;
      const cls =
        m === "error" ? "err" :
        m === "warn" ? "out" :
        m === "info" ? "ok" : "out";
      try {
        if (m === "table" && args[0] != null) {
          log(prefix + inspectValue(args[0]), cls);
        } else if (m === "dir") {
          log(prefix + inspectValue(args[0]), cls);
        } else {
          log(prefix + formatConsoleArgs(args), cls);
        }
      } catch (_) {}
      try {
        orig[m].apply(console, args);
      } catch (_) {}
    };
  }
  try {
    return await fn();
  } finally {
    for (const m of methods) {
      if (orig[m]) console[m] = orig[m];
    }
  }
}

/**
 * Wrap source so the last expression's value is returned (REPL style).
 */
export function wrapJsReplSource(code) {
  const src = String(code || "").replace(/\r\n/g, "\n").trim();
  if (!src) return "return undefined;";
  // Prefer full script as expression
  // Multi-line: return last statement if it looks like an expression
  const lines = src.split("\n");
  let lastIdx = lines.length - 1;
  while (lastIdx >= 0 && (!lines[lastIdx].trim() || lines[lastIdx].trim().startsWith("//"))) lastIdx--;
  if (lastIdx < 0) return src;
  const last = lines[lastIdx].trim();
  const isBlock =
    /^(return|throw|const|let|var|function|class|if|for|while|do|switch|try|import|export|async\s+function)\b/.test(last) ||
    last.endsWith("{") ||
    last.endsWith(";") && /^(return|throw|const|let|var)\b/.test(last);
  // If single expression-ish line without trailing semicolon assignment-only
  if (!isBlock && !/^(return|throw)\b/.test(last)) {
    const before = lines.slice(0, lastIdx).join("\n");
    const expr = last.replace(/;+\s*$/, "");
    return (before ? before + "\n" : "") + "return (" + expr + ");";
  }
  // Already statements — try append return of last decl name if const/let x = ...
  const decl = last.match(/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/);
  if (decl) {
    const before = lines.slice(0, lastIdx + 1).join("\n");
    return before + "\nreturn " + decl[1] + ";";
  }
  return src;
}

/** Evaluate JS in n3xn context with implicit last-value + console capture */
export async function evaluateJsRepl(code, log = termPrint) {
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const wrapped = wrapJsReplSource(code);
  return withConsoleCapture(async () => {
    let result;
    try {
      const fn = new AsyncFunction(wrapped);
      result = await fn();
    } catch (e1) {
      // Fallback: run as plain body without return wrap
      try {
        const fn2 = new AsyncFunction(String(code || ""));
        result = await fn2();
      } catch (e2) {
        log(String(e2 && e2.stack ? e2.stack : e2), "err");
        throw e2;
      }
    }
    if (result !== undefined) {
      log("=> " + inspectValue(result), "ok");
    }
    return result;
  }, log);
}

/* ========== 3. JS → terminal REPL (+ optional blob window) ========== */
export async function runJs(path) {
  const code = await readText(path);
  const safeCode = code.replace(/<\/script/gi, "<\\/script");
  const page = `<!doctype html><html><head><meta charset="utf-8"><title>n3xn JS · ${escapeHtml(path)}</title></head><body><script type="module">
${safeCode}
</script></body></html>`;
  termPrint("Running JavaScript in isolated current-window preview: " + path, "out");
  return createRuntimePreview(path, page, "JavaScript · " + path);
}

/* ========== 4. Image ========== */
export async function runImage(path) {
  const { url, mime } = await createBlobFromPath(path);
  showPreview(
    `<div class="preview-image-wrap">
      <img src="${url}" alt="${escapeHtml(path)}" class="preview-image" />
      <p class="preview-meta">${escapeHtml(path)} · ${mime}</p>
    </div>`,
    `Image · ${path}`,
    url
  );
  // also open in new tab option via toolbar link
  return url;
}

/* ========== 5. Markdown → HTML blob ========== */
export async function runMarkdown(path) {
  const text = await readText(path);
  const body = simpleMarkdown(text);
  const page = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${escapeHtml(path)}</title>
<style>
body{margin:0;background:#0a0a0f;color:#e8e8f0;font-family:system-ui,sans-serif;line-height:1.6}
article{max-width:720px;margin:0 auto;padding:24px}
h1,h2,h3{color:#fff;text-shadow:0 0 8px rgba(255,255,255,.2)}
code{background:#1a1a28;padding:1px 5px;border-radius:3px}
pre{background:#050508;border:1px solid #222;padding:12px;overflow:auto;border-radius:4px}
a{color:#8cf}
</style></head><body><article>${body}</article></body></html>`;
  const { url } = createBlobFromText(page, "text/html", `md:${path}`);
  const w = openRuntimeWindow(url, `md:${path}`);
  if (!w) showPreview(iframeHtml(url), `Markdown · ${path}`, url);
  else termPrint(`Markdown opened: ${path}`, "ok");
  return url;
}

function simpleMarkdown(src) {
  let s = escapeHtml(src);
  s = s.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) =>
    `<pre><code class="lang-${lang}">${code.trim()}</code></pre>`
  );
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  s = s.replace(/^###### (.+)$/gm, "<h6>$1</h6>");
  s = s.replace(/^##### (.+)$/gm, "<h5>$1</h5>");
  s = s.replace(/^#### (.+)$/gm, "<h4>$1</h4>");
  s = s.replace(/^### (.+)$/gm, "<h3>$1</h3>");
  s = s.replace(/^## (.+)$/gm, "<h2>$1</h2>");
  s = s.replace(/^# (.+)$/gm, "<h1>$1</h1>");
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*(.+?)\*/g, "<em>$1</em>");
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, rawHref) => {
    const href = rawHref.trim();
    return /^(?:https?:\/\/|mailto:|\/(?!\/)|\.{1,2}\/|#)/i.test(href)
      ? '<a href="' + href + '" target="_blank" rel="noopener">' + label + '</a>'
      : label;
  });
  s = s.replace(/^---$/gm, "<hr/>");
  s = s.replace(/^\* (.+)$/gm, "<li>$1</li>");
  s = s.replace(/(<li>.*<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`);
  s = s.replace(/\n\n+/g, "</p><p>");
  s = `<p>${s}</p>`;
  s = s.replace(/<p><\/p>/g, "");
  s = s.replace(/<p>(<h[1-6]>)/g, "$1").replace(/(<\/h[1-6]>)<\/p>/g, "$1");
  s = s.replace(/<p>(<pre)/g, "$1").replace(/(<\/pre>)<\/p>/g, "$1");
  s = s.replace(/<p>(<ul>)/g, "$1").replace(/(<\/ul>)<\/p>/g, "$1");
  s = s.replace(/<p>(<hr\/>)<\/p>/g, "$1");
  return s;
}

/* ========== 6. JSON ========== */
export async function runJson(path) {
  const text = await readText(path);
  let pretty = text;
  try {
    pretty = JSON.stringify(JSON.parse(text), null, 2);
  } catch {}
  const page = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${escapeHtml(path)}</title>
<style>body{margin:0;background:#0a0a0f;color:#cde;font-family:ui-monospace,monospace;font-size:13px;padding:16px;white-space:pre-wrap}</style>
</head><body>${escapeHtml(pretty)}</body></html>`;
  const { url } = createBlobFromText(page, "text/html", `json:${path}`);
  openRuntimeWindow(url, `json:${path}`);
  termPrint(`JSON opened: ${path}`, "ok");
  return url;
}

/* ========== 7. CSS live demo ========== */
export async function runCss(path) {
  const css = await readText(path);
  const demo = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>CSS · ${escapeHtml(path)}</title>
<style>${css}</style></head>
<body>
  <div class="demo">
    <h1>CSS Live Preview</h1>
    <p>Your stylesheet is applied to this page.</p>
    <button>Button</button>
    <input type="text" placeholder="Input"/>
    <div class="card">Card</div>
    <ul><li>Item 1</li><li>Item 2</li></ul>
    <a href="#">Link</a>
  </div>
</body></html>`;
  const { url } = createBlobFromText(demo, "text/html", `css:${path}`);
  const w = openRuntimeWindow(url, `css:${path}`);
  if (!w) showPreview(iframeHtml(url), `CSS · ${path}`, url);
  else termPrint(`CSS demo opened: ${path}`, "ok");
  return url;
}

/* ========== 8. Raw blob open (any type) ========== */
export async function runBlobOpen(path) {
  const { url, mime } = await createBlobFromPath(path);
  const w = openRuntimeWindow(url, path);
  if (!w) throw new Error("Popup blocked");
  termPrint(`Opened blob (${mime}): ${path}`, "ok");
  return url;
}

/* ========== 9. Text preview page ========== */
export async function runText(path) {
  const text = await readText(path);
  const truncated = text.length > 500000 ? text.slice(0, 500000) + "\n\n… [truncated]" : text;
  const page = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${escapeHtml(path)}</title>
<style>body{margin:0;background:#0a0a0f;color:#ccc;font-family:ui-monospace,monospace;font-size:12px;padding:16px;white-space:pre-wrap;word-break:break-word}</style>
</head><body>${escapeHtml(truncated)}</body></html>`;
  const { url } = createBlobFromText(page, "text/html", `text:${path}`);
  openRuntimeWindow(url, `text:${path}`);
  return url;
}




export async function runLangFile(path, lang) {
  const type = String(lang || detectRunner(path)).toLowerCase();
  termPrint("Language runtime: " + path + " (" + type + ")", "out");
  if (["lua","sql","scheme","bf"].includes(type)) {
    const code = await readText(path);
    const safeCode = code.replace(/<\/script/gi, "<\\/script");
    const page = `<!doctype html><html><head><meta charset="utf-8"><title>n3xn ${type} · ${escapeHtml(path)}</title></head><body><script type="n3xn/${type}">
${safeCode}
</script></body></html>`;
    return createRuntimePreview(path, page, type.toUpperCase() + " · " + path);
  }
  if (["c","cpp","rust","go"].includes(type)) {
    const normalized = String(path).replace(/\\/g, "/");
    const slash = normalized.lastIndexOf("/");
    const rootLevel = slash <= 0;
    const wasmPath = normalized.replace(/\\.[^/.]+$/, ".wasm");
    const wasmName = wasmPath.slice(wasmPath.lastIndexOf("/") + 1);
    const wasmFile = rootLevel ? null : await fs.readFile(wasmPath).catch(() => null);
    let body;
    if (wasmFile) {
      body = `<script type="module">
(async()=>{try{
 const response=await fetch(${JSON.stringify("./" + wasmName)});
 if(!response.ok)throw new Error("WASM request failed: "+response.status);
 const bytes=await response.arrayBuffer();
 const wasi=new Proxy({}, {get:()=>()=>0});
 const result=await WebAssembly.instantiate(bytes,{env:{},wasi_snapshot_preview1:wasi});
 const exports=result.instance.exports;
 if(typeof exports.main==="function")console.log("main() →",exports.main());
 else if(typeof exports._start==="function")exports._start();
 else console.log("WASM exports:",Object.keys(exports));
}catch(error){console.error(error?.stack||error);}})();
</script>`;
    } else {
      body = `<h2>${type.toUpperCase()} project</h2><p>This static browser workspace does not include a native ${type} compiler.</p><p>Import a prebuilt <code>${escapeHtml(wasmPath.split("/").pop())}</code> beside this file to run its WASM build. Root-level files intentionally cannot read sibling files.</p>`;
    }
    const page = `<!doctype html><html><head><meta charset="utf-8"><title>n3xn ${type} · ${escapeHtml(path)}</title><style>body{background:#080b10;color:#dbeafe;font:14px ui-monospace,monospace;padding:20px}code{color:#8cf}</style></head><body>${body}</body></html>`;
    return createRuntimePreview(path, page, type.toUpperCase() + " · " + path);
  }
  const lr = await import("./lang-runner.js");
  const result = await lr.runLanguageFile(path, {
    log: (message, cls) => termPrint(message, cls || "out"),
    lang: type,
    open: false,
  });
  const page = `<!doctype html><html><head><meta charset="utf-8"><title>n3xn ${type} · ${escapeHtml(path)}</title></head><body><pre>${escapeHtml(JSON.stringify(result?.report || {message:"No browser runtime for this language."}, null, 2))}</pre></body></html>`;
  return createRuntimePreview(path, page, type.toUpperCase() + " · " + path);
}

/* ========== React / JSX (browser Babel) ========== */
export async function runReactFile(path) {
  const rr = await import("./react-runner.js");
  const entry = await rr.detectReactEntry(path);
  termPrint("React entry: " + entry, "out");
  const result = await rr.runReact(entry, {
    open: false,
    log: (m, c) => termPrint(m, c || "out"),
  });
  termPrint(`React modules: ${result.moduleCount}, css: ${result.cssCount}`, "ok");
  const response = await fetch(result.url);
  if (!response.ok) throw new Error("React preview document unavailable");
  return createRuntimePreview(path, await response.text(), "React · " + path);
}

/* ========== .n3-site multi-file HTML ========== */
export async function runN3SiteFile(path) {
  const site = await import("./n3-site.js");
  const { url, assets } = await site.runN3Site(path);
  termPrint(`n3-site expanded ${assets.length} asset(s)`, "ok");
  assets.forEach((a) => {
    if (a.error) termPrint(`  ! ${a.path}: ${a.error}`, "err");
    else termPrint(`  ${a.method} ${a.path} → ${a.url}`, "out");
  });
  const response = await fetch(url);
  if (!response.ok) throw new Error("n3-site preview document unavailable");
  return createRuntimePreview(path, await response.text(), "n3-site · " + path);
}

/* ========== Python (Pyodide) ========== */
export async function runPython(path) {
  const code = await readText(path);
  const mayRun = await securityReview.reviewSource(code, path, { title: "Run Python: " + path });
  if (!mayRun) { const error = new Error("Run cancelled after security review"); error.code = "N3XN_RUN_CANCELLED"; throw error; }
  const safeCode = code.replace(/<\/script/gi, "<\\/script");
  const page = `<!doctype html><html><head><meta charset="utf-8"><title>n3xn Python · ${escapeHtml(path)}</title></head><body><script type="n3xn/pyodide">
${safeCode}
</script></body></html>`;
  termPrint("Running Python in isolated current-window preview: " + path, "out");
  return createRuntimePreview(path, page, "Python · " + path);
}

/* ========== Dispatcher ========== */
export async function run(path, mode) {
  if (!path) throw new Error("No file path");
  const m = mode || detectRunner(path);
  if (m !== "python" && m !== "py" && securityReview.isReviewableFile(path, m)) {
    const activeFile = await fs.readFile(path);
    const activeSource = typeof activeFile === "string" ? activeFile : activeFile && typeof activeFile.text === "function" ? await activeFile.text() : activeFile instanceof Uint8Array ? new TextDecoder().decode(activeFile) : "";
    const mayRun = await securityReview.reviewVfsFile(path, activeSource, { title: "Run file: " + path });
    if (!mayRun) { const error = new Error("Run cancelled after security review"); error.code = "N3XN_RUN_CANCELLED"; throw error; }
  }

  switch (m) {
    case "html":
      return runHtml(path);
    case "html-window":
      return runHtmlWindow(path);
    case "js":
      return runJs(path);
    case "python":
    case "py":
      return runPython(path);
    case "n3-site":
    case "n3site":
      return runN3SiteFile(path);
    case "react":
    case "jsx":
    case "tsx":
      return runReactFile(path);
    case "lua":
    case "c":
    case "cpp":
    case "rust":
    case "go":
    case "sql":
    case "scheme":
    case "bf":
    case "brainfuck":
      return runLangFile(path, m === "brainfuck" ? "bf" : m);
    case "kaboom":
    case "phaser":
    case "pixi":
    case "three":
    case "matter":
    case "p5":
    case "game":
      return (async () => {
        const gr = await import("./game-runner.js");
        const result = m === "game" ? await gr.runGameAuto(path, { open: false }) : await gr.runGamePack(path, m, { open: false });
        const response = await fetch(result.url);
        if (!response.ok) throw new Error("Game preview document unavailable");
        return createRuntimePreview(path, await response.text(), "Game · " + path);
      })();
    case "nmath":
    case "ecalc":
      return (async () => {
        const nm = await import("./nmath.js");
        const res = await nm.runNmathFile(path, {
          log: (m, c) => termPrint(m, c || "ok"),
        });
        termPrint("nmath done", "ok");
        return res;
      })();
    case "nexc":
      return (async () => {
        const { print } = await import("./terminal.js").catch(() => ({ print: console.log }));
        termPrint("Use: nexc run " + path, "out");
        return path;
      })();
    case "image":
      return runImage(path);
    case "markdown":
    case "md":
      return runMarkdown(path);
    case "json":
      return runJson(path);
    case "css":
      return runCss(path);
    case "text":
      return runText(path);
    case "dataurl":
    case "blob-open":
      return runBlobOpen(path);
    default:
      return runBlobOpen(path);
  }
}

export async function runActive(mode) {
  const path = window.__n3xnActivePath;
  if (!path) throw new Error("No file open");
  return run(path, mode);
}


/** Run source string of a given type without writing a VFS file (-c-) */
export async function runCodeInPlace(type, code, opts = {}) {
  const t = (type || "js").toLowerCase();
  const log = opts.log || termPrint;
  if (["js","javascript","python","py","lua","sql","scheme","bf","brainfuck"].includes(t)) {
    const ext = t === "python" || t === "py" ? "py" : t === "scheme" ? "scm" : t === "brainfuck" ? "bf" : t === "javascript" ? "js" : t;
    const mayRun = await securityReview.reviewSource(code, "terminal-inline." + ext, { title: "Run inline " + t + " code" });
    if (!mayRun) { const error = new Error("Run cancelled after security review"); error.code = "N3XN_RUN_CANCELLED"; throw error; }
  }
  if (t === "nmath" || t === "ecalc") {
    const nm = await import("./nmath.js");
    return nm.runNmath(code, { log });
  }
  if (t === "js" || t === "javascript") {
    const safeCode = String(code).replace(/<\/script/gi, "<\\/script");
    const page = `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module">
${safeCode}
</script></body></html>`;
    return createRuntimePreview(null, page, "Inline JavaScript");
  }
  if (t === "python" || t === "py") {
    const safeCode = String(code).replace(/<\/script/gi, "<\\/script");
    const page = `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="n3xn/pyodide">
${safeCode}
</script></body></html>`;
    return createRuntimePreview(null, page, "Inline Python");
  }
  if (["lua","sql","scheme","bf","brainfuck"].includes(t)) {
    const type = t === "brainfuck" ? "bf" : t;
    const safeCode = String(code).replace(/<\/script/gi, "<\\/script");
    const page = `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="n3xn/${type}">
${safeCode}
</script></body></html>`;
    return createRuntimePreview(null, page, "Inline " + type.toUpperCase());
  }
  // default: treat as nmath if looks English math else js
  if (/\b(plus|minus|times|divided|square root|sum)\b/i.test(code)) {
    const nm = await import("./nmath.js");
    return nm.runNmath(code, { log });
  }
  throw new Error("run -c- unsupported type: " + t + " (try nmath|js|python|lua|sql|bf)");
}
