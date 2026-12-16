const DEFAULTS = {
  language: "en-US", region: "US", englishFirst: true, webrtc: "block",
  cloak: true, brightness: 100, contrast: 100, saturation: 100, zoom: 100,
  graphics: "auto", dock: "bottom", buttonDock: "bottom-right", extraInfo: false, fps: false,
  f5Location: true, f5Title: true, f5Network: true, f5Viewport: true,
  deviceProfile: "auto", titleOverride: "", faviconOverride: ""
};
const $ = id => document.getElementById(id);
const SITE_PREFS_KEY = "n3xn_dexx_site_window_settings_v1";
const GLOBAL_PREFS_KEY = "n3xn_dexx_window_defaults_v1";
const IDENTITY_KEY = "n3xn_dexx_identity_overrides_v1";
const KEYBINDS_KEY = "n3xn_dexx_keybinds_v1";
const D_POSITION_KEY = "n3xn_dexx_d_position_v1";
const F5_POSITION_KEY = "n3xn_dexx_f5_position_v1";
const DEVICE_PROFILES = {
  laptop: { label:"Laptop", platform:"Win32", vendor:"Google Inc.", maxTouchPoints:0, userAgent:"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36" },
  pc: { label:"PC", platform:"Win32", vendor:"Google Inc.", maxTouchPoints:0, userAgent:"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Safari/537.36" },
  phone: { label:"Phone", platform:"Linux armv8l", vendor:"Google Inc.", maxTouchPoints:5, userAgent:"Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Mobile Safari/537.36" },
  ipod: { label:"iPod", platform:"iPod", vendor:"Apple Computer, Inc.", maxTouchPoints:5, userAgent:"Mozilla/5.0 (iPod touch; CPU iPhone OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1" },
  tablet: { label:"Tablet", platform:"iPad", vendor:"Apple Computer, Inc.", maxTouchPoints:5, userAgent:"Mozilla/5.0 (iPad; CPU OS 13_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0 Mobile/15E148 Safari/604.1" },
  chromebook: { label:"Chromebook", platform:"Linux x86_64", vendor:"Google Inc.", maxTouchPoints:0, userAgent:"Mozilla/5.0 (X11; CrOS x86_64 130.0.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36" },
  windows: { label:"Windows", platform:"Win32", vendor:"Google Inc.", maxTouchPoints:0, userAgent:"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36" }
};
function detectDeviceProfile() {
  const ua=navigator.userAgent||"", platform=navigator.userAgentData?.platform||navigator.platform||"";
  if(/iPod/i.test(ua))return "ipod";
  if(/iPad|Tablet/i.test(ua)||(/Mac/i.test(platform)&&navigator.maxTouchPoints>1))return "tablet";
  if(/iPhone|Android.*Mobile|Mobile/i.test(ua))return "phone";
  if(/CrOS/i.test(ua)||/Chrome OS/i.test(platform))return "chromebook";
  if(/Windows/i.test(ua)||/Win/i.test(platform))return (screen.width||innerWidth)>=1600?"pc":"laptop";
  if(/Mac/i.test(ua)||/Linux/i.test(ua))return (screen.width||innerWidth)>=1600?"pc":"laptop";
  return "laptop";
}
function resolveDeviceProfile(value) { const key=value&&value!=="auto"?value:detectDeviceProfile();return DEVICE_PROFILES[key]||DEVICE_PROFILES.laptop; }
let settingsScope = "global", keybindCapture = null, actionHandlers = {};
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
function readSettings(tab) { return { ...DEFAULTS, ...(settingsForUrl(tab?.url) || {}), ...(tab?.windowSettings || {}) }; }
function settingsForUrl(url) { const host=hostKey(url); const saved=host ? readSitePrefs()[host] : null; return saved && typeof saved === "object" ? { ...saved } : null; }
function saveSettings(tab, value) {
  if (!tab) return;
  tab.windowSettings = { ...DEFAULTS, ...value, graphicsProfileExplicit:true };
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
function readJson(key, fallback={}) { try { return JSON.parse(localStorage.getItem(key) || "null") || fallback; } catch (_) { return fallback; } }
function writeJson(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {} }
function applyStoredPosition(node, key) {
  const pos=readJson(key,null);if(!node||!pos||!Number.isFinite(pos.x)||!Number.isFinite(pos.y))return;
  const rect=node.getBoundingClientRect(),x=Math.max(0,Math.min(innerWidth-rect.width,pos.x)),y=Math.max(0,Math.min(innerHeight-rect.height,pos.y));
  Object.assign(node.style,{position:"fixed",left:x+"px",top:y+"px",right:"auto",bottom:"auto",margin:"0",transform:"none",touchAction:"none"});
  if(x!==pos.x||y!==pos.y)writeJson(key,{x,y});
}
function installDrag(node,key,onTap) {
  if(!node||node.dataset.dragReady==="1")return;node.dataset.dragReady="1";applyStoredPosition(node,key);let drag=null;
  node.addEventListener("pointerdown",event=>{if(event.button!==0||!event.isPrimary)return;const rect=node.getBoundingClientRect();drag={id:event.pointerId,sx:event.clientX,sy:event.clientY,x:rect.left,y:rect.top,moved:false};try{node.setPointerCapture(event.pointerId);}catch(_){}});
  node.addEventListener("pointermove",event=>{if(!drag||drag.id!==event.pointerId)return;const dx=event.clientX-drag.sx,dy=event.clientY-drag.sy;if(!drag.moved&&Math.hypot(dx,dy)<5)return;drag.moved=true;event.preventDefault();const rect=node.getBoundingClientRect(),x=Math.max(0,Math.min(innerWidth-rect.width,drag.x+dx)),y=Math.max(0,Math.min(innerHeight-rect.height,drag.y+dy));Object.assign(node.style,{position:"fixed",left:x+"px",top:y+"px",right:"auto",bottom:"auto",margin:"0",transform:"none",touchAction:"none"});writeJson(key,{x,y});});
  const finish=event=>{if(!drag||drag.id!==event.pointerId)return;const moved=drag.moved;drag=null;try{node.releasePointerCapture(event.pointerId);}catch(_){}if(moved){event.preventDefault();event.stopPropagation();}};
  node.addEventListener("pointerup",finish);node.addEventListener("pointercancel",finish);if(onTap)node.addEventListener("click",onTap);
}
function saveGlobalDefaults(){writeJson(GLOBAL_PREFS_KEY,{...DEFAULTS,graphicsProfileExplicit:true});}
function getKeybinds(){return readJson(KEYBINDS_KEY,{});}
function keybindLabel(binding){return binding?[binding.ctrl&&"Ctrl",binding.alt&&"Alt",binding.shift&&"Shift",binding.meta&&"Meta",binding.code].filter(Boolean).join("+"):"Not set";}
function isTypingTarget(target){return !!target?.closest?.("input,textarea,select,[contenteditable=true]");}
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
function positionSettingsMenu() {
  const menu=$("site-settings-menu"),button=$("dexx-floating-button");
  if(!menu||menu.hidden||!button||button.hidden)return;
  const margin=12,gap=10,rect=button.getBoundingClientRect();
  menu.style.position="fixed";
  menu.style.right="auto";
  menu.style.bottom="auto";
  menu.style.transform="none";
  menu.style.left="0px";
  menu.style.top="0px";
  const panel=menu.getBoundingClientRect();
  const width=Math.min(panel.width,Math.max(0,innerWidth-margin*2));
  const height=Math.min(panel.height,Math.max(0,innerHeight-margin*2));
  const left=Math.max(margin,Math.min(innerWidth-width-margin,rect.right-width));
  const above=rect.top-margin-gap;
  const below=innerHeight-rect.bottom-margin-gap;
  const placeAbove=above>=height||above>=below;
  const top=placeAbove
    ? Math.max(margin,rect.top-gap-height)
    : Math.min(innerHeight-margin-height,rect.bottom+gap);
  menu.style.left=Math.round(left)+"px";
  menu.style.top=Math.round(top)+"px";
  menu.style.maxHeight=Math.max(80,Math.floor(innerHeight-margin*2))+"px";
}
function renderFloatingButton(tab) {
  const button=$("dexx-floating-button"); if(!button)return;
  // Use a visible native glyph instead of the old bare "D" placeholder.
  button.textContent="⚙";
  button.setAttribute("aria-label","Open window settings");
  button.title="Window settings · drag to reposition";
  const dock=readSettings(tab).buttonDock || "bottom-right";
  button.hidden=dock==="hidden";
  button.className="dexx-floating-button dock-"+dock;
  applyStoredPosition(button,D_POSITION_KEY);
  const fallback=$("site-settings-toggle");
  if (fallback && tab?.shellManaged) { fallback.hidden=dock!=="hidden"; if(!fallback.hidden){applyStoredPosition(fallback,D_POSITION_KEY);} }
}
function applyToTab(tab) {
  if (!tab?.frame?.frame) return;
  const frame = tab.frame.frame, prefs = readSettings(tab);
  // The browser's outer tab iframe hosts a separate proxy-shell controller.
  // Relay the current window profile so its nested destination iframe receives
  // the same device, title, favicon, language, and privacy settings immediately.
  try { frame.contentWindow?.postMessage({type:"N3XN_DEXX_WINDOW_PREFS",settings:prefs},location.origin); } catch (_) {}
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
      const device=resolveDeviceProfile(prefs.deviceProfile);
      doc.documentElement.setAttribute("data-n3xn-device-profile",prefs.deviceProfile||"auto");
      try { win.__N3XN_REGION = prefs.region; win.__N3XN_DEVICE_PROFILE = prefs.deviceProfile||"auto"; } catch (_) {}
      try {
        Object.defineProperty(win.navigator, "language", { configurable:true, get:()=>lang });
        Object.defineProperty(win.navigator, "languages", { configurable:true, get:()=>[lang, lang.split("-")[0]] });
        Object.defineProperty(win.navigator, "userAgent", { configurable:true, get:()=>device.userAgent });
        Object.defineProperty(win.navigator, "appVersion", { configurable:true, get:()=>device.userAgent.slice(8) });
        Object.defineProperty(win.navigator, "platform", { configurable:true, get:()=>device.platform });
        Object.defineProperty(win.navigator, "vendor", { configurable:true, get:()=>device.vendor });
        Object.defineProperty(win.navigator, "maxTouchPoints", { configurable:true, get:()=>device.maxTouchPoints });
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
          englishFirst:!!current.englishFirst,
          deviceProfile:current.deviceProfile||"auto",
          userAgent:resolveDeviceProfile(current.deviceProfile).userAgent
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
  const hud=$("dexx-window-hud");if(!hud)return;const prefs=readSettings(tab);hud.hidden=!(prefs.extraInfo||prefs.fps);hud.className="dexx-window-hud";if(hud.hidden)return;
  const frame=tab?.frame?.frame,connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection,target=tab?.realUrl||tab?.url||"New tab";
  let title=tab?.title||"New tab",pageSize="—";
  try{let win=frame?.contentWindow,doc=frame?.contentDocument;for(let depth=0;depth<8&&doc;depth++){const inner=doc.querySelector("#n3xn-proxy-page");if(!inner)break;win=inner.contentWindow;doc=inner.contentDocument||doc;}if(doc){title=doc.title||title;pageSize=doc.documentElement.clientWidth+" × "+doc.documentElement.clientHeight;}}catch(_){}
  hud.replaceChildren();
  if(prefs.extraInfo){
    const info=el("div",{className:"hud-info","aria-label":"Drag F5 page details to reposition"});
    const lines=["F5 · DEXX PAGE INFO"];
    if(prefs.f5Title)lines.push("TITLE "+title);
    if(prefs.f5Location)lines.push("UNPROXIED LOCATION "+String(target));
    if(prefs.f5Viewport)lines.push("VIEWPORT "+pageSize);
    if(prefs.f5Network)lines.push("NETWORK "+(navigator.onLine?"online":"offline")+" · "+(connection?[connection.effectiveType||"unknown",connection.downlink?connection.downlink+" Mbps":"",connection.rtt?connection.rtt+" ms RTT":""].filter(Boolean).join(" · "):"connection info unavailable"));
    lines.push("LANG / REGION "+prefs.language+" · "+prefs.region,"WEBRTC "+prefs.webrtc.toUpperCase()+" · CLOAK "+(prefs.cloak?"ON":"OFF"));
    info.textContent=lines.join("\n");hud.append(info);installDrag(info,F5_POSITION_KEY);applyStoredPosition(info,F5_POSITION_KEY);
  }
  if(prefs.fps){const fps=el("div",{className:"hud-fps"});fps.textContent="FPS "+fpsValue;hud.append(fps);}
}
function updateFps() {
  rafCount++;
  const now=performance.now();
  if (now-lastFpsAt>=1000) { fpsValue=Math.round(rafCount*1000/(now-lastFpsAt||1000)); rafCount=0; lastFpsAt=now; const label=$("dexx-window-hud")?.querySelector(".hud-fps"); if(label)label.textContent="FPS "+fpsValue; }
  requestAnimationFrame(updateFps);
}
function renderControls() {
  const tab=getActiveTab(),prefs=settingsScope==="global"?DEFAULTS:readSettings(tab),host=$("site-settings-menu");if(!host)return;
  host.querySelectorAll("[data-setting]").forEach(control=>{const key=control.dataset.setting;if(control.type==="checkbox")control.checked=!!prefs[key];else control.value=String(prefs[key]);const out=host.querySelector('[data-output="'+key+'"]');if(out)out.textContent=String(prefs[key])+([ "brightness","contrast","saturation"].includes(key)?"%":"");});
  $("site-settings-title").textContent=settingsScope==="global"?"Global Dexx Settings":(tab?.url?"This Window · "+hostKey(tab.url):"This Window Settings");
  const scopeLabel=host.querySelector("[data-scope-label]");if(scopeLabel)scopeLabel.textContent=settingsScope==="global"?"GLOBAL DEFAULTS":"THIS WINDOW ONLY";
  const identity=readJson(IDENTITY_KEY,{}),titleInput=$("global-title-override"),faviconInput=$("global-favicon-override");
  if(titleInput&&document.activeElement!==titleInput)titleInput.value=identity.title||"";if(faviconInput&&document.activeElement!==faviconInput)faviconInput.value=identity.favicon||"";
  const cloak=$("site-cloak-toggle");if(cloak){cloak.textContent=tab?.shellManaged&&settingsScope==="window"?"Cloak shell: ON (pop-out)":(settingsScope==="global"?(prefs.cloak?"Default cloak: ON":"Default cloak: OFF"):(prefs.cloak?"Cloak tab: ON":"Cloak tab: OFF"));cloak.disabled=!!tab?.shellManaged&&settingsScope==="window";}
  const resetButton=$("site-reset-settings"),applyButton=$("site-apply-settings");if(resetButton)resetButton.textContent=settingsScope==="global"?"Reset global defaults":"Reset this window";if(applyButton)applyButton.textContent=settingsScope==="global"?"Save global defaults":"Apply to this window";
  host.querySelectorAll("[data-scope]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.scope===settingsScope)));
  renderFloatingButton(tab);renderHud(tab);
}
function buildControls() {
  const host=$("site-settings-menu");if(!host||host.dataset.ready==="1")return;
  const header=host.querySelector(".site-settings-head");
  if(header){const tabs=el("div",{className:"site-settings-scope"});for(const [scope,label] of [["global","Global settings"],["window","This Window"]]){const button=el("button",{type:"button","data-scope":scope},label);button.addEventListener("click",()=>{settingsScope=scope;renderControls();});tabs.append(button);}header.after(tabs);const badge=header.querySelector("span");if(badge)badge.dataset.scopeLabel="";}
  const addSelect=(key,label,options)=>{const select=el("select",{"data-setting":key});for(const [value,name] of options)select.append(el("option",{value},name));addField(host,label,select);};
  const addCheck=(key,label)=>{const input=el("input",{type:"checkbox","data-setting":key});const wrap=el("label",{className:"site-check"});wrap.append(input,el("span",{},label));host.append(wrap);};
  const addRange=(key,label,min,max)=>{const input=el("input",{type:"range",min:String(min),max:String(max),step:"5","data-setting":key});const field=el("label",{className:"site-field"});const head=el("span",{},label),out=el("output",{"data-output":key},"100%");head.append(out);field.append(head,input);host.append(field);};
  const section=label=>{const node=el("div",{className:"site-settings-section"});node.append(el("h3",{},label));host.append(node);return node;};
  section("Page behavior");addCheck("englishFirst","Prefer English pages and request English content where supported");addSelect("language","Language for this window",LANGUAGES);addSelect("region","Region",REGIONS.map(x=>[x,x]));addSelect("webrtc","WebRTC / camera / microphone",[["block","Block WebRTC and media capture"],["allow","Allow when the site requests it"]]);
  const cloak=el("button",{type:"button",id:"site-cloak-toggle",className:"site-cloak"},"Cloak tab: ON");host.append(cloak);
  section("Display and performance");addRange("brightness","Window brightness",35,150);addRange("contrast","Window contrast",50,150);addRange("saturation","Window color",0,200);addRange("zoom","Page zoom",75,125);addSelect("graphics","Graphics profile",[["auto","Automatic"],["performance","Performance"],["quality","Quality"],["pixelated","Low-power / pixelated"]]);addSelect("buttonDock","D button default position",[["bottom-right","Bottom right"],["bottom-left","Bottom left"],["left","Left side"],["right","Right side"],["top-right","Top right"],["top-left","Top left"],["hidden","Hidden"]]);
  section("F5 overlay");addCheck("extraInfo","Show F5 page information");addCheck("fps","Show VSync FPS");addCheck("f5Location","Show unproxied destination URL");addCheck("f5Title","Show real page title");addCheck("f5Viewport","Show page viewport");addCheck("f5Network","Show network status");
  section("Device compatibility");addSelect("deviceProfile","Request device profile",[["auto","Auto-detect this device"],["laptop","Laptop"],["pc","PC / desktop"],["phone","Phone"],["ipod","iPod"],["tablet","Tablet / iPad"],["chromebook","Chromebook"],["windows","Windows desktop"]]);
  const windowIdentity=section("This-window title / favicon");addField(windowIdentity,"Window tab title override",el("input",{type:"text","data-setting":"titleOverride",placeholder:"Blank = real page title"}));addField(windowIdentity,"Window favicon URL",el("input",{type:"url","data-setting":"faviconOverride",placeholder:"https://… · blank = real favicon"}));
  const identitySection=section("Global title / favicon overrides");addField(identitySection,"Global tab title override",el("input",{id:"global-title-override",type:"text",placeholder:"Blank = use real page title"}));addField(identitySection,"Global favicon image URL",el("input",{id:"global-favicon-override",type:"url",placeholder:"https://… · blank = iframe favicon"}));
  const identityActions=el("div",{className:"site-settings-actions"}),saveIdentity=el("button",{type:"button",className:"primary"},"Save title / favicon overrides"),clearIdentity=el("button",{type:"button"},"Clear overrides");identityActions.append(saveIdentity,clearIdentity);host.append(identityActions);
  saveIdentity.addEventListener("click",()=>{const value={title:String($("global-title-override")?.value||"").trim().slice(0,180),favicon:String($("global-favicon-override")?.value||"").trim().slice(0,1200)};if(value.favicon&&!/^(https?:|data:image\/)/i.test(value.favicon)){alert("Favicon must be an HTTP(S) image URL or data:image URL.");return;}writeJson(IDENTITY_KEY,value);onChange(getActiveTab());renderControls();});
  clearIdentity.addEventListener("click",()=>{writeJson(IDENTITY_KEY,{});renderControls();onChange(getActiveTab());});
  section("Global keybinds");const keyActions=[["toggleSettings","Toggle D settings"],["toggleF5","Toggle F5 overlay"],["reload","Reload page"],["back","Back"],["forward","Forward"],["newTab","New tab"],["closeTab","Close tab"],["home","New tab / Home"],["bookmark","Toggle bookmark"],["focusAddress","Focus address bar"],["cloakedPopout","Open Cloaked window"],["devtools","Toggle Eruda"],["reopenClosedTab","Reopen closed tab"]],keyList=el("div",{className:"site-keybind-list"});host.append(keyList);
  const renderKeybinds=()=>{keyList.replaceChildren();const saved=getKeybinds();for(const [action,label] of keyActions){const row=el("div",{className:"site-keybind-row"});row.append(el("span",{},label));const bind=el("button",{type:"button"},keybindLabel(saved[action]));bind.addEventListener("click",()=>{keybindCapture=action;bind.textContent="Press a key…";});const clear=el("button",{type:"button"},"×");clear.title="Clear keybind";clear.addEventListener("click",()=>{const next=getKeybinds();delete next[action];writeJson(KEYBINDS_KEY,next);renderKeybinds();});row.append(bind,clear);keyList.append(row);}};renderKeybinds();
  const actions=el("div",{className:"site-settings-actions"}),reset=el("button",{type:"button",id:"site-reset-settings"},"Reset global defaults"),apply=el("button",{type:"button",id:"site-apply-settings",className:"primary"},"Save global defaults");actions.append(reset,apply);host.append(actions);
  host.append(el("p",{className:"site-settings-note"},"Global settings are defaults for every Dexx window. This Window settings override them for the current page. D and F5 positions save globally and clamp after resizing. Keybinds are unassigned until recorded."));
  host.addEventListener("input",event=>{const control=event.target.closest("[data-setting]");if(!control)return;if(control.dataset.setting==="faviconOverride"&&control.value&&!( /^https?:/i.test(control.value)||control.value.startsWith("data:image/"))){control.setCustomValidity("Use an HTTP(S) or data:image favicon URL.");control.reportValidity();return;}control.setCustomValidity?.("");const value=control.type==="checkbox"?control.checked:(control.type==="range"?Number(control.value):control.value);if(settingsScope==="global"){DEFAULTS[control.dataset.setting]=value;saveGlobalDefaults();const tab=getActiveTab();if(tab)applyToTab(tab);}else{const tab=getActiveTab();if(!tab)return;const prefs=readSettings(tab);prefs[control.dataset.setting]=value;saveSettings(tab,prefs);applyToTab(tab);}const out=host.querySelector('[data-output="'+control.dataset.setting+'"]');if(out)out.textContent=control.value+(["brightness","contrast","saturation"].includes(control.dataset.setting)?"%":"");renderHud(getActiveTab());});
  host.addEventListener("change",event=>{const control=event.target.closest("[data-setting]");if(!control)return;const tab=getActiveTab();if(tab)applyToTab(tab);onChange(tab);});
  cloak.addEventListener("click",()=>{const tab=getActiveTab();if(settingsScope==="global"){DEFAULTS.cloak=!DEFAULTS.cloak;saveGlobalDefaults();if(tab)applyToTab(tab);renderControls();return;}if(!tab||tab.shellManaged)return;const prefs=readSettings(tab);prefs.cloak=!prefs.cloak;saveSettings(tab,prefs);applyToTab(tab);renderControls();try{tab.frame.frame.contentWindow.location.reload();}catch(_){}});
  reset.addEventListener("click",()=>{const tab=getActiveTab();if(settingsScope==="global"){Object.assign(DEFAULTS,{language:"en-US",region:"US",englishFirst:true,webrtc:"block",cloak:true,brightness:100,contrast:100,saturation:100,zoom:100,graphics:"auto",buttonDock:"bottom-right",extraInfo:false,fps:false,f5Location:true,f5Title:true,f5Network:true,f5Viewport:true,deviceProfile:"auto",titleOverride:"",faviconOverride:""});saveGlobalDefaults();}else if(tab){resetSiteSettings(tab);applyToTab(tab);}renderControls();});
  apply.addEventListener("click",()=>{const tab=getActiveTab();if(tab)applyToTab(tab);onChange(tab);host.hidden=true;host.classList.remove("floating-open");$("site-settings-toggle")?.setAttribute("aria-expanded","false");});
  document.addEventListener("keydown",event=>{
    if(keybindCapture){event.preventDefault();event.stopImmediatePropagation();if(event.key==="Escape"){keybindCapture=null;renderKeybinds();return;}if(["Shift","Control","Alt","Meta"].includes(event.key))return;const next=getKeybinds();next[keybindCapture]={code:event.code,ctrl:event.ctrlKey,alt:event.altKey,shift:event.shiftKey,meta:event.metaKey};writeJson(KEYBINDS_KEY,next);keybindCapture=null;renderKeybinds();return;}
    if(isTypingTarget(event.target)||event.repeat)return;const saved=getKeybinds();for(const [action,binding] of Object.entries(saved)){if(binding&&binding.code===event.code&&!!binding.ctrl===event.ctrlKey&&!!binding.alt===event.altKey&&!!binding.shift===event.shiftKey&&!!binding.meta===event.metaKey){event.preventDefault();actionHandlers[action]?.();break;}}
  },true);
  host.dataset.ready="1";
}
export function initWindowControls(options={}) {
  getActiveTab=options.getActiveTab||getActiveTab;onChange=options.onChange||onChange;actionHandlers=options.actions||actionHandlers;
  try{const saved=readJson(GLOBAL_PREFS_KEY,{});if(saved.graphics==="performance"&&saved.graphicsProfileExplicit!==true){saved.graphics="auto";writeJson(GLOBAL_PREFS_KEY,saved);}Object.assign(DEFAULTS,saved);}catch(_){}
  buildControls();
  const globalSave=$("global-window-defaults-save");
  if(globalSave){const lang=$("global-page-language"),region=$("global-page-region"),english=$("global-english-first");if(lang)lang.value=DEFAULTS.language;if(region)region.value=DEFAULTS.region;if(english)english.checked=DEFAULTS.englishFirst!==false;globalSave.addEventListener("click",()=>{DEFAULTS.language=lang?.value||"en-US";DEFAULTS.region=region?.value||"US";DEFAULTS.englishFirst=!!english?.checked;saveGlobalDefaults();const tab=getActiveTab();if(tab)applyToTab(tab);globalSave.textContent="Saved";setTimeout(()=>globalSave.textContent="Save language defaults",1400);});}
  const toggle=$("site-settings-toggle"),menu=$("site-settings-menu"),floating=$("dexx-floating-button");
  const showMenu=()=>{
    if(!menu)return;
    menu.hidden=!menu.hidden;
    menu.classList.toggle("floating-open",!menu.hidden);
    toggle?.setAttribute("aria-expanded",String(!menu.hidden));
    if(!menu.hidden){renderControls();requestAnimationFrame(positionSettingsMenu);}
  };
  toggle?.addEventListener("click",showMenu);
  if(floating)installDrag(floating,D_POSITION_KEY,showMenu);
  const fallback=$("site-settings-toggle");if(fallback&&getActiveTab()?.shellManaged)installDrag(fallback,D_POSITION_KEY);
  document.addEventListener("pointerdown",event=>{if(menu&&!menu.hidden&&!menu.contains(event.target)&&event.target!==toggle&&event.target!==floating){menu.hidden=true;menu.classList.remove("floating-open");toggle?.setAttribute("aria-expanded","false");}});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&menu){menu.hidden=true;menu.classList.remove("floating-open");toggle?.setAttribute("aria-expanded","false");}});
  window.addEventListener("resize",()=>{applyStoredPosition(floating,D_POSITION_KEY);applyStoredPosition($("dexx-window-hud")?.querySelector(".hud-info"),F5_POSITION_KEY);positionSettingsMenu();});
  requestAnimationFrame(updateFps);
  return {apply:applyToTab,refresh:renderControls,defaults:DEFAULTS,forUrl:settingsForUrl,getSettings:readSettings,setSetting:(key,value,scope="window")=>{if(scope==="global"){DEFAULTS[key]=value;saveGlobalDefaults();}else{const tab=getActiveTab();if(!tab)return;const prefs=readSettings(tab);prefs[key]=value;saveSettings(tab,prefs);applyToTab(tab);}renderControls();}};
}
