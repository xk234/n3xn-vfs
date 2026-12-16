/* Shared DexX Eruda tool for the main VFS, runtime documents, and embedded app tools. */
const GLOBAL_KEY = "n3xn_dexx_window_defaults_v1";
const SITE_KEY = "n3xn_dexx_site_window_settings_v1";
const MEMORY_STORAGE = new WeakMap();
const DEFAULTS = Object.freeze({
  language:"en-US", region:"US", englishFirst:true, webrtc:"ask",
  cloak:true, brightness:100, contrast:100, saturation:100, zoom:100,
  graphics:"auto", extraInfo:true, fps:true,
  f5Location:true, f5Title:true, f5Network:true, f5Viewport:true,
  f5Mode:"hover-eruda", f5ShowCloak:false, f5ShowLanguage:true, f5ShowWebRTC:true,
  f5ShowHeading:true, f5TextColor:"#39ff14", f5TextOpacity:70, f5FontSize:24,
  f5Opacity:5, f5MaxHeight:70, f5DestinationLimit:32, deviceProfile:"auto"
});

function storageFor(win) {
  let current=win, best=null;
  for(let depth=0;depth<8;depth++){
    try {
      const candidate=current.localStorage;
      candidate.getItem(GLOBAL_KEY);best=candidate;
      if(!current.parent||current.parent===current)break;
      current=current.parent;
    } catch(_) {
      try { if(current.parent&&current.parent!==current){current=current.parent;continue;} } catch(__) {}
      break;
    }
  }
  try { if(win.opener&&win.opener!==win){const candidate=win.opener.localStorage;candidate.getItem(GLOBAL_KEY);best=candidate;} } catch(_) {}
  if(best)return best;
  // Opaque/blob documents and restrictive embedded contexts may deny storage.
  // Still register the tool with in-memory defaults rather than silently
  // omitting the DexX tab altogether.
  let memory=MEMORY_STORAGE.get(win);
  if(!memory){
    const values=new Map();
    memory={
      getItem(key){return values.has(String(key))?values.get(String(key)):null;},
      setItem(key,value){values.set(String(key),String(value));},
      removeItem(key){values.delete(String(key));}
    };
    MEMORY_STORAGE.set(win,memory);
  }
  return memory;
}
function readJson(storage,key,fallback) {
  try { const value=JSON.parse(storage.getItem(key)||"null");return value&&typeof value==="object"?value:fallback; }
  catch(_) { return fallback; }
}
function storageWindowLocation(win){let current=win;for(let i=0;i<8;i++){try{if(current.location?.origin&&current.location.origin!=="null")return current.location.href;if(!current.parent||current.parent===current)break;current=current.parent;}catch(_){break;}}return win.location.href;}
function targetUrl(win) {
  try { return new URL(win.document.querySelector('meta[name="xk-proxy-target"]')?.content||win.location.href); }
  catch(_) { return new URL(win.location.href); }
}
function emitSettings(win,settings) {
  const targets=new Set([win]);
  let current=win;
  for(let i=0;i<8;i++){try{if(!current.parent||current.parent===current)break;current=current.parent;targets.add(current);}catch(_){break;}}
  try{if(win.opener)targets.add(win.opener);}catch(_){}
  for(const target of targets)try{target.dispatchEvent(new target.CustomEvent("N3XN_DEXX_ERUDA_UI_SETTINGS",{detail:settings}));}catch(_){}
}
function make(tag,attrs={},label=""){
  const node=document.createElement(tag);
  for(const [key,value] of Object.entries(attrs))if(key==="className")node.className=value;else if(key==="value")node.value=value;else node.setAttribute(key,String(value));
  if(label)node.textContent=label;
  return node;
}

export function installDexXErudaTab(win=window,doc=win.document){
  if(!win||!doc||!win.eruda||win.eruda._isInit!==true)return false;
  const instance=win.eruda;
  if(instance.get?.("dexx")){win.__n3xnDexXErudaToolInstalled=true;return true;}
  // A previous registration can survive a failed Eruda panel mount. Retry if
  // the actual tool is absent instead of trusting the old boolean flag.
  win.__n3xnDexXErudaToolInstalled=false;
  const storage=storageFor(win);
  const url=targetUrl(win);let host=url.hostname.toLowerCase();
  if(!host){try{host=new URL(url.origin).hostname.toLowerCase();}catch(_){}}
  if(!host){try{host=new URL(storageWindowLocation(win)).hostname.toLowerCase();}catch(_){}}
  const global=()=>{const saved=readJson(storage,GLOBAL_KEY,{});if(saved.graphics==="performance"&&saved.graphicsProfileExplicit!==true){saved.graphics="auto";storage.setItem(GLOBAL_KEY,JSON.stringify(saved));}return {...DEFAULTS,...saved};};
  const site=()=>{const all=readJson(storage,SITE_KEY,{}),saved=all[host]||{};if(saved.graphics==="performance"&&saved.graphicsProfileExplicit!==true){saved.graphics="auto";all[host]=saved;storage.setItem(SITE_KEY,JSON.stringify(all));}return saved;};
  const current=()=>({...global(),...site()});
  try{
    instance.add({
      name:"DexX",
      init($el){
        const root=$el?.get?.(0)||$el?.[0]||$el?.el||$el;
        if(!root?.appendChild)throw new Error("Eruda did not provide a DexX tool root.");
        root.style.cssText="width:100%!important;height:100%!important;min-height:0!important;max-height:100%!important;overflow:auto!important;box-sizing:border-box!important;padding:0!important;margin:0!important;display:block!important;";
        const style=doc.createElement("style");
        style.textContent=`
          .n3xn-dexx-tab{min-height:100%;padding:12px;box-sizing:border-box;background:var(--n3xn-eruda-bg,#000000);color:var(--n3xn-eruda-text,#f2f4f8);font:12px/1.5 system-ui,sans-serif}
          .n3xn-dexx-tab *{box-sizing:border-box}.n3xn-dexx-tab header{display:flex;align-items:center;gap:9px;margin-bottom:12px}
          .n3xn-dexx-tab .mark{display:grid;place-items:center;width:34px;height:34px;border:1px solid var(--n3xn-eruda-accent,#ff334f);border-radius:10px;color:var(--n3xn-eruda-accent,#ff334f);font-weight:900;font-size:17px}
          .n3xn-dexx-tab h3{margin:0;font-size:15px}.n3xn-dexx-tab .muted{color:var(--n3xn-eruda-muted,#929ba8);font-size:10px}
          .n3xn-dexx-tab .card{margin:9px 0;padding:10px;border:1px solid var(--n3xn-eruda-border,#25364a);border-radius:9px;background:var(--n3xn-eruda-panel,#080b12)}
          .n3xn-dexx-tab label{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:8px 0}
          .n3xn-dexx-tab select,.n3xn-dexx-tab input{max-width:58%;min-width:0;background:var(--n3xn-eruda-code,#03060b);color:inherit;border:1px solid var(--n3xn-eruda-border,#25364a);border-radius:6px;padding:6px;font:inherit}
          .n3xn-dexx-tab input[type=checkbox]{min-width:0;accent-color:var(--n3xn-eruda-accent,#ff334f)}
          .n3xn-dexx-tab button{padding:8px 10px;border:1px solid var(--n3xn-eruda-border,#25364a);border-radius:7px;background:var(--n3xn-eruda-surface,#101722);color:inherit;font:inherit;cursor:pointer}
          .n3xn-dexx-tab button.primary{border-color:var(--n3xn-eruda-accent,#ff334f)}.n3xn-dexx-tab button:focus-visible{outline:2px solid var(--n3xn-eruda-accent,#ff334f)}
          .n3xn-dexx-tab .actions{display:flex;flex-wrap:wrap;gap:7px}.n3xn-dexx-tab .status{overflow-wrap:anywhere;margin-top:8px}
        `;
        const panel=doc.createElement("section");panel.className="n3xn-dexx-tab";
        panel.innerHTML=`
          <header><span class="mark">D</span><div><h3>DexX controls</h3><div class="muted">Shared settings · local-first · works in every Eruda shell</div></div></header>
          <div class="card"><div class="muted">INSPECTED DOCUMENT</div><div data-url></div><div class="muted" data-origin></div></div>
          <div class="card"><label>Settings scope<select data-scope><option value="global">Global defaults</option><option value="window">This site / window</option></select></label>
          <label>Graphics profile<select data-setting="graphics"><option value="auto">Auto (recommended)</option><option value="performance">Performance</option><option value="quality">Quality</option><option value="pixelated">Low-power / pixelated</option></select></label>
          <label>Language<select data-setting="language"><option value="en-US">English (US)</option><option value="en-GB">English (UK)</option><option value="es-ES">Spanish</option><option value="fr-FR">French</option><option value="de-DE">German</option><option value="ja-JP">Japanese</option><option value="ko-KR">Korean</option><option value="zh-CN">Chinese (Simplified)</option><option value="auto">Browser default</option></select></label>
          <label>Region<select data-setting="region"><option>US</option><option>GB</option><option>CA</option><option>AU</option><option>NZ</option><option>MX</option><option>BR</option><option>FR</option><option>DE</option><option>ES</option><option>JP</option><option>KR</option><option>CN</option></select></label>
          <label>Device profile<select data-setting="deviceProfile"><option value="auto">Auto-detect</option><option value="chromebook">Chromebook</option><option value="laptop">Laptop</option><option value="pc">PC / desktop</option><option value="phone">Phone</option><option value="tablet">Tablet</option><option value="ipod">iPod</option><option value="windows">Windows</option></select></label>
          <label>F5 behavior<select data-setting="f5Mode"><option value="hover-eruda">Show on Eruda hover</option><option value="always">Always show</option><option value="off">Off</option></select></label>
          <label>F5 text color <input type="text" data-setting="f5TextColor" maxlength="24"></label>
          <label>F5 text opacity <input type="range" min="10" max="100" step="5" data-setting="f5TextOpacity"></label>
          <label>F5 font size <input type="range" min="10" max="48" step="1" data-setting="f5FontSize"></label>
          <label>F5 background opacity <input type="range" min="0" max="30" step="1" data-setting="f5Opacity"></label>
          <label>F5 maximum height <input type="range" min="20" max="90" step="5" data-setting="f5MaxHeight"></label>
          <label>Show F5 language <input type="checkbox" data-setting="f5ShowLanguage"></label>
          <label>Show F5 WebRTC <input type="checkbox" data-setting="f5ShowWebRTC"></label>
          <label>Show F5 cloak status <input type="checkbox" data-setting="f5ShowCloak"></label>
          <label>Prefer English content <input type="checkbox" data-setting="englishFirst"></label>
          <label>WebRTC / media<select data-setting="webrtc"><option value="ask">Ask / browser default</option><option value="block">Block media capture</option><option value="allow">Allow media capture</option></select></label>
          <label>Page zoom<select data-setting="zoom"><option>75</option><option>90</option><option>100</option><option>110</option><option>125</option></select></label>
          <label>Brightness <input type="range" min="50" max="150" step="5" data-setting="brightness"></label>
          <label>Contrast <input type="range" min="50" max="150" step="5" data-setting="contrast"></label>
          <label>Saturation <input type="range" min="0" max="200" step="5" data-setting="saturation"></label>
          <label>Cloak windows <input type="checkbox" data-setting="cloak"></label>
          <label>F5 page information <input type="checkbox" data-setting="extraInfo"></label>
          <label>F5 FPS counter <input type="checkbox" data-setting="fps"></label>
          </div>
          <div class="actions"><button class="primary" data-action="save">Save settings</button><button data-action="auto">Reset graphics to Auto</button><button data-action="window">Open native window settings</button></div>
          <p class="muted status" data-status>Settings are stored locally and shared with accessible n3xn/DexX parent windows.</p>
        `;
        root.replaceChildren(style,panel);
        panel.style.cssText="display:block;visibility:visible;opacity:1;min-height:100%;";
        const scope=panel.querySelector("[data-scope]"),status=panel.querySelector("[data-status]");
        const controls=[...panel.querySelectorAll("[data-setting]")];
        const nativeWindow=()=>{let current=win;for(let i=0;i<8;i++){try{const control=current.document?.querySelector("#site-settings-toggle");if(control)return control;if(!current.parent||current.parent===current)break;current=current.parent;}catch(_){break;}}return null;};
        panel.querySelector("[data-url]").textContent=url.href.slice(0,700);
        panel.querySelector("[data-origin]").textContent="Origin: "+(url.origin||"opaque")+" · "+(host||"local document");
        const populate=()=>{
          const values=scope.value==="global"?global():current();
          for(const control of controls){const value=values[control.dataset.setting]??DEFAULTS[control.dataset.setting];if(control.type==="checkbox")control.checked=!!value;else control.value=String(value??"auto");}
        };
        const save=()=>{
          const values={};for(const control of controls)values[control.dataset.setting]=control.type==="checkbox"?control.checked:(control.type==="range"?Number(control.value):control.value);
          if(scope.value==="global"){
            const next={...global(),...values,graphicsProfileExplicit:true};storage.setItem(GLOBAL_KEY,JSON.stringify(next));
            emitSettings(win,next);status.textContent="Saved global DexX defaults. Accessible n3xn windows were notified.";
          }else{
            const all=readJson(storage,SITE_KEY,{});all[host]={...global(),...site(),...values,graphicsProfileExplicit:true};storage.setItem(SITE_KEY,JSON.stringify(all));
            emitSettings(win,{...global(),...all[host]});status.textContent="Saved settings for "+(host||"this local document")+".";
          }
        };
        scope.addEventListener("change",populate);
        panel.querySelector('[data-action="save"]').addEventListener("click",save);
        panel.querySelector('[data-action="auto"]').addEventListener("click",()=>{const graphics=panel.querySelector('[data-setting="graphics"]');graphics.value="auto";save();});
        panel.querySelector('[data-action="window"]').addEventListener("click",()=>{const control=nativeWindow();if(control){control.click();status.textContent="Opened native DexX window settings.";}else status.textContent="The native DexX browser menu is not present in this document; all core settings remain available above.";});
        win.addEventListener("storage",event=>{if(event.key===GLOBAL_KEY||event.key===SITE_KEY)populate();});
        populate();
      },
      show(){this._$el?.show?.();return this;},
      hide(){this._$el?.hide?.();return this;},
      destroy(){try{this._$el?.remove?.();}catch(_){}}
    });
    win.__n3xnDexXErudaToolInstalled=true;
    return true;
  }catch(error){try{win.console.warn("[DexX Eruda] Shared tab registration failed:",error);}catch(_){}return false;}
}
