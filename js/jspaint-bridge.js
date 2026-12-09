/**
 * n3xn VFS v4.0.59-beta — robust same-origin JS Paint bridge.
 * Uses JS Paint's documented systemHooks contract and preserves binary blobs.
 */
const JSPAINT_URL = "/jspaint/index.html";
const HANDLE_PREFIX = "n3xn:";
function allowAll() {
  return "accelerometer; ambient-light-sensor; autoplay; battery; bluetooth; camera; clipboard-read; clipboard-write; display-capture; encrypted-media; fullscreen; gamepad; geolocation; gyroscope; hid; idle-detection; local-fonts; magnetometer; microphone; midi; payment; picture-in-picture; publickey-credentials-get; screen-wake-lock; serial; speaker-selection; storage-access; usb; web-share; window-management; xr-spatial-tracking";
}
function pathFromHandle(handle) {
  if (handle == null) return null;
  if (typeof handle === "string") return handle.startsWith(HANDLE_PREFIX) ? handle.slice(HANDLE_PREFIX.length) : handle;
  if (typeof handle === "object" && handle.path) return handle.path;
  return String(handle);
}
function toHandle(path) { return HANDLE_PREFIX + String(path || ""); }
function normalizePath(path) {
  const value = String(path || "").trim().replace(/\\/g, "/");
  if (!value) throw new Error("A VFS path is required.");
  const normalized = value.startsWith("/") ? value : "/" + value;
  if (normalized.split("/").some((part) => part === "." || part === "..")) throw new Error("Relative path segments are not allowed in VFS paths.");
  return normalized;
}
function guessName(path, fallback = "untitled.png") {
  return path ? String(path).replace(/\\/g, "/").replace(/\/+$/, "").split("/").pop() || fallback : fallback;
}
function recordToBlob(record, path) {
  if (!record) throw new Error("No such file: " + path);
  if (record instanceof Blob) return record;
  const mime = record.mime || "application/octet-stream";
  const content = record.content != null ? record.content : record;
  if (content instanceof Blob) return content;
  if (content instanceof ArrayBuffer || content instanceof Uint8Array) return new Blob([content], { type: mime });
  if (ArrayBuffer.isView(content)) return new Blob([new Uint8Array(content.buffer, content.byteOffset, content.byteLength)], { type: mime });
  if (typeof content === "string") return new Blob([content], { type: mime });
  throw new Error("Unsupported VFS payload for " + path);
}
async function vfsReadBlob(path) {
  path = normalizePath(path);
  const fs = await import("./fs.js");
  return recordToBlob(await fs.readFile(path), path);
}
async function vfsWriteBlob(path, blob) {
  path = normalizePath(path);
  if (!(blob instanceof Blob)) throw new TypeError("JS Paint save payload must be a Blob.");
  const fs = await import("./fs.js");
  await fs.writeFile(path, blob, { mime: blob.type || "application/octet-stream" });
  return true;
}
function waitFor(test, interval = 50, timeout = 30000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      try { if (test()) return resolve(true); } catch (_) {}
      if (Date.now() - started >= timeout) return reject(new Error("Timed out waiting for JS Paint app API (systemHooks/open_from_file)."));
      setTimeout(tick, interval);
    };
    tick();
  });
}
function showPaintError(win, message, error) {
  try { if (typeof win.show_error_message === "function") win.show_error_message(message, error); else console.error("[n3xn jspaint]", message, error); }
  catch (nested) { console.error("[n3xn jspaint]", message, error, nested); }
}
async function chooseVfsOpenPath() {
  const picker = window.__n3xnVfsPicker;
  if (typeof picker?.pickVfsPath === "function") return picker.pickVfsPath({ mode: "file", title: "Open image from n3xn VFS" });
  const entered = window.prompt("Open image from n3xn VFS path:", "/images/");
  return entered ? normalizePath(entered) : null;
}
async function chooseVfsSavePath(defaultName, defaultPath) {
  const picker = window.__n3xnVfsPicker;
  if (typeof picker?.pickVfsPath === "function") {
    const dir = await picker.pickVfsPath({ mode: "dir", title: "Choose a folder in n3xn VFS" });
    if (!dir) return null;
    const name = window.prompt("Save image as:", defaultName || "untitled.png");
    if (!name) return null;
    const cleanName = String(name).trim().replace(/^\/+/, "");
    if (!cleanName || cleanName.split("/").some((part) => part === "." || part === "..")) throw new Error("Invalid file name.");
    return normalizePath(dir === "/" ? "/" + cleanName : dir + "/" + cleanName);
  }
  const entered = window.prompt("Save image to n3xn VFS path:", defaultPath || "/images/" + (defaultName || "untitled.png"));
  return entered ? normalizePath(entered) : null;
}
let hostEl = null, frameEl = null, onCloseCb = null;
function ensureHost() {
  if (hostEl && document.body.contains(hostEl)) return hostEl;
  hostEl = document.createElement("div");
  hostEl.id = "n3xn-jspaint-host";
  hostEl.setAttribute("data-n3xn", "safe");
  Object.assign(hostEl.style, { position: "fixed", inset: "0", zIndex: "15000", background: "rgba(5,5,8,.96)", display: "flex", flexDirection: "column" });
  hostEl.innerHTML = '<div data-n3xn="safe" style="flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid #1a1a28;background:#0a0a0f;color:#e8e8f0;font:13px system-ui,sans-serif"><strong>JS Paint · n3xn VFS</strong><span id="n3xn-jspaint-file" style="opacity:.7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span><span style="flex:1"></span><button type="button" id="n3xn-jspaint-close" style="cursor:pointer;padding:6px 12px;border-radius:6px;border:1px solid #333;background:#1a1a28;color:#fff">Close</button></div><div id="n3xn-jspaint-frame-wrap" data-n3xn="safe" style="flex:1;position:relative;min-height:0"></div>';
  document.body.appendChild(hostEl);
  hostEl.querySelector("#n3xn-jspaint-close").addEventListener("click", closeImageEditor);
  return hostEl;
}
function wireSystemHooks(win, session) {
  const hooks = win.systemHooks || (win.systemHooks = {});
  hooks.readBlobFromHandle = async (handle) => {
    const path = pathFromHandle(handle) || session.path;
    if (!path) throw new Error("No VFS path is associated with this document.");
    const blob = await vfsReadBlob(path);
    return new File([blob], guessName(path, session.fileName), { type: blob.type || "application/octet-stream" });
  };
  hooks.writeBlobToHandle = async (handle, blob) => {
    try {
      const path = normalizePath(pathFromHandle(handle) || session.path);
      await vfsWriteBlob(path, blob);
      session.path = path;
      session.fileName = guessName(path, session.fileName);
      const label = hostEl?.querySelector("#n3xn-jspaint-file");
      if (label) label.textContent = path;
      return true;
    } catch (error) {
      showPaintError(win, "Could not save this image to the n3xn VFS.", error);
      return false;
    }
  };
  hooks.showSaveFileDialog = async ({ formats = [], defaultFileName, defaultPath, defaultFileFormatID, getBlob, savedCallbackUnreliable } = {}) => {
    try {
      const suggested = guessName(pathFromHandle(defaultPath) || session.path, defaultFileName || session.fileName || "untitled.png");
      const path = session.saveDirectory
        ? await (async () => { const name = window.prompt("Save image as:", suggested); if (!name) return null; const clean = String(name).trim(); if (!clean || /[\\\\/]/.test(clean) || clean === "." || clean === "..") throw new Error("Enter a file name without folder separators."); return normalizePath(session.saveDirectory + "/" + clean); })()
        : await chooseVfsSavePath(suggested, session.path || "/images/" + suggested);
      if (!path) return;
      const format = formats.find((item) => item.formatID === defaultFileFormatID) || formats[0];
      if (typeof getBlob !== "function") throw new Error("JS Paint did not provide a blob encoder.");
      const blob = await getBlob(format?.formatID);
      if (!(blob instanceof Blob)) throw new Error("JS Paint returned an invalid image blob.");
      await vfsWriteBlob(path, blob);
      session.path = path;
      session.fileName = guessName(path);
      savedCallbackUnreliable?.({ newFileName: session.fileName, newFileFormatID: format?.formatID, newFileHandle: toHandle(path), newBlob: blob });
      const label = hostEl?.querySelector("#n3xn-jspaint-file");
      if (label) label.textContent = path;
    } catch (error) { showPaintError(win, "Could not save the image.", error); }
  };
  hooks.showOpenFileDialog = async () => {
    const selectedPath = await chooseVfsOpenPath();
    if (!selectedPath) throw new DOMException("Open cancelled", "AbortError");
    const path = normalizePath(selectedPath);
    const blob = await vfsReadBlob(path);
    const file = new File([blob], guessName(path), { type: blob.type || "application/octet-stream" });
    session.path = path;
    session.fileName = file.name;
    return { file, fileHandle: toHandle(path) };
  };
  // Leave wallpaper hooks at JS Paint's defaults; its Save As fallback writes through our VFS save hook.
}
export async function openImageEditor(opts = {}) {
  if (frameEl) closeImageEditor();
  const session = { path: opts.path ? normalizePath(opts.path) : null, fileName: opts.fileName || guessName(opts.path, "untitled.png"), saveDirectory: opts.saveDirectory ? normalizePath(opts.saveDirectory) : null };
  onCloseCb = opts.onClose || null;
  const host = ensureHost();
  const wrap = host.querySelector("#n3xn-jspaint-frame-wrap");
  wrap.replaceChildren();
  const label = host.querySelector("#n3xn-jspaint-file");
  if (label) label.textContent = session.path || "New image";
  const iframe = document.createElement("iframe");
  iframe.setAttribute("data-n3xn", "safe");
  iframe.setAttribute("allow", allowAll());
  iframe.title = "JS Paint image editor";
  Object.assign(iframe.style, { position: "absolute", inset: "0", width: "100%", height: "100%", border: "0", background: "#1a1a1a" });
  frameEl = iframe;
  wrap.appendChild(iframe);
  iframe.src = JSPAINT_URL;
  const win = iframe.contentWindow;
  if (!win) throw new Error("JS Paint iframe was blocked by the browser.");
  try {
    await waitFor(() => !!(win.systemHooks && win.systemHookDefaults && typeof win.open_from_file === "function"), 60, 30000);
    wireSystemHooks(win, session);
    let blob = opts.blob || null;
    if (!blob && session.path) blob = await vfsReadBlob(session.path);
    if (blob) {
      const file = new File([blob], session.fileName, { type: blob.type || "image/png" });
      win.open_from_file(file, session.path ? toHandle(session.path) : toHandle("/images/" + session.fileName));
    }
    host.style.display = "flex";
    return session;
  } catch (error) {
    showPaintError(win, "JS Paint failed to initialize or load the selected image.", error);
    closeImageEditor();
    throw error;
  }
}
export function closeImageEditor() {
  if (frameEl) { try { frameEl.src = "about:blank"; } catch (_) {} frameEl.remove(); frameEl = null; }
  if (hostEl) { try { hostEl.remove(); } catch (_) {} hostEl = null; }
  const cb = onCloseCb; onCloseCb = null;
  try { if (typeof cb === "function") cb(); } catch (error) { console.warn("[n3xn jspaint] close callback failed", error); }
}
export function isImageEditorOpen() { return !!(hostEl && document.body.contains(hostEl)); }
export async function installN3xnFsBridge() {
  const fs = await import("./fs.js");
  window.__n3xnFS = {
    async readBlob(path) { return recordToBlob(await fs.readFile(path), path); },
    async writeBlob(path, blob) { await fs.writeFile(path, blob, { mime: blob.type || "application/octet-stream" }); return true; },
    readFile: (path) => fs.readFile(path),
    writeFile: (path, data, meta) => fs.writeFile(path, data, meta || {}),
    listDir: (path) => fs.ls(path || "/"),
    ls: (path) => fs.ls(path || "/"),
    async readText(path) { const record = await fs.readFile(path); return record?.text ? record.text() : ""; },
  };
  return window.__n3xnFS;
}
if (typeof window !== "undefined") {
  window.__n3xnJSPaint = { openImageEditor, closeImageEditor, isImageEditorOpen, installN3xnFsBridge };
  window.openImageEditor = openImageEditor;
}
