/**
 * n3xn Scramjet runtime bridge.
 * The root n3xn service worker owns fetch interception; /scramjet/ owns the
 * controller assets, Bare-Mux worker, browser UI, and app-facing APIs.
 */
const DEFAULT_WISP = "wss://wisp.mercurywork.shop/";
const BARE_MUX_URL = "https://cdn.jsdelivr.net/npm/@mercuryworkshop/bare-mux@2.1.9/dist/index.mjs";
const EPOXY_URL = "https://cdn.jsdelivr.net/npm/@mercuryworkshop/epoxy-transport@2.1.28/dist/index.mjs";
const BASE = new URL("../scramjet/", import.meta.url);
const PREFIX = new URL("proxy/", BASE).pathname;
const WASM_URL = new URL("../scramjet.wasm.wasm", BASE).href;
const WISP_KEY = "n3xn_scramjet_wisp";
const BUILTIN_WISPS = [
  "wss://wisp.mercurywork.shop/",
  "wss://anura.pro/",
  "wss://hurt-agata-liventcord-api-7072e9a6.koyeb.app/",
  "wss://reeyukiwisp.onrender.com/"
];

let initPromise = null;
let controller = null;
let bareMuxConnection = null;
let activeWisp = null;
let initPhase = "idle";
let initError = null;
const initScripts = new Map();
const frameLoadHooks = new Set();
const frameRecords = new WeakMap();

function reportInit(phase, detail = null, level = "info") {
  initPhase = phase;
  if (phase !== "failed") initError = null;
  const payload = { phase, detail: detail == null ? null : String(detail), at: Date.now() };
  if (typeof window !== "undefined") {
    window.__n3xnScramjetStatus = { ...payload, ready: phase === "ready", error: initError };
  }
  try { window.__n3xnRuntimeMonitor?.push("scramjet-init", payload, "scramjet"); } catch (_) {}
  try { (console[level] || console.info).call(console, "[n3xn Scramjet]", phase, detail || ""); } catch (_) {}
}

function timeout(promise, label, ms = 15000) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label + " timed out after " + ms + "ms")), ms); })
  ]).finally(() => clearTimeout(timer));
}

async function waitForServiceWorkerControl() {
  if (!("serviceWorker" in navigator)) throw new Error("Service workers are unavailable");
  await timeout(navigator.serviceWorker.ready, "n3xn service worker activation", 15000);
  if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;
  await timeout(new Promise((resolve) => {
    const changed = () => {
      if (!navigator.serviceWorker.controller) return;
      navigator.serviceWorker.removeEventListener("controllerchange", changed);
      resolve();
    };
    navigator.serviceWorker.addEventListener("controllerchange", changed);
  }), "n3xn service worker control", 15000);
  return navigator.serviceWorker.controller;
}

async function waitForScramjetWorkerBootstrap(serviceWorker) {
  return timeout(new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(new Error("Timed out waiting for the root service worker's Scramjet bootstrap."));
    }, 12000);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      channel.port1.close();
      const result = event.data || {};
      if (result.ready) resolve(result);
      else reject(new Error(result.error || "Scramjet service-worker initialization failed."));
    };
    try { serviceWorker.postMessage({ type: "N3XN_SCRAMJET_BOOTSTRAP" }, [channel.port2]); }
    catch (error) { clearTimeout(timer); channel.port1.close(); reject(error); }
  }), "Scramjet worker bootstrap", 13000);
}

function loadScramjetBundle() {
  if (typeof window.$scramjetLoadController === "function") return Promise.resolve();
  return timeout(new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("scramjet.all.js", BASE).href;
    script.async = true;
    script.onload = () => typeof window.$scramjetLoadController === "function"
      ? resolve()
      : reject(new Error("Scramjet bundle did not expose $scramjetLoadController"));
    script.onerror = () => reject(new Error("Could not load " + script.src));
    document.head.appendChild(script);
  }), "Scramjet controller bundle", 20000);
}

async function configureTransport(wisp) {
  if (!bareMuxConnection) throw new Error("Bare-Mux is not initialized");
  if (activeWisp === wisp) return activeWisp;
  await timeout(
    bareMuxConnection.setTransport(EPOXY_URL, [{ wisp }]),
    "Bare-Mux transport setup",
    20000
  );
  activeWisp = wisp;
  try { localStorage.setItem(WISP_KEY, wisp); } catch (_) {}
  return activeWisp;
}

export async function initialize({ wisp } = {}) {
  const desiredWisp = wisp || (() => { try { return localStorage.getItem(WISP_KEY) || DEFAULT_WISP; } catch (_) { return DEFAULT_WISP; } })();
  if (controller && bareMuxConnection) {
    if (activeWisp !== desiredWisp) await configureTransport(desiredWisp);
    return controller;
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    let stage = "waiting-for-root-service-worker";
    try {
      reportInit(stage);
      const serviceWorker = await waitForServiceWorkerControl();
      stage = "checking-scramjet-worker-database";
      reportInit(stage);
      await waitForScramjetWorkerBootstrap(serviceWorker);
      stage = "loading-controller-bundle";
      reportInit(stage);
      await loadScramjetBundle();

      const { ScramjetController } = window.$scramjetLoadController();
      if (typeof ScramjetController !== "function") throw new Error("ScramjetController is unavailable");
      stage = "initializing-controller";
      reportInit(stage, "Using the n3xn root service worker and /scramjet/proxy/ route");
      controller = new ScramjetController({
        prefix: PREFIX,
        files: {
          wasm: WASM_URL,
          all: new URL("scramjet.all.js", BASE).href,
          sync: new URL("scramjet.sync.js", BASE).href
        }
      });
      window.__n3xnScramjetController = controller;
      await timeout(controller.init(), "Scramjet controller initialization", 25000);

      stage = "loading-bare-mux";
      reportInit(stage);
      const BareMux = await timeout(import(BARE_MUX_URL), "Bare-Mux module load", 20000);
      if (typeof BareMux.BareMuxConnection !== "function") throw new Error("BareMuxConnection export is missing");
      stage = "connecting-bare-mux-shared-worker";
      reportInit(stage);
      bareMuxConnection = new BareMux.BareMuxConnection(new URL("bareworker.js", BASE).href);
      stage = "configuring-wisp-transport";
      reportInit(stage, desiredWisp);
      await configureTransport(desiredWisp);

      window.__n3xnScramjetReady = true;
      window.__n3xnScramjetPrefix = PREFIX;
      reportInit("ready", "Scramjet controller, root SW, and Bare-Mux are connected");
      return controller;
    } catch (error) {
      initError = error?.stack || error?.message || String(error);
      reportInit("failed", stage + ": " + initError, "error");
      throw error;
    }
  })().catch((error) => {
    try { controller?.db?.close?.(); } catch (_) {}
    initPromise = null;
    controller = null;
    bareMuxConnection = null;
    activeWisp = null;
    window.__n3xnScramjetController = null;
    window.__n3xnScramjetReady = false;
    throw error;
  });
  return initPromise;
}

export async function setWisp(wisp = DEFAULT_WISP) {
  if (!/^wss?:\/\//i.test(String(wisp))) throw new TypeError("Wisp URL must use ws:// or wss://");
  if (!bareMuxConnection) await initialize({ wisp });
  else await configureTransport(String(wisp));
  return activeWisp;
}

function getFrameElement(frame) {
  return frame?.frame || frame?.iframe || frame;
}

function injectIntoFrame(frame, kind, source, options = {}) {
  const iframe = getFrameElement(frame);
  const win = iframe?.contentWindow;
  if (!win) throw new Error("Frame has no accessible contentWindow");
  let doc;
  try { doc = win.document; } catch (_) { throw new Error("The proxied frame is not same-origin accessible at this moment"); }
  if (!doc?.documentElement) throw new Error("Frame document is not ready yet");
  const node = doc.createElement(kind === "script" ? "script" : "style");
  if (options.id) node.id = String(options.id);
  if (kind === "script") {
    if (options.src) {
      node.src = String(options.src);
      node.async = options.async !== false;
    } else {
      node.textContent = String(source ?? "");
    }
    if (options.type) node.type = options.type;
  } else {
    node.textContent = String(source ?? "");
  }
  (doc.head || doc.documentElement).appendChild(node);
  return node;
}

function attachFrameHooks(frame) {
  const iframe = getFrameElement(frame);
  if (!iframe || frameRecords.has(iframe)) return;
  const record = { frame, iframe, lastUrl: "" };
  frameRecords.set(iframe, record);
  iframe.addEventListener("load", () => {
    record.lastUrl = iframe.src || "";
    for (const [id, source] of initScripts) {
      try { injectIntoFrame(frame, "script", source, { id }); }
      catch (error) { console.warn("[n3xn Scramjet] init-script injection failed:", id, error); }
    }
    for (const hook of frameLoadHooks) {
      try { hook({ frame, iframe, url: record.lastUrl }); }
      catch (error) { console.warn("[n3xn Scramjet] frame-load hook failed:", error); }
    }
  });
}

export async function createFrame(container, url = "", options = {}) {
  const instance = await initialize(options);
  if (!container || typeof container.appendChild !== "function") throw new TypeError("createFrame requires a DOM container");
  const frame = instance.createFrame();
  const iframe = getFrameElement(frame);
  if (!iframe) throw new Error("Scramjet createFrame() did not return an iframe");
  iframe.title = options.title || "n3xn proxied application";
  iframe.referrerPolicy = "no-referrer";
  iframe.style.width = "100%";
  iframe.style.height = "100%";
  iframe.style.border = "0";
  iframe.setAttribute("allow", options.allow || "fullscreen; autoplay; clipboard-read; clipboard-write; gamepad");
  attachFrameHooks(frame);
  container.appendChild(iframe);
  if (url) frame.go(String(url));
  return frame;
}

export async function openUrl(container, url, options = {}) {
  return createFrame(container, url, options);
}

export function injectScript(frame, source, options = {}) {
  return injectIntoFrame(frame, "script", source, options);
}
export function injectStyle(frame, css, options = {}) {
  return injectIntoFrame(frame, "style", css, options);
}
export function evaluate(frame, source) {
  const iframe = getFrameElement(frame);
  try {
    const win = iframe.contentWindow;
    if (!win || !win.document) throw new Error("Frame is not ready or is not same-origin");
    return win.eval(String(source));
  } catch (error) {
    throw new Error("Scramjet evaluate failed: " + (error?.message || error));
  }
}
export function registerInitScript(source, id = "n3xn-app-init") {
  initScripts.set(String(id), String(source));
  return () => initScripts.delete(String(id));
}
export function onFrameLoad(callback) {
  if (typeof callback !== "function") throw new TypeError("onFrameLoad requires a function");
  frameLoadHooks.add(callback);
  return () => frameLoadHooks.delete(callback);
}
export function getStatus() {
  return {
    ready: !!controller && !!bareMuxConnection,
    phase: initPhase,
    error: initError,
    wisp: activeWisp,
    prefix: PREFIX,
    controllerAssets: new URL(".", BASE).href,
    wasm: WASM_URL,
    offlineCache: "n3xn-scramjet-offline-v1"
  };
}
export function getController() { return controller; }
export function getBareMuxConnection() { return bareMuxConnection; }

const api = {
  initialize, setWisp, createFrame, openUrl, injectScript, injectStyle,
  evaluate, registerInitScript, onFrameLoad, getStatus, getController,
  getBareMuxConnection
};
if (typeof window !== "undefined") {
  window.n3xnOfflineProxy = api;
  window.n3xn = window.n3xn || {};
  window.n3xn.scramjet = api;
}
