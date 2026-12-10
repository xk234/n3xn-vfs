/**
 * n3xn VFS v4.0.80-beta
 */
export const VERSION = "4.0.80-beta";
export const VERSION_LABEL = "v" + VERSION;
export const CODENAME =
  "CRT phosphor · account themes · modular Theme Studio · OPFS primary filesystem · unified diagnostics · GUST Wisp pool with end-to-end tunnel validation and automatic failover · blob-safe CDN offline URLs · PenguinProxy XD/blob app shell · immersive PWA display modes · app shortcuts · live title/favicon sync · device-aware privacy tools · N3XN WorkSpaces virtual-origin runtime · live connection diagnostics · per-file encoding and binary-safe editing · JSPaint VFS integration · modular HTML+ Studio with multi-file projects, WorkSpaces publishing, image tools and integrated Eruda diagnostics race-free VFS startup and Eruda diagnostics inside XK Paint · Dexx Proxy dual /scramjet/ and /dexx/ routes, modular browser settings, shared Eruda 3.4.3 integration, pinned local-first Monaco assets and idempotent offline package cache";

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
