/* Global Eruda theme engine. Styling is scoped to Eruda's own Shadow DOM; native launcher geometry stays untouched. */
export function createErudaAppearance(win=window){
 let settings={},root=null,style=null,timer=null;
 const css=()=>{if(!root||!style)return;const s=settings.theme||{},e=settings.erudaButton||{},n=(v,d,min,max)=>Math.max(min,Math.min(max,Number(v??d))),safe=(v,d)=>/^#[0-9a-f]{3,8}$/i.test(String(v||""))?v:d;
 const bg=safe(s.bg,"#020704"),panel=safe(s.panel,e.panelBackground||"#050d08"),surface=safe(s.surface,"#09170d"),raised=safe(s.raised,"#0d2112"),text=safe(s.text,"#c8ffd5"),muted=safe(s.muted,"#69a87b"),accent=safe(s.accent,e.accent||"#39ff14"),accent2=safe(s.accent2,"#00d978"),border=safe(s.border,"#174b27"),success=safe(s.success,"#39ff14"),warning=safe(s.warning,"#d6ff3f"),danger=safe(s.danger,"#ff496c"),code=safe(s.code,"#010503"),icon=safe(e.iconColor,accent),buttonBg=safe(e.background,bg);
 const alpha=Math.max(0,Math.min(1,(100-n(e.transparency,30,0,100))/100)),blur=n(s.blur,e.blur??12,0,24),radius=n(s.radius,8,0,24),font=String(s.font||"ui-monospace, monospace").replace(/[;{}]/g,"").slice(0,120),glow=s.glow!==false,gradient=!!s.gradient,animations=s.animations!==false;
 const next=`
 :host{color-scheme:${bg==="#eee9dc"||bg==="#f8f4e9"?"light":"dark"}}
 .eruda-container{z-index:2147483647!important;--n3xn-eruda-bg:${bg}!important;--n3xn-eruda-panel:${panel}!important;--n3xn-eruda-surface:${surface}!important;--n3xn-eruda-text:${text}!important;--n3xn-eruda-muted:${muted}!important;--n3xn-eruda-accent:${accent}!important;--n3xn-eruda-border:${border}!important}
 .eruda-entry-btn{z-index:2147483647!important;transform:none!important;translate:none!important;rotate:none!important;scale:none!important;touch-action:none!important;opacity:${n(e.opacity,100,0,100)/100}!important;background:${buttonBg}!important;border:${n(e.borderWidth,0,6)}px solid ${safe(e.borderColor,border)}!important;border-radius:${n(e.radius,15,0,30)}px!important;box-shadow:${e.shadow===false?"none":"0 5px 22px #0009"}!important}
 .eruda-entry-btn svg,.eruda-entry-btn svg *,.eruda-entry-btn .icon-tool,.eruda-entry-btn [class*="icon"]{color:${icon}!important;fill:${icon}!important;stroke:${icon}!important}
 .eruda-container{background:transparent!important;backdrop-filter:none!important}
 .eruda-container ._dev-tools{z-index:2147483647!important;background:${panel}!${""}important;background-color:rgba(${parseInt(panel.slice(1,3),16)},${parseInt(panel.slice(3,5),16)},${parseInt(panel.slice(5,7),16)},${alpha})!important;color:${text}!important;font-family:${font}!important;border:1px solid ${border}!important;border-radius:${radius}px!important;backdrop-filter:blur(${blur}px)!important;-webkit-backdrop-filter:blur(${blur}px)!important}

 .eruda-container ._dev-tools *{font-family:inherit}
 .monaco-editor,.monaco-editor .monaco-editor-background,.monaco-editor .margin,.monaco-editor .minimap{background-color:${code}!important;color:${text}!important}
 .monaco-editor .view-line,.monaco-editor .line-numbers,.monaco-editor .margin-view-overlays{color:${text}!important}
 .monaco-editor .cursor{border-color:${accent}!important}
 .monaco-editor .selected-text,.monaco-editor .view-overlays .current-line{background-color:${accent}22!important}
 .monaco-editor .suggest-widget,.monaco-editor .monaco-hover,.monaco-editor .parameter-hints-widget{background:${surface}!important;color:${text}!important;border-color:${border}!important}
 .monaco-editor .suggest-widget .selected{background:${raised}!important;color:${accent}!important}
 
 .eruda-container .eruda-tab,.eruda-container .eruda-tab .tab,.eruda-container .eruda-nav,.eruda-container .eruda-tools{background:${surface}!important;color:${text}!important;border-color:${border}!important}
 .eruda-container .eruda-tab .active,.eruda-container .eruda-tab .active:after,.eruda-container .active{border-color:${accent}!important;color:${accent}!important}
 .eruda-container input,.eruda-container textarea,.eruda-container select,.eruda-container .input{background:${code}!important;color:${text}!important;border-color:${border}!important;caret-color:${accent}!important}
 .eruda-container button{color:${text}!important;border-color:${border}!important}
 .eruda-container button:hover,.eruda-container .item:hover,.eruda-container .list-item:hover{background:${raised}!important}
 .eruda-container pre,.eruda-container code,.eruda-container .source,.eruda-container .console{background:${code}!important;color:${text}!important}
 .eruda-container a,.eruda-container .link{color:${accent2}!important}
 .eruda-container .success,.eruda-container [class*=success]{color:${success}!important}
 .eruda-container .warning,.eruda-container [class*=warning]{color:${warning}!important}
 .eruda-container .error,.eruda-container [class*=error]{color:${danger}!important}
 .eruda-container ._dev-tools ::selection{background:${accent}55!important;color:${text}!important}
 ${gradient?".eruda-container ._dev-tools{background-image:linear-gradient(145deg,"+panel+","+surface+")!important}":""}
 ${glow?".eruda-container .active,.eruda-entry-btn{filter:drop-shadow(0 0 5px "+accent+"55)}":""}
 ${animations?".eruda-container ._dev-tools *{transition:background-color .14s ease,border-color .14s ease,color .14s ease}":".eruda-container ._dev-tools *{transition:none!important;animation:none!important}"}
 ${s.compact?".eruda-container ._dev-tools{font-size:12px!important}.eruda-container .eruda-tab{padding-top:5px!important;padding-bottom:5px!important}":""}
 `;
 if(style.textContent!==next)style.textContent=next};
 function attach(){const outer=win.eruda?._$el?.get?.(0);if(!outer)return false;try{outer.style.setProperty("z-index","2147483647","important");for(const[k,v]of Object.entries({"--n3xn-eruda-bg":settings.theme?.bg||"#020704","--n3xn-eruda-panel":settings.theme?.panel||"#050d08","--n3xn-eruda-surface":settings.theme?.surface||"#09170d","--n3xn-eruda-raised":settings.theme?.raised||"#0d2112","--n3xn-eruda-text":settings.theme?.text||"#c8ffd5","--n3xn-eruda-muted":settings.theme?.muted||"#69a87b","--n3xn-eruda-accent":settings.theme?.accent||"#39ff14","--n3xn-eruda-border":settings.theme?.border||"#174b27","--n3xn-eruda-code":settings.theme?.code||"#010503","--n3xn-eruda-font":settings.theme?.font||"ui-monospace, monospace","--n3xn-eruda-radius":(settings.theme?.radius??8)+"px"}))outer.style.setProperty(k,v)}catch(_){}root=outer.shadowRoot||outer;if(!root)return false;if(!style||!style.isConnected){style=root.querySelector("[data-dexx-eruda-appearance]");if(!style){style=win.document.createElement("style");style.dataset.dexxErudaAppearance="1";root.appendChild(style)}}css();return true}
 function apply(value={}){settings={...settings,...(value||{})};return attach()}
 const onSettings=e=>apply(e.detail||{});win.addEventListener("N3XN_DEXX_ERUDA_UI_SETTINGS",onSettings);
 if(!attach()){let attempts=0;timer=win.setInterval(()=>{if(attach()||++attempts>=40){win.clearInterval(timer);timer=null}},250)}
 return{apply,destroy(){win.removeEventListener("N3XN_DEXX_ERUDA_UI_SETTINGS",onSettings);if(timer)win.clearInterval(timer);style?.remove();style=null;root=null}};
}