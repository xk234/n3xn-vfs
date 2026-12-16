/* n3xn VFS v4.0.63-beta — Eruda diagnostics inside the JS Paint frame. */
(() => {
  "use strict";
  if (window.__n3xnJSPaintErudaBoot) return;
  window.__n3xnJSPaintErudaBoot = true;

  const pending = [];
  const report = (level, ...args) => {
    try {
      const tool = window.eruda?._isInit === true ? window.eruda.get?.("console") : null;
      if (tool && typeof tool[level] === "function") tool[level](...args);
      else {
        pending.push({ level, args });
        (console[level] || console.log).apply(console, ["[XK Paint]", ...args]);
      }
    } catch (_) {}
  };

  window.addEventListener("error", (event) => {
    if (event.target && event.target !== window) {
      report("error", "Resource failed to load:", event.target.src || event.target.href || event.target.outerHTML || event.target.nodeName);
      return;
    }
    report("error", event.error || event.message || "Unknown runtime error", event.filename, event.lineno, event.colno);
  }, true);
  window.addEventListener("unhandledrejection", (event) => {
    report("error", "Unhandled promise rejection:", event.reason);
  });
  window.addEventListener("securitypolicyviolation", (event) => {
    report("warn", "Content Security Policy:", event.violatedDirective, event.blockedURI, event.sourceFile, event.lineNumber);
  });

  function initialize() {
    if (!window.eruda) {
      console.error("[XK Paint] Eruda bundle did not load from ../eruda/eruda.js");
      return;
    }
    try {
      if (window.eruda._isInit !== true) {
        window.eruda.init({
          tool: ["console", "elements", "network", "resources", "sources", "info", "snippets"],
          useShadowDom: true,
          autoScale: true,
          defaults: { theme: "AMOLED", transparency: 0.86, displaySize: 46 }
        });
      }
      if (window.eruda._isInit !== true) throw new Error("Eruda init() did not complete.");
      const consoleTool = window.eruda.get("console");
      if (consoleTool?.config?.set) {
        for (const [key, value] of Object.entries({
          asyncRender: true,
          jsExecution: true,
          catchGlobalErr: true,
          overrideConsole: true,
          displayIfErr: true,
          displayExtraInfo: true,
          displayUnenumerable: true,
          displayGetterVal: true,
          lazyEvaluation: true,
          maxLogNum: "infinite"
        })) consoleTool.config.set(key, value);
      }
      const root = window.eruda._$el?.get?.(0);
      const styleRoot = root?.shadowRoot || root;
      if (styleRoot && !styleRoot.querySelector("[data-n3xn-jspaint-eruda-theme]")) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = new URL("../eruda/n3xn-eruda.css", document.baseURI).href;
        link.dataset.n3xnJspaintErudaTheme = "1";
        styleRoot.appendChild(link);
      }
      window.__n3xnJSPaintErudaReady = true;
      import("../../js/dexx-eruda-tab.js").then(({installDexXErudaTab})=>installDexXErudaTab(window,document)).catch(error=>console.warn("[DexX Eruda] Shared tab failed:",error));
      import("../../js/f5-bridge.js").then(({installN3xnF5})=>installN3xnF5(window,document)).catch(error=>console.warn("[n3xn F5] Could not initialize:",error));
      const consoleTool = window.eruda.get?.("console");
      for (const entry of pending.splice(0)) {
        try { (consoleTool?.[entry.level] || consoleTool?.log)?.apply(consoleTool, entry.args); } catch (_) {}
      }
      report("info", "XK Paint DevTools ready · n3xn CRT theme");
      // Keep the panel closed initially; Eruda's floating entry button opens it.
    } catch (error) {
      console.error("[XK Paint] Eruda initialization failed:", error);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})();
