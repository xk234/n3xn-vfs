const pending = new Map();
let sequence = 0;
const target = window.parent;
const origin = location.origin;
export function request(action, args = {}) {
  if (target === window) return Promise.reject(new Error("HTML+ must be opened inside n3xn VFS."));
  const id = "html-editor-" + (++sequence);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error("n3xn host request timed out: " + action)); }, 30000);
    pending.set(id, { resolve, reject, timer });
    target.postMessage({ type: "N3XN_HTML_EDITOR_REQUEST", id, action, args }, origin);
  });
}
export function onHostEvent(handler) {
  window.addEventListener("message", (event) => {
    if (event.origin !== origin || event.source !== target || !event.data) return;
    const data = event.data;
    if (data.type === "N3XN_HTML_EDITOR_RESPONSE") {
      const item = pending.get(data.id);
      if (!item) return;
      clearTimeout(item.timer); pending.delete(data.id);
      data.ok ? item.resolve(data.result) : item.reject(new Error(data.error || "Host request failed"));
    } else if (data.type === "N3XN_HTML_EDITOR_EVENT") handler(data.event, data.detail || {});
  });
}
export const host = {
  list: (root) => request("fs.list", { root }),
  read: (path) => request("fs.read", { path }),
  write: (path, content, meta = {}) => request("fs.write", { path, content, meta }),
  mkdir: (path) => request("fs.mkdir", { path }),
  remove: (path) => request("fs.remove", { path }),
  workspaces: () => request("workspace.list"),
  createWorkspace: (data) => request("workspace.create", data),
  launchWorkspace: (id) => request("workspace.launch", { id }),
  openPaint: (data) => request("paint.open", data),
  openVisual: (path) => request("visual.open", { path }),
  close: () => request("editor.close")
};
target.postMessage({ type: "N3XN_HTML_EDITOR_READY" }, origin);
