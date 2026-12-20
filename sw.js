
/* n3xn VFS SW v4.0.185-beta — isolated shared runtime, VFS mapping, offline Intelligence and CRT byte-rain */
const SHELL = "n3xn-shell-v4-0-185";
let workspaceAuthToken = null;
let workspaceAuthClientId = null;
const PYODIDE_CACHE = "n3xn-pyodide-v1";
const CDN_CACHE = "n3xn-cdn-v3";
const LOCAL_VENDOR_CACHE = "n3xn-local-vendor-v6";
const ERUDA_PREFIX = "/eruda/";
const ERUDA_CACHE = "n3xn-eruda-assets-v3";
const ERUDA_PLUGIN_PREFIX = "/eruda-plugins/";
const MONACO_LOCAL_PREFIX = "/monaco/";
const MONACO_VERSION = "0.52.0";
const MONACO_CDN_CACHE = "n3xn-monaco-cdn-v9-" + MONACO_VERSION;
const JSPAINT_CACHE = "xkpaint-shell-v3";
const MONACO_PACKAGE_BASE = "https://cdn.jsdelivr.net/npm/monaco-editor@" + MONACO_VERSION + "/";
const MONACO_PACKAGE_LIST_URL = "https://data.jsdelivr.com/v1/package/npm/monaco-editor@" + MONACO_VERSION + "/flat";
const MONACO_PACKAGE_MANIFEST_KEY = self.location.origin + "/monaco/__package_manifest_" + MONACO_VERSION + ".json";
const MONACO_PACKAGE_COMPLETE_KEY = self.location.origin + "/monaco/__package_complete_" + MONACO_VERSION + ".json";
let monacoPackageWarmPromise = null;
const OFFLINE_ASSET_CACHE = "n3xn-offline-assets-v1";
const INTELLIGENCE_TOOL_CACHE = "n3xn-intelligence-tools-v1";
const VFS_RUN_MAP_CACHE = "n3xn-vfs-run-map-v2";
const DEXX_CACHE = "n3xn-dexx-proxy-offline-v56";
const DEXX_PREFIX = "/dexx/";
const SCRAMJET_PREFIX = "/scramjet/";
const DEXX_LEGACY_PREFIXES = ["/scramjet/proxy/", "/dexx/proxy/"];
const DEXX_PREFIXES = [...DEXX_LEGACY_PREFIXES, "/Dexx/", "/DEXX/", "/Scramjet/", "/SCRAMJET/", DEXX_PREFIX, SCRAMJET_PREFIX];
const DEXX_NETWORK_LOG_CLIENTS = new Set();
let dexxNetworkLogSequence = 0;
function dexxSafeUrl(value) {
  try {
    const url = new URL(String(value));
    for (const key of [...url.searchParams.keys()]) if (/(?:token|auth|signature|secret|api.?key|code)/i.test(key)) url.searchParams.set(key,"[redacted]");
    return url.href;
  } catch (_) { return String(value || ""); }
}
function dexxSafeHeaders(headers) {
  const safe = {};
  try { headers.forEach((value,key) => { safe[key] = /authorization|cookie|secret|token|api.?key/i.test(key) ? "[redacted]" : value; }); } catch (_) {}
  return safe;
}
function dexxNetworkLog(event, phase, extra = {}) {
  if (!DEXX_NETWORK_LOG_CLIENTS.size || !event?.request) return;
  const request = event.request, headers = dexxSafeHeaders(request.headers);
  const record = { type:"N3XN_SW_NETWORK_LOG", id:++dexxNetworkLogSequence, phase, at:Date.now(),
    url:dexxSafeUrl(request.url), method:request.method, bodyPresent:request.body !== null, bodyUsed:request.bodyUsed, destination:request.destination || "", mode:request.mode,
    credentials:request.credentials, cache:request.cache, redirect:request.redirect, referrer:request.referrer,
    referrerPolicy:request.referrerPolicy, integrity:request.integrity, keepalive:request.keepalive,
    headers, clientId:event.clientId || "", resultingClientId:event.resultingClientId || "", ...extra };
  for (const id of DEXX_NETWORK_LOG_CLIENTS) self.clients.get(id).then(c => c && c.postMessage(record)).catch(() => DEXX_NETWORK_LOG_CLIENTS.delete(id));
}
const DEXX_ROUTE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const DEXX_WASM_LOCAL = new URL("./scramjet.wasm.wasm", self.location.href).href;
const DEXX_DB_STORES = ["config", "cookies", "redirectTrackers", "referrerPolicies", "publicSuffixList"];
let dexxActiveWisp = null;
// Per-document preferences are keyed by the actual service-worker client ID.
const DEXX_WINDOW_SETTINGS = new Map();
let dexxWorker = null;
let dexxWorkerReady = Promise.resolve(null);
let dexxWorkerInitPromise = null;
let DexxServiceWorkerClass = null;
let dexxWorkerError = null;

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

function unshuffleRoutePayload(value) {
  const raw = String(value || "");
  const b64 = /^~\.b\(([A-Za-z0-9_=-]+)\)$/i.exec(raw);
  if (b64) {
    let value = b64[1].replace(/-/g,"+").replace(/_/g,"/");
    value += "=".repeat((4-value.length%4)%4);
    const binary = atob(value), bytes = new Uint8Array(binary.length);
    for (let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
    return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  }
  const hex = /^~\.h([0-9a-f]+)$/i.exec(raw);
  if (hex) {
    if (hex[1].length%2) throw new Error("Invalid hex route length");
    const bytes = new Uint8Array(hex[1].length/2);
    for(let i=0;i<bytes.length;i++) bytes[i]=parseInt(hex[1].slice(i*2,i*2+2),16);
    return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  }
  const n3xnDecoded = n3xnUnshuffleRoutePayload(raw);
  if (n3xnDecoded !== null) return n3xnDecoded;
  if (raw.startsWith("~n1")) {
    const shuffled = raw.slice(3);
    let base64 = "";
    for (let i = 0; i < shuffled.length; i++) {
      const value = DEXX_ROUTE_ALPHABET.indexOf(shuffled[i]);
      if (value < 0) throw new Error("Invalid legacy shuffled Dexx route");
      base64 += DEXX_ROUTE_ALPHABET[(((value - (i * 17 + 29)) * 13) % 64 + 64) % 64];
    }
    return new TextDecoder().decode(n3xnCodecB64ToBytes(base64));
  }
  const match = /^~n2\.([0-9a-f]{8})\.([A-Za-z0-9_-]*)\.([0-9a-f]{8})$/i.exec(raw);
  if (!match) throw new Error("Unknown or malformed n3xn shuffled route");
  const nonce = parseInt(match[1], 16) >>> 0;
  const chars = Array.from(match[2], ch => DEXX_ROUTE_ALPHABET.indexOf(ch));
  if (chars.some(index => index < 0)) throw new Error("Invalid shuffled route alphabet");
  n3xnCodecTransform(chars, nonce, true);
  n3xnCodecShuffle(chars, nonce, true);
  const bytes = n3xnCodecXor(n3xnCodecB64ToBytes(chars.map(index => DEXX_ROUTE_ALPHABET[index]).join("")), nonce);
  if (n3xnCodecChecksum(bytes) !== match[3].toLowerCase()) throw new Error("Shuffled route integrity check failed");
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
function isDexxProxyPath(url) {
  if (!url || url.origin !== self.location.origin) return false;
  const pathname = url.pathname;
  const lowerPath = pathname.toLowerCase();
  // Static Dexx browser files and internal UI routes must never be treated as
  // target URLs, even if a future asset name happens to resemble a host.
  if (/^\/dexx\/(?:$|index\.html$|popout\.html$|settings\/?$|(?:api|app|styles|config|worker|codec|runtime)[^/]*\.(?:js|css|json|wasm)$|assets\/)/i.test(pathname)) return false;
  const legacyPrefix = DEXX_LEGACY_PREFIXES.find(prefix => lowerPath.startsWith(prefix));
  if (legacyPrefix) return true;
  const directPrefix = DEXX_PREFIXES.find(prefix => lowerPath.startsWith(prefix.toLowerCase()));
  if (!directPrefix) return false;
  const payload = pathname.slice(directPrefix.length);
  // Only claim recognizable encoded target URLs; ordinary files under /dexx/
  // remain static assets and continue through the normal Pages asset pipeline.
  return /^_n3[0-9a-f]{8}_/i.test(payload) || /^~[nu]n?[012]/i.test(payload) ||
    /^~\.b\(/i.test(payload) || /^~\.h/i.test(payload) ||
    /^(?:https?|wss?|file|vfs|n3xn)(?::|%3a)(?:\/\/|%2f%2f)/i.test(payload);
}

function dexxRouteEvent(event, worker, policy = {}) {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return event;
  const sourcePrefix = DEXX_PREFIXES.find(prefix => url.pathname.startsWith(prefix));
  if (!sourcePrefix) return event;
  const payload = url.pathname.slice(sourcePrefix.length);
  // Unwrap nested same-origin proxy URLs before handing the request to
  // Scramjet. A single decode can otherwise leave a /dexx/ or /scramjet/
  // URL pointing back at this origin, which Scramjet correctly rejects.
  const normalizedPayload = unwrapDexxRoutePayload(payload);
  const normalizedTarget = normalizeDexxTarget(normalizedPayload);
  // A proxy route must decode to an explicit destination URL. Never let an
  // ambiguous relative path fall through to the local n3xn/VFS origin.
  if (!/^(?:https?|wss?|file|vfs|n3xn):\/\//i.test(normalizedTarget)) return event;
  const headerOverrides = new Headers(request.headers);
  let headersChanged = false;
  const windowPrefs = DEXX_WINDOW_SETTINGS.get(event.clientId || "") || DEXX_WINDOW_SETTINGS.get(event.resultingClientId || "");
  if (!headerOverrides.has("Accept-Language")) {
    // English is the safe first-request default too, before a newly created
    // iframe has had a chance to register its own per-window preferences.
    const lang = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(windowPrefs?.language || "") ? windowPrefs.language : "en-US";
    const region = /^[A-Z]{2}$/i.test(windowPrefs?.region || "") ? windowPrefs.region.toUpperCase() : "US";
    const baseLanguage = lang.split("-")[0];
    const regionalLanguage = baseLanguage + "-" + region;
    const englishFirst = windowPrefs ? windowPrefs.englishFirst !== false : true;
    const languageHeader = englishFirst && !/^en(?:-|$)/i.test(lang)
      ? "en-US,en;q=0.9," + regionalLanguage + ";q=0.8," + lang + ";q=0.7"
      : regionalLanguage + "," + baseLanguage + ";q=0.9" + (regionalLanguage.toLowerCase() === lang.toLowerCase() ? "" : "," + lang + ";q=0.8");
    try { headerOverrides.set("Accept-Language", languageHeader); headersChanged = true; } catch (_) {}
  }
  // User-Agent is attempted at the proxy request boundary. Chromium may
  // still enforce its native UA on some transports; page-side navigator
  // overrides are applied independently by the Dexx window controller.
  if (windowPrefs?.userAgent && typeof windowPrefs.userAgent === "string" && windowPrefs.userAgent.length <= 512) {
    try { headerOverrides.set("User-Agent", windowPrefs.userAgent); headersChanged = true; } catch (_) {}
  }
  for (const line of String(policy.customHeaders || "").split(/[\n]/)) {
    const split = line.indexOf("|");
    if (split < 0) continue;
    const pattern = line.slice(0, split).trim();
    const header = line.slice(split + 1).trim();
    const colon = header.indexOf(":");
    if (!pattern || colon < 1) continue;
    const parts = pattern.split("*");
    const matches = pattern === "*" || (normalizedTarget.startsWith(parts[0]) && (parts.length < 2 || normalizedTarget.includes(parts[1])));
    if (matches) {
      const name = header.slice(0, colon).trim(), value = header.slice(colon + 1).trim();
      if (name && !/^(?:host|content-length|cookie|origin|referer)$/i.test(name)) {
        try { headerOverrides.set(name, value); headersChanged = true; } catch (_) {}
      }
    }
  }
  // The browser UI chooses its own visible route prefix. The shared engine
  // worker may currently hold either prefix, so normalize incoming requests
  // to its active config without changing the URL shown in the browser.
  // New proxy URLs are always canonicalized to /dexx/. Keep accepting
  // /scramjet/ in the source path for old bookmarks, but never generate it.
  const activePrefix = worker?.config?.prefix || DEXX_PREFIX;
  // Scramjet expects its destination URL percent-encoded in the route path.
  // A raw target such as "/dexx/https://app.css?v=..." is parsed as a proxy
  // URL with an unrelated query string; Scramjet then throws "Invalid URL".
  // Fold any query carried outside the route payload into the destination,
  // encode the complete destination once, and leave no proxy-level query.
  const routeTarget = (normalizeDexxTarget(normalizedPayload) || normalizedPayload) + url.search;
  url.pathname = activePrefix + encodeURIComponent(routeTarget);
  url.search = "";
  url.hash = "";
  if (url.href === request.url && !headersChanged) return event;
  const wrapRequest = original => new Proxy(original, {
    get(target, property) {
      if (property === "url") return url.href;
      if (property === "headers") return headerOverrides;
      if (property === "clone") return () => wrapRequest(target.clone());
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
  const rewrittenRequest = wrapRequest(request);
  return new Proxy(event, {
    get(target, property) {
      if (property === "request") return rewrittenRequest;
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}

function readDexxUserScript() {
  return new Promise(resolve => {
    let request;
    try {
      request = indexedDB.open("dexx.settings", 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("scripts")) request.result.createObjectStore("scripts");
      };
      request.onerror = () => resolve(null);
      request.onsuccess = () => {
        const db = request.result;
        try {
          const tx = db.transaction("scripts", "readonly");
          const get = tx.objectStore("scripts").get("main");
          get.onsuccess = () => {
            const value = get.result;
            db.close();
            resolve(value && value.enabled === true && typeof value.code === "string" && value.code.trim() ? value : null);
          };
          get.onerror = () => { db.close(); resolve(null); };
        } catch (_) {
          db.close();
          resolve(null);
        }
      };
    } catch (_) {
      resolve(null);
    }
  });
}

let dexxPolicyCache = null;
let dexxPolicyCacheAt = 0;
let dexxPolicyReadPromise = null;
function readDexxPolicy() {
  if (dexxPolicyCache && Date.now() - dexxPolicyCacheAt < 1500) return Promise.resolve(dexxPolicyCache);
  if (dexxPolicyReadPromise) return dexxPolicyReadPromise;
  dexxPolicyReadPromise = new Promise(resolve => {
    let request;
    const finish = value => { dexxPolicyCache = value || {}; dexxPolicyCacheAt = Date.now(); resolve(dexxPolicyCache); };
    try {
      request = indexedDB.open("dexx.settings", 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("scripts")) request.result.createObjectStore("scripts");
      };
      request.onerror = () => finish({});
      request.onsuccess = () => {
        const db = request.result;
        try {
          const get = db.transaction("scripts","readonly").objectStore("scripts").get("policies");
          get.onsuccess = () => { const value=get.result || {}; db.close(); finish(value); };
          get.onerror = () => { db.close(); finish({}); };
        } catch (_) { db.close(); finish({}); }
      };
    } catch (_) { finish({}); }
  }).finally(() => { dexxPolicyReadPromise = null; });
  return dexxPolicyReadPromise;
}
function findDexxVfsOverride(target, policy) {
  for (const line of String(policy?.vfsRouteRules || "").split(/[\n]/)) {
    const split = line.indexOf("|");
    if (split < 0) continue;
    const pattern = line.slice(0,split).trim(), path = line.slice(split+1).trim();
    if (!dexxPatternMatches(pattern,target) || !path.startsWith("/")) continue;
    const parts = path.split("/").filter(Boolean);
    if (!parts.length || parts.some(part => part === "." || part === "..")) continue;
    return "/" + parts.join("/");
  }
  return "";
}
function shouldBlockDexxAd(target, policy) {
  if (!policy || policy.adblock !== true || !target) return false;
  let url;
  try { url = new URL(target); } catch (_) { return false; }
  const host = url.hostname.toLowerCase();
  const known = [
    "doubleclick.net","googlesyndication.com","googleadservices.com","adservice.google.com",
    "google-analytics.com","adnxs.com","taboola.com","outbrain.com","criteo.com",
    "scorecardresearch.com","adsrvr.org","pubmatic.com","openx.net","rubiconproject.com",
    "casalemedia.com","amazon-adsystem.com","adroll.com","quantserve.com","zedo.com",
    "serving-sys.com","smartadserver.com","moatads.com","analytics.yahoo.com"
  ];
  const custom = String(policy.adblockDomains || "").split(/[\n,]/).map(x=>x.trim().toLowerCase()).filter(Boolean);
  if (known.concat(custom).some(domain => host === domain || host.endsWith("." + domain))) return true;
  return /(?:^|[/?._-])(?:ads?|adserver|adservice|pagead|gampad|banner)(?:[/?._=-]|$)/i.test(url.pathname + url.search);
}

function openDexxDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("dexx.01", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of DEXX_DB_STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open dexx.01 IndexedDB"));
  });
}

function deleteDexxDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("dexx.01");
    request.onblocked = () => {
      console.warn("[n3xn sw] Waiting for old dexx.01 database connections to close");
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clients => {
        for (const client of clients) client.postMessage({ type: "N3XN_PROXY_DB_RESET" });
      }).catch(() => {});
    };
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error || new Error("Could not reset damaged dexx.01 database"));
  });
}

function idbRequestValue(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
  });
}
function idbTransactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction failed"));
  });
}
async function migrateLegacyDexxData() {
  if (typeof indexedDB.databases !== "function") return false;
  const databases = await indexedDB.databases();
  if (!databases.some(item => item.name === "$scramjet")) return false;
  const legacy = await new Promise((resolve, reject) => {
    const request = indexedDB.open("$scramjet");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open legacy proxy database"));
    request.onblocked = () => reject(new Error("Legacy proxy database is still in use"));
  });
  const current = await openDexxDatabase();
  try {
    for (const name of DEXX_DB_STORES) {
      if (name === "config" || !legacy.objectStoreNames.contains(name) || !current.objectStoreNames.contains(name)) continue;
      const source = legacy.transaction(name, "readonly").objectStore(name);
      const [keys, values] = await Promise.all([
        idbRequestValue(source.getAllKeys()),
        idbRequestValue(source.getAll())
      ]);
      if (!keys.length) continue;
      const tx = current.transaction(name, "readwrite");
      const target = tx.objectStore(name);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i], value = values[i];
        const lookup = target.get(key);
        lookup.onsuccess = () => { if (lookup.result === undefined) target.put(value, key); };
      }
      await idbTransactionDone(tx);
    }
    return true;
  } finally {
    legacy.close();
    current.close();
  }
}

async function ensureDexxDatabase() {
  try { await migrateLegacyDexxData(); }
  catch (error) { console.warn("[n3xn sw] Legacy proxy data migration skipped:", error); }
  let db = await openDexxDatabase();
  let missing = DEXX_DB_STORES.filter(name => !db.objectStoreNames.contains(name));
  if (missing.length) {
    console.warn("[n3xn sw] Repairing incomplete dexx.01 database; missing stores:", missing);
    db.close();
    await deleteDexxDatabase();
    db = await openDexxDatabase();
    missing = DEXX_DB_STORES.filter(name => !db.objectStoreNames.contains(name));
  }
  const version = db.version;
  db.close();
  if (missing.length) throw new Error("dexx.01 database repair incomplete; missing: " + missing.join(", "));
  return { version, stores: DEXX_DB_STORES.slice() };
}

async function requestDexxWispFailover(reason, failedWisp) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const page = windows.find(client => {
    try { const path = new URL(client.url).pathname; return path.startsWith("/scramjet/") || path.startsWith("/dexx/"); } catch (_) { return false; }
  });
  if (!page) return null;
  const channel = new MessageChannel();
  try {
    const answer = new Promise(resolve => {
      const timer = setTimeout(() => { channel.port1.close(); resolve(null); }, 12000);
      channel.port1.onmessage = event => { clearTimeout(timer); channel.port1.close(); resolve(event.data || null); };
    });
    page.postMessage({ type: "N3XN_PROXY_FAILOVER", reason, failedWisp }, [channel.port2]);
    return await answer;
  } catch (error) {
    try { channel.port1.close(); } catch (_) {}
    return { ok: false, error: error?.message || String(error) };
  }
}

function installDexxRequestHandler(worker) {
  if (!worker || worker.__n3xnRequestHandlerInstalled) return;
  worker.__n3xnRequestHandlerInstalled = true;
  worker.addEventListener("request", (event) => {
    event.response = (async () => {
      let lastError;
      const retryableMethod = event.method === "GET" || event.method === "HEAD";
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          if (!worker.client) throw new Error("Bare-Mux transport is not connected");
          const response = await worker.client.fetch(event.url, {
            method: event.method,
            body: event.body,
            headers: event.requestHeaders,
            credentials: "include",
            mode: event.mode === "cors" ? "cors" : "same-origin",
            cache: event.cache,
            redirect: "follow",
            duplex: "half"
          });
          if (retryableMethod && attempt < 2 && response.status >= 500 && response.status <= 504) {
            const failedWisp = dexxActiveWisp;
            const switched = await requestDexxWispFailover("upstream HTTP " + response.status, failedWisp);
            if (switched?.ok) {
              dexxActiveWisp = switched.wisp || null;
              console.warn("[n3xn sw] Wisp failover after HTTP", response.status, failedWisp || "(unknown)", "→", switched.wisp);
              try { await response.body?.cancel(); } catch (_) {}
              continue;
            }
          }
          return response;
        } catch (error) {
          lastError = error;
          const message = String(error?.message || error || "").toLowerCase();
          const retryable = /connect|eof|handshake|reset|network|timeout|closed|socket/.test(message);
          if (!retryable || !retryableMethod || attempt === 2) break;
          const switched = await requestDexxWispFailover(message, dexxActiveWisp);
          if (switched?.ok) dexxActiveWisp = switched.wisp || null;
          if (!switched?.ok) {
            await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
          } else {
            console.warn("[n3xn sw] Wisp transport rotated after request failure →", switched.wisp);
          }
        }
      }
      console.warn("[n3xn sw] Dexx Proxy Bare-Mux request failed:", lastError);
      return new Response("Dexx Proxy transport error: " + (lastError?.message || lastError || "unknown error"), {
        status: 502,
        headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3XN-Proxy-Error": "transport" }
      });
    })();
  });
}

try {
  self["dexx.18"] = self["dexx.18"] || {};
  self["dexx.18"].files = {
    wasm: DEXX_WASM_LOCAL,
    sync: new URL("./dexx/scramjet.sync.js", self.location.href).href
  };
  // Load Scramjet's service-worker event handlers during initial evaluation,
  // but do not create its Bare-Mux client until the Dexx page has installed
  // the matching page-side SharedWorker bridge.
  importScripts("./dexx/scramjet.all.js");
  DexxServiceWorkerClass = self.$dexx_03()?.DexxServiceWorker;
  if (typeof DexxServiceWorkerClass !== "function") {
    throw new Error("DexxServiceWorker export is unavailable");
  }
} catch (error) {
  dexxWorkerError = error;
  console.warn("[n3xn sw] Dexx Proxy engine unavailable; core VFS remains active:", error);
}

function initializeDexxWorker() {
  if (dexxWorker) return Promise.resolve(dexxWorker);
  if (dexxWorkerInitPromise) return dexxWorkerInitPromise;
  dexxWorkerInitPromise = ensureDexxDatabase().then(database => {
    // The Dexx page must create its local Bare-Mux connection before it sends
    // N3XN_PROXY_BOOTSTRAP. This prevents the SW's port discovery loop from
    // racing ahead of the page-side SharedWorker registration.
    dexxWorker = new DexxServiceWorkerClass();
    installDexxRequestHandler(dexxWorker);
    console.info("[n3xn sw] Dexx Proxy database ready:", database.version, database.stores);
    return dexxWorker;
  }).catch(error => {
    dexxWorkerError = error;
    console.error("[n3xn sw] Dexx Proxy database/worker initialization failed:", error);
    dexxWorkerInitPromise = null;
    return null;
  });
  dexxWorkerReady = dexxWorkerInitPromise;
  return dexxWorkerInitPromise;
}
const PREFIX = "/__monaco__/";
const PY_PREFIX = "/__pyodide__/";
const CDN_PREFIX = "/__cdn__/";
const CDN = "https://cdn.jsdelivr.net/";
const JSZIP_BUNDLE_URL = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
const JQUERY_BUNDLE_URLS = [
  "https://cdnjs.cloudflare.com/ajax/libs/jquery/3.4.1/jquery.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.1/jquery.min.js"
];

// Relay service-worker diagnostics into each controlled page so Eruda can display them.
(function installN3xnSwLogRelay() {
  const native = {};
  for (const level of ["log", "info", "warn", "error", "debug"]) {
    native[level] = console[level].bind(console);
    console[level] = (...args) => {
      try {
        self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
          for (const client of clients) client.postMessage({ type: "N3XN_SW_LOG", level, args: args.map((value) => {
            try { return value instanceof Error ? { name: value.name, message: value.message, stack: value.stack } : typeof value === "object" ? JSON.parse(JSON.stringify(value)) : value; }
            catch (_) { return String(value); }
          }) });
        });
      } catch (_) {}
      native[level](...args);
    };
  }
})();
const PY_VER = "v0.26.2";
const PY_CDN = "https://cdn.jsdelivr.net/pyodide/" + PY_VER + "/full/";
const VORTEX_GITHUB_URL =
  "https://cdn.jsdelivr.net/gh/kbsigmaboy67AtSchool/V0RT3X-C0D3S@main/index.html";

const MC_OFFLINE_FILE = "Xclounkit234X.wasm-gc.1.8.better.version.html";
const MC_OFFLINE_URL = (() => {
  const host = ["git", "hub", ".com"].join("");
  const user = ["kbsigmaboy", "67AtSchool"].join("");
  return "https://" + host + "/" + user + "/minecraft/releases/download/MINECRAFT/" + MC_OFFLINE_FILE;
})();
const N3XN_CHAT_SRC = (() => {
  // preferred path after rename; fallback to V0RT3X jsdelivr
  return "https://kbsigmaboy67atschool.github.io/V0RT3X-C0D3S/index.html";
})();

const FLAGS_URL = self.location.origin + "/__n3xn_sw_flags__";

/* Offline ON by default — first install warms packs (can be large) */
let offlinePyodide = true;
let offlineReact = true;
let offlineCdn = true;

const SHELL_URLS = [
  "./d3xx/", "./d3xx/index.html", "./d3xx/styles.css",
  "./d3xx/js/app.js", "./d3xx/js/crypto.js", "./d3xx/js/ciphers.js", "./d3xx/js/codecs.js", "./d3xx/sw.js",
  "./js/boot-loader.js",
  "./js/file-icon-theme.js",
  "./icons/vs-seti-icon-theme.json",
  "./icons/seti.woff.b64",
  "./css/boot-loader.css",
  "./js/boot-effects.js",
  "./js/performance-matrix-eruda.js",
  "./assets/boot/n3xn-sigil.svg",
  "./mc/index.html",
  "./mc/launch.js",
  "./mc/launch.css",
  "./",
  "./index.html",
  "./preinstalled.json",
  "./theme/",
  "./theme/index.html",
  "./theme/theme.css",
  "./theme/theme.js",
  "./theme.html",
  "./js/account-theme-bridge.js",
  "./js/app-window-notice.js",
  "./n3xn-cloak-privacy-tools/device-support.js",
  "./n3xn-cloak-privacy-tools/app-mode.js",
  "./n3xn-cloak-privacy-tools/cloak-shell.js",
  "./n3xn-cloak-privacy-tools/privacy-tools.js",
  "./n3xn-cloak-privacy-tools/shell-frame.js",
  "./n3xn-cloak-privacy-tools/cloak-shell.js",
  "./n3xn-cloak-privacy-tools/index.js",
  "./explorer/index.html",
  "./V0RT3X_chat.html",
  "./n3xn-ai.html",
  "./n3xn-chat.html",
  "./manifest.webmanifest",
  "./monaco/languages.json",
  "./intelligence/manifest.json",
  "./intelligence/index.js",
  "./intelligence/README.md",
  "./intelligence/core/detect.js",
  "./intelligence/core/registry.js",
  "./intelligence/core/editor-manager.js",
  "./intelligence/offline/database.js",
  "./intelligence/offline/worker-loader.js",
  "./intelligence/offline/biome-installer.js",
  "./intelligence/workers/analysis.worker.js",
  "./n3xn-lang-highlights.js",
  "./css/theme.css",
  "./css/app.css",
  "./css/crt-polish.css",
  "./css/devtools.css",
  "./devtools.js",
  "./devtools.css",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./js/auth.js",
  "./js/app.js",
  "./js/console-capture.js",
  "./js/workspace-boot-diag.js",
  "./js/topbar-controls.js",
  "./js/window-controls-overlay.js",
  "./js/modal.js",
  "./js/plugin-system.js",
  "./plugins/crt-visual.js",
  "./plugins/monaco-workbench.js",
  "./plugins/monaco/manifest.json",
  "./js/monaco-plugin-loader.js",
  "./plugins/p5-runtime.js",
  "./js/version.js",
  "./js/compress.js",
  "./js/offline-proxy.js",
  "./bare-mux/bare-mux.js",
  "./bare-mux/bare-mux-worker.js",
  "./bare-mux/LICENSE.txt",
  "./transport/libcurl.mjs",
  "./js/penguin-eruda.js",
  "./js/eruda-controls.js",
  "./js/eruda.js",
  "./js/f5-bridge.js",
  "./js/dexx-eruda-tab.js",
  "./js/f5-overlay.js",
  "./eruda/eruda.js",
  "./eruda/n3xn-eruda.css",
  "./js/proxy-page-shell.js",
  "./js/proxy-page-shell-controller.js",
  "./js/runtime-agent.js",
  "./xk/runtime/dexx-eruda-appearance.js?v=4.9.39",
  "./xk/runtime/dexx-edit-page.js?v=4.9.41",
  "./xk/runtime/dexx-edit-storage.js?v=4.9.17",
  "./xk/runtime/dexx-edit-visual.js?v=4.9.41",
  "./dexx/index.html",
  "./dexx/popout.html",
  "./dexx/popout.css",
  "./dexx/README.md",
  "./dexx/app.css",
  "./dexx/app.js",
  "./dexx/data-format.js",
  "./js/cloak-presets.js",
  "./dexx/window-controls.js",
  "./dexx/modules/settings.js",
  "./dexx/settings-page.js",
  "./dexx/api.js",
  "./dexx/penguinproxy-sw.reference.js",
  "./dexx/penguinproxy-script.reference.js",
  "./dexx/scramjet.all.js",
  "./dexx/scramjet.sync.js",
  "./dexx/scramjet.sync.js.map",
  "./dexx/bareworker.js",
  "./scramjet.wasm.wasm",
  "./js/themes-catalog.js",
  "./js/settings-app.js",
  "./js/connectors-app.js",
  "./js/codemirror-loader.js",
  "./settings/index.html",
  "./connectors/index.html",
  "./mc/index.html",

  "./js/chat.js",
  "./js/collab.js",
  "./js/crypto.js",
  "./js/custom-languages.js",
  "./js/db.js",
  "./js/encoding.js",
  "./js/editor.js",
  "./js/image-editor.js",
  "./js/jspaint-bridge.js",
  "./jspaint/index.html",
  "./jspaint/sw.js",
  "./jspaint/src/sw-register.js",
  "./jspaint/src/n3xn-eruda.js",
  "./eruda/eruda.js",
  "./eruda/n3xn-eruda.css",
  "./jspaint/lib/os-gui/MenuBar.js",
  "./js/fs.js",
  "./js/opfs-storage.js",
  "./js/game-runner.js",
  "./js/github.js",
  "./js/html-visual.js",
  "./js/html-editor-host.js",
  "./html-editor/index.html",
  "./html-editor/css/editor.css",
  "./html-editor/src/bridge.js",
  "./html-editor/src/project.js",
  "./html-editor/src/editor.js",
  "./html-editor/src/preview.js",
  "./html-editor/src/tools.js",
  "./html-editor/src/workspaces.js",
  "./html-editor/src/main.js",
  "./js/lang-runner.js",
  "./js/media-editor.js",
  "./js/minecraft.js",
  "./js/monaco-settings.js",
  "./js/n3-site.js",
  "./js/n3xn-config.js",
  "./js/n3xn-devtools.js",
  "./js/penguin-eruda.js",
  "./js/eruda.js",
  "./js/nexc.js",
  "./js/nmath.js",
  "./js/performance.js",
  "./js/python.js",
  "./js/react-runner.js",
  "./js/runner.js",
  "./js/runtime-window.js",
  "./js/vfs-browser-bridge.js",
  "./js/workspace-notifications.js",
  "./js/workspaces.js",
  "./js/security-review.js",
  "./js/runtime-monitor.js",
  "./js/runtime-agent.js",
  "./js/runtime-devtools.js",
  "./js/workspace-relay.js",
  "./js/storage-backends.js",
  "./js/terminal.js",
  "./js/vfs-picker.js",
  "./js/xdebug.js",
];

const MONACO_CORE = [
  // Only assets required to start the pinned AMD editor are hard requirements.
  "languages.json",
  "min/vs/loader.js",
  "min/vs/editor/editor.main.js",
  "min/vs/editor/editor.main.css",
  "min/vs/base/worker/workerMain.js"
];

const MONACO_OPTIONAL_CORE = [
  // These improve icons, built-in language workers and tokenizers, but a
  // missing optional asset must never prevent the editor itself from opening.
  "min/vs/base/browser/ui/codicons/codicon/codicon.css",
  "min/vs/base/browser/ui/codicons/codicon/codicon.ttf",
  "min/vs/language/html/htmlWorker.js",
  "min/vs/language/css/cssWorker.js",
  "min/vs/language/json/jsonWorker.js",
  "min/vs/language/typescript/tsMode.js",
  "min/vs/language/typescript/tsWorker.js",
  "min/vs/basic-languages/javascript/javascript.js",
  "min/vs/basic-languages/typescript/typescript.js",
  "min/vs/basic-languages/html/html.js",
  "min/vs/basic-languages/css/css.js"
];

const PYODIDE_CORE = [
  "pyodide.js",
  "pyodide.asm.js",
  "pyodide.asm.wasm",
  "python_stdlib.zip",
  "pyodide-lock.json",
  "repodata.json",
];

/** Absolute URLs warmed into CDN_CACHE */
const EXTERNAL_CORE = [
  "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
  "https://cdn.jsdelivr.net/npm/@babel/standalone@7.26.5/babel.min.js",
  "https://cdn.jsdelivr.net/npm/wasmoon@1.16.0/dist/index.js",
  "https://cdn.jsdelivr.net/npm/wasmoon@1.16.0/+esm",
  "https://esm.sh/react@18.3.1",
  "https://esm.sh/react-dom@18.3.1/client",
  "https://esm.sh/react@18.3.1?dev",
  "https://cdn.jsdelivr.net/gh/kbsigmaboy67AtSchool/git@main/public/devtools.css",
  "https://cdn.jsdelivr.net/gh/kbsigmaboy67AtSchool/git@main/public/devtools.js",
  /* game / teaching packs — offline via /__cdn__/ */
  "https://cdn.jsdelivr.net/npm/kaboom@3000.1.17/dist/kaboom.js",
  "https://esm.sh/kaboom@3000.1.17",
  "https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js",
  "https://cdn.jsdelivr.net/npm/pixi.js@8.6.6/dist/pixi.min.js",
  "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.min.js",
  "https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js",
  "https://cdn.jsdelivr.net/npm/p5@1.11.1/lib/p5.min.js",
  "https://cdn.jsdelivr.net/npm/sql.js@1.11.0/dist/sql-wasm.js",
  "https://cdn.jsdelivr.net/npm/sql.js@1.11.0/dist/sql-wasm.wasm",
  "https://cdn.jsdelivr.net/npm/biwascheme@0.8.0/release/biwascheme-min.js",
  // WebLLM (browser local AI)
"https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm/+esm",
"https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.85/+esm",
"https://esm.sh/@mlc-ai/web-llm",
"https://esm.run/@mlc-ai/web-llm",
  // Dreamland Studio (offline via /__cdn__/jsdelivr/ & /__cdn__/esm/)
  "https://cdn.jsdelivr.net/npm/esbuild-wasm@0.24.2/esm/browser.min.js",
  "https://cdn.jsdelivr.net/npm/esbuild-wasm@0.24.2/esbuild.wasm",
  "https://esm.sh/dreamland",
  "https://esm.sh/dreamland/core",
  "https://esm.sh/dreamland/router",
];

async function readBootByteSample(response) {
  try {
    const reader = response?.clone?.().body?.getReader();
    if (!reader) return "";
    const result = await reader.read();
    try { await reader.cancel(); } catch (_) {}
    return Array.from((result.value || new Uint8Array(0)).subarray(0, 16), value => value.toString(16).padStart(2, "0")).join(" ");
  } catch (_) { return ""; }
}
async function reportBootProgress(progress,stage,detail,completed,total,extra={}) {
 const message={type:"N3XN_BOOT_PROGRESS",progress,stage,detail,completed,total,...extra};
 try{const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});for(const client of clients)client.postMessage(message);}catch(_){}
}
async function warmMonacoPlugins() {
  const cache = await caches.open(SHELL);
  const manifestUrl = new URL("/plugins/monaco/manifest.json", self.location.origin);
  try {
    let manifestResponse = await cache.match(manifestUrl.href);
    if (!manifestResponse) manifestResponse = await caches.match(manifestUrl.href);
    if (!manifestResponse) {
      try { manifestResponse = await fetch(manifestUrl.href, { cache: "no-store" }); } catch (_) {}
    }
    if (!manifestResponse?.ok) return;
    await cache.put(manifestUrl.href, manifestResponse.clone());
    const manifest = await manifestResponse.json();
    if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.plugins)) return;
    for (const plugin of manifest.plugins) {
      if (!plugin || plugin.enabled === false) continue;
      const assets = [plugin.module, ...(Array.isArray(plugin.assets) ? plugin.assets : [])].filter(Boolean);
      for (const asset of assets) {
        try {
          const url = new URL(String(asset), manifestUrl);
          if (url.origin !== self.location.origin || !url.pathname.startsWith("/plugins/")) continue;
          let response = null;
          try { response = await fetch(url.href, { cache: "no-store", credentials: "same-origin" }); } catch (_) {}
          let type = (response?.headers.get("content-type") || "").toLowerCase();
          const executableHtml = (url.pathname.endsWith(".js") || url.pathname.endsWith(".mjs")) && type.includes("text/html");
          if (!response?.ok || executableHtml) {
            response = await caches.match(url.href).catch(() => null);
            type = (response?.headers.get("content-type") || "").toLowerCase();
          }
          if (!response?.ok || (url.pathname.endsWith(".js") || url.pathname.endsWith(".mjs")) && type.includes("text/html")) {
            console.warn("[n3xn Monaco] Plugin asset skipped:", url.pathname, response?.status || "missing", type);
            continue;
          }
          await cache.put(url.href, response.clone());
        } catch (error) { console.warn("[n3xn Monaco] Plugin asset cache failed:", asset, error); }
      }
    }
  } catch (error) { console.warn("[n3xn Monaco] Plugin manifest cache pass skipped:", error); }
}
async function bootPause(ms=60){return new Promise(resolve=>setTimeout(resolve,ms));}
self.addEventListener("install",(event)=>{event.waitUntil((async()=>{
 await saveFlags();const cache=await caches.open(SHELL);let done=0,bytesDone=0;
 for(const url of SHELL_URLS){
  const absoluteUrl = new URL(url, self.location.href).href;
  try{
   try { await cache.add(absoluteUrl); }
   catch(networkError) {
    const previous = await caches.match(absoluteUrl);
    if (previous) await cache.put(absoluteUrl, previous.clone());
    else throw networkError;
   }
   let cached = await cache.match(absoluteUrl);
   const assetPath = new URL(absoluteUrl).pathname;
   const type = (cached?.headers?.get("content-type") || "").toLowerCase();
   const lowerAssetPath = assetPath.toLowerCase();
   const expectsCode = [".js", ".mjs", ".css", ".json", ".wasm"].some(extension => lowerAssetPath.endsWith(extension));
   if (cached && expectsCode && type.includes("text/html")) {
    await cache.delete(absoluteUrl);
    const previous = await caches.match(absoluteUrl);
    const previousType = (previous?.headers?.get("content-type") || "").toLowerCase();
    if (previous && !previousType.includes("text/html")) {
     await cache.put(absoluteUrl, previous.clone());
     cached = previous;
    } else {
     cached = null;
     console.warn("[n3xn boot] rejected HTML fallback for code asset:", assetPath);
    }
   }
   const bytes=Number(cached?.headers?.get("content-length"))||0;
   const byteSample=cached?await readBootByteSample(cached):"";
   if(bytes>0){bytesDone+=bytes;await reportBootProgress(5+Math.round((done+1)/Math.max(1,SHELL_URLS.length)*30),"CORE SHELL","Cached "+url.split("/").pop(),done+1,SHELL_URLS.length,{bytes,resource:url,byteSample,stageIndex:0});}
  }catch(error){console.warn("[n3xn boot] shell asset skipped:",url,error);}
  done++;await reportBootProgress(5+Math.round(done/Math.max(1,SHELL_URLS.length)*30),"CORE SHELL","Caching "+url.split("/").pop(),done,SHELL_URLS.length,{stageIndex:0});await bootPause(42);
 }
 const stages=[
  ["MONACO CORE","Preparing pinned Monaco 0.52.0 editor runtime and local plugins",async()=>{try{await warmMonaco();}catch(error){console.warn("[n3xn boot] Monaco core warm skipped:",error);}await warmMonacoPlugins();},1],
  ["ERUDA CORE","Preparing local Eruda developer tools",()=>warmEruda(),2],
  ["ERUDA MODULES","Loading DexX tools and Eruda extensions",async()=>{await warmErudaIntegration();await warmErudaPlugins();},2],
  ["UTILITY ASSETS","Preparing archive and utility libraries",async()=>{await warmJsZip();await warmJQuery();},2]
 ];
 for(let i=0;i<stages.length;i++){
  const [stage,detail,run,stageIndex]=stages[i];
  await reportBootProgress(35+i*16,stage,detail,i,stages.length,{stageIndex});
  try{await run();}catch(error){console.warn("[n3xn boot] stage incomplete:",stage,error);}
  await reportBootProgress(35+(i+1)*16,stage,detail+" · stage finished",i+1,stages.length,{stageIndex});
  await bootPause(160);
 }
 await cache.put(self.location.origin+"/__n3xn_boot_complete__",new Response(JSON.stringify({version:SHELL,completedAt:Date.now(),bytesReported:bytesDone}),{headers:{"Content-Type":"application/json"}}));
 await reportBootProgress(100,"SYSTEM READY","Core services initialized. Launching n3xn VFS.",stages.length,stages.length,{stageIndex:3});
 const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
 for(const client of clients)client.postMessage({type:"N3XN_BOOT_COMPLETE",version:SHELL});
 await self.skipWaiting();
})());});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL, LOCAL_VENDOR_CACHE, ERUDA_CACHE, MONACO_CDN_CACHE, PYODIDE_CACHE, CDN_CACHE, OFFLINE_ASSET_CACHE, INTELLIGENCE_TOOL_CACHE, VFS_RUN_MAP_CACHE, DEXX_CACHE, JSPAINT_CACHE]);
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k)));
      await loadFlags();
      await self.clients.claim();
    })()
  );
});

function mimeFor(path) {
  const p = String(path).split("?")[0].toLowerCase();
  if (p.endsWith(".wasm")) return "application/wasm";
  if (p.endsWith(".css")) return "text/css; charset=utf-8";
  if (p.endsWith(".json") || p.endsWith(".lock")) return "application/json";
  if (p.endsWith(".zip") || p.endsWith(".data")) return "application/octet-stream";
  if (p.endsWith(".mjs") || p.endsWith(".js")) return "application/javascript; charset=utf-8";
  if (p.endsWith(".html")) return "text/html; charset=utf-8";
  if (p.endsWith(".woff2")) return "font/woff2";
  if (p.endsWith(".woff")) return "font/woff";
  if (p.endsWith(".ttf")) return "font/ttf";
  if (p.endsWith(".png")) return "image/png";
  if (p.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

async function loadFlags() {
  try {
    const cache = await caches.open(SHELL);
    const res = await cache.match(FLAGS_URL);
    if (!res) return;
    const j = await res.json();
    if (typeof j.pyodide === "boolean") offlinePyodide = j.pyodide;
    if (typeof j.react === "boolean") offlineReact = j.react;
    if (typeof j.cdn === "boolean") offlineCdn = j.cdn;
  } catch (_) {}
}

async function saveFlags() {
  try {
    const cache = await caches.open(SHELL);
    await cache.put(
      FLAGS_URL,
      new Response(
        JSON.stringify({
          pyodide: offlinePyodide,
          react: offlineReact,
          cdn: offlineCdn,
          ts: Date.now(),
        }),
        { headers: { "Content-Type": "application/json" } }
      )
    );
  } catch (_) {}
}

async function cdnFetch(rel) {
  const res = await fetch(CDN + rel, { mode: "cors", credentials: "omit" });
  if (!res.ok) return res;
  const buf = await res.arrayBuffer();
  const headers = new Headers();
  const ct = (res.headers.get("Content-Type") || "").toLowerCase();
  if (rel.endsWith(".css") || ct.includes("css")) headers.set("Content-Type", "text/css; charset=utf-8");
  else if (rel.endsWith(".js") || ct.includes("javascript") || ct.includes("ecmascript"))
    headers.set("Content-Type", "application/javascript; charset=utf-8");
  else if (ct) headers.set("Content-Type", ct);
  else headers.set("Content-Type", "application/javascript; charset=utf-8");
  headers.set("Cache-Control", "public, max-age=31536000, no-transform");
  return new Response(buf, { status: 200, headers });
}

async function putBoth(cache, localUrl, remoteUrl, buf, contentType) {
  const headers = new Headers({
    "Content-Type": contentType || mimeFor(localUrl),
    "Cache-Control": "public, max-age=31536000, no-transform",
  });
  const out = new Response(buf.slice(0), { status: 200, headers });
  await cache.put(localUrl, out.clone());
  if (remoteUrl) await cache.put(remoteUrl, out.clone());
  return out;
}

let monacoOptionalWarmPromise = null;
async function isValidMonacoAsset(response, rel) {
  if (!response || !response.ok || response.type === "opaque") return false;
  const type = (response.headers.get("content-type") || "").toLowerCase();
  if (type.includes("text/html")) return false;
  const body = await response.clone().arrayBuffer();
  if (!body.byteLength) return false;

  // Pages fallbacks, captive portals, and proxy error documents can arrive
  // with a JavaScript MIME type. Reject their contents before caching/execution.
  if (/\.m?js$/i.test(rel)) {
    const prefix = new TextDecoder().decode(body.slice(0, 768))
      .replace(/^\uFEFF/, "").trimStart();
    if (/^(?:<|<!doctype\s+html|<\?xml)/i.test(prefix)) return false;
  }

  if (rel === "min/vs/loader.js") {
    const source = new TextDecoder().decode(body);
    if (!/requirejs|require\s*=|define\s*=/.test(source)) return false;
  }
  return true;
}

async function warmMonacoAsset(cache, rel) {
  const localUrl = self.location.origin + MONACO_LOCAL_PREFIX + rel;
  try {
    const existing = await cache.match(localUrl);
    if (existing) {
      if (await isValidMonacoAsset(existing, rel)) return true;
      await cache.delete(localUrl);
      console.warn("[n3xn Monaco] Discarded invalid cached asset; fetching the pinned package copy:", rel);
    }
    if (rel === "languages.json") {
      const local = await fetch(localUrl, { cache: "no-cache" });
      if (local.ok && !(local.headers.get("content-type") || "").includes("text/html")) {
        await cache.put(localUrl, local.clone());
        return true;
      }
      throw new Error("Local Monaco language registry is missing");
    }
    const remote = await fetch(MONACO_PACKAGE_BASE + rel, {
      mode: "cors", credentials: "omit", redirect: "follow"
    });
    if (!(await isValidMonacoAsset(remote, rel))) throw new Error("Invalid or empty pinned asset response (HTTP " + remote.status + ")");

    await cache.put(localUrl, remote.clone());
    return true;
  } catch (error) {
    console.warn("[n3xn Monaco] Asset not warmed:", rel, error);
    return false;
  }
}

async function warmMonaco() {
  const cache = await caches.open(MONACO_CDN_CACHE);
  let ready = 0;
  for (const rel of MONACO_CORE) {
    if (await warmMonacoAsset(cache, rel)) ready++;
    await new Promise(resolve => setTimeout(resolve, 70));
  }
  console.info("[n3xn Monaco] Required core warm:", ready + "/" + MONACO_CORE.length);
  // Optional tokenizers/workers are strictly on-demand. Full package caching
  // is an explicit background task, never part of initial VFS boot.
  return ready;
}

// Cache every file in the exact published npm package, including AMD, ESM,
// source maps, declarations, metadata, and documentation. This is intentionally
// comprehensive; browser storage quota is reported instead of silently claiming
// the package is complete.
async function warmMonacoPackage() {
  if (monacoPackageWarmPromise) return monacoPackageWarmPromise;
  monacoPackageWarmPromise = (async () => {
    const cache = await caches.open(MONACO_CDN_CACHE);
    const send = async (detail) => {
      try {
        const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const client of clients) client.postMessage({ type: "N3XN_MONACO_PROGRESS", version: MONACO_VERSION, ...detail });
      } catch (_) {}
    };
    let manifest = null;
    const savedManifest = await cache.match(MONACO_PACKAGE_MANIFEST_KEY);
    if (savedManifest) {
      try { manifest = await savedManifest.json(); } catch (_) {}
    }
    if (!manifest) {
      const response = await fetch(MONACO_PACKAGE_LIST_URL, { mode: "cors", credentials: "omit", cache: "no-cache" });
      if (!response.ok) throw new Error("jsDelivr package index HTTP " + response.status);
      manifest = await response.json();
      if (!Array.isArray(manifest.files)) throw new Error("jsDelivr package index has no files array");
      await cache.put(MONACO_PACKAGE_MANIFEST_KEY, new Response(JSON.stringify(manifest), {
        headers: { "Content-Type": "application/json" }
      }));
    }
    const paths = manifest.files
      .map(file => String(file.name || "").replace(/^\/+/, ""))
      .filter((path, index, all) => path && all.indexOf(path) === index);
    if (!paths.length) throw new Error("Monaco package manifest is empty");
    // Completion markers are only hints: Cache Storage may evict individual
    // entries while leaving the marker. Verify every package path before skip.
    const savedComplete = await cache.match(MONACO_PACKAGE_COMPLETE_KEY);
    if (savedComplete) {
      try {
        const marker = await savedComplete.json();
        if (marker.complete === true && marker.version === MONACO_VERSION && marker.total === paths.length) {
          let intact = true;
          for (const path of paths) {
            const entry = await cache.match(self.location.origin + MONACO_LOCAL_PREFIX + path);
            if (!entry || !entry.ok || entry.type === "opaque") { intact = false; break; }
            const type = (entry.headers.get("content-type") || "").toLowerCase();
            if (type.includes("text/html")) { intact = false; break; }
            const body = await entry.clone().arrayBuffer();
            if (!body.byteLength) { intact = false; break; }
            if (path === "min/vs/loader.js") {
              const source = new TextDecoder().decode(body);
              if (!/requirejs|require\s*=|define\s*=/.test(source)) { intact = false; break; }
            }
          }
          if (intact) {
            const result = { ...marker, phase: "complete", skipped: true, verified: paths.length };
            console.info("[n3xn Monaco] Full package verified intact; skipping repeat warm:", result);
            return result;
          }
          console.warn("[n3xn Monaco] Completion marker was stale; repairing missing or invalid package entries.");
          await cache.delete(MONACO_PACKAGE_COMPLETE_KEY);
        }
      } catch (error) {
        console.warn("[n3xn Monaco] Could not verify prior completion marker; rebuilding:", error);
        await cache.delete(MONACO_PACKAGE_COMPLETE_KEY);
      }
    }
    let completed = 0, cached = 0, failed = 0, cursor = 0, quotaFailure = null;
    await send({ phase: "start", total: paths.length, completed, cached, failed });
    const worker = async () => {
      while (cursor < paths.length && !quotaFailure) {
        const path = paths[cursor++];
        const localUrl = self.location.origin + MONACO_LOCAL_PREFIX + path;
        try {
          const existing = await cache.match(localUrl);
          if (existing) {
            const type = (existing.headers.get("content-type") || "").toLowerCase();
            const body = await existing.clone().arrayBuffer();
            let valid = existing.ok && existing.type !== "opaque" && body.byteLength > 0 && !type.includes("text/html");
            if (valid && path === "min/vs/loader.js") {
              const source = new TextDecoder().decode(body);
              valid = /requirejs|require\s*=|define\s*=/.test(source);
            }
            if (valid) cached++;
            else await cache.delete(localUrl);
          }
          if (!await cache.match(localUrl)) {
            const response = await fetch(MONACO_PACKAGE_BASE + path, {
              mode: "cors", credentials: "omit", redirect: "follow"
            });
            const type = (response.headers.get("content-type") || "").toLowerCase();
            if (!response.ok || response.type === "opaque" || type.includes("text/html")) throw new Error("HTTP " + response.status + " / invalid content type " + type);
            const body = await response.clone().arrayBuffer();
            if (!body.byteLength) throw new Error("Empty Monaco package asset");
            if (path === "min/vs/loader.js") {
              const source = new TextDecoder().decode(body);
              if (!/requirejs|require\s*=|define\s*=/.test(source)) throw new Error("Invalid AMD loader in package response");
            }
            await cache.put(localUrl, response.clone());
            cached++;
          }
        } catch (error) {
          failed++;
          if (error && (error.name === "QuotaExceededError" || /quota/i.test(error.message || ""))) {
            quotaFailure = error;
          } else {
            console.warn("[n3xn Monaco] Package asset failed:", path, error);
          }
        }
        completed++;
        if (completed % 20 === 0 || completed === paths.length || quotaFailure) {
          await send({ phase: quotaFailure ? "quota" : "progress", total: paths.length, completed, cached, failed, current: path, error: quotaFailure ? String(quotaFailure.message || quotaFailure) : undefined });
        }
      }
    };
    // A small bounded pool avoids hundreds of simultaneous requests on
    // memory-constrained Chromebooks while still warming faster than serial IO.
    await Promise.all([worker(), worker(), worker(), worker()]);
    const result = {
      phase: quotaFailure ? "quota" : failed ? "partial" : "complete",
      version: MONACO_VERSION, total: paths.length, completed, cached, failed,
      error: quotaFailure ? String(quotaFailure.message || quotaFailure) : undefined
    };
    if (result.phase === "complete") {
      await cache.put(MONACO_PACKAGE_COMPLETE_KEY, new Response(JSON.stringify({
        complete: true, version: MONACO_VERSION, total: paths.length, cached,
        completedAt: Date.now()
      }), { headers: { "Content-Type": "application/json" } }));
    }
    await send(result);
    console.info("[n3xn Monaco] Full package cache result:", result);
    if (result.phase !== "complete") monacoPackageWarmPromise = null;
    return result;
  })().catch(error => {
    monacoPackageWarmPromise = null;
    throw error;
  });
  return monacoPackageWarmPromise;
}

async function warmMinecraftOffline() {
  const cache = await caches.open(SHELL);
  const candidates = [
    self.location.origin + "/github-assets/MINECRAFT/" + MC_OFFLINE_FILE,
    self.location.origin + "/mc-source.html",
  ];
  try { candidates.push(MC_OFFLINE_URL); } catch (_) {}

  for (const url of candidates) {
    try {
      const res = await fetch(url, { credentials: "omit", redirect: "follow" });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 1000000) continue; // reject SPA / tip pages
      const sample = new TextDecoder().decode(buf.slice(0, 4000)).toLowerCase();
      if (sample.includes("n3xn virtual") || sample.includes("minecraft not cached")) continue;
      const html = new Response(buf, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
          "X-N3xn-Mc": "1",
        },
      });
      await cache.put(self.location.origin + "/mc.html", html.clone());
      await cache.put("/mc.html", html.clone());
      console.info("[n3xn sw] mc.html cached", buf.byteLength, "bytes");
      return;
    } catch (err) {
      console.warn("[n3xn sw] mc try", String(err && err.message || err).slice(0, 100));
    }
  }

  const tip = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Minecraft setup</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;
background:#0a0a0f;color:#e2e8f0;padding:1.5rem;line-height:1.5}
.box{max-width:420px;border:1px solid #334155;border-radius:12px;padding:1.5rem;background:#0d1117}
h1{margin:0 0 .5rem;font-size:1.25rem;color:#00f3ff}
p{margin:.5rem 0;color:#94a3b8;font-size:.9rem}
code{background:#1e293b;padding:2px 6px;border-radius:4px;font-size:.8rem}
button,label.btn{display:inline-block;margin-top:.75rem;padding:.65rem 1rem;border:0;border-radius:8px;
background:#00f3ff;color:#000;font-weight:700;cursor:pointer;font-size:.9rem}
button.secondary{background:#1e293b;color:#e2e8f0;margin-left:.5rem}
#status{margin-top:1rem;font-size:.85rem;color:#a5f3fc;white-space:pre-wrap}
</style></head><body><div class="box">
<h1>Minecraft not cached yet</h1>
<p>Browsers cannot auto-fetch the release (CORS). Do this once:</p>
<p><strong>1.</strong> Download the HTML (Chrome / Files app).<br>
<strong>2.</strong> Import it below — seeds <code>/mc.html</code> on this device.</p>
<label class="btn"><input type="file" id="f" accept=".html,text/html" hidden>Import Minecraft .html</label>
<button type="button" class="secondary" id="reload">Retry open</button>
<p style="margin-top:1rem">Or in n3xn terminal: <code>minecraft get 1.8-better</code> then <code>minecraft import</code></p>
<div id="status"></div>
<script>
const status = document.getElementById("status");
function log(m){ status.textContent = m; }
document.getElementById("f").onchange = async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  log("Reading " + file.name + "…");
  try {
    const buf = await file.arrayBuffer();
    if (buf.byteLength < 500000) throw new Error("File too small (" + buf.byteLength + " bytes) — pick the full game HTML");
    const names = ["n3xn-shell-v11","n3xn-shell-v10","n3xn-shell-v9","n3xn-shell-v8"];
    for (const name of names) {
      try {
        const cache = await caches.open(name);
        const res = new Response(buf.slice(0), {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "X-N3xn-Mc": "1",
            "Cache-Control": "public, max-age=31536000"
          }
        });
        await cache.put(location.origin + "/mc.html", res.clone());
        await cache.put("/mc.html", res.clone());
      } catch (err) { console.warn(err); }
    }
    log("Cached " + Math.round(buf.byteLength/1048576) + " MB. Reloading…");
    location.reload();
  } catch (err) {
    log(String(err.message || err));
  }
};
document.getElementById("reload").onclick = () => location.reload();
</script>
</div></body></html>`;

  const html = new Response(tip, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "X-N3xn-Mc": "0" },
  });
  // Only store tip if no real game cached
  const existing = await cache.match("/mc.html");
  if (existing) {
    const x = existing.headers.get("X-N3xn-Mc");
    if (x === "1") return;
    const b = await existing.clone().arrayBuffer();
    if (b.byteLength > 1000000) return;
  }
  await cache.put(self.location.origin + "/mc.html", html.clone());
  await cache.put("/mc.html", html);
}

async function warmN3xnChat() {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(N3XN_CHAT_SRC || VORTEX_GITHUB_URL, { mode: "cors" });
    if (!res.ok) return;
    const buf = await res.arrayBuffer();
    const html = new Response(buf, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
    await cache.put(self.location.origin + "/n3xn-chat.html", html.clone());
    await cache.put("/n3xn-chat.html", html.clone());
    await cache.put(self.location.origin + "/V0RT3X_chat.html", html.clone());
  } catch (err) {
    console.warn("[n3xn sw] n3xn-chat", err);
  }
}

async function warmVortexChat() {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(VORTEX_GITHUB_URL, { mode: "cors" });
    if (!res.ok) return;
    const buf = await res.arrayBuffer();
    await cache.put(
      self.location.origin + "/V0RT3X_chat.html",
      new Response(buf, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } })
    );
  } catch (err) {
    console.error("[n3xn sw] V0RT3X", err);
  }
}

async function warmPyodide() {
  if (!offlinePyodide) return;
  const cache = await caches.open(PYODIDE_CACHE);
  for (const f of PYODIDE_CORE) {
    const remote = PY_CDN + f;
    const local = self.location.origin + PY_PREFIX + PY_VER + "/full/" + f;
    try {
      if (await cache.match(local)) continue;
      const res = await fetch(remote, { mode: "cors", credentials: "omit" });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      await putBoth(cache, local, remote, buf, mimeFor(f));
    } catch (_) {}
  }
}


const ERUDA_PLUGIN_PACKAGES = [
  "eruda-code@2.2.0",
  "eruda-monitor@1.1.2",
  "eruda-features@2.1.0",
  "eruda-timing@2.0.1",
  "eruda-benchmark@2.0.1",
  "eruda-geolocation@2.1.0",
  "eruda-orientation@2.1.1",
  "eruda-touches@2.1.0",
  "eruda-vue@1.1.1"
];

async function erudaPluginProxy(req, url) {
  const packagePath = url.pathname.slice(ERUDA_PLUGIN_PREFIX.length);
  if (!/^eruda-[a-z0-9-]+@\d+\.\d+\.\d+$/.test(packagePath)) {
    return new Response("Invalid pinned Eruda plugin path", { status: 400 });
  }
  const cache = await caches.open(LOCAL_VENDOR_CACHE);
  const localUrl = self.location.origin + ERUDA_PLUGIN_PREFIX + packagePath;
  let hit = await cache.match(localUrl);
  if (hit) {
    const type = (hit.headers.get("content-type") || "").toLowerCase();
    const bytes = await hit.clone().arrayBuffer();
    if (hit.ok && hit.type !== "opaque" && bytes.byteLength > 100 && !type.includes("text/html")) return hit;
    await cache.delete(localUrl);
    console.warn("[n3xn Eruda] Removed invalid cached plugin:", packagePath);
  }
  try {
    const response = await fetch("https://cdn.jsdelivr.net/npm/" + packagePath, {
      mode: "cors", credentials: "omit", redirect: "follow"
    });
    const type = (response.headers.get("content-type") || "").toLowerCase();
    if (!response.ok || response.type === "opaque" || type.includes("text/html")) throw new Error("HTTP " + response.status + " / invalid content type " + type);
    const bytes = await response.clone().arrayBuffer();
    if (bytes.byteLength <= 100) throw new Error("Plugin bundle is empty or truncated");
    await cache.put(localUrl, response.clone());
    return response;
  } catch (error) {
    console.warn("[n3xn Eruda] Plugin unavailable:", packagePath, error);
    return new Response("Eruda plugin unavailable offline: " + packagePath, {
      status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

const ERUDA_INTEGRATION_ASSETS = [
  "/js/penguin-eruda.js",
  "/js/eruda-controls.js",
  "/js/eruda.js",
  "/js/dexx-eruda-tab.js",
  "/js/runtime-devtools.js",
  "/jspaint/src/n3xn-eruda.js",
  "/xk/runtime/dexx-eruda-appearance.js?v=4.9.39",
  "/xk/runtime/dexx-edit-page.js?v=4.9.41",
  "/xk/runtime/dexx-edit-storage.js?v=4.9.17",
  "/xk/runtime/dexx-edit-visual.js?v=4.9.41"
];

async function warmErudaIntegration() {
  const cache = await caches.open(SHELL);
  let ready = 0;
  for (const path of ERUDA_INTEGRATION_ASSETS) {
    const url = new URL(path, self.location.origin).href;
    try {
      const cached = await cache.match(url);
      if (cached) {
        const type = (cached.headers.get("content-type") || "").toLowerCase();
        const bytes = await cached.clone().arrayBuffer();
        if (cached.ok && !type.includes("text/html") && bytes.byteLength > 100) { ready++; await new Promise(resolve => setTimeout(resolve, 55)); continue; }
        await cache.delete(url);
      }
      const response = await fetch(url, { cache: "reload", credentials: "same-origin" });
      const type = (response.headers.get("content-type") || "").toLowerCase();
      if (!response.ok || type.includes("text/html")) throw new Error("HTTP " + response.status + " / invalid content type " + type);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength <= 100) throw new Error("Asset is empty or truncated");
      await cache.put(url, new Response(bytes, {status:200,headers:{"Content-Type":type||mimeFor(path),"Cache-Control":"public, max-age=31536000, immutable","X-N3XN-Eruda-Integration":"1"}}));
      ready++;
    } catch (error) { console.warn("[n3xn Eruda] Integration asset not warmed:", path, error); }
    await new Promise(resolve => setTimeout(resolve, 75));
  }
  console.info("[n3xn Eruda] Modified integration assets warmed:", ready + "/" + ERUDA_INTEGRATION_ASSETS.length);
  return ready;
}
async function warmErudaPlugins() {
  let ready = 0;
  for (const packagePath of ERUDA_PLUGIN_PACKAGES) {
    try {
      const url = new URL(ERUDA_PLUGIN_PREFIX + packagePath, self.location.origin);
      const response = await erudaPluginProxy(new Request(url), url);
      if (response.ok) ready++;
    } catch (error) { console.warn("[n3xn Eruda] Plugin warm failed:", packagePath, error); }
    await new Promise(resolve => setTimeout(resolve, 95));
  }
  console.info("[n3xn Eruda] Plugin packs warmed:", ready + "/" + ERUDA_PLUGIN_PACKAGES.length);
  return ready;
}

async function erudaAssetProxy(req, url) {
  const cache = await caches.open(ERUDA_CACHE);
  const localUrl = self.location.origin + ERUDA_PREFIX + "eruda.js";
  let hit = await cache.match(localUrl);
  if (hit) {
    const type = (hit.headers.get("content-type") || "").toLowerCase();
    const bytes = await hit.clone().arrayBuffer();
    if (hit.ok && hit.type !== "opaque" && bytes.byteLength >= 10000 && !type.includes("text/html")) return hit;
    await cache.delete(localUrl);
    console.warn("[n3xn Eruda] Removed invalid cached Eruda bundle.");
  }
  const candidates = [
    async () => fetch(localUrl, { cache: "reload" })
  ];
  let lastError = null;
  for (const load of candidates) {
    try {
      const response = await load();
      const type = (response.headers.get("content-type") || "").toLowerCase();
      if (!response.ok || type.includes("text/html")) throw new Error("HTTP " + response.status + " / invalid content type " + type);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength < 10000) throw new Error("Eruda bundle is incomplete (" + bytes.byteLength + " bytes)");
      const out = new Response(bytes, {
        status: 200,
        headers: {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-N3XN-Eruda-Version": "3.4.3"
        }
      });
      await cache.put(localUrl, out.clone());
      return out;
    } catch (error) {
      lastError = error;
    }
  }
  console.warn("[n3xn Eruda] Official 3.4.3 bundle unavailable:", lastError);
  return new Response("Eruda 3.4.3 is unavailable: " + (lastError?.message || lastError || "offline"), {
    status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3XN-Eruda-Error": "bundle-unavailable" }
  });
}

async function warmEruda() {
  const cache = await caches.open(LOCAL_VENDOR_CACHE);
  const bundleUrl = self.location.origin + ERUDA_PREFIX + "eruda.js";
  let bundleReady = false;
  try {
    const response = await erudaAssetProxy(new Request(bundleUrl), new URL(bundleUrl));
    bundleReady = response.ok;
  } catch (error) {
    console.warn("[n3xn Eruda] Bundle warm failed:", error);
  }
  const cssUrl = self.location.origin + ERUDA_PREFIX + "n3xn-eruda.css";
  let cssEntry = await cache.match(cssUrl);
  let cssReady = false;
  if (cssEntry) {
    const type = (cssEntry.headers.get("content-type") || "").toLowerCase();
    const bytes = await cssEntry.clone().arrayBuffer();
    cssReady = cssEntry.ok && !type.includes("text/html") && bytes.byteLength >= 100;
    if (!cssReady) await cache.delete(cssUrl);
  }
  if (!cssReady) {
    try {
      const response = await fetch(cssUrl, { cache: "reload" });
      if (!response.ok || (response.headers.get("content-type") || "").toLowerCase().includes("text/html")) throw new Error("HTTP " + response.status + " / invalid stylesheet response");
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength < 100) throw new Error("stylesheet is incomplete");
      await cache.put(cssUrl, new Response(bytes, {
        status: 200,
        headers: { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=31536000, immutable" }
      }));
      cssReady = true;
    } catch (error) {
      console.warn("[n3xn Eruda] Local stylesheet unavailable:", error);
    }
  }
  console.info("[n3xn Eruda] Shared Eruda vendor ready:", { bundleReady, cssReady, version: "3.4.3" });
  return bundleReady && cssReady;
}

async function warmJQuery() {
  const cache = await caches.open(CDN_CACHE);
  let warmed = false;
  for (const url of JQUERY_BUNDLE_URLS) {
    if (await cache.match(url)) { warmed = true; continue; }
    try {
      const response = await fetch(url, {mode:"cors",credentials:"omit",cache:"reload"});
      const type = (response.headers.get("content-type") || "").toLowerCase();
      if (!response.ok || type.includes("text/html")) throw new Error("jQuery CDN returned HTTP/HTML response");
      const source = await response.arrayBuffer();
      if (source.byteLength < 20000) throw new Error("jQuery bundle was incomplete");
      await cache.put(url, new Response(source, {
        status:200,
        headers:{"Content-Type":"application/javascript; charset=utf-8","Cache-Control":"public, max-age=31536000, immutable"}
      }));
      warmed = true;
    } catch (error) {
      console.warn("[n3xn sw] jQuery offline warm failed (" + url + "):", error);
    }
  }
  return warmed;
}

async function warmJsZip() {
  const cache = await caches.open(CDN_CACHE);
  if (await cache.match(JSZIP_BUNDLE_URL)) return true;
  try {
    const response = await fetch(JSZIP_BUNDLE_URL, { mode: "cors", credentials: "omit", cache: "reload" });
    if (!response.ok) throw new Error("JSZip bundle HTTP " + response.status);
    const source = await response.arrayBuffer();
    if (source.byteLength < 10000) throw new Error("JSZip bundle was incomplete");
    await cache.put(JSZIP_BUNDLE_URL, new Response(source, {
      status: 200,
      headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=31536000, immutable" }
    }));
    return true;
  } catch (error) {
    console.warn("[n3xn sw] JSZip offline warm failed:", error);
    return false;
  }
}

async function warmDexxWasm() {
  const cache = await caches.open(SHELL);
  if (await cache.match(DEXX_WASM_LOCAL)) return true;
  try {
    const response = await fetch(DEXX_WASM_LOCAL, { cache: "no-store" });
    if (!response.ok) throw new Error("Local Dexx Proxy WASM HTTP " + response.status);
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength < 100000) throw new Error("Dexx Proxy WASM was incomplete");
    await cache.put(DEXX_WASM_LOCAL, new Response(bytes, {
      status: 200,
      headers: { "Content-Type": "application/wasm", "Cache-Control": "public, max-age=31536000, immutable" }
    }));
    return true;
  } catch (error) {
    console.warn("[n3xn sw] Dexx Proxy WASM warm failed:", error);
    return false;
  }
}

async function warmExternal() {
  if (!offlineCdn && !offlineReact) return;
  const cache = await caches.open(CDN_CACHE);
  for (const u of EXTERNAL_CORE) {
    try {
      if (await cache.match(u)) continue;
      const res = await fetch(u, { mode: "cors", credentials: "omit", redirect: "follow" });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      const ct = res.headers.get("Content-Type") || mimeFor(u);
      await putBoth(cache, u, null, buf, ct);
      // proxy mirror
      let proxied = null;
      if (u.startsWith("https://cdn.jsdelivr.net/"))
        proxied = self.location.origin + CDN_PREFIX + "jsdelivr/" + u.slice("https://cdn.jsdelivr.net/".length);
      else if (u.startsWith("https://esm.sh/"))
        proxied = self.location.origin + CDN_PREFIX + "esm/" + u.slice("https://esm.sh/".length);
      else if (u.startsWith("https://cdnjs.cloudflare.com/"))
        proxied = self.location.origin + CDN_PREFIX + "cdnjs/" + u.slice("https://cdnjs.cloudflare.com/".length);
      else if (u.startsWith("https://fonts.googleapis.com/"))
        proxied = self.location.origin + CDN_PREFIX + "gfonts/" + u.slice("https://fonts.googleapis.com/".length);
      if (proxied) await putBoth(cache, proxied, null, buf, ct);
    } catch (_) {}
  }
}

function pinDexxConfig(worker, config) {
  if (!worker || !config || typeof config.prefix !== "string" ||
      !config.files || typeof config.files.wasm !== "string") {
    throw new Error("Cannot pin an invalid Dexx worker config");
  }
  if (worker.__n3xnConfigPinned) {
    worker.config = config;
    return worker.config;
  }
  let stableConfig = config;
  // Dexx's message listener assigns this.config = event.data.config.
  // Ignore empty/partial loadConfig messages instead of allowing them to erase
  // the validated config while fetch() is suspended on clients.get().
  Object.defineProperty(worker, "config", {
    configurable: true,
    enumerable: true,
    get() { return stableConfig; },
    set(next) {
      if (next && typeof next.prefix === "string" &&
          next.files && typeof next.files.wasm === "string") stableConfig = next;
    }
  });
  Object.defineProperty(worker, "__n3xnConfigPinned", { value: true });
  return worker.config;
}

async function waitForDexxConfig(worker, timeoutMs = 15000) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeoutMs) {
    try {
      await worker.loadConfig();
    } catch (error) {
      lastError = error;
    }
    const config = worker.config;
    if (config && typeof config.prefix === "string" &&
        DEXX_PREFIXES.includes(config.prefix) &&
        config.files && typeof config.files.wasm === "string") {
      return config;
    }
    await new Promise(resolve => setTimeout(resolve, 75));
  }
  const detail = lastError ? " (" + (lastError.message || String(lastError)) + ")" : "";
  throw new Error("Dexx controller config is not ready in dexx.01 IndexedDB; expected one of " + DEXX_PREFIXES.join(" or ") + detail);
}

async function initializeDexxWorkerConfig(worker) {
  if (worker.__n3xnCodecInitialized) return worker.config;

  // The controller posts "loadConfig" to the root SW. Dexx's message
  // handler assigns worker.config directly, but does NOT run its internal
  // config initializer (Nk), which installs the module-level codec used by
  // URL decoding. Because loadConfig() returns early when this.config exists,
  // explicitly clear that message-populated value and reload from IndexedDB
  // through Dexx's own loader before routing any requests.
  await waitForDexxConfig(worker);
  worker.config = null;
  await worker.loadConfig();

  const initialized = worker.config;
  if (!initialized || typeof initialized.prefix !== "string" ||
      !DEXX_PREFIXES.includes(initialized.prefix) ||
      !initialized.files || typeof initialized.files.wasm !== "string") {
    throw new Error("Dexx's internal config initialization did not restore a valid worker config");
  }

  // Preserve selected aliases but migrate the two retired /proxy/ config
  // prefixes to the canonical browser prefix.
  if (DEXX_LEGACY_PREFIXES.includes(initialized.prefix)) initialized.prefix = DEXX_PREFIX;
  pinDexxConfig(worker, initialized);
  Object.defineProperty(worker, "__n3xnCodecInitialized", { value: true });
  console.info("[n3xn sw] Dexx Proxy worker config and URL codec initialized");
  return worker.config;
}

// Decode a route payload and unwrap any same-origin proxy route nested inside it.
// This prevents Scramjet from receiving a URL that points back at this proxy origin.
function unwrapDexxRoutePayload(payload) {
  let current = String(payload || "");
  for (let depth = 0; depth < 8; depth++) {
    let decoded;

    // Do not decode percent escapes inside an already-absolute target URL:
    // they may be meaningful path/query data. Only decode route wrappers.
    try {
      const absolute = new URL(current);
      if (absolute.origin !== self.location.origin || !isDexxProxyPath(absolute)) return current;
      const prefix = DEXX_PREFIXES.find(item => absolute.pathname.startsWith(item));
      if (!prefix) return current;
      current = absolute.pathname.slice(prefix.length) + absolute.search + absolute.hash;
      continue;
    } catch (_) {}

    try {
      decoded = /^(?:~n0|~u0)/i.test(current)
        ? decodeURIComponent(current.slice(3))
        : /^(?:_n3|~n1|~n2\.|~\.b\(|~\.h)/i.test(current)
          ? unshuffleRoutePayload(current)
          : decodeURIComponent(current);
    } catch (_) {
      return current;
    }
    if (!decoded || decoded === current) return current;

    let nested;
    try {
      nested = new URL(decoded);
    } catch (_) {
      // Some shuffled payloads contain a still-percent-encoded URL. Give the
      // next pass a chance to decode that layer instead of treating it as final.
      current = decoded;
      continue;
    }

    if (nested.origin !== self.location.origin || !isDexxProxyPath(nested)) return decoded;

    const nestedPrefix = DEXX_PREFIXES.find(item => nested.pathname.startsWith(item));
    if (!nestedPrefix) return decoded;
    current = nested.pathname.slice(nestedPrefix.length) + nested.search + nested.hash;
  }
  return current;
}

function normalizeDexxTarget(value) {
  const target = String(value || "").trim();
  if (/^(?:https?|wss?|file|vfs|n3xn):\/\//i.test(target)) return target;
  // Bare hostnames are not destinations; require an explicit scheme.
  return target;
}
function dexxTargetUrlFromRoute(requestUrl) {
  try {
    const url = new URL(requestUrl);
    const prefix = DEXX_PREFIXES.find(item => url.pathname.startsWith(item));
    if (!prefix) return "";
    const payload = unwrapDexxRoutePayload(url.pathname.slice(prefix.length));
    const target = normalizeDexxTarget(payload);
    return /^(?:https?|wss?|file|vfs|n3xn):\/\//i.test(target) ? target : "";
  } catch (_) { return ""; }
}

function dexxPatternMatches(pattern, target) {
  const value = String(pattern || "").trim();
  if (!value || !target) return false;
  if (value === "*") return true;
  const parts = value.split("*");
  return String(target).startsWith(parts[0]) && (parts.length < 2 || String(target).includes(parts[1]));
}
function applyDexxIframePolicy(html, policy, forceAll = false) {
  const hasSandbox = Object.prototype.hasOwnProperty.call(policy || {}, "innerSandboxEnabled");
  const hasAllow = Object.prototype.hasOwnProperty.call(policy || {}, "innerAllow");
  const hasFullscreen = Object.prototype.hasOwnProperty.call(policy || {}, "innerAllowFullscreen");
  if (!forceAll && !hasSandbox && !hasAllow && !hasFullscreen) return html;
  const attr = value => String(value || "").replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;");
  const allSandbox = "allow-downloads allow-forms allow-modals allow-orientation-lock allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-presentation allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation allow-top-navigation-by-user-activation allow-top-navigation-to-custom-protocols";
  const allAllow = "accelerometer *; autoplay *; camera *; clipboard-read *; clipboard-write *; display-capture *; encrypted-media *; fullscreen *; gamepad *; geolocation *; gyroscope *; magnetometer *; microphone *; midi *; payment *; picture-in-picture *; publickey-credentials-get *; screen-wake-lock *; serial *; usb *; web-share *; xr-spatial-tracking *";
  return html.replace(/<iframe\b[^>]*>/gi, tag => {
    let next = tag;
    if (forceAll && !/\bdata-n3xn-cloaked-frame\b/i.test(next)) next = next.replace(/>$/, ' data-n3xn-cloaked-frame="1">');
    if (forceAll || hasSandbox) {
      next = next.replace(/\s+sandbox(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "");
      const value = forceAll ? allSandbox : (policy.innerSandboxEnabled ? String(policy.innerSandbox || "allow-scripts") : "");
      if (value) next = next.replace(/>$/, ' sandbox="' + attr(value) + '">');
    }
    if (forceAll || hasAllow) {
      next = next.replace(/\s+allow(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "");
      const value = forceAll ? allAllow : String(policy.innerAllow || "").trim();
      if (value) next = next.replace(/>$/, ' allow="' + attr(value) + '">');
    }
    if (forceAll || hasFullscreen) {
      next = next.replace(/\s+allowfullscreen(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "");
      if (forceAll || policy.innerAllowFullscreen) next = next.replace(/>$/, " allowfullscreen>");
    }
    return next;
  });
}
function dexxJavaScriptDisabled(target, policy) {
  return String(policy?.disableJsPatterns || "").split(/[\n,]/).some(pattern => dexxPatternMatches(pattern, target));
}
function injectN3xnRuntimeIntoDexxHtml(response, requestUrl, isDocumentRequest = true, destination = "document") {
  if (!response || response.status === 204 || response.status === 304 || !isDocumentRequest) return Promise.resolve(response);
  const contentType = (response.headers.get("Content-Type") || "").toLowerCase();
  if (!contentType.includes("text/html")) return Promise.resolve(response);
  return response.clone().text().then(async html => {
    if (!html) return response;
    // Cached HTML may already contain marker scripts from an earlier attempt
    // that were blocked by CSP or failed during startup. Never treat marker
    // attributes as proof that the runtime actually executed: strip our own
    // old tags and inject a fresh pair on every HTML document response.
    let out = String(html).replace(/^\uFEFF/, "");
    const pageTarget = dexxTargetUrlFromRoute(requestUrl) || requestUrl;
    const pagePolicy = await readDexxPolicy();
    const disablePageJs = dexxJavaScriptDisabled(pageTarget, pagePolicy);
    let isCloakedRoute = false;
    try { isCloakedRoute = new URL(String(requestUrl || ""), self.location.origin).searchParams.get("n3xnCloaked") === "1"; } catch (_) {}
    out = applyDexxIframePolicy(out, pagePolicy, isCloakedRoute);
    if (pagePolicy.blockForms === true) {
      out = out.replace(/<form\b[^>]*>[\s\S]*?<\/form\s*>/gi, "");
      out = out.replace(/<form\b[^>]*\/?\s*>/gi, "");
    }
    if (disablePageJs) {
      out = out.replace(/<script\b(?![^>]*data-n3xn-)[^>]*>[\s\S]*?<\/script\s*>/gi, "");
      out = out.replace(/<script\b(?![^>]*data-n3xn-)[^>]*\/?\s*>/gi, "");
    }
    out = out.replace(/<script\b(?=[^>]*\bdata-n3xn-(?:runtime-agent|proxy-cloak|userscript)=["']1["'])[^>]*>[\s\S]*?<\/script>/gi, "");
    // The cloak replaces the original top-level document with a lightweight
    // shell. DevTools must NOT be injected here: the shell controller loads
    // Eruda asynchronously after the inner page frame starts.
    if (typeof out.toWellFormed === "function") out = out.toWellFormed();
    if (!/<html(?:\s[^>]*)?>/i.test(out)) {
      out = "<!doctype html><html><head><meta charset=\"utf-8\"></head><body>" + out + "</body></html>";
    } else if (!/<head(?:\s[^>]*)?>/i.test(out)) {
      out = out.replace(/<html(?:\s[^>]*)?>/i, match => match + "<head><meta charset=\"utf-8\"></head>");
    }
    const runtimeId = "dexx@" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    const agentUrl = new URL("/js/runtime-agent.js", self.location.origin).href;
    const cloakUrl = new URL("/js/proxy-page-shell.js", self.location.origin).href;
    const proxyRoute = String(requestUrl || "");
    const proxyRouteAttr = proxyRoute.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const targetUrl = dexxTargetUrlFromRoute(proxyRoute);
    const targetUrlAttr = targetUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const nonceMatch = out.match(/<script\b[^>]*\bnonce\s*=\s*["']([^"']+)["']/i);
    const nonceAttr = nonceMatch ? ' nonce="' + nonceMatch[1].replace(/&/g, "&amp;").replace(/"/g, "&quot;") + '"' : "";
    let tags = "";
    tags += '<script src="' + agentUrl + '" data-n3xn-runtime-agent="1" data-runtime-id="' + encodeURIComponent(runtimeId) + '"' + nonceAttr + '></script>\n';
    const forceDexxCloak = (() => { try { return new URL(String(requestUrl || ""), self.location.origin).pathname.toLowerCase().startsWith("/dexx/"); } catch (_) { return false; } })();
    tags += '<script src="' + cloakUrl + '" data-n3xn-proxy-cloak="1" data-n3xn-proxy-url="' + proxyRouteAttr + '" data-n3xn-target-url="' + targetUrlAttr + '"' + (forceDexxCloak ? ' data-n3xn-proxy-force="1"' : "") + nonceAttr + '></script>\n';
    const userScript = await readDexxUserScript();
    if (userScript) {
      const target = dexxTargetUrlFromRoute(requestUrl) || requestUrl;
      const isTop = destination === "document";
      const frameMode = userScript.frames || "both";
      const scopeAllowed = (isTop && frameMode !== "iframes") || (!isTop && frameMode !== "top");
      const matches = String(userScript.matches || "*").split(/\n|,/).map(x => x.trim()).filter(Boolean);
      const excludes = String(userScript.excludes || "").split(/\n|,/).map(x => x.trim()).filter(Boolean);
      const glob = pattern => {
        if (pattern === "*") return true;
        const parts = pattern.split("*");
        return target.startsWith(parts[0]) && (parts.length < 2 || target.includes(parts[1]));
      };
      if (scopeAllowed && matches.some(glob) && !excludes.some(glob)) {
        const code = String(userScript.code || "").replace(/<\/script/gi, "<\\/script");
        const runAt = userScript.runAt || "document-start";
        const wrapped = runAt === "document-end"
          ? 'var n3xnRun=function(){\n' + code + '\n};if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",n3xnRun,{once:true});else setTimeout(n3xnRun,0);'
          : runAt === "document-idle"
            ? 'var n3xnRun=function(){\n' + code + '\n};var n3xnIdle=function(){if("requestIdleCallback" in window)requestIdleCallback(n3xnRun);else setTimeout(n3xnRun,50);};if(document.readyState==="complete")n3xnIdle();else window.addEventListener("load",n3xnIdle,{once:true});'
            : code;
        tags += '<script data-n3xn-userscript="1" data-n3xn-userscript-frame="' + (isTop ? "top" : "iframe") + '" data-n3xn-userscript-runat="' + runAt + '"' + nonceAttr + '>' + wrapped + '</script>\n';
      }
    }
    if (/<\/head>/i.test(out)) out = out.replace(/<\/head>/i, tags + "</head>");
    else out = out.replace(/<head(?:\s[^>]*)?>/i, match => match + tags);
    const headers = new Headers(response.headers);
    for (const name of ["Content-Length", "Content-Encoding", "Content-MD5", "ETag", "Content-Range", "Accept-Ranges"]) headers.delete(name);
    headers.set("X-N3XN-Proxy-Runtime", "1");
    headers.set("X-N3XN-Proxy-Cloak", "marked-tab-root");
    return new Response(out, { status: response.status, statusText: response.statusText, headers });
  }).catch(error => {
    console.warn("[n3xn sw] HTML runtime injection skipped:", requestUrl, error);
    return response;
  });
}

async function fetchDexxOfflineInternal(event) {
  const cache = await caches.open(DEXX_CACHE);
  const isGet = event.request.method === "GET";
  const requestUrl = new URL(event.request.url);
  const policy = await readDexxPolicy();
  const policyTarget = dexxTargetUrlFromRoute(requestUrl.href);
  if (policy.blockForms === true && event.request.method === "POST") {
    return new Response("Dexx policy blocked form submission", {status:403,headers:{"X-N3XN-Form-Policy":"blocked","Content-Type":"text/plain; charset=utf-8"}});
  }
  const vfsOverride = findDexxVfsOverride(policyTarget, policy);
  if (vfsOverride && ["GET","HEAD"].includes(event.request.method)) {
    const vfsUrl = new URL("/__n3xn__/vfs/" + vfsOverride.split("/").filter(Boolean).map(encodeURIComponent).join("/"), self.location.origin);
    const response = await vfsBridgeResponse(event, vfsUrl, true);
    try { response.headers.set("X-N3XN-VFS-Override", vfsOverride); } catch (_) {}
    return response;
  }
  if (event.request.destination === "script" && dexxJavaScriptDisabled(policyTarget, policy)) {
    return new Response(null, {status:204,headers:{"X-N3XN-JS-Policy":"disabled","Cache-Control":"no-store"}});
  }
  if (shouldBlockDexxAd(policyTarget, policy)) {
    return new Response(null, { status: 204, headers: { "X-N3XN-AdBlock": "blocked", "Cache-Control": "no-store" } });
  }
  const privateRequest = event.request.headers.has("Authorization") || /[?&](?:token|access_token|auth|signature|sig|key)=/i.test(requestUrl.search);
  if (isGet && !privateRequest) {
    const hit = await cache.match(event.request);
    if (hit) return event.request.method === "HEAD" ? hit : await injectN3xnRuntimeIntoDexxHtml(hit, requestUrl.href, ["document","iframe"].includes(event.request.destination), event.request.destination);
  }

  // A shuffled Dexx route can point back to this Pages origin (for example,
  // shell assets and same-origin app resources). Sending those through
  // worker.fetch makes Scramjet reject them as a leaked real-origin reference.
  // Decode the target and let the browser fetch the real same-origin path
  // directly; that path no longer matches isDexxProxyPath, so this cannot loop.
  const decodedTarget = dexxTargetUrlFromRoute(requestUrl.href);
  if (decodedTarget) {
    try {
      const targetUrl = new URL(decodedTarget);
      if (targetUrl.origin === self.location.origin && !isDexxProxyPath(targetUrl)) {
        const method = event.request.method;
        const init = {
          method,
          headers: event.request.headers,
          credentials: "same-origin",
          redirect: "follow",
          cache: event.request.cache
        };
        if (method !== "GET" && method !== "HEAD") init.body = await event.request.clone().arrayBuffer();
        console.info("[n3xn sw] Dexx same-origin target bypass:", targetUrl.pathname);
        const sameOriginResponse = await fetch(new Request(targetUrl.href, init));
        // Keep the decoded same-origin fast path, but do not let it skip the
        // top-level document runtime. The route URL (not targetUrl) is passed
        // so the cloak shell can preserve the decoded destination.
        if (method === "HEAD") return sameOriginResponse;
        return await injectN3xnRuntimeIntoDexxHtml(sameOriginResponse, requestUrl.href, ["document","iframe"].includes(event.request.destination), event.request.destination);
      }
    } catch (error) {
      console.warn("[n3xn sw] Same-origin target decode/bypass failed; falling back to Dexx:", error);
    }
  }

  try {
    const worker = dexxWorker || await dexxWorkerReady;
    if (!worker) return new Response("Dexx Proxy worker unavailable: " + (dexxWorkerError?.message || "initialization failed"), {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3xn-Proxy-Error": "worker-init" }
    });
    // Initialize both the instance config and Dexx's module-level codec
    // before route()/fetch(). A controller message alone only sets this.config.
    const config = await initializeDexxWorkerConfig(worker);
    pinDexxConfig(worker, config);
    const routedEvent = dexxRouteEvent(event, worker, policy);
    if (!worker.route(routedEvent)) return new Response("Not a Dexx Proxy route", { status: 404 });
    console.debug("[n3xn sw] Dexx Scramjet dispatch:", {
      source: requestUrl.href,
      target: policyTarget,
      routed: routedEvent.request.url,
      prefix: worker.config?.prefix || DEXX_PREFIX,
      method: event.request.method,
      mode: event.request.mode,
      destination: event.request.destination
    });
    const sourcePrefix = DEXX_PREFIXES.find(prefix => requestUrl.pathname.startsWith(prefix));
    const sourcePayload = sourcePrefix ? unwrapDexxRoutePayload(requestUrl.pathname.slice(sourcePrefix.length)) : "";
    const mayFallbackHttp = !/^(?:https?|wss?|file|vfs|n3xn):\/\//i.test(sourcePayload) &&
      /^https:\/\//i.test(policyTarget) && ["GET","HEAD"].includes(event.request.method);
    let fallbackRoutedEvent = null;
    if (mayFallbackHttp) {
      const fallbackUrl = new URL(requestUrl.href);
      fallbackUrl.pathname = (worker.config?.prefix || DEXX_PREFIX) + policyTarget.replace(/^https:/i,"http:");
      // A navigation Request cannot be reused as RequestInit: its mode
      // is "navigate", which the Request constructor explicitly rejects.
      // Rebuild a legal fetch request while preserving useful metadata/body.
      const fallbackSource = event.request.clone();
      const fallbackInit = {
        method: fallbackSource.method,
        headers: fallbackSource.headers,
        credentials: fallbackSource.credentials,
        // "only-if-cached" is legal only with mode:"same-origin".
        // Rebuilt proxy requests use the default CORS mode, so normalize this
        // navigation/cache hint instead of letting Request construction fail.
        cache: fallbackSource.cache === "only-if-cached" ? "default" : fallbackSource.cache,
        redirect: fallbackSource.redirect,
        referrer: fallbackSource.referrer,
        referrerPolicy: fallbackSource.referrerPolicy,
        integrity: fallbackSource.integrity,
        keepalive: fallbackSource.keepalive
      };
      if (fallbackSource.method !== "GET" && fallbackSource.method !== "HEAD") {
        fallbackInit.body = await fallbackSource.arrayBuffer();
      }
      const fallbackRequest = new Request(fallbackUrl.href, fallbackInit);
      const fallbackEvent = new Proxy(event, { get(target, property) {
        if (property === "request") return fallbackRequest;
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      }});
      fallbackRoutedEvent = dexxRouteEvent(fallbackEvent, worker, policy);
    }
    let response;
    try {
      response = await worker.fetch(routedEvent);
      if (mayFallbackHttp && [502,503,504].includes(response.status)) {
        try { await response.body?.cancel(); } catch (_) {}
        if (worker.route(fallbackRoutedEvent)) response = await worker.fetch(fallbackRoutedEvent);
      }
    } catch (httpsError) {
      if (!fallbackRoutedEvent || !worker.route(fallbackRoutedEvent)) throw httpsError;
      console.info("[n3xn sw] HTTPS host shorthand failed; retrying HTTP:", policyTarget);
      response = await worker.fetch(fallbackRoutedEvent);
    }
    if (event.request.method !== "HEAD") response = await injectN3xnRuntimeIntoDexxHtml(response, requestUrl.href, ["document","iframe"].includes(event.request.destination), event.request.destination);
    const contentType = (response.headers.get("Content-Type") || "").toLowerCase();
    const cacheControl = response.headers.get("Cache-Control") || "";
    const cacheableType = /(?:text\/html|javascript|ecmascript|text\/css|image\/|font\/|application\/wasm)/i.test(contentType);
    const publicJson = /application\/json/i.test(contentType) && /(?:public|immutable|max-age=)/i.test(cacheControl);
    if (isGet && !privateRequest && response.status === 200 && (cacheableType || publicJson) && !/(?:no-store|private)/i.test(cacheControl)) {
      try { await cache.put(event.request, response.clone()); } catch (error) {
        console.debug("[n3xn sw] Dexx Proxy response not cacheable:", error);
      }
    }
    return response;
  } catch (error) {
    console.warn("[n3xn sw] Dexx Proxy proxy request failed:", error);
    return new Response("n3xn offline proxy miss: " + (error?.message || error), {
      status: 502,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3xn-Offline-Miss": "1" }
    });
  }
}

async function fetchDexxOffline(event) {
  const started = performance.now();
  dexxNetworkLog(event, "start", { handler:"dexx-proxy", target:dexxSafeUrl(dexxTargetUrlFromRoute(event.request.url) || "") });
  try {
    const response = await fetchDexxOfflineInternal(event);
    dexxNetworkLog(event, "complete", { handler:"dexx-proxy", durationMs:Math.round(performance.now()-started),
      target:dexxTargetUrlFromRoute(event.request.url) || "", status:response.status, statusText:response.statusText,
      responseType:response.type, responseUrl:dexxSafeUrl(response.url || ""), responseHeaders:dexxSafeHeaders(response.headers) });
    return response;
  } catch (error) {
    dexxNetworkLog(event, "error", { handler:"dexx-proxy", durationMs:Math.round(performance.now()-started), error:error?.stack || error?.message || String(error) });
    throw error;
  }
}

/**
 * N3XN WorkSpaces virtual-origin transport.
 * The SW never reads/decrypts OPFS itself. It asks the controlled shell page
 * to read a VFS file and returns the bytes as a normal same-origin response.
 */
async function vfsBridgeResponse(event, url, allowConfiguredDexxRoute = false) {
  // The public bridge is not a general VFS API. Direct requests are accepted
  // only from the trusted shell page; Dexx can reach it only through a
  // user-configured VFS route handled internally by this service worker.
  const requester = event.clientId ? await self.clients.get(event.clientId) : null;
  if (!requester) return new Response("VFS bridge requester is unavailable", { status: 403, headers: { "Cache-Control": "no-store" } });
  let requesterUrl;
  try { requesterUrl = new URL(requester.url); } catch (_) { return new Response("Invalid VFS bridge requester", { status: 403 }); }
  const isShell = requesterUrl.origin === self.location.origin && (requesterUrl.pathname === "/" || requesterUrl.pathname === "/index.html");
  if (!isShell && !allowConfiguredDexxRoute) {
    return new Response("Direct VFS bridge access is restricted to the N3XN shell", { status: 403, headers: { "Cache-Control": "no-store", "X-N3XN-VFS-Error": "unauthorized-client" } });
  }
  const prefix = "/__n3xn__/vfs/";
  let relative;
  try { relative = url.pathname.slice(prefix.length).split("/").map(decodeURIComponent).join("/"); }
  catch (_) { return new Response("Invalid VFS path", { status: 400 }); }
  const parts = relative.split("/").filter(Boolean);
  if (parts.some(part => part === "." || part === "..")) return new Response("Invalid VFS path", { status: 400 });
  const path = "/" + parts.join("/");
  if (event.request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, HEAD, PUT, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Requested-With", "Access-Control-Max-Age": "600"
  }});
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const host = clients.find(client => {
    try { const u = new URL(client.url); return u.origin === self.location.origin && (u.pathname === "/" || u.pathname === "/index.html"); }
    catch (_) { return false; }
  });
  if (!host) return new Response("Open n3xn VFS and sign in before accessing vfs:// files", {
    status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3XN-VFS-Error": "host-unavailable" }
  });
  const method = event.request.method;
  const body = ["PUT", "POST"].includes(method) ? await event.request.arrayBuffer() : null;
  const channel = new MessageChannel();
  const answer = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { channel.port1.close(); reject(new Error("VFS host did not respond within 12000ms")); }, 12000);
    channel.port1.onmessage = message => { clearTimeout(timer); channel.port1.close(); resolve(message.data || {}); };
  });
  try {
    const message = { type: "N3XN_VFS_BRIDGE", path, method, trailingSlash: url.pathname.endsWith("/"), contentType: event.request.headers.get("Content-Type") || "", body };
    host.postMessage(message, body ? [channel.port2, body] : [channel.port2]);
    const result = await answer;
    if (!result.ok) return new Response(result.error || "VFS request failed", {
      status: result.status || 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3XN-VFS-Error": result.code || "request-failed", "Cache-Control": "no-store" }
    });
    const headers = new Headers(result.headers || {});
    headers.set("Content-Type", result.mime || "application/octet-stream");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Access-Control-Allow-Methods", "GET, HEAD, PUT, POST, DELETE, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Requested-With");
    headers.set("Access-Control-Expose-Headers", "Content-Type, X-N3XN-VFS-Path");
    headers.set("X-N3XN-VFS-Path", path); headers.set("Cache-Control", "no-store"); headers.set("X-Content-Type-Options", "nosniff");
    return new Response(method === "HEAD" ? null : (result.body || null), { status: result.status || 200, headers });
  } catch (error) {
    return new Response("VFS bridge failed: " + (error && error.message || error), { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3XN-VFS-Error": "bridge-failed" } });
  }
}
async function vfsRunResponse(event, url) {
  const method = event.request.method;
  if (method === "OPTIONS") return new Response(null, { status: 204, headers: {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600",
    "Cache-Control": "no-store"
  } });
  if (method !== "GET" && method !== "HEAD") return new Response("VFS run mappings are read-only", { status: 405, headers: { "Allow": "GET, HEAD, OPTIONS", "Cache-Control": "no-store" } });
  const parts = url.pathname.split("/");
  const token = parts[3] || "";
  if (!/^[a-f0-9]{32}$/i.test(token)) return new Response("Invalid VFS run reference", { status: 404 });
  let mapping;
  try {
    const cache = await caches.open(VFS_RUN_MAP_CACHE);
    const record = await cache.match(new URL("/__n3xn__/run-map/" + token, self.location.origin).href);
    if (!record) return new Response("VFS run reference expired or unavailable", { status: 404, headers: { "Cache-Control": "no-store" } });
    mapping = await record.json();
  } catch (_) { return new Response("VFS run mapping is unavailable", { status: 503 }); }
  const safePath = value => typeof value === "string" && value.startsWith("/") &&
    !value.includes("\\") && !/[\u0000-\u001f\u007f]/.test(value) &&
    value.split("/").filter(Boolean).every(part => part !== "." && part !== ".." && !part.includes("/"));
  if (!mapping || !safePath(mapping.rootPath) || !safePath(mapping.entryPath) ||
      !Number.isFinite(mapping.expiresAt) || mapping.expiresAt < Date.now() ||
      (mapping.selfOnly === true
        ? (mapping.rootPath !== "/" || mapping.entryPath.split("/").filter(Boolean).length !== 1)
        : (mapping.rootPath === "/" || !mapping.entryPath.startsWith(mapping.rootPath.replace(/\/$/, "") + "/"))) ||
      (mapping.selfOnly !== true && mapping.selfOnly !== false)) {
    return new Response("VFS run reference is invalid or expired", { status: 410, headers: { "Cache-Control": "no-store" } });
  }
  let relative;
  try {
    const segments = parts.slice(4).filter(Boolean).map(decodeURIComponent);
    if (segments.some(part => part === "." || part === ".." || part.includes("/") ||
        part.includes(String.fromCharCode(92)) || Array.from(part).some(ch => ch.charCodeAt(0) < 32))) {
      throw new Error("unsafe path");
    }
    relative = segments.join("/");
  } catch (_) { return new Response("Invalid VFS run path", { status: 400 }); }
  // A mapped runtime document is cached separately from its VFS assets.
  // Serving it from this same-origin route gives the page an active SW
  // controller; its relative requests then pass through this handler too.
  if (relative === "" && url.pathname.endsWith("/")) {
    try {
      const cache = await caches.open(VFS_RUN_MAP_CACHE);
      const documentUrl = new URL("/__n3xn__/run-document/" + token, self.location.origin).href;
      const document = await cache.match(documentUrl);
      if (document) {
        if (method === "HEAD") return new Response(null, { status: document.status, statusText: document.statusText, headers: document.headers });
        return document;
      }
    } catch (error) {
      console.warn("[n3xn VFS run] Runtime document cache lookup failed:", error);
    }
  }
  let path;
  if (mapping.selfOnly === true) {
    if (relative !== "") return new Response("Root-level run files cannot access sibling VFS files", { status: 403, headers: { "Cache-Control": "no-store" } });
    path = mapping.entryPath;
  } else {
    let root = mapping.rootPath;
    while (root.length > 1 && root.endsWith("/")) root = root.slice(0, -1);
    path = root + (relative ? "/" + relative : "");
    if (url.pathname.endsWith("/") || !relative) {
      while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
      path = path + "/index.html";
    }
    if (!path.startsWith(root + "/") || path.split("/").some(part => part === "." || part === "..")) {
      return new Response("VFS run path is outside its permitted folder", { status: 403, headers: { "Cache-Control": "no-store" } });
    }
  }
  const hosts = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const host = hosts.find(client => {
    try { const u = new URL(client.url); return u.origin === self.location.origin && (u.pathname === "/" || u.pathname === "/index.html"); }
    catch (_) { return false; }
  });
  if (!host) return new Response("Open and sign in to n3xn VFS before loading mapped files", { status: 503, headers: { "X-N3XN-VFS-Error": "host-unavailable" } });
  const channel = new MessageChannel();
  const answer = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { channel.port1.close(); reject(new Error("VFS host timed out")); }, 10000);
    channel.port1.onmessage = message => { clearTimeout(timer); channel.port1.close(); resolve(message.data || {}); };
  });
  try {
    host.postMessage({ type: "N3XN_VFS_BRIDGE", path, method, trailingSlash: false, contentType: "", runRedirect: url.pathname.endsWith("/") ? "" : url.pathname + "/" }, [channel.port2]);
    const result = await answer;
    if (!result.ok) return new Response(result.error || "VFS file not found: " + path, {
      status: result.status || 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3XN-VFS-Error": result.code || "not-found", "Cache-Control": "no-store" }
    });
    const headers = new Headers(result.headers || {});
    headers.set("Content-Type", result.mime || "application/octet-stream");
    headers.set("Cache-Control", "no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    headers.set("X-N3XN-VFS-Run", "1");
    headers.set("X-N3XN-VFS-Path", path);
    return new Response(method === "HEAD" ? null : (result.body || null), { status: result.status || 200, headers });
  } catch (error) {
    return new Response("VFS run bridge failed: " + (error?.message || error), { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3XN-VFS-Error": "bridge-failed" } });
  }
}
async function workspaceVfsResponse(event, url) {
  const routeParts = url.pathname.split("/");
  if (routeParts[1] !== "__n3xn__" || routeParts[2] !== "workspace" || !routeParts[3]) return new Response("Bad workspace URL", { status: 400 });
  let workspaceId;
  let relativePath;
  try {
    workspaceId = decodeURIComponent(routeParts[3]);
    relativePath = routeParts.slice(4).map(decodeURIComponent).join("/");
  } catch (_) { return new Response("Invalid workspace path", { status: 400 }); }
  const client = event.clientId ? await self.clients.get(event.clientId) : null;
  if (!client) {
    const all = await self.clients.matchAll({type:"window",includeUncontrolled:true});
    for (const target of all) target.postMessage({type:"N3XN_WORKSPACE_DIAGNOSTIC",workspaceId,stage:"sw.vfs.client.missing",detail:{clientId:event.clientId||null,path:relativePath,url:url.href},level:"error",ts:Date.now()});
    return new Response("Workspace request has no active N3XN client",{status:503,headers:{"X-N3XN-Workspace-Error":"client-missing"}});
  }
  const swLog=(stage,detail,level="info")=>{try{client.postMessage({type:"N3XN_WORKSPACE_DIAGNOSTIC",workspaceId,stage,detail,level,ts:Date.now()});}catch(_){}};
  swLog("sw.vfs.request",{clientId:event.clientId,path:relativePath,method:event.request.method});
  const channel = new MessageChannel();
  const answer = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { channel.port1.close(); swLog("sw.vfs.timeout",{path:relativePath,method:event.request.method,timeoutMs:12000},"error"); reject(new Error("VFS bridge timeout after 12000ms")); },12000);
    channel.port1.onmessage = message => { clearTimeout(timer); channel.port1.close(); const value=message.data||{}; swLog(value.ok===false?"sw.vfs.host.error":"sw.vfs.host.ack",{path:relativePath,status:value.status||null,error:value.error||null},value.ok===false?"error":"info"); resolve(value); };
  });
  const method = event.request.method;
  const requestBody = (method === "PUT" || method === "POST") ? await event.request.arrayBuffer() : null;
  const message = { type: "N3XN_WORKSPACE_READ", workspaceId, path: relativePath || "index.html", method, contentType: event.request.headers.get("Content-Type") || "", body: requestBody };
  client.postMessage(message, requestBody ? [channel.port2, requestBody] : [channel.port2]);
  try {
    const result = await answer;
    if (!result.ok) return new Response(result.error || "Workspace file not found", { status: result.status || 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3XN-Workspace": workspaceId } });
    const headers = new Headers(result.headers || {});
    headers.set("X-N3XN-Workspace", workspaceId);
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Access-Control-Allow-Methods", "GET, HEAD, PUT, POST, DELETE, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Requested-With, X-N3XN-App, *");
    headers.set("Access-Control-Expose-Headers", "X-N3XN-Workspace, Content-Type");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Cache-Control", "no-store");
    return new Response(event.request.method === "HEAD" ? null : result.body, { status: result.status || 200, headers });
  } catch (error) {
    swLog("sw.vfs.failed",{path:relativePath,error:error.message||String(error)},"error");
    return new Response("N3XN workspace VFS bridge failed: " + (error.message || error), { status:503, headers:{"Content-Type":"text/plain; charset=utf-8","X-N3XN-Workspace-Error":"vfs-bridge"} });
  }
}

// Inject the local Eruda bootstrap into readable same-origin HTML responses.
// Blob/about:srcdoc documents are handled by the parent-shell iframe observer instead.
async function injectN3xnErudaHtml(req, response, url) {
  if (!response || !response.ok || response.type === "opaque") return response;
  if (!(req.destination === "document" || req.destination === "iframe" ||
        (req.headers.get("accept") || "").toLowerCase().includes("text/html"))) return response;
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("text/html")) return response;
  try {
    const html = await response.clone().text();
    if (!html || /data-penguin-eruda-host|data-n3xn-runtime-devtools/.test(html)) return response;
    const nonceMatch = html.match(/<script\b[^>]*\bnonce\s*=\s*["']([^"']+)["']/i);
    const nonce = nonceMatch ? ' nonce="' + nonceMatch[1].replace(/&/g,"&amp;").replace(/"/g,"&quot;") + '"' : "";
    const bootstrap = '<script src="/js/penguin-eruda.js" data-penguin-eruda-host="1"' + nonce + ' defer></script>';
    let rewritten;
    if (/<\/head\s*>/i.test(html)) rewritten = html.replace(/<\/head\s*>/i, bootstrap + "</head>");
    else if (/<body\b/i.test(html)) rewritten = html.replace(/<body\b/i, bootstrap + "<body");
    else rewritten = bootstrap + html;
    const headers = new Headers(response.headers);
    for (const key of ["content-length","content-encoding","content-range","etag","content-md5","accept-ranges"]) headers.delete(key);
    headers.set("Content-Type", response.headers.get("content-type") || "text/html; charset=utf-8");
    headers.set("X-N3XN-Eruda-Injected", "1");
    return new Response(req.method === "HEAD" ? null : rewritten, {
      status: response.status, statusText: response.statusText, headers
    });
  } catch (error) {
    console.debug("[n3xn Eruda] HTML bootstrap skipped:", url?.href || req.url, error);
    return response;
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  dexxNetworkLog(event, "observed", { handler:"service-worker-dispatch" });
  const url = new URL(req.url);

  // Versioned language-tool assets are installed explicitly into this local
  // cache. Workers import them through a same-origin virtual path so runtime
  // analysis never needs a CDN request.
  if (url.origin === self.location.origin && url.pathname.startsWith("/__n3xn_intelligence__/")) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      event.respondWith(new Response("Method not allowed", { status: 405, headers: { "Allow": "GET, HEAD" } }));
      return;
    }
    event.respondWith((async () => {
      const cache = await caches.open(INTELLIGENCE_TOOL_CACHE);
      const cached = await cache.match(new Request(url.href, { method: "GET" }));
      if (!cached) return new Response("Offline language tool asset is not installed: " + url.pathname, {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-N3XN-Tool-Asset": "missing" }
      });
      if (req.method === "HEAD") return new Response(null, { status: cached.status, statusText: cached.statusText, headers: cached.headers });
      return cached;
    })());
    return;
  }

  // Proxy requests are intercepted only when the path contains a recognized
  // encoded target (or uses an explicit legacy /proxy/ route).
  if (url.origin === self.location.origin && isDexxProxyPath(url)) {
    event.respondWith(fetchDexxOffline(event));
    return;
  }
  if (url.origin === self.location.origin && url.pathname === "/dexx") {
    event.respondWith(Response.redirect(new URL("/dexx/", self.location.origin), 308));
    return;
  }

  // /dexx/settings is the browser's own internal settings view. Return the
  // exact Dexx index document at this URL; its app reads location.pathname and
  // opens the embedded dialog. No standalone settings HTML or redirect exists.
  if (url.origin === self.location.origin && /^\/dexx\/settings\/?$/i.test(url.pathname)) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      event.respondWith(new Response("Method not allowed", { status: 405, headers: { "Allow": "GET, HEAD" } }));
      return;
    }
    event.respondWith((async () => {
      try {
        const target = new URL("/dexx/index.html", self.location.origin);
        const response = await fetch(new Request(target.href, {
          method: req.method,
          headers: req.headers,
          mode: "same-origin",
          credentials: "same-origin",
          cache: "no-store",
          redirect: "follow"
        }));
        if (!response.ok) throw new Error("Dexx browser index returned HTTP " + response.status);
        return response;
      } catch (error) {
        console.error("[n3xn sw] Embedded Dexx settings document failed:", error);
        return new Response("Dexx browser could not load its embedded settings view: " + (error?.message || error), {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-N3XN-Dexx-Settings-Error": "browser-index-fetch-failed" }
        });
      }
    })());
    return;
  }

  // /scramjet/ is reserved for encoded proxy routes only. Browser UI and
  // all static engine assets now live as ordinary files under /dexx/.
  if (url.origin === self.location.origin &&
      (url.pathname === "/scramjet" || url.pathname.startsWith(SCRAMJET_PREFIX)) &&
      !isDexxProxyPath(url)) {
    event.respondWith(new Response("The /scramjet/ namespace is reserved for proxy routes. Use /dexx/ for Dexx files.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
    }));
    return;
  }


  // Ordinary HTML Blob documents can resolve relative assets through a
  // short-lived, read-only per-run VFS capability. The document URL stays blob:;
  // only its injected <base> points relative requests at this route.
  if (url.origin === self.location.origin && url.pathname.startsWith("/__n3xn__/run/")) {
    event.respondWith(vfsRunResponse(event, url));
    return;
  }

  // vfs:// browser URLs are backed by the logged-in n3xn filesystem host page.
  if (url.origin === self.location.origin && url.pathname.startsWith("/__n3xn__/vfs/")) {
    if (["GET", "HEAD", "PUT", "POST", "DELETE", "OPTIONS"].includes(req.method)) event.respondWith(vfsBridgeResponse(event, url));
    return;
  }

  // N3XN multi-file workspace URLs are real same-origin paths, not blob documents.
  if (url.origin === self.location.origin && url.pathname.startsWith("/__n3xn__/workspace/")) {
    if (["GET", "HEAD", "PUT", "POST", "DELETE"].includes(req.method)) {
      event.respondWith(workspaceVfsResponse(event, url));
    } else if (req.method === "OPTIONS") {
      event.respondWith(new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, PUT, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Requested-With, X-N3XN-App, *",
        "Access-Control-Max-Age": "600"
      }}));
    }
    return;
  }

  if (req.method !== "GET") return;

  if (url.origin === self.location.origin && url.href === DEXX_WASM_LOCAL) {
    // Dexx requests this path as a classic script. Its own SW handler
    // wraps the binary as JavaScript and installs self.WASM; raw WASM here
    // triggers strict MIME rejection in the browser.
    event.respondWith(fetchDexxOffline(event));
    return;
  }

  // Dreamland is fully independent — dreamland/sw.js owns /dreamland/
  if (
    url.origin === self.location.origin &&
    (url.pathname === "/dreamland" ||
      url.pathname.startsWith("/dreamland/") ||
      url.pathname.includes("/dreamland/"))
  ) {
    return; // do not intercept; let scoped dreamland/sw.js handle
  }

  // Offline Minecraft — never fall through to SPA index.html
  if (url.origin === self.location.origin && url.pathname === "/mc.html") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL);
        let hit = (await cache.match(req)) || (await cache.match("/mc.html"));
        if (hit) {
          try {
            const buf = await hit.clone().arrayBuffer();
            // Drop poisoned SPA cache entries
            if (buf.byteLength < 500000) {
              const sample = new TextDecoder().decode(buf.slice(0, 1500)).toLowerCase();
              if (sample.includes("n3xn virtual") || sample.includes("<div id=\"app\"")) {
                await cache.delete("/mc.html");
                await cache.delete(self.location.origin + "/mc.html");
                hit = null;
              }
            }
          } catch (_) {}
        }
        if (!hit) {
          await warmMinecraftOffline();
          hit = (await cache.match("/mc.html")) || (await cache.match(self.location.origin + "/mc.html"));
        }
        if (hit) return hit;
        return new Response("mc.html not available — run: minecraft get 1.8-better", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      })()
    );
    return;
  }

  // Internal JS-only proxy — network only, never SPA
  if (url.origin === self.location.origin && url.pathname.startsWith("/__proxy__/")) {
    event.respondWith(fetch(req));
    return;
  }

  // Proxy path: let network handle /github-assets (CF _redirects); do not rewrite to index
  if (url.origin === self.location.origin && url.pathname.startsWith("/github-assets/")) {
    event.respondWith(
      fetch(req).catch(
        () => new Response("github-assets proxy failed", { status: 502 })
      )
    );
    return;
  }

  // n3xn chat (+ legacy V0RT3X path)
  if (
    url.origin === self.location.origin &&
    (url.pathname === "/n3xn-chat.html" || url.pathname === "/V0RT3X_chat.html")
  ) {
    event.respondWith(
      caches.open(SHELL).then(async (cache) => {
        const hit =
          (await cache.match(req)) ||
          (await cache.match("/n3xn-chat.html")) ||
          (await cache.match("/V0RT3X_chat.html"));
        if (hit) return hit;
        await warmN3xnChat();
        return (
          (await cache.match("/n3xn-chat.html")) ||
          (await cache.match("/V0RT3X_chat.html")) ||
          cache.match("./index.html")
        );
      })
    );
    return;
  }


    // Custom Monaco lang defs — stable URL, no SPA fallback
    if (
      url.origin === self.location.origin &&
      (url.pathname === "/n3xn-lang-highlights.js" ||
        url.pathname.endsWith("/n3xn-lang-highlights.js"))
    ) {
      event.respondWith(
        (async () => {
          const cache = await caches.open(SHELL);
          const keys = [
            req,
            url.pathname,
            "./n3xn-lang-highlights.js",
            self.location.origin + "/n3xn-lang-highlights.js",
          ];
          for (const k of keys) {
            const hit = await cache.match(k);
            if (hit) {
              const ct = (hit.headers.get("Content-Type") || "").toLowerCase();
              if (!ct.includes("text/html")) return hit;
            }
          }
          try {
            const net = await fetch(req);
            if (net.ok) {
              const buf = await net.arrayBuffer();
              const out = new Response(buf, {
                status: 200,
                headers: {
                  "Content-Type": "application/javascript; charset=utf-8",
                  "Cache-Control": "no-cache",
                },
              });
              await cache.put("./n3xn-lang-highlights.js", out.clone());
              await cache.put(self.location.origin + "/n3xn-lang-highlights.js", out.clone());
              return out;
            }
          } catch (_) {}
          return new Response("/* n3xn-lang-highlights.js offline miss */\nexport default [];\n", {
            status: 200,
            headers: { "Content-Type": "application/javascript; charset=utf-8" },
          });
        })()
      );
      return;
    }

  // n3xn's modified Eruda integration modules are cache-first even online.
  // Their import() URLs stay same-origin and are never routed through a CDN.
  if (url.origin === self.location.origin && (
    url.pathname === "/js/penguin-eruda.js" ||
    url.pathname === "/js/eruda-controls.js" ||
    url.pathname === "/js/eruda.js" ||
    url.pathname.startsWith("/xk/runtime/dexx-")
  )) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL);
      const cached = await cache.match(req);
      if (cached) {
        const type = (cached.headers.get("content-type") || "").toLowerCase();
        if (cached.ok && !type.includes("text/html")) return cached;
        await cache.delete(req);
      }
      try {
        const response = await fetch(req, { cache: "reload" });
        const type = (response.headers.get("content-type") || "").toLowerCase();
        if (!response.ok || type.includes("text/html")) throw new Error("HTTP " + response.status);
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength <= 100) throw new Error("Empty integration module");
        const out = new Response(bytes, { status: 200, headers: response.headers });
        await cache.put(req, out.clone());
        return out;
      } catch (error) {
        return new Response("n3xn Eruda integration asset is not installed offline: " + url.pathname, {
          status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3XN-Eruda-Miss": "local-install-required" }
        });
      }
    })());
    return;
  }

  // Fully local vendor directories. These never contact a CDN.
  if (url.origin === self.location.origin && url.pathname.startsWith(ERUDA_PLUGIN_PREFIX)) {
    event.respondWith(erudaPluginProxy(req, url));
    return;
  }
  if (url.origin === self.location.origin && url.pathname === ERUDA_PREFIX + "eruda.js") {
    event.respondWith(erudaAssetProxy(req, url));
    return;
  }
  if (url.origin === self.location.origin && url.pathname.startsWith(ERUDA_PREFIX)) {
    event.respondWith(localVendorProxy(req, url, ERUDA_PREFIX, LOCAL_VENDOR_CACHE, "Eruda"));
    return;
  }
  if (url.origin === self.location.origin && url.pathname.startsWith(MONACO_LOCAL_PREFIX)) {
    const rel = url.pathname.slice(MONACO_LOCAL_PREFIX.length);
    event.respondWith(monacoAssetProxy(req, url, rel));
    return;
  }

  // Compatibility route for old cached /__monaco__/ URLs; it resolves through
  // the same local-only cache contract as the canonical /monaco/ path.
  if (url.origin === self.location.origin && url.pathname.startsWith(PREFIX)) {
    event.respondWith(monacoProxy(req, url));
    return;
  }

  // Pyodide proxy
  if (url.origin === self.location.origin && url.pathname.startsWith(PY_PREFIX)) {
    event.respondWith(pyodideProxy(req, url));
    return;
  }

  // Generic CDN proxy
  if (url.origin === self.location.origin && url.pathname.startsWith(CDN_PREFIX)) {
    event.respondWith(genericCdnProxy(req, url));
    return;
  }

  // Pyodide CDN
  if (url.hostname === "cdn.jsdelivr.net" && url.pathname.includes("/pyodide/")) {
    event.respondWith(cacheThenNetwork(PYODIDE_CACHE, req, url, offlinePyodide));
    return;
  }

  // JSZip remains separately managed; Eruda is served only from /eruda/.
  if (JQUERY_BUNDLE_URLS.includes(url.href)) {
    event.respondWith(cacheThenNetwork(CDN_CACHE, req, url, true));
    return;
  }

  if (url.href === JSZIP_BUNDLE_URL) {
    event.respondWith(cacheThenNetwork(CDN_CACHE, req, url, true));
    return;
  }

  // Other jsdelivr / esm / cdnjs / google fonts
  if (
    url.hostname === "cdn.jsdelivr.net" ||
    url.hostname === "esm.sh" ||
    url.hostname === "cdnjs.cloudflare.com" ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com"
  ) {
    event.respondWith(cacheThenNetwork(CDN_CACHE, req, url, offlineCdn || offlineReact));
    return;
  }

  if (url.origin !== self.location.origin) {
    if (isCacheableExternalAsset(req, url)) {
      event.respondWith(offlineExternalAsset(req, event));
    }
    return;
  }

  if (url.pathname.endsWith("/sw.js") || url.pathname === "/sw.js") {
    event.respondWith(
      fetch(req).then(async (res) => {
        const ct = res.headers.get("Content-Type") || "";
        if (ct.includes("html")) {
          return new Response("/* sw.js missing on deploy */", {
            status: 500,
            headers: { "Content-Type": "application/javascript" },
          });
        }
        return res;
      })
    );
    return;
  }

  event.respondWith(
    caches.open(SHELL).then(async (cache) => {
      const isAsset =
        /\.(png|jpe?g|gif|webp|svg|ico|woff2?|ttf|css|js|mjs|json|webmanifest|map|wasm)$/i.test(
          url.pathname
        );
      try {
        const net = await fetch(req);
        const ct = (net.headers.get("Content-Type") || "").toLowerCase();
        if (net.ok && !(isAsset && ct.includes("text/html"))) {
          cache.put(req, net.clone()).catch(() => {});
          return await injectN3xnErudaHtml(req, net, url);
        }
        if (net.ok && isAsset && ct.includes("text/html")) {
          return (await cache.match(req)) || new Response("/* asset missing */", { status: 404 });
        }
        return net;
      } catch {
        const candidates = [
          req,
          url.pathname,
          "." + url.pathname,
          "./" + url.pathname.replace(/^\//, ""),
          self.location.origin + url.pathname,
        ];
        let hit = null;
        for (const k of candidates) {
          hit = await cache.match(k);
          if (hit) break;
        }
        if (hit) {
          const hct = (hit.headers.get("Content-Type") || "").toLowerCase();
          if (
            (isAsset || /\.m?js$/i.test(url.pathname)) &&
            hct.includes("text/html")
          ) {
            return new Response(
              "/* offline: blocked html fallback for " + url.pathname + " */",
              {
                status: 404,
                headers: { "Content-Type": "application/javascript; charset=utf-8" },
              }
            );
          }
          return await injectN3xnErudaHtml(req, hit, url);
        }
        if (
          isAsset ||
          req.destination === "image" ||
          req.destination === "font" ||
          req.destination === "script" ||
          /\.(m?js|css|wasm|json)$/i.test(url.pathname)
        ) {
          const isJs = /\.m?js$/i.test(url.pathname);
          return new Response(
            isJs ? "/* offline miss: " + url.pathname + " */" : "",
            {
              status: 404,
              headers: {
                "Content-Type": isJs
                  ? "application/javascript; charset=utf-8"
                  : "text/plain; charset=utf-8",
              },
            }
          );
        }
        return (await cache.match("./index.html")) || new Response("offline", { status: 503 });
      }
    })
  );
});

async function cacheThenNetwork(cacheName, req, url, shouldCache) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req, { mode: "cors", credentials: "omit", redirect: "follow" });
    if (!res.ok) return res;
    if (!shouldCache) return res;
    const buf = await res.arrayBuffer();
    const headers = new Headers({
      "Content-Type": res.headers.get("Content-Type") || mimeFor(url.pathname),
      "Cache-Control": "public, max-age=31536000, no-transform",
    });
    const out = new Response(buf, { status: 200, headers });
    await cache.put(req, out.clone());
    return out;
  } catch {
    return (await cache.match(req)) || new Response("/* offline miss */", { status: 503 });
  }
}

async function localVendorProxy(req, url, prefix, cacheName, label) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const response = await fetch(req);
    if (response.ok) await cache.put(req, response.clone());
    return response;
  } catch (_) {
    return new Response("n3xn local " + label + " asset missing offline: " + url.pathname + ". Add the vendor file to the repository at this exact path.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-N3xn-Local-Asset-Missing": "1" }
    });
  }
}

async function monacoAssetProxy(req, url, rel) {
  const cache = await caches.open(MONACO_CDN_CACHE);
  const canonicalUrl = self.location.origin + MONACO_LOCAL_PREFIX + rel;
  const localUrl = canonicalUrl + url.search;
  // Monaco AMD and CSS assets are often requested with cache-busting query
  // strings. The offline package installer stores canonical query-free keys;
  // always consult those before declaring a local runtime miss.
  let hit = await cache.match(localUrl);
  if (!hit && url.search) hit = await cache.match(canonicalUrl);
  // Search older Monaco cache namespaces and canonical same-origin aliases.
  // This repairs installs where warmMonaco logged success into a previous
  // cache bucket while the active worker only checked the newest bucket.
  if (!hit) {
    const expectedPath = new URL(canonicalUrl).pathname;
    for (const name of await caches.keys()) {
      if (!/monaco|n3xn-shell/i.test(name)) continue;
      const oldCache = await caches.open(name);
      const keys = await oldCache.keys();
      const key = keys.find(item => {
        try {
          const candidate = new URL(item.url);
          return candidate.origin === self.location.origin &&
            (candidate.pathname === expectedPath ||
             candidate.pathname === "/__monaco__/npm/monaco-editor@0.52.0/" + rel ||
             candidate.pathname === "/__monaco__/" + rel);
        } catch (_) { return false; }
      });
      if (key) {
        const recovered = await oldCache.match(key);
        if (recovered?.ok) {
          hit = recovered;
          try { await cache.put(canonicalUrl, recovered.clone()); } catch (_) {}
          console.info("[n3xn Monaco] Recovered cached asset:", name, rel);
          break;
        }
      }
    }
  }
  if (hit && !(await isValidMonacoAsset(hit, rel))) {
    await cache.delete(localUrl);
    await cache.delete(canonicalUrl);
    hit = null;
    console.warn("[n3xn Monaco] Removed invalid cached asset and attempting repair:", rel);
  }
  if (hit) return hit;

  // Runtime is local-first. A cache miss is repaired only from the exact
  // pinned npm package version, then stored under the local /monaco/ URL.
  try {
    const local = await fetch(req, { cache: "no-cache" });
    const type = (local.headers.get("content-type") || "").toLowerCase();
    if (await isValidMonacoAsset(local, rel)) {
      await cache.put(localUrl, local.clone());
      return local;
    }
    console.warn("[n3xn Monaco] Rejected local asset response:", rel, {
      status: local.status, contentType: type, responseUrl: local.url || url.href
    });
  } catch (_) {}

  // Local-first, pinned-version repair: when an individual AMD dependency is
  // absent, fetch only that exact Monaco package path/version, cache it under
  // the local /monaco/ URL, and return it. Subsequent loads (including offline
  // loads) are served from Cache API. Never use a floating/latest URL.
  if (self.navigator.onLine !== false && rel && !rel.split("/").some(part => part === "." || part === "..")) {
    try {
      const pinned = await fetch(MONACO_PACKAGE_BASE + rel + url.search, {
        mode: "cors", credentials: "omit", redirect: "follow", cache: "force-cache"
      });
      const type = (pinned.headers.get("content-type") || "").toLowerCase();
      if (await isValidMonacoAsset(pinned, rel)) {
        await cache.put(localUrl, pinned.clone());
        if (localUrl !== canonicalUrl) await cache.put(canonicalUrl, pinned.clone());
        console.info("[n3xn Monaco] Installed missing pinned 0.52.0 runtime asset:", rel);
        return pinned;
      }
      console.warn("[n3xn Monaco] Rejected pinned on-demand asset:", rel, {
        status: pinned.status, contentType: type, responseUrl: pinned.url || (MONACO_PACKAGE_BASE + rel)
      });
    } catch (error) {
      console.warn("[n3xn Monaco] Pinned on-demand asset unavailable:", rel, error);
    }
  }

  return new Response("Monaco " + MONACO_VERSION + " asset is not installed locally: " + rel + ". Reconnect once and use the editor's offline package installer, then reload.", {
    status: 503,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-N3XN-Monaco-Miss": "local-install-required"
    }
  });
}
async function monacoProxy(req, url) {
  let rel = url.pathname.slice(PREFIX.length);
  const legacyPrefix = "npm/monaco-editor@0.52.0/min/";
  if (rel.startsWith(legacyPrefix)) rel = rel.slice(legacyPrefix.length);
  const localUrl = new URL(MONACO_LOCAL_PREFIX + rel + url.search, self.location.origin);
  const localRequest = new Request(localUrl.href, req);
  return monacoAssetProxy(localRequest, localUrl, rel);
}

function pyodideRuntimeCors(response, method = "GET") {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  headers.set("Cache-Control", headers.get("Cache-Control") || "no-store");
  return new Response(method === "HEAD" ? null : response.body, {
    status: response.status, statusText: response.statusText, headers
  });
}

async function pyodideProxy(req, url) {
  const method = req.method;
  if (method === "OPTIONS") return new Response(null, {status:204, headers:{
    "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Methods":"GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers":"Content-Type", "Access-Control-Max-Age":"600"
  }});
  if (method !== "GET" && method !== "HEAD") return new Response("Method not allowed", {status:405, headers:{Allow:"GET, HEAD, OPTIONS"}});
  const rel = url.pathname.slice(PY_PREFIX.length);
  const remote = "https://cdn.jsdelivr.net/pyodide/" + rel + url.search;
  const cache = await caches.open(PYODIDE_CACHE);
  const hit = (await cache.match(req)) || (await cache.match(remote));
  if (hit) return pyodideRuntimeCors(hit, method);
  try {
    const res = await fetch(remote, { mode: "cors", credentials: "omit" });
    if (!res.ok) return pyodideRuntimeCors(res, method);
    const buf = await res.arrayBuffer();
    const out = await putBoth(cache, req.url, remote, buf, mimeFor(rel));
    return pyodideRuntimeCors(out, method);
  } catch {
    const fallback = await cache.match(req);
    return pyodideRuntimeCors(fallback || new Response("/* pyodide offline miss */", {
      status: 503, headers: {"Content-Type":"application/javascript"}
    }), method);
  }
}

function isCacheableExternalAsset(req, url) {
  if (req.method !== "GET" || req.credentials === "include") return false;
  if (!["script", "style", "image", "font", "worker", "sharedworker"].includes(req.destination)) return false;
  if (/[?&](?:token|access_token|auth|signature|sig|key)=/i.test(url.search)) return false;
  return true;
}

async function offlineExternalAsset(req, event) {
  const cache = await caches.open(OFFLINE_ASSET_CACHE);
  const hit = await cache.match(req);
  const isScript = req.destination === "script" || /\\.m?js(?:$|[?#])/i.test(req.url);
  const safeMiss = () => new Response(
    isScript ? "/* n3xn: external script unavailable; an HTML error page was blocked */" :
      "n3xn offline asset unavailable: " + new URL(req.url).hostname,
    {status:503, headers:{"Content-Type":isScript ? "application/javascript; charset=utf-8" : "text/plain; charset=utf-8","X-N3xn-Offline-Miss":"1"}}
  );
  const validScript = async (response) => {
    if (!isScript || response.type === "opaque") return true;
    const type = (response.headers.get("content-type") || "").toLowerCase();
    if (type.includes("text/html")) return false;
    const sample = (await response.clone().text()).slice(0, 512).replace(/^\\uFEFF/, "").trimStart();
    return !/^<(?:!doctype\\s+html|html|head|body)\\b/i.test(sample);
  };
  try {
    const response = await fetch(req);
    if (response.ok || response.type === "opaque") {
      if (!(await validScript(response))) {
        console.warn("[n3xn sw] Blocked HTML response for external script:", req.url);
        return hit || safeMiss();
      }
      if (response.type === "opaque" || !response.headers.get("Cache-Control")?.match(/(?:no-store|private)/i)) {
        const length = Number(response.headers.get("Content-Length") || 0);
        if (response.type === "opaque" || length <= 32 * 1024 * 1024) {
          try { await cache.put(req, response.clone()); } catch (error) {
            console.debug("[n3xn sw] External asset cache write skipped:", error);
          }
        }
      }
      return response;
    }
    return hit || response;
  } catch (_) {
    return hit || safeMiss();
  }
}

async function genericCdnProxy(req, url) {
  const rest = url.pathname.slice(CDN_PREFIX.length);
  let remote;
  if (rest.startsWith("jsdelivr/")) remote = "https://cdn.jsdelivr.net/" + rest.slice(9) + url.search;
  else if (rest.startsWith("esm/")) remote = "https://esm.sh/" + rest.slice(4) + url.search;
  else if (rest.startsWith("cdnjs/")) remote = "https://cdnjs.cloudflare.com/" + rest.slice(6) + url.search;
  else if (rest.startsWith("gfonts/")) remote = "https://fonts.googleapis.com/" + rest.slice(7) + url.search;
  else if (rest.startsWith("gstatic/")) remote = "https://fonts.gstatic.com/" + rest.slice(8) + url.search;
  else return new Response("bad __cdn__ path", { status: 400 });

  const cache = await caches.open(CDN_CACHE);
  const hit = (await cache.match(req)) || (await cache.match(remote));
  if (hit) return pyodideRuntimeCors(hit, req.method);
  try {
    const res = await fetch(remote, { mode: "cors", credentials: "omit", redirect: "follow" });
    if (!res.ok) return pyodideRuntimeCors(res, req.method);
    const buf = await res.arrayBuffer();
    const ct = res.headers.get("Content-Type") || mimeFor(remote);
    const cached = await putBoth(cache, req.url, remote, buf, ct);
    return pyodideRuntimeCors(cached, req.method);
  } catch {
    const fallback = await cache.match(req);
    return pyodideRuntimeCors(fallback || new Response("/* cdn offline */", { status: 503 }), req.method);
  }
}

self.addEventListener("message",(event)=>{
 const d=event.data||{};
 if(d.type==="N3XN_BOOT_STATUS"){event.waitUntil((async()=>{const c=await caches.open(SHELL);const ok=await c.match(self.location.origin+"/__n3xn_boot_complete__");event.source?.postMessage?.(ok?{type:"N3XN_BOOT_COMPLETE"}:{type:"N3XN_BOOT_PROGRESS",progress:12,stage:"SERVICE WORKER",detail:"Checking cached startup assets…"});})());return;}
  if (d.type === "N3XN_DEXX_POLICY_UPDATED") { dexxPolicyCacheAt = 0; return; }
  if (d.type === "N3XN_SW_NETWORK_LOG_SUBSCRIBE" && event.source && event.source.id) {
    DEXX_NETWORK_LOG_CLIENTS.add(event.source.id);
    event.source.postMessage({type:"N3XN_SW_NETWORK_LOG_STATUS",enabled:true});
    return;
  }
  if (d.type === "N3XN_SW_NETWORK_LOG_UNSUBSCRIBE" && event.source && event.source.id) {
    DEXX_NETWORK_LOG_CLIENTS.delete(event.source.id);
    return;
  }
  if (d.type === "WARM_CM") {
    event.waitUntil((async () => {
      const files = [
        "https://esm.sh/@codemirror/view",
        "https://esm.sh/@codemirror/state",
        "https://esm.sh/@codemirror/basic-setup",
      ];
      const cache = await caches.open("n3xn-cdn-v3");
      for (const u of files) {
        try {
          const res = await fetch(u, { mode: "cors" });
          if (res.ok) await cache.put(u, res.clone());
        } catch (_) {}
      }
    })());
  }
});
// original:
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING" || event.data?.type === "SKIP_WAITING") self.skipWaiting();
  const data = event.data;
  if (!data || typeof data !== "object") return;
  if (data.type === "N3XN_PROXY_WISP_ACTIVE") {
    if (typeof data.wisp === "string" && /^wss?:\/\//i.test(data.wisp)) dexxActiveWisp = data.wisp;
    return;
  }
  if (data.type === "N3XN_PROXY_PROBE") {
    const port = event.ports && event.ports[0];
    if (!port) return;
    event.waitUntil((async () => {
      const started = Date.now();
      try {
        const worker = dexxWorker || await dexxWorkerReady;
        if (!worker?.client?.fetch) throw new Error("Dexx Bare-Mux client is not connected");
        const response = await worker.client.fetch("https://example.com/", {
          method: "GET", cache: "no-store", redirect: "follow",
          headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" }
        });
        const status = response.status;
        try { await response.body?.cancel(); } catch (_) {}
        const ok = status >= 200 && status < 500;
        port.postMessage({ ok, status, latency: Date.now() - started, url: "https://example.com/" });
        port.close();
      } catch (error) {
        port.postMessage({ ok: false, error: error?.message || String(error), latency: Date.now() - started });
        port.close();
      }
    })());
    return;
  }
  if (data.type === "N3XN_PROXY_BOOTSTRAP") {
    const port = event.ports && event.ports[0];
    console.debug("[n3xn sw] Dexx bootstrap ping:", { workerReady: !!dexxWorker, workerError: dexxWorkerError?.message || null, ports: event.ports?.length || 0 });
    if (port) {
      event.waitUntil(initializeDexxWorker().then(worker => {
        port.postMessage(worker
          ? { ready: true }
          : { ready: false, error: dexxWorkerError?.message || "Dexx service worker did not initialize" });
        port.close();
      }).catch(error => {
        port.postMessage({ ready: false, error: error?.message || String(error) });
        port.close();
      }));
    }
    return;
  }
  if (data.type === "N3XN_PROXY_FETCH_SOURCE") {
    const port = event.ports && event.ports[0];
    if (!port) return;
    event.waitUntil((async () => {
      try {
        let target;
        if (data.href && data.documentUrl) {
          let documentUrl = new URL(String(data.documentUrl));
          if (documentUrl.origin === self.location.origin && isDexxProxyPath(documentUrl)) {
            const decodedDocument = dexxTargetUrlFromRoute(documentUrl.href);
            if (decodedDocument) documentUrl = new URL(decodedDocument);
          }
          const effectiveBase = data.baseHref ? new URL(String(data.baseHref), documentUrl) : documentUrl;
          target = new URL(String(data.href), effectiveBase);
        } else {
          target = new URL(String(data.url || ""));
        }
        if (target.origin === self.location.origin && isDexxProxyPath(target)) {
          const decoded = dexxTargetUrlFromRoute(target.href);
          if (decoded) target = new URL(decoded);
        }
        if (!["http:","https:"].includes(target.protocol) || target.username || target.password) {
          throw new Error("Only public HTTP(S) source URLs can be opened.");
        }
        const worker = dexxWorker || await dexxWorkerReady;
        if (!worker?.client?.fetch) throw new Error("Dexx/Wisp is not connected. Open the Dexx proxy once, then retry.");
        const response = await worker.client.fetch(target.href, {
          method: "GET", cache: "no-store", redirect: "follow",
          headers: { "Accept": "text/*, application/json, application/javascript, application/xml, image/svg+xml;q=0.8, */*;q=0.1" }
        });
        const contentType = response.headers.get("content-type") || "application/octet-stream";
        if (!response.ok) throw new Error("Source request returned HTTP " + response.status);
        if (!/^(?:text\/|application\/(?:json|javascript|xml|xhtml\+xml)|image\/svg\+xml)/i.test(contentType)) {
          throw new Error("The response is not a supported text/source resource (" + contentType + ").");
        }
        const declaredLength = Number(response.headers.get("content-length") || 0);
        if (declaredLength > 8 * 1024 * 1024) {
          try { await response.body?.cancel(); } catch (_) {}
          throw new Error("Source is larger than the 8 MiB editor import limit.");
        }
        const reader = response.body?.getReader();
        if (!reader) throw new Error("The source response has no readable body.");
        const chunks = [];
        let total = 0;
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          total += part.value.byteLength;
          if (total > 8 * 1024 * 1024) {
            try { await reader.cancel(); } catch (_) {}
            throw new Error("Source exceeded the 8 MiB editor import limit.");
          }
          chunks.push(part.value);
        }
        const bytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        const buffer = bytes.buffer;
        port.postMessage({
          ok: true, url: response.url || target.href, status: response.status,
          contentType, bytes: buffer
        }, [buffer]);
      } catch (error) {
        port.postMessage({ ok: false, error: error?.message || String(error) });
      } finally {
        try { port.close(); } catch (_) {}
      }
    })());
    return;
  }
  if (data.type === "N3XN_WORKSPACE_AUTH") {
    try {
      const sourceUrl = new URL(event.source && event.source.url || "");
      if (sourceUrl.origin !== self.location.origin || !["/", "/index.html"].includes(sourceUrl.pathname)) return;
      if (typeof data.token !== "string" || data.token.length < 32) return;
      workspaceAuthToken = data.token;
      workspaceAuthClientId = event.source.id;
    } catch (_) {}
    return;
  }
  if (data.type === "N3XN_WORKSPACE_ACTION") {
    event.waitUntil((async () => {
      const port = event.ports && event.ports[0];
      if (!port) return;
      try {
        if (!workspaceAuthToken && event.source) {
          try {
            const sourceUrl = new URL(event.source.url || "");
            if (sourceUrl.origin === self.location.origin && ["/","/index.html"].includes(sourceUrl.pathname) && typeof data.token === "string" && data.token.length >= 32) {
              workspaceAuthToken = data.token;
              workspaceAuthClientId = event.source.id;
            }
          } catch (_) {}
        }
        if (!workspaceAuthToken || data.token !== workspaceAuthToken || !event.source || event.source.id !== workspaceAuthClientId) {
          throw new Error("Workspace service-worker action is not authorized by the N3XN shell.");
        }
        const namespace = String(data.workspaceId || "default").replace(/[^a-z0-9._-]/gi, "-").slice(0, 80);
        const cacheName = "n3xn-workspace-" + namespace;
        let result = null;
        if (data.action === "cache.clear") {
          result = await caches.delete(cacheName);
        } else if (data.action === "cache.keys") {
          const cache = await caches.open(cacheName);
          result = (await cache.keys()).map(request => request.url);
        } else if (data.action === "cache.prefetch") {
          throw new Error("VFS-aware workspace prefetch is not enabled yet.");
        } else {
          throw new Error("Unknown or unsupported workspace SW action: " + data.action);
        }
        port.postMessage({ result });
      } catch (error) {
        port.postMessage({ error: error.message || String(error) });
      }
    })());
  }

  if (data.type === "WARM_MONACO") {
    event.waitUntil((async () => {
      try {
        const ready = await warmMonaco();
        const result = { type: "N3XN_MONACO_CORE_READY", version: MONACO_VERSION, ready, total: MONACO_CORE.length, complete: ready === MONACO_CORE.length };
        try { event.source?.postMessage?.(result); } catch (_) {}
      } catch (error) {
        try { event.source?.postMessage?.({ type: "N3XN_MONACO_CORE_READY", version: MONACO_VERSION, ready: 0, total: MONACO_CORE.length, complete: false, error: error.message || String(error) }); } catch (_) {}
      }
    })());
  }
  if (data.type === "N3XN_MONACO_WARM_ALL") {
    event.waitUntil((async () => {
      try {
        await warmMonaco();
        const result = await warmMonacoPackage();
        try { event.source?.postMessage?.({ type: "N3XN_MONACO_PROGRESS", ...result }); } catch (_) {}
      } catch (error) {
        console.error("[n3xn Monaco] Full package warm failed:", error);
        try { event.source?.postMessage?.({ type: "N3XN_MONACO_PROGRESS", version: MONACO_VERSION, phase: "error", error: error?.message || String(error) }); } catch (_) {}
      }
    })());
  }
  if (data.type === "WARM_PYODIDE") {
    offlinePyodide = true;
    event.waitUntil(saveFlags().then(() => warmPyodide()));
  }
  if (data.type === "WARM_REACT" || data.type === "WARM_CDN") {
    offlineReact = true;
    offlineCdn = true;
    event.waitUntil(saveFlags().then(() => warmExternal()));
  }
  if (data.type === "WARM_DREAMLAND") {
    offlineCdn = true;
    event.waitUntil(
      saveFlags().then(() => Promise.all([warmMonaco(), warmExternal()]))
    );
  }
  if (data.type === "WARM_ALL") {
    offlinePyodide = offlineReact = offlineCdn = true;
    event.waitUntil(
      saveFlags().then(() =>
        Promise.all([warmMonaco(), warmPyodide(), warmExternal(), warmVortexChat(), warmN3xnChat(), warmMinecraftOffline()])
      )
    );
  }
  if (data.type === "N3XN_SW_CONFIG") {
    if (typeof data.pyodide === "boolean") offlinePyodide = data.pyodide;
    if (typeof data.react === "boolean") offlineReact = data.react;
    if (typeof data.cdn === "boolean") offlineCdn = data.cdn;
    event.waitUntil(
      (async () => {
        await saveFlags();
        if (offlinePyodide) await warmPyodide();
        if (offlineReact || offlineCdn) await warmExternal();
        event.source?.postMessage?.({
          type: "N3XN_SW_CONFIG_OK",
          pyodide: offlinePyodide,
          react: offlineReact,
          cdn: offlineCdn,
        });
      })()
    );
  }
  if (data.type === "N3XN_SW_STATUS") {
    event.waitUntil(
      (async () => {
        await loadFlags();
        event.source?.postMessage?.({
          type: "N3XN_SW_STATUS",
          pyodide: offlinePyodide,
          react: offlineReact,
          cdn: offlineCdn,
        });
      })()
    );
  }
});

// Receive language preferences from each proxied document. FetchEvent.clientId
// identifies the tab that initiated a request, so one window cannot change another.
self.addEventListener("message", event => {
  const data = event.data || {};
  if (data.type !== "N3XN_DEXX_WINDOW_SETTINGS" || !event.source?.id) return;
  const language = String(data.language || "en-US").slice(0,32);
  const region = String(data.region || "US").slice(0,8);
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(language)) return;
  const deviceProfile = String(data.deviceProfile || "auto").slice(0,24);
  const userAgent = typeof data.userAgent === "string" && data.userAgent.length <= 512 ? data.userAgent : "";
  DEXX_WINDOW_SETTINGS.set(event.source.id, {
    language, region, englishFirst: data.englishFirst !== false,
    deviceProfile, userAgent, updatedAt: Date.now()
  });
  if (DEXX_WINDOW_SETTINGS.size > 250) {
    const cutoff = Date.now() - 30 * 60 * 1000;
    for (const [clientId, prefs] of DEXX_WINDOW_SETTINGS) if (prefs.updatedAt < cutoff) DEXX_WINDOW_SETTINGS.delete(clientId);
  }
});

// The active codec flag is shared with the Dexx rewriter running in this worker.
self.addEventListener("message", event => {
  const data = event.data || {};
  if (data.type === "N3XN_URL_SHUFFLE" && typeof data.enabled === "boolean") {
    self["dexx.25"] = data.enabled;
  }
  if (data.type === "N3XN_URL_ROUTE_MODE" && typeof data.mode === "string" &&
      ["shuffle","percent","scramjet","base64","base64url","hex","uri"].includes(data.mode)) {
    self.__n3xnDexxRouteMode = data.mode;
    self["dexx.25"] = data.mode === "shuffle";
  }
});
