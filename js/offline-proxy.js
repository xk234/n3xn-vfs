/**
 * n3xn Scramjet runtime bridge.
 * The root n3xn service worker owns fetch interception; /scramjet/ owns the
 * controller assets, Bare-Mux worker, browser UI, and app-facing APIs.
 */
export const DEFAULT_WISP = "wss://hurt-agata-liventcord-api-7072e9a6.koyeb.app/";
const BARE_MUX_URL = "https://cdn.jsdelivr.net/npm/@mercuryworkshop/bare-mux@2.1.7/dist/index.mjs";
const EPOXY_URL = "https://cdn.jsdelivr.net/npm/@mercuryworkshop/epoxy-transport@2.1.28/dist/index.mjs";
const BASE = new URL("../scramjet/", import.meta.url);
const PREFIX = new URL("proxy/", BASE).pathname;
const WASM_URL = new URL("../scramjet.wasm.wasm", BASE).href;
const WISP_KEY = "n3xn_scramjet_wisp";
const URL_SHUFFLE_STORAGE_KEY = "n3xn_scramjet_url_shuffle";
const ROUTE_SHUFFLE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
let routeShuffleEnabled = (() => {
  try { return localStorage.getItem(URL_SHUFFLE_STORAGE_KEY) !== "0"; }
  catch (_) { return true; }
})();

function n3xnCodecRandom(seed) {
  let state = seed >>> 0;
  return function() {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return state >>> 0;
  };
}
function n3xnCodecBytesToB64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function n3xnCodecB64ToBytes(value) {
  let base64 = String(value).replace(/-/g, "+").replace(/_/g, "/");
  base64 += "=".repeat((4 - base64.length % 4) % 4);
  const binary = atob(base64), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
function n3xnCodecChecksum(bytes) {
  let hash = 0x811c9dc5;
  for (const byte of bytes) { hash ^= byte; hash = Math.imul(hash, 0x01000193) >>> 0; }
  return hash.toString(16).padStart(8, "0");
}
function n3xnCodecTransform(chars, nonce, reverse = false) {
  const multipliers = [5, 13, 17, 29], inverses = [13, 5, 49, 53];
  if (!reverse) {
    for (let round = 0; round < 4; round++) {
      for (let i = 0; i < chars.length; i++) {
        const shift = (((nonce >>> ((round * 5) % 24)) & 63) + Math.imul(i, 17 + round * 6) + round * 29) & 63;
        chars[i] = (chars[i] * multipliers[round] + shift) & 63;
      }
    }
  } else {
    for (let round = 3; round >= 0; round--) {
      for (let i = 0; i < chars.length; i++) {
        const shift = (((nonce >>> ((round * 5) % 24)) & 63) + Math.imul(i, 17 + round * 6) + round * 29) & 63;
        chars[i] = (Math.imul((chars[i] - shift + 64) & 63, inverses[round])) & 63;
      }
    }
  }
}
function n3xnCodecShuffle(chars, nonce, reverse = false) {
  const random = n3xnCodecRandom((nonce ^ 0x9e3779b9) >>> 0);
  const swaps = [];
  for (let i = chars.length - 1; i > 0; i--) swaps.push([i, random() % (i + 1)]);
  if (!reverse) {
    for (const [i, j] of swaps) [chars[i], chars[j]] = [chars[j], chars[i]];
  } else {
    for (let k = swaps.length - 1; k >= 0; k--) {
      const [i, j] = swaps[k]; [chars[i], chars[j]] = [chars[j], chars[i]];
    }
  }
}
function n3xnCodecXor(bytes, nonce) {
  let state = (nonce ^ 0xa5c31e27) >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    bytes[i] ^= state & 255;
  }
  return bytes;
}
function shuffleRoutePayloadV2(value) {
  const bytes = new TextEncoder().encode(String(value));
  const nonceBytes = new Uint32Array(1);
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(nonceBytes);
  else nonceBytes[0] = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  const nonce = nonceBytes[0] >>> 0;
  const cipher = n3xnCodecXor(bytes.slice(), nonce);
  const chars = Array.from(n3xnCodecBytesToB64(cipher), ch => ROUTE_SHUFFLE_ALPHABET.indexOf(ch));
  n3xnCodecShuffle(chars, nonce, false);
  n3xnCodecTransform(chars, nonce, false);
  const payload = chars.map(index => ROUTE_SHUFFLE_ALPHABET[index]).join("");
  return "~n2." + nonce.toString(16).padStart(8, "0") + "." + payload + "." + n3xnCodecChecksum(bytes);
}
function unshuffleRoutePayload(value) {
  const raw = String(value || "");
  const n3xnDecoded = n3xnUnshuffleRoutePayload(raw);
  if (n3xnDecoded !== null) return n3xnDecoded;
  if (raw.startsWith("~n1")) {
    const shuffled = raw.slice(3);
    let base64 = "";
    for (let i = 0; i < shuffled.length; i++) {
      const value = ROUTE_SHUFFLE_ALPHABET.indexOf(shuffled[i]);
      if (value < 0) throw new Error("Invalid legacy shuffled Scramjet route");
      base64 += ROUTE_SHUFFLE_ALPHABET[(((value - (i * 17 + 29)) * 13) % 64 + 64) % 64];
    }
    return new TextDecoder().decode(n3xnCodecB64ToBytes(base64));
  }
  const match = /^~n2\.([0-9a-f]{8})\.([A-Za-z0-9_-]*)\.([0-9a-f]{8})$/i.exec(raw);
  if (!match) throw new Error("Unknown or malformed n3xn shuffled route");
  const nonce = parseInt(match[1], 16) >>> 0;
  const chars = Array.from(match[2], ch => ROUTE_SHUFFLE_ALPHABET.indexOf(ch));
  if (chars.some(index => index < 0)) throw new Error("Invalid shuffled route alphabet");
  n3xnCodecTransform(chars, nonce, true);
  n3xnCodecShuffle(chars, nonce, true);
  const bytes = n3xnCodecXor(n3xnCodecB64ToBytes(chars.map(index => ROUTE_SHUFFLE_ALPHABET[index]).join("")), nonce);
  if (n3xnCodecChecksum(bytes) !== match[3].toLowerCase()) throw new Error("Shuffled route integrity check failed");
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}


const N3XN_SHUFFLE_BASE = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz~-";
function n3xnShuffleRng(seed) {
  let state = seed >>> 0;
  if (!state) state = 0x6d2b79f5;
  return () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return state >>> 0; };
}
function n3xnShuffleDictionary(nonce) {
  const chars = N3XN_SHUFFLE_BASE.split("");
  const random = n3xnShuffleRng((nonce ^ 0x9e3779b9) >>> 0);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = random() % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
function n3xnShuffleString(value, dictionary, reverse = false) {
  const input = String(value);
  let output = "";
  for (let i = 0; i < input.length; i++) {
    const char = input.charAt(i);
    if (char === "%" && i + 2 < input.length && /^[0-9a-f]{2}$/i.test(input.slice(i + 1, i + 3))) {
      output += input.slice(i, i + 3); i += 2; continue;
    }
    const index = reverse ? dictionary.indexOf(char) : N3XN_SHUFFLE_BASE.indexOf(char);
    if (index < 0) { output += char; continue; }
    const shifted = ((index + (reverse ? -i : i)) % N3XN_SHUFFLE_BASE.length + N3XN_SHUFFLE_BASE.length) % N3XN_SHUFFLE_BASE.length;
    output += reverse ? N3XN_SHUFFLE_BASE.charAt(shifted) : dictionary.charAt(shifted);
  }
  return output;
}
function n3xnShuffleRoutePayload(value) {
  const bytes = new Uint32Array(1);
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(bytes);
  else bytes[0] = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  const nonce = (bytes[0] || 0x6d2b79f5) >>> 0;
  return "_n3" + nonce.toString(16).padStart(8, "0") + "_" +
    n3xnShuffleString(value, n3xnShuffleDictionary(nonce), false);
}
function n3xnUnshuffleRoutePayload(value) {
  const raw = String(value || "");
  const match = /^_n3([0-9a-f]{8})_/i.exec(raw);
  if (!match) return null;
  const nonce = parseInt(match[1], 16) >>> 0;
  return n3xnShuffleString(raw.slice(match[0].length), n3xnShuffleDictionary(nonce), true);
}

export function isUrlShuffleEnabled() { return routeShuffleEnabled; }
export function setUrlShuffleEnabled(enabled) {
  routeShuffleEnabled = !!enabled;
  try { localStorage.setItem(URL_SHUFFLE_STORAGE_KEY, routeShuffleEnabled ? "1" : "0"); } catch (_) {}
  return routeShuffleEnabled;
}
function installUrlShuffler(instance) {
  if (!instance || instance.__n3xnUrlShufflerInstalled) return;
  const encode = instance.encodeUrl.bind(instance);
  const decode = instance.decodeUrl.bind(instance);
  Object.defineProperty(instance, "__n3xnUrlShufflerInstalled", { value: true });
  instance.encodeUrl = function(input) {
    const route = encode(input);
    if (!routeShuffleEnabled || typeof route !== "string" || !route.startsWith(PREFIX)) return route;
    const hashAt = route.indexOf("#");
    const base = hashAt < 0 ? route : route.slice(0, hashAt);
    const hash = hashAt < 0 ? "" : route.slice(hashAt);
    const payload = base.slice(PREFIX.length);
    if (!payload || payload.startsWith("~n1") || payload.startsWith("~n2.") || payload.startsWith("_n3")) return route;
    return PREFIX + n3xnShuffleRoutePayload(payload) + hash;
  };
  instance.decodeUrl = function(input) {
    let raw = input instanceof URL ? input.href : String(input);
    try {
      const url = new URL(raw, location.origin);
      if (url.origin === location.origin && url.pathname.startsWith(PREFIX)) {
        const payload = url.pathname.slice(PREFIX.length);
        if (payload.startsWith("_n3") || payload.startsWith("~n1") || payload.startsWith("~n2.")) {
          url.pathname = PREFIX + unshuffleRoutePayload(payload);
          raw = url.href;
        }
      }
    } catch (_) {}
    return decode(raw);
  };
}
function localUrlToVfsUrl(value) {
  try {
    const url = new URL(String(value));
    if (!["file:", "vfs:", "n3xn:"].includes(url.protocol)) return null;
    let path = decodeURIComponent(url.pathname || "/").replace(/\\/g, "/");
    if (url.host && (url.protocol === "file:" ? url.host !== "localhost" : true)) path = "/" + url.host + path;
    const parts = path.split("/").filter(Boolean);
    if (parts.some(part => part === "." || part === "..")) throw new Error("Virtual file URL path traversal is not allowed");
    return location.origin + "/__n3xn__/vfs/" + parts.map(encodeURIComponent).join("/") + url.search + url.hash;
  } catch (error) {
    if (/^(?:file|vfs|n3xn):/i.test(String(value))) throw error;
    return null;
  }
}
// Pool copied from the uploaded GUST browser source. GUST's notes describe
// end-to-end file:// validation; this runtime still verifies each candidate
// against a real HTTP request from the current network before selecting it.
const BUILTIN_WISPS = [...new Set([
  "wss://hurt-agata-liventcord-api-7072e9a6.koyeb.app/",
  "wss://definitelyscience.com/wisp/",
  "wss://mages.io/wisp/",
  "wss://lichology.com/wisp/",
  "wss://motor-cycle-part.org/wisp/",
  "wss://wisp.terbiumon.top/wisp/",
  "wss://anura.pro/",
  "wss://nebulaproxy.io/wisp/",
  "wss://invisiproxy.com/wisp/",
  "wss://english.algebra.teacher.vocabulary.homework.forwardersoft.com/wisp/",
  "wss://dash.goip.de/wisp/",
  "wss://wisp.rhw.one/wisp/",
  "wss://area.forwardersoft.com/wisp/",
  "wss://truf.the-nest.at/wisp/",
  "wss://thoughts.forwardersoft.com/wisp/",
  "wss://wisp.mercurywork.shop/"
])];
const WISP_HEALTH_KEY = "n3xn_scramjet_wisp_health";
const WISP_FAILURE_COOLDOWN = 2 * 60 * 1000;
const wispHealth = (() => {
  try { return JSON.parse(localStorage.getItem(WISP_HEALTH_KEY) || "{}"); }
  catch (_) { return {}; }
})();
const wispCooldowns = new Map();

let initPromise = null;
let controller = null;
let bareMuxConnection = null;
let activeWisp = null;
let initPhase = "idle";
let initError = null;
const initScripts = new Map();
const frameLoadHooks = new Set();
const frameRecords = new WeakMap();

function saveWispHealth() {
  try { localStorage.setItem(WISP_HEALTH_KEY, JSON.stringify(wispHealth)); } catch (_) {}
}
function probeWispHandshake(url, ms = 3500) {
  return new Promise(resolve => {
    const started = performance.now();
    let socket, settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket?.close(); } catch (_) {}
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), ms);
    try { socket = new WebSocket(url); }
    catch (_) { finish(null); return; }
    socket.onopen = () => finish(performance.now() - started);
    socket.onerror = () => finish(null);
    socket.onclose = () => { if (!settled) finish(null); };
  });
}
async function probeCurrentTunnel(ms = 8000) {
  const serviceWorker = navigator.serviceWorker?.controller;
  if (!serviceWorker) throw new Error("Root service worker is not controlling this page");
  return timeout(new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(new Error("Wisp end-to-end probe timed out"));
    }, ms);
    channel.port1.onmessage = event => {
      clearTimeout(timer);
      channel.port1.close();
      const result = event.data || {};
      if (result.ok) resolve(result);
      else reject(new Error(result.error || ("Wisp HTTP probe failed: " + (result.status ?? "no response"))));
    };
    serviceWorker.postMessage({ type: "N3XN_SCRAMJET_PROBE" }, [channel.port2]);
  }), "Wisp end-to-end probe", ms + 500);
}
export function getWispPool() { return BUILTIN_WISPS.slice(); }
export async function selectWorkingWisp(preferred = null, { exclude = [], strict = false } = {}) {
  const now = Date.now();
  const candidates = strict ? [preferred] : [preferred, ...BUILTIN_WISPS];
  const all = [...new Set(candidates.filter(Boolean))].filter(url => {
    if (exclude.includes(url)) return false;
    const cooldown = wispCooldowns.get(url) || 0;
    const failedAt = wispHealth[url]?.failedAt || 0;
    return cooldown <= now && (!failedAt || now - failedAt > WISP_FAILURE_COOLDOWN);
  });
  if (!all.length) throw new Error("No Wisp candidates are currently available");
  reportInit("probing-wisp-pool", "Checking " + all.length + " Wisp endpoints");
  const handshakes = await Promise.all(all.map(async url => ({
    url, latency: await probeWispHandshake(url)
  })));
  const ranked = handshakes.filter(item => item.latency != null).sort((a,b) => a.latency - b.latency);
  if (preferred) {
    const preferredIndex = ranked.findIndex(item => item.url === preferred);
    if (preferredIndex > 0) ranked.unshift(ranked.splice(preferredIndex, 1)[0]);
  }
  const failures = handshakes.filter(item => item.latency == null).map(item => item.url);
  for (const url of failures) {
    wispHealth[url] = { healthy: false, failedAt: Date.now(), reason: "websocket-handshake" };
  }
  saveWispHealth();
  if (!ranked.length) throw new Error("No Wisp endpoint accepted a WebSocket connection");
  let lastError = null;
  for (const candidate of ranked) {
    try {
      await configureTransport(candidate.url);
      const result = await probeCurrentTunnel();
      wispHealth[candidate.url] = {
        healthy: true, latency: Math.round(candidate.latency),
        httpStatus: result.status, checkedAt: Date.now()
      };
      wispCooldowns.delete(candidate.url);
      saveWispHealth();
      reportInit("wisp-selected", candidate.url + " · " + Math.round(candidate.latency) + "ms WebSocket + HTTP " + result.status);
      return candidate.url;
    } catch (error) {
      lastError = error;
      wispHealth[candidate.url] = {
        healthy: false, failedAt: Date.now(), latency: Math.round(candidate.latency),
        reason: String(error?.message || error)
      };
      wispCooldowns.set(candidate.url, Date.now() + WISP_FAILURE_COOLDOWN);
      saveWispHealth();
      console.warn("[n3xn Scramjet] Wisp failed end-to-end probe:", candidate.url, error);
    }
  }
  throw new Error("No Wisp passed the end-to-end HTTP probe" + (lastError ? ": " + (lastError.message || lastError) : ""));
}
async function rotateWisp(failedWisp) {
  if (failedWisp) {
    wispCooldowns.set(failedWisp, Date.now() + WISP_FAILURE_COOLDOWN);
    wispHealth[failedWisp] = { ...(wispHealth[failedWisp] || {}), healthy: false, failedAt: Date.now(), reason: "request-failover" };
    saveWispHealth();
  }
  return selectWorkingWisp(null, { exclude: failedWisp ? [failedWisp] : [] });
}
if (typeof navigator !== "undefined" && navigator.serviceWorker) {
  navigator.serviceWorker.addEventListener("message", event => {
    const data = event.data || {};
    if (data.type !== "N3XN_SCRAMJET_FAILOVER" || !event.ports?.[0]) return;
    const port = event.ports[0];
    rotateWisp(data.failedWisp || activeWisp).then(
      wisp => { port.postMessage({ ok: true, wisp }); port.close(); },
      error => { port.postMessage({ ok: false, error: error?.message || String(error) }); port.close(); }
    );
  });
}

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
  try { navigator.serviceWorker.controller?.postMessage({ type: "N3XN_SCRAMJET_WISP_ACTIVE", wisp }); } catch (_) {}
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
      installUrlShuffler(controller);

      stage = "loading-bare-mux";
      reportInit(stage);
      const BareMux = await timeout(import(BARE_MUX_URL), "Bare-Mux module load", 20000);
      if (typeof BareMux.BareMuxConnection !== "function") throw new Error("BareMuxConnection export is missing");
      stage = "connecting-bare-mux-shared-worker";
      reportInit(stage);
      bareMuxConnection = new BareMux.BareMuxConnection(new URL("bareworker.js", BASE).href);
      stage = "selecting-end-to-end-tested-wisp";
      reportInit(stage, desiredWisp || "automatic pool selection");
      await selectWorkingWisp(desiredWisp);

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
  if (url) {
    const localFile = localUrlToVfsUrl(url);
    if (localFile) iframe.src = localFile;
    else frame.go(String(url));
  }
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
    offlineCache: "n3xn-scramjet-offline-v1",
    wispPool: BUILTIN_WISPS.length,
    wispHealth: { ...wispHealth }
  };
}
export function vfsUrl(path = "/") {
  const raw = String(path || "/");
  if (/^(?:file|vfs|n3xn):\/\//i.test(raw)) {
    const local = localUrlToVfsUrl(raw);
    if (local) return local;
  }
  const clean = raw.replace(/\\/g, "/");
  const parts = clean.split("/").filter(Boolean);
  if (parts.some(part => part === "." || part === "..")) throw new Error("VFS path traversal is not allowed");
  return location.origin + "/__n3xn__/vfs/" + parts.map(encodeURIComponent).join("/");
}
export function getController() { return controller; }
export function getBareMuxConnection() { return bareMuxConnection; }

const api = {
  initialize, setWisp, selectWorkingWisp, getWispPool, isUrlShuffleEnabled, setUrlShuffleEnabled, vfsUrl, createFrame, openUrl, injectScript, injectStyle,
  evaluate, registerInitScript, onFrameLoad, getStatus, getController,
  getBareMuxConnection
};
if (typeof window !== "undefined") {
  window.n3xnOfflineProxy = api;
  window.n3xn = window.n3xn || {};
  window.n3xn.scramjet = api;
}
