/**
 * n3xn static Scramjet offline proxy bridge.
 * Scramjet rewrites proxied documents and subresource URLs; the root service
 * worker caches the rewritten responses so previously visited pages can replay
 * offline without Cloudflare Pages Functions.
 */
const DEFAULT_WISP = "wss://wisp.mercurywork.shop/";
const BARE_MUX_URL = "https://cdn.jsdelivr.net/npm/@mercuryworkshop/bare-mux@2.1.9/dist/index.mjs";
const EPOXY_URL = "https://cdn.jsdelivr.net/npm/@mercuryworkshop/epoxy-transport@2.1.28/dist/index.mjs";
const PREFIX = new URL("../__n3xn_scramjet__/", import.meta.url).pathname;
let initPromise = null;
let controller = null;
let bareMuxConnection = null;
let activeWisp = null;

function loadScramjetBundle() {
  if (typeof window.$scramjetLoadController === "function") return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("../scramjet/scramjet.all.js", import.meta.url).href;
    script.async = true;
    script.onload = () => typeof window.$scramjetLoadController === "function"
      ? resolve()
      : reject(new Error("Scramjet controller bundle did not expose its loader"));
    script.onerror = () => reject(new Error("Could not load the local Scramjet bundle"));
    document.head.appendChild(script);
  });
}

async function waitForServiceWorkerControl() {
  if (!("serviceWorker" in navigator)) throw new Error("Service workers are unavailable");
  await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      navigator.serviceWorker.removeEventListener("controllerchange", changed);
      reject(new Error("n3xn service worker has not taken control yet; reload once and retry"));
    }, 10000);
    function changed() {
      if (!navigator.serviceWorker.controller) return;
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener("controllerchange", changed);
      resolve();
    }
    navigator.serviceWorker.addEventListener("controllerchange", changed);
  });
  return navigator.serviceWorker.controller;
}

export async function initialize({ wisp = DEFAULT_WISP } = {}) {
  if (controller && bareMuxConnection) {
    if (activeWisp !== wisp) {
      await bareMuxConnection.setTransport(EPOXY_URL, [{ wisp }]);
      activeWisp = wisp;
    }
    return controller;
  }
  if (initPromise) return initPromise;
  initPromise = (async () => {
    await waitForServiceWorkerControl();
    await loadScramjetBundle();
    const { ScramjetController } = window.$scramjetLoadController();
    if (typeof ScramjetController !== "function") throw new Error("ScramjetController is unavailable");
    const base = new URL("../scramjet/", import.meta.url);
    controller = new ScramjetController({
      prefix: PREFIX,
      files: {
        wasm: new URL("scramjet.wasm.wasm", base).href,
        all: new URL("scramjet.all.js", base).href,
        sync: new URL("scramjet.sync.js", base).href
      }
    });
    await controller.init();
    const BareMux = await import(BARE_MUX_URL);
    bareMuxConnection = new BareMux.BareMuxConnection(new URL("bareworker.js", base).href);
    await bareMuxConnection.setTransport(EPOXY_URL, [{ wisp }]);
    activeWisp = wisp;
    window.__n3xnScramjetReady = true;
    window.__n3xnScramjetPrefix = PREFIX;
    return controller;
  })().catch((error) => {
    initPromise = null;
    controller = null;
    bareMuxConnection = null;
    activeWisp = null;
    window.__n3xnScramjetReady = false;
    throw error;
  });
  return initPromise;
}

export async function setWisp(wisp = DEFAULT_WISP) {
  if (!bareMuxConnection) await initialize({ wisp });
  else if (activeWisp !== wisp) {
    await bareMuxConnection.setTransport(EPOXY_URL, [{ wisp }]);
    activeWisp = wisp;
  }
  return activeWisp;
}

export async function createFrame(container, url = "", options = {}) {
  const instance = await initialize(options);
  if (!container || typeof container.appendChild !== "function") {
    throw new TypeError("createFrame requires a DOM container element");
  }
  const frame = instance.createFrame();
  frame.frame.title = options.title || "n3xn proxied application";
  frame.frame.referrerPolicy = "no-referrer";
  frame.frame.style.width = "100%";
  frame.frame.style.height = "100%";
  frame.frame.style.border = "0";
  frame.frame.setAttribute("allow", options.allow || "fullscreen; autoplay; clipboard-read; clipboard-write");
  container.appendChild(frame.frame);
  if (url) frame.go(String(url));
  return frame;
}

export async function openUrl(container, url, options = {}) {
  return createFrame(container, url, options);
}

export function getStatus() {
  return {
    ready: !!controller && !!bareMuxConnection,
    wisp: activeWisp,
    prefix: PREFIX,
    offlineCache: "n3xn-scramjet-offline-v1"
  };
}

if (typeof window !== "undefined") window.n3xnOfflineProxy = { initialize, setWisp, createFrame, openUrl, getStatus };
