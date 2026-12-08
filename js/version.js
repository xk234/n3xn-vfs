/**
 * n3xn VFS v4.0.3-beta
 */
export const VERSION = "4.0.3-beta";
export const VERSION_LABEL = "v" + VERSION;
export const CODENAME =
  "CRT phosphor · local plugin host · OPFS primary filesystem · early offline Eruda · unified diagnostic stream";

export function applyVersionToDom() {
  document.querySelectorAll(".n3xn-version, #n3xn-version").forEach((el) => {
    el.textContent = VERSION_LABEL;
  });
  try {
    document.title = "n3xn Virtual FileSystem " + VERSION_LABEL;
  } catch (_) {}
}

if (typeof window !== "undefined") {
  window.__N3XN_VERSION = VERSION;
  window.__N3XN_VERSION_LABEL = VERSION_LABEL;
}
