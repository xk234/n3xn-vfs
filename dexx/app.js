import * as proxy from "../js/offline-proxy.js?v=popout-shuffle-2";
import { buildBrowserView } from "./browser-view.js?v=yuki-browser-4";
import { initWindowControls } from "./window-controls.js?v=dexx-window-controls-17";
import { createSettingsController, readSavedWisp } from "./modules/settings.js?v=dexx-browser-13";
import { toggleEruda } from "../js/eruda.js?v=dexx-eruda-2";
import { initSettingsExtras } from "./settings-page.js?v=dexx-browser-12";
import { CLOAK_PRESETS, enrichPreset } from "../js/cloak-presets.js";
import { encodeDexxFile, decodeDexxFile, downloadDexxFile } from "./data-format.js?v=dexx-file-1";

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "n3xn_dexx_browser_state_v1";
const MAX_TABS = 20;
const MAX_HISTORY = 300;
const QUICK_PINS_KEY = "n3xn_dexx_quick_pins_v1";
const DEFAULT_QUICK_PINS = [{id:"tiktok",title:"TikTok",url:"https://www.tiktok.com/",description:"Short videos",favicon:"https://www.tiktok.com/favicon.ico",userScript:"",userScriptEnabled:false}];
const popoutTarget = new URLSearchParams(location.search).get("popoutUrl") || "";
const isPopoutWindow = !!popoutTarget;
const tabs = [];
let activeId = null;
let nextId = 1;
let bookmarks = [];
let quickPins = [];
let editingBookmarkId = null;
let editingPinId = null;
let closedTabs = [];
let saveTimer = null;
let windowControls = null;
let yukiBrowserView = null;
let yukiSplitEnabled = false;
let yukiSplitTabId = null;
const yukiForwardedDocuments = new WeakSet();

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
  if (/^dexx:\/\/(?:newtab|settings|bookmarks)\/?$/i.test(raw)) return raw.toLowerCase().replace(/\/$/,"");
  if (/^(https?|vfs|n3xn|file):\/\//i.test(raw) || /^data:/i.test(raw)) return raw;
  if (raw.startsWith("~/")) return "vfs:///" + raw.slice(2);
  if (raw.startsWith("/")) return "vfs://" + raw;
  // Treat host-like input as HTTPS; ordinary words/sentences remain Google searches.
  if (/^(?:localhost|(?:\d{1,3}\.){3}\d{1,3}|\[[0-9a-f:]+\]|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(?::\d{1,5})?(?:[/?#].*)?$/i.test(raw)) return "https://" + raw;
  return "https://www.google.com/search?q=" + encodeURIComponent(raw);
}
function vfsUrl(value) {
  const isFile = /^file:\/\//i.test(value);
  if (!isFile && !/^(vfs|n3xn):\/\//i.test(value)) return null;
  const parsed = new URL(value);
  let path = isFile ? (parsed.pathname || "/") : (parsed.host ? "/" + parsed.host : "") + parsed.pathname;
  if (isFile && parsed.host && parsed.host !== "localhost") path = "/" + parsed.host + path;
  path = decodeURIComponent(path || "/").replace(/\\/g, "/");
  const parts = path.split("/").filter(Boolean);
  if (parts.some((part) => part === "." || part === "..")) throw new Error("VFS paths cannot traverse outside the virtual root.");
  return location.origin + "/__n3xn__/vfs/" + parts.map(encodeURIComponent).join("/") + parsed.search + parsed.hash;
}
function safeStoredFavicon(value) { const icon=String(value||"").slice(0,1200); return icon.toLowerCase().includes("google.com/s2/favicons") ? "" : icon; }
function safeStoredUrl(value) {
  const url = String(value || "");
  return !url || /^(https?:|vfs:|n3xn:|file:|data:|dexx:)/i.test(url) ? url : "";
}
function readBrowserState() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!value || value.version !== 1) return null;
    return {
      activeId: Number(value.activeId) || null,
      tabs: Array.isArray(value.tabs) ? value.tabs.slice(0, MAX_TABS).map((tab) => ({
        id: Number(tab.id) || 0,
        url: safeStoredUrl(tab.url),
        title: String(tab.title || "").slice(0, 300),
        favicon: safeStoredFavicon(tab.favicon),
        isPinned: tab.isPinned === true,
        isMuted: tab.isMuted === true,
        history: Array.isArray(tab.history) ? tab.history.slice(-80).map(safeStoredUrl).filter(Boolean) : [],
        historyIndex: Number.isInteger(tab.historyIndex) ? tab.historyIndex : -1,
        windowSettings: tab.windowSettings && typeof tab.windowSettings === "object" ? tab.windowSettings : null
      })).filter((tab) => tab.id > 0) : [],
      bookmarks: Array.isArray(value.bookmarks) ? value.bookmarks.slice(0, 500).filter((item) => item && safeStoredUrl(item.url)).map((item) => ({ id:String(item.id||"bm-"+Math.random().toString(36).slice(2)),url:safeStoredUrl(item.url),title:String(item.title||item.url).slice(0,180),description:String(item.description||"").slice(0,500),folder:String(item.folder||"Bookmarks bar").slice(0,80),favicon:safeStoredFavicon(item.favicon),createdAt:Number(item.createdAt)||Date.now() })) : [],
      closedTabs: Array.isArray(value.closedTabs) ? value.closedTabs.slice(0, 10).filter((item) => item && safeStoredUrl(item.url)).map((item) => ({ url: safeStoredUrl(item.url), title: String(item.title || item.url).slice(0, 160), favicon: safeStoredFavicon(item.favicon), history: Array.isArray(item.history) ? item.history.slice(-80).map(safeStoredUrl).filter(Boolean) : [], historyIndex: Number(item.historyIndex) || -1, isPinned: item.isPinned === true, isMuted: item.isMuted === true })) : []
    };
  } catch (_) { return null; }
}
function flushState() {
  if (isPopoutWindow) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: 1, activeId, bookmarks, closedTabs: closedTabs.slice(0, 10),
      tabs: tabs.slice(0, MAX_TABS).map((tab) => ({
        id: tab.id, url: tab.url, title: tab.title, favicon: tab.favicon || "", isPinned: tab.isPinned === true, isMuted: tab.isMuted === true,
        history: tab.history.slice(-80), historyIndex: tab.historyIndex,
        windowSettings: tab.windowSettings || null
      }))
    }));
  } catch (error) {
    console.warn("[Dexx] Could not save browser session:", error);
    status("Session storage is full; current tabs remain open", "failed");
  }
}
function persistState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushState, 120);
}
function activeTab() { return tabs.find((tab) => tab.id === activeId) || null; }
// Keep tab selection independent of the Yuki view lifecycle: restoreSession()
// selects tabs before the native browser UI is mounted.
function setTabViewportVisible(tab, visible) {
  const frame=tab?.frame?.frame;
  if(!frame)return;
  // Match YukiOS's actual viewport contract: the iframe is a direct child of
  // the shared viewport layer, while the native .iframe-container CSS owns its
  // absolute positioning and full-area sizing. Only display changes per tab.
  frame.hidden=false;
  frame.style.display=visible?"block":"none";
  frame.style.flex="1";
  frame.style.width="100%";
  frame.style.minHeight="0";
  frame.style.border="0";
}
function switchTab(id) {
  const tab = tabs.find((item) => item.id === Number(id));
  if (!tab) return null;
  activeId = tab.id;
  if (yukiSplitEnabled && yukiBrowserView?.viewportContainer) {
    applyYukiSplitView();
  } else {
    for (const item of tabs) setTabViewportVisible(item,item.id===activeId);
  }
  const welcome = $("welcome");
  if (welcome) {
    const showNewTab = tab.url === "dexx://newtab" || !tab.url;
    // .welcome has an authored display:flex rule, which overrides the browser's
    // default [hidden] rule. Set display explicitly or it covers every website.
    welcome.hidden = !showNewTab;
    welcome.style.display = showNewTab ? "flex" : "none";
    welcome.style.zIndex = showNewTab ? "2" : "0";
  }
  renderTabs();
  updateControls();
  yukiBrowserView?.tabsApi?.refresh();
  yukiBrowserView?.syncAddress?.(tab.url || "");
  persistState();
  return tab;
}
function globalIdentityOverrides() { try { return JSON.parse(localStorage.getItem("n3xn_dexx_identity_overrides_v1") || "{}") || {}; } catch (_) { return {}; } }
function displayTabTitle(tab) { const prefs=windowControls?.getSettings(tab)||tab?.windowSettings||{};const override=String(prefs.titleOverride||globalIdentityOverrides().title||"").trim();return override||tab.title||tab.url||"New tab"; }
function faviconForTab(tab) {
  const prefs=windowControls?.getSettings(tab)||tab?.windowSettings||{};
  const override=String(prefs.faviconOverride||globalIdentityOverrides().favicon||"").trim();
  if(override)return override;
  if(tab.favicon)return tab.favicon;
  if(tab._faviconFallbackAllowed){try{const url=new URL(tab.realUrl||tab.url||"");if(/^https?:$/.test(url.protocol))return new URL("/favicon.ico",url.origin).href;}catch(_){}}
  return "";
}
function renderTabs() {
  if (yukiBrowserView?.tabsApi) { yukiBrowserView.tabsApi.refresh(); yukiBrowserView.syncAddress(activeTab()?.url || ""); return; }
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
      favicon.className = "tab-favicon"; favicon.alt = ""; favicon.loading = "lazy"; favicon.src = faviconUrl;
      favicon.onerror = () => { if (!favicon.dataset.cdnFallback) { try { const target=new URL(tab.realUrl||tab.url); favicon.dataset.cdnFallback="1"; favicon.src="https://www.google.com/s2/favicons?domain="+encodeURIComponent(target.hostname)+"&sz=32"; return; } catch (_) {} } favicon.replaceWith(makeTabPlaceholder()); };
      el.append(favicon);
    } else el.append(makeTabPlaceholder());
    const label = document.createElement("span");
    label.className = "tab-title"; label.textContent = displayTabTitle(tab); label.title = tab.realUrl || tab.url || "New tab";
    el.append(label);
    const close = document.createElement("button");
    close.className = "tab-close"; close.type = "button"; close.textContent = "×"; close.title = "Close tab";
    close.setAttribute("aria-label", "Close " + (tab.title || "tab"));
    close.addEventListener("click", (event) => { event.stopPropagation(); closeTab(tab.id); });
    el.append(close);
    el.addEventListener("click", () => switchTab(tab.id));
    host.append(el);
  }
}
function makeTabPlaceholder() {
  const icon = document.createElement("span");
  icon.className = "tab-favicon-placeholder"; icon.textContent = "◉"; icon.setAttribute("aria-hidden", "true");
  return icon;
}
function renderBookmarks() {
  const host = $("bookmarks");
  if (!host) return;
  host.replaceChildren();
  host.hidden = !bookmarks.length;
  yukiBrowserView?.tabsApi.refresh();
  for (const item of bookmarks) {
    const wrap=document.createElement("span");wrap.className="bookmark-entry";wrap.title=[item.description,item.url].filter(Boolean).join("\n");
    if(item.favicon){const icon=document.createElement("img");icon.src=item.favicon;icon.alt="";icon.loading="lazy";wrap.append(icon);}
    const button=document.createElement("button");button.type="button";button.className="bookmark-chip";button.textContent=item.title||item.url;
    button.addEventListener("click",()=>/^data:/i.test(item.url)?openCloakedPopout(item.url):navigate(activeTab(),item.url));wrap.append(button);
    const edit=document.createElement("button");edit.type="button";edit.className="bookmark-edit";edit.textContent="⋯";edit.title="Edit bookmark";edit.addEventListener("click",()=>openBookmarkManager(item.id));wrap.append(edit);
    host.append(wrap);
  }
}
function renderBookmarkManager() {
  const host=$("bookmark-manager-list");if(!host)return;host.replaceChildren();
  const folders=[...new Set(bookmarks.map(item=>item.folder||"Bookmarks bar"))];
  if(!bookmarks.length){const empty=document.createElement("p");empty.textContent="No bookmarks yet. Use ☆ in the toolbar to save the current page.";host.append(empty);}
  for(const folder of folders){const heading=document.createElement("h3");heading.textContent=folder;host.append(heading);
    for(const item of bookmarks.filter(value=>(value.folder||"Bookmarks bar")===folder)){
      const row=document.createElement("div");row.className="library-row";
      const name=document.createElement("strong");name.textContent=item.title||item.url;
      const desc=document.createElement("small");desc.textContent=item.description||item.url;
      const edit=document.createElement("button");edit.type="button";edit.textContent="Edit";edit.addEventListener("click",()=>fillBookmarkEditor(item));
      const del=document.createElement("button");del.type="button";del.textContent="Delete";del.addEventListener("click",()=>{bookmarks=bookmarks.filter(x=>x.id!==item.id);renderBookmarkManager();renderBookmarks();persistState();});
      row.append(name,desc,edit,del);host.append(row);
    }
  }
}
function fillBookmarkEditor(item={}) {
  editingBookmarkId=item.id||null;
  $("bookmark-title").value=item.title||"";
  $("bookmark-url").value=item.url||activeTab()?.realUrl||activeTab()?.url||"";
  $("bookmark-description").value=item.description||"";
  $("bookmark-folder").value=item.folder||"Bookmarks bar";
  $("bookmark-favicon").value=item.favicon||"";
}
function openBookmarkManager(editId=null) {
  const dialog=$("bookmark-manager-dialog");if(!dialog)return;
  renderBookmarkManager();fillBookmarkEditor(editId?bookmarks.find(x=>x.id===editId)||{}:{});
  if(!dialog.open)dialog.showModal();
}
function saveBookmarkEditor(event) {
  event.preventDefault();
  const url=$("bookmark-url").value.trim();if(!url){status("Bookmark URL is required.","failed");return;}
  let parsed;try{parsed=new URL(url,location.href);}catch(_){status("Invalid bookmark URL.","failed");return;}
  if(!["http:","https:","vfs:","n3xn:","file:","data:"].includes(parsed.protocol)){status("Unsupported bookmark URL.","failed");return;}
  const value={id:editingBookmarkId||("bm-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),url,title:$("bookmark-title").value.trim()||url,description:$("bookmark-description").value.trim(),folder:$("bookmark-folder").value.trim()||"Bookmarks bar",favicon:$("bookmark-favicon").value.trim(),createdAt:Date.now()};
  const index=bookmarks.findIndex(x=>x.id===editingBookmarkId);if(index>=0)bookmarks[index]=value;else bookmarks.push(value);
  renderBookmarkManager();renderBookmarks();updateBookmarkButton();persistState();fillBookmarkEditor({});
}
function loadQuickPins() {
  try { const saved=JSON.parse(localStorage.getItem(QUICK_PINS_KEY)||"null");quickPins=Array.isArray(saved)?saved.filter(pin=>pin&&typeof pin==="object"&&typeof pin.url==="string").slice(0,100):DEFAULT_QUICK_PINS.map(pin=>({...pin})); }
  catch(_) { quickPins=DEFAULT_QUICK_PINS.map(pin=>({...pin})); }
  if(!quickPins.some(pin=>pin.id==="tiktok"))quickPins.unshift({...DEFAULT_QUICK_PINS[0]});
  saveQuickPins();
}
function saveQuickPins(){try{localStorage.setItem(QUICK_PINS_KEY,JSON.stringify(quickPins));}catch(error){status("Could not save quick pins: "+(error.message||error),"failed");}}
function renderQuickPins() {
  const host=$("quick-pins");if(!host)return;host.replaceChildren();
  for(const pin of quickPins){
    const item=document.createElement("div");item.className="quick-pin";
    const open=document.createElement("button");open.type="button";open.className="quick-pin-open";open.title=pin.description||pin.url;
    if(pin.favicon){const icon=document.createElement("img");icon.src=pin.favicon;icon.alt="";icon.loading="lazy";open.append(icon);}
    const label=document.createElement("span");label.textContent=pin.title||pin.url;open.append(label);open.addEventListener("click",()=>openCloakedPopout(pin.url,pin));item.append(open);
    const edit=document.createElement("button");edit.type="button";edit.className="quick-pin-edit";edit.textContent="⋯";edit.title="Edit "+(pin.title||"pin");edit.addEventListener("click",()=>openPinEditor(pin));item.append(edit);host.append(item);
  }
  const add=document.createElement("button");add.type="button";add.className="quick-pin-add";add.textContent="+ Add pin";add.addEventListener("click",()=>openPinEditor());host.append(add);
}
function openPinEditor(pin=null) {
  editingPinId=pin?.id||null;const dialog=$("pin-editor-dialog");if(!dialog)return;
  $("pin-title").value=pin?.title||"";$("pin-url").value=pin?.url||"";$("pin-description").value=pin?.description||"";
  $("pin-favicon").value=pin?.favicon||"";$("pin-userscript-enabled").checked=!!pin?.userScriptEnabled;$("pin-userscript").value=pin?.userScript||"";
  $("pin-preset").value="";$("pin-editor-delete").hidden=!pin;
  if(!dialog.open)dialog.showModal();
}
function savePinEditor(event) {
  event.preventDefault();const title=$("pin-title").value.trim(),url=$("pin-url").value.trim();
  if(!url){status("Quick pin URL is required.","failed");return;}
  let parsed;try{parsed=new URL(url,location.href);}catch(_){status("Enter a valid URL or data: link.","failed");return;}
  if(!["http:","https:","vfs:","n3xn:","file:","data:"].includes(parsed.protocol)){status("Unsupported quick pin URL scheme.","failed");return;}
  const pin={id:editingPinId||("pin-"+Date.now()+"-"+Math.random().toString(36).slice(2,8)),title:title||url,url,description:$("pin-description").value.trim(),favicon:$("pin-favicon").value.trim(),userScript:$("pin-userscript").value,userScriptEnabled:$("pin-userscript-enabled").checked};
  const index=quickPins.findIndex(x=>x.id===editingPinId);if(index>=0)quickPins[index]=pin;else quickPins.push(pin);
  saveQuickPins();renderQuickPins();$("pin-editor-dialog").close();
}
function removePinEditor() {
  if(!editingPinId||!confirm("Delete this quick pin?"))return;
  quickPins=quickPins.filter(pin=>pin.id!==editingPinId);saveQuickPins();renderQuickPins();$("pin-editor-dialog").close();
}
function fillCloakPreset(presetId) {
  const preset=CLOAK_PRESETS.find(item=>item.id===presetId);if(!preset)return;const enriched=enrichPreset(preset);
  $("pin-title").value=preset.label;$("pin-url").value=preset.site;$("pin-favicon").value=enriched.favicon;
}
function updateBookmarkButton() {
  const tab = activeTab();
  const button = $("bookmark");
  if (!button) return;
  const saved = !!tab && bookmarks.some((item) => item.url === (tab.realUrl||tab.url));
  button.textContent = saved ? "★" : "☆";
  button.setAttribute("aria-pressed", String(saved));
  button.title = saved ? "Remove bookmark (Ctrl+D)" : "Bookmark this page (Ctrl+D)";
}
function toggleBookmark() {
  const tab = activeTab();
  if (!tab?.url) return;
  const currentUrl=tab.realUrl||tab.url;
  const index = bookmarks.findIndex((item) => item.url === currentUrl);
  if (index >= 0) bookmarks.splice(index, 1);
  else bookmarks.unshift({id:"bm-"+Date.now(),url:currentUrl,title:tab.title||currentUrl,description:"",folder:"Bookmarks bar",favicon:tab.favicon||"",createdAt:Date.now()});
  renderBookmarks(); updateBookmarkButton(); persistState();
  status(index >= 0 ? "Bookmark removed" : "Page bookmarked", "ready");
  yukiBrowserView?.tabsApi.refresh();
}
function updateControls() {
  const tab = activeTab();
  $("address").value = tab?.url || "";
  $("back").disabled = !tab || tab.historyIndex <= 0;
  $("forward").disabled = !tab || tab.historyIndex >= tab.history.length - 1;
  $("active-wisp").textContent = "Wisp: " + (proxy.getStatus().wisp || "—");
  updateBookmarkButton();
  windowControls?.refresh();
}
function applyYukiSplitView() {
  const layer=yukiBrowserView?.viewportContainer;
  if(!layer)return;
  layer.classList.toggle("dexx-split-view",yukiSplitEnabled);
  layer.closest(".iframe-container")?.classList.toggle("split-mode",yukiSplitEnabled);
  const primary=activeTab();
  if(!yukiSplitEnabled){
    for(const tab of tabs)setTabViewportVisible(tab,tab.id===activeId&&!!tab.url&&tab.url!=="dexx://newtab");
    return;
  }
  let secondary=tabs.find(tab=>tab.id===yukiSplitTabId&&tab.id!==primary?.id&&tab.url&&tab.url!=="dexx://newtab");
  if(!secondary)secondary=tabs.find(tab=>tab.id!==primary?.id&&tab.url&&tab.url!=="dexx://newtab");
  if(!primary||!primary.url||primary.url==="dexx://newtab"||!secondary){
    yukiSplitEnabled=false;layer.classList.remove("dexx-split-view");
    for(const tab of tabs)setTabViewportVisible(tab,tab.id===activeId&&!!tab.url&&tab.url!=="dexx://newtab");
    status("Open two loaded pages before enabling split view.","failed");
    return;
  }
  yukiSplitTabId=secondary.id;
  for(const tab of tabs)setTabViewportVisible(tab,tab.id===primary.id||tab.id===secondary.id);
}
async function newTab(url = "dexx://newtab", options = {}) {
  if (tabs.length >= MAX_TABS) {
    status("Tab limit reached (" + MAX_TABS + ")", "failed");
    return null;
  }
  const id = Number(options.id) || nextId++;
  nextId = Math.max(nextId, id + 1);
  let framePolicy = {};
  try { framePolicy = JSON.parse(localStorage.getItem("dexx.framePolicy") || "{}") || {}; } catch (_) {}
  const frameOptions = {
    title: "DexX browser tab",
    name: "dexx-tab-" + id,
    id: "dexx-frame-" + id,
    allow: String(framePolicy.allow || "fullscreen; autoplay; clipboard-read; clipboard-write; gamepad"),
    allowFullscreen: framePolicy.allowFullscreen !== false,
    // Mark this as a first-party Dexx tab so the injected proxy cloak can
    // wrap this frame even though it is nested inside the browser UI.
    proxyTopLevel: true
  };
  if (framePolicy.sandboxEnabled) frameOptions.sandbox = String(framePolicy.sandbox || "allow-scripts allow-same-origin allow-forms allow-popups");
  const viewport=yukiBrowserView?.viewportContainer||$("viewport");
  const frame = await proxy.createFrame(viewport, "", frameOptions);
  // Stable browsing-context identity prevents restored/secondary Scramjet tabs
  // from getting stranded on their initial about:blank document.
  frame.frame.name = "dexx-tab-" + id;
  frame.frame.id = "dexx-frame-" + id;
  frame.frame.dataset.dexxTabId = String(id);
  frame.frame.classList.add("browser-frame","file-protocol-viewport");
  // One persistent iframe per tab, exactly like YukiOS. Do not set position
  // here: browser-native.css positions viewport iframes against the shared
  // .iframe-container. An inline position:relative breaks that layout.
  frame.frame.hidden=false;
  frame.frame.style.display="none";
  frame.frame.style.flex="1";
  frame.frame.style.width="100%";
  frame.frame.style.minHeight="0";
  frame.frame.style.border="0";
  const tab = {
    id, frame, url: "", realUrl: "", title: options.title || "New tab", favicon: options.favicon || "", isPinned: options.isPinned === true, isMuted: options.isMuted === true, _faviconFallbackAllowed: false,
    history: Array.isArray(options.history) ? options.history.slice(-80) : [],
    historyIndex: Number.isInteger(options.historyIndex) ? options.historyIndex : -1,
    windowSettings: options.windowSettings && typeof options.windowSettings === "object" ? options.windowSettings : null,
    localUrl: false
  };
  const syncMetadata = () => syncTabMetadata(tab);
  // Scramjet reports the real destination URL, including client-side route changes.
  frame.addEventListener("urlchange", event => {
    const nextUrl = String(event?.url || "");
    if (!/^https?:\/\//i.test(nextUrl) || nextUrl.startsWith("blob:")) return;
    tab.realUrl = nextUrl;
    if (nextUrl !== tab.url) {
      let oldHost="", nextHost="";
      try { oldHost=new URL(tab.url).hostname; nextHost=new URL(nextUrl).hostname; } catch (_) {}
      if (oldHost !== nextHost && windowControls?.forUrl) {
        tab.windowSettings = windowControls.forUrl(nextUrl);
        windowControls.apply(tab);
      }
      tab.url = nextUrl;
      if (tab.historyIndex >= 0) tab.history[tab.historyIndex] = nextUrl;
      if (tab.id === activeId) updateControls();
      addVisit(tab.url, tab.title);
      renderTabs();
      persistState();
    }
    syncMetadata();
  });
  frame.frame.addEventListener("load", () => {
    yukiBrowserView?.tabsApi.setProgress(100);
    syncMetadata();
    injectErudaIntoTab(tab);
    windowControls?.apply(tab);
  });
  windowControls?.apply(tab);
  tab._metadataTimer = window.setInterval(syncMetadata, 900);
  tabs.push(tab);
  switchTab(id);
  if (url) await navigate(tab, url, { history: !options.restore });
  else persistState();
  return tab;
}
function injectErudaIntoTab(tab) {
  try {
    const doc = tab?.frame?.frame?.contentDocument;
    if (!doc?.documentElement || doc.querySelector('script[data-n3xn-runtime-devtools="1"]')) return;
    const nonce = doc.querySelector("script[nonce]")?.nonce || "";
    const add = (src, attrs = {}) => {
      const script = doc.createElement("script");
      script.src = new URL(src, location.origin).href;
      script.async = false;
      if (nonce) script.nonce = nonce;
      Object.entries(attrs).forEach(([key, value]) => script.setAttribute(key, value));
      (doc.head || doc.documentElement).appendChild(script);
    };
    add("/js/penguin-eruda.js", {
      "data-n3xn-runtime-devtools": "1",
      "data-n3xn-asset-base": location.origin + "/"
    });
    add("/js/eruda-controls.js", { "data-n3xn-eruda-controls": "1" });
  } catch (_) {
    // A truly cross-origin document cannot be instrumented by the browser shell.
  }
}
function collectPageContexts(rootWindow) {
  const found=[],seen=new Set();
  const visit=(win,depth)=>{
    if(!win||depth>8||seen.has(win))return;seen.add(win);
    let doc;try{doc=win.document;}catch(_){return;}if(!doc)return;
    let href="";try{href=String(win.location.href||"");}catch(_){}
    found.push({win,doc,href,depth});
    let frames=[];try{frames=Array.from(doc.querySelectorAll("iframe,frame"));}catch(_){}
    frames.sort((a,b)=>Number(b.id==="n3xn-proxy-page")-Number(a.id==="n3xn-proxy-page"));
    for(const frame of frames){try{visit(frame.contentWindow,depth+1);}catch(_){}}
  };
  visit(rootWindow,0);return found;
}
function decodeProxyLocation(value) {
  try {
    const parsed=new URL(value,location.href);if(parsed.origin!==location.origin)return "";
    const prefixes=["/dexx/","/scramjet/","/Dexx/","/Scramjet/"];
    const prefix=prefixes.find(item=>parsed.pathname.startsWith(item));if(!prefix)return "";
    const raw=decodeURIComponent(parsed.pathname.slice(prefix.length));
    const decoded=proxy.decodePopoutTarget(raw);
    return /^https?:\/\//i.test(decoded)?new URL(decoded).href:"";
  } catch(_){return "";}
}
function syncTabMetadata(tab) {
  if(!tab?.frame?.frame)return;
  try {
    const contexts=collectPageContexts(tab.frame.frame.contentWindow);if(!contexts.length)return;
    for(const context of contexts){const doc=context.doc;if(!doc||yukiForwardedDocuments.has(doc))continue;yukiForwardedDocuments.add(doc);doc.addEventListener("keydown",event=>{const target=event.target;const tag=String(target?.tagName||"").toUpperCase();if(tag==="INPUT"||tag==="TEXTAREA"||target?.isContentEditable)return;const root=$("yuki-browser-root")?.querySelector(".browser-native-root");if(!root)return;const forwarded=new KeyboardEvent("keydown",{key:event.key,code:event.code,altKey:event.altKey,ctrlKey:event.ctrlKey,shiftKey:event.shiftKey,metaKey:event.metaKey,bubbles:true,cancelable:true});if(!root.dispatchEvent(forwarded))event.preventDefault();});}
    const deepest=contexts.slice().sort((a,b)=>b.depth-a.depth)[0];
    const page=contexts.slice().reverse().find(item=>item.doc?.title||item.doc?.querySelector('link[rel~="icon"],link[rel="shortcut icon"]'))||deepest;
    let candidate=tab.realUrl||"";
    if(!candidate){for(const item of contexts){const hint=item.doc.documentElement?.dataset?.n3xnTargetUrl||"";if(hint.startsWith("https://")||hint.startsWith("http://"))candidate=hint;}}
    if(!candidate){for(const item of contexts.slice().reverse()){const decoded=decodeProxyLocation(item.href);if(decoded){candidate=decoded;break;}if(/^https?:\/\//i.test(item.href)&&!/^about:|^blob:/i.test(item.href)){candidate=item.href;break;}}}
    let changed=false;
    if(candidate&&/^https?:\/\//i.test(candidate)&&candidate!==tab.url){tab.url=new URL(candidate,location.href).href;tab.realUrl=tab.url;changed=true;}
    const title=String(page.doc?.title||deepest.doc?.title||"").trim().slice(0,300);
    if(title&&title!==tab.title){tab.title=title;changed=true;}
    let icon=null;try{icon=page.doc.querySelector('link[rel~="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]');}catch(_){}
    if(icon?.getAttribute("href")){
      try{const base=tab.realUrl||tab.url||page.href;const href=new URL(icon.getAttribute("href"),base).href;if(/^(https?:|data:image\/|blob:)/i.test(href)&&href!==tab.favicon){tab.favicon=href;changed=true;}}catch(_){}
    }else if(!tab._faviconFallbackAllowed&&Date.now()-(tab._navigationStartedAt||Date.now())>2600){tab._faviconFallbackAllowed=true;changed=true;}
    if(!changed)return;
    if(tab.historyIndex>=0&&tab.url)tab.history[tab.historyIndex]=tab.url;
    if(tab.id===activeId)updateControls();
    addVisit(tab.realUrl||tab.url,tab.title);renderTabs();persistState();
  }catch(error){/* Cross-origin DOM can be opaque; Scramjet urlchange remains authoritative. */}
}

window.addEventListener("message",event=>{
  const data=event.data;
  if(data?.type!=="n3xn-proxy-page-chrome"||!data.url)return;
  const tab=tabs.find(item=>{try{return item.frame.frame.contentWindow===event.source;}catch(_){return false;}});
  if(!tab)return;
  let changed=false;
  if(/^https?:\/\//i.test(data.url)&&data.url!==tab.realUrl){tab.realUrl=data.url;tab.url=data.url;changed=true;}
  if(data.title&&data.title!==tab.title){tab.title=String(data.title).slice(0,300);changed=true;}
  if(data.iconUrl&&/^(https?:|data:image\/|blob:)/i.test(data.iconUrl)&&data.iconUrl!==tab.favicon){tab.favicon=data.iconUrl;changed=true;}
  if(changed){if(tab.historyIndex>=0&&tab.url)tab.history[tab.historyIndex]=tab.url;if(tab.id===activeId)updateControls();addVisit(tab.realUrl||tab.url,tab.title);renderTabs();persistState();}
});

function addVisit(url, title) {
  if (!url || !/^https?:\/\//i.test(url)) return;
  try {
    const visits = JSON.parse(localStorage.getItem(STORAGE_KEY + ":visits") || "[]");
    const next = [{ url, title: title || url, at: Date.now() }, ...visits.filter((item) => item.url !== url)].slice(0, MAX_HISTORY);
    localStorage.setItem(STORAGE_KEY + ":visits", JSON.stringify(next));
  } catch (_) {}
}
async function navigate(tab, input, { replace = false, history = true } = {}) {
  if (!tab) return;
  const url = normalizeInput(input);
  if (!url) return;
  if(url==="dexx://newtab"){
    tab.url="dexx://newtab";tab.realUrl="";tab.title="New tab";tab.favicon="";tab._faviconFallbackAllowed=false;tab.localUrl=false;
    try{tab.frame.frame.src="about:blank";}catch(_){}
    if(history){if(replace&&tab.historyIndex>=0)tab.history[tab.historyIndex]=url;else{tab.history=tab.history.slice(0,tab.historyIndex+1);tab.history.push(url);tab.historyIndex=tab.history.length-1;}}
    switchTab(tab.id);status("New tab","ready");persistState();return;
  }
  if(url==="dexx://settings"){openSettings();status("Dexx settings","ready");return;}
  if(url==="dexx://bookmarks"){openBookmarkManager();status("Bookmark manager","ready");return;}
  status("Navigating…");
  yukiBrowserView?.tabsApi.setProgress(12);
  try {
    const local = vfsUrl(url);
    if (!local && /^https?:\/\//i.test(url) && windowControls?.forUrl) {
      tab.windowSettings = windowControls.forUrl(url);
      // Publish this window's request profile before the proxy navigation starts.
      windowControls.apply(tab);
    }
    if (local) {
      tab.localUrl = true;
      tab.frame.frame.src = local;
    } else {
      tab.localUrl = false;
      const preferredWisp = readSavedWisp();
      if (preferredWisp) await proxy.setWisp(preferredWisp);
      tab.frame.go(url);
      const requestedUrl = url;
      clearTimeout(tab._blankRecoveryTimer);
      tab._recoveryAttempted = false;
      tab._blankRecoveryTimer = window.setTimeout(() => {
        if (tab.url !== requestedUrl || tab.localUrl || tab._recoveryAttempted) return;
        let current = "";
        try { current = tab.frame.frame.contentWindow.location.href; } catch (_) {}
        if (current === "about:blank" || current === "about:srcdoc" || !current) {
          tab._recoveryAttempted = true;
          console.warn("[DexX] Restored proxy tab remained blank; retrying navigation:", requestedUrl);
          try { tab.frame.go(requestedUrl); }
          catch (error) { console.error("[DexX] Blank-tab recovery failed:", error); }
        }
      }, 2200);
    }
    tab.url = url; tab.realUrl = url; tab.title = url; tab.favicon = ""; tab._faviconFallbackAllowed = false; tab._navigationStartedAt = Date.now();
    if (history) {
      if (replace && tab.historyIndex >= 0) tab.history[tab.historyIndex] = url;
      else {
        tab.history = tab.history.slice(0, tab.historyIndex + 1);
        tab.history.push(url);
        tab.historyIndex = tab.history.length - 1;
      }
    }
    switchTab(tab.id);
    addVisit(url, tab.title);
    status("Loading " + url, "ready");
    persistState();
  } catch (error) {
    status(error.message || String(error), "failed");
    console.error("[Dexx Proxy Browser] navigation failed:", error);
  }
}
function closeTab(id) {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return;
  const [tab] = tabs.splice(index, 1);
  if (tab._metadataTimer) clearInterval(tab._metadataTimer);
  if (tab._blankRecoveryTimer) clearTimeout(tab._blankRecoveryTimer);
  closedTabs.unshift({ url: tab.url, title: tab.title, favicon: tab.favicon || "", history: tab.history.slice(-80), historyIndex: tab.historyIndex, isPinned: tab.isPinned === true, isMuted: tab.isMuted === true });
  closedTabs = closedTabs.slice(0, 10);
  try { tab.frame.frame.remove(); } catch (_) {}
  if(yukiSplitTabId===id)yukiSplitTabId=null;
  applyYukiSplitView();
  if (!tabs.length) {
    activeId = null; $("welcome").hidden = false;
    newTab().catch(console.error);
  } else if (activeId === id) switchTab(tabs[Math.max(0, index - 1)].id);
  renderTabs(); updateControls(); persistState();
}
function reopenClosedTab() {
  const saved = closedTabs.shift();
  if (!saved) return;
  newTab(saved.url, { ...saved, restore: true }).catch(console.error);
  persistState();
}
function goHistory(direction) {
  const tab = activeTab();
  if (!tab) return;
  const index = tab.historyIndex + direction;
  if (index < 0 || index >= tab.history.length) return;
  tab.historyIndex = index;
  navigate(tab, tab.history[index], { history: false });
  updateControls(); persistState();
}
function reload() {
  const tab = activeTab();
  if (!tab || tab.url === "dexx://newtab") return;
  try { tab.frame.frame.contentWindow?.location.reload(); }
  catch (_) { tab.frame.go(tab.url); }
}
function openCloakedPopout(targetOverride="", pin=null) {
  const tab=activeTab();
  const target=String(targetOverride||pin?.url||tab?.realUrl||tab?.url||"").trim();
  if(!target){status("Choose a page or quick pin to open.","failed");return;}
  let prefs={};try{prefs=JSON.parse(localStorage.getItem("dexx.popoutPrefs")||"{}")||{};}catch(_){}
  const width=Math.max(480,Math.min(2400,Number(prefs.width)||1100)),height=Math.max(360,Math.min(1600,Number(prefs.height)||800));
  const features="popup=yes,width="+width+",height="+height+",resizable="+(prefs.resizable===false?"no":"yes");
  // Open synchronously in the click gesture so popup blockers do not reject it.
  // The VFS cloak document is written into this about:blank host directly.
  const popup=window.open("about:blank#DexX_Cloaked","_blank",features);
  if(!popup){status("Cloaked window blocked. Allow pop-ups for this site and retry.","failed");return;}
  const encoded=proxy.encodePopoutTarget(target);
  const config=JSON.stringify({url:encoded,aboutblank:true,pinId:pin?.id||""}).replace(/</g,"\\u003c");
  const shellUrl=new URL("/dexx/popout.html?v=dexx-popout-19",location.origin).href;
  status("Writing the Cloaked runtime into about:blank…","loading");
  (async()=>{
    try{
      const response=await fetch(shellUrl,{credentials:"same-origin",cache:"no-cache"});
      if(!response.ok)throw new Error("Cloak shell returned HTTP "+response.status);
      let html=await response.text();
      const meta=/<meta\s+charset=["']?utf-8["']?\s*>/i;
      if(!meta.test(html))throw new Error("Cloak shell is missing its UTF-8 document header");
      html=html.replace(meta,match=>match+'<script>window.__N3XN_CLOAK_CONFIG='+config+';</script>');
      if(!/<script[\s>]/i.test(html))throw new Error("Cloak shell runtime script was not found");
      if(popup.closed)return;
      const doc=popup.document;
      doc.open();
      doc.write(html);
      doc.close();
      status("Cloak runtime written directly into about:blank.","ready");
    }catch(error){
      console.error("[Dexx Cloaked] Could not write the direct about:blank cloak:",error);
      try{if(!popup.closed)popup.close();}catch(_){}
      status("Could not initialize the Cloaked window: "+(error.message||error),"failed");
    }
  })();
}
function createDexxYukiStore(viewportContainer, hooks = {}) {
  let changeListener = null;
  let closed = closedTabs;
  let suggestions = [];
  let selectedSuggestion = -1;
  let suggestionInput = null;
  let suggestionList = null;
  const notify = () => { try { hooks.onAddressSync?.(active()?.url || ""); changeListener?.(); } catch (error) { console.warn("[Dexx/Yuki UI] refresh failed", error); } };
  const byId = id => tabs.find(tab => tab.id === id) || null;
  const active = () => activeTab();
  const setZoom = delta => {
    const tab = active();
    if (!tab?.frame?.frame) return;
    const current = Number(tab._yukiZoom || 100);
    tab._yukiZoom = Math.max(30, Math.min(200, current + delta));
    tab.frame.frame.style.zoom = String(tab._yukiZoom / 100);
    notify();
  };
  const paintSuggestions = () => { if(!suggestionList)return;Array.from(suggestionList.children).forEach((el,index)=>el.classList.toggle("selected",index===selectedSuggestion)); };
  const store = {
    addTab(url = "dexx://newtab") {
      const requested = String(url || "dexx://newtab");
      const promise = newTab(requested);
      promise.then(notify).catch(error => console.error("[Dexx/Yuki UI] new tab failed", error));
      return promise;
    },
    switchTab(id) { const tab=byId(id); if(tab)switchTab(id); notify(); return tab; },
    closeTab(id) { closeTab(id); notify(); return true; },
    getActive: active,
    getAll: () => tabs,
    navigateTab(id,url) { const tab=byId(id); return tab ? navigate(tab,url) : null; },
    previewNavigate(id,url) { const tab=byId(id); if(tab){tab._previewUrl=url;notify();} return tab; },
    setStatusFor(url) { status("Loading "+String(url||""),"loading"); return true; },
    clearStatus() { status("Dexx Proxy ready","ready"); },
    recordBlocked(url) { console.debug("[Dexx] blocked request",url); },
    setChangeListener(fn) { changeListener=typeof fn==="function"?fn:null; },
    renderBookmarkBar() {
      const bar=hooks.root?.querySelector(".bookmark-bar"); if(!bar)return;
      bar.replaceChildren(); const items=bookmarks.slice(0,40);
      bar.classList.toggle("hidden",items.length===0 || localStorage.getItem("dexx.yuki.bookmarkBarHidden")==="true");
      for(const item of items){const button=document.createElement("button");button.className="bookmark-item";button.type="button";button.title=item.url; if(item.favicon){const img=document.createElement("img");img.src=item.favicon;img.alt="";img.width=16;img.height=16;button.append(img);}const label=document.createElement("span");label.textContent=item.title||item.url;button.append(label);button.addEventListener("click",()=>navigate(active(),item.url));bar.append(button);}
    },
    updateStarButton() { const star=hooks.root?.querySelector(".star-btn");if(star){const tab=active();const saved=!!tab&&bookmarks.some(b=>b.url===(tab.realUrl||tab.url));star.classList.toggle("active",saved);star.style.color=saved?"var(--brand)":"var(--text-muted)";star.setAttribute("aria-pressed",String(saved));} },
    updateMenuBadges() {},
    toggleMute(id) { const tab=byId(id);if(!tab)return false;tab.isMuted=!tab.isMuted;try{tab.frame.frame.contentDocument?.querySelectorAll("audio,video").forEach(m=>m.muted=tab.isMuted)}catch(_){}persistState();notify();return tab.isMuted; },
    refreshAudioStates() { let changed=false;for(const tab of tabs){let playing=false;try{const media=tab.frame.frame.contentDocument?.querySelectorAll("audio,video")||[];for(const item of media)if(!item.paused&&!item.muted&&item.volume>0){playing=true;break;}}catch(_){}if(tab.isPlaying!==playing){tab.isPlaying=playing;changed=true;}}if(changed)notify();return changed; },
    togglePin(id) { const tab=byId(id);if(!tab)return false;tab.isPinned=!tab.isPinned;persistState();notify();return tab.isPinned; },
    duplicateTab(id) { const tab=byId(id);return tab?store.addTab(tab.realUrl||tab.url):null; },
    moveTab(sourceId,targetId) { const from=tabs.findIndex(t=>t.id===sourceId),to=tabs.findIndex(t=>t.id===targetId);if(from<0||to<0||from===to)return false;const [tab]=tabs.splice(from,1);tabs.splice(to,0,tab);persistState();notify();return true; },
    getClosedTabs() { return closedTabs.map(t=>({url:t.url,title:t.title})); },
    reopenClosedTab() { reopenClosedTab();notify();return true; },
    reopenClosedTabAt(index) { const item=closedTabs[index];if(!item)return null;closedTabs.splice(index,1);newTab(item.url,{...item,restore:true}).then(notify);return item; },
    clearClosedTabs() { closedTabs=[];persistState();notify(); },
    closeOtherTabs(id) { for(const tab of [...tabs])if(tab.id!==id)closeTab(tab.id);notify(); },
    closeLeftTabs(id) { const i=tabs.findIndex(t=>t.id===id);for(const tab of tabs.slice(0,i))closeTab(tab.id);notify(); },
    closeRightTabs(id) { const i=tabs.findIndex(t=>t.id===id);for(const tab of [...tabs.slice(i+1)])closeTab(tab.id);notify(); },
    toggleSidebar() { const side=hooks.root?.querySelector(".tab-sidebar");side?.classList.toggle("collapsed");const on=!!side?.classList.contains("collapsed");try{localStorage.setItem("dexx.yuki.sidebarCollapsed",String(on))}catch(_){}return on; },
    setSidebarCollapsed(on) { const side=hooks.root?.querySelector(".tab-sidebar");side?.classList.toggle("collapsed",!!on);try{localStorage.setItem("dexx.yuki.sidebarCollapsed",String(!!on))}catch(_){}return !!on; },
    requestSidebarMode(on) { hooks.onSidebarMode?.(!!on); },
    saveWispUrl(url) { return proxy.setWisp(String(url||"")); },
    clearBrowsingData() { bookmarks=[];closedTabs=[];try{localStorage.removeItem(STORAGE_KEY+":visits")}catch(_){}renderBookmarks();persistState();notify();return true; },
    updateOmnibox(input) {
      suggestionInput=input||hooks.addressInput||null;if(!suggestionInput)return;
      const query=String(suggestionInput.value||"").trim().toLowerCase();
      if(!suggestionList){suggestionList=document.createElement("div");suggestionList.className="dexx-omnibox-suggestions";suggestionInput.parentElement?.append(suggestionList);}
      if(!query){suggestions=[];selectedSuggestion=-1;suggestionList.hidden=true;return;}
      let visits=[];try{visits=JSON.parse(localStorage.getItem(STORAGE_KEY+":visits")||"[]")}catch(_){}
      const candidates=[...bookmarks.map(item=>({url:item.url,title:item.title||item.url,kind:"Bookmark"})),...visits.map(item=>({url:item.url,title:item.title||item.url,kind:"History"}))];
      const seen=new Set();suggestions=candidates.filter(item=>{const key=item.url;if(!key||seen.has(key)||!(String(item.title).toLowerCase().includes(query)||key.toLowerCase().includes(query)))return false;seen.add(key);return true}).slice(0,8);
      selectedSuggestion=-1;suggestionList.replaceChildren();
      for(let i=0;i<suggestions.length;i++){const item=suggestions[i];const button=document.createElement("button");button.type="button";button.className="dexx-omnibox-suggestion";button.dataset.index=String(i);const title=document.createElement("strong");title.textContent=item.title;const meta=document.createElement("small");meta.textContent=item.kind+" · "+item.url;button.append(title,meta);button.addEventListener("mousedown",event=>event.preventDefault());button.addEventListener("click",()=>{suggestionInput.value=item.url;store.hideOmnibox();navigate(active(),item.url)});suggestionList.append(button);}
      suggestionList.hidden=suggestions.length===0;
    },
    hideOmnibox() { if(suggestionList)suggestionList.hidden=true;selectedSuggestion=-1; },
    selectOmniboxNext() { if(!suggestions.length)return;selectedSuggestion=(selectedSuggestion+1)%suggestions.length;paintSuggestions(); },
    selectOmniboxPrev() { if(!suggestions.length)return;selectedSuggestion=(selectedSuggestion<=0?suggestions.length-1:selectedSuggestion-1);paintSuggestions(); },
    activateOmniboxSelection() { if(selectedSuggestion<0||!suggestions[selectedSuggestion])return null;const item=suggestions[selectedSuggestion];if(suggestionInput)suggestionInput.value=item.url;store.hideOmnibox();navigate(active(),item.url);return "navigated"; },
    jumpNavStack(index) { const tab=active();if(!tab||!Number.isInteger(index)||index<0||index>=tab.history.length)return false;tab.historyIndex=index;navigate(tab,tab.history[index],{history:false});persistState();return true; },
    findNext() { try{active()?.frame.frame.contentWindow.find(hooks.root?.querySelector(".find-bar input")?.value||"",false,false,true,false,true,false)}catch(_){} },
    findPrev() { try{active()?.frame.frame.contentWindow.find(hooks.root?.querySelector(".find-bar input")?.value||"",false,true,true,false,true,false)}catch(_){} },
    findClose() { const bar=hooks.root?.querySelector(".find-bar");if(bar)bar.style.display="none"; },
    zoomIn() {setZoom(10);}, zoomOut(){setZoom(-10);}, zoomReset(){const tab=active();if(tab?.frame?.frame){tab._yukiZoom=100;tab.frame.frame.style.zoom="1";notify();}},
    toggleSplit() { if(yukiSplitEnabled){yukiSplitEnabled=false;yukiSplitTabId=null;applyYukiSplitView();return false;}const current=active();const other=tabs.find(tab=>tab.id!==current?.id&&tab.url&&tab.url!=="dexx://newtab");if(!current||!current.url||current.url==="dexx://newtab"||!other){status("Open two loaded pages before enabling split view.","failed");return false;}yukiSplitEnabled=true;yukiSplitTabId=other.id;applyYukiSplitView();return true; },
    isSplitActive() { return yukiSplitEnabled; },
    navigateSplit(url) { const target=byId(yukiSplitTabId);return yukiSplitEnabled&&target?navigate(target,url):store.addTab(url); },
    handleMenuAction(name) {
      const action=String(name||"");
      if(action==="reload")return reload();
      if(action==="back")return goHistory(-1);
      if(action==="forward")return goHistory(1);
      if(action==="home")return showHome();
      if(action==="new-tab")return store.addTab();
      if(action==="close-tab")return active()&&closeTab(activeId);
      if(action==="toggle-bookmark")return toggleBookmark();
      if(action==="reopen-closed")return reopenClosedTab();
      if(action==="duplicate")return store.duplicateTab(activeId);
      if(action==="toggle-pin")return store.togglePin(activeId);
      if(action==="toggle-mute")return store.toggleMute(activeId);
      if(action==="find"){const bar=hooks.root?.querySelector(".find-bar");if(bar){bar.style.display="flex";bar.querySelector("input")?.focus();}return true;}
      if(action==="zoom-in")return store.zoomIn();
      if(action==="zoom-out")return store.zoomOut();
      if(action==="zoom-reset")return store.zoomReset();
      if(action==="split")return store.toggleSplit();
      if(action==="darkmode"){hooks.root?.querySelector(".browser-native-root")?.classList.toggle("browser-darkmode");return true;}
      if(action==="fullscreen"){hooks.root?.requestFullscreen?.();return true;}
      if(action==="clear-data")return store.clearBrowsingData();
      return null;
    },
    openYukiPage() { return false; }, closeYukiPage() { return false; },
    destroy() { if(audioTimer)clearInterval(audioTimer); },
  };
  const audioTimer=setInterval(()=>{try{store.refreshAudioStates()}catch(_){}},3000);
  return store;
}
function handleYukiBrowserAction(action) {
  const root=$("yuki-browser-root");
  const tab=activeTab();
  switch(String(action||"")){
    case "back": return goHistory(-1);
    case "home": return showHome();
    case "forward": return goHistory(1);
    case "reload": return reload();
    case "new-tab": return newTab().catch(console.error);
    case "close": if(tab) return closeTab(tab.id); break;
    case "reopen-tab": return reopenClosedTab();
    case "toggle-bookmark": return toggleBookmark();
    case "bookmarks": return openBookmarkManager();
    case "wisp-settings": case "connection-info": return openSettings();
    case "toggle-sidebar": return yukiBrowserView?.tabsApi.toggleSidebar();
    case "collapse-sidebar": return yukiBrowserView?.tabsApi.collapseSidebar();
    case "find": {const bar=root?.querySelector(".find-bar");if(bar){bar.style.display="flex";bar.querySelector("input")?.focus();}return;}
    case "find-next": return yukiBrowserView?.tabsApi.handleMenuAction("find-next") || storeFind(true);
    case "find-prev": return storeFind(false);
    case "find-close": {const bar=root?.querySelector(".find-bar");if(bar)bar.style.display="none";return;}
    case "toggle-bookmarkbar": {const bar=root?.querySelector(".bookmark-bar");bar?.classList.toggle("hidden");try{localStorage.setItem("dexx.yuki.bookmarkBarHidden",String(!!bar?.classList.contains("hidden")))}catch(_){}return;}
    case "split": return yukiBrowserView?.tabsApi.handleMenuAction("split");
    case "zoom-in": return yukiBrowserView?.tabsApi.handleMenuAction("zoom-in");
    case "zoom-out": return yukiBrowserView?.tabsApi.handleMenuAction("zoom-out");
    case "fullscreen": case "maximize": {const el=$("yuki-browser-root");if(document.fullscreenElement)document.exitFullscreen?.();else el?.requestFullscreen?.();return;}
    case "darkmode": return yukiBrowserView?.tabsApi.handleMenuAction("darkmode");
    case "new-window": return openCloakedPopout();
    case "new-private-window": status("Dexx does not currently provide an isolated private profile. Use a separate browser profile for private browsing.","failed");return;
    case "devtools": return toggleEruda();
    case "clear-data": return yukiBrowserView?.tabsApi.handleMenuAction("clear-data");
    case "adblock": case "adblock-toggle": status("Filtering controls are managed by the Dexx proxy configuration.","ready");return;
    case "screenshot": status("Screenshot capture is not available from this browser frame.","failed");return;
    case "google-lens": status("Lens integration is not available in Dexx yet.","failed");return;
    case "zoom-reset": return yukiBrowserView?.tabsApi.handleMenuAction("zoom-reset");
    case "history": return openDexxHistory();
    case "downloads": status("Downloads are handled by the browser download shelf; Dexx does not maintain a separate downloads database.","ready");return;
    case "palette": return openDexxCommandPalette();
    case "save-page": status("Page saving is not available for this proxy frame.","failed");return;
    case "skip-loading": {const overlay=root?.querySelector(".message-container");if(overlay)overlay.style.display="none";return;}
    case "pdf-close": {const pdf=root?.querySelector(".pdf-viewer-overlay");if(pdf)pdf.style.display="none";return;}
    case "open-blocking-log": status("The proxy request log is available in Dexx diagnostics, not the Yuki UI menu.","ready");return;
    case "main-menu": return;
    case "minimize": return;
    default: console.debug("[Dexx/Yuki UI] action",action);
  }
}
function openDexxHistory() {
  let visits=[];try{visits=JSON.parse(localStorage.getItem(STORAGE_KEY+":visits")||"[]")}catch(_){}
  let dialog=$("dexx-yuki-history");
  if(!dialog){dialog=document.createElement("dialog");dialog.id="dexx-yuki-history";dialog.className="dexx-yuki-panel";document.body.append(dialog);}
  dialog.replaceChildren();
  const head=document.createElement("header");head.innerHTML="<strong>Browsing history</strong>";const close=document.createElement("button");close.type="button";close.textContent="×";close.addEventListener("click",()=>dialog.close());head.append(close);dialog.append(head);
  const list=document.createElement("div");list.className="dexx-yuki-panel-list";
  if(!visits.length){const empty=document.createElement("p");empty.textContent="No browsing history yet.";list.append(empty);}
  for(const item of visits.slice(0,150)){const row=document.createElement("button");row.type="button";row.className="dexx-yuki-history-item";const title=document.createElement("strong");title.textContent=item.title||item.url;const url=document.createElement("small");url.textContent=item.url;row.append(title,url);row.addEventListener("click",()=>{dialog.close();navigate(activeTab(),item.url)});list.append(row);}
  dialog.append(list);if(!dialog.open)dialog.showModal();
}
function openDexxCommandPalette() {
  let dialog=$("dexx-yuki-palette");
  if(!dialog){dialog=document.createElement("dialog");dialog.id="dexx-yuki-palette";dialog.className="dexx-yuki-panel dexx-yuki-palette";document.body.append(dialog);}
  dialog.replaceChildren();const input=document.createElement("input");input.type="search";input.placeholder="Search commands…";input.className="dexx-yuki-palette-input";dialog.append(input);
  const commands=[["New tab",()=>newTab()],["Reload page",reload],["Back",()=>goHistory(-1)],["Forward",()=>goHistory(1)],["Bookmark this page",toggleBookmark],["Open settings",openSettings],["Open cloaked window",()=>openCloakedPopout()],["Open Eruda",()=>toggleEruda()],["Browsing history",openDexxHistory]];
  const list=document.createElement("div");list.className="dexx-yuki-panel-list";dialog.append(list);
  const render=()=>{list.replaceChildren();const q=input.value.toLowerCase();for(const [label,run] of commands.filter(x=>x[0].toLowerCase().includes(q))){const button=document.createElement("button");button.type="button";button.className="dexx-yuki-history-item";button.textContent=label;button.addEventListener("click",()=>{dialog.close();run()});list.append(button);}};
  input.addEventListener("input",render);input.addEventListener("keydown",e=>{if(e.key==="Escape")dialog.close();if(e.key==="Enter")list.querySelector("button")?.click()});render();if(!dialog.open)dialog.showModal();input.focus();
}

function storeFind(forward) { try {const q=$("yuki-browser-root")?.querySelector(".find-bar input")?.value||"";activeTab()?.frame.frame.contentWindow.find(q,false,!forward,true,false,true,false);}catch(_){} }
function mountYukiBrowser() {
  const host=$("yuki-browser-root");if(!host||yukiBrowserView)return;
  const initial=activeTab()?.url||"dexx://newtab";
  yukiBrowserView=buildBrowserView(host,{
    initialUrl:initial,appId:"n3xnDexxBrowser",instanceNum:1,
    onNavigate:value=>navigate(activeTab(),value),
    onAction:handleYukiBrowserAction,
    createTabsStore:createDexxYukiStore
  });
  if(yukiBrowserView.els?.minBtn)yukiBrowserView.els.minBtn.hidden=true;
  const backend=yukiBrowserView.els?.backendBtn?.closest?.(".backend-control, .backend-selector")||yukiBrowserView.els?.backendBtn;
  if(backend)backend.hidden=true;
  if(yukiBrowserView.els?.backendMenu)yukiBrowserView.els.backendMenu.hidden=true;
  // Reuse Dexx's existing about:blank Cloaked shell from the native toolbar.
  const actionGroup=yukiBrowserView.els?.actionGroup;
  if(actionGroup&&!actionGroup.querySelector('[data-dexx-action="cloaked"]')){
    const cloakButton=document.createElement("button");
    cloakButton.type="button";
    cloakButton.className="nav-action-btn dexx-cloaked-action";
    cloakButton.dataset.dexxAction="cloaked";
    cloakButton.title="Open current page in a Cloaked window";
    cloakButton.setAttribute("aria-label","Open current page in a Cloaked window");
    cloakButton.innerHTML='<i class="fa-solid fa-mask" aria-hidden="true"></i>';
    cloakButton.addEventListener("click",()=>openCloakedPopout());
    actionGroup.insertBefore(cloakButton,yukiBrowserView.els?.wispBtn||null);
  }
  const welcome=$("welcome");
  // The viewport is YukiOS's shared tab host: all persistent DexX proxy frames
  // remain direct children here, just like YukiOS's per-tab viewport iframes.
  Object.assign(yukiBrowserView.viewportContainer.style,{
    position:"relative",display:"flex",flexDirection:"column",flex:"1 1 auto",
    width:"100%",height:"100%",minHeight:"0",minWidth:"0",overflow:"hidden"
  });
  for(const tab of tabs)if(tab.frame?.frame){
    yukiBrowserView.viewportContainer.append(tab.frame.frame);
    setTabViewportVisible(tab,tab.id===activeId);
  }
  if(welcome){
    yukiBrowserView.viewportContainer.append(welcome);
    const showNewTab=!activeTab()?.url||activeTab()?.url==="dexx://newtab";
    welcome.hidden=!showNewTab;
    welcome.style.display=showNewTab?"flex":"none";
    welcome.style.zIndex=showNewTab?"2":"0";
  }
  status("Dexx Proxy ready · Yuki Browser UI","ready");
}

function showHome() {
  const tab = activeTab();
  if (!tab) return;
  navigate(tab, "dexx://newtab");
}
function openSettings({ syncUrl = true } = {}) {
  const dialog = $("settings");
  if (!dialog) return;
  if (!dialog.open) dialog.showModal();
  if (syncUrl && location.pathname !== "/dexx/settings") {
    history.pushState({ dexxSettings: true }, "", "/dexx/settings");
  }
}
function closeSettings() {
  const dialog = $("settings");
  if (dialog?.open) dialog.close();
}
function setupSettingsNavigation() {
  const dialog = $("settings");
  $("settings-open")?.addEventListener("click", () => openSettings());
  $("active-wisp")?.addEventListener("click", () => openSettings());
  $("settings-close")?.addEventListener("click", closeSettings);
  dialog?.addEventListener("close", () => {
    if (location.pathname === "/dexx/settings") {
      history.replaceState({}, "", "/dexx/");
    }
  });
  window.addEventListener("popstate", () => {
    if (location.pathname === "/dexx/settings") openSettings({ syncUrl: false });
    else if (dialog?.open) dialog.close();
  });
  if (/^\/dexx\/settings\/?$/i.test(location.pathname)) openSettings({ syncUrl: false });
}
function setupKeyboardShortcuts() {
  document.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    const mod = event.ctrlKey || event.metaKey;
    if (mod && key === "l") { event.preventDefault(); $("address").focus(); $("address").select(); }
    else if (mod && key === "t") { event.preventDefault(); newTab().catch(console.error); }
    else if (mod && key === "w") { event.preventDefault(); if (activeTab()) closeTab(activeId); }
    else if (mod && key === "r") { event.preventDefault(); reload(); }
    else if (mod && key === "d") { event.preventDefault(); toggleBookmark(); }
    else if (mod && event.shiftKey && key === "t") { event.preventDefault(); reopenClosedTab(); }
    else if (event.altKey && event.key === "ArrowLeft") { event.preventDefault(); goHistory(-1); }
    else if (event.altKey && event.key === "ArrowRight") { event.preventDefault(); goHistory(1); }
  });
}
function openProxyCookieDb() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open("dexx.01",1);
    request.onupgradeneeded=()=>{const db=request.result;for(const name of ["config","cookies","redirectTrackers","referrerPolicies","publicSuffixList"])if(!db.objectStoreNames.contains(name))db.createObjectStore(name);};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||new Error("Could not open Dexx proxy database"));
  });
}
function idbValue(request) {
  return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
}
async function readProxyCookies() {
  const db=await openProxyCookieDb();
  try {
    if(!db.objectStoreNames.contains("cookies"))return [];
    const tx=db.transaction("cookies","readonly"),store=tx.objectStore("cookies");
    const [keys,values]=await Promise.all([idbValue(store.getAllKeys()),idbValue(store.getAll())]);
    return keys.map((key,index)=>({key,value:values[index]}));
  } finally {db.close();}
}
async function replaceProxyCookies(entries) {
  const db=await openProxyCookieDb();
  try {
    if(!db.objectStoreNames.contains("cookies"))throw new Error("Dexx cookie store is unavailable");
    const tx=db.transaction("cookies","readwrite"),store=tx.objectStore("cookies");store.clear();
    for(const entry of entries||[])if(entry&&Object.prototype.hasOwnProperty.call(entry,"key"))store.put(entry.value,entry.key);
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||new Error("Cookie store update failed"));});
  } finally {db.close();}
}
async function refreshCookiePanel() {
  const host=$("dexx-cookie-list"),output=$("dexx-cookie-status");if(!host||!output)return;
  host.replaceChildren();output.textContent="Reading Dexx proxy cookie store…";
  try {
    const entries=await readProxyCookies();output.textContent=entries.length+" proxy cookie records stored in IndexedDB (dexx.01).";
    for(const entry of entries.slice(0,300)){
      const row=document.createElement("div");row.className="library-row";
      const name=document.createElement("strong");name.textContent=typeof entry.key==="string"?entry.key:JSON.stringify(entry.key);
      const detail=document.createElement("details");detail.style.gridColumn="1/-1";
      const summary=document.createElement("summary");summary.textContent="Inspect stored cookie record";
      const pre=document.createElement("pre");pre.textContent=JSON.stringify(entry.value,null,2);detail.append(summary,pre);
      const remove=document.createElement("button");remove.type="button";remove.textContent="Delete";remove.addEventListener("click",async()=>{try{const db=await openProxyCookieDb();try{const tx=db.transaction("cookies","readwrite");tx.objectStore("cookies").delete(entry.key);await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);});}finally{db.close();}refreshCookiePanel();}catch(error){output.textContent="Cookie delete failed: "+(error.message||error);}});
      row.append(name,remove,detail);host.append(row);
    }
    if(entries.length>300){const more=document.createElement("p");more.textContent="Showing the first 300 entries.";host.append(more);}
  } catch(error){output.textContent="Cookie store unavailable: "+(error.message||error);}
}
async function refreshStoragePanel() {
  const output=$("dexx-storage-status");if(!output)return;
  try {
    const estimate=await navigator.storage?.estimate?.()||{};
    const cachesList=await caches.keys();
    const fmt=value=>Number.isFinite(value)?(value/1048576).toFixed(1)+" MB":"unknown";
    output.textContent="Origin storage: "+fmt(estimate.usage)+" used / "+fmt(estimate.quota)+" quota · "+cachesList.filter(name=>/dexx|n3xn/i.test(name)).length+" Dexx/n3xn caches · persistent: "+(await navigator.storage?.persisted?.()?"yes":"no");
  } catch(error){output.textContent="Storage estimate unavailable: "+(error.message||error);}
}
async function clearDexxCaches() {
  const names=await caches.keys(),owned=names.filter(name=>/^(?:n3xn-dexx|dexx[.-]|n3xn-proxy)/i.test(name));
  for(const name of owned)await caches.delete(name);
  await refreshStoragePanel();status("Cleared "+owned.length+" Dexx-owned cache entries.","ready");
}
async function readDexxUserScriptForExport() {
  const db=await new Promise((resolve,reject)=>{const request=indexedDB.open("dexx.settings",1);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
  try {
    if(!db.objectStoreNames.contains("scripts"))return null;
    return await idbValue(db.transaction("scripts","readonly").objectStore("scripts").get("main"))||null;
  } finally {db.close();}
}
async function writeDexxUserScriptForImport(value) {
  const db=await new Promise((resolve,reject)=>{const request=indexedDB.open("dexx.settings",1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains("scripts"))request.result.createObjectStore("scripts");};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
  try {const tx=db.transaction("scripts","readwrite");tx.objectStore("scripts").put(value||{enabled:false,code:""},"main");await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);});} finally {db.close();}
}
function collectDexxLocalStorage() {
  const result={};
  for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&(key.startsWith("n3xn_dexx")||key.startsWith("n3xn_scramjet")||key.startsWith("dexx.")))result[key]=localStorage.getItem(key);}
  return result;
}
async function exportDexxProfile() {
  const output=$("dexx-file-status");
  try {
    flushState();
    const payload={format:"dexx",version:1,createdAt:new Date().toISOString(),browserState:readBrowserState(),quickPins,localStorage:collectDexxLocalStorage(),userScript:await readDexxUserScriptForExport(),proxyCookies:await readProxyCookies()};
    downloadDexxFile(payload,"Dexx-profile.dexX");
    output.textContent="Exported bookmarks, pins, supported settings, UserScript, and "+payload.proxyCookies.length+" proxy cookie records.";
  } catch(error){output.textContent="Export failed: "+(error.message||error);}
}
async function importDexxProfile(file) {
  const output=$("dexx-file-status");if(!file)return;
  try {
    const payload=decodeDexxFile(await file.text());
    if(payload.format!=="dexx"||payload.version!==1)throw new Error("Unsupported Dexx profile.");
    if(!confirm("Import this Dexx profile? Matching local settings, bookmarks, quick pins, UserScript, and proxy cookies will be replaced."))return;
    for(const [key,value] of Object.entries(payload.localStorage||{}))if((key.startsWith("n3xn_dexx")||key.startsWith("n3xn_scramjet")||key.startsWith("dexx."))&&typeof value==="string")localStorage.setItem(key,value);
    if(payload.browserState)localStorage.setItem(STORAGE_KEY,JSON.stringify(payload.browserState));
    if(Array.isArray(payload.quickPins)){
      quickPins=payload.quickPins.filter(pin=>pin&&typeof pin.url==="string").slice(0,100).map(pin=>({id:String(pin.id||"pin-"+Math.random().toString(36).slice(2)),title:String(pin.title||pin.url).slice(0,100),url:pin.url,description:String(pin.description||"").slice(0,300),favicon:String(pin.favicon||""),userScript:String(pin.userScript||""),userScriptEnabled:!!pin.userScriptEnabled}));
      saveQuickPins();loadQuickPins();
    }
    await writeDexxUserScriptForImport(payload.userScript||{enabled:false,code:"",frames:"both",runAt:"document-start",matches:"*",excludes:""});
    if(Array.isArray(payload.proxyCookies))await replaceProxyCookies(payload.proxyCookies);
    output.textContent="Import complete. Reloading Dexx to apply the imported profile…";
    setTimeout(()=>location.reload(),350);
  } catch(error){output.textContent="Import failed: "+(error.message||error);}
}
function initDexxDataTools() {
  $("dexx-cookie-refresh")?.addEventListener("click",refreshCookiePanel);
  $("dexx-cookie-clear")?.addEventListener("click",async()=>{if(!confirm("Clear all cookies stored by the Dexx proxy engine? This may sign you out of proxied sites."))return;try{await replaceProxyCookies([]);await refreshCookiePanel();}catch(error){$("dexx-cookie-status").textContent="Clear failed: "+(error.message||error);}});
  $("dexx-storage-refresh")?.addEventListener("click",refreshStoragePanel);
  $("dexx-cache-clear")?.addEventListener("click",async()=>{try{await clearDexxCaches();}catch(error){$("dexx-storage-status").textContent="Cache clear failed: "+(error.message||error);}});
  $("dexx-file-export")?.addEventListener("click",exportDexxProfile);
  $("dexx-file-import")?.addEventListener("click",()=>$("dexx-file-input")?.click());
  $("dexx-file-input")?.addEventListener("change",event=>importDexxProfile(event.target.files?.[0]));
  refreshCookiePanel();refreshStoragePanel();
}
async function restoreSession() {
  loadQuickPins();renderQuickPins();
  const saved = readBrowserState();
  if (saved) {
    bookmarks = saved.bookmarks;
    closedTabs = saved.closedTabs;
    renderBookmarks();
  }
  if (!saved?.tabs.length) {
    await newTab("dexx://newtab");
    return;
  }
  for (const record of saved.tabs) {
    await newTab(record.url || "dexx://newtab", { ...record, restore: true });
  }
  activeId = saved.activeId && tabs.some((tab) => tab.id === saved.activeId) ? saved.activeId : tabs[0]?.id;
  switchTab(activeId);
  status("Restored " + tabs.length + " tab" + (tabs.length === 1 ? "" : "s"), "ready");
}
async function boot() {
  const settings = createSettingsController(proxy, status);
  settings.init();
  windowControls = initWindowControls({
    getActiveTab: activeTab,
    onChange: () => { renderTabs(); persistState(); },
    actions: {
      toggleSettings: () => { const menu=$("site-settings-menu"); if(menu){menu.hidden=!menu.hidden;windowControls?.refresh();} },
      toggleF5: () => { const tab=activeTab(); if(tab)windowControls?.setSetting("extraInfo",!windowControls.getSettings(tab).extraInfo,"window"); },
      reload,
      back: () => goHistory(-1),
      forward: () => goHistory(1),
      newTab: () => newTab().catch(console.error),
      closeTab: () => { if(activeTab())closeTab(activeId); },
      home: showHome,
      bookmark: toggleBookmark,
      focusAddress: () => { $("address").focus(); $("address").select(); },
      cloakedPopout: () => openCloakedPopout(),
      devtools: () => toggleEruda(),
      reopenClosedTab
    }
  });
  initSettingsExtras().catch(error => {
    const output = $("userscript-status");
    if (output) output.textContent = "Settings tools failed to initialize: " + (error.message || error);
    console.error("[Dexx settings] embedded settings initialization failed:", error);
  });
  setupSettingsNavigation();
  $("devtools").addEventListener("click", async () => {
    try { await toggleEruda(); }
    catch (error) { status("Eruda failed: " + (error.message || error), "failed"); console.error(error); }
  });
  $("address-form").addEventListener("submit", (event) => { event.preventDefault(); navigate(activeTab(), $("address").value); });
  $("newtab-search-form")?.addEventListener("submit",event=>{event.preventDefault();const field=$("newtab-search");if(field?.value.trim())navigate(activeTab(),field.value);});
  $("new-tab").addEventListener("click", () => newTab().catch(console.error));
  $("back").addEventListener("click", () => goHistory(-1));
  $("forward").addEventListener("click", () => goHistory(1));
  $("reload").addEventListener("click", reload);
  $("home").addEventListener("click", showHome);
  $("bookmark").addEventListener("click", toggleBookmark);
  $("cloaked-popout-tab")?.addEventListener("click", () => openCloakedPopout());
  $("bookmark-manager-open")?.addEventListener("click",()=>openBookmarkManager());
  $("open-window-settings")?.addEventListener("click",()=>{closeSettings();$("site-settings-toggle")?.click();});
  $("bookmark-manager-close")?.addEventListener("click",()=> $("bookmark-manager-dialog")?.close());
  $("bookmark-editor")?.addEventListener("submit",saveBookmarkEditor);
  $("bookmark-manager-add-current")?.addEventListener("click",()=>fillBookmarkEditor({}));
  $("pin-add")?.addEventListener("click",()=>openPinEditor());
  $("pin-preset")?.addEventListener("change",event=>fillCloakPreset(event.target.value));
  $("pin-editor-form")?.addEventListener("submit",savePinEditor);
  $("pin-editor-cancel")?.addEventListener("click",()=> $("pin-editor-dialog")?.close());
  $("pin-editor-delete")?.addEventListener("click",removePinEditor);
  const presetSelect=$("pin-preset");
  if(presetSelect)for(const preset of CLOAK_PRESETS){const option=document.createElement("option");option.value=preset.id;option.textContent=preset.group+" · "+preset.label;presetSelect.append(option);}
  initDexxDataTools();
  loadQuickPins();renderQuickPins();
  document.querySelectorAll("[data-url]").forEach((button) => button.addEventListener("click", () => navigate(activeTab(), button.dataset.url)));
  // All keyboard shortcuts are opt-in and configured from D → Global settings.
  window.addEventListener("beforeunload", flushState);
  try {
    status("Initializing Dexx Proxy…");
    const preferredWisp = readSavedWisp();
    await proxy.initialize(preferredWisp ? { wisp: preferredWisp } : {});
    status("Dexx Proxy ready", "ready");
    // Mount the real browser viewport before creating any proxy frames.
    // Creating Scramjet iframes in the legacy hidden viewport can leave pages
    // loaded-but-unpainted after the Yuki browser shell takes ownership.
    mountYukiBrowser();
    if (popoutTarget) await newTab(popoutTarget);
    else await restoreSession();
    window.n3xnProxyBrowser = {
      tabs, navigate: (url) => navigate(activeTab(), url), newTab,
      openUrlInNewTab: (url) => newTab(url),
      getStatus: proxy.getStatus,
      getBookmarks: () => bookmarks.slice()
    };
    window.n3xn = window.n3xn || {};
    window.n3xn.proxyBrowser = window.n3xnProxyBrowser;
  } catch (error) {
    status("Backend failed: " + (error.message || error), "failed");
    console.error("[Dexx Proxy] startup failed:", error);
    $("welcome").hidden = false;
    $("welcome").style.display = "flex";
    const p = $("welcome").querySelector(".sub");
    if (p) p.textContent = "Dexx Proxy could not start: " + (error.message || error) + " · Open n3xn Eruda for details.";
  }
}
boot();
