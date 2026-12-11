const DEFAULTS = {
  language: "en-US", region: "US", englishFirst: true, webrtc: "block",
  cloak: true, brightness: 100, contrast: 100, saturation: 100, zoom: 100,
  graphics: "auto", dock: "bottom", buttonDock: "bottom-right", extraInfo: false, fps: false
};
const $ = id => document.getElementById(id);
const SITE_PREFS_KEY = "n3xn_dexx_site_window_settings_v1";
const GLOBAL_PREFS_KEY = "n3xn_dexx_window_defaults_v1";
function readSitePrefs() { try { return JSON.parse(localStorage.getItem(SITE_PREFS_KEY) || "{}") || {}; } catch (_) { return {}; } }
function saveSitePrefs(value) { try { localStorage.setItem(SITE_PREFS_KEY, JSON.stringify(value)); } catch (_) {} }
function hostKey(url) { try { return new URL(url).hostname.toLowerCase(); } catch (_) { return ""; } }
const LANGUAGES = [
  ["en-US","English (United States)"],["en-GB","English (United Kingdom)"],["en-CA","English (Canada)"],
  ["es-ES","Spanish"],["fr-FR","French"],["de-DE","German"],["pt-BR","Portuguese"],["ja-JP","Japanese"],
  ["ko-KR","Korean"],["zh-CN","Chinese (Simplified)"],["zh-TW","Chinese (Traditional)"],["ar","Arabic"],
  ["hi-IN","Hindi"],["ru-RU","Russian"],["auto","Use browser default"]
];
const REGIONS = ["US","GB","CA","AU","NZ","IE","IN","MX","BR","FR","DE","ES","JP","KR","TW","CN","NL","SE","NO","SG"];
let getActiveTab = () => null;
let onChange = () => {};
let hudTimer = 0, rafCount = 0, fpsValue = 0, lastFpsAt = 0;
function readSettings(tab) { return { ...DEFAULTS, ...(tab?.windowSettings || {}) }; }
function settingsForUrl(url) { const host=hostKey(url); const saved=host ? readSitePrefs()[host] : null; return saved && typeof saved === "object" ? { ...saved } : null; }
function saveSettings(tab, value) {
  if (!tab) return;
  tab.windowSettings = { ...DEFAULTS, ...value };
  const host=hostKey(tab.url);
  if(host) { const all=readSitePrefs(); all[host]=tab.windowSettings; saveSitePrefs(all); }
  onChange(tab);
}
function resetSiteSettings(tab) {
  if (!tab) return;
  const host=hostKey(tab.url);
  if(host) { const all=readSitePrefs(); delete all[host]; saveSitePrefs(all); }
  tab.windowSettings=null;
  onChange(tab);
}
function el(tag, attrs = {}, text = "") {
  const node = document.createElement(tag);
  for (const [key,value] of Object.entries(attrs)) {
    if (key === "className") node.className = value;
    else if (key === "checked") node.checked = !!value;
    else if (key === "value") node.value = value;
    else node.setAttribute(key, value);
  }
  if (text) node.textContent = text;
  return node;
}
function addField(host, labelText, control) {
  const label = el("label", { className:"site-field" });
  label.append(el("span", {}, labelText), control); host.append(label); return control;
}
function renderFloatingButton(tab) {
  const button=$("dexx-floating-button"); if(!button)return;
  const dock=readSettings(tab).buttonDock || "bottom-right";
  button.hidden=dock==="hidden";
  button.className="dexx-floating-button dock-"+dock;
  const fallback=$("site-settings-toggle");
  if (fallback && tab?.shellManaged) fallback.hidden=dock!=="hidden";
}
function applyToTab(tab) {
  if (!tab?.frame?.frame) return;
  const frame = tab.frame.frame, prefs = readSettings(tab);
  frame.style.filter = "brightness("+prefs.brightness+"%) contrast("+prefs.contrast+"%) saturate("+prefs.saturation+"%)";
  frame.style.imageRendering = prefs.graphics === "pixelated" ? "pixelated" : "auto";
  frame.style.willChange = prefs.graphics === "performance" ? "transform" : "auto";
  frame.style.transform = prefs.graphics === "quality" ? "translateZ(0)" : "";
  frame.style.contain = prefs.graphics === "performance" ? "paint" : "";
  frame.style.zoom = (Number(prefs.zoom) || 100) + "%";
  // A standalone proxy pop-out is already the cloak shell. Do not mark its
  // inner content iframe as a new top-level tab or it will recursively shell.
  if (tab.shellManaged) frame.removeAttribute("data-n3xn-proxy-top-level");
  else if (prefs.cloak) frame.setAttribute("data-n3xn-proxy-top-level","1");
  else frame.removeAttribute("data-n3xn-proxy-top-level");
  const allowed = new Set(String(frame.getAttribute("allow") || "fullscreen; autoplay; clipboard-read; clipboard-write; gamepad").split(";").map(x=>x.trim()).filter(Boolean));
  for (const feature of ["camera","microphone","display-capture"]) allowed.delete(feature);
  const mediaPolicy = prefs.webrtc === "allow" ? ["camera","microphone","display-capture"] : ["camera 'none'","microphone 'none'","display-capture 'none'"];
  frame.setAttribute("allow", [...allowed, ...mediaPolicy].join("; "));
  try {
    const win = frame.contentWindow, doc = frame.contentDocument;
    if (doc?.documentElement) {
      const lang = prefs.language === "auto" ? ((navigator.language || "en").split("-")[0] + "-" + prefs.region) : prefs.language;
      doc.documentElement.lang = lang;
      doc.documentElement.setAttribute("data-n3xn-region", prefs.region);
      try { win.__N3XN_REGION = prefs.region; } catch (_) {}
      try {
        Object.defineProperty(win.navigator, "language", { configurable:true, get:()=>lang });
        Object.defineProperty(win.navigator, "languages", { configurable:true, get:()=>[lang, lang.split("-")[0]] });
      } catch (_) {}
      if (prefs.webrtc === "block") {
        try {
          if (win.RTCPeerConnection) Object.defineProperty(win, "RTCPeerConnection", { configurable:true, writable:true, value:undefined });
          if (win.webkitRTCPeerConnection) Object.defineProperty(win, "webkitRTCPeerConnection", { configurable:true, writable:true, value:undefined });
          if (win.navigator.mediaDevices?.getUserMedia) win.navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("WebRTC is disabled for this Dexx window.","NotAllowedError"));
        } catch (_) {}
      }
      // The page's own service-worker client supplies its per-window request language.
      const sendWindowPrefs = () => {
        const current = readSettings(tab);
        const currentLang = current.language === "auto" ? ((navigator.language || "en").split("-")[0] + "-" + current.region) : current.language;
        try { win.navigator.serviceWorker?.controller?.postMessage({
          type:"N3XN_DEXX_WINDOW_SETTINGS", language:currentLang, region:current.region,
          englishFirst:!!current.englishFirst
        }); } catch (_) {}
      };
      sendWindowPrefs();
      try {
        if (!win.__n3xnDexxLanguageSync) {
          win.__n3xnDexxLanguageSync = true;
          win.navigator.serviceWorker?.addEventListener("controllerchange", sendWindowPrefs);
          win.addEventListener("pageshow", sendWindowPrefs);
          win.addEventListener("focus", sendWindowPrefs);
          doc.addEventListener("visibilitychange", sendWindowPrefs);
        }
      } catch (_) {}
    }
  } catch (_) { /* A non-readable frame still receives frame-level visual/permission settings. */ }
  renderFloatingButton(tab);
  renderHud(tab);
}
function safeDisplayUrl(value) {
  try { const url=new URL(value); for(const key of [...url.searchParams.keys()]) if(/token|auth|signature|secret|api.?key|code/i.test(key)) url.searchParams.set(key,"[redacted]"); return url.href; } catch (_) { return String(value || "").slice(0,500); }
}
function renderHud(tab) {
  const hud = $("dexx-window-hud"); if (!hud) return;
  const prefs = readSettings(tab);
  hud.hidden = !(prefs.extraInfo || prefs.fps);
  hud.className = "dexx-window-hud dock-" + prefs.dock;
  if (hud.hidden) return;
  const frame = tab?.frame?.frame;
  let connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  let target = tab?.url || "New tab", title = tab?.title || "New tab";
  let pageSize = "—";
  try {
    const doc = frame?.contentDocument;
    if (doc) { title = doc.title || title; pageSize = doc.documentElement.clientWidth+" × "+doc.documentElement.clientHeight; }
  } catch (_) {}
  const rows = [];
  if (prefs.extraInfo) rows.push(
    ["PAGE", title],["URL", safeDisplayUrl(target)],["VIEWPORT", pageSize],
    ["CONNECTION", connection ? [connection.effectiveType || "unknown", connection.downlink ? connection.downlink+" Mbps" : "", connection.rtt ? connection.rtt+" ms RTT" : ""].filter(Boolean).join(" · ") : "Browser network info unavailable"],
    ["REGION / LANG", prefs.region+" · "+prefs.language],
    ["WEBRTC", prefs.webrtc.toUpperCase()],["CLOAK", prefs.cloak ? "ON" : "OFF"],
    ["DOCUMENT", (()=>{try{return frame.contentDocument.readyState;}catch(_){return "cross-origin";}})()],
    ["NETWORK", navigator.onLine ? "online" : "offline"],
    ["USER AGENT", navigator.userAgent],
    ["RESOURCES", (()=>{try{return frame.contentWindow.performance.getEntriesByType("resource").length+" loaded";}catch(_){return "unavailable";}})()],
    ["JS MEMORY", (()=>{try{const m=frame.contentWindow.performance.memory;return m?Math.round(m.usedJSHeapSize/1048576)+" / "+Math.round(m.jsHeapSizeLimit/1048576)+" MB":"not exposed";}catch(_){return "unavailable";}})()]
  );
  if (prefs.fps) rows.push(["FPS", String(fpsValue)+" (Dexx shell refresh)"]);
  hud.replaceChildren(...rows.map(([k,v]) => {
    const row=el("div",{className:"hud-row"}); row.append(el("b",{},k),el("span",{},v)); return row;
  }));
}
function updateFps() {
  rafCount++;
  const now=performance.now();
  if (now-lastFpsAt>=1000) { fpsValue=Math.round(rafCount*1000/(now-lastFpsAt||1000)); rafCount=0; lastFpsAt=now; renderHud(getActiveTab()); }
  requestAnimationFrame(updateFps);
}
function renderControls() {
  const tab=getActiveTab(), prefs=readSettings(tab), host=$("site-settings-menu");
  if (!host) return;
  host.classList.remove("anchor-bottom-right","anchor-bottom-left","anchor-left","anchor-right","anchor-top-right","anchor-top-left");
  host.classList.add("anchor-"+(prefs.buttonDock || "bottom-right"));
  host.querySelectorAll("[data-setting]").forEach(control => {
    const key=control.dataset.setting;
    if (control.type==="checkbox") control.checked=!!prefs[key];
    else control.value=String(prefs[key]);
    const output=host.querySelector('[data-output="'+key+'"]');
    if(output) output.textContent=String(prefs[key])+(["brightness","contrast","saturation"].includes(key)?"%":"");
  });
  $("site-settings-title").textContent = tab?.url ? "Site Settings · "+new URL(tab.url).hostname : "Window Settings";
  const cloak=$("site-cloak-toggle"); if(cloak) { cloak.textContent=tab?.shellManaged?"Cloak shell: ON (pop-out)":(prefs.cloak?"Cloak tab: ON":"Cloak tab: OFF"); cloak.disabled=!!tab?.shellManaged; }
  renderFloatingButton(tab);
  renderHud(tab);
}
function buildControls() {
  const host=$("site-settings-menu"); if(!host || host.dataset.ready==="1") return; host.dataset.ready="1";
  const addSelect=(key,label,options)=>{
    const select=el("select",{"data-setting":key});
    for(const [value,name] of options) select.append(el("option",{value},name));
    addField(host,label,select);
  };
  const addCheck=(key,label)=>{
    const input=el("input",{type:"checkbox","data-setting":key});
    const wrap=el("label",{className:"site-check"}); wrap.append(input,el("span",{},label)); host.append(wrap);
  };
  const addRange=(key,label,min,max)=>{
    const input=el("input",{type:"range",min:String(min),max:String(max),step:"5","data-setting":key});
    const field=el("label",{className:"site-field"});
    const head=el("span",{},label); const out=el("output",{"data-output":key},"100%");
    head.append(out); field.append(head,input); host.append(field);
  };
  addCheck("englishFirst","Prefer English pages and request English content where supported");
  addSelect("language","Language for this window",LANGUAGES);
  addSelect("region","Region",REGIONS.map(x=>[x,x]));
  addSelect("webrtc","WebRTC / camera / microphone", [["block","Block WebRTC and media capture"],["allow","Allow when the site requests it"]]);
  const cloak=el("button",{type:"button",id:"site-cloak-toggle",className:"site-cloak"},"Cloak tab: ON"); host.append(cloak);
  addRange("brightness","Window brightness",35,150);
  addRange("contrast","Window contrast",50,150);
  addRange("saturation","Window color",0,200);
  addRange("zoom","Page zoom",75,125);
  addSelect("graphics","Graphics profile",[["auto","Automatic"],["performance","Performance"],["quality","Quality"],["pixelated","Low-power / pixelated"]]);
  addSelect("dock","Info / FPS display position",[["bottom","Bottom"],["left","Left side"],["right","Right side"],["top","Top"],["hidden","Hidden"]]);
  addSelect("buttonDock","Dexx quick button position",[["bottom-right","Bottom right"],["bottom-left","Bottom left"],["left","Left side"],["right","Right side"],["top-right","Top right"],["top-left","Top left"],["hidden","Hidden"]]);
  addCheck("extraInfo","Display extra page and connection information (F5-style)");
  addCheck("fps","Show FPS counter");
  const actions=el("div",{className:"site-settings-actions"});
  const reset=el("button",{type:"button"},"Reset this window");
  const apply=el("button",{type:"button",className:"primary"},"Apply to this window");
  actions.append(reset,apply); host.append(actions);
  const note=el("p",{className:"site-settings-note"},"Per-tab controls. English preference sends an Accept-Language request hint; sites may ignore it. Cloaking reloads the current page when toggled. FPS measures the Dexx shell refresh loop, not the site's internal renderer.");
  host.append(note);
  host.addEventListener("input",event=>{
    const control=event.target.closest("[data-setting]"); if(!control)return;
    const tab=getActiveTab(); if(!tab)return;
    const prefs=readSettings(tab); prefs[control.dataset.setting]=control.type==="checkbox"?control.checked:(control.type==="range"?Number(control.value):control.value);
    saveSettings(tab,prefs); applyToTab(tab);
    const out=host.querySelector('[data-output="'+control.dataset.setting+'"]'); if(out)out.textContent=control.value+"%";
    if(control.dataset.setting==="dock") renderHud(tab);
    if(control.dataset.setting==="buttonDock") renderFloatingButton(tab);
  });
  host.addEventListener("change",event=>{
    const control=event.target.closest("[data-setting]"); if(!control)return;
    const tab=getActiveTab(); if(tab) {applyToTab(tab);onChange(tab);}
  });
  cloak.addEventListener("click",()=>{
    const tab=getActiveTab();if(!tab || tab.shellManaged)return;
    const prefs=readSettings(tab);prefs.cloak=!prefs.cloak;saveSettings(tab,prefs);applyToTab(tab);renderControls();
    try{tab.frame.frame.contentWindow.location.reload();}catch(_){}
  });
  reset.addEventListener("click",()=>{
    const tab=getActiveTab();if(!tab)return;resetSiteSettings(tab);applyToTab(tab);renderControls();
  });
  apply.addEventListener("click",()=>{
    const tab=getActiveTab();if(!tab)return;applyToTab(tab);onChange(tab);
    if(tab.url && !tab.localUrl) { try { tab.frame.frame.contentWindow.location.reload(); } catch (_) {} }
    $("site-settings-menu").hidden=true; $("site-settings-menu").classList.remove("floating-open"); $("site-settings-toggle")?.setAttribute("aria-expanded","false");
  });
}
export function initWindowControls(options={}) {
  getActiveTab=options.getActiveTab||getActiveTab; onChange=options.onChange||onChange;
  try { Object.assign(DEFAULTS, JSON.parse(localStorage.getItem(GLOBAL_PREFS_KEY) || "{}")); } catch (_) {}
  buildControls();
  const globalSave=$("global-window-defaults-save");
  if(globalSave) {
    const lang=$("global-page-language"), region=$("global-page-region"), english=$("global-english-first");
    if(lang) lang.value=DEFAULTS.language;
    if(region) region.value=DEFAULTS.region;
    if(english) english.checked=DEFAULTS.englishFirst !== false;
    globalSave.addEventListener("click",()=>{
      DEFAULTS.language=lang?.value || "en-US";
      DEFAULTS.region=region?.value || "US";
      DEFAULTS.englishFirst=!!english?.checked;
      try { localStorage.setItem(GLOBAL_PREFS_KEY,JSON.stringify({language:DEFAULTS.language,region:DEFAULTS.region,englishFirst:DEFAULTS.englishFirst})); } catch (_) {}
      const tab=getActiveTab();
      if(tab && !tab.windowSettings) applyToTab(tab);
      globalSave.textContent="Saved";
      setTimeout(()=>globalSave.textContent="Save language defaults",1400);
    });
  }
  const toggle=$("site-settings-toggle"), menu=$("site-settings-menu"), floating=$("dexx-floating-button");
  const showMenu=(fromFloat)=>{menu.hidden=!menu.hidden;toggle?.setAttribute("aria-expanded",String(!menu.hidden));menu.classList.toggle("floating-open",!!fromFloat&&!menu.hidden);if(!menu.hidden)renderControls();};
  toggle?.addEventListener("click",()=>showMenu(false));
  floating?.addEventListener("click",()=>showMenu(true));
  document.addEventListener("pointerdown",event=>{
    if(menu&&!menu.hidden&&!menu.contains(event.target)&&event.target!==toggle&&event.target!==floating){menu.hidden=true;menu.classList.remove("floating-open");toggle?.setAttribute("aria-expanded","false");}
  });
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&menu){menu.hidden=true;menu.classList.remove("floating-open");toggle?.setAttribute("aria-expanded","false");}});
  requestAnimationFrame(updateFps);
  return { apply:applyToTab, refresh:renderControls, defaults:DEFAULTS, forUrl:settingsForUrl };
}
