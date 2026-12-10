/**
 * n3xn proxy-page cloak shell.
 *
 * The service worker injects this into proxied HTML. Only the actual browser
 * tab frame (marked by Dexx / n3xn_OS) or a directly opened top-level page is
 * wrapped. The inner page is reloaded once in an unmarked child frame, so its
 * scripts and relative URLs keep their normal proxy origin without recursive
 * cloak injection. Title and favicon are mirrored back to the outer document.
 */
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (document.documentElement?.hasAttribute("data-n3xn-proxy-shell")) return;

  const bootstrapScript = document.currentScript;
  const proxyRoute = bootstrapScript?.dataset?.n3xnProxyUrl || "";
  const initialTargetUrl = bootstrapScript?.dataset?.n3xnTargetUrl || "";
  // "force" means force the cloak for a real top-level document only.
  // It must never promote an embedded third-party iframe into its own shell.
  const forceTopLevel = bootstrapScript?.dataset?.n3xnProxyForce === "1" && window.top === window;
  let isTabRoot = forceTopLevel || window.top === window;
  try {
    isTabRoot = isTabRoot || !!window.frameElement?.hasAttribute("data-n3xn-proxy-top-level");
  } catch (_) {}
  if (document.contentType !== "text/html" || !/^https?:$/.test(location.protocol)) return;

  if (!isTabRoot) {
    let insideProxyShell = false;
    try {
      insideProxyShell = window.parent !== window &&
        window.parent.document.documentElement?.getAttribute("data-n3xn-proxy-shell") === "1";
    } catch (_) {}
    if (!insideProxyShell) return;
    let lastReport = "";
    const reportRoute = () => {
      try {
        const current = location.href;
        const parsed = new URL(current);
        const isProxyRoute = parsed.origin === location.origin && /^\/(?:dexx|scramjet)\//i.test(parsed.pathname);
        const url = (!isProxyRoute && /^https?:/i.test(current)) ? current : initialTargetUrl;
        const icon = document.querySelector('link[rel~="icon"],link[rel="shortcut icon"]');
        const iconUrl = icon ? new URL(icon.getAttribute("href") || icon.href, location.href).href : "";
        const report = JSON.stringify({ url, title: document.title || "", iconUrl });
        if (report === lastReport) return;
        lastReport = report;
        window.parent.postMessage({ type: "n3xn-proxy-page-route", url, title: document.title || "", iconUrl }, "*");
      } catch (_) {}
    };
    document.addEventListener("DOMContentLoaded", reportRoute, { once: true });
    window.addEventListener("load", reportRoute, { once: true });
    window.addEventListener("popstate", reportRoute);
    window.addEventListener("hashchange", reportRoute);
    if (typeof MutationObserver !== "undefined" && document.documentElement) {
      new MutationObserver(reportRoute).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    }
    reportRoute();
    return;
  }
  let targetUrl = proxyRoute;
  if (!targetUrl) {
    try { targetUrl = window.frameElement?.getAttribute("src") || ""; } catch (_) {}
  }
  if (!targetUrl) targetUrl = location.href;
  try { targetUrl = new URL(targetUrl, location.href).href; } catch (_) { targetUrl = location.href; }
  const initialTitle = document.title || "n3xn";
  const fallbackIcon = new URL("/icons/icon-192.png", location.origin).href;
  const escapeAttr = (value) => String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
  const nonce = bootstrapScript?.nonce || "";
  const nonceAttr = nonce ? ' nonce="' + escapeAttr(nonce) + '"' : "";
  const shellOrigin = location.origin;
  const shellAsset = (path) => new URL(path, shellOrigin).href;
  const shell = `<!doctype html>
<html lang="en" data-n3xn-proxy-shell="1" data-n3xn-proxy-cloak-active="1" data-n3xn-target-url="${escapeAttr(initialTargetUrl)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeAttr(initialTitle)}</title>
<link id="n3xn-proxy-icon" rel="icon" href="${escapeAttr(fallbackIcon)}">
<script src="${escapeAttr(shellAsset("/js/penguin-eruda.js"))}" data-n3xn-runtime-devtools="1" data-n3xn-asset-base="${escapeAttr(shellOrigin + "/")}"${nonceAttr}></script>
<script src="${escapeAttr(shellAsset("/js/eruda-controls.js"))}" data-n3xn-eruda-controls="1"${nonceAttr}></script>
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}
#n3xn-proxy-page{position:fixed;inset:0;width:100%;height:100%;border:0;background:#000}
</style>
</head>
<body>
<iframe id="n3xn-proxy-page" title="${escapeAttr(initialTitle)}" src="${escapeAttr(new URL(targetUrl, shellOrigin).href)}" referrerpolicy="no-referrer" loading="eager"></iframe>
<script src="${escapeAttr(shellAsset("/js/proxy-page-shell-controller.js"))}" data-n3xn-proxy-shell-controller="1"${nonceAttr}></script>
</body>
</html>`;
  try {
    document.open();
    document.write(shell);
    document.close();
    console.info("[n3xn proxy cloak] active", { target: initialTargetUrl || targetUrl, mode: forceTopLevel ? "direct-top-level" : "marked-proxy-tab" });
  } catch (error) {
    console.warn("[n3xn proxy cloak] Could not install the page shell:", error);
  }
})();