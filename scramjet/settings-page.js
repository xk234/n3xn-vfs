import * as proxy from "../js/offline-proxy.js";
import { createSettingsController, readSavedWisp } from "./modules/settings.js";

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
  const enabled = $("userscript-enabled"), code = $("userscript-code");
  try {
    const saved = await readUserScript();
    enabled.checked = !!saved.enabled;
    code.value = String(saved.code || "");
    setStatus("userscript-status", saved.enabled ? "Enabled · saved locally" : "Disabled · saved locally");
  } catch (error) {
    setStatus("userscript-status", "Could not load UserScript: " + (error.message || error));
  }
  $("userscript-save").addEventListener("click", async () => {
    const value = { enabled: enabled.checked, code: code.value, updatedAt: Date.now() };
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
      await writeUserScript({ enabled: false, code: "", updatedAt: Date.now() });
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
    if (!reloadAfterControl || !updateInProgress) return;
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

async function boot() {
  const status = (message, state = "ready") => {
    setStatus("transport-status", message);
    console[state === "failed" ? "warn" : "info"]("[Dexx settings]", message);
  };
  const settings = createSettingsController(proxy, status);
  settings.init();
  const saved = readSavedWisp();
  try {
    await proxy.initialize(saved ? { wisp: saved } : {});
    status("Dexx transport initialized · " + (proxy.getStatus().wisp || "automatic Wisp selection"), "ready");
  } catch (error) {
    status("Transport initialization failed: " + (error.message || error) + " · settings can still be edited.", "failed");
  }
  await Promise.all([initUserScript(), initUpdateChecker()]);
}
boot().catch(error => {
  setStatus("transport-status", "Settings startup failed: " + (error.message || error));
  console.error("[Dexx settings] startup failed:", error);
});
