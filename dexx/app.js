import * as proxy from "../js/offline-proxy.js?v=popout-shuffle-1";
import { initWindowControls } from "./window-controls.js?v=dexx-window-controls-10";
import { createSettingsController, readSavedWisp } from "./modules/settings.js?v=dexx-browser-12";
import { toggleEruda } from "../js/eruda.js";
import { initSettingsExtras } from "./settings-page.js?v=dexx-browser-12";

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "n3xn_dexx_browser_state_v1";
const MAX_TABS = 20;
const MAX_HISTORY = 300;
const popoutTarget = new URLSearchParams(location.search).get("popoutUrl") || "";
const isPopoutWindow = !!popoutTarget;
const tabs = [];
let activeId = null;
let nextId = 1;
let bookmarks = [];
let closedTabs = [];
let saveTimer = null;
let windowControls = null;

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
  // Bare hostnames are intentionally not auto-prefixed. Enter a complete
  // URL (including https://) to navigate; other text is treated as a search.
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
  return !url || /^(https?:|vfs:|n3xn:|file:)/i.test(url) ? url : "";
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
        history: Array.isArray(tab.history) ? tab.history.slice(-80).map(safeStoredUrl).filter(Boolean) : [],
        historyIndex: Number.isInteger(tab.historyIndex) ? tab.historyIndex : -1,
        windowSettings: tab.windowSettings && typeof tab.windowSettings === "object" ? tab.windowSettings : null
      })).filter((tab) => tab.id > 0) : [],
      bookmarks: Array.isArray(value.bookmarks) ? value.bookmarks.slice(0, 200).filter((item) => item && safeStoredUrl(item.url)).map((item) => ({ url: safeStoredUrl(item.url), title: String(item.title || item.url).slice(0, 160) })) : [],
      closedTabs: Array.isArray(value.closedTabs) ? value.closedTabs.slice(0, 10).filter((item) => item && safeStoredUrl(item.url)).map((item) => ({ url: safeStoredUrl(item.url), title: String(item.title || item.url).slice(0, 160), favicon: safeStoredFavicon(item.favicon), history: Array.isArray(item.history) ? item.history.slice(-80).map(safeStoredUrl).filter(Boolean) : [], historyIndex: Number(item.historyIndex) || -1 })) : []
    };
  } catch (_) { return null; }
}
function flushState() {
  if (isPopoutWindow) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: 1, activeId, bookmarks, closedTabs: closedTabs.slice(0, 10),
      tabs: tabs.slice(0, MAX_TABS).map((tab) => ({
        id: tab.id, url: tab.url, title: tab.title, favicon: tab.favicon || "",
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
  for (const item of bookmarks) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "bookmark-chip"; button.textContent = item.title || item.url;
    button.title = item.url;
    button.addEventListener("click", () => navigate(activeTab(), item.url));
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      if (!confirm("Remove this bookmark?")) return;
      bookmarks = bookmarks.filter((bookmark) => bookmark.url !== item.url);
      renderBookmarks(); updateBookmarkButton(); persistState();
    });
    host.append(button);
  }
}
function updateBookmarkButton() {
  const tab = activeTab();
  const button = $("bookmark");
  if (!button) return;
  const saved = !!tab && bookmarks.some((item) => item.url === tab.url);
  button.textContent = saved ? "★" : "☆";
  button.setAttribute("aria-pressed", String(saved));
  button.title = saved ? "Remove bookmark (Ctrl+D)" : "Bookmark this page (Ctrl+D)";
}
function toggleBookmark() {
  const tab = activeTab();
  if (!tab?.url) return;
  const index = bookmarks.findIndex((item) => item.url === tab.url);
  if (index >= 0) bookmarks.splice(index, 1);
  else bookmarks.unshift({ url: tab.url, title: tab.title || tab.url });
  renderBookmarks(); updateBookmarkButton(); persistState();
  status(index >= 0 ? "Bookmark removed" : "Page bookmarked", "ready");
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
function switchTab(id) {
  activeId = id;
  const active = tabs.find((tab) => tab.id === id) || null;
  for (const tab of tabs) tab.frame.frame.hidden = tab.id !== id || !tab.url;
  $("welcome").hidden = !!active?.url;
  renderTabs(); updateControls(); persistState();
}
async function newTab(url = "", options = {}) {
  if (tabs.length >= MAX_TABS) {
    status("Tab limit reached (" + MAX_TABS + ")", "failed");
    return null;
  }
  const id = Number(options.id) || nextId++;
  nextId = Math.max(nextId, id + 1);
  let framePolicy = {};
  try { framePolicy = JSON.parse(localStorage.getItem("dexx.framePolicy") || "{}") || {}; } catch (_) {}
  const frameOptions = {
    title: "n3xn browser tab",
    allow: String(framePolicy.allow || "fullscreen; autoplay; clipboard-read; clipboard-write; gamepad"),
    allowFullscreen: framePolicy.allowFullscreen !== false,
    // Mark this as a first-party Dexx tab so the injected proxy cloak can
    // wrap this frame even though it is nested inside the browser UI.
    proxyTopLevel: true
  };
  if (framePolicy.sandboxEnabled) frameOptions.sandbox = String(framePolicy.sandbox || "allow-scripts allow-same-origin allow-forms allow-popups");
  const frame = await proxy.createFrame($("viewport"), "", frameOptions);
  frame.frame.classList.add("browser-frame");
  frame.frame.hidden = true;
  const tab = {
    id, frame, url: "", realUrl: "", title: options.title || "New tab", favicon: options.favicon || "", _faviconFallbackAllowed: false,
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
  status("Navigating…");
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
  closedTabs.unshift({ url: tab.url, title: tab.title, favicon: tab.favicon || "", history: tab.history.slice(-80), historyIndex: tab.historyIndex });
  closedTabs = closedTabs.slice(0, 10);
  try { tab.frame.frame.remove(); } catch (_) {}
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
  if (!tab) return;
  try { tab.frame.frame.contentWindow?.location.reload(); }
  catch (_) { tab.frame.go(tab.url); }
}
function openPopout() {
  const tab=activeTab();if(!tab?.url){status("There is no active page to pop out.","failed");return;}
  let prefs={};try{prefs=JSON.parse(localStorage.getItem("dexx.popoutPrefs")||"{}")||{};}catch(_){}
  const width=Math.max(480,Math.min(2400,Number(prefs.width)||1100)),height=Math.max(360,Math.min(1600,Number(prefs.height)||800));
  const features="popup=yes,width="+width+",height="+height+",resizable="+(prefs.resizable===false?"no":"yes");
  const url=new URL("/dexx/popout.html",location.origin);url.searchParams.set("url",proxy.encodePopoutTarget(tab.realUrl||tab.url));
  const opened=window.open(url.href,"n3xn-dexx-popout",features);
  if(!opened)status("Pop-out blocked by the browser. Allow pop-ups for this site and retry.","failed");
}
function openCloakedPopout() {
  const tab=activeTab();if(!tab?.url){status("There is no active page to cloak-pop out.","failed");return;}
  let prefs={};try{prefs=JSON.parse(localStorage.getItem("dexx.popoutPrefs")||"{}")||{};}catch(_){}
  const width=Math.max(480,Math.min(2400,Number(prefs.width)||1100)),height=Math.max(360,Math.min(1600,Number(prefs.height)||800));
  const features="popup=yes,width="+width+",height="+height+",resizable="+(prefs.resizable===false?"no":"yes");
  const shellUrl=new URL("/dexx/popout.html",location.origin);
  shellUrl.searchParams.set("url",proxy.encodePopoutTarget(tab.realUrl||tab.url));
  shellUrl.searchParams.set("aboutblank","1");
  const popup=window.open("about:blank","_blank",features);
  if(!popup){status("Cloaked pop-out blocked. Allow pop-ups for this site and retry.","failed");return;}
  const src=shellUrl.href.replace(/&/g,"&amp;").replace(/"/g,"&quot;");
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Loading cloaked window…</title><link id="n3xn-aboutblank-icon" rel="icon" href="/icons/icon-192.png"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}#n3xn-aboutblank-frame{position:fixed;inset:0;width:100%;height:100%;border:0;background:#000}</style></head><body><iframe id="n3xn-aboutblank-frame" title="Cloaked Dexx pop-out" src="'+src+'"></iframe><script>(function(){const frame=document.getElementById("n3xn-aboutblank-frame"),icon=document.getElementById("n3xn-aboutblank-icon");window.addEventListener("message",event=>{const data=event.data;if(event.origin!==location.origin||event.source!==frame.contentWindow||data?.type!=="n3xn-aboutblank-cloak")return;if(data.title)document.title=String(data.title).slice(0,180);if(data.iconUrl&&/^(https?:|data:image\\/)/i.test(data.iconUrl))icon.href=data.iconUrl;});})();</script></body></html>';
  try{popup.document.open();popup.document.write(html);popup.document.close();status("Opened current page in an about:blank cloaked window.","ready");}
  catch(error){try{popup.close();}catch(_){}status("Could not initialize the cloaked pop-out: "+(error.message||error),"failed");}
}
function showHome() {
  const tab = activeTab();
  if (!tab) return;
  tab.url = ""; tab.title = "New tab"; tab.history = []; tab.historyIndex = -1;
  tab.frame.frame.src = "about:blank";
  $("welcome").hidden = false;
  updateControls(); renderTabs(); status("New tab", "ready"); persistState();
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
async function restoreSession() {
  const saved = readBrowserState();
  if (!saved?.tabs.length) {
    await newTab();
    return;
  }
  bookmarks = saved.bookmarks;
  closedTabs = saved.closedTabs;
  renderBookmarks();
  for (const record of saved.tabs) {
    await newTab(record.url, { ...record, restore: true });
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
      popout: openPopout,
      cloakedPopout: openCloakedPopout,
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
  $("new-tab").addEventListener("click", () => newTab().catch(console.error));
  $("back").addEventListener("click", () => goHistory(-1));
  $("forward").addEventListener("click", () => goHistory(1));
  $("reload").addEventListener("click", reload);
  $("home").addEventListener("click", showHome);
  $("bookmark").addEventListener("click", toggleBookmark);
  $("popout-tab")?.addEventListener("click", openPopout);
  $("cloaked-popout-tab")?.addEventListener("click", openCloakedPopout);
  document.querySelectorAll("[data-url]").forEach((button) => button.addEventListener("click", () => navigate(activeTab(), button.dataset.url)));
  // All keyboard shortcuts are opt-in and configured from D → Global settings.
  window.addEventListener("beforeunload", flushState);
  try {
    status("Initializing Dexx Proxy…");
    const preferredWisp = readSavedWisp();
    await proxy.initialize(preferredWisp ? { wisp: preferredWisp } : {});
    status("Dexx Proxy ready", "ready");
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
    const p = $("welcome").querySelector(".sub");
    if (p) p.textContent = "Dexx Proxy could not start: " + (error.message || error) + " · Open n3xn Eruda for details.";
  }
}
boot();
