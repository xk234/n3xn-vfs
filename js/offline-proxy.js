/**
 * n3xn Dexx runtime bridge.
 * The root n3xn service worker owns fetch interception; /dexx/ owns the
 * controller assets, Bare-Mux worker, browser UI, and app-facing APIs.
 */
export const DEFAULT_WISP = "wss://hurt-agata-liventcord-api-7072e9a6.koyeb.app/";
const BARE_MUX_SCRIPT = new URL("../bare-mux/bare-mux.js", import.meta.url).href;
const EPOXY_URL = new URL("../transport/libcurl.mjs", import.meta.url).href;
const BASE = new URL("../dexx/", import.meta.url);
// Each browser UI owns a matching visible proxy route. The shared root SW
// normalizes both prefixes only at the engine boundary.
const WASM_URL = new URL("../scramjet.wasm.wasm", BASE).href;
const WASM_PATH = new URL("../scramjet.wasm.wasm", BASE).pathname;
const WISP_KEY = "n3xn_dexx_wisp";
const URL_SHUFFLE_STORAGE_KEY = "n3xn_dexx_url_shuffle";
const LEGACY_URL_SHUFFLE_STORAGE_KEY = "n3xn_scramjet_url_shuffle";
const LEGACY_WISP_KEY = "n3xn_scramjet_wisp";
const ROUTE_SHUFFLE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
let routeShuffleEnabled = (() => {
  try {
    const saved = localStorage.getItem(URL_SHUFFLE_STORAGE_KEY) ?? localStorage.getItem(LEGACY_URL_SHUFFLE_STORAGE_KEY);
    return !["0", "false", "off", "disabled"].includes(String(saved || "").toLowerCase());
  }
  catch (_) { return true; }
})();


function routeBytesToB64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function routeB64UrlToText(value) {
  let b64 = String(value).replace(/-/g, "+").replace(/_/g, "/");
  b64 += "=".repeat((4 - b64.length % 4) % 4);
  const binary = atob(b64), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
const ROUTE_MODE_KEY = "n3xn_dexx_route_mode";
const ROUTE_PREFIX_KEY = "n3xn_dexx_route_prefix";
const ROUTE_PREFIXES = ["/dexx/", "/Dexx/", "/scramjet/", "/Scramjet/"];
const VALID_ROUTE_MODES = new Set(["shuffle","percent","scramjet","base64","base64url","hex","uri"]);
let routeMode = (() => {
  try {
    const saved = localStorage.getItem(ROUTE_MODE_KEY);
    // "host" was a lossy hostname-only format. Migrate it to a complete URL
    // encoding so origin, scheme, and path are never discarded.
    if (saved === "host") {
      localStorage.setItem(ROUTE_MODE_KEY, "percent");
      return "percent";
    }
    if (VALID_ROUTE_MODES.has(saved)) return saved;
    const legacy = localStorage.getItem(URL_SHUFFLE_STORAGE_KEY) ?? localStorage.getItem(LEGACY_URL_SHUFFLE_STORAGE_KEY);
    return ["0","false","off","disabled"].includes(String(legacy || "").toLowerCase()) ? "percent" : "shuffle";
  } catch (_) { return "shuffle"; }
})();
routeShuffleEnabled = routeMode === "shuffle";
globalThis["dexx.25"] = routeShuffleEnabled;
globalThis.__n3xnDexxRouteMode = routeMode;
function syncDexxRouteMode() {
  globalThis.__n3xnDexxRouteMode = routeMode;
  const message = { type: "N3XN_URL_ROUTE_MODE", mode: routeMode };
  try {
    const send = worker => worker?.postMessage(message);
    send(navigator.serviceWorker?.controller);
    navigator.serviceWorker?.ready?.then(registration => {
      send(navigator.serviceWorker.controller || registration.active);
    }).catch(() => {});
  } catch (_) {}
}

// Keep the active worker and every Dexx tab aligned with the persisted mode.
// The controller can change after an update, so re-send the mode on takeover.
if (typeof navigator !== "undefined" && navigator.serviceWorker) {
  navigator.serviceWorker.addEventListener("controllerchange", syncDexxRouteMode);
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", event => {
    if (event.key !== ROUTE_MODE_KEY) return;
    const next = String(event.newValue || "");
    routeMode = VALID_ROUTE_MODES.has(next) ? next : "percent";
    routeShuffleEnabled = routeMode === "shuffle";
    globalThis["dexx.25"] = routeShuffleEnabled;
    syncDexxRouteMode();
  });
}
// Seed the active service worker with the saved format on first load as well.
syncDexxRouteMode();

let PREFIX = (() => { try { const p = localStorage.getItem(ROUTE_PREFIX_KEY); return ROUTE_PREFIXES.includes(p) ? p : "/dexx/"; } catch (_) { return "/dexx/"; } })();
function dexxCodecEncode(value, forcedMode) {
  // Scramjet serializes codec callbacks into its worker. Keep this function
  // self-contained: module-scope bindings such as routeMode do not travel with it.
  if (!value) return value;
  const target = String(value);
  let mode = "shuffle";
  try {
    const workerMode = forcedMode || globalThis.__n3xnDexxRouteMode;
    const saved = workerMode || globalThis.localStorage?.getItem("n3xn_dexx_route_mode");
    if (saved) mode = saved;
    else {
      const legacy = globalThis.localStorage?.getItem("n3xn_dexx_url_shuffle") ??
        globalThis.localStorage?.getItem("n3xn_scramjet_url_shuffle");
      if (["0","false","off","disabled"].includes(String(legacy || "").toLowerCase())) mode = "percent";
    }
  } catch (_) {}
  // The codec is serialized into Scramjet's worker, so validate its
  // persisted mode locally rather than relying on module-scope constants.
  if (!["shuffle","percent","scramjet","base64","base64url","hex","uri"].includes(mode)) mode = "percent";
  const bytesToB64Url = bytes => {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  };
  switch (mode) {
    case "percent": return "~n0" + encodeURIComponent(target);
    case "scramjet": return encodeURIComponent(target);
    case "base64": {
      const encoded = bytesToB64Url(new TextEncoder().encode(target));
      return "~.b(" + encoded + "=".repeat((4 - encoded.length % 4) % 4) + ")";
    }
    case "base64url":
      return "~.b(" + bytesToB64Url(new TextEncoder().encode(target)) + ")";
    case "hex":
      return "~.h" + Array.from(new TextEncoder().encode(target), byte => byte.toString(16).padStart(2, "0")).join("");
    case "uri": return "~u0" + encodeURIComponent(target);
    case "shuffle":
    default: {
      const base = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz~-";
      const bytes = new Uint32Array(1);
      if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
      else bytes[0] = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
      const nonce = (bytes[0] || 0x6d2b79f5) >>> 0;
      let state = (nonce ^ 0x9e3779b9) >>> 0;
      if (!state) state = 0x6d2b79f5;
      const random = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return state >>> 0; };
      const dict = base.split("");
      for (let i = dict.length - 1; i > 0; i--) { const j = random() % (i + 1); [dict[i], dict[j]] = [dict[j], dict[i]]; }
      const input = encodeURIComponent(target);
      let out = "";
      for (let i = 0; i < input.length; i++) {
        const ch = input.charAt(i);
        if (ch === "%" && i + 2 < input.length && /^[0-9a-f]{2}$/i.test(input.slice(i + 1, i + 3))) { out += input.slice(i, i + 3); i += 2; continue; }
        const idx = base.indexOf(ch);
        out += idx < 0 ? ch : dict[(idx + i) % base.length];
      }
      return "_n3" + nonce.toString(16).padStart(8, "0") + "_" + out;
    }
  }
}
// Pop-out shell query values always use Scramjet's shuffle codec. This is
// deliberately independent of the active proxy-route codec configured in Dexx.
export function encodePopoutTarget(value, mode = "shuffle") { return dexxCodecEncode(value, mode); }
export function decodePopoutTarget(value) { return dexxCodecDecode(value); }

function dexxCodecDecode(value) {
  // Keep the decoder self-contained for the same Scramjet worker serialization.
  if (!value) return value;
  const raw = String(value);
  try {
    if (/^(?:~n0|~u0)/i.test(raw)) return decodeURIComponent(raw.slice(3));
    const b64 = /^~\.b\(([A-Za-z0-9_=-]+)\)$/i.exec(raw);
    if (b64) {
      let encoded = b64[1].replace(/-/g, "+").replace(/_/g, "/");
      encoded += "=".repeat((4 - encoded.length % 4) % 4);
      const binary = atob(encoded), bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
    const hex = /^~\.h([0-9a-f]+)$/i.exec(raw);
    if (hex && hex[1].length % 2 === 0) {
      const bytes = new Uint8Array(hex[1].length / 2);
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex[1].slice(i * 2, i * 2 + 2), 16);
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
    const m = /^_n3([0-9a-f]{8})_/i.exec(raw);
    if (m) {
      const base = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz~-";
      const nonce = parseInt(m[1], 16) >>> 0;
      let state = (nonce ^ 0x9e3779b9) >>> 0;
      if (!state) state = 0x6d2b79f5;
      const random = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return state >>> 0; };
      const dict = base.split("");
      for (let i = dict.length - 1; i > 0; i--) { const j = random() % (i + 1); [dict[i], dict[j]] = [dict[j], dict[i]]; }
      const input = raw.slice(m[0].length);
      let out = "";
      for (let i = 0; i < input.length; i++) {
        const ch = input.charAt(i);
        if (ch === "%" && i + 2 < input.length && /^[0-9a-f]{2}$/i.test(input.slice(i + 1, i + 3))) { out += input.slice(i, i + 3); i += 2; continue; }
        const idx = dict.indexOf(ch);
        out += idx < 0 ? ch : base.charAt(((idx - i) % base.length + base.length) % base.length);
      }
      return decodeURIComponent(out);
    }
    return decodeURIComponent(raw);
  } catch (_) { return raw; }
}
export function getRoutePrefix() { return PREFIX; }
export function setRoutePrefix(prefix) {
  const value = String(prefix || "");
  if (!ROUTE_PREFIXES.includes(value)) throw new TypeError("Unsupported Dexx/Scramjet route prefix.");
  PREFIX = value;
  try { localStorage.setItem(ROUTE_PREFIX_KEY, value); } catch (_) {}
  return PREFIX;
}
export function getRouteMode() { return routeMode; }
export function setRouteMode(mode) {
  const allowed = ["shuffle","percent","scramjet","base64","base64url","hex","uri"];
  if (!allowed.includes(mode)) throw new TypeError("Unsupported route encoding mode: " + mode);
  routeMode = mode;
  routeShuffleEnabled = mode === "shuffle";
  globalThis["dexx.25"] = routeShuffleEnabled;
  try {
    localStorage.setItem(ROUTE_MODE_KEY, mode);
    localStorage.setItem(URL_SHUFFLE_STORAGE_KEY, routeShuffleEnabled ? "1" : "0");
  } catch (_) {}
  syncDexxRouteMode();
  return routeMode;
}

export function isUrlShuffleEnabled() { return routeShuffleEnabled; }
export function setUrlShuffleEnabled(enabled) {
  routeShuffleEnabled = !!enabled;
  routeMode = routeShuffleEnabled ? "shuffle" : "percent";
  try { localStorage.setItem(ROUTE_MODE_KEY, routeMode); } catch (_) {}
  globalThis["dexx.25"] = routeShuffleEnabled;
  const message = { type: "N3XN_URL_SHUFFLE", enabled: routeShuffleEnabled };
  try {
    const controller = navigator.serviceWorker?.controller;
    controller?.postMessage(message);
    // Also update the active registration in case this settings page is
    // controlled by a newly activated worker during a controller swap.
    navigator.serviceWorker?.ready?.then(registration => {
      const target = navigator.serviceWorker.controller || registration.active;
      target?.postMessage(message);
    }).catch(() => {});
  } catch (_) {}
  try {
    localStorage.setItem(URL_SHUFFLE_STORAGE_KEY, routeShuffleEnabled ? "1" : "0");
    localStorage.removeItem(LEGACY_URL_SHUFFLE_STORAGE_KEY);
  } catch (_) {}
  syncDexxRouteMode();
  return routeShuffleEnabled;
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
const WISP_HEALTH_KEY = "n3xn_dexx_wisp_health";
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
    serviceWorker.postMessage({ type: "N3XN_PROXY_PROBE" }, [channel.port2]);
  }), "Wisp end-to-end probe", ms + 500);
}
export function getWispPool() { return BUILTIN_WISPS.slice(); }
export async function selectWorkingWisp(preferred = null, { exclude = [], strict = false } = {}) {
  const now = Date.now();
  const candidates = strict ? [preferred] : [preferred, ...BUILTIN_WISPS];
  let all = [...new Set(candidates.filter(Boolean))].filter(url => {
    if (exclude.includes(url)) return false;
    const cooldown = wispCooldowns.get(url) || 0;
    const failedAt = wispHealth[url]?.failedAt || 0;
    return cooldown <= now && (!failedAt || now - failedAt > WISP_FAILURE_COOLDOWN);
  });
  // A transient batch of failed probes must not permanently lock the whole
  // pool. If every endpoint is cooling down, retry the configured candidates
  // instead of reporting that no candidates exist without testing them.
  if (!all.length) {
    all = [...new Set(candidates.filter(Boolean))].filter(url => !exclude.includes(url));
    if (all.length) console.info("[Dexx Proxy] All Wisp candidates were cooling down; retrying the pool.");
  }
  if (!all.length) throw new Error("No Wisp candidates are configured");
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
      console.warn("[Dexx Proxy] Wisp failed end-to-end probe:", candidate.url, error);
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
    if (data.type !== "N3XN_PROXY_FAILOVER" || !event.ports?.[0]) return;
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
    window["dexx.18"] = { ...payload, ready: phase === "ready", error: initError };
  }
  try { window.__n3xnRuntimeMonitor?.push("proxy-init", payload, "proxy"); } catch (_) {}
  try { (console[level] || console.info).call(console, "[Dexx Proxy]", phase, detail || ""); } catch (_) {}
}

async function loadLocalBareMux() {
  if (typeof window !== "undefined" && typeof window._0zzl94?._ak44v7 === "function") return window._0zzl94;
  await new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-dexx-baremux="1"]');
    if (existing) { existing.addEventListener("load", resolve, { once: true }); existing.addEventListener("error", reject, { once: true }); return; }
    const script = document.createElement("script");
    script.src = BARE_MUX_SCRIPT;
    script.async = true;
    script.dataset.dexxBaremux = "1";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Could not load local Bare-Mux bundle: " + script.src));
    document.head.appendChild(script);
  });
  if (typeof window._0zzl94?._ak44v7 !== "function") throw new Error("Local Bare-Mux bundle did not expose its connection class");
  return window._0zzl94;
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
  const registration = await timeout(navigator.serviceWorker.ready, "DexX service worker activation", 15000);
  const currentController = navigator.serviceWorker.controller;

  // Do not call registration.update() on every proxy startup. It can start a
  // second install while the active worker is already serving this page,
  // creating an avoidable activation race with Dexx/Bare-Mux initialization.
  // If an update is already waiting, ask it to activate using a structured
  // message: Dexx's bundled worker listener expects an object, not a string.
  const waiting = registration.waiting;
  if (waiting) {
    try { waiting.postMessage({ type: "SKIP_WAITING" }); } catch (_) {}
    try {
      await timeout(new Promise((resolve) => {
        const changed = () => {
          if (waiting.state === "activated" || waiting.state === "redundant") {
            waiting.removeEventListener("statechange", changed);
            resolve();
          }
        };
        waiting.addEventListener("statechange", changed);
        changed();
      }), "n3xn service worker update activation", 12000);
    } catch (error) {
      // An already-controlling worker is still usable. Do not take down Dexx
      // just because a background update has not completed yet.
      if (!currentController) throw error;
      console.warn("[Dexx Proxy] Service worker update did not activate in time; continuing with the active controller.", error);
    }
  }

  if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;
  await timeout(new Promise((resolve) => {
    const changed = () => {
      if (!navigator.serviceWorker.controller) return;
      navigator.serviceWorker.removeEventListener("controllerchange", changed);
      resolve();
    };
    navigator.serviceWorker.addEventListener("controllerchange", changed);
  }), "DexX service worker control", 12000);
  return navigator.serviceWorker.controller;
}

async function waitForProxyWorkerBootstrap(serviceWorker) {
  const result = await timeout(new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(new Error("The DexX service worker did not answer its bootstrap message."));
    }, 10000);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(event.data || {});
    };
    channel.port1.start?.();
    try { serviceWorker.postMessage({ type: "N3XN_PROXY_BOOTSTRAP" }, [channel.port2]); }
    catch (error) { clearTimeout(timer); channel.port1.close(); reject(error); }
  }), "Dexx Proxy worker bootstrap", 11000);
  if (!result.ready) throw new Error(result.error || "Dexx Proxy worker initialization failed.");
  return result;
}

function loadProxyEngineBundle() {
  if (typeof window.$dexx_01 === "function") return Promise.resolve();
  return timeout(new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("scramjet.all.js", BASE).href;
    script.async = true;
    script.onload = () => typeof window.$dexx_01 === "function"
      ? resolve()
      : reject(new Error("Dexx Proxy bundle did not expose its controller loader"));
    script.onerror = () => reject(new Error("Could not load " + script.src));
    document.head.appendChild(script);
  }), "Dexx Proxy engine bundle", 20000);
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
  try { navigator.serviceWorker.controller?.postMessage({ type: "N3XN_PROXY_WISP_ACTIVE", wisp }); } catch (_) {}
  return activeWisp;
}

export async function initialize({ wisp, autoWisp = false } = {}) {
  const desiredWisp = autoWisp ? null : (wisp || (() => { try { return localStorage.getItem(WISP_KEY) || localStorage.getItem(LEGACY_WISP_KEY) || DEFAULT_WISP; } catch (_) { return DEFAULT_WISP; } })());
  if (controller && bareMuxConnection) {
    if (!autoWisp && activeWisp !== desiredWisp) await configureTransport(desiredWisp);
    return controller;
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    let stage = "waiting-for-dexx-service-worker";
    try {
      reportInit(stage);
      const serviceWorker = await waitForServiceWorkerControl();
      globalThis["dexx.25"] = routeShuffleEnabled;
      globalThis.__n3xnDexxRouteMode = routeMode;
      try {
        serviceWorker.postMessage({ type: "N3XN_URL_SHUFFLE", enabled: routeShuffleEnabled });
        serviceWorker.postMessage({ type: "N3XN_URL_ROUTE_MODE", mode: routeMode });
      } catch (_) {}
      // Register the page-side SharedWorker bridge before asking the root
      // service worker to construct DexxServiceWorker. The SW's Bare-Mux
      // client discovers this page through a getPort message.
      stage = "loading-bare-mux";
      reportInit(stage);
      const BareMux = await timeout(loadLocalBareMux(), "Local Bare-Mux module load", 20000);
      if (typeof BareMux?._ak44v7 !== "function") throw new Error("Local Bare-Mux connection export is missing");
      stage = "connecting-bare-mux-shared-worker";
      reportInit(stage);
      bareMuxConnection = new BareMux._ak44v7(new URL("bareworker.js", BASE).href);

      stage = "checking-proxy-worker-database";
      reportInit(stage);
      await waitForProxyWorkerBootstrap(serviceWorker);
      stage = "loading-controller-bundle";
      reportInit(stage);
      await loadProxyEngineBundle();

      const { DexxController } = window.$dexx_01();
      if (typeof DexxController !== "function") throw new Error("Dexx Proxy controller is unavailable");
      stage = "initializing-controller";
      reportInit(stage, "Using the standalone DexX service worker and " + PREFIX + " route");
      controller = new DexxController({
        prefix: PREFIX,
        codec: { encode: dexxCodecEncode, decode: dexxCodecDecode },
        files: {
          wasm: WASM_PATH,
          all: new URL("scramjet.all.js", BASE).href,
          sync: new URL("scramjet.sync.js", BASE).href
        },
        globals: {
          wrapfn: "$dexx_05", wrappropertybase: "$dexx_06",
          wrappropertyfn: "$dexx_07", cleanrestfn: "$dexx_08",
          importfn: "$dexx_09", rewritefn: "$dexx_10",
          metafn: "$dexx_11", setrealmfn: "$dexx_12",
          pushsourcemapfn: "$dexx_13", trysetfn: "$dexx_14",
          templocid: "$dexx_15", tempunusedid: "$dexx_16"
        }
      });
      window["dexx.17"] = controller;
      await timeout(controller.init(), "Dexx Proxy engine initialization", 25000);

      stage = "selecting-end-to-end-tested-wisp";
      reportInit(stage, desiredWisp || "automatic pool selection");
      await selectWorkingWisp(desiredWisp);

      window["dexx.19"] = true;
      window["dexx.20"] = PREFIX;
      reportInit("ready", "Dexx Proxy engine, root worker, and Bare-Mux are connected");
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
    window["dexx.17"] = null;
    window["dexx.19"] = false;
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
      catch (error) { console.warn("[Dexx Proxy] init-script injection failed:", id, error); }
    }
    for (const hook of frameLoadHooks) {
      try { hook({ frame, iframe, url: record.lastUrl }); }
      catch (error) { console.warn("[Dexx Proxy] frame-load hook failed:", error); }
    }
  });
}

export async function createFrame(container, url = "", options = {}) {
  const instance = await initialize(options);
  if (!container || typeof container.appendChild !== "function") throw new TypeError("createFrame requires a DOM container");
  const frame = instance.createFrame();
  const iframe = getFrameElement(frame);
  if (!iframe) throw new Error("Dexx Proxy could not create an iframe");
  iframe.title = options.title || "n3xn proxied application";
  if (options.name) iframe.name = String(options.name);
  if (options.id) iframe.id = String(options.id);
  iframe.referrerPolicy = "no-referrer";
  iframe.style.width = "100%";
  iframe.style.height = "100%";
  iframe.style.border = "0";
  iframe.setAttribute("allow", options.allow || "fullscreen; autoplay; clipboard-read; clipboard-write; gamepad");
  if (options.sandbox) iframe.setAttribute("sandbox", String(options.sandbox));
  if (options.allowFullscreen) iframe.setAttribute("allowfullscreen", "");
  if (options.proxyTopLevel) iframe.dataset.n3xnProxyTopLevel = "1";
  for (const [name, value] of Object.entries(options.attributes || {})) {
    if (value != null) iframe.setAttribute(name, String(value));
  }
  iframe.loading = options.loading || "eager";
  if (typeof options.onLoad === "function") iframe.addEventListener("load", () => options.onLoad({ frame, iframe, url: iframe.src }));
  if (typeof options.onError === "function") iframe.addEventListener("error", (event) => options.onError({ frame, iframe, event }));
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
    throw new Error("Dexx Proxy evaluate failed: " + (error?.message || error));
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
    offlineCache: "n3xn-dexx-proxy-offline-v13",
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
  initialize, setWisp, selectWorkingWisp, getWispPool, getRoutePrefix, setRoutePrefix, isUrlShuffleEnabled, setUrlShuffleEnabled, vfsUrl, createFrame, openUrl, injectScript, injectStyle,
  evaluate, registerInitScript, onFrameLoad, getStatus, getController,
  getBareMuxConnection
};
if (typeof window !== "undefined") {
  window.n3xnOfflineProxy = api;
  window.n3xn = window.n3xn || {};
  window.n3xn.proxy = api;
  window["$n3xn-proxy"] = api;
  try { delete window.n3xn.scramjet; } catch (_) {}
}
