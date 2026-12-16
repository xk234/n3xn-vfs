/* Capture page diagnostics from the first possible moment and replay them into Eruda. */
(function installN3xnDiagnosticCapture(win) {
  if (!win || win.__n3xnDiagnosticCapture) return;
  const consoleObject = win.console;
  const methods = ["log","info","warn","error","debug","trace","dir","dirxml","table","assert","group","groupCollapsed","groupEnd","count","countReset","time","timeEnd","timeLog","clear"];
  const originals = {};
  const captureWrappers = {};
  // Keep only a small, bounded startup buffer. Console arguments can contain
  // huge DOM trees, proxied objects, or cyclic graphs; retaining them all while
  // Eruda loads can pin substantial parts of the page in memory.
  const queue = [];
  let MAX_EARLY_LOGS = 100;
  let MAX_EARLY_ARGS = 8;
  try {
    MAX_EARLY_LOGS = Math.max(50, Math.min(1000, Number(win.localStorage.getItem("n3xn_eruda_diagnostic_limit")) || 100));
    MAX_EARLY_ARGS = Math.max(4, Math.min(32, Number(win.localStorage.getItem("n3xn_eruda_diagnostic_args")) || 8));
  } catch (_) {}
  let active = true;
  const relayToParent = (level, args) => {
    try {
      if (win.parent === win) return;
      const safe = Array.from(args || []).slice(0, MAX_EARLY_ARGS).map(value => {
        if (value instanceof Error) return {name:value.name,message:value.message,stack:value.stack};
        if (value === null || ["string","number","boolean"].includes(typeof value)) return value;
        try { return JSON.parse(JSON.stringify(value)); } catch (_) { return String(value); }
      });
      win.parent.postMessage({type:"N3XN_FRAME_CONSOLE",record:{level:String(level),args:safe,frame:String(win.location.href).slice(0,2048)}},"*");
    } catch (_) {}
  };
  const push = (level, args) => {
    relayToParent(level, args);
    if (!active) return;
    try {
      const safeArgs = Array.from(args || []).slice(0, MAX_EARLY_ARGS);
      if (queue.length >= MAX_EARLY_LOGS) queue.shift();
      queue.push({ level, args: safeArgs, time: Date.now() });
    } catch (_) {}
  };
  win.addEventListener("message", event => {
    const data=event&&event.data;
    if(!data||data.type!=="N3XN_FRAME_CONSOLE"||!data.record||win.parent===win)return;
    try{win.parent.postMessage(data,"*");}catch(_){}
  });
  methods.forEach((name) => {
    try {
      const original = consoleObject[name];
      if (typeof original !== "function") return;
      originals[name] = original.bind(consoleObject);
      captureWrappers[name] = function (...args) {
        // Once Eruda has initialized, its console wrapper may sit outside
        // this early diagnostic shim. Forward through to the original console
        // instead of swallowing calls after the initial queue is flushed.
        if (!active) {
          relayToParent(name, args);
          try { return originals[name]?.apply(consoleObject, args); } catch (_) { return; }
        }
        if (name === "assert" && args[0]) return;
        push(name, name === "assert" ? args.slice(1) : args);
      };
      consoleObject[name] = captureWrappers[name];
    } catch (_) {}
  });
  const onError = (event) => {
    if (event && event.target && event.target !== win) {
      const target = event.target;
      const args = ["Resource load failed:", target.src || target.href || target.outerHTML || target.nodeName];
      if (active) push("error", args);
      else try { consoleObject.error.apply(consoleObject, args); } catch (_) {}
      return;
    }
    if (active) push("error", [event && (event.error || event.message) || "Unknown window error", event && event.filename, event && event.lineno, event && event.colno]);
    // Runtime exceptions are also captured by Eruda's catchGlobalErr hook.
  };
  const onRejection = (event) => {
    const args = ["Unhandled promise rejection:", event && event.reason];
    if (active) push("error", args);
    else try { consoleObject.error.apply(consoleObject, args); } catch (_) {}
  };
  const onCsp = (event) => {
    const args = ["Content Security Policy:", event.violatedDirective, event.blockedURI, event.sourceFile, event.lineNumber];
    if (active) push("warn", args);
    else try { consoleObject.warn.apply(consoleObject, args); } catch (_) {}
  };
  win.addEventListener("error", onError, true);
  win.addEventListener("unhandledrejection", onRejection);
  win.addEventListener("securitypolicyviolation", onCsp);
  win.__n3xnDiagnosticCapture = {
    queue,
    flush() {
      active = false;
      // Keep the lightweight wrappers installed after startup. Once active=false
      // they pass through to native console AND relay records to the parent frame.
      // Eruda can wrap these methods outside this shim without losing the relay.
      // Replay early diagnostics through the original native console methods.
      // Eruda may have wrapped console methods during init, and those wrappers
      // can briefly reject calls while their console tool is mounting.
      queue.splice(0).forEach((entry) => {
        try {
          const method = originals[entry.level] || originals.log;
          if (typeof method === "function") method.apply(consoleObject, entry.args);
        } catch (_) {}
      });
    },
    restoreToNative() {
      active = false;
      methods.forEach((name) => { try { if (originals[name] && consoleObject[name] === captureWrappers[name]) consoleObject[name] = originals[name]; } catch (_) {} });
      queue.splice(0).forEach((entry) => { try { if (originals[entry.level]) originals[entry.level].apply(consoleObject, entry.args); } catch (_) {} });
      win.removeEventListener("error", onError, true);
      win.removeEventListener("unhandledrejection", onRejection);
      win.removeEventListener("securitypolicyviolation", onCsp);
    }
  };
})(typeof window !== "undefined" ? window : null);

const N3XN_MONACO_CDN_BASE = "/monaco/min/";

function getN3xnMonacoBases(win) {
  const shellWindow = getN3xnShellWindow(win);
  const origin = shellWindow?.location?.origin || win.location.origin;
  return [new URL("/monaco/min/", origin).href];
}
function loadN3xnMonaco(win, doc) {
  if (win.monaco?.editor && win.require?.config)
    return Promise.resolve(win.__n3xnMonacoBase || N3XN_MONACO_CDN_BASE);
  if (win.__n3xnMonacoLoaderPromise) return win.__n3xnMonacoLoaderPromise;
  win.__n3xnMonacoLoaderPromise = (async () => {
    let lastError;
    for (const base of getN3xnMonacoBases(win)) {
      try {
        const shellWindow = getN3xnShellWindow(win);
        const loaderUrl = new URL("vs/loader.js", base).href;
        let response = null;
        // Prefer the pinned local package cache before using the shell fetch path.
        // This avoids Scramjet-wrapped fetch implementations and makes Sources work offline.
        try {
          const cacheStorage = shellWindow.caches || win.caches;
          const cache = await cacheStorage.open("n3xn-monaco-cdn-v9-0.52.0");
          response = await cache.match(loaderUrl);
          if (response) {
            const cachedType = (response.headers.get("content-type") || "").toLowerCase();
            const cachedSource = await response.clone().text();
            if (!response.ok || cachedType.includes("text/html") || !/requirejs|require\\s*=|define\\s*=/.test(cachedSource)) {
              await cache.delete(loaderUrl); response = null;
            }
          }
        } catch (_) {}
        if (!response) response = await shellWindow.fetch.call(shellWindow, loaderUrl, {
          mode:"cors", credentials:"omit", cache:"force-cache", redirect:"follow"
        });
        const type = (response.headers.get("content-type") || "").toLowerCase();
        if (!response.ok) throw new Error("Monaco loader HTTP " + response.status + " at " + base);
        if (type.includes("text/html")) throw new Error("Monaco loader returned HTML at " + base);
        const source = await response.text();
        if (!source || /^\s*</.test(source) || !/requirejs|require\s*=|define\s*=/.test(source))
          throw new Error("Invalid AMD loader response at " + base);

        // A blob script is rejected by many proxied pages' script-src policies
        // even when the shell can fetch the file. Execute the validated AMD
        // loader as a nonce-bearing inline classic script first; this keeps it
        // in the page's own window and avoids a blob-src requirement.
        const nonceSource = doc.querySelector("script[nonce]");
        const nonce = nonceSource?.nonce || "";
        const inlineLoader = doc.createElement("script");
        if (nonce) inlineLoader.nonce = nonce;
        inlineLoader.dataset.n3xnMonacoLoader = "inline";
        inlineLoader.textContent = source;
        (doc.head || doc.documentElement).appendChild(inlineLoader);

        // Some CSPs allow external same-origin scripts but disallow inline
        // scripts without a nonce. Retry with the verified loader URL.
        if (typeof win.require !== "function" || !win.require.config) {
          inlineLoader.remove();
          await new Promise((resolve,reject) => {
            const script = doc.createElement("script");
            if (nonce) script.nonce = nonce;
            script.async = true;
            script.src = base + "vs/loader.js";
            script.onload = resolve;
            script.onerror = () => reject(new Error("Monaco AMD loader could not execute from " + script.src));
            (doc.head || doc.documentElement).appendChild(script);
          });
        }
        if (typeof win.require !== "function" || !win.require.config)
          throw new Error("AMD loader did not expose require.config after inline and external execution");

        win.__n3xnMonacoBase = base;
        win.MonacoEnvironment = { getWorkerUrl: function() {
          const workerBase = win.__n3xnMonacoBase || base || N3XN_MONACO_CDN_BASE;
          const workerMain = new URL("vs/base/worker/workerMain.js", workerBase).href;
          const worker = "self.MonacoEnvironment={baseUrl:" + JSON.stringify(workerBase) +
            "};importScripts(" + JSON.stringify(workerMain) + ");";
          if (!win.__n3xnMonacoWorkerBootstrapUrl) {
            try { win.__n3xnMonacoWorkerBootstrapUrl = win.URL.createObjectURL(new win.Blob([worker], {type:"text/javascript"})); } catch (_) {}
          }
          return win.__n3xnMonacoWorkerBootstrapUrl || ("data:text/javascript;charset=utf-8," + encodeURIComponent(worker));
        }};
        win.require.config({paths:{vs:base + "vs"}});
        return base;
      } catch (error) {
        lastError = error;
        console.warn("[n3xn Eruda] Monaco loader execution path failed:", error);
      }
    }
    throw lastError || new Error("No Monaco loader source available");
  })().catch(error => { win.__n3xnMonacoLoaderPromise = null; throw error; });
  return win.__n3xnMonacoLoaderPromise;
}
function getN3xnShellWindow(win) {
  try { const parent = win && win.parent; if (parent && parent !== win && parent.location && parent.location.origin !== "null" && typeof parent.fetch === "function") return parent; } catch (_) {}
  return win || window;
}
const N3XN_VENDOR_BASE = (() => {
  const bootScript = document.currentScript ||
    document.querySelector('script[data-n3xn-runtime-devtools],script[src*="penguin-eruda.js"]');
  const explicitBase = bootScript?.dataset?.n3xnAssetBase ||
    bootScript?.getAttribute?.("data-n3xn-asset-base");
  if (explicitBase) {
    try { return new URL(explicitBase, location.href).href.replace(/\/?$/, "/"); } catch (_) {}
  }
  const scriptUrl = bootScript?.src || location.href;
  try { return new URL("/", scriptUrl).href; }
  catch (_) { return location.origin && location.origin !== "null" ? location.origin + "/" : ""; }
})();

/* Exact PenguinProxy Eruda customization port (xk234/PenguinProxy script.js). */
function getPenguinErudaPrefs(win) {
  const defaults = { theme: "AMOLED", transparency: 0.71, displaySize: 46 };
  try {
    const saved = JSON.parse(win.localStorage.getItem("n3xn_eruda_preferences") || "{}");
    return {
      theme: typeof saved.theme === "string" ? saved.theme : defaults.theme,
      transparency: Number.isFinite(Number(saved.transparency)) ? Math.max(0, Math.min(1, Number(saved.transparency))) : defaults.transparency,
      displaySize: Number.isFinite(Number(saved.displaySize)) ? Math.max(20, Math.min(100, Number(saved.displaySize))) : defaults.displaySize
    };
  } catch (_) { return defaults; }
}

function n3xnMonacoHexColor(value, fallback = "#000000") {
  const input = String(value || "").trim();
  const hex = input.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hex) {
    const raw = hex[1];
    if (raw.length === 3) return "#" + raw.split("").map(ch => ch + ch).join("");
    return "#" + raw.toUpperCase();
  }
  const rgb = input.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (!rgb) return fallback;
  const channel = n => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0");
  const alpha = rgb[4] == null ? "" : channel(Math.round(Math.max(0, Math.min(1, Number(rgb[4]))) * 255));
  return "#" + channel(rgb[1]) + channel(rgb[2]) + channel(rgb[3]) + alpha;
}

function definePenguinMonacoTheme(win) {
  if (!win.monaco?.editor) return "vs-dark";
  // All Eruda Monaco instances consume the same global DexX theme tokens.
  const t=win.__DEXX_THEME__||{};
  const bg=n3xnMonacoHexColor(t.code,"#010503"),panel=n3xnMonacoHexColor(t.surface,"#09170d");
  const text=n3xnMonacoHexColor(t.text,"#c8ffd5"),muted=n3xnMonacoHexColor(t.muted,"#69a87b");
  const accent=n3xnMonacoHexColor(t.accent,"#39ff14"),border=n3xnMonacoHexColor(t.border,"#174b27");
  const name = "n3xn-eruda-live";
  try {
    win.monaco.editor.defineTheme(name, {
      base:"vs-dark",inherit:true,rules:[],
      colors:{
        "editor.background":bg,"editor.foreground":text,"editorCursor.foreground":accent,
        "editor.selectionBackground":accent+"44","editor.inactiveSelectionBackground":accent+"25",
        "editor.selectionHighlightBackground":accent+"22","editor.wordHighlightBackground":accent+"18",
        "editor.wordHighlightStrongBackground":accent+"30","editor.lineHighlightBackground":accent+"0d",
        "editorLineNumber.foreground":muted,"editorLineNumber.activeForeground":text,
        "editorWidget.background":panel,"editorWidget.border":border,
        "editorSuggestWidget.background":panel,"editorSuggestWidget.border":border,
        "editorHoverWidget.background":panel,"editorHoverWidget.border":border,
        "minimap.background":bg,"editorGutter.background":bg,
        "input.background":bg,"input.foreground":text,"input.border":border,
        "dropdown.background":panel,"dropdown.foreground":text,"dropdown.border":border
      }
    });
    if(!win.__n3xnMonacoThemeListener){
      win.__n3xnMonacoThemeListener=true;
      win.addEventListener("N3XN_DEXX_THEME_CHANGED",()=>{
        const theme=definePenguinMonacoTheme(win);
        try{win.monaco?.editor?.setTheme?.(theme)}catch(_){}
      });
    }
    return name;
  } catch (_) { return "vs-dark"; }
}

function installN3xnErudaEnhancements(win, doc) {
  if (!win || !doc || !win.eruda) return;
  if (!win.__n3xnDexXErudaAppearanceLoader) {
    win.__n3xnDexXErudaAppearanceLoader = import("/xk/runtime/dexx-eruda-appearance.js?v=4.9.39").then(({createErudaAppearance}) => {
      const controller = createErudaAppearance(win);
      win.__n3xnDexXErudaAppearance = controller;
      let saved={};try{saved=JSON.parse(win.localStorage.getItem("n3xn_dexx_window_defaults_v1")||"{}")||{}}catch(_){}
      controller.apply(saved);
      win.addEventListener("N3XN_DEXX_ERUDA_UI_SETTINGS",event=>controller.apply(event.detail||{}));
    }).catch(error=>win.console.warn("[DexX Eruda] Appearance module:",error));
  }
  if (win.__n3xnErudaUiInstalled) return;
  // Fetch theme CSS through the trusted parent shell, then inline it into
  // Eruda's shadow tree so Scramjet cannot rewrite the stylesheet URL.
  const erudaRoot = win.eruda._$el?.get?.(0);
  const styleRoot = erudaRoot?.shadowRoot || erudaRoot;
  try {
    if (styleRoot && !styleRoot.querySelector("[data-n3xn-eruda-theme]")) {
      const shell = getN3xnShellWindow(win);
      const themeUrl = new URL("/eruda/n3xn-eruda.css", shell.location.origin).href;
      shell.fetch.call(shell, themeUrl, { cache: "force-cache", credentials: "same-origin" })
        .then(response => { if (!response.ok) throw new Error("Theme stylesheet HTTP " + response.status); return response.text(); })
        .then(css => {
          if (styleRoot.querySelector("[data-n3xn-eruda-theme]")) return;
          const style = doc.createElement("style");
          style.dataset.n3xnErudaTheme = "1";
          style.textContent = css;
          styleRoot.appendChild(style);
        })
        .catch(error => console.warn("[n3xn Eruda] Theme stylesheet:", error));
    }
  } catch (error) { console.warn("[n3xn Eruda] Theme stylesheet:", error); }

  const consoleTool = win.eruda.get && win.eruda.get("console");
  const consoleRoot = consoleTool?._$el?.get?.(0);
  if (!consoleRoot || consoleRoot.__n3xnContextMenuInstalled) return;
  win.__n3xnErudaUiInstalled = true;
  consoleRoot.__n3xnContextMenuInstalled = true;

  let menu = null;
  const closeMenu = () => { if (menu) { menu.remove(); menu = null; } };
  const selectedText = () => {
    try { return String(win.getSelection()?.toString() || ""); } catch (_) { return ""; }
  };
  const copyText = async (value) => {
    const text = String(value ?? "");
    try {
      if (win.navigator.clipboard?.writeText) {
        await win.navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    try {
      const field = doc.createElement("textarea");
      field.value = text;
      field.style.cssText = "position:fixed;left:-9999px;top:0";
      doc.body.appendChild(field);
      field.select();
      const ok = doc.execCommand("copy");
      field.remove();
      return !!ok;
    } catch (_) { return false; }
  };
  const findConsoleInput = () => consoleTool?._$input?.get?.(0) ||
    consoleRoot.querySelector("textarea,input,[contenteditable='true']");
  const selectConsole = () => {
    const input = findConsoleInput();
    if (input) { input.focus(); input.select?.(); return; }
    const range = doc.createRange();
    range.selectNodeContents(consoleRoot);
    const selection = win.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  };
  const clearConsole = () => {
    if (typeof consoleTool.clear === "function") return consoleTool.clear();
    if (typeof consoleTool._clear === "function") return consoleTool._clear();
    const clearButton = consoleRoot.querySelector(
      '[aria-label*="clear" i],[title*="clear" i],.eruda-clear'
    );
    if (clearButton) return clearButton.click();
    win.console.warn("[n3xn Eruda] This Eruda build does not expose a clear-console action.");
  };

  const actions = [
    ["Copy", async (target) => {
      const input = target?.closest?.("textarea,input,[contenteditable='true']");
      const value = selectedText() || (input ? (input.value || input.textContent || "") : "");
      await copyText(value || consoleRoot.innerText || "");
    }],
    ["Paste", async () => {
      const input = findConsoleInput();
      if (!input) return;
      try {
        const value = await win.navigator.clipboard.readText();
        if ("value" in input) {
          input.value = value;
          input.dispatchEvent(new win.Event("input", { bubbles: true }));
        } else {
          input.textContent = value;
          input.dispatchEvent(new win.Event("input", { bubbles: true }));
        }
        input.focus();
      } catch (error) {
        win.console.warn("[n3xn Eruda] Clipboard paste was blocked by browser permission:", error);
      }
    }],
    ["Select all", () => selectConsole()],
    ["Copy all console text", () => copyText(consoleRoot.innerText || "")],
    ["Save console text", () => {
      const blob = new win.Blob([consoleRoot.innerText || ""], { type: "text/plain;charset=utf-8" });
      const url = win.URL.createObjectURL(blob);
      const anchor = doc.createElement("a");
      anchor.href = url;
      anchor.download = "n3xn-console.txt";
      anchor.click();
      win.setTimeout(() => win.URL.revokeObjectURL(url), 1500);
    }],
    ["Clear console", () => clearConsole()],
    ["Clear network", () => win.eruda.get("network")?.clear?.()],
    ["Copy element HTML", (target) => {
      const element = target?.closest?.("*");
      if (element && !menu?.contains(element)) copyText(element.outerHTML || "");
    }],
    ["Copy element selector", (target) => {
      const element = target?.closest?.("*");
      if (!element || menu?.contains(element)) return;
      const selector = element.id ? "#" + element.id :
        element.localName + Array.from(element.classList || []).map((name) => "." + CSS.escape(name)).join("");
      copyText(selector);
    }],
    ["Inspect element", (target) => {
      const element = target?.closest?.("*");
      if (element && !menu?.contains(element)) {
        win.eruda.get("elements")?.select?.(element);
        win.eruda.show("elements");
      }
    }],
    ["View page source", () => {
      const doctype = doc.doctype
        ? "<!DOCTYPE " + doc.doctype.name +
          (doc.doctype.publicId ? ' PUBLIC "' + doc.doctype.publicId + '"' : "") +
          (doc.doctype.systemId ? ' "' + doc.doctype.systemId + '"' : "") + ">"
        : "";
      const sources = win.eruda.get("sources");
      sources._data = { type: "html", val: doctype + (doc.documentElement?.outerHTML || ""), url: win.location.href, liveSnapshot: true };
      sources._render();
      win.eruda.show("sources");
    }],
    ["Open Elements", () => win.eruda.show("elements")],
    ["Open Sources", () => win.eruda.show("sources")],
    ["Open Network", () => win.eruda.show("network")],
    ["Copy page URL", () => copyText(win.location.href)],
    ["Reload page", () => win.location.reload()],
    ["Hide Eruda", () => win.eruda.hide()]
  ];

  consoleRoot.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    closeMenu();
    menu = doc.createElement("div");
    menu.className = "n3xn-eruda-context-menu";
    menu.setAttribute("role", "menu");
    menu.style.left = Math.max(4, Math.min(event.clientX, win.innerWidth - 230)) + "px";
    menu.style.top = Math.max(4, Math.min(event.clientY, win.innerHeight - 360)) + "px";
    for (const [label, action] of actions) {
      const item = doc.createElement("button");
      item.type = "button";
      item.className = "n3xn-eruda-context-item";
      item.setAttribute("role", "menuitem");
      item.textContent = label;
      item.addEventListener("click", async (clickEvent) => {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
        const target = event.target;
        closeMenu();
        try { await action(target); }
        catch (error) { win.console.warn("[n3xn Eruda] " + label + " failed:", error); }
      });
      menu.appendChild(item);
    }
    (styleRoot || doc.body).appendChild(menu);
  }, true);

  doc.addEventListener("pointerdown", (event) => {
    if (menu && !menu.contains(event.target) && !(event.composedPath?.() || []).includes(menu)) closeMenu();
  }, true);
  doc.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  }, true);
}

function installPenguinEruda(doc, openPanel = false) {
  try {
    if (!doc || !doc.defaultView) return false;
    const win = doc.defaultView;
    if (openPanel) win.__penguinErudaOpenOnReady = true;
    if (win.__penguinErudaReady) {
      if (openPanel && win.eruda) {
        try { win.eruda.show(); win.__penguinErudaOpenOnReady = false; }
        catch (error) { console.warn("[Penguin Eruda] Could not open:", error); }
      }
      return true;
    }
    if (win.__penguinErudaLoading) return true;
    win.__penguinErudaLoading = true;

    const installMonacoInConsole = () => {
      if (!win.eruda || win.__penguinMonacoConsoleInstalled) return false;
      const consoleTool = win.eruda.get && win.eruda.get("console");
      // Eruda's Console owns the original textarea and Execute/Cancel buttons.
      // Keep those controls intact and mirror Monaco's text into that textarea,
      // so Eruda's own Execute handler continues to run the code as usual.
      const input = consoleTool && consoleTool._$input && consoleTool._$input.get(0);
      const inputContainer = consoleTool && consoleTool._$inputContainer &&
        consoleTool._$inputContainer.get(0);
      if (!input || !inputContainer || !input.parentNode) return false;

      win.__penguinMonacoConsoleInstalled = true;
      const host = doc.createElement("div");
      host.dataset.penguinMonacoConsole = "true";
      host.style.cssText = "display:none;width:100%;height:180px;min-height:120px;overflow:hidden;box-sizing:border-box;";
      input.parentNode.insertBefore(host, input);
      // Preserve Eruda's textarea as the collapsed Execute-area trigger and
      // as the value source consumed by its original Execute/Cancel handlers.
      const originalInputStyle = input.getAttribute("style");
      let editor = null;
      let editorLoading = false;
      let base = N3XN_MONACO_CDN_BASE;
      const showEditorError = (error) => {
        editorLoading = false;
        console.warn("[Penguin] Eruda Console Monaco unavailable:", error);
        host.textContent = "Monaco unavailable: " + (error?.message || error) + ". Original Eruda editor remains available.";
        host.style.color = "#fca5a5";
      };
      const startEditor = () => {
        try {
          if (!win.require || !win.require.config) throw new Error("Monaco AMD loader is unavailable");
          base = win.__n3xnMonacoBase || base;
          win.require(["vs/editor/editor.main"], () => {
            try {
              if (!host.isConnected) { editorLoading = false; return; }
              editor = win.monaco.editor.create(host, {
                value: input.value || "",
                language: "javascript",
                theme: definePenguinMonacoTheme(win),
                automaticLayout: true,
                minimap: { enabled: false },
                fontSize: 13,
                scrollBeyondLastLine: false,
                wordWrap: "on",
                lineNumbers: "on",
                tabSize: 2
              });
              editor.onDidChangeModelContent(() => {
                input.value = editor.getValue();
                input.dispatchEvent(new win.Event("input", { bubbles: true }));
              });
              host.addEventListener("pointerdown", () => {
                input.focus();
                editor.focus();
              });
              const execute = inputContainer.querySelector(".execute");
              if (execute) {
                editor.addCommand(win.monaco.KeyMod.CtrlCmd | win.monaco.KeyCode.Enter, () => execute.click());
              }
              editorLoading = false;
              syncVisibility();
            } catch (error) { showEditorError(error); }
          }, showEditorError);
        } catch (error) { showEditorError(error); }
      };
      const ensureEditor = () => {
        // Do not download Monaco or create its workers on every proxied page.
        // The original Eruda textarea remains available until the user opens it.
        if (editor || editorLoading) return;
        editorLoading = true;
        loadN3xnMonaco(win, doc).then(loadedBase => {
          base = loadedBase;
          startEditor();
        }).catch(showEditorError);
      };
      const syncVisibility = () => {
        const expanded = inputContainer.classList.contains("active");
        host.style.display = expanded ? "block" : "none";
        if (expanded) {
          input.style.opacity = "0";
          input.style.pointerEvents = "none";
          ensureEditor();
          if (editor) win.requestAnimationFrame(() => editor.layout());
        } else if (originalInputStyle == null) {
          input.removeAttribute("style");
        } else {
          input.setAttribute("style", originalInputStyle);
        }
      };
      const observer = new win.MutationObserver(syncVisibility);
      observer.observe(inputContainer, { attributes: true, attributeFilter: ["class"] });
      syncVisibility();
      return true;
    };

    const installMonacoInSources = () => {
      if (!win.eruda || win.__penguinMonacoSourcesInstalled) return false;
      const sources = win.eruda.get && win.eruda.get("sources");
      const resources = win.eruda.get && win.eruda.get("resources");
      if (!sources || typeof sources._renderHtml !== "function") return false;

      win.__penguinMonacoSourcesInstalled = true;
      let base = N3XN_MONACO_CDN_BASE;
      const loadMonaco = (ready, failed) => {
        if (win.monaco && win.monaco.editor) {
          ready();
          return;
        }
        if (win.__penguinMonacoSourcesCallbacks) {
          win.__penguinMonacoSourcesCallbacks.push({ ready, failed });
          return;
        }
        win.__penguinMonacoSourcesCallbacks = [{ ready, failed }];
        const finish = (error) => {
          const callbacks = win.__penguinMonacoSourcesCallbacks || [];
          win.__penguinMonacoSourcesCallbacks = null;
          callbacks.forEach((callback) => {
            try {
              if (error) callback.failed(error);
              else callback.ready();
            } catch (callbackError) {
              console.warn("[Penguin Sources] Monaco callback failed:", callbackError);
            }
          });
        };
        const start = () => {
          try {
            if (!win.require || !win.require.config) throw new Error("Monaco AMD loader is unavailable");
            base = win.__n3xnMonacoBase || base;
            win.require(["vs/editor/editor.main"], () => finish(), finish);
          } catch (error) { finish(error); }
        };
        loadN3xnMonaco(win, doc).then(loadedBase => { base = loadedBase; start(); }).catch(finish);
      };

      // Remove only clearly identified Blocksi overlay nodes. Never scan arbitrary
      // page text, script source, or generic attributes: Google and other sites
      // legitimately contain words like "administrator" and "chrome-extension".
      // Running a broad text filter against the live DOM can delete site code and
      // leave otherwise healthy pages blank.
      const cleanBlockedMarkup = (root) => {
        if (!root) return 0;
        const elements = [];
        if (root.nodeType === 1) elements.push(root);
        if (root.querySelectorAll) elements.push(...root.querySelectorAll("*"));
        let removed = 0;
        for (const element of elements) {
          if (!element.isConnected && root === doc) continue;
          const tag = String(element.localName || element.tagName || "").toLowerCase();
          if (["script", "style", "link", "meta", "html", "head", "body"].includes(tag)) continue;
          const id = String(element.id || "").toLowerCase();
          const classValue = typeof element.className === "string"
            ? element.className.toLowerCase()
            : String(element.getAttribute && element.getAttribute("class") || "").toLowerCase();
          const marker = id + " " + classValue;
          const isKnownBlocksiOverlay =
            id === "__blocksi_iframe_blocked__" ||
            ((id.includes("blocksi") || classValue.includes("blocksi")) &&
              /(?:blocked|overlay)/.test(marker));
          if (isKnownBlocksiOverlay) {
            element.remove();
            removed++;
          }
        }
        return removed;
      };
      // Blocksi cleanup is deliberately on-demand only. A document-wide
      // MutationObserver here watched every attribute, text, and subtree change
      // on the proxied page, causing sustained CPU pressure on dynamic sites.
      // The live snapshot and HTML-apply paths call cleanBlockedMarkup() on
      // their own detached/explicit roots when the Sources tool is actually used.

      let sourceFrameMap = new Map();
      const originalRenderDef = sources._renderDef;
      sources._renderDef = function () {
        if (this._data || this._isGettingHtml) return;
        // Eruda's default implementation refetches location.href and can fail
        // through a proxied origin. Use a live DOM snapshot instead.
        const doctype = doc.doctype
          ? "<!DOCTYPE " + doc.doctype.name +
            (doc.doctype.publicId ? ' PUBLIC "' + doc.doctype.publicId + '"' : "") +
            (doc.doctype.systemId ? ' "' + doc.doctype.systemId + '"' : "") + ">"
          : "";
        const snapshot = doc.documentElement ? doc.documentElement.cloneNode(true) : null;
        sourceFrameMap = new Map();
        if (snapshot) {
          const liveFrames = Array.from(doc.querySelectorAll("iframe,frame"));
          const snapshotFrames = Array.from(snapshot.querySelectorAll("iframe,frame"));
          snapshotFrames.forEach((frame, index) => {
            const key = "frame-" + index;
            frame.setAttribute("data-penguin-live-frame-key", key);
            if (liveFrames[index]) sourceFrameMap.set(key, liveFrames[index]);
          });
          cleanBlockedMarkup(snapshot);
        }
        this._html = doctype + (snapshot ? snapshot.outerHTML : "");
        this._data = { type: "html", val: this._html, url: win.location.href, liveSnapshot: true };
        this._render();
      };

      sources._renderCode = function () {
        const data = this._data || {};
        if (this.__penguinSourceEditor) {
          try { this.__penguinSourceEditor.dispose(); } catch {}
          this.__penguinSourceEditor = null;
        }
        this._renderHtml(
          '<div class="penguin-source-editor" style="height:100%;min-height:260px;display:flex;flex-direction:column;overflow:hidden;position:relative">' +
            '<div class="penguin-source-toolbar" style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;padding:7px 9px;border-bottom:1px solid var(--border,#444);font:12px system-ui">' +
              '<span class="penguin-source-label" style="flex:1;min-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span>' +
              '<button type="button" data-action="apply" style="padding:5px 9px">Apply</button>' +
              '<button type="button" data-action="reset" style="padding:5px 9px">Reset</button>' +
              '<span class="penguin-source-status" role="status" style="width:100%;opacity:.75"></span>' +
            '</div>' +
            '<div class="penguin-source-monaco" style="flex:1;min-height:220px;height:calc(100% - 62px);width:100%;overflow:hidden;position:relative;cursor:text;pointer-events:auto"></div>' +
          '</div>',
          false
        );
        const root = this._$el && this._$el.get ? this._$el.get(0) : null;
        const host = root && root.querySelector(".penguin-source-monaco");
        const shadowRoot = root && root.getRootNode && root.getRootNode();
        if (shadowRoot && shadowRoot.nodeType === 11 && !shadowRoot.querySelector('link[data-penguin-monaco-css]')) {
          const css = doc.createElement("link");
          css.rel = "stylesheet";
          css.href = base + "vs/editor/editor.main.css";
          css.dataset.penguinMonacoCss = "true";
          shadowRoot.appendChild(css);
          const codicons = doc.createElement("link");
          codicons.rel = "stylesheet";
          codicons.href = base + "vs/base/browser/ui/codicons/codicon/codicon.css";
          codicons.dataset.penguinMonacoCss = "true";
          shadowRoot.appendChild(codicons);
          const shadowStyle = doc.createElement("style");
          shadowStyle.dataset.penguinMonacoCss = "true";
          shadowStyle.textContent = '.penguin-source-monaco,.penguin-source-monaco *{cursor:text!important;pointer-events:auto!important;user-select:text!important;-webkit-user-select:text!important}.penguin-source-monaco .monaco-editor,.penguin-source-monaco .monaco-editor *{box-sizing:content-box}.penguin-source-monaco .inputarea{cursor:text!important;opacity:0!important}.penguin-source-monaco .cursor{visibility:visible!important;opacity:1!important}.penguin-source-monaco .view-lines{cursor:text!important}.penguin-source-monaco .monaco-scrollable-element{overflow:hidden!important}';
          shadowRoot.appendChild(shadowStyle);
        }
        const label = root && root.querySelector(".penguin-source-label");
        const status = root && root.querySelector(".penguin-source-status");
        const applyButton = root && root.querySelector('[data-action="apply"]');
        const resetButton = root && root.querySelector('[data-action="reset"]');
        if (!host) return;
        const sourceUrl = data.url || win.location.href;
        const type = data.type || "raw";
        const language = type === "js" ? "javascript" : type === "css" ? "css" : type === "html" ? "html" : "plaintext";
        if (label) label.textContent = sourceUrl + (data.liveSnapshot ? "  •  live DOM snapshot" : "");
        if (status) status.textContent = "Loading Monaco…";
        let editor = null;
        let disposed = false;
        const originalValue = String(data.val == null ? "" : data.val);
        const setStatus = (message) => { if (status && status.isConnected) status.textContent = message; };
        const apply = () => {
          if (!editor) return;
          const value = editor.getValue();
          try {
            if (type === "css") {
              let style = Array.from(doc.querySelectorAll("style[data-penguin-source-override]"))
                .find((node) => node.dataset.penguinSourceOverride === sourceUrl);
              if (!style) {
                style = doc.createElement("style");
                style.dataset.penguinSourceOverride = sourceUrl;
                (doc.head || doc.documentElement).appendChild(style);
              }
              style.textContent = value;
              setStatus("CSS applied to the live page. Original stylesheet remains loaded; this override is layered after it.");
            } else if (type === "js") {
              const script = doc.createElement("script");
              script.dataset.penguinSourceEdit = "true";
              script.textContent = value + "\n//# sourceURL=" + sourceUrl.replace(/[\r\n]/g, "");
              (doc.head || doc.documentElement).appendChild(script);
              script.remove();
              setStatus("JavaScript executed again in the page. This does not replace the original downloaded script or persist after reload.");
            } else if (type === "html") {
              if (!win.confirm("Apply the edited HTML to the page body? The current head, loaded scripts, and Eruda panel will be preserved, but body event handlers and runtime state may be affected.")) return;
              const parsed = new win.DOMParser().parseFromString(value, "text/html");
              if (!parsed.body) throw new Error("The edited HTML could not be parsed.");
              cleanBlockedMarkup(parsed);
              const liveBody = doc.body;
              if (!liveBody) throw new Error("The current page has no body element.");

              // Patch the existing DOM in place instead of replacing body
              // children. Reusing nodes preserves event listeners, framework
              // references, focus, form state, and browser-managed resources.
              const isProtectedNode = (node) => {
                if (!node || node.nodeType !== 1) return false;
                const identity = ((node.id || "") + " " +
                  (typeof node.className === "string" ? node.className : "")).toLowerCase();
                return !!node.shadowRoot || identity.includes("eruda") ||
                  node.hasAttribute("data-eruda") || node.localName === "script";
              };
              const sameNodeKind = (live, target) => {
                if (!live || !target || live.nodeType !== target.nodeType) return false;
                if (live.nodeType === 1) {
                  return live.namespaceURI === target.namespaceURI &&
                    live.localName === target.localName;
                }
                return live.nodeType === 3 || live.nodeType === 8;
              };
              const preserveLiveResourceAttribute = (tag, attribute) => {
                const name = String(attribute || "").toLowerCase();
                if (tag === "img" || tag === "source" || tag === "picture") {
                  return ["src", "srcset", "sizes", "crossorigin", "referrerpolicy", "loading", "decoding"].includes(name);
                }
                if (tag === "iframe" || tag === "frame") {
                  return ["src", "srcdoc", "name", "sandbox", "allow", "allowfullscreen", "loading", "referrerpolicy", "credentialless"].includes(name);
                }
                if (tag === "video" || tag === "audio") {
                  return ["src", "poster", "preload", "crossorigin"].includes(name);
                }
                return false;
              };
              const syncElementAttributes = (live, target) => {
                const tag = String(live.localName || "").toLowerCase();
                Array.from(live.attributes).forEach((attr) => {
                  if (preserveLiveResourceAttribute(tag, attr.name)) return;
                  if (!target.hasAttributeNS(attr.namespaceURI, attr.localName)) {
                    live.removeAttributeNS(attr.namespaceURI, attr.localName);
                  }
                });
                Array.from(target.attributes).forEach((attr) => {
                  if (preserveLiveResourceAttribute(tag, attr.name)) return;
                  if (live.getAttributeNS(attr.namespaceURI, attr.localName) !== attr.value) {
                    live.setAttributeNS(attr.namespaceURI, attr.name, attr.value);
                  }
                });
              };
              const patchNode = (live, target) => {
                if (!sameNodeKind(live, target)) return false;
                if (live.nodeType === 3 || live.nodeType === 8) {
                  if (live.nodeValue !== target.nodeValue) live.nodeValue = target.nodeValue;
                  return true;
                }
                if (isProtectedNode(live) || isProtectedNode(target)) return true;
                syncElementAttributes(live, target);
                // Keep live input/textarea/select properties. Updating their
                // attributes alone must not erase what the user has typed.
                if (["input", "textarea", "select"].includes(live.localName)) return true;
                const targetChildren = Array.from(target.childNodes).filter((node) =>
                  !(node.nodeType === 1 && node.localName === "script")
                );
                let cursor = live.firstChild;
                for (const targetChild of targetChildren) {
                  while (cursor && isProtectedNode(cursor)) cursor = cursor.nextSibling;
                  const frameKey = targetChild.nodeType === 1 && /^(iframe|frame)$/.test(targetChild.localName)
                    ? targetChild.getAttribute("data-penguin-live-frame-key") : null;
                  const retainedFrame = frameKey ? sourceFrameMap.get(frameKey) : null;
                  if (retainedFrame?.isConnected && retainedFrame !== cursor) live.insertBefore(retainedFrame, cursor);
                  const current = retainedFrame?.isConnected ? retainedFrame : cursor;
                  if (current && sameNodeKind(current, targetChild)) {
                    patchNode(current, targetChild);
                    current.removeAttribute?.("data-penguin-live-frame-key");
                    cursor = current.nextSibling;
                  } else {
                    const inserted = doc.importNode(targetChild, true);
                    live.insertBefore(inserted, cursor);
                    cursor = inserted.nextSibling;
                  }
                }
                // Remove stale ordinary nodes, but leave existing scripts and
                // debugger-owned nodes connected and untouched.
                while (cursor) {
                  const stale = cursor;
                  cursor = cursor.nextSibling;
                  if (!isProtectedNode(stale)) stale.remove();
                }
                return true;
              };
              patchNode(liveBody, parsed.body);
              cleanBlockedMarkup(doc);
              // Execute only scripts newly introduced in edited HTML. Existing
              // live scripts are detected by URL/type/source and are never replayed.
              const scriptSignature = node => [node.getAttribute("src") || "", node.type || "", node.textContent || ""].join("\n");
              const existingScripts = new Set(Array.from(doc.scripts, scriptSignature));
              for (const sourceScript of Array.from(parsed.body.querySelectorAll("script"))) {
                const signature = scriptSignature(sourceScript);
                if (existingScripts.has(signature)) continue;
                existingScripts.add(signature);
                const script = doc.createElement("script");
                for (const attr of Array.from(sourceScript.attributes)) script.setAttribute(attr.name, attr.value);
                if (sourceScript.src) script.src = sourceScript.src;
                else script.textContent = sourceScript.textContent + "\n//# sourceURL=dexx-sources-added.js";
                (doc.head || doc.documentElement).appendChild(script);
              }
              if (parsed.title) doc.title = parsed.title;
              setStatus("HTML applied in place. Existing frames, nodes, listeners, form state, loaded scripts, and Eruda UI were preserved. Newly added scripts were executed.");
            } else {
              setStatus("This source type is editable, but has no live Apply operation.");
            }
          } catch (error) {
            setStatus("Apply failed: " + (error && error.message ? error.message : error));
            console.warn("[Penguin Sources] Apply failed:", error);
          }
        };
        if (applyButton) applyButton.addEventListener("click", apply);
        if (resetButton) resetButton.addEventListener("click", () => {
          if (editor) editor.setValue(originalValue);
          setStatus("Restored the source as originally loaded into this editor.");
        });
        loadMonaco(() => {
          if (disposed || !host.isConnected) return;
          try {
            const bounds = host.getBoundingClientRect();
            if (!bounds.height) host.style.height = "320px";
            editor = win.monaco.editor.create(host, {
              value: originalValue,
              language,
              theme: definePenguinMonacoTheme(win),
              automaticLayout: true,
              minimap: { enabled: false },
              fontSize: 13,
              scrollBeyondLastLine: false,
              wordWrap: "on",
              lineNumbers: "on",
              tabSize: 2,
              readOnly: false,
              domReadOnly: false,
              cursorBlinking: "blink",
              cursorStyle: "line",
              renderLineHighlight: "all",
              mouseWheelZoom: true,
              contextmenu: true
            });
            this.__penguinSourceEditor = editor;
            win.requestAnimationFrame(() => {
              try { editor.layout(); editor.focus(); } catch {}
            });
            editor.onDidChangeModelContent(() => setStatus("Unsaved edits"));
            host.addEventListener("pointerdown", () => {
              try { editor.focus(); } catch {}
            });
            // This custom Monaco renderer reads data.val directly, bypassing
            // Eruda's built-in beautify/raw preview truncation path entirely.
            setStatus(originalValue.length.toLocaleString() + " characters • full source • no preview truncation • editable");
            editor.addCommand(win.monaco.KeyMod.CtrlCmd | win.monaco.KeyCode.Enter, apply);
          } catch (error) {
            setStatus("Monaco editor creation failed: " + (error.message || error));
            console.warn("[Penguin Sources] Editor creation failed:", error);
          }
        }, (error) => {
          // Do not permanently latch a failed Sources editor; a later open can retry
          // after the SW has warmed the local Monaco loader and worker assets.
          win.__penguinMonacoSourcesInstalled = false;
          setStatus("Monaco could not load: " + (error.message || error) + " · reopen Sources to retry");
        });
        const observer = new win.MutationObserver(() => {
          if (host.isConnected) return;
          disposed = true;
          if (editor) {
            try { editor.dispose(); } catch {}
            if (this.__penguinSourceEditor === editor) this.__penguinSourceEditor = null;
          }
          observer.disconnect();
        });
        observer.observe(root, { childList: true, subtree: true });
      };

      // Leave resource-row navigation to Eruda. Its native Sources handler
      // selects the clicked JS/CSS resource; forcing every row to the current
      // document snapshot made individual resource sources impossible to open.
      return true;
    };

    function installDexXErudaTool(win) {
      if (!win || !win.eruda || win.__n3xnDexXErudaToolInstalled || win.eruda._isInit !== true) return false;
      try {
        win.eruda.add({
          name: "DexX",
          init($el) {
            this._$el = $el;
            const host = $el && typeof $el.get === "function" ? $el.get(0) :
              ($el && $el[0]) || ($el && $el.nodeType === 1 ? $el : null);
            if (!host) throw new Error("Eruda did not provide a DexX tool container.");
            host.style.cssText = "width:100%!important;height:100%!important;min-height:0!important;max-height:100%!important;overflow:auto!important;box-sizing:border-box!important;padding:0!important;margin:0!important;";
            const shell = getN3xnShellWindow(win);
            const doc = host.ownerDocument || win.document;
            const style = doc.createElement("style");
            style.dataset.n3xnDexxErudaTabCss = "1";
            style.textContent = `
              .n3xn-dexx-eruda{box-sizing:border-box;min-height:100%;padding:12px;color:var(--n3xn-eruda-text,#d9ffe0);background:var(--n3xn-eruda-bg,#020704);font:12px/1.5 system-ui,sans-serif}
              .n3xn-dexx-eruda *{box-sizing:border-box}
              .n3xn-dexx-eruda .de-head{display:flex;align-items:center;gap:9px;margin:0 0 12px}
              .n3xn-dexx-eruda .de-mark{display:grid;place-items:center;width:34px;height:34px;border:1px solid var(--n3xn-eruda-accent,#39ff14);border-radius:10px;color:var(--n3xn-eruda-accent,#39ff14);font-weight:900;font-size:17px}
              .n3xn-dexx-eruda h3{margin:0;color:var(--n3xn-eruda-text,#d9ffe0);font-size:15px;line-height:1.2}
              .n3xn-dexx-eruda .de-sub{margin:2px 0 0;color:var(--n3xn-eruda-muted,#78a989);font-size:10px}
              .n3xn-dexx-eruda .de-card{margin:9px 0;padding:10px;border:1px solid var(--n3xn-eruda-border,#174b27);border-radius:9px;background:var(--n3xn-eruda-panel,#07130b)}
              .n3xn-dexx-eruda .de-label{display:block;margin-bottom:3px;color:var(--n3xn-eruda-muted,#78a989);font-size:9px;font-weight:700;letter-spacing:.09em;text-transform:uppercase}
              .n3xn-dexx-eruda .de-value{overflow-wrap:anywhere;color:var(--n3xn-eruda-text,#d9ffe0)}
              .n3xn-dexx-eruda .de-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-top:10px}
              .n3xn-dexx-eruda button{min-width:0;padding:9px 8px;border:1px solid var(--n3xn-eruda-border,#174b27);border-radius:7px;background:var(--n3xn-eruda-surface,#09170d);color:var(--n3xn-eruda-text,#d9ffe0);font:inherit;font-weight:600;cursor:pointer}
              .n3xn-dexx-eruda button:hover,.n3xn-dexx-eruda button:focus-visible{outline:none;border-color:var(--n3xn-eruda-accent,#39ff14);background:var(--n3xn-eruda-raised,#102217)}
              .n3xn-dexx-eruda .de-status{margin:9px 0 0;color:var(--n3xn-eruda-muted,#78a989);font-size:10px;overflow-wrap:anywhere}
            `;
            const panel = doc.createElement("section");
            panel.className = "n3xn-dexx-eruda";
            panel.innerHTML = `
              <header class="de-head"><span class="de-mark">D</span><div><h3>DexX controls</h3><p class="de-sub">n3xn browser · Eruda integration</p></div></header>
              <div class="de-card"><span class="de-label">Connection</span><div class="de-value" data-de-status>Checking DexX shell…</div></div>
              <div class="de-card"><span class="de-label">Inspected document</span><div class="de-value" data-de-url></div></div>
              <div class="de-actions">
                <button type="button" data-de-action="window">Window settings</button>
                <button type="button" data-de-action="browser">Browser settings</button>
                <button type="button" data-de-action="reload">Reload page</button>
                <button type="button" data-de-action="copy">Copy page URL</button>
              </div>
              <p class="de-status" data-de-feedback>Controls are connected to the active DexX browser window.</p>
            `;
            host.replaceChildren(style, panel);
            const status = panel.querySelector("[data-de-status]");
            const url = panel.querySelector("[data-de-url]");
            const feedback = panel.querySelector("[data-de-feedback]");
            const shellDoc = shell && shell.document;
            const inDexxShell = !!shellDoc?.querySelector("#settings-open, #site-settings-toggle");
            status.textContent = inDexxShell
              ? (shell === win ? "DexX browser shell ready" : "Connected to the parent DexX browser")
              : "Eruda is active; no DexX browser shell was detected";
            url.textContent = String(win.location.href || "Unavailable");
            panel.addEventListener("click", async (event) => {
              const button = event.target.closest("button[data-de-action]");
              if (!button) return;
              const action = button.dataset.deAction;
              try {
                if (action === "window") {
                  const control = shellDoc?.querySelector("#site-settings-toggle");
                  if (!control) throw new Error("Window settings control is unavailable in this shell.");
                  control.click();
                  feedback.textContent = "Opened this window's DexX settings.";
                } else if (action === "browser") {
                  const control = shellDoc?.querySelector("#settings-open");
                  if (!control) throw new Error("Browser settings control is unavailable in this shell.");
                  control.click();
                  feedback.textContent = "Opened DexX browser settings.";
                } else if (action === "reload") {
                  win.location.reload();
                } else if (action === "copy") {
                  const value = String(win.location.href || "");
                  if (shell?.navigator?.clipboard?.writeText) await shell.navigator.clipboard.writeText(value);
                  else {
                    const field = doc.createElement("textarea");
                    field.value = value;
                    field.style.cssText = "position:fixed;left:-9999px;top:0";
                    (doc.body || host).appendChild(field);
                    field.select();
                    const copied = doc.execCommand("copy");
                    field.remove();
                    if (!copied) throw new Error("Clipboard access is unavailable.");
                  }
                  feedback.textContent = "Page URL copied.";
                }
              } catch (error) {
                feedback.textContent = error?.message || String(error);
              }
            });
          },
          show() { this._$el?.show?.(); return this; },
          hide() { this._$el?.hide?.(); return this; },
          destroy() { try { this._$el?.remove?.(); } catch (_) {} }
        });
        win.__n3xnDexXErudaToolInstalled = true;
        return true;
      } catch (error) {
        win.console.warn("[DexX Eruda] Could not register DexX tab:", error);
        return false;
      }
    }

    const initializeErudaHidden = () => {
      if (win.__penguinErudaInitPending || win.__n3xnErudaInitPromise) return true;
      const run = async () => {
        win.__penguinErudaInitPending = false;
        try {
          // Eruda needs a real body. Pop-out srcdoc documents can still be
          // parsing when their injected scripts finish loading.
          if (!doc.body || !win.eruda) return false;

          // Every integration path shares one initialization promise. A
          // bundle can expose window.eruda before another loader has called
          // init(), so testing only for the global object is not sufficient.
          if (!win.__n3xnErudaInitPromise) {
            win.__n3xnErudaInitPromise = Promise.resolve().then(() => {
              if (win.eruda._isInit !== true) {
                win.eruda.init({
                  tool: ["console", "elements", "network", "resources", "sources", "info", "snippets"],
                  useShadowDom: true,
                  autoScale: true,
                  defaults: getPenguinErudaPrefs(win),
                });
              }
              // Eruda builds can briefly append their panel in the visible state
              // while constructing the UI. Close it synchronously before any
              // DexX tools, observers, or asynchronous asset work can run.
              // Preserve an explicit request to open Eruda from the launcher.
              if (!win.__penguinErudaOpenOnReady) {
                try { win.eruda.hide(); } catch (_) {}
              }
              if (win.eruda._isInit !== true) {
                throw new Error("Eruda init() returned without setting its initialized state.");
              }
              win.__n3xnErudaInitialized = true;
              return win.eruda;
            }).catch((error) => {
              win.__n3xnErudaInitPromise = null;
              throw error;
            });
          }
          await win.__n3xnErudaInitPromise;
          // Eruda's public add() API is only active after init(). Register the isolated DexX iframe tool afterward; it no longer moves page-level settings DOM.
          // The settings bootstrap can finish its module setup just after Eruda.
          // Retry briefly instead of permanently losing the DexX tab on a race.
          // Use the same standalone DexX tool in every Eruda host. It owns its
          // controls and does not depend on DexX browser-shell DOM elements.
          try {
            const {installDexXErudaTab} = await import("/js/dexx-eruda-tab.js");
            installDexXErudaTab(win, doc);
          } catch (error) { win.console.warn("[DexX Eruda] Shared tab unavailable:", error); }
          if (!win.__n3xnEditPageLoader) {
            win.__n3xnEditPageLoader = import("/xk/runtime/dexx-edit-page.js?v=4.9.41")
              .then(({installEditPageTool}) => installEditPageTool(win, doc, () =>
                loadN3xnMonaco(win, doc).then(base => new Promise((resolve, reject) =>
                  win.require(["vs/editor/editor.main"], () => resolve(base), reject)
                ))
              ))
              .catch(error => { win.console.warn("[DexX Edit Page] Module load failed:", error); return false; });
          }

          if (win.__n3xnRuntimeMonitor) win.__n3xnRuntimeMonitor.installTool(win.eruda);
          const consoleTool = win.eruda.get && win.eruda.get("console");
          if (consoleTool && consoleTool.config && consoleTool.config.set) {
            const consoleDefaults = {
              asyncRender: true, jsExecution: true, catchGlobalErr: true,
              overrideConsole: true, displayIfErr: false, displayExtraInfo: true,
              displayUnenumerable: true, displayGetterVal: true,
              lazyEvaluation: true, maxLogNum: 300
            };
            let historyLimit = 300;
            try { historyLimit = Math.max(100, Math.min(10000, Number(win.localStorage.getItem("n3xn_eruda_log_limit")) || 300)); } catch (_) {}
            consoleDefaults.maxLogNum = historyLimit;
            Object.keys(consoleDefaults).forEach((key) => consoleTool.config.set(key, consoleDefaults[key]));
          }
          const elementsTool = win.eruda.get && win.eruda.get("elements");
          if (elementsTool && elementsTool.config && elementsTool.config.set) {
            // Keep the Elements inspector available without globally wrapping
            // every page addEventListener/removeEventListener call. Listener
            // tracking is opt-in inspection work, not background instrumentation.
            let trackListeners = false;
            try { trackListeners = win.localStorage.getItem("n3xn_eruda_listener_tracking") === "1"; } catch (_) {}
            elementsTool.config.set("overrideEventTarget", trackListeners);
          }
          installN3xnErudaEnhancements(win, doc);
          import("/js/f5-bridge.js").then(({installN3xnF5})=>installN3xnF5(win,doc)).catch(error=>win.console.warn("[n3xn F5] Could not initialize:",error));
          if (win.__n3xnDiagnosticCapture) win.__n3xnDiagnosticCapture.flush();
          // Reassert the hidden state after all plugins have registered. This
          // prevents a plugin's mount/render pass from leaving a panel overlay
          // over the proxied page during background initialization.
          if (!win.__penguinErudaOpenOnReady) {
            try { win.eruda.hide(); } catch (_) {}
          }
          installMonacoInConsole();
          installMonacoInSources();
          win.__penguinErudaInitialized = true;
          win.__penguinErudaReady = true;
          return true;
        } catch (error) {
          if (win.__n3xnDiagnosticCapture) win.__n3xnDiagnosticCapture.restoreToNative();
          console.warn("[Penguin Pop Out] Eruda initialization failed:", error);
          return false;
        }
      };
      if (doc.body) {
        const promise = run().then((ok) => {
          if (!ok) win.__n3xnErudaInitPromise = null;
          return ok;
        });
        win.__penguinErudaInitPromise = promise;
        return true;
      }
      win.__penguinErudaInitPending = true;
      doc.addEventListener("DOMContentLoaded", run, { once: true });
      return true;
    };

    if (win.eruda) {
      win.__penguinErudaLoading = false;
      return initializeErudaHidden();
    }

    // Load Eruda as a classic blob script fetched by the Penguin shell.
    // A normal proxied CDN <script src> is rewritten by Scramjet and, in the
    // observed failure, Eruda's bundled CommonJS modules were treated as ESM.
    // Fetching outside the proxied page and injecting a blob avoids that
    // module rewrite and keeps the debugger from breaking the site itself.
    const loadErudaBundle = () => {
      // Cache source text, not Blob URLs. Each target document receives a
      // persistent Blob URL; leave it alive while the page may use the script.
      if (!window.__penguinErudaBundlePromise) {
        const assetWindow = getN3xnShellWindow(win);
        const assetUrl = new URL("/eruda/eruda.js", assetWindow.location.origin).href;
        window.__penguinErudaBundlePromise = (async () => {
          // The SW warms the official Eruda bundle into this same-origin cache
          // during install. Read CacheStorage first: parent.fetch may be the
          // Scramjet-wrapped fetch and can mistake this shell asset for a
          // same-origin target request, returning a synthetic HTTP 500.
          try {
            const storage = assetWindow.caches || win.caches;
            if (storage && typeof storage.open === "function") {
              const cache = await storage.open("n3xn-eruda-assets-v2");
              const cached = await cache.match(assetUrl);
              if (cached && cached.ok) {
                const type = (cached.headers.get("content-type") || "").toLowerCase();
                if (!type.includes("text/html")) {
                  const cachedSource = await cached.text();
                  if (cachedSource && cachedSource.length >= 10000 && !/^\\s*</.test(cachedSource)) {
                    console.info("[Penguin Pop Out] Eruda bundle loaded from the local vendor cache.");
                    return cachedSource;
                  }
                }
              }
            }
          } catch (cacheError) {
            console.debug("[Penguin Pop Out] Eruda cache read unavailable; trying shell fetch:", cacheError);
          }
          const response = await assetWindow.fetch.call(assetWindow, assetUrl, {
            mode: "cors",
            credentials: "omit",
            cache: "force-cache"
          });
          if (!response.ok) throw new Error("Local /eruda/eruda.js returned HTTP " + response.status);
          if ((response.headers.get("content-type") || "").toLowerCase().includes("text/html"))
            throw new Error("Local Eruda URL returned HTML, not JavaScript");
          const source = await response.text();
          if (!source || source.length < 10000 || /^\\s*</.test(source))
            throw new Error("Eruda bundle response was empty, HTML, or incomplete");
          return source;
        })().catch((error) => {
          window.__penguinErudaBundlePromise = null;
          throw error;
        });
      }
      return window.__penguinErudaBundlePromise;
    };

    loadErudaBundle().then((source) => {
      // Execute the fetched bundle as a nonce-authorized inline classic script.
      // A Blob URL created in the outer shell is rewritten by Scramjet into a
      // /dexx/blob: route, where the root SW correctly returns HTML rather than
      // JavaScript. Inline execution avoids that URL-rewrite path entirely.
      const script = doc.createElement("script");
      script.async = false;
      script.dataset.n3xnErudaInlineBundle = "1";
      const bootNonce = doc.querySelector(
        'script[data-n3xn-proxy-eruda][nonce],script[data-n3xn-runtime-devtools][nonce],' +
        'script[data-n3xn-proxy-eruda][data-nonce],script[data-n3xn-runtime-devtools][data-nonce]'
      );
      const inheritedNonce = bootNonce?.nonce || bootNonce?.getAttribute("data-nonce") ||
        doc.querySelector("script[nonce]")?.nonce;
      if (inheritedNonce) script.nonce = inheritedNonce;
      script.textContent = source;
      const parent = doc.head || doc.documentElement;
      if (!parent) {
        win.__penguinErudaLoading = false;
        return;
      }
      parent.appendChild(script);
      script.remove();
      win.__penguinErudaLoading = false;
      if (win.eruda) {
        if (!initializeErudaHidden()) {
          console.warn("[Penguin Pop Out] Eruda bundle executed, but initialization did not complete.");
        } else {
          console.info("[Penguin Pop Out] Eruda initialized in the proxied page.");
        }
      } else {
        win.__penguinErudaLoading = false;
        if (win.__n3xnDiagnosticCapture) win.__n3xnDiagnosticCapture.restoreToNative();
        console.warn("[Penguin Pop Out] Eruda bundle ran without exposing window.eruda; the page CSP may have blocked inline execution.");
      }
    }).catch((error) => {
      // Opaque srcdoc sandboxes have origin "null", so a CORS fetch may be
      // rejected even though a classic script resource is permitted.
      if (win.location && win.location.origin === "null") {
        const fallback = doc.createElement("script");
        fallback.async = true;
        fallback.dataset.n3xnErudaBundleFallback = "1";
        const assetWindow = getN3xnShellWindow(win);
        fallback.src = new URL("/eruda/eruda.js", assetWindow.location.origin).href;
        fallback.onload = () => {
          win.__penguinErudaLoading = false;
          initializeErudaHidden();
        };
        fallback.onerror = () => {
          win.__penguinErudaLoading = false;
          if (win.__n3xnDiagnosticCapture) win.__n3xnDiagnosticCapture.restoreToNative();
          console.warn("[Penguin Pop Out] Eruda script fallback failed:", fallback.src);
        };
        (doc.head || doc.documentElement).appendChild(fallback);
        return;
      }
      win.__penguinErudaLoading = false;
      if (win.__n3xnDiagnosticCapture) win.__n3xnDiagnosticCapture.restoreToNative();
      console.warn("[Penguin Pop Out] Could not load Eruda bundle:", error);
    });
    return true;
  } catch (error) {
    console.debug("[Penguin Pop Out] Eruda injection unavailable in this frame:", error);
    return false;
  }
}

// Preload on this document but keep the Eruda panel hidden until its entry button is clicked.
installPenguinEruda(document, false);

// Bootstrap Eruda inside each same-origin accessible child document.
// Running the script as a child-document script gives Eruda the correct window,
// document, DOM, storage, frame tree, and resource context.
(function installDexXIframeBootstrap(){
  const win=window,doc=document;
  if(win.__dexxIframeBootstrapInstalled)return;
  win.__dexxIframeBootstrapInstalled=true;
  const seen=new WeakSet();
  const boot=frame=>{
    if(!frame||seen.has(frame))return;
    seen.add(frame);
    const attempt=()=>{
      try{
        const child=frame.contentDocument,childWindow=frame.contentWindow;
        if(!child||!childWindow||!child.documentElement)return;
        if(childWindow.__penguinErudaReady||childWindow.__penguinErudaLoading||
           child.querySelector('script[data-penguin-eruda-host],script[data-n3xn-runtime-devtools]'))return;
        const script=child.createElement("script");
        const base=(win.location.origin&&win.location.origin!=="null")?win.location.origin:
          (win.parent&&win.parent.location.origin);
        if(!base||base==="null")return;
        script.src=new URL("/js/penguin-eruda.js",base).href;
        script.async=false;
        script.dataset.penguinErudaHost="1";
        const nonce=doc.querySelector("script[nonce]")?.nonce;
        if(nonce)script.nonce=nonce;
        (child.head||child.documentElement).appendChild(script);
      }catch(_){}
    };
    frame.addEventListener("load",attempt,{passive:true});
    attempt();
  };
  const scan=root=>{try{if(root?.matches?.("iframe,frame"))boot(root);root.querySelectorAll?.("iframe,frame").forEach(boot)}catch(_){}};
  scan(doc);
  try{
    const pending=new Set();let scanFrame=0;
    const observer=new MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes||[])if(node.nodeType===1)pending.add(node);
      if(scanFrame||!pending.size)return;
      scanFrame=win.requestAnimationFrame(()=>{
        scanFrame=0;const batch=Array.from(pending);pending.clear();
        for(const node of batch)scan(node);
      });
    });
    observer.observe(doc.documentElement||doc,{childList:true,subtree:true});
    win.__dexxIframeBootstrapObserver=observer;
  }catch(_){}
})();
