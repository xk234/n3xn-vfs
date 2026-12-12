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
  const cloakedFrameContext = (() => {
    try {
      return new URLSearchParams(location.search).get("n3xnCloaked") === "1" ||
        !!window.frameElement?.hasAttribute("data-n3xn-cloaked-frame");
    } catch (_) { return false; }
  })();
  const cloakedSandbox = "allow-downloads allow-forms allow-modals allow-orientation-lock allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-presentation allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation allow-top-navigation-by-user-activation allow-top-navigation-to-custom-protocols";
  const cloakedAllow = "accelerometer *; autoplay *; camera *; clipboard-read *; clipboard-write *; display-capture *; encrypted-media *; fullscreen *; gamepad *; geolocation *; gyroscope *; magnetometer *; microphone *; midi *; payment *; picture-in-picture *; publickey-credentials-get *; screen-wake-lock *; serial *; usb *; web-share *; xr-spatial-tracking *";
  if (cloakedFrameContext) {
    const applyCloakedPolicy = () => {
      for (const frame of Array.from(document.querySelectorAll("iframe"))) {
        frame.setAttribute("data-n3xn-cloaked-frame", "1");
        frame.setAttribute("sandbox", cloakedSandbox);
        frame.setAttribute("allow", cloakedAllow);
        frame.setAttribute("allowfullscreen", "");
      }
    };
    applyCloakedPolicy();
    if (document.documentElement && typeof MutationObserver !== "undefined") {
      new MutationObserver(applyCloakedPolicy).observe(document.documentElement, { childList: true, subtree: true });
    }
  }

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
  const cloakedFrameAttr = cloakedFrameContext ? ' data-n3xn-cloaked-frame="1"' : "";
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
#site-settings-toggle,.dexx-floating-button{position:fixed;z-index:2147483647;display:flex;align-items:center;justify-content:center;gap:7px;min-height:38px;padding:0 13px;border:1px solid rgba(255,255,255,.2);border-radius:12px;background:rgba(12,17,27,.78);color:#fff;font:600 13px system-ui,sans-serif;letter-spacing:.01em;box-shadow:0 4px 18px #0006;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);cursor:pointer;opacity:.84;transition:opacity .15s,transform .15s}
#site-settings-toggle{top:max(10px,env(safe-area-inset-top));left:max(104px,calc(env(safe-area-inset-left) + 104px))}
#site-settings-toggle[hidden]{display:none}
.site-settings-menu:not(.floating-open){left:14px;top:58px;right:auto;bottom:auto}
.dexx-floating-button{width:auto;height:38px;min-width:42px;right:16px;bottom:16px;top:auto;left:auto;padding:0 12px;border-color:rgba(39,216,232,.38);background:rgba(12,17,27,.82);color:#8ff5ff}
.dexx-floating-button:hover,.dexx-floating-button:focus-visible{opacity:1;transform:translateY(1px);outline:2px solid #27d8e8;outline-offset:2px}
.dexx-floating-button.dock-bottom-right{right:16px;bottom:16px;left:auto;top:auto}
.dexx-floating-button.dock-bottom-left{left:16px;bottom:16px;right:auto;top:auto}
.dexx-floating-button.dock-left{left:12px;top:50%;right:auto;bottom:auto;transform:translateY(-50%)}
.dexx-floating-button.dock-right{right:12px;top:50%;left:auto;bottom:auto;transform:translateY(-50%)}
.dexx-floating-button.dock-top-right{right:16px;top:62px;left:auto;bottom:auto}
.dexx-floating-button.dock-top-left{left:16px;top:62px;right:auto;bottom:auto}
.dexx-floating-button[hidden]{display:none}
.site-settings-menu{position:fixed;z-index:2147483646;right:14px;bottom:66px;width:min(370px,calc(100vw - 24px));max-height:min(78vh,720px);overflow:auto;padding:14px;border:1px solid #38516f;border-radius:12px;background:rgba(8,15,26,.98);box-shadow:0 18px 55px #000c;backdrop-filter:blur(18px);color:#e7edf7;font:12px system-ui,sans-serif}
.site-settings-menu[hidden]{display:none}
.site-settings-menu.floating-open.anchor-bottom-left{left:14px;right:auto;bottom:66px;top:auto}
.site-settings-menu.floating-open.anchor-bottom-right{right:14px;left:auto;bottom:66px;top:auto}
.site-settings-menu.floating-open.anchor-left{left:66px;right:auto;top:50%;bottom:auto;transform:translateY(-50%)}
.site-settings-menu.floating-open.anchor-right{right:66px;left:auto;top:50%;bottom:auto;transform:translateY(-50%)}
.site-settings-menu.floating-open.anchor-top-right{right:14px;left:auto;top:108px;bottom:auto}
.site-settings-menu.floating-open.anchor-top-left{left:14px;right:auto;top:108px;bottom:auto}
.site-settings-menu.floating-open.anchor-hidden{right:14px;left:auto;bottom:14px;top:auto}
.site-settings-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px solid #283b55;color:#eef5ff}
.site-settings-head span{font:9px ui-monospace,monospace;letter-spacing:.12em;color:#65dbe8}
.site-settings-menu .site-field{display:grid;gap:5px;margin:10px 0;color:#c7d6e9;font-size:11px}
.site-settings-menu .site-field>span{display:flex;justify-content:space-between;gap:8px}
.site-settings-menu .site-field output{color:#8dbdff;font:10px ui-monospace,monospace}
.site-settings-menu select{width:100%;min-width:0;border:1px solid #344a66;border-radius:7px;background:#101c2c;color:#eef5ff;padding:8px;font:11px system-ui}
.site-settings-menu input[type=range]{width:100%;accent-color:#58a8ff}
.site-settings-menu .site-check{display:flex;align-items:flex-start;gap:8px;margin:10px 0;color:#c7d6e9;font-size:11px;line-height:1.4}
.site-settings-menu .site-check input{margin:1px 0 0;accent-color:#58a8ff}
.site-settings-menu .site-cloak{width:100%;margin:7px 0;padding:9px;border:1px solid #44648a;border-radius:8px;background:#172b44;color:#eaf3ff;text-align:left;cursor:pointer}
.site-settings-actions{display:flex;gap:8px;margin-top:12px}
.site-settings-actions button{flex:1;padding:9px 8px;border:1px solid #405a7b;border-radius:8px;background:#172943;color:#eef5ff;font-size:11px;cursor:pointer}
.site-settings-actions button.primary{background:#2458a3;border-color:#3977ca}
.site-settings-actions button:disabled{opacity:.5;cursor:default}
.site-settings-note{margin:10px 2px 2px;color:#8397b0;font-size:10px;line-height:1.45}
.dexx-window-hud{position:fixed;z-index:2147483645;left:12px;bottom:12px;max-width:min(560px,calc(100% - 24px));max-height:42%;overflow:auto;padding:9px 12px;border:1px solid #5b718c66;border-radius:9px;background:#07101bd9;color:#d9e8fa;box-shadow:0 8px 28px #0008;backdrop-filter:blur(12px);pointer-events:none;font:10px/1.45 ui-monospace,monospace}
.dexx-window-hud[hidden]{display:none}
.dexx-window-hud.dock-top{top:12px;bottom:auto}
.dexx-window-hud.dock-bottom{bottom:12px;top:auto}
.dexx-window-hud.dock-left{left:12px;right:auto;top:12px;bottom:12px;max-width:min(340px,42%);max-height:none}
.dexx-window-hud.dock-right{left:auto;right:12px;top:12px;bottom:12px;max-width:min(340px,42%);max-height:none}
.dexx-window-hud.dock-hidden{display:none}
@media(max-width:600px){.site-settings-menu{right:8px;bottom:62px;width:calc(100vw - 16px);max-height:calc(100dvh - 80px)}.dexx-window-hud.dock-left,.dexx-window-hud.dock-right{max-width:calc(100% - 24px);max-height:38%;top:auto;bottom:12px}.dexx-window-hud.dock-right{left:auto}}</style>
</head>
<body>
<button id="site-settings-toggle" type="button" aria-label="Open Site Settings" title="Site Settings · This page only" aria-haspopup="true" aria-expanded="false" aria-controls="site-settings-menu" hidden>D</button>
<button id="dexx-floating-button" class="dexx-floating-button dock-bottom-right" type="button" aria-label="Open Site Settings" title="Site Settings · This page only">D</button>
<section id="site-settings-menu" class="site-settings-menu" aria-label="Settings for this page" hidden><div class="site-settings-head"><strong id="site-settings-title">Site Settings</strong><span>THIS WINDOW ONLY</span></div></section>
<div id="dexx-window-hud" class="dexx-window-hud" hidden></div>
<iframe id="n3xn-proxy-page" title="${escapeAttr(initialTitle)}"${cloakedFrameAttr} src="${escapeAttr(new URL(targetUrl, shellOrigin).href)}" referrerpolicy="no-referrer" loading="eager" sandbox="allow-downloads allow-forms allow-modals allow-orientation-lock allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-presentation allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation allow-top-navigation-by-user-activation allow-top-navigation-to-custom-protocols" allow="accelerometer *; autoplay *; camera *; clipboard-read *; clipboard-write *; display-capture *; encrypted-media *; fullscreen *; gamepad *; geolocation *; gyroscope *; magnetometer *; microphone *; midi *; payment *; picture-in-picture *; publickey-credentials-get *; screen-wake-lock *; serial *; usb *; web-share *; xr-spatial-tracking *" allowfullscreen></iframe>
<script src="${escapeAttr(shellAsset("/js/proxy-page-shell-controller.js?v=dexx-popout-controls-23"))}" data-n3xn-proxy-shell-controller="1"${nonceAttr}></script>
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