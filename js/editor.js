/**
 * n3xn VFS v4 — Monaco Editor integration
 * Supports all Monaco themes, settings, large files
 */

import * as fs from "./fs.js";
import * as modal from "./modal.js";
import { decodeText, detectTextEncoding, encodeText, isProbablyText } from "./encoding.js";
import { attachModel, detachModel, getModelRecord, onDiagnostics, publishDiagnostics } from "../intelligence/core/editor-manager.js";
import { detectLanguage as detectIntelligenceLanguage } from "../intelligence/core/detect.js";
import { loadManifest as loadIntelligenceManifest, updateTool as updateIntelligenceTool } from "../intelligence/core/registry.js";
import { createIntelligenceWorker } from "../intelligence/offline/worker-loader.js";
import { installBiomeWasm, isBiomeInstalled, BIOME_VERSION } from "../intelligence/offline/biome-installer.js";
import { loadMonacoPlugins } from "./monaco-plugin-loader.js";

let editor = null;
let openTabs = []; // { path, model, viewState }
let activePath = null;
let monacoReady = false;
let monacoLoading = null;
let encodingSelectorBound = false;
let biomeInstalled = false;
let biomeInstalledCheckPromise = null;
let biomeWorker = null;
let biomeWorkerPromise = null;
let biomeRequestSequence = 0;
const biomePending = new Map();
const biomeTimers = new WeakMap();
const biomeEditState = new WeakMap();
const BIOME_EXTENSIONS = /\.(?:[cm]?js|jsx|[cm]?ts|tsx|jsonc?|css|html|graphql|gql|ya?ml|md|mdx)$/i;

function setIntelligenceStatus(message) {
  const node = document.getElementById("intelligence-status");
  if (node) node.textContent = "Intelligence: " + String(message || "");
}
let editorProgressTimer = null;
function setEditorProgress(state, message, percent = null) {
  const bar = document.getElementById("editor-progress");
  if (!bar) return;
  clearTimeout(editorProgressTimer);
  if (state === "idle") { bar.hidden = true; bar.dataset.active = "false"; return; }
  bar.hidden = false;
  bar.dataset.active = "true";
  bar.dataset.state = state;
  bar.dataset.indeterminate = percent == null ? "true" : "false";
  bar.setAttribute("aria-valuenow", String(percent == null ? 0 : Math.max(0, Math.min(100, percent))));
  const fill = bar.querySelector(".editor-progress-fill");
  const label = bar.querySelector(".editor-progress-label");
  if (fill) fill.style.width = percent == null ? "" : Math.max(0, Math.min(100, percent)) + "%";
  if (label) label.textContent = String(message || "Working…");
  if (state === "complete") editorProgressTimer = setTimeout(() => setEditorProgress("idle"), 850);
  if (state === "error") editorProgressTimer = setTimeout(() => setEditorProgress("idle"), 4200);
}
function rejectBiomePending(error) {
  for (const pending of biomePending.values()) { clearTimeout(pending.timer); pending.reject(error); }
  biomePending.clear();
}
function handleBiomeWorkerMessage(event) {
  const message = event.data || {};
  if (message.type === "tool-progress") {
    setEditorProgress("loading", message.message || "Biome is initializing…", message.percent ?? null);
    setIntelligenceStatus(message.message || message.stage || "Biome initializing");
    return;
  }
  const pending = biomePending.get(message.requestId);
  if (!pending) return;
  biomePending.delete(message.requestId);
  clearTimeout(pending.timer);
  if (message.type === "tool-missing" || message.type === "tool-error") {
    pending.reject(new Error(message.error || "Biome worker failed"));
    return;
  }
  pending.resolve(message);
}
async function ensureBiomeWorker() {
  if (biomeWorker) return biomeWorker;
  if (biomeWorkerPromise) return biomeWorkerPromise;
  biomeWorkerPromise = (async () => {
    setEditorProgress("loading", "Biome · starting local analysis worker", 8);
    const worker = await createIntelligenceWorker("analysis.worker.js");
    worker.addEventListener("message", handleBiomeWorkerMessage);
    worker.addEventListener("error", event => {
      const error = new Error(event.message || "Biome worker crashed");
      rejectBiomePending(error);
      biomeWorker = null;
      biomeWorkerPromise = null;
      setIntelligenceStatus("worker error · " + error.message);
    });
    biomeWorker = worker;
    const requestId = "biome-init-" + (++biomeRequestSequence);
    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { biomePending.delete(requestId); reject(new Error("Biome worker initialization timed out after 25 seconds")); }, 25000);
      biomePending.set(requestId, { resolve, reject, timer });
    });
    worker.postMessage({ type: "initialize", requestId });
    await ready;
    setEditorProgress("loading", "Biome · local WASM ready", 88);
    return worker;
  })().catch(error => {
    try { biomeWorker?.terminate(); } catch (_) {}
    biomeWorker = null;
    biomeWorkerPromise = null;
    throw error;
  });
  return biomeWorkerPromise;
}
async function requestBiome(type, payload = {}) {
  const worker = await ensureBiomeWorker();
  const requestId = "biome-" + (++biomeRequestSequence);
  return new Promise((resolve, reject) => {
    const contentLength = Number(payload.contentLength) || (typeof payload.content === "string" ? payload.content.length : 0);
    const timeoutMs = type === "initialize" ? 25000 :
      contentLength >= 2_000_000 ? 120000 :
      contentLength >= 500_000 ? 60000 : 30000;
    const timer = setTimeout(() => {
      biomePending.delete(requestId);
      reject(new Error("Biome " + type + " request timed out after " + Math.round(timeoutMs / 1000) + " seconds"));
    }, timeoutMs);
    biomePending.set(requestId, { resolve, reject, timer });
    try { worker.postMessage({ type, requestId, ...payload }); }
    catch (error) { clearTimeout(timer); biomePending.delete(requestId); reject(error); }
  });
}
function queueBiomeEdits(model, event) {
  if (!model || !event || event.isFlush || !Array.isArray(event.changes) || !event.changes.length) {
    if (model && event?.isFlush) biomeEditState.delete(model);
    return;
  }
  let state = biomeEditState.get(model);
  if (!state) {
    state = { syncedVersion: 0, batches: [], inFlight: false };
    biomeEditState.set(model, state);
  }
  state.batches.push({
    version: Number(event.versionId) || model.getVersionId?.() || 0,
    changes: event.changes.map(change => ({
      rangeOffset: Number(change.rangeOffset) || 0,
      rangeLength: Number(change.rangeLength) || 0,
      text: String(change.text ?? "")
    }))
  });
}
function scheduleBiomeAnalysis(model, delay = 420) {
  if (!model) return;
  const record = getModelRecord(model);
  const path = record?.path || model.uri?.path || "";
  if (!BIOME_EXTENSIONS.test(path)) return;
  const previousTimer = biomeTimers.get(model);
  if (previousTimer) clearTimeout(previousTimer);
  const timer = setTimeout(async () => {
    if (model.isDisposed?.()) return;
    let state = biomeEditState.get(model);
    if (!state) {
      state = { syncedVersion: 0, batches: [], inFlight: false, rerun: false, retryCount: 0 };
      biomeEditState.set(model, state);
    }
    if (state.inFlight) {
      state.rerun = true;
      return;
    }
    state.inFlight = true;
    try {
      if (biomeInstalledCheckPromise) await biomeInstalledCheckPromise;
      if (!biomeInstalled || model.isDisposed?.()) return;
      const version = model.getVersionId?.() || 0;
      const contentLength = model.getValueLength?.() || 0;
      const capturedBatches = state.batches.slice();
      const canSendDeltas = state.syncedVersion > 0 && capturedBatches.length > 0 &&
        capturedBatches.length === version - state.syncedVersion &&
        capturedBatches.every((batch, index) => batch.version === state.syncedVersion + index + 1);
      const payload = canSendDeltas
        ? { path, version, baseVersion: state.syncedVersion, edits: capturedBatches, contentLength }
        : { path, version, content: model.getValue(), contentLength };
      if (model.isDisposed?.()) return;
      setEditorProgress("loading", "Biome · " + (canSendDeltas ? "applying " + capturedBatches.length + " edit batches" : "syncing") + " " + path + " (" + Math.round(contentLength / 1024) + " KB)", null);
      setIntelligenceStatus("Biome · checking " + path);
      const result = await requestBiome("analyze", payload);
      // The worker has consumed this version even if the user typed again while
      // it was parsing. Advance the baseline, retain newer batches, and analyze
      // the newest model version instead of leaving the checker out of sync.
      state.syncedVersion = version;
      if (capturedBatches.length) state.batches.splice(0, capturedBatches.length);
      state.retryCount = 0;
      const current = !model.isDisposed?.() && (model.getVersionId?.() || 0) === version;
      if (current) {
        const diagnostics = publishDiagnostics(model, "biome", result.diagnostics || []);
        const severity = window.monaco?.MarkerSeverity || {};
        const markers = diagnostics.map(item => ({
          ...item.range,
          message: item.message,
          source: "Biome",
          code: item.code,
          severity: item.severity === "error" ? severity.Error || 8 : item.severity === "info" ? severity.Info || 2 : severity.Warning || 4
        }));
        window.monaco?.editor?.setModelMarkers(model, "n3xn-intelligence-biome", markers);
        setIntelligenceStatus("Biome " + BIOME_VERSION + " · " + markers.length + " diagnostics");
        setEditorProgress("complete", "Biome · analysis complete", 100);
      } else if (!model.isDisposed?.()) {
        state.rerun = true;
      }
    } catch (error) {
      // A failed delta may have left the worker on either side of the update.
      // Discard the local delta baseline so the next pass always sends a full,
      // authoritative snapshot and recovers the checker automatically.
      state.syncedVersion = 0;
      state.batches.length = 0;
      state.retryCount = (state.retryCount || 0) + 1;
      setEditorProgress("error", "Biome · " + (error.message || error), 100);
      setIntelligenceStatus("Biome resync needed · " + (error.message || error));
      if (state.retryCount <= 2 && !model.isDisposed?.()) state.rerun = true;
    } finally {
      state.inFlight = false;
      if (state.rerun && !model.isDisposed?.()) {
        state.rerun = false;
        scheduleBiomeAnalysis(model, state.retryCount ? 1400 : 520);
      }
    }
  }, (() => {
    const length = Number(model.getValueLength?.() || 0);
    const adaptiveDelay = length >= 2_000_000 ? 1800 : length >= 750_000 ? 1200 : length >= 250_000 ? 800 : delay;
    return Math.max(delay, adaptiveDelay);
  })());
  biomeTimers.set(model, timer);
}
function bindIntelligenceControls() {
  const install = document.getElementById("btn-intelligence-install");
  const check = document.getElementById("btn-intelligence-check");
  const format = document.getElementById("btn-intelligence-format");
  const fix = document.getElementById("btn-intelligence-fix");
  if (install && install.dataset.bound !== "1") {
    install.dataset.bound = "1";
    install.addEventListener("click", async () => {
      install.disabled = true;
      try {
        await installBiomeWasm({ onProgress: progress => { const message = progress.message || progress.phase || "installing"; setIntelligenceStatus(message); setEditorProgress("loading", message, progress.phase === "complete" || progress.phase === "already-installed" || progress.phase === "cache-recovered" ? 100 : null); } });
        biomeInstalled = true;
        updateIntelligenceTool("biome", { status: "ready" });
        biomeWorker = null;
        biomeWorkerPromise = null;
        await ensureBiomeWorker();
        setEditorProgress("complete", "Biome · installed and ready", 100);
        setIntelligenceStatus("Biome " + BIOME_VERSION + " installed locally");
        const activeTab = openTabs.find(tab => tab.path === activePath);
        if (activeTab?.model) scheduleBiomeAnalysis(activeTab.model, 650);
      } catch (error) {
        setIntelligenceStatus("install failed · " + (error.message || error));
        console.error("[n3xn Intelligence] Biome installation failed:", error);
      } finally { install.disabled = false; }
    });
  }
  if (check && check.dataset.bound !== "1") {
    check.dataset.bound = "1";
    check.addEventListener("click", () => {
      const tab = openTabs.find(item => item.path === activePath);
      if (tab?.model) scheduleBiomeAnalysis(tab.model, 0);
      else setIntelligenceStatus("open a supported source file first");
    });
  }
  if (format && format.dataset.bound !== "1") {
    format.dataset.bound = "1";
    format.addEventListener("click", async () => {
      const tab = openTabs.find(item => item.path === activePath);
      if (!tab?.model) return setIntelligenceStatus("open a supported source file first");
      try {
        const result = await requestBiome("format", { path: tab.path, content: tab.model.getValue(), version: tab.model.getVersionId?.() || 0 });
        if (typeof result.content === "string") tab.model.setValue(result.content);
        setIntelligenceStatus("formatted " + tab.path);
      } catch (error) { setIntelligenceStatus("format failed · " + (error.message || error)); }
    });
  }
  if (fix && fix.dataset.bound !== "1") {
    fix.dataset.bound = "1";
    fix.addEventListener("click", async () => {
      const tab = openTabs.find(item => item.path === activePath);
      if (!tab?.model) return setIntelligenceStatus("open a supported source file first");
      try {
        const result = await requestBiome("fix", { path: tab.path, content: tab.model.getValue(), version: tab.model.getVersionId?.() || 0 });
        if (typeof result.content === "string") tab.model.setValue(result.content);
        setIntelligenceStatus("safe fixes applied to " + tab.path);
      } catch (error) { setIntelligenceStatus("safe fix failed · " + (error.message || error)); }
    });
  }
}
onDiagnostics(event => {
  if (event.type === "model-attached" || event.type === "model-change" || event.type === "language-change") {
    scheduleBiomeAnalysis(event.model);
  } else if (event.type === "model-detached" && event.model) {
    const timer = biomeTimers.get(event.model);
    if (timer) clearTimeout(timer);
    window.monaco?.editor?.setModelMarkers(event.model, "n3xn-intelligence-biome", []);
  }
});
function bindEncodingSelector() {
  if (encodingSelectorBound) return;
  const select = document.getElementById("editor-encoding");
  if (!select) return;
  encodingSelectorBound = true;
  select.addEventListener("change", async () => {
    const tab = openTabs.find((item) => item.path === activePath);
    if (!tab || tab.media || !tab.model) return;
    const nextEncoding = select.value || "utf-8";
    if (tab.dirty && !(await modal.confirm("Reopen this file using " + nextEncoding.toUpperCase() + "? Unsaved edits will be discarded.", { title: "Change file encoding", danger: true, okText: "Reopen" }))) {
      select.value = tab.encoding || "utf-8";
      return;
    }
    try {
      tab.encoding = nextEncoding;
      tab.model.setValue(decodeText(tab.originalBytes || new Uint8Array(), nextEncoding));
      tab.bom = detectTextEncoding(tab.originalBytes || new Uint8Array(), nextEncoding).bom;
      tab.dirty = false;
      updateTabUI();
      setStatus("Decoded " + activePath + " as " + nextEncoding.toUpperCase() + ". Save to keep this encoding.");
    } catch (error) {
      select.value = tab.encoding || "utf-8";
      setStatus("Encoding change failed: " + error.message);
    }
  });
}


const MONACO_THEMES = [
  "vs-dark",
  "hc-black",
  "vs",
  "hc-light",
];

// Extra custom dark theme matching n3xn
const N3XN_THEME = {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "comment", foreground: "6a6a80", fontStyle: "italic" },
    { token: "keyword", foreground: "ffffff" },
    { token: "string", foreground: "a0a0c0" },
    { token: "number", foreground: "c0c0e0" },
  ],
  colors: {
    "editor.background": "#050508",
    "editor.foreground": "#e8e8f0",
    "editor.lineHighlightBackground": "#0f0f16",
    "editorCursor.foreground": "#ffffff",
    "editor.selectionBackground": "#FF334F66",
    "editor.inactiveSelectionBackground": "#FF334F38",
    "editor.selectionHighlightBackground": "#FF334F28",
    "editorLineNumber.foreground": "#44445a",
    "editorLineNumber.activeForeground": "#8888a0",
    "editorWidget.background": "#080c14",
    "editorWidget.foreground": "#e6edf7",
    "editorWidget.border": "#35445a",
    "editorSuggestWidget.background": "#080c14",
    "editorSuggestWidget.foreground": "#e6edf7",
    "editorSuggestWidget.border": "#35445a",
    "editorSuggestWidget.selectedBackground": "#18345b",
    "editorSuggestWidget.selectedForeground": "#ffffff",
    "editorSuggestWidget.highlightForeground": "#9fc2ff",
    "editorHoverWidget.background": "#080c14",
    "editorHoverWidget.foreground": "#e6edf7",
    "editorHoverWidget.border": "#35445a",
    "editorHoverWidget.statusBarBackground": "#101a2a",
    "menu.background": "#080c14",
    "menu.foreground": "#e6edf7",
    "menu.border": "#35445a",
    "menu.selectionBackground": "#18345b",
    "menu.selectionForeground": "#ffffff",
    "menu.separatorBackground": "#35445a",
    "list.focusBackground": "#18345b",
    "list.activeSelectionBackground": "#18345b",
    "list.activeSelectionForeground": "#ffffff",
    "list.hoverBackground": "#101a2a",
    "list.highlightForeground": "#9fc2ff",
  },
};


let monacoOfflineWarmRequested = false;

function setMonacoBootState(state, message) {
  const container = document.getElementById("monaco-container");
  if (!container) return;
  let panel = document.getElementById("n3xn-monaco-boot-state");
  if (state === "ready") {
    panel?.remove();
    return;
  }
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "n3xn-monaco-boot-state";
    panel.className = "monaco-boot-state";
    panel.setAttribute("role", "status");
    panel.setAttribute("aria-live", "polite");
    const title = document.createElement("strong");
    title.className = "monaco-boot-title";
    title.textContent = "Preparing Monaco";
    const detail = document.createElement("span");
    detail.className = "monaco-boot-detail";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "btn small primary monaco-boot-retry";
    retry.textContent = "Retry Monaco";
    retry.hidden = true;
    retry.addEventListener("click", () => {
      retry.disabled = true;
      retry.textContent = "Retrying…";
      initEditor().catch(error => {
        console.warn("[n3xn Monaco] Retry failed:", error);
      }).finally(() => {
        if (retry.isConnected) {
          retry.disabled = false;
          retry.textContent = "Retry Monaco";
        }
      });
    });
    panel.append(title, detail, retry);
    container.appendChild(panel);
  }
  const title = panel.querySelector(".monaco-boot-title");
  const detail = panel.querySelector(".monaco-boot-detail");
  const retry = panel.querySelector(".monaco-boot-retry");
  title.textContent = state === "error" ? "Monaco needs attention" : "Preparing Monaco";
  detail.textContent = message || (state === "error" ? "The editor could not start." : "Loading the offline editor runtime…");
  retry.hidden = state !== "error";
  panel.dataset.state = state;
}

let monacoCoreWarmPromise = null;
async function ensureMonacoCoreOffline() {
  if (monacoCoreWarmPromise) return monacoCoreWarmPromise;
  monacoCoreWarmPromise = (async () => {
    if (!("serviceWorker" in navigator)) throw new Error("Offline Monaco requires the n3xn service worker");
    if (!navigator.serviceWorker.controller) {
      await Promise.race([
        new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true })),
        new Promise(resolve => setTimeout(resolve, 12000))
      ]);
    }
    const controller = navigator.serviceWorker.controller;
    if (!controller) throw new Error("The n3xn service worker is not controlling this page yet. Reload the VFS once and reopen the editor.");
    const result = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        navigator.serviceWorker.removeEventListener("message", onMessage);
        reject(new Error("Timed out while preparing the local Monaco 0.52.0 runtime"));
      }, 90000);
      const onMessage = event => {
        const data = event.data;
        if (data?.type !== "N3XN_MONACO_CORE_READY" || data.version !== "0.52.0") return;
        clearTimeout(timeout);
        navigator.serviceWorker.removeEventListener("message", onMessage);
        resolve(data);
      };
      navigator.serviceWorker.addEventListener("message", onMessage);
      controller.postMessage({ type: "WARM_MONACO" });
    });
    if (!result.complete) throw new Error("Monaco offline core is incomplete (" + result.ready + "/" + result.total + "). Connect once, retry the editor install, then reload.");
    console.info("[n3xn Monaco] Local runtime verified:", result.ready + "/" + result.total);
    return result;
  })().catch(error => {
    monacoCoreWarmPromise = null;
    throw error;
  });
  return monacoCoreWarmPromise;
}
let monacoFullPackageWarmPromise = null;
function requestMonacoOfflineWarm() {
  if (monacoFullPackageWarmPromise) return monacoFullPackageWarmPromise;
  if (!("serviceWorker" in navigator)) return Promise.resolve({ phase: "unavailable", error: "Service Worker is unavailable" });
  monacoOfflineWarmRequested = true;
  let finish;
  let timeout = null;
  monacoFullPackageWarmPromise = new Promise(resolve => { finish = resolve; });
  window.__n3xnFinishMonacoPackageWarm = result => {
    if (timeout) clearTimeout(timeout);
    if (result.phase !== "complete") {
      monacoOfflineWarmRequested = false;
      monacoFullPackageWarmPromise = null;
    }
    finish(result);
    window.__n3xnFinishMonacoPackageWarm = null;
  };
  timeout = setTimeout(() => {
    window.__n3xnFinishMonacoPackageWarm?.({ phase: "timeout", error: "Timed out waiting for the full Monaco package cache" });
  }, 15 * 60 * 1000);
  const send = worker => {
    if (!worker) {
      clearTimeout(timeout);
      window.__n3xnFinishMonacoPackageWarm?.({ phase: "unavailable", error: "No active n3xn service worker" });
      return;
    }
    worker.postMessage({ type: "N3XN_MONACO_WARM_ALL" });
    console.info("[n3xn Monaco] Requested complete 0.52.0 offline package cache.");
  };
  if (navigator.serviceWorker.controller) send(navigator.serviceWorker.controller);
  else navigator.serviceWorker.ready.then(registration => {
    send(navigator.serviceWorker.controller || registration.active);
  }).catch(error => {
    clearTimeout(timeout);
    window.__n3xnFinishMonacoPackageWarm?.({ phase: "error", error: error.message || String(error) });
  });
  return monacoFullPackageWarmPromise;
}
if (typeof navigator !== "undefined" && navigator.serviceWorker) {
  navigator.serviceWorker.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "N3XN_MONACO_PROGRESS") return;
    window.__n3xnMonacoOfflineStatus = data;
    if (data.phase === "progress") setMonacoBootState("loading", "Installing offline Monaco package: " + (data.completed || 0) + "/" + (data.total || "?") + " files.");
    else if (["complete", "partial", "quota", "error"].includes(data.phase) && data.phase !== "complete") setMonacoBootState("loading", "Offline package " + data.phase + " · checking available editor assets…");
    if (data.phase === "progress") {
      console.info("[n3xn Monaco] Offline package cache:", data.completed + "/" + data.total, "files; cached:", data.cached, "failed:", data.failed);
    } else {
      console.info("[n3xn Monaco] Offline package cache status:", data);
      if (["complete", "partial", "quota", "error"].includes(data.phase)) {
        window.__n3xnFinishMonacoPackageWarm?.(data);
      }
    }
  });
}

let monacoBasicLanguageManifestPromise = null;
const monacoBasicLanguageModules = new Map();
const monacoBasicLanguageMetadata = new Map();

async function ensureMonacoLanguageDefinition(languageId) {
  const meta = monacoBasicLanguageMetadata.get(languageId);
  if (!meta) return false;
  await loadMonacoBasicLanguage(meta);
  return true;
}

async function loadMonacoBasicLanguage(meta) {
  // Language modules are loaded on demand. The Service Worker checks the
  // pinned 0.52.0 local cache first and fills a missing module from that exact
  // package version when online; a complete package warm is not a prerequisite.
  let modulePromise = monacoBasicLanguageModules.get(meta.module);
  if (!modulePromise) {
    modulePromise = new Promise((resolve, reject) => {
      if (typeof window.require !== "function") {
        reject(new Error("Monaco AMD loader is unavailable"));
        return;
      }
      window.require(
        ["vs/basic-languages/" + meta.module + "/" + meta.module],
        resolve,
        reject
      );
    });
    monacoBasicLanguageModules.set(meta.module, modulePromise);
    modulePromise.catch(() => monacoBasicLanguageModules.delete(meta.module));
  }
  const definition = await modulePromise;
  if (definition?.language) {
    window.monaco.languages.setMonarchTokensProvider(meta.id, definition.language);
  }
  if (definition?.conf) {
    window.monaco.languages.setLanguageConfiguration(meta.id, definition.conf);
  }
}

async function installMonacoBasicLanguages() {
  if (monacoBasicLanguageManifestPromise) return monacoBasicLanguageManifestPromise;
  monacoBasicLanguageManifestPromise = (async () => {
    const response = await fetch("/monaco/languages.json", { cache: "force-cache" });
    if (!response.ok) throw new Error("Language registry HTTP " + response.status);
    const manifest = await response.json();
    if (manifest.version !== "0.52.0" || !Array.isArray(manifest.languages)) {
      throw new Error("Unsupported Monaco language registry");
    }

    const byExtension = new Map();
    const byFilename = new Map();
    for (const meta of manifest.languages) {
      monacoBasicLanguageMetadata.set(meta.id, meta);
      try {
        window.monaco.languages.register({
          id: meta.id,
          extensions: meta.extensions || [],
          aliases: meta.aliases || [],
          mimetypes: meta.mimetypes || [],
        });
      } catch (_) {
        // editor.main already registers some core language IDs.
      }

      for (const extension of meta.extensions || []) {
        const key = String(extension).replace(/^\./, "").toLowerCase();
        if (key && !byExtension.has(key)) byExtension.set(key, meta.id);
      }
      for (const filename of meta.filenames || []) {
        const key = String(filename).toLowerCase();
        if (key && !byFilename.has(key)) byFilename.set(key, meta.id);
      }

      if (typeof window.monaco.languages.onLanguage === "function") {
        window.monaco.languages.onLanguage(meta.id, () => {
          loadMonacoBasicLanguage(meta).catch((error) => {
            console.warn("[n3xn Monaco] Language module failed:", meta.id, error);
          });
        });
      }
    }

    window.__n3xnResolveBuiltinLanguage = (path) => {
      const base = String(path || "").split("/").pop().toLowerCase();
      if (byFilename.has(base)) return byFilename.get(base);
      const dot = base.lastIndexOf(".");
      if (dot < 0) return null;
      return byExtension.get(base.slice(dot + 1)) || null;
    };
    console.info("[n3xn Monaco] Registered " + manifest.languages.length + " built-in language IDs");
    return manifest.languages.length;
  })().catch((error) => {
    monacoBasicLanguageManifestPromise = null;
    console.warn("[n3xn Monaco] Full language registry unavailable:", error);
    return 0;
  });
  return monacoBasicLanguageManifestPromise;
}

export function initEditor() {
  if (editor && monacoReady) return Promise.resolve(editor);
  if (monacoLoading) return monacoLoading;

  setMonacoBootState("loading", "Waiting for the service worker and local editor assets…");
  monacoLoading = (async () => {
    // A fresh-origin visit has no controlling service worker yet. The Pages
    // fallback returns index.html for /monaco/*, which Chromium then executes
    // as loader.js ("Unexpected token '<'"). Wait for the app's SW bootstrap
    // before using the local virtual path; use the exact pinned CDN package
    // only as a bounded first-visit fallback if control cannot be established.
    window.__n3xnWarmMonacoOfflinePackage = requestMonacoOfflineWarm;
    window.__n3xnMonacoPackageReady = Promise.resolve({phase:"on-demand",version:"0.52.0"});
    setMonacoBootState("loading", "Waiting for the local Monaco runtime…");
    let monacoSwControlled = !!navigator.serviceWorker?.controller;
    if (!monacoSwControlled && "serviceWorker" in navigator) {
      try {
        const bootstrap = window.__n3xnSwReady;
        if (bootstrap && typeof bootstrap.then === "function") {
          await Promise.race([
            bootstrap,
            new Promise((_, reject) => setTimeout(() => reject(new Error("Service worker bootstrap timed out")), 20000))
          ]);
        } else {
          await Promise.race([
            navigator.serviceWorker.ready,
            new Promise((_, reject) => setTimeout(() => reject(new Error("Service worker activation timed out")), 20000))
          ]);
        }
      } catch (error) {
        console.warn("[n3xn Monaco] Service worker bootstrap did not complete in time:", error);
      }
      monacoSwControlled = !!navigator.serviceWorker.controller;
      if (!monacoSwControlled) {
        await Promise.race([
          new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once:true })),
          new Promise(resolve => setTimeout(resolve, 2500))
        ]);
        monacoSwControlled = !!navigator.serviceWorker.controller;
      }
    }
    const MONACO_MIN = monacoSwControlled
      ? new URL("/monaco/min/", window.location.origin).href
      : "https://cdn.jsdelivr.net/npm/monaco-editor@0.52.0/min/";
    if (!monacoSwControlled) {
      console.warn("[n3xn Monaco] No controlling service worker; using pinned 0.52.0 CDN for this session. Reload after SW activation for offline-local mode.");
    }
    // Full package caching is opt-in via window.__n3xnWarmMonacoOfflinePackage.
    const MONACO_VS = MONACO_MIN + "vs";

    // CRITICAL: never point the worker at htmlWorker.js directly — those files need AMD `define`.
    // Always bootstrap via workerMain.js inside a same-origin blob (Monaco FAQ / CDN pattern).
    self.MonacoEnvironment = {
      getWorkerUrl: function (_moduleId, _label) {
        const js =
          "self.MonacoEnvironment={baseUrl:" +
          JSON.stringify(MONACO_MIN) +
          "};" +
          "importScripts(" +
          JSON.stringify(MONACO_MIN + "vs/base/worker/workerMain.js") +
          ");";
        return URL.createObjectURL(new Blob([js], { type: "application/javascript" }));
      },
    };

    // Load AMD loader once
    await new Promise((resolve, reject) => {
      if (typeof window.require === "function" && window.require.config) {
        resolve();
        return;
      }
      const s = document.createElement("script");
      s.src = MONACO_VS + "/loader.js";
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Failed to load Monaco loader from " + s.src));
      document.head.appendChild(s);
    });

    if (typeof window.monaco !== "undefined" && window.monaco.editor) {
      // already fully loaded
    } else {
      await new Promise((resolve, reject) => {
        try {
          window.require.config({ paths: { vs: MONACO_VS } });
          window.require(
            ["vs/editor/editor.main"],
            () => resolve(),
            (err) => reject(err || new Error("editor.main failed"))
          );
        } catch (e) {
          reject(e);
        }
      });
    }

    // Load Monaco's real CSS/HTML language services. The lightweight basic-language
    // tokenizers provide syntax colors only; these contributions supply CSS color
    // providers, including inline swatches and the color picker inside HTML <style>.
    await new Promise((resolve, reject) => {
      window.require(
        ["vs/language/css/monaco.contribution", "vs/language/html/monaco.contribution"],
        () => resolve(),
        error => reject(error || new Error("Monaco CSS/HTML language services failed to load"))
      );
    }).catch(error => {
      // Keep the editor usable if an optional language service is unavailable;
      // syntax tokenization and editing still work without the color picker.
      console.warn("[n3xn Monaco] CSS/HTML color services unavailable:", error);
    });

    // Register Monaco 0.52 built-in language IDs; tokenizers load lazily on first use.
    await installMonacoBasicLanguages();

    // Load Monaco Settings BEFORE editor creation. This removes the first-paint
    // mismatch where the editor briefly used n3xn-dark and Settings replaced it later.
    const monacoSettings = await import("./monaco-settings.js");
    monacoSettings.defineExtraThemes();
    const startupSettings = await monacoSettings.getSettingsForPath(null);
    const startupTheme = startupSettings.theme || "n3xn-crt";

    if (!editor) {
      editor = monaco.editor.create(document.getElementById("monaco-container"), {
        value: "",
        language: "plaintext",
        // The welcome screen is not an editor: prevent Monaco's empty model
        // from accepting focus, clicks, keyboard input, or showing a caret.
        readOnly: true,
        theme: startupTheme,
        fontFamily: startupSettings.fontFamily || "'JetBrains Mono', 'Share Tech Mono', ui-monospace, monospace",
        fontSize: Number(startupSettings.fontSize) || 14,
        lineHeight: 23,
        minimap: { enabled: startupSettings.minimap !== false },
        colorDecorators: true,
        // Force Monaco's default document color provider on for CSS and
        // embedded HTML styles; colorDecorators alone only enables rendering.
        defaultColorDecorators: "always",
        colorDecoratorsActivatedOn: "clickAndHover",
        colorDecoratorsLimit: 256,
        automaticLayout: true,
        // Render Monaco overflow widgets in the document layer so editor
        // containers and split panes cannot clip hover/suggest UI.
        fixedOverflowWidgets: true,
        overflowWidgetsDomNode: document.body,
        scrollBeyondLastLine: false,
        wordWrap: startupSettings.wordWrap || "off",
        tabSize: Number(startupSettings.tabSize) || 2,
        renderWhitespace: startupSettings.renderWhitespace || "selection",
        cursorBlinking: startupSettings.cursorBlinking || "smooth",
        cursorStyle: startupSettings.cursorStyle || "line",
        cursorWidth: Number(startupSettings.cursorWidth) || 2,
        smoothScrolling: true,
        mouseWheelZoom: true,
        bracketPairColorization: { enabled: true },
        guides: { bracketPairs: true, indentation: true, highlightActiveIndentation: true },
        renderLineHighlight: "all",
        stickyScroll: { enabled: true },
        padding: { top: 12, bottom: 18 },
        folding: true,
        foldingHighlight: true,
        glyphMargin: true,
        links: true,
        matchBrackets: "always",
        suggest: { preview: true, showWords: true },
        quickSuggestions: { other: true, comments: false, strings: true },
        inlineSuggest: { enabled: true },
        largeFileOptimizations: true,
      });

      editor.onDidChangeModelContent(event => {
        const model = editor.getModel();
        const tab = openTabs.find((t) => t.model === model);
        if (tab) tab.dirty = true;
        if (model) {
          queueBiomeEdits(model, event);
          scheduleBiomeAnalysis(model);
        }
        updateTabUI();
      });
      editor.onMouseDown(event => {
        const browserEvent = event.event?.browserEvent;
        if (!browserEvent || !(browserEvent.ctrlKey || browserEvent.metaKey) || !event.target?.position) return;
        const model = editor.getModel();
        if (!model) return;
        const position = event.target.position;
        const line = model.getLineContent(position.lineNumber);
        const column = position.column - 1;
        const patterns = [
          /(?:href|src|action|poster|data|cite|manifest|formaction)\s*=\s*["']([^"']+)["']/gi,
          /(?:import|export)\s+(?:[^"'\n]*?\s+from\s+)?["']([^"']+)["']/g,
          /url\(\s*["']?([^"'\)]+)["']?\s*\)/gi,
          /@import\s+["']([^"']+)["']/gi,
          /\[[^\]]*\]\(([^)]+)\)/g,
          /https?:\/\/[^\s"'<>]+/gi
        ];
        let selected = null;
        for (const pattern of patterns) {
          let match;
          while ((match = pattern.exec(line))) {
            const value = match[1] || match[0];
            const start = match.index + (match[0].lastIndexOf(value));
            if (column >= start && column <= start + value.length) { selected = value.trim(); break; }
          }
          if (selected) break;
        }
        if (!selected || /^(?:javascript:|data:|mailto:|tel:|#)/i.test(selected)) return;
        // Resource hints are connection optimizations, not source navigation.
        // Only a stylesheet link is a useful <link href> target for Monaco.
        if (/<link\b/i.test(line)) {
          const rel = (line.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1] || "").toLowerCase().split(/\s+/);
          if (rel.some(value => ["preconnect", "dns-prefetch", "prefetch", "modulepreload", "preload"].includes(value))) return;
          if (!rel.includes("stylesheet")) return;
        }
        try {
          const modelUri = model.uri?.toString?.() || model.uri?.path || "/";
          const current = /^https?:\/\//i.test(modelUri) ? modelUri : new URL(model.uri?.path || "/", location.origin).href;
          let base = current;
          let baseHref = null;
          if (model.getLanguageId?.() === "html") {
            const head = model.getValue().slice(0, 65536);
            const baseMatch = head.match(/<base\b[^>]*?href\s*=\s*(["'])(.*?)\1/i);
            if (baseMatch) {
              baseHref = baseMatch[2];
              base = new URL(baseHref, current).href;
            }
          }
          const isDexxDocument = (() => {
            try {
              const parsed = new URL(current);
              return parsed.origin === location.origin && /^\/(?:dexx|scramjet)\//i.test(parsed.pathname);
            } catch (_) { return false; }
          })();
          const resolution = isDexxDocument ? {
            documentUrl: current,
            baseHref,
            href: selected
          } : null;
          const resolved = resolution ? current : new URL(selected, base).href;
          browserEvent.preventDefault();
          browserEvent.stopPropagation();
          openExternalSource(resolved, resolution).catch(error => setStatus("Could not open source link · " + (error.message || error)));
        } catch (error) {
          setStatus("Invalid source link · " + (error.message || error));
        }
      });
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveActive());
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
        if (window.__n3xnRunActive) window.__n3xnRunActive();
      });
      window.__n3xnEditor = editor;
    }

    // Apply the exact same settings object used for first paint, including UI
    // chrome, caret effects, transitions and per-editor options.
    monacoSettings.applySettings(startupSettings);
    monacoReady = true;
    setMonacoBootState("ready");
    try {
      const pluginState = await loadMonacoPlugins(window.monaco, editor);
      console.info("[n3xn Monaco] Local plugins:", pluginState.loaded, "loaded ·", pluginState.skipped, "skipped");
    } catch (error) {
      console.warn("[n3xn Monaco] Plugin host unavailable; core editor remains active:", error);
    }
    bindEncodingSelector();
    try {
      const intelligenceManifest = await loadIntelligenceManifest();
      console.info("[n3xn Intelligence] Foundation ready:", intelligenceManifest.systemVersion, "· tools:", intelligenceManifest.tools.length);
    } catch (error) {
      console.warn("[n3xn Intelligence] Offline manifest unavailable:", error);
    }
    bindIntelligenceControls();
    biomeInstalledCheckPromise = (async () => {
      try {
        setIntelligenceStatus("Biome · verifying the pinned local package");
        let installed = await isBiomeInstalled();
        if (!installed) {
          setIntelligenceStatus("Biome · installing verified WASM package for offline startup");
          await installBiomeWasm({
            onProgress: progress => {
              const message = progress.message || progress.phase || "preparing Biome";
              setIntelligenceStatus(message);
              const percent = progress.phase === "complete" || progress.phase === "already-installed" || progress.phase === "cache-recovered" ? 100 : null;
              setEditorProgress("loading", message, percent);
            }
          });
          installed = await isBiomeInstalled();
        }
        if (!installed) throw new Error("Biome package installation did not pass local integrity verification");
        biomeInstalled = true;
        updateIntelligenceTool("biome", { status: "ready" });
        setIntelligenceStatus("Biome " + BIOME_VERSION + " · initializing local WASM worker");
        await ensureBiomeWorker();
        setEditorProgress("complete", "Biome " + BIOME_VERSION + " · installed, verified and ready offline", 100);
        setIntelligenceStatus("Biome " + BIOME_VERSION + " · fully installed and ready offline");
        for (const tab of openTabs) if (tab.model) scheduleBiomeAnalysis(tab.model, 0);
        return true;
      } catch (error) {
        biomeInstalled = false;
        updateIntelligenceTool("biome", { status: "installable" });
        setEditorProgress("error", "Biome startup · " + (error.message || error), 100);
        setIntelligenceStatus("Biome startup failed · " + (error.message || error) + " · use Install tools to retry");
        console.warn("[n3xn Intelligence] Biome startup install/initialization failed:", error);
        return false;
      }
    })();
    try {
      const cl = await import("./custom-languages.js");
      const log = (msg, cls) => {
        try {
          import("./terminal.js").then((t) => t.print?.(msg, cls || "out")).catch(() => console.info(msg));
        } catch (_) {
          console.info(msg);
        }
      };
      await cl.loadCustomLanguages(window.monaco, { log });
    } catch (err) {
      console.info("[n3xn] No custom language definitions loaded");
    }
    try {
      navigator.serviceWorker?.controller?.postMessage({ type: "WARM_MONACO" });
    } catch (_) {}
    return editor;
  })().catch((e) => {
    monacoLoading = null;
    setMonacoBootState("error", (e?.message || String(e)) + " Your files and the rest of the workspace are still available. Retry when ready.");
    throw e;
  });

  return monacoLoading;
}

function mediaKind(path, mime) {
  const ext = (path || "").split(".").pop()?.toLowerCase() || "";
  const m = (mime || "").toLowerCase();
  if (m.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "svg", "avif", "apng", "tif", "tiff", "jxl"].includes(ext))
    return "image";
  if (m.startsWith("audio/") || ["mp3", "wav", "ogg", "m4a", "aac", "flac"].includes(ext))
    return "audio";
  if (m.startsWith("video/") || ["mp4", "webm", "mov", "mkv", "avi"].includes(ext))
    return "video";
  if (m === "application/pdf" || ext === "pdf") return "pdf";
  return null;
}

function showMediaView(html) {
  const mv = document.getElementById("media-view");
  const mc = document.getElementById("monaco-container");
  if (mc) mc.classList.add("hidden");
  if (mv) {
    mv.classList.remove("hidden");
    mv.innerHTML = html;
  }
  document.getElementById("empty-editor")?.classList.add("hidden");
}

function showTextFallbackView(tab) {
  const mv = document.getElementById("media-view");
  const mc = document.getElementById("monaco-container");
  if (mc) mc.classList.add("hidden");
  if (!mv) return;
  mv.classList.remove("hidden");
  mv.replaceChildren();
  const wrap = document.createElement("section");
  wrap.style.cssText = "display:flex;flex-direction:column;gap:10px;height:100%;min-height:0;padding:12px;box-sizing:border-box";
  const note = document.createElement("div");
  note.textContent = "Offline text editor · Monaco is unavailable. You can still edit this file and use Save.";
  note.style.cssText = "flex:none;color:var(--text-muted,#9aa4b2);font:12px system-ui";
  const area = document.createElement("textarea");
  area.spellcheck = false;
  area.value = tab.fallbackText;
  area.setAttribute("aria-label", "Text file editor");
  area.style.cssText = "flex:1;min-height:240px;width:100%;resize:none;box-sizing:border-box;padding:14px;border:1px solid var(--border,#334155);border-radius:8px;background:var(--editor-bg,#080b12);color:var(--text,#e8edf5);font:13px/1.55 ui-monospace,monospace;tab-size:2;white-space:pre;overflow:auto";
  area.addEventListener("input", () => { tab.fallbackText = area.value; tab.dirty = true; updateTabUI(); });
  wrap.append(note, area);
  mv.append(wrap);
  document.getElementById("empty-editor")?.classList.add("hidden");
}
function showMonacoView() {
  const mv = document.getElementById("media-view");
  const mc = document.getElementById("monaco-container");
  if (mv) {
    mv.querySelectorAll("[data-blob-url]").forEach((el) => {
      try {
        URL.revokeObjectURL(el.getAttribute("data-blob-url"));
      } catch {}
    });
    mv.classList.add("hidden");
    mv.innerHTML = "";
  }
  if (mc) mc.classList.remove("hidden");
}

function revokeTabBlob(tab) {
  if (tab?.blobUrl) {
    try {
      URL.revokeObjectURL(tab.blobUrl);
    } catch {}
    tab.blobUrl = null;
  }
}


/** Huge-file Monaco profile — auto when size exceeds thresholds; user can override via window.__n3xnEditorPerfOverride */
export function applySizeAwareEditorOptions(sizeBytes, force) {
  if (!editor || !window.monaco) return;
  const override = window.__n3xnEditorPerfOverride; // { wordWrap, minimap, language, ... } or null
  const MB = 1024 * 1024;
  let opts = {};
  if (force === "full") {
    opts = { wordWrap: "on", minimap: { enabled: true }, renderValidationDecorations: "on" };
  } else if (sizeBytes > 70 * MB || force === "text") {
    opts = {
      wordWrap: "off",
      minimap: { enabled: false },
      renderValidationDecorations: "off",
      folding: false,
      links: false,
      colorDecorators: false,
      occurrencesHighlight: false,
      renderLineHighlight: "none",
      quickSuggestions: false,
      parameterHints: { enabled: false },
      suggestOnTriggerCharacters: false,
      largeFileOptimizations: true,
      stopRenderingLineAfter: 5000,
    };
  } else if (sizeBytes > 5 * MB) {
    opts = {
      wordWrap: "off",
      minimap: { enabled: false },
      folding: false,
      renderValidationDecorations: "off",
      largeFileOptimizations: true,
    };
  } else if (sizeBytes > 1 * MB) {
    opts = { minimap: { enabled: false }, largeFileOptimizations: true };
  }
  if (override && typeof override === "object") opts = { ...opts, ...override };
  editor.updateOptions(opts);
  return opts;
}

export async function openFile(path) {
  // Already open?
  let tab = openTabs.find((t) => t.path === path);
  if (tab) {
    switchTo(path);
    setEditingMode(true);
    return;
  }

  const file = await fs.readFile(path);
  if (!file) throw new Error("Cannot open file");

  const bytes = file.content instanceof Uint8Array ? file.content : new Uint8Array(file.content || 0);
  const detectedEncoding = detectTextEncoding(bytes, file.encoding);
  const mime = file.mime || "application/octet-stream";
  const kind = mediaKind(path, mime) || (!isProbablyText(bytes) ? "binary" : null);

  if (kind) {
    // Binary media — never decode as text / never put in Monaco
    const blob = new Blob([bytes], { type: mime });
    const blobUrl = URL.createObjectURL(blob);
    tab = {
      path,
      model: null,
      media: true,
      kind,
      mime,
      size: file.size || bytes.byteLength,
      blobUrl,
      hexPreview: kind === "binary" ? Array.from(bytes.subarray(0, 512), (b) => b.toString(16).padStart(2, "0")).join(" ").match(/.{1,47}/g)?.join("\n") || "" : "",
      dirty: false,
      viewState: null,
    };
    openTabs.push(tab);
    switchTo(path);
    updateTabUI();
    setEditingMode(true);
    return;
  }

  // Text files → Monaco. Media previews do not depend on Monaco and remain
  // available even while the offline editor package is being installed.
  if (!monacoReady) {
    try {
      await initEditor();
    } catch (error) {
      // Monaco must not be a hard dependency for opening a local text file.
      tab = {
        path, model: null, media: false, fallback: true,
        fallbackText: decodeText(bytes, detectedEncoding.encoding),
        dirty: false, viewState: null, language: "plaintext",
        encoding: detectedEncoding.encoding, bom: detectedEncoding.bom,
        mime, originalBytes: bytes.slice()
      };
      openTabs.push(tab);
      switchTo(path);
      updateTabUI();
      setEditingMode(true);
      setStatus("Opened in offline text mode · Monaco unavailable: " + (error?.message || error));
      console.warn("[n3xn Monaco] Text fallback opened:", path, error);
      return;
    }
  }
  if (!monacoReady || !editor || !window.monaco?.editor) {
    throw new Error("The local editor runtime did not finish initializing. Check the n3xn Monaco offline cache and retry.");
  }
  const text = decodeText(bytes, detectedEncoding.encoding);
  const lang = detectLanguage(path);
  // Never block opening a file on an optional language tokenizer. Monaco's
  // AMD loader can report a syntax error globally (without rejecting its
  // require() callback) when a proxy/CDN returns an HTML fallback as html.js.
  // Create and attach the model immediately; registering the Monarch provider
  // afterward re-tokenizes the already-open model.
  const tokenizerLoad = ensureMonacoLanguageDefinition(lang).catch(error => {
    console.warn("[n3xn Monaco] Tokenizer load failed for", lang, "at", path, error);
    setStatus("Opened " + path + " · syntax highlighting unavailable for " + lang);
  });
  const knownLanguage = window.monaco.languages.getLanguages().some(item => item.id === lang);
  const resolvedLanguage = knownLanguage ? lang : "plaintext";
  const model = monaco.editor.createModel(text, resolvedLanguage);
  try {
    monaco.editor.setModelLanguage(model, resolvedLanguage);
  } catch (error) {
    console.warn("[n3xn Monaco] Could not apply language", resolvedLanguage, "to", path, error);
  }
  console.info("[n3xn Monaco] Opened", path, "as", resolvedLanguage);
  // Keep the promise observed without delaying the UI or producing an
  // unhandled rejection if an AMD module fails to load.
  void tokenizerLoad;
  // Register this Monaco model with the new diagnostics/language tooling
  // lifecycle. Existing Monaco JS/TS services remain untouched.
  attachModel(model, { path, language: lang });
  tab = { path, model, media: false, dirty: false, viewState: null, language: lang, encoding: detectedEncoding.encoding, bom: detectedEncoding.bom, mime, originalBytes: bytes.slice() };
  openTabs.push(tab);
  switchTo(path);
  updateTabUI();
  document.getElementById("empty-editor").classList.add("hidden");
  showMonacoView();
  setEditingMode(true);

  requestAnimationFrame(() => {
    if (editor) editor.layout();
  });
}

function setEditingMode(on) {
  const layout = document.getElementById("main-layout");
  if (!layout) return;
  if (on) {
    layout.classList.remove("explorer-mode");
    layout.classList.add("editing-mode");
  } else {
    layout.classList.remove("editing-mode");
    layout.classList.add("explorer-mode");
  }
  // Let Monaco resize after layout change
  requestAnimationFrame(() => {
    if (editor) editor.layout();
  });
}

function escapeHtml(value) { return String(value).replace(/[&<>"\']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "\'": "&#39;" }[ch])); }

function renderMediaTab(tab) {
  const name = tab.path.split("/").pop();
  const safeName = escapeHtml(name);
  const size = tab.size ? `${(tab.size / 1024).toFixed(1)} KB` : "";
  const url = tab.blobUrl;
  let body = "";
  if (tab.kind === "image") {
    const extension = tab.path.split(".").pop()?.toLowerCase();
    if (["tif", "tiff", "jxl"].includes(extension)) body = `<div class="mv-binary"><p>Native browser preview is not available for this image format. Open it in JS Paint to edit it.</p></div>`;
    else body = `<img src="${url}" data-blob-url="${url}" alt="${safeName}" class="mv-image" />`;
  } else if (tab.kind === "audio") {
    body = `<audio src="${url}" data-blob-url="${url}" controls class="mv-audio"></audio>`;
  } else if (tab.kind === "video") {
    body = `<video src="${url}" data-blob-url="${url}" controls class="mv-video"></video>`;
  } else if (tab.kind === "pdf") {
    body = `<iframe src="${url}" data-blob-url="${url}" class="mv-pdf" title="${safeName}"></iframe>`;
  } else if (tab.kind === "binary") {
    body = `<div class="mv-binary"><p>This file is binary and is not safe to decode as source text.</p><pre>${escapeHtml(tab.hexPreview || "")}</pre></div>`;
  }
  showMediaView(`
    <div class="mv-wrap">
      <div class="mv-meta">
        <strong>${safeName}</strong>
        <span>${escapeHtml(tab.mime || tab.kind)} · ${size}</span>
        <a class="btn small" href="${url}" download="${safeName}" rel="noopener">Download</a>
        <button type="button" class="btn small" id="mv-open-media-ed">Media editor</button>
      </div>
      <div class="mv-body">${body}</div>
    </div>
  `);
  const btn = document.getElementById("mv-open-media-ed");
  if (btn && tab.kind === "image") {
    btn.onclick = () => {
      if (window.openMediaEditor) window.openMediaEditor(tab.path);
    };
  } else if (btn) {
    btn.remove();
  }
}

function switchTo(path) {
  if (activePath && editor) {
    const prev = openTabs.find((t) => t.path === activePath);
    if (prev && prev.model) prev.viewState = editor.saveViewState();
  }
  activePath = path;
  window.__n3xnActivePath = path;
  const tab = openTabs.find((t) => t.path === path);
  if (editor) editor.updateOptions({ readOnly: !tab || tab.media || !tab.model || !!tab.readOnly });
  if (tab) {
    if (tab.fallback) {
      if (editor) editor.setModel(null);
      showTextFallbackView(tab);
    } else if (tab.media) {
      if (editor) editor.setModel(null);
      renderMediaTab(tab);
    } else {
      showMonacoView();
      if (tab.model && editor) {
        editor.setModel(tab.model);
        if (tab.viewState) editor.restoreViewState(tab.viewState);
        editor.focus();
      }
      requestAnimationFrame(() => { if (editor) editor.layout(); });
    }
  }
  updateTabUI();
  // Suggest run mode based on extension
  const encodingSelect = document.getElementById("editor-encoding");
  if (encodingSelect) {
    encodingSelect.hidden = !!tab?.media;
    if (!tab?.media) encodingSelect.value = tab?.encoding || "utf-8";
  }
  const sel = document.getElementById("run-mode");
  if (sel && path) {
    const ext = path.split(".").pop()?.toLowerCase();
    const map = {
      html: "html-window", htm: "html-window",
      js: "js", mjs: "js", cjs: "js",
      py: "python",
      "n3-site": "n3-site",
      png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", svg: "image",
      mp3: "blob-open", wav: "blob-open", ogg: "blob-open",
      mp4: "blob-open", webm: "blob-open", mov: "blob-open",
      md: "markdown", markdown: "markdown",
      json: "json",
      css: "css", scss: "css", less: "css",
    };
    if (map[ext]) sel.value = map[ext];
    else sel.value = "auto";
  }
  // Per-file / global Monaco settings
  if (!tab?.media && path) {
    import("./monaco-settings.js")
      .then((ms) => ms.applyForOpenFile(path))
      .catch(() => {});
  }
}

export async function saveActive() {
  if (!activePath) return;
  const tab = openTabs.find((t) => t.path === activePath);
  if (!tab) return;
  if (tab.external) {
    setStatus("External source is read-only · use Save As or copy it into the VFS to edit a local copy.");
    return;
  }
  if (tab.fallback) {
    const bytes = encodeText(tab.fallbackText, tab.encoding || "utf-8", !!tab.bom);
    await fs.writeFile(activePath, bytes, { mime: tab.mime || "text/plain", encoding: tab.encoding || "utf-8", bom: !!tab.bom });
    tab.originalBytes = bytes.slice();
    tab.dirty = false;
    updateTabUI();
    setStatus("Saved " + activePath + " (offline text mode)");
    return;
  }
  // Media tabs are binary — do not save Monaco text over them
  if (tab.media || !tab.model) {
    setStatus("Media file — use Media editor / export to modify");
    return;
  }
  const content = tab.model.getValue();
  const bytes = encodeText(content, tab.encoding || "utf-8", !!tab.bom);
  await fs.writeFile(activePath, bytes, { mime: tab.mime || "text/plain", encoding: tab.encoding || "utf-8", bom: !!tab.bom });
  tab.originalBytes = bytes.slice();
  tab.dirty = false;
  updateTabUI();
  setStatus(`Saved ${activePath}`);
}

export async function closeTab(path) {
  const idx = openTabs.findIndex((t) => t.path === path);
  if (idx === -1) return;
  const tab = openTabs[idx];
  if (tab.dirty && !(await modal.confirm(`${path} has unsaved changes. Close anyway?`, { title: "Unsaved changes", danger: true, okText: "Close without saving" }))) return;
  if (tab.model) { detachModel(tab.model); tab.model.dispose(); }
  revokeTabBlob(tab);
  openTabs.splice(idx, 1);
  if (activePath === path) {
    activePath = openTabs.length ? openTabs[Math.max(0, idx - 1)].path : null;
    if (activePath) {
      switchTo(activePath);
    } else {
      if (editor) {
        editor.setModel(null);
        editor.updateOptions({ readOnly: true });
      }
      window.__n3xnActivePath = null;
      showMonacoView();
      document.getElementById("empty-editor")?.classList.remove("hidden");
      setEditingMode(false);
      if (window.__n3xnHidePreview) window.__n3xnHidePreview();
    }
  }
  updateTabUI();
}

export function hasOpenTabs() {
  return openTabs.length > 0;
}

export function getOpenEditors() {
  return openTabs.map(tab => ({ path: tab.path, name: tab.path.split("/").pop(), dirty: !!tab.dirty, activePath }));
}
function updateTabUI() {
  const container = document.getElementById("editor-tabs");
  container.innerHTML = "";
  openTabs.forEach((t) => {
    const el = document.createElement("div");
    el.className = "tab" + (t.path === activePath ? " active" : "");
    el.innerHTML = `<span>${t.path.split("/").pop()}${t.dirty ? " •" : ""}</span><span class="close">×</span>`;
    el.querySelector("span").onclick = () => switchTo(t.path);
    el.querySelector(".close").onclick = async (e) => {
      e.stopPropagation();
      closeTab(t.path);
    };
    container.appendChild(el);
  });
  window.dispatchEvent(new CustomEvent("n3xn-editors-changed"));
}

function detectLanguage(path) {
  const base = (path || "").split("/").pop() || "";
  const lower = base.toLowerCase();
  // Custom Monarch langs from n3xn-lang-highlights.js (sync map filled at init)
  try {
    // dynamic import cache on window set by custom-languages
    const getter = window.__n3xnGetCustomLangId;
    if (typeof getter === "function") {
      const cid = getter(path);
      if (cid) return cid;
    }
  } catch (_) {}
  // multi-dot extensions
  if (lower.endsWith(".n3-site") || lower.endsWith(".n3site")) return "html";
  if (lower.endsWith(".d.ts")) return "typescript";
  // built-in nmath/nexc before plaintext fallback (custom loader also registers these)
  if (lower.endsWith(".nmath")) return "nmath";
  if (lower.endsWith(".nexc")) return "nexc";
  try {
    const builtin = window.__n3xnResolveBuiltinLanguage?.(path);
    if (builtin) return builtin;
  } catch (_) {}
  try {
    const detected = detectIntelligenceLanguage(path);
    if (detected?.language && detected.language !== "plaintext") return detected.language;
  } catch (_) {}
  const ext = lower.includes(".") ? lower.split(".").pop() : "";
  const map = {
    js: "javascript",
    mjs: "javascript",
    cjs: "javascript",
    ts: "typescript",
    tsx: "typescript",
    jsx: "javascript",
    json: "json",
    html: "html",
    htm: "html",
    xhtml: "html",
    css: "css",
    scss: "scss",
    less: "less",
    md: "markdown",
    markdown: "markdown",
    py: "python",
    pyw: "python",
    n3site: "html",
    sh: "shell",
    bash: "shell",
    zsh: "shell",
    fish: "shell",
    c: "c",
    h: "c",
    cpp: "cpp",
    cc: "cpp",
    cxx: "cpp",
    hpp: "cpp",
    hh: "cpp",
    java: "java",
    go: "go",
    rs: "rust",
    rb: "ruby",
    php: "php",
    sql: "sql",
    xml: "xml",
    svg: "xml",
    yaml: "yaml",
    yml: "yaml",
    toml: "ini",
    ini: "ini",
    conf: "ini",
    env: "ini",
    txt: "plaintext",
    log: "plaintext",
    // Monaco basic-languages (need corresponding language id)
    lua: "lua",
    luau: "lua",
    rsx: "rust",
    kt: "kotlin",
    kts: "kotlin",
    swift: "swift",
    r: "r",
    R: "r",
    scala: "scala",
    sc: "scala",
    cs: "csharp",
    fs: "fsharp",
    fsx: "fsharp",
    vb: "vb",
    pl: "perl",
    pm: "perl",
    coffee: "coffeescript",
    litcoffee: "coffeescript",
    clj: "clojure",
    cljs: "clojure",
    ex: "elixir",
    exs: "elixir",
    dart: "dart",
    graphql: "graphql",
    gql: "graphql",
    proto: "protobuf",
    tf: "hcl",
    hcl: "hcl",
    sol: "sol",
    wgsl: "wgsl",
    dockerfile: "dockerfile",
    makefile: "plaintext",
    mk: "plaintext",
    cmake: "plaintext",
    nmath: "nmath",
    bf: "plaintext",
    b: "plaintext",
    scm: "scheme",
    ss: "scheme",
    lisp: "scheme",
    nexc: "nexc",
    vue: "html",
    svelte: "html",
    astro: "html",
  };
  if (lower === "dockerfile" || lower.startsWith("dockerfile.")) return "dockerfile";
  if (lower === "makefile" || lower === "gnumakefile") return "plaintext";
  return map[ext] || "plaintext";
}

export function getEditor() {
  return editor;
}

export function setEditorOption(key, value) {
  if (editor) editor.updateOptions({ [key]: value });
}

export function setTheme(themeName) {
  if (monacoReady) monaco.editor.setTheme(themeName);
}

function setStatus(msg) {
  const el = document.getElementById("status-msg");
  if (el) el.textContent = msg;
}

function requestWispSource(url, resolution = null) {
  return new Promise((resolve, reject) => {
    const controller = navigator.serviceWorker?.controller;
    if (!controller) return reject(new Error("The n3xn service worker is not controlling this page yet."));
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      try { channel.port1.close(); } catch (_) {}
      reject(new Error("Wisp source request timed out."));
    }, 30000);
    channel.port1.onmessage = event => {
      clearTimeout(timer);
      const result = event.data || {};
      try { channel.port1.close(); } catch (_) {}
      if (!result.ok) return reject(new Error(result.error || "Wisp source request failed."));
      resolve({ bytes: new Uint8Array(result.bytes), url: result.url || url, mime: result.contentType || "text/plain" });
    };
    controller.postMessage({ type: "N3XN_PROXY_FETCH_SOURCE", url, ...(resolution || {}) }, [channel.port2]);
  });
}

async function openExternalSource(url, resolution = null) {
  const target = new URL(url);
  if (!["http:","https:"].includes(target.protocol)) throw new Error("Only HTTP(S) source links can be opened.");
  if (target.origin === location.origin && !/^\/(?:dexx|scramjet)\//i.test(target.pathname)) {
    const localPath = decodeURIComponent(target.pathname);
    await openFile(localPath);
    return;
  }
  const proxy = window.n3xnOfflineProxy || window.n3xn?.proxy;
  if (!proxy?.initialize) throw new Error("Dexx/Wisp source transport is unavailable.");
  await proxy.initialize();
  const result = await requestWispSource(target.href, resolution);
  const finalUrl = result.url || target.href;
  await openMemoryFile(finalUrl, result.bytes, result.mime);
  setStatus("Opened external source via Wisp · " + finalUrl);
}

/** Open bytes in Monaco without requiring a VFS path write */
export async function openMemoryFile(path, bytes, mime) {
  await initEditor();
  const text =
    typeof bytes === "string"
      ? bytes
      : new TextDecoder().decode(bytes);
  window.__n3xnActivePath = path;
  if (editor) {
    let languagePath = path;
    try { if (/^https?:\/\//i.test(path)) languagePath = new URL(path).pathname; } catch (_) {}
    const detected = detectLanguage(languagePath);
    const lang = detected !== "plaintext" ? detected : ((mime || "").toLowerCase().includes("json") ? "json" : detected);
    try { await ensureMonacoLanguageDefinition(lang); }
    catch (error) { console.warn("[n3xn Monaco] Tokenizer load failed for memory file", path, error); }
    const knownLanguage = window.monaco.languages.getLanguages().some(item => item.id === lang);
    const existing = openTabs.find(tab => tab.path === path);
    if (existing) {
      switchTo(path);
      return path;
    }
    const modelUri = /^https?:\/\//i.test(path) ? monaco.Uri.parse(path) : undefined;
    const model = monaco.editor.createModel(text, knownLanguage ? lang : "plaintext", modelUri);
    attachModel(model, { path, language: lang });
    const tab = { path, model, media: false, dirty: false, viewState: null, language: lang, encoding: "utf-8", bom: false, mime: mime || "text/plain", originalBytes: typeof bytes === "string" ? new TextEncoder().encode(bytes) : new Uint8Array(bytes), external: /^https?:\/\//i.test(path), readOnly: /^https?:\/\//i.test(path) };
    openTabs.push(tab);
    switchTo(path);
    updateTabUI();
    editor.updateOptions({ readOnly: !!tab.readOnly });
    try {
      const size = typeof text === "string" ? new TextEncoder().encode(text).length : 0;
      applySizeAwareEditorOptions(size);
      if (size > 70 * 1024 * 1024) {
        monaco.editor.setModelLanguage(model, "plaintext");
      }
    } catch (_) {}
    console.info("[n3xn Monaco] Opened memory file", path, "as", model.getLanguageId());
  }
  try {
    document.getElementById("current-path").textContent = path;
    document.getElementById("empty-editor")?.classList.add("hidden");
    showMonacoView();
    setEditingMode(true);
  } catch {}
  return path;
}

if (typeof window !== "undefined") {
  window.__n3xnOpenMemoryFile = openMemoryFile;
}
