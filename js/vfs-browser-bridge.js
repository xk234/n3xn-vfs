/**
 * Service-worker message bridge for reading and writing the encrypted VFS.
 * Kept separate from app boot so browser integrations can evolve independently.
 */
import * as db from "./db.js";
import * as fs from "./fs.js";

export function installN3xnVfsBrowserBridge() {
  if (window.__n3xnVfsBrowserBridgeInstalled) return;
  window.__n3xnVfsBrowserBridgeInstalled = true;
  const mimeForPath = (path) => {
    const ext = String(path).split(".").pop().toLowerCase();
    return ({
      html:"text/html; charset=utf-8", htm:"text/html; charset=utf-8",
      css:"text/css; charset=utf-8", js:"text/javascript; charset=utf-8",
      mjs:"text/javascript; charset=utf-8", json:"application/json; charset=utf-8",
      svg:"image/svg+xml", png:"image/png", jpg:"image/jpeg", jpeg:"image/jpeg",
      gif:"image/gif", webp:"image/webp", avif:"image/avif", ico:"image/x-icon",
      txt:"text/plain; charset=utf-8", md:"text/markdown; charset=utf-8",
      xml:"application/xml; charset=utf-8", wasm:"application/wasm",
      pdf:"application/pdf", mp3:"audio/mpeg", mp4:"video/mp4", webm:"video/webm", wav:"audio/wav", ogg:"audio/ogg", zip:"application/zip", woff:"font/woff", woff2:"font/woff2", ttf:"font/ttf", otf:"font/otf"
    })[ext] || "application/octet-stream";
  };
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, ch => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[ch]);
  const encodePath = (path) => String(path).split("/").map(encodeURIComponent).join("/");
  const send = (port, result, transfer = []) => {
    try { port.postMessage(result, transfer); } catch (error) { console.warn("[n3xn VFS bridge] response failed:", error); }
    try { port.close(); } catch (_) {}
  };
  navigator.serviceWorker?.addEventListener("message", (event) => {
    const data = event.data || {};
    if (data.type !== "N3XN_VFS_BRIDGE") return;
    const port = event.ports && event.ports[0];
    if (!port) return;
    (async () => {
      if (!db.getCurrentUser()) return send(port, { ok:false, status:401, code:"not-logged-in", error:"Sign in to n3xn VFS before reading local files." });
      await fs.loadTree();
      const path = "/" + String(data.path || "/").replace(/^\/+/, "").replace(/\/{2,}/g, "/");
      const method = String(data.method || "GET").toUpperCase();
      if (method === "PUT" || method === "POST") {
        const bytes = new Uint8Array(data.body || new ArrayBuffer(0));
        await fs.writeFile(path, bytes, { mime: data.contentType || mimeForPath(path) });
        return send(port, { ok:true, status:201, mime:"text/plain; charset=utf-8", body:new TextEncoder().encode("Saved " + path).buffer });
      }
      if (method === "DELETE") {
        if (!fs.exists(path)) return send(port, { ok:false, status:404, code:"not-found", error:"No such VFS path: " + path });
        if (fs.isDir(path)) await fs.removeRecursive(path); else await fs.remove(path);
        return send(port, { ok:true, status:204, mime:"text/plain; charset=utf-8" });
      }
      if (method !== "GET" && method !== "HEAD") return send(port, { ok:false, status:405, code:"method-not-allowed", error:"Unsupported VFS method: " + method });
      if (!fs.exists(path)) return send(port, { ok:false, status:404, code:"not-found", error:"No such VFS path: " + path });
      if (fs.isDir(path)) {
        if (!data.trailingSlash) {
          const candidate = String(data.runRedirect || "");
          const safeRunRedirect = /^\/__n3xn__\/run\/[a-f0-9]{32}\//i.test(candidate) && !candidate.includes("\\") ? candidate : "";
          const location = safeRunRedirect || ("/__n3xn__/vfs/" + encodePath(path.replace(/^\//, "")) + "/");
          return send(port, { ok:true, status:301, mime:"text/plain; charset=utf-8", headers:{ Location:location }, body:new ArrayBuffer(0) });
        }
        const indexPath = path === "/" ? "/index.html" : path.replace(/\/$/, "") + "/index.html";
        if (fs.isFile(indexPath)) {
          const record = await fs.readFile(indexPath);
          const bytes = record.content instanceof Uint8Array ? new Uint8Array(record.content) : new Uint8Array(record.content || []);
          const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
          return send(port, { ok:true, status:200, mime:record.mime || mimeForPath(indexPath), body:method === "HEAD" ? null : buffer }, method === "HEAD" ? [] : [buffer]);
        }
        const entries = fs.ls(path);
        const base = path === "/" ? "" : path.replace(/\/$/, "");
        const rows = entries.map(entry => {
          const child = (base + "/" + entry.name).replace(/\/{2,}/g, "/");
          const href = "/__n3xn__/vfs/" + encodePath(child.replace(/^\//, "")) + (entry.type === "dir" ? "/" : "");
          return '<li><a href="' + href + '">' + escapeHtml(entry.name) + (entry.type === "dir" ? "/" : "") + '</a></li>';
        }).join("");
        const html = '<!doctype html><meta charset="utf-8"><title>n3xn VFS · ' + escapeHtml(path) + '</title><style>body{font:14px system-ui;margin:2rem;background:#0b1019;color:#e5edf7}a{color:#66b5ff}li{margin:.5rem 0}</style><h1>n3xn VFS</h1><p>' + escapeHtml(path) + '</p><ul>' + rows + '</ul>';
        const buffer = new TextEncoder().encode(html).buffer;
        return send(port, { ok:true, status:200, mime:"text/html; charset=utf-8", body:method === "HEAD" ? null : buffer }, method === "HEAD" ? [] : [buffer]);
      }
      const record = await fs.readFile(path);
      if (!record) return send(port, { ok:false, status:404, code:"not-found", error:"No such VFS file: " + path });
      const content = record.content;
      let bytes;
      if (content instanceof Uint8Array) bytes = new Uint8Array(content);
      else if (content instanceof ArrayBuffer) bytes = new Uint8Array(content);
      else if (content instanceof Blob) bytes = new Uint8Array(await content.arrayBuffer());
      else bytes = new TextEncoder().encode(String(content ?? ""));
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      // Older imports may retain generic text/plain metadata even when
      // the filename identifies executable JavaScript or another asset type.
      const inferredMime = mimeForPath(path);
      const storedMime = String(record.mime || "").split(";")[0].trim().toLowerCase();
      const genericMime = !storedMime || storedMime === "text/plain" ||
        storedMime === "application/octet-stream" || storedMime === "binary/octet-stream";
      const responseMime = genericMime && inferredMime !== "application/octet-stream"
        ? inferredMime
        : (record.mime || inferredMime);
      return send(port, { ok:true, status:200, mime:responseMime, body:method === "HEAD" ? null : buffer }, method === "HEAD" ? [] : [buffer]);
    })().catch(error => send(port, { ok:false, status:500, code:"host-error", error:error?.message || String(error) }));
  });
  try { navigator.serviceWorker?.controller?.postMessage({ type:"N3XN_VFS_BRIDGE_HOST_READY" }); } catch (_) {}
}
