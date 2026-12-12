/**
 * Controller for the n3xn proxied-document shell.
 * Kept external so upstream CSP policies that allow same-origin scripts do
 * not block the title/favicon/location bridge.
 */
(function () {
  "use strict";
  const layer = document.getElementById("n3xn-cloak-layer");
  const icon = document.getElementById("n3xn-proxy-icon");
  if (!icon) return;
  // Popouts can now contain srcdoc/about:blank wrappers before the actual
  // proxy shell. Resolve the live proxy page recursively instead of assuming
  // a fixed frame depth or racing the first iframe load.
  function findProxyPage(root=document,depth=0,seen=new Set()) {
    if(!root||depth>32)return null;
    try {
      const direct=root.getElementById("n3xn-proxy-page");
      if(direct)return direct;
      for(const frame of root.querySelectorAll("iframe,frame")) {
        try {
          const doc=frame.contentDocument;
          if(doc&&!seen.has(doc)){seen.add(doc);const found=findProxyPage(doc,depth+1,seen);if(found)return found;}
        } catch(_) {}
      }
    } catch(_) {}
    return null;
  }
  const page = findProxyPage();
  if (!page) {
    if (!window.__n3xnProxyControllerRetrying) {
      window.__n3xnProxyControllerRetrying = true;
      let attempts = 0;
      const retry = () => {
        const found = findProxyPage();
        if (found) {
          window.__n3xnProxyControllerRetrying = false;
          const script = document.createElement("script");
          script.src = new URL("/js/proxy-page-shell-controller.js?v=dexx-popout-controls-20", location.origin).href;
          script.dataset.n3xnProxyControllerRetry = "1";
          (document.head || document.documentElement).appendChild(script);
        } else if (++attempts < 60) {
          setTimeout(retry, 150);
        } else {
          window.__n3xnProxyControllerRetrying = false;
          console.warn("[n3xn proxy shell] Proxy page did not become accessible; controller retry stopped.");
        }
      };
      setTimeout(retry, 120);
    }
    return;
  }
  window.__n3xnProxyControllerRetrying = false;

  // Mount the same per-site controls used by the Dexx browser directly in
  // this shell. The proxied document stays loaded underneath the panel.
  let windowControls = null;
  let shellTab = null;
  const settingsButton = document.getElementById("dexx-floating-button");
  const hud = document.getElementById("dexx-window-hud");
  // Explicit click fallback: the controls module also binds this button, but
  // this keeps it actionable if its drag initializer is unavailable.
  settingsButton?.addEventListener("click",event=>{
    event.preventDefault();
    event.stopImmediatePropagation();
    const menu=document.getElementById("site-settings-menu");
    if(!menu)return;
    menu.hidden=!menu.hidden;
    menu.classList.toggle("floating-open",!menu.hidden);
    settingsButton.setAttribute("aria-expanded",String(!menu.hidden));
    if(!menu.hidden)windowControls?.refresh?.();
  },{capture:true});
  function readIdentityOverrides() {
    try { return JSON.parse(localStorage.getItem("n3xn_dexx_identity_overrides_v1") || "{}") || {}; }
    catch (_) { return {}; }
  }
  const shellParams = new URLSearchParams(location.search);
  const injectedCloakConfig = window.__N3XN_CLOAK_CONFIG && typeof window.__N3XN_CLOAK_CONFIG === "object" ? window.__N3XN_CLOAK_CONFIG : {};
  const isAboutBlankHost = shellParams.get("aboutblank") === "1" || injectedCloakConfig.aboutblank === true;
  const pinId = document.documentElement.dataset.n3xnPinId || shellParams.get("pinId") || String(injectedCloakConfig.pinId || "");
  let activePin = null;
  try { activePin = (JSON.parse(localStorage.getItem("n3xn_dexx_quick_pins_v1") || "[]") || []).find(item => item && item.id === pinId) || null; } catch (_) {}
  function publishAboutBlankIdentity() {
    if (!isAboutBlankHost) return;
    try { window.parent.postMessage({type:"n3xn-aboutblank-cloak",title:document.title,iconUrl:icon.href},"*"); } catch (_) {}
  }
  function applyIdentity(realTitle, realIcon) {
    const identity = readIdentityOverrides();
    const prefs = shellTab && windowControls?.getSettings(shellTab);
    document.title = activePin?.title || prefs?.titleOverride || identity.title || realTitle || "n3xn";
    if (activePin?.favicon && (/^https?:/i.test(activePin.favicon)||activePin.favicon.startsWith("data:image/"))) icon.href = activePin.favicon;
    else if (prefs?.faviconOverride && (/^https?:/i.test(prefs.faviconOverride)||prefs.faviconOverride.startsWith("data:image/"))) icon.href = prefs.faviconOverride;
    else if (identity.favicon) icon.href = identity.favicon;
    else if (realIcon) icon.href = realIcon;
    publishAboutBlankIdentity();
  }
  function applyPinUserScript() {
    if (!activePin?.userScriptEnabled || !activePin.userScript) return;
    try {
      const doc = page.contentDocument;
      if (!doc?.documentElement || doc.documentElement.dataset.n3xnPinScriptId === activePin.id) return;
      const script = doc.createElement("script");
      script.dataset.n3xnPinUserscript = activePin.id;
      const nonce = doc.querySelector("script[nonce]")?.nonce || "";
      if (nonce) script.nonce = nonce;
      script.textContent = String(activePin.userScript);
      (doc.head || doc.documentElement).append(script);
      doc.documentElement.dataset.n3xnPinScriptId = activePin.id;
    } catch (_) {}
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
  import("/dexx/window-controls.js?v=dexx-window-controls-12").then(({ initWindowControls }) => {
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
      applyPinUserScript();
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

  page.addEventListener("load", () => { sync(); applyPinUserScript(); });
  try { page.contentWindow.addEventListener("hashchange", sync); page.contentWindow.addEventListener("popstate", sync); } catch (_) {}
  window.setInterval(sync, 900);
  sync();

  // Install Eruda in the actual proxied page, not in this wrapper document.
  // This makes its entry button and inspected DOM belong to the page users see.
  function loadFrameScript(doc,path,marker,attributes={}) {
    return new Promise((resolve,reject)=>{
      if(!doc?.documentElement)return reject(new Error("proxied document is not ready"));
      const existing=doc.querySelector("script["+marker+"]");
      if(existing && (existing.dataset.loaded==="1" || (marker==="data-n3xn-runtime-devtools" && doc.defaultView?.eruda))) return resolve();
      if(existing) existing.remove();
      const script=doc.createElement("script");
      script.src=new URL(path,location.origin).href;
      script.async=false;
      script.setAttribute(marker,"1");
      Object.entries(attributes).forEach(([name,value])=>script.setAttribute(name,value));
      script.addEventListener("load",()=>{script.dataset.loaded="1";resolve();},{once:true});
      script.addEventListener("error",()=>reject(new Error("Could not load "+path+" into proxied page")), {once:true});
      (doc.head||doc.documentElement).appendChild(script);
    });
  }
  let devtoolsLoading=false;
  const loadDevtools=()=>{
    if(devtoolsLoading)return;
    let targetDoc;
    try{targetDoc=page.contentDocument;}catch(_){return;}
    if(!targetDoc?.documentElement)return;
    devtoolsLoading=true;
    loadFrameScript(targetDoc,"/js/penguin-eruda.js","data-n3xn-runtime-devtools",{
      "data-n3xn-asset-base":location.origin+"/"
    }).then(()=>loadFrameScript(targetDoc,"/js/eruda-controls.js","data-n3xn-eruda-controls"))
      .then(()=>new Promise((resolve,reject)=>{
        const started=Date.now();
        const check=()=>{
          const win=targetDoc.defaultView;
          if(win?.eruda && (win.__penguinErudaReady || win.__n3xnErudaReady || win.__n3xnErudaInitialized))return resolve();
          if(Date.now()-started>10000)return reject(new Error("Eruda did not finish initialization within 10 seconds"));
          setTimeout(check,100);
        };
        check();
      })).then(()=>console.info("[n3xn proxy shell] Eruda installed in the proxied page."))
      .catch(error=>console.warn("[n3xn proxy shell] Eruda unavailable; page remains active:",error))
      .finally(()=>{devtoolsLoading=false;});
  };
  page.addEventListener("load",()=>setTimeout(loadDevtools,80));
  if(typeof requestIdleCallback==="function")requestIdleCallback(loadDevtools,{timeout:1200});
  else setTimeout(loadDevtools,300);
})();