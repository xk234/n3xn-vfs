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
let initPhase = "idle";
let initError = null;

function reportInit(phase, detail = null, level = "info") {
  initPhase = phase;
  if (phase !== "failed") initError = null;
  const payload = { phase, detail: detail == null ? null : String(detail), at: Date.now() };
  window.__n3xnScramjetStatus = { ...payload, ready: phase === "ready", error: initError };
  try { window.__n3xnRuntimeMonitor?.push("scramjet-init", payload, "scramjet"); } catch (_) {}
  try { (console[level] || console.info).call(console, "[n3xn proxy]", phase, detail || ""); } catch (_) {}
}

async function waitForScramjetWorkerBootstrap(serviceWorker) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(new Error("Timed out waiting for service-worker Scramjet database initialization."));
    }, 12000);
    channel.port1.onmessage = event => {
      clearTimeout(timer);
      channel.port1.close();
      const result = event.data || {};
      if (result.ready) resolve(result);
      else reject(new Error(result.error || "Scramjet service worker initialization failed."));
    };
    try { serviceWorker.postMessage({ type: "N3XN_SCRAMJET_BOOTSTRAP" }, [channel.port2]); }
    catch (error) { clearTimeout(timer); channel.port1.close(); reject(error); }
  });
}

if (typeof navigator !== "undefined" && navigator.serviceWorker) {
  navigator.serviceWorker.addEventListener("message", event => {
    if (event.data?.type === "N3XN_SCRAMJET_DB_RESET") {
      try { window.__n3xnScramjetController?.db?.close(); } catch (_) {}
    }
  });
}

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
    let stage = "waiting-for-service-worker";
    try {
      reportInit(stage);
      const serviceWorker = await waitForServiceWorkerControl();
      stage = "repairing-scramjet-database";
      reportInit(stage, "Checking required IndexedDB stores");
      await waitForScramjetWorkerBootstrap(serviceWorker);
      stage = "loading-scramjet-controller";
      reportInit(stage);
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
    window.__n3xnScramjetController = controller;
    stage = "initializing-scramjet-controller";
    reportInit(stage, "Opening repaired $scramjet database");
    await controller.init();
    stage = "loading-bare-mux";
    reportInit(stage);
    const BareMux = await import(BARE_MUX_URL);
    stage = "connecting-bare-mux-shared-worker";
    reportInit(stage);
    bareMuxConnection = new BareMux.BareMuxConnection(new URL("bareworker.js", base).href);
    stage = "setting-wisp-transport";
    reportInit(stage, wisp);
    await Promise.race([
      bareMuxConnection.setTransport(EPOXY_URL, [{ wisp }]),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Bare-Mux transport setup timed out after 15 seconds")), 15000))
    ]);
    activeWisp = wisp;
    window.__n3xnScramjetReady = true;
    window.__n3xnScramjetPrefix = PREFIX;
    reportInit("ready", "Scramjet controller and Bare-Mux transport are initialized");
    return controller;
    } catch (error) {
      initError = error?.stack || error?.message || String(error);
      reportInit("failed", stage + ": " + initError, "error");
      throw error;
    }
  })().catch((error) => {
    try { controller?.db?.close(); } catch (_) {}
    initPromise = null;
    controller = null;
    window.__n3xnScramjetController = null;
    bareMuxConnection = null;
    activeWisp = null;
    window.__n3xnScramjetReady = false;
    window.__n3xnScramjetStatus = { phase: "failed", ready: false, error: initError || error?.message || String(error), at: Date.now() };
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
    phase: initPhase,
    error: initError,
    wisp: activeWisp,
    prefix: PREFIX,
    offlineCache: "n3xn-scramjet-offline-v1"
  };
}

if (typeof window !== "undefined") window.n3xnOfflineProxy = { initialize, setWisp, createFrame, openUrl, getStatus };
