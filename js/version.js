/**
 * n3xn VFS v4.0.193-beta
 */
export const VERSION = "4.0.193-beta";
export const VERSION_LABEL = "v" + VERSION;
export const CODENAME =
  "N3XN blue-red phosphor sigil · Performance Matrix · D3xX Cipher · configurable 3–9 character cover ID + JJ0R zero-width packet + sequential multi-file D3XX bundles · account themes · modular Theme Studio · OPFS-first encrypted VFS · Monaco 0.52.0 · Discord/Open Graph social previews · Monaco widget text paint recovery · bundled VS Code Seti file icons · local Monaco plugin host · read-only VFS base mapping · shared popout HTML/JS/Pyodide runtime · hardened Intelligence offline toolchain · N3XN CRT byte-rain boot · explicit Monaco tokenizer activation · Hacked Eruda visual editor · DexX Visual Editor v4.9.41 · DexX Scramjet engine with local Bare-Mux/libcurl transport · YukiOS-derived browser UI · WISP relay failover · N3XN WorkSpaces · HTML+ Studio · JSPaint integration";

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
