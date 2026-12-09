/**
 * PenguinProxy-compatible Eruda integration for n3xn VFS.
 * Loads the same pinned Eruda bundle and initializes it hidden, so the
 * floating entry button / toolbar action are the only ways to reveal it.
 */
const ERUDA_URL = new URL("/eruda/eruda.js", window.location.href).href;
let bundlePromise = null;
let initPromise = null;

function fetchBundle() {
  if (!bundlePromise) {
    bundlePromise = fetch(ERUDA_URL, {
      mode: "cors",
      credentials: "omit",
      cache: "force-cache",
    }).then((response) => {
      if (!response.ok) throw new Error("Local /eruda/eruda.js returned HTTP " + response.status);
      return response.text();
    }).then((source) => {
      if (!source || source.length < 10000) throw new Error("Eruda bundle was empty or incomplete");
      return source;
    }).catch((error) => {
      bundlePromise = null;
      throw error;
    });
  }
  return bundlePromise;
}

function loadClassicBundle() {
  if (window.eruda) return Promise.resolve();
  return fetchBundle().then((source) => new Promise((resolve, reject) => {
    const blobUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    const script = document.createElement("script");
    script.async = true;
    script.src = blobUrl;
    const release = () => URL.revokeObjectURL(blobUrl);
    script.onload = () => {
      window.setTimeout(release, 1000);
      resolve();
    };
    script.onerror = () => {
      release();
      reject(new Error("Eruda bundle could not execute in this document"));
    };
    (document.head || document.documentElement).appendChild(script);
  }));
}

function applyPenguinDefaults() {
  const eruda = window.eruda;
  if (!eruda || eruda._isInit !== true) return;
  const consoleTool = eruda.get("console");
  if (consoleTool?.config?.set) {
    const settings = {
      asyncRender: true,
      jsExecution: true,
      catchGlobalErr: true,
      overrideConsole: true,
      displayIfErr: false,
      displayExtraInfo: true,
      displayUnenumerable: true,
      displayGetterVal: true,
      lazyEvaluation: true,
      maxLogNum: "infinite",
    };
    Object.entries(settings).forEach(([key, value]) => consoleTool.config.set(key, value));
  }
  const elementsTool = eruda.get("elements");
  if (elementsTool?.config?.set) {
    elementsTool.config.set("overrideEventTarget", true);
  }
}

export async function openEruda() {
  // The global PenguinProxy preload owns this document when it is present.
  if (window.eruda && window.__penguinErudaReady && window.eruda._isInit === true) {
    window.eruda.show();
    window.__n3xnErudaVisible = true;
    return window.eruda;
  }
  if (window.__n3xnErudaInitPromise) {
    await window.__n3xnErudaInitPromise;
    if (window.eruda && window.eruda._isInit === true) {
      window.__n3xnErudaReady = true;
      window.eruda.show();
      window.__n3xnErudaVisible = true;
      return window.eruda;
    }
  }
  if (!initPromise) {
    initPromise = (async () => {
      await loadClassicBundle();
      if (!window.__n3xnErudaInitPromise) {
        window.__n3xnErudaInitPromise = Promise.resolve().then(() => {
          if (window.eruda._isInit !== true) {
            window.eruda.init({
              tool: ["console", "elements", "network", "resources", "sources", "info", "snippets"],
              useShadowDom: true,
              autoScale: true,
              defaults: {
                theme: "AMOLED",
                transparency: 0.71,
                displaySize: 46,
              },
            });
          }
          if (window.eruda._isInit !== true) throw new Error("Eruda init() did not complete.");
          window.__n3xnErudaInitialized = true;
          applyPenguinDefaults();
          window.__n3xnErudaReady = true;
          return window.eruda;
        }).catch((error) => {
          window.__n3xnErudaInitPromise = null;
          throw error;
        });
      }
      await window.__n3xnErudaInitPromise;
      return window.eruda;
    })().catch((error) => {
      initPromise = null;
      throw error;
    });
  }
  const eruda = await initPromise;
  eruda.show();
  return eruda;
}

export function toggleEruda() {
  const instance = window.eruda;
  if (instance && instance._isInit === true &&
      (window.__n3xnErudaReady || window.__penguinErudaReady || window.__n3xnErudaInitialized)) {
    // Trust Eruda's own visibility state. Its floating entry button can open
    // the panel independently of this module, so a mirrored boolean goes stale.
    const visible = typeof instance._isShow === "boolean"
      ? instance._isShow
      : !!window.__n3xnErudaVisible;
    if (visible) {
      instance.hide();
      window.__n3xnErudaVisible = false;
      return Promise.resolve(false);
    }
    instance.show();
    window.__n3xnErudaVisible = true;
    return Promise.resolve(true);
  }
  window.__n3xnErudaVisible = true;
  return openEruda().then(() => {
    window.__n3xnErudaVisible = true;
    return true;
  });
}
