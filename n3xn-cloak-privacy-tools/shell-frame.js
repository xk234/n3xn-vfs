/**
 * Reusable unrestricted same-origin frame helper for n3xn VFS previews.
 * No sandbox attribute is applied: sandbox restrictions are fully disabled.
 * Blob URLs created by the VFS inherit the beta.xkvf.pages.dev origin and can
 * use that origin's IDB, OPFS, localStorage and sessionStorage.
 */
const DEFAULT_ALLOW = [
  "accelerometer", "ambient-light-sensor", "autoplay", "battery", "bluetooth",
  "camera", "clipboard-read", "clipboard-write", "display-capture",
  "encrypted-media", "fullscreen", "gamepad", "geolocation", "gyroscope",
  "hid", "idle-detection", "magnetometer", "microphone", "midi", "payment",
  "picture-in-picture", "publickey-credentials-get", "screen-wake-lock",
  "serial", "usb", "web-share", "xr-spatial-tracking"
].map((feature) => feature + " *").join("; ");

export function createVfsFrame({
  src,
  title = "n3xn VFS preview",
  allow = DEFAULT_ALLOW,
  referrerPolicy = "no-referrer",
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
  // Deliberately do not set the sandbox attribute. A sandbox, even with many
  // allow-* tokens, can break games, storage access, popups and navigation.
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
