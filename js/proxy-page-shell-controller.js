/**
 * Controller for the n3xn proxied-document shell.
 * Kept external so upstream CSP policies that allow same-origin scripts do
 * not block the title/favicon/location bridge.
 */
(function () {
  "use strict";
  const layer = document.getElementById("n3xn-cloak-layer");
  const page = layer?.contentDocument?.getElementById("n3xn-nested-shell")?.contentDocument?.getElementById("n3xn-proxy-page") || layer?.contentDocument?.getElementById("n3xn-proxy-page") || document.getElementById("n3xn-proxy-page");
  const icon = document.getElementById("n3xn-proxy-icon");
  if (!page || !icon) return;

  // Mount the same per-site controls used by the Dexx browser directly in
  // this shell. The proxied document stays loaded underneath the panel.
  let windowControls = null;
  let shellTab = null;
  const settingsButton = document.getElementById("dexx-floating-button");
  const hud = document.getElementById("dexx-window-hud");
  function readIdentityOverrides() {
    try { return JSON.parse(localStorage.getItem("n3xn_dexx_identity_overrides_v1") || "{}") || {}; }
    catch (_) { return {}; }
  }
  const isAboutBlankHost = new URLSearchParams(location.search).get("aboutblank") === "1";
  function publishAboutBlankIdentity() {
    if (!isAboutBlankHost) return;
    try { window.parent.postMessage({type:"n3xn-aboutblank-cloak",title:document.title,iconUrl:icon.href},"*"); } catch (_) {}
  }
  function applyIdentity(realTitle, realIcon) {
    const identity = readIdentityOverrides();
    const prefs = shellTab && windowControls?.getSettings(shellTab);
    document.title = prefs?.titleOverride || identity.title || realTitle || "n3xn";
    if (prefs?.faviconOverride && (/^https?:/i.test(prefs.faviconOverride)||prefs.faviconOverride.startsWith("data:image/"))) icon.href = prefs.faviconOverride;
    else if (identity.favicon) icon.href = identity.favicon;
    else if (realIcon) icon.href = realIcon;
    publishAboutBlankIdentity();
  }
  const syncShellTab = (url, title) => {
    if (!shellTab) return;
    let changed = false;
    if (url && url !== shellTab.url) {
      const previousHost = (() => { try { return new URL(shellTab.url).hostname; } catch (_) { return ""; } })();
      const nextHost = (() => { try { return new URL(url).hostname; } catch (_) { return ""; } })();
      shellTab.url = url;
      shellTab.realUrl = url;
      if (previousHost !== nextHost && windowControls?.forUrl) shellTab.windowSettings = windowControls.forUrl(url);
      changed = true;
    }
    if (title && title !== shellTab.title) { shellTab.title = title; changed = true; }
    if (changed) {
      windowControls?.apply(shellTab);
      windowControls?.refresh();
    }
  };
  import("/dexx/window-controls.js?v=dexx-window-controls-10").then(({ initWindowControls }) => {
    shellTab = {
      url: document.documentElement.dataset.n3xnTargetUrl || currentTargetUrl || location.href,
      realUrl: document.documentElement.dataset.n3xnTargetUrl || currentTargetUrl || location.href,
      title: document.title || "n3xn",
      frame: { frame: page },
      windowSettings: null,
      localUrl: false,
      shellManaged: true
    };
    windowControls = initWindowControls({ getActiveTab: () => shellTab, onChange: () => applyIdentity(page.contentDocument?.title || shellTab?.title, icon.href), actions: { toggleSettings: () => (settingsButton && !settingsButton.hidden ? settingsButton : document.getElementById("site-settings-toggle"))?.click(), toggleF5: () => windowControls?.setSetting("extraInfo", !windowControls.getSettings(shellTab).extraInfo, "window"), reload: () => { try { page.contentWindow.location.reload(); } catch (_) {} } } });
    shellTab.windowSettings = windowControls.forUrl(shellTab.url);
    windowControls.apply(shellTab);
    settingsButton?.setAttribute("aria-label", "Open Site Settings");
    settingsButton?.setAttribute("title", "Global / This Window settings");
    page.addEventListener("load", () => {
      syncShellTab(currentTargetUrl || shellTab.url, page.contentDocument?.title || document.title);
    });
  }).catch(error => console.warn("[n3xn proxy shell] Site Settings unavailable:", error));

  let observer = null;
  let currentTargetUrl = document.documentElement.dataset.n3xnTargetUrl || "";
  let faviconFallbackAttempted = false, faviconFallbackHost = "";

  async function decodeProxyRoute(href) {
    try {
      const parsed = new URL(href);
      if (parsed.origin !== location.origin) return "";
      const { decodePopoutTarget, getRoutePrefix } = await import("/js/offline-proxy.js?v=popout-shuffle-1");
      const configured = getRoutePrefix();
      const prefixes = [configured, "/dexx/", "/scramjet/", "/Dexx/", "/Scramjet/"].filter(Boolean);
      const prefix = prefixes.find(value => parsed.pathname.toLowerCase().startsWith(value.toLowerCase()));
      if (!prefix) return "";
      const raw = decodeURIComponent(parsed.pathname.slice(prefix.length));
      const target = decodePopoutTarget(raw);
      return /^https?:\/\//i.test(target) ? new URL(target).href : "";
    } catch (_) { return ""; }
  }
  function sync() {
    try {
      const doc = page.contentDocument;
      if (!doc) return;
      const title = doc.title || "n3xn";
      page.title = title;

      const href = page.contentWindow.location.href;
      const hintedUrl = doc.documentElement?.dataset?.n3xnTargetUrl || document.documentElement.dataset.n3xnTargetUrl || "";
      if (hintedUrl.startsWith("https://") || hintedUrl.startsWith("http://")) currentTargetUrl = hintedUrl;
      try {
        const parsed = new URL(href);
        const isProxyRoute = parsed.origin === location.origin && /^\/(?:dexx|scramjet)\//i.test(parsed.pathname);
        if (!isProxyRoute && /^https?:/i.test(href)) currentTargetUrl = href;
        else if (isProxyRoute) decodeProxyRoute(href).then(decoded => {
          if (decoded && decoded !== currentTargetUrl) {
            currentTargetUrl = decoded;
            document.documentElement.dataset.n3xnTargetUrl = decoded;
            syncShellTab(decoded, title);
            try { window.parent.postMessage({type:"n3xn-proxy-page-chrome",title,url:decoded},"*"); } catch (_) {}
          }
        });
      } catch (_) {}
      document.documentElement.dataset.n3xnTargetUrl = currentTargetUrl || "";
      syncShellTab(currentTargetUrl, title);

      let currentHost = ""; try { currentHost = new URL(currentTargetUrl).hostname; } catch (_) {}
      if (currentHost && currentHost !== faviconFallbackHost) { faviconFallbackHost = currentHost; faviconFallbackAttempted = false; }
      const link = doc.querySelector('link[rel~="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]');
      let realIcon = "";
      if (link) {
        try {
          const base = currentTargetUrl || page.contentWindow.location.href;
          const iconHref = new URL(link.getAttribute("href") || link.href, base);
          if (["https:", "http:", "data:", "blob:"].includes(iconHref.protocol)) realIcon = iconHref.href;
        } catch (_) {}
      } else if (currentTargetUrl && !faviconFallbackAttempted) {
        faviconFallbackAttempted = true;
        try { realIcon = new URL("/favicon.ico", currentTargetUrl).href; } catch (_) {}
        icon.onerror = () => {
          if (readIdentityOverrides().favicon || !currentTargetUrl) return;
          try { const host = new URL(currentTargetUrl).hostname; icon.href = "https://www.google.com/s2/favicons?domain=" + encodeURIComponent(host) + "&sz=64"; } catch (_) {}
        };
      }
      applyIdentity(title, realIcon || icon.href);
      icon.onerror = () => {
        if (readIdentityOverrides().favicon || !currentTargetUrl || icon.href.includes("google.com/s2/favicons")) return;
        try { const host = new URL(currentTargetUrl).hostname; icon.href = "https://www.google.com/s2/favicons?domain=" + encodeURIComponent(host) + "&sz=64"; } catch (_) {}
      };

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
    if (event.source === window.parent && event.origin === location.origin && event.data?.type === "N3XN_DEXX_WINDOW_PREFS" && event.data.settings && typeof event.data.settings === "object") {
      if (shellTab) { shellTab.windowSettings = {...event.data.settings}; windowControls?.apply(shellTab); applyIdentity(page.contentDocument?.title || shellTab.title, icon.href); }
      return;
    }
    if (event.source !== page.contentWindow || event.data?.type !== "n3xn-proxy-page-route") return;
    const data = event.data;
    if (data.url) currentTargetUrl = data.url;
    if (data.title || data.iconUrl) applyIdentity(data.title || document.title, data.iconUrl || icon.href);
    document.documentElement.dataset.n3xnTargetUrl = currentTargetUrl || "";
    syncShellTab(currentTargetUrl, document.title);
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
  try { page.contentWindow.addEventListener("hashchange", sync); page.contentWindow.addEventListener("popstate", sync); } catch (_) {}
  window.setInterval(sync, 900);
  sync();

  // DevTools are optional diagnostics, not a prerequisite for displaying the
  // proxied page. Load Eruda after the iframe has started, without parser
  // blocking or delaying the page's first render.
  function loadShellScript(path, marker, extraAttributes = {}) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector("script[" + marker + "]");
      if (existing) {
        if (existing.dataset.loaded === "1") return resolve();
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", reject, { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = new URL(path, location.origin).href;
      script.async = true;
      script.setAttribute(marker, "1");
      Object.entries(extraAttributes).forEach(([name, value]) => script.setAttribute(name, value));
      script.addEventListener("load", () => {
        script.dataset.loaded = "1";
        resolve();
      }, { once: true });
      script.addEventListener("error", () => reject(new Error("Could not load " + path)), { once: true });
      document.head.appendChild(script);
    });
  }

  const loadDevtools = () => {
    loadShellScript("/js/penguin-eruda.js", "data-n3xn-shell-eruda", {
      "data-n3xn-asset-base": location.origin + "/"
    }).then(() => loadShellScript("/js/eruda-controls.js", "data-n3xn-shell-eruda-controls"))
      .catch(error => console.warn("[n3xn proxy shell] DevTools unavailable; page remains active:", error));
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(loadDevtools, { timeout: 1800 });
  } else {
    setTimeout(loadDevtools, 350);
  }
})();