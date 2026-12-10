import * as proxy from "../js/offline-proxy.js";

const $ = (id) => document.getElementById(id);
const tabs = [];
let activeId = null;
let nextId = 1;
let initialized = false;
const WISP_KEY = "n3xn_dexx_wisp";
const LEGACY_WISP_KEY = "n3xn_scramjet_wisp";
function readSavedWisp() { const saved = localStorage.getItem(WISP_KEY) || localStorage.getItem(LEGACY_WISP_KEY) || ""; if (saved && !localStorage.getItem(WISP_KEY)) localStorage.setItem(WISP_KEY, saved); return saved; }
const WISPS = proxy.getWispPool();
function populateWispOptions(saved) {
  const select = $("wisp-select");
  select.replaceChildren();
  const auto = document.createElement("option");
  auto.value = "auto";
  auto.textContent = "Auto — fastest working relay";
  select.append(auto);
  for (const url of WISPS) {
    const option = document.createElement("option");
    option.value = url;
    try {
      const parsed = new URL(url);
      option.textContent = parsed.hostname + (parsed.pathname !== "/" ? parsed.pathname : "");
    } catch (_) { option.textContent = url; }
    select.append(option);
  }
  const custom = document.createElement("option");
  custom.value = "custom"; custom.textContent = "Custom…";
  select.append(custom);
  if (saved && WISPS.includes(saved)) select.value = saved;
  else if (saved) {
    select.value = "custom";
    $("wisp-custom").value = saved;
    $("wisp-custom").hidden = false;
  } else select.value = "auto";
}

function status(message, state = "loading") {
  $("status-text").textContent = message;
  const pill = $("engine-status");
  pill.className = "status " + state;
  pill.lastChild && (pill.lastChild.textContent = message);
  $("active-wisp").textContent = "Wisp: " + (proxy.getStatus().wisp || "—");
}
function normalizeInput(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^(https?|vfs|n3xn|file):\/\//i.test(raw)) return raw;
  if (raw.startsWith("~/")) return "vfs:///" + raw.slice(2);
  if (raw.startsWith("/")) return "vfs://" + raw;
  if (/^localhost(?::\d+)?(?:\/|$)/i.test(raw) || /^[\w.-]+\.[a-z]{2,}(?::\d+)?(?:\/|$)/i.test(raw)) return "https://" + raw;
  return "https://www.google.com/search?q=" + encodeURIComponent(raw);
}
function vfsUrl(value) {
  const isFile = /^file:\/\//i.test(value);
  if (!isFile && !/^(vfs|n3xn):\/\//i.test(value)) return null;
  const parsed = new URL(value);
  let path = isFile
    ? (parsed.pathname || "/")
    : (parsed.host ? "/" + parsed.host : "") + parsed.pathname;
  if (isFile && parsed.host && parsed.host !== "localhost") path = "/" + parsed.host + path;
  path = decodeURIComponent(path || "/").replace(/\\/g, "/");
  const parts = path.split("/").filter(Boolean);
  if (parts.some((part) => part === "." || part === "..")) throw new Error("VFS paths cannot traverse outside the virtual root.");
  return location.origin + "/__n3xn__/vfs/" + parts.map(encodeURIComponent).join("/") + parsed.search + parsed.hash;
}
function activeTab() { return tabs.find((tab) => tab.id === activeId) || null; }
function faviconForTab(tab) {
  try {
    const url = new URL(tab.url || "");
    if (!/^https?:$/.test(url.protocol)) return "";
    return "https://www.google.com/s2/favicons?domain=" + encodeURIComponent(url.hostname) + "&sz=32";
  } catch (_) { return ""; }
}
function renderTabs() {
  const host = $("tabs");
  host.replaceChildren();
  for (const tab of tabs) {
    const el = document.createElement("div");
    el.className = "tab" + (tab.id === activeId ? " active" : "");
    el.setAttribute("role", "tab");
    el.setAttribute("aria-selected", String(tab.id === activeId));
    el.setAttribute("tabindex", tab.id === activeId ? "0" : "-1");
    const faviconUrl = faviconForTab(tab);
    if (faviconUrl) {
      const favicon = document.createElement("img");
      favicon.className = "tab-favicon";
      favicon.alt = "";
      favicon.loading = "lazy";
      favicon.src = faviconUrl;
      favicon.onerror = () => { favicon.replaceWith(makeTabPlaceholder()); };
      el.append(favicon);
    } else {
      el.append(makeTabPlaceholder());
    }
    const label = document.createElement("span");
    label.className = "tab-title";
    label.textContent = tab.title || tab.url || "New tab";
    label.title = tab.url || "New tab";
    el.append(label);
    const close = document.createElement("button");
    close.className = "tab-close";
    close.type = "button"; close.textContent = "×"; close.title = "Close tab";
    close.setAttribute("aria-label", "Close " + (tab.title || "tab"));
    close.addEventListener("click", (event) => { event.stopPropagation(); closeTab(tab.id); });
    el.append(close);
    el.addEventListener("click", () => switchTab(tab.id));
    host.append(el);
  }
}
function makeTabPlaceholder() {
  const icon = document.createElement("span");
  icon.className = "tab-favicon-placeholder";
  icon.textContent = "◉";
  icon.setAttribute("aria-hidden", "true");
  return icon;
}
function updateControls() {
  const tab = activeTab();
  $("address").value = tab?.url || "";
  $("back").disabled = !tab || tab.historyIndex <= 0;
  $("forward").disabled = !tab || tab.historyIndex >= tab.history.length - 1;
  $("active-wisp").textContent = "Wisp: " + (proxy.getStatus().wisp || "—");
}
function switchTab(id) {
  activeId = id;
  const active = tabs.find((tab) => tab.id === id) || null;
  for (const tab of tabs) tab.frame.frame.hidden = tab.id !== id || !tab.url;
  // An empty tab is the browser's new-tab/home screen, not a blank iframe.
  $("welcome").hidden = !!active?.url;
  renderTabs(); updateControls();
}
async function newTab(url = "") {
  const id = nextId++;
  const frame = await proxy.createFrame($("viewport"), "", { title: "n3xn browser tab" });
  frame.frame.classList.add("browser-frame");
  frame.frame.hidden = true;
  // The root SW injects Eruda into every proxied HTML response. This load
  // hook is a same-origin safety net for cached/edge cases where HTML
  // rewriting is skipped; it never reaches outside the current tab.
  frame.frame.addEventListener("load", () => {
    try {
      const doc = frame.frame.contentDocument;
      if (!doc || !doc.documentElement || doc.querySelector('script[data-n3xn-runtime-devtools="1"]')) return;
      const script = doc.createElement("script");
      script.src = new URL("/js/penguin-eruda.js", location.origin).href;
      script.dataset.n3xnRuntimeDevtools = "1";
      script.dataset.n3xnAssetBase = location.origin + "/";
      const nonce = doc.querySelector("script[nonce]")?.nonce;
      if (nonce) script.nonce = nonce;
      (doc.head || doc.documentElement).appendChild(script);
      console.info("[Dexx Proxy] Eruda bootstrap attached to tab", id);
    } catch (error) {
      console.debug("[Dexx Proxy] tab Eruda fallback unavailable", id, error);
    }
  });
  const tab = { id, frame, url: "", title: "New tab", history: [], historyIndex: -1, localUrl: false };
  tabs.push(tab);
  switchTab(id);
  if (url) await navigate(tab, url);
  return tab;
}
async function navigate(tab, input, { replace = false, history = true } = {}) {
  if (!tab) return;
  const url = normalizeInput(input);
  if (!url) return;
  status("Navigating…");
  try {
    const local = vfsUrl(url);
    if (local) {
      tab.localUrl = true;
      tab.frame.frame.src = local;
    } else {
      tab.localUrl = false;
      const preferredWisp = readSavedWisp();
      if (preferredWisp) await proxy.setWisp(preferredWisp);
      tab.frame.go(url);
    }
    tab.url = url;
    tab.title = url;
    if (history) {
      if (replace && tab.historyIndex >= 0) tab.history[tab.historyIndex] = url;
      else {
        tab.history = tab.history.slice(0, tab.historyIndex + 1);
        tab.history.push(url);
        tab.historyIndex = tab.history.length - 1;
      }
    }
    switchTab(tab.id);
    status("Loading " + url, "ready");
  } catch (error) {
    status(error.message || String(error), "failed");
    console.error("[Dexx Proxy Browser] navigation failed:", error);
  }
}
function closeTab(id) {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return;
  const [tab] = tabs.splice(index, 1);
  try { tab.frame.frame.remove(); } catch (_) {}
  if (!tabs.length) { activeId = null; $("welcome").hidden = false; newTab().catch(console.error); }
  else if (activeId === id) switchTab(tabs[Math.max(0, index - 1)].id);
  renderTabs(); updateControls();
}
function goHistory(direction) {
  const tab = activeTab();
  if (!tab) return;
  const index = tab.historyIndex + direction;
  if (index < 0 || index >= tab.history.length) return;
  tab.historyIndex = index;
  navigate(tab, tab.history[index], { history: false });
  updateControls();
}
function reload() {
  const tab = activeTab();
  if (!tab) return;
  if (tab.localUrl) tab.frame.frame.contentWindow?.location.reload();
  else tab.frame.frame.contentWindow?.location.reload();
}
function showHome() {
  const tab = activeTab();
  if (!tab) return;
  tab.url = ""; tab.title = "New tab"; tab.history = []; tab.historyIndex = -1;
  tab.frame.frame.src = "about:blank";
  $("welcome").hidden = false;
  updateControls(); renderTabs(); status("New tab", "ready");
}
function setupEruda() {
  if (!window.eruda) { console.warn("[Dexx Proxy] Local Eruda bundle missing"); return; }
  try {
    window.eruda.init({ tool: ["console","elements","network","resources","sources","info","snippets"], useShadowDom: true, autoScale: true, defaults: { theme: "AMOLED", displaySize: 46, transparency: .88 } });
    const root = window.eruda._$el?.get?.(0);
    const styleRoot = root?.shadowRoot || root;
    if (styleRoot && !styleRoot.querySelector("[data-n3xn-eruda-theme]")) {
      const link = document.createElement("link");
      link.rel = "stylesheet"; link.href = "../eruda/n3xn-eruda.css"; link.dataset.n3xnErudaTheme = "1";
      styleRoot.appendChild(link);
    }
  } catch (error) { console.error("[Dexx Proxy] Eruda init failed:", error); }
}
async function boot() {
  setupEruda();
  $("devtools").addEventListener("click", () => window.eruda?.show?.());
  $("address-form").addEventListener("submit", (event) => { event.preventDefault(); navigate(activeTab(), $("address").value); });
  $("new-tab").addEventListener("click", () => newTab().catch(console.error));
  $("back").addEventListener("click", () => goHistory(-1));
  $("forward").addEventListener("click", () => goHistory(1));
  $("reload").addEventListener("click", reload);
  $("home").addEventListener("click", showHome);
  document.querySelectorAll("[data-url]").forEach((button) => button.addEventListener("click", () => navigate(activeTab(), button.dataset.url)));
  const savedWisp = readSavedWisp() || "";
  populateWispOptions(savedWisp);
  const shuffleToggle = $("url-shuffle");
  if (shuffleToggle) {
    shuffleToggle.checked = proxy.isUrlShuffleEnabled();
    shuffleToggle.addEventListener("change", () => {
      proxy.setUrlShuffleEnabled(shuffleToggle.checked);
      status(shuffleToggle.checked ? "Proxy URL shuffling enabled" : "Proxy URL shuffling disabled", "ready");
    });
  }
  $("wisp-select").addEventListener("change", () => { $("wisp-custom").hidden = $("wisp-select").value !== "custom"; });
  $("apply-wisp").addEventListener("click", async (event) => {
    event.preventDefault();
    const value = $("wisp-select").value === "custom" ? $("wisp-custom").value.trim() : $("wisp-select").value;
    if (!/^wss?:\/\//i.test(value)) { status("Wisp must be a ws:// or wss:// URL", "failed"); return; }
    try {
      status("Testing Wisp tunnel end-to-end…");
      const selected = value === "auto" ? await proxy.selectWorkingWisp() : await proxy.selectWorkingWisp(value, { strict: true });
      localStorage.setItem(WISP_KEY, selected); localStorage.removeItem(LEGACY_WISP_KEY);
      $("settings").close();
      status("Verified tunnel: " + selected, "ready");
    } catch (error) { status(error.message || String(error), "failed"); console.error(error); }
  });
  $("active-wisp").addEventListener("click", () => $("settings").showModal());
  try {
    status("Initializing Dexx Proxy…");
    const preferredWisp = readSavedWisp();
    await proxy.initialize(preferredWisp ? { wisp: preferredWisp } : {});
    initialized = true;
    status("Dexx Proxy ready", "ready");
    await newTab();
    window.n3xnProxyBrowser = { tabs, navigate: (url) => navigate(activeTab(), url), newTab, getStatus: proxy.getStatus };
    window.n3xn = window.n3xn || {};
    window.n3xn.proxyBrowser = window.n3xnProxyBrowser;
  } catch (error) {
    status("Backend failed: " + (error.message || error), "failed");
    console.error("[Dexx Proxy] startup failed:", error);
    $("welcome").hidden = false;
    const p = $("welcome").querySelector(".sub");
    if (p) p.textContent = "Dexx Proxy could not start: " + (error.message || error) + " · Open n3xn Eruda for details.";
  }
}
boot();
