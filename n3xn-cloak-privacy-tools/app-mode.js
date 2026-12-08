/**
 * App-window detection based on browser-reported display mode.
 * Query-string flags are intentionally not treated as proof of installation.
 */
const MODES = ["standalone", "minimal-ui", "fullscreen", "window-controls-overlay", "browser"];

function matches(mode) {
  try { return !!globalThis.matchMedia?.("(display-mode: " + mode + ")").matches; }
  catch { return false; }
}

export function getAppMode() {
  const matched = MODES.filter((mode) => matches(mode));
  const legacyStandalone = navigator.standalone === true; // iOS Safari
  const displayMode = matched.find((mode) => mode !== "browser") ||
    (legacyStandalone ? "standalone" : "browser");
  return Object.freeze({
    displayMode,
    standalone: displayMode === "standalone" || legacyStandalone,
    installedLike: displayMode !== "browser" || legacyStandalone,
    legacyStandalone,
    fullscreen: displayMode === "fullscreen" || !!document.fullscreenElement,
    windowControlsOverlay: matches("window-controls-overlay"),
    hasDocumentFullscreen: !!document.fullscreenElement,
    source: legacyStandalone && !matched.length ? "navigator.standalone" :
      matched.length ? "display-mode media query" : "browser fallback",
  });
}

export function watchAppMode(callback) {
  if (typeof callback !== "function") throw new TypeError("callback must be a function");
  const queries = MODES.map((mode) => {
    try { return matchMedia("(display-mode: " + mode + ")"); } catch { return null; }
  }).filter(Boolean);
  const notify = () => callback(getAppMode());
  const removers = [];
  for (const query of queries) {
    try {
      query.addEventListener?.("change", notify);
      if (!query.addEventListener) query.addListener?.(notify);
      removers.push(() => {
        query.removeEventListener?.("change", notify);
        if (!query.removeEventListener) query.removeListener?.(notify);
      });
    } catch {}
  }
  document.addEventListener("fullscreenchange", notify);
  return () => {
    removers.forEach((remove) => remove());
    document.removeEventListener("fullscreenchange", notify);
  };
}
