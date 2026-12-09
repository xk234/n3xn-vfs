import { host } from "./bridge.js";
export const state = { root: "/", entry: "/index.html", files: [], tabs: [], activePath: null, dirty: new Set(), workspaceId: null };
export function normalizePath(path) {
  const parts = String(path || "").replace(/\\/g, "/").split("/");
  const clean = [];
  for (const part of parts) { if (!part || part === ".") continue; if (part === "..") { if (clean.length) clean.pop(); } else clean.push(part); }
  return "/" + clean.join("/");
}
export function resolvePath(fromFile, ref) {
  const value=String(ref||"").trim();
  if(value.startsWith("/"))return normalizePath(value);
  const parts=normalizePath(fromFile).split("/");parts.pop();
  return normalizePath(parts.join("/")+"/"+value);
}
export function relativePath(fromFile, toFile) {
  const from = normalizePath(fromFile).split("/"); from.pop();
  const to = normalizePath(toFile).split("/");
  while (from.length && to.length && from[0] === to[0]) { from.shift(); to.shift(); }
  return (from.length ? "../".repeat(from.length) : "./") + to.join("/");
}
export async function refreshFiles() {
  state.files = await host.list(state.root);
  return state.files;
}
export async function loadProject({ root, path, workspaceId } = {}) {
  state.workspaceId = workspaceId || null;
  if (root) state.root = normalizePath(root);
  else if (path) { const p = normalizePath(path); state.root = p.slice(0, p.lastIndexOf("/")) || "/"; }
  state.entry = path ? normalizePath(path) : normalizePath(state.root + (state.root === "/" ? "" : "/") + "index.html");
  await refreshFiles();
  return state;
}
export async function readFile(path) { return host.read(normalizePath(path)); }
export async function saveFile(path, content) {
  const p = normalizePath(path);
  const ext = p.split(".").pop().toLowerCase();
  const mime = ext === "html" || ext === "htm" ? "text/html" : ext === "css" ? "text/css" : ext === "js" || ext === "mjs" ? "text/javascript" : ext === "json" ? "application/json" : "text/plain";
  await host.write(p, content, { mime });
  state.dirty.delete(p);
  await refreshFiles();
}
export async function createFile(path, content = "") {
  const p = normalizePath(path);
  await host.write(p, content, { mime: p.endsWith(".html") ? "text/html" : p.endsWith(".css") ? "text/css" : "text/plain" });
  await refreshFiles();
  return p;
}
export async function createFolder(path) { await host.mkdir(normalizePath(path)); await refreshFiles(); }
