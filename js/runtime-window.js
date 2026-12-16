/**
 * Open a VFS runtime in a same-origin shell with one unrestricted iframe.
 *
 * Both the shell Blob and the target Blob are created by the beta.xkvf.pages.dev
 * document. Blob URLs inherit their creator's origin, so the frame retains
 * same-origin access to IDB, OPFS, localStorage and sessionStorage.
 *
 * No sandbox attribute is intentional: it means no sandbox restrictions.
 * The iframe source is never rewritten by this window shell.
 */
const FRAME_ALLOW = [
  "accelerometer", "ambient-light-sensor", "autoplay", "battery", "bluetooth",
  "camera", "clipboard-read", "clipboard-write", "display-capture",
  "encrypted-media", "fullscreen", "gamepad", "geolocation", "gyroscope",
  "hid", "idle-detection", "magnetometer", "microphone", "midi", "payment",
  "picture-in-picture", "publickey-credentials-get", "screen-wake-lock",
  "serial", "usb", "web-share", "xr-spatial-tracking"
].map((feature) => feature + " *").join("; ");

const liveShellUrls = new Set();

function shellDocument(targetUrl, label) {
  const target = JSON.stringify(String(targetUrl));
  const fallbackTitle = JSON.stringify(String(label || "n3xn Runtime"));
  const allow = FRAME_ALLOW.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>n3xn Runtime</title>
<style>
  html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#000}
  #runtime{display:block;width:100%;height:100%;border:0;background:#000}
</style>
</head>
<body>
<iframe id="runtime" allow="${allow}" allowfullscreen referrerpolicy="no-referrer"></iframe>
<script>
(() => {
  "use strict";
  const TARGET = ${target};
  const FALLBACK = ${fallbackTitle};
  const frame = document.getElementById("runtime");
  const iconLink = document.createElement("link");
  iconLink.rel = "icon";
  iconLink.id = "runtime-favicon";
  document.head.appendChild(iconLink);

  let observer = null;
  let lastTitle = "";
  let lastIcon = "";

  function syncIdentity() {
    try {
      const child = frame.contentDocument;
      const childWindow = frame.contentWindow;
      if (!child || !childWindow || !child.documentElement) return;
      const title = child.title || FALLBACK;
      if (title !== lastTitle) {
        lastTitle = title;
        document.title = title;
      }

      const icon = child.querySelector(
        'link[rel~="icon"],link[rel="shortcut icon"]'
      );
      let href = "";
      if (icon) {
        const raw = icon.getAttribute("href") || icon.href || "";
        if (raw) href = new URL(raw, childWindow.location.href).href;
      }
      if (href !== lastIcon) {
        lastIcon = href;
        if (href) iconLink.href = href;
        else iconLink.removeAttribute("href");
      }
    } catch (_) {
      // Cross-origin documents cannot expose their metadata to the wrapper.
      // VFS-created Blob URLs are same-origin and take the readable path above.
    }
  }

  function observeChild() {
    try {
      observer?.disconnect();
      const child = frame.contentDocument;
      if (!child) return;
      observer = new MutationObserver(syncIdentity);
      observer.observe(child.documentElement || child, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["href", "rel"]
      });
      syncIdentity();
    } catch (_) {}
  }

  frame.addEventListener("load", observeChild);
  frame.addEventListener("error", () => {
    document.title = FALLBACK;
  });
  document.addEventListener("visibilitychange", syncIdentity);
  // Covers title/icon changes made through browser APIs and unusual DOM paths.
  const poll = setInterval(syncIdentity, 300);
  window.addEventListener("pagehide", () => {
    clearInterval(poll);
    observer?.disconnect();
  }, { once: true });

  window.__N3XN_RUNTIME_FRAME__ = frame;
  window.__N3XN_RUNTIME_STORAGE__ = {
    origin: location.origin,
    indexedDB: !!window.indexedDB,
    localStorage: (() => { try { return !!window.localStorage; } catch (_) { return false; } })(),
    sessionStorage: (() => { try { return !!window.sessionStorage; } catch (_) { return false; } })(),
    opfs: !!navigator.storage?.getDirectory,
    note: "The child Blob inherits this creator origin; storage is origin-scoped."
  };
  document.title = FALLBACK;
  frame.src = TARGET;
})();
</script>
</body>
</html>`;
}

/**
 * Open the wrapper instead of exposing the raw blob URL as the top-level tab.
 * The child document remains the original Blob and is not modified/injected.
 */
export function openN3xnRuntimeWindow(url, label = "Runtime", features) {
  if (!url) return null;
  const shellBlob = new Blob([shellDocument(url, label)], {
    type: "text/html;charset=UTF-8"
  });
  const shellUrl = URL.createObjectURL(shellBlob);
  liveShellUrls.add(shellUrl);

  const target = window.open(shellUrl, "_blank", features);
  if (!target) {
    URL.revokeObjectURL(shellUrl);
    liveShellUrls.delete(shellUrl);
    return null;
  }

  try { target.focus(); } catch (_) {}
  try {
    target.addEventListener("pagehide", () => {
      URL.revokeObjectURL(shellUrl);
      liveShellUrls.delete(shellUrl);
    }, { once: true });
  } catch (_) {}
  return target;
}
