/**
 * Controller for the n3xn proxied-document shell.
 * Kept external so upstream CSP policies that allow same-origin scripts do
 * not block the title/favicon/location bridge.
 */
(function () {
  "use strict";
  const page = document.getElementById("n3xn-proxy-page");
  const icon = document.getElementById("n3xn-proxy-icon");
  if (!page || !icon) return;

  let observer = null;
  let currentTargetUrl = document.documentElement.dataset.n3xnTargetUrl || "";

  function sync() {
    try {
      const doc = page.contentDocument;
      if (!doc) return;
      const title = doc.title || "n3xn";
      document.title = title;
      page.title = title;

      const href = page.contentWindow.location.href;
      try {
        const parsed = new URL(href);
        const isProxyRoute = parsed.origin === location.origin && /^\/(?:dexx|scramjet)\//i.test(parsed.pathname);
        if (!isProxyRoute && /^https?:/i.test(href)) currentTargetUrl = href;
      } catch (_) {}
      document.documentElement.dataset.n3xnTargetUrl = currentTargetUrl || "";

      const link = doc.querySelector('link[rel~="icon"],link[rel="shortcut icon"]');
      if (link) {
        const iconHref = new URL(link.getAttribute("href") || link.href, page.contentWindow.location.href);
        if (["https:", "http:", "data:", "blob:"].includes(iconHref.protocol)) icon.href = iconHref.href;
      }

      if (observer) observer.disconnect();
      if (doc.documentElement && typeof MutationObserver !== "undefined") {
        observer = new MutationObserver(sync);
        observer.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
      }
      try {
        window.parent.postMessage({
          type: "n3xn-proxy-page-chrome",
          title,
          iconUrl: icon.href,
          url: currentTargetUrl
        }, "*");
      } catch (_) {}
    } catch (_) {}
  }

  window.addEventListener("message", event => {
    if (event.source !== page.contentWindow || event.data?.type !== "n3xn-proxy-page-route") return;
    const data = event.data;
    if (data.url) currentTargetUrl = data.url;
    if (data.title) document.title = data.title;
    if (data.iconUrl && /^(https?:|data:|blob:)/i.test(data.iconUrl)) icon.href = data.iconUrl;
    document.documentElement.dataset.n3xnTargetUrl = currentTargetUrl || "";
    try {
      window.parent.postMessage({
        type: "n3xn-proxy-page-chrome",
        title: document.title,
        iconUrl: icon.href,
        url: currentTargetUrl
      }, "*");
    } catch (_) {}
  });

  page.addEventListener("load", sync);
  sync();
})();