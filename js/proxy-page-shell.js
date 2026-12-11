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
  // Top-level pages are not cloaked by default. Cloaking is opt-in per frame.
  let isTabRoot = forceTopLevel;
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
<!-- DevTools are loaded asynchronously by the shell controller after the page frame starts. -->
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}
#n3xn-proxy-page{position:fixed;inset:0;width:100%;height:100%;border:0;background:#000}
#n3xn-proxy-home,#n3xn-proxy-dexx{position:fixed;z-index:2147483647;top:max(10px,env(safe-area-inset-top));display:flex;align-items:center;gap:7px;min-height:38px;padding:0 13px;border:1px solid rgba(255,255,255,.2);border-radius:12px;background:rgba(12,17,27,.78);color:#fff;font:600 13px system-ui,sans-serif;letter-spacing:.01em;box-shadow:0 4px 18px #0006;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);cursor:pointer;opacity:.82;transition:opacity .15s,transform .15s}
#n3xn-proxy-home{left:max(10px,env(safe-area-inset-left))}
#n3xn-proxy-dexx{left:max(112px,calc(env(safe-area-inset-left) + 112px));padding:0 11px;background:rgba(17,31,48,.82);border-color:rgba(39,216,232,.35)}
#n3xn-proxy-home:hover,#n3xn-proxy-home:focus-visible,#n3xn-proxy-dexx:hover,#n3xn-proxy-dexx:focus-visible{opacity:1;transform:translateY(1px);outline:2px solid #27d8e8;outline-offset:2px}
#n3xn-proxy-home svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#n3xn-proxy-dexx .dexx-mark{display:grid;place-items:center;width:20px;height:20px;border:1px solid #27d8e8;border-radius:6px;color:#8ff5ff;font:900 12px/1 system-ui,sans-serif;text-shadow:0 0 10px #27d8e888}
</style>
</head>
<body>
<button id="n3xn-proxy-home" type="button" aria-label="Return to Dexx home" title="Home · Return to /dexx/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-7h6v7"/></svg><span>Home</span></button>
<button id="n3xn-proxy-dexx" type="button" aria-label="Open this page in Dexx" title="Dexx · Open this page in the full browser"><span class="dexx-mark" aria-hidden="true">D</span><span>Dexx</span></button>
<iframe id="n3xn-proxy-page" title="${escapeAttr(initialTitle)}" src="${escapeAttr(new URL(targetUrl, shellOrigin).href)}" referrerpolicy="no-referrer" loading="eager"></iframe>
<script src="${escapeAttr(shellAsset("/js/proxy-page-shell-controller.js?v=dexx-popout-controls-1"))}" data-n3xn-proxy-shell-controller="1"${nonceAttr}></script>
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