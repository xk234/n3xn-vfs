/**
 * Open a VFS runtime as its real top-level document.
 *
 * Deliberately does not create a wrapper document, write HTML, or use an iframe.
 * Window Controls Overlay belongs to the installed n3xn app window; browsers do
 * not let ordinary script-created popups opt themselves into that display mode.
 */
export function openN3xnRuntimeWindow(url, label = "Runtime", features) {
  if (!url) return null;
  const target = window.open(String(url), "_blank", features);
  if (!target) return null;
  try { target.focus(); } catch (_) {}
  return target;
}
