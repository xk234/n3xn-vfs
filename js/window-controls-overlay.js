/**
 * Native Window Controls Overlay support for installed n3xn PWA windows.
 * No document rewriting, popup wrapper, or iframe is involved.
 */
const overlay = navigator.windowControlsOverlay;

function syncWindowControlsOverlay() {
  const visible = !!overlay?.visible;
  const rect = visible ? overlay.getTitlebarAreaRect() : null;
  const root = document.documentElement;
  root.dataset.n3xnWindowControlsOverlay = visible ? "visible" : "hidden";
  if (rect) {
    root.style.setProperty("--n3xn-titlebar-x", rect.x + "px");
    root.style.setProperty("--n3xn-titlebar-y", rect.y + "px");
    root.style.setProperty("--n3xn-titlebar-width", rect.width + "px");
    root.style.setProperty("--n3xn-titlebar-height", rect.height + "px");
  } else {
    for (const name of ["--n3xn-titlebar-x", "--n3xn-titlebar-y", "--n3xn-titlebar-width", "--n3xn-titlebar-height"]) {
      root.style.removeProperty(name);
    }
  }
  window.__N3XN_WINDOW_CONTROLS_OVERLAY = Object.freeze({
    supported: !!overlay,
    visible,
    rect: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null
  });
}

if (overlay) {
  overlay.addEventListener("geometrychange", syncWindowControlsOverlay);
  window.addEventListener("pageshow", syncWindowControlsOverlay);
}
syncWindowControlsOverlay();
