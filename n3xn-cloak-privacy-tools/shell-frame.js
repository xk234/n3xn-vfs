/**
 * Reusable content-frame helper for n3xn's own VFS previews.
 * It intentionally keeps the n3xn shell identity and never impersonates the
 * embedded document's origin. Cross-origin title/favicon access is unavailable.
 */
const DEFAULT_ALLOW = [
  "accelerometer", "autoplay", "clipboard-read", "clipboard-write",
  "encrypted-media", "fullscreen", "gamepad", "picture-in-picture"
].join("; ");

export function createVfsFrame({
  src,
  title = "n3xn VFS preview",
  allow = DEFAULT_ALLOW,
  referrerPolicy = "strict-origin-when-cross-origin",
  allowFullscreen = true,
  loading = "eager",
  className = "preview-iframe",
} = {}) {
  if (!src) throw new TypeError("A frame src is required");
  const frame = document.createElement("iframe");
  frame.className = className;
  frame.title = String(title);
  frame.src = String(src);
  frame.referrerPolicy = referrerPolicy;
  frame.loading = loading;
  frame.allow = allow;
  if (allowFullscreen) frame.allowFullscreen = true;
  frame.setAttribute("allowtransparency", "true");
  frame.addEventListener("error", () => {
    frame.dataset.n3xnFrameState = "error";
  });
  frame.addEventListener("load", () => {
    frame.dataset.n3xnFrameState = "loaded";
  });
  return frame;
}

/** Safely read metadata only when the frame is same-origin and accessible. */
export function readSameOriginFrameMetadata(frame) {
  try {
    const doc = frame?.contentDocument;
    if (!doc) return { accessible: false, title: null, favicon: null };
    const icon = doc.querySelector('link[rel~="icon"],link[rel="shortcut icon"]');
    let favicon = null;
    if (icon) {
      try { favicon = new URL(icon.getAttribute("href") || icon.href, frame.contentWindow.location.href).href; }
      catch {}
    }
    return { accessible: true, title: doc.title || null, favicon };
  } catch {
    return { accessible: false, title: null, favicon: null };
  }
}
