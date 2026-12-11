const $ = (id) => document.getElementById(id);
const DB_NAME = "dexx.settings";
const DB_VERSION = 1;
const STORE = "scripts";

function openSettingsDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open Dexx settings database"));
  });
}
async function readUserScript() {
  const db = await openSettingsDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).get("main");
      request.onsuccess = () => resolve(request.result || { enabled: false, code: "" });
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}
async function writeUserScript(value) {
  const db = await openSettingsDb();
  try {
    await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, "readwrite").objectStore(STORE).put(value, "main");
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}
function setStatus(id, message) { const node = $(id); if (node) node.textContent = message; }

async function initUserScript() {
  const enabled = $("userscript-enabled"), code = $("userscript-code"), frames = $("userscript-frames"), runAt = $("userscript-runat"), matches = $("userscript-matches"), excludes = $("userscript-excludes");
  try {
    const saved = await readUserScript();
    enabled.checked = !!saved.enabled;
    code.value = String(saved.code || "");
    frames.value = saved.frames || "both";
    runAt.value = saved.runAt || "document-start";
    matches.value = String(saved.matches || "*");
    excludes.value = String(saved.excludes || "");
    setStatus("userscript-status", saved.enabled ? "Enabled · saved locally" : "Disabled · saved locally");
  } catch (error) {
    setStatus("userscript-status", "Could not load UserScript: " + (error.message || error));
  }
  $("userscript-save").addEventListener("click", async () => {
    const value = { enabled: enabled.checked, code: code.value, frames: frames.value, runAt: runAt.value, matches: matches.value, excludes: excludes.value, updatedAt: Date.now() };
    try {
      await writeUserScript(value);
      setStatus("userscript-status", (value.enabled ? "Enabled" : "Disabled") + " · saved " + new Date(value.updatedAt).toLocaleTimeString() + " · applies to newly loaded proxied pages");
    } catch (error) {
      setStatus("userscript-status", "Save failed: " + (error.message || error));
    }
  });
  $("userscript-clear").addEventListener("click", async () => {
    code.value = "";
    enabled.checked = false;
    try {
      await writeUserScript({ enabled: false, code: "", frames: "both", runAt: "document-start", matches: "*", excludes: "", updatedAt: Date.now() });
      setStatus("userscript-status", "Cleared and disabled.");
    } catch (error) {
      setStatus("userscript-status", "Clear failed: " + (error.message || error));
    }
  });
}

function waitForState(worker, states, timeoutMs = 15000) {
  return new Promise(resolve => {
    if (states.includes(worker.state)) return resolve(worker.state);
    const timer = setTimeout(() => finish("timeout"), timeoutMs);
    const finish = state => {
      clearTimeout(timer);
      worker.removeEventListener("statechange", changed);
      resolve(state);
    };
    const changed = () => { if (states.includes(worker.state)) finish(worker.state); };
    worker.addEventListener("statechange", changed);
  });
}
async function initUpdateChecker() {
  const button = $("check-updates");
  const output = $("update-status");
  let updateInProgress = false;
  let originalController = navigator.serviceWorker?.controller || null;
  let reloadAfterControl = false;
  navigator.serviceWorker?.addEventListener("controllerchange", () => {
    if (!reloadAfterControl) return;
    if (navigator.serviceWorker.controller !== originalController) {
      sessionStorage.setItem("dexx_sw_update_reload", "1");
      location.reload();
    }
  });
  async function getRegistration() {
    if (!("serviceWorker" in navigator)) throw new Error("This browser does not support service workers.");
    const scope = new URL("../", location.href).href;
    let registration = await navigator.serviceWorker.getRegistration(scope);
    if (!registration) registration = await navigator.serviceWorker.register("../sw.js", { scope: "../", updateViaCache: "none" });
    return registration;
  }
  async function check() {
    button.disabled = true;
    updateInProgress = true;
    originalController = navigator.serviceWorker.controller || null;
    reloadAfterControl = true;
    setStatus("update-status", "Checking the deployed service worker…");
    try {
      const registration = await getRegistration();
      let updateFound = false;
      registration.addEventListener("updatefound", () => {
        updateFound = true;
        const installing = registration.installing;
        if (!installing) return;
        setStatus("update-status", "New service worker found. Installing…");
        installing.addEventListener("statechange", () => {
          setStatus("update-status", "New worker state: " + installing.state);
          if (installing.state === "installed" && registration.waiting) {
            registration.waiting.postMessage({ type: "SKIP_WAITING" });
          }
        });
      }, { once: true });
      await registration.update();
      if (registration.waiting) {
        setStatus("update-status", "Update installed. Activating it now…");
        registration.waiting.postMessage({ type: "SKIP_WAITING" });
        const state = await waitForState(registration.waiting, ["activated", "redundant"], 12000);
        if (state === "activated") {
          setStatus("update-status", "Updated worker activated. Waiting for this page to be controlled…");
          if (navigator.serviceWorker.controller && !updateFound) location.reload();
        }
      } else if (registration.installing) {
        const state = await waitForState(registration.installing, ["installed", "activated", "redundant"], 20000);
        if (state === "installed" && registration.waiting) {
          registration.waiting.postMessage({ type: "SKIP_WAITING" });
          setStatus("update-status", "Update installed and activation requested. Reloading when ready…");
        } else if (state === "activated") {
          setStatus("update-status", "New worker activated. Reloading…");
          location.reload();
        } else {
          setStatus("update-status", "Worker install state: " + state);
        }
      } else {
        setStatus("update-status", updateFound ? "Update check finished; waiting for activation." : "You're already on the latest available service worker.");
        if (!navigator.serviceWorker.controller && registration.active) {
          await navigator.serviceWorker.ready;
          location.reload();
        }
      }
    } catch (error) {
      setStatus("update-status", "Update check failed: " + (error.message || error));
    } finally {
      button.disabled = false;
      updateInProgress = false;
    }
  }
  button.addEventListener("click", check);
  try {
    const registration = await getRegistration();
    setStatus("update-status", "Registered · active: " + (registration.active?.state || "none") +
      " · waiting: " + (registration.waiting ? "yes" : "no") +
      " · controller: " + (navigator.serviceWorker.controller ? "yes" : "no"));
  } catch (error) {
    setStatus("update-status", "Service worker unavailable: " + (error.message || error));
  }
}


const networkRecords = [];
function renderNetworkRecords() {
  const host = $("network-log-list"), filter = String($("network-log-filter")?.value || "").toLowerCase();
  if (!host) return;
  host.replaceChildren();
  const rows = networkRecords.filter(item => !filter || [item.url,item.method,item.phase,item.status,item.target,item.handler].join(" ").toLowerCase().includes(filter)).slice(-250).reverse();
  for (const item of rows) {
    const details = document.createElement("details");
    details.className = "network-log-entry";
    const summary = document.createElement("summary");
    const status = item.status ? " · " + item.status : "";
    summary.textContent = new Date(item.at || Date.now()).toLocaleTimeString() + " · " + (item.method || "?") + " · " + (item.phase || "event") + status + " · " + (item.url || "");
    const pre = document.createElement("pre");
    pre.textContent = JSON.stringify(item, null, 2);
    details.append(summary, pre); host.append(details);
  }
  setStatus("network-log-status", "Live records: " + networkRecords.length + " · showing " + rows.length + " · maximum retained: 500");
}
function initNetworkInspector() {
  const enabled = $("network-log-enabled");
  if (!enabled) return;
  const send = (type) => navigator.serviceWorker?.controller?.postMessage({type});
  enabled.addEventListener("change", () => {
    if (enabled.checked) {
      if (!navigator.serviceWorker?.controller) {
        enabled.checked = false;
        setStatus("network-log-status", "No active service-worker controller. Reload Dexx after the root worker activates.");
        return;
      }
      send("N3XN_SW_NETWORK_LOG_SUBSCRIBE");
      setStatus("network-log-status", "Listening for service-worker requests…");
    } else {
      send("N3XN_SW_NETWORK_LOG_UNSUBSCRIBE");
      setStatus("network-log-status", "Paused · " + networkRecords.length + " records retained.");
    }
  });
  navigator.serviceWorker?.addEventListener("controllerchange", () => {
    if (enabled.checked) navigator.serviceWorker.controller?.postMessage({type:"N3XN_SW_NETWORK_LOG_SUBSCRIBE"});
  });
  navigator.serviceWorker?.addEventListener("message", event => {
    const data = event.data || {};
    if (data.type === "N3XN_SW_NETWORK_LOG_STATUS") {
      setStatus("network-log-status", "Listening · service worker confirmed subscription.");
      return;
    }
    if (data.type !== "N3XN_SW_NETWORK_LOG") return;
    networkRecords.push(data);
    if (networkRecords.length > 500) networkRecords.splice(0, networkRecords.length - 500);
    renderNetworkRecords();
  });
  $("network-log-filter")?.addEventListener("input", renderNetworkRecords);
  $("network-log-clear")?.addEventListener("click", () => { networkRecords.length = 0; renderNetworkRecords(); });
  $("network-log-export")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(networkRecords, null, 2)], {type:"application/json"});
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = "dexx-service-worker-network-log.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  renderNetworkRecords();
}


async function readSettingsValue(key, fallback = {}) {
  const db = await openSettingsDb();
  try { return await new Promise((resolve,reject) => {
    const request = db.transaction(STORE,"readonly").objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result || fallback);
    request.onerror = () => reject(request.error);
  }); } finally { db.close(); }
}
async function writeSettingsValue(key, value) {
  const db = await openSettingsDb();
  try { await new Promise((resolve,reject) => {
    const request = db.transaction(STORE,"readwrite").objectStore(STORE).put(value,key);
    request.onsuccess = resolve; request.onerror = () => reject(request.error);
  }); } finally { db.close(); }
}
function initFramePolicy() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("dexx.framePolicy") || "{}") || {}; } catch (_) {}
  $("frame-sandbox-enabled").checked = !!saved.sandboxEnabled;
  $("frame-sandbox").value = saved.sandbox || "allow-scripts allow-same-origin allow-forms allow-popups";
  $("frame-allow").value = saved.allow || "fullscreen; autoplay; clipboard-read; clipboard-write; gamepad";
  $("frame-fullscreen").checked = saved.allowFullscreen !== false;
  $("frame-policy-save").addEventListener("click", () => {
    const value = {sandboxEnabled:$("frame-sandbox-enabled").checked,sandbox:$("frame-sandbox").value.trim(),
      allow:$("frame-allow").value.trim(),allowFullscreen:$("frame-fullscreen").checked};
    localStorage.setItem("dexx.framePolicy",JSON.stringify(value));
    setStatus("frame-policy-status","Saved. Applies to newly created tabs; reload existing tabs to apply.");
  });
}
async function initAdblockSettings() {
  try {
    const saved = await readSettingsValue("policies",{});
    $("adblock-enabled").checked = !!saved.adblock;
    $("adblock-forms-enabled").checked = !!saved.blockForms;
    $("adblock-domains").value = String(saved.adblockDomains || "");
    setStatus("adblock-status",saved.adblock ? "Enabled · proxy request filter active" : "Disabled");
  } catch(error) { setStatus("adblock-status","Could not read AdBlock settings: "+(error.message||error)); }
  $("adblock-save").addEventListener("click",async()=>{
    try {
      const prior = await readSettingsValue("policies",{});
      const value = {...prior,adblock:$("adblock-enabled").checked,blockForms:$("adblock-forms-enabled").checked,adblockDomains:$("adblock-domains").value};
      await writeSettingsValue("policies",value);
      navigator.serviceWorker?.controller?.postMessage({type:"N3XN_DEXX_POLICY_UPDATED"});
      setStatus("adblock-status",value.adblock ? "Saved · known ad/tracker hosts and custom domains are blocked on proxied requests." : "Saved · AdBlock disabled.");
    } catch(error) { setStatus("adblock-status","Save failed: "+(error.message||error)); }
  });
}

function initPopoutSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("dexx.popoutPrefs") || "{}") || {}; } catch (_) {}
  $("popout-width").value = saved.width || 1100;
  $("popout-height").value = saved.height || 800;
  $("popout-resizable").checked = saved.resizable !== false;
  $("popout-save").addEventListener("click",()=>{
    const value={width:Math.max(480,Math.min(2400,Number($("popout-width").value)||1100)),
      height:Math.max(360,Math.min(1600,Number($("popout-height").value)||800)),
      resizable:$("popout-resizable").checked};
    localStorage.setItem("dexx.popoutPrefs",JSON.stringify(value));
    setStatus("popout-status","Saved. New pop-out windows will use "+value.width+" × "+value.height+".");
  });
}

async function initTargetPolicies() {
  try {
    const saved = await readSettingsValue("policies",{});
    $("inner-frame-sandbox-enabled").checked = !!saved.innerSandboxEnabled;
    $("inner-frame-sandbox").value = saved.innerSandbox || "allow-scripts allow-same-origin allow-forms";
    $("inner-frame-allow").value = saved.innerAllow || "fullscreen; autoplay";
    $("inner-frame-fullscreen").checked = saved.innerAllowFullscreen !== false;
    $("disable-js-patterns").value = String(saved.disableJsPatterns || "");
    $("proxy-custom-headers").value = String(saved.customHeaders || "");
    $("vfs-route-rules").value = String(saved.vfsRouteRules || "");
    setStatus("target-policy-status","Loaded target policies.");
  } catch(error) { setStatus("target-policy-status","Could not load target policies: "+(error.message||error)); }
  $("target-policy-save").addEventListener("click",async()=>{
    try {
      const saved = await readSettingsValue("policies",{});
      const value = {...saved,innerSandboxEnabled:$("inner-frame-sandbox-enabled").checked,innerSandbox:$("inner-frame-sandbox").value.trim(),
        innerAllow:$("inner-frame-allow").value.trim(),innerAllowFullscreen:$("inner-frame-fullscreen").checked,
        disableJsPatterns:$("disable-js-patterns").value,customHeaders:$("proxy-custom-headers").value,vfsRouteRules:$("vfs-route-rules").value};
      await writeSettingsValue("policies",value);
      navigator.serviceWorker?.controller?.postMessage({type:"N3XN_DEXX_POLICY_UPDATED"});
      setStatus("target-policy-status","Saved. Matching documents will have page scripts removed; matching proxied requests will receive these headers.");
    } catch(error) { setStatus("target-policy-status","Save failed: "+(error.message||error)); }
  });
}

let settingsExtrasInitialized = false;
export async function initSettingsExtras() {
  if (settingsExtrasInitialized) return;
  settingsExtrasInitialized = true;
  setStatus("transport-status", "Settings loaded · transport initializes when you test a Wisp.");
  await Promise.all([initUserScript(), initUpdateChecker()]);
  initNetworkInspector();
  initFramePolicy();
  initPopoutSettings();
  await initAdblockSettings();
  await initTargetPolicies();
}
