/* n3xn F5 overlay bridge — mirrors DexX FetchProxy branch s behavior. */
import { createF5Overlay } from "./f5-overlay.js";

const GLOBAL_KEY = "n3xn_dexx_window_defaults_v1";
const SITE_KEY = "n3xn_dexx_site_window_settings_v1";
const DEFAULTS = {
  f5Mode:"hover-eruda", extraInfo:true, fps:true,
  f5Location:true, f5Title:true, f5Network:true, f5Viewport:true,
  f5ShowHeading:true, f5ShowTitle:true, f5ShowLocation:true,
  f5ShowViewport:true, f5ShowNetwork:true, f5ShowLanguage:true,
  f5ShowWebRTC:true, f5ShowCloak:false, f5ShowFps:true,
  f5DestinationLimit:32, f5TextMode:"custom", f5TextColor:"#39ff14",
  f5TextOpacity:70, f5Background:"#000000", f5Opacity:5,
  f5Font:"custom", f5CustomFont:"sans-serif", f5FontSize:24,
  f5FontWeight:900, f5LineHeight:1.5, f5LetterSpacing:0,
  f5TextShadow:true, f5TextShadowValue:"0 1px 3px #000",
  f5BorderColor:"#174b27", f5BorderWidth:0, f5BorderStyle:"double",
  f5Shape:"rounded", f5Radius:20, f5Padding:15, f5PaddingX:15,
  f5Fit:"wide", f5MaxHeight:70, f5Shadow:true,
  f5ShadowValue:"0 6px 24px #000", f5Blur:5, f5Wrap:true,
  f5AutoFit:true, f5RememberPosition:true, f5PositionScope:"global",
  f5LockedOpacity:5, f5IdleOpacity:18, language:"en-US", region:"US",
  webrtc:"ask", cloak:true
};

function read(win,key,fallback){try{return JSON.parse(win.localStorage.getItem(key)||"null")??fallback}catch(_){return fallback}}
function mergeSettings(win,target){
  const global={...DEFAULTS,...read(win,GLOBAL_KEY,{})};
  let site={};
  try{site=read(win,SITE_KEY,{})[new URL(target).hostname.toLowerCase()]||{}}catch(_){}
  return {...global,...site};
}
function safeTarget(win){
  try{
    const meta=win.document.querySelector('meta[name="xk-proxy-target"]')?.content;
    const value=new URL(meta||win.location.href);
    value.username="";value.password="";
    for(const key of [...value.searchParams.keys()])if(/token|auth|signature|secret|api.?key|code/i.test(key))value.searchParams.set(key,"[redacted]");
    return value.href;
  }catch(_){return String(win.location.href||"").slice(0,500)}
}

export function installN3xnF5(win=window,doc=win.document){
  if(!win||!doc||win.__n3xnF5Bridge)return win?.__n3xnF5Bridge||null;
  win.__n3xnF5Bridge={state:"loading"};
  const target=safeTarget(win);
  const host=doc.createElement("div");
  host.id="n3xn-f5-overlay-host";
  host.style.cssText="position:fixed;inset:0;z-index:2147483647;pointer-events:none";
  const shadow=host.attachShadow?host.attachShadow({mode:"open"}):host;
  const style=doc.createElement("style");
  style.textContent=":host{all:initial}.f5{pointer-events:auto;z-index:2147483647!important}";
  const node=doc.createElement("div");node.className="f5";node.hidden=true;
  shadow.append(style,node);
  const mount=()=>{if(!host.isConnected)(doc.body||doc.documentElement).appendChild(host)};
  if(doc.body)mount();else doc.addEventListener("DOMContentLoaded",mount,{once:true});
  let settings=mergeSettings(win,target),overlay=null,anchor=null,hover=false,hideTimer=0,raf=0,observer=null,observedRoot=null;
  const roots=()=>{const outer=win.eruda?._$el?.get?.(0);return [outer?.shadowRoot,outer].filter(Boolean)};
  const findAnchor=()=>{for(const root of roots()){const el=root.querySelector?.(".eruda-entry-btn,.eruda-launcher,[data-eruda-entry],[class*=entry-btn]");if(el&&el!==node)return el}return null};
  const place=()=>{
    if(settings.f5Mode!=="hover-eruda"||!anchor?.isConnected)return;
    const a=anchor.getBoundingClientRect(),manual=node.dataset.f5ManualSize==="1";
    const w=manual?Math.min(node.getBoundingClientRect().width,win.innerWidth-16):Math.min(Math.max(360,a.width+180),Math.max(260,win.innerWidth-16));
    const h=Math.min(node.scrollHeight||110,win.innerHeight-16),gap=7;
    let x=a.left+a.width/2-w/2,y=a.top-h-gap;
    if(y<8)y=a.bottom+gap;if(y+h>win.innerHeight-8)y=Math.max(8,win.innerHeight-h-8);
    x=Math.max(8,Math.min(win.innerWidth-w,x));
    Object.assign(node.style,{position:"fixed",width:w+"px",maxWidth:"calc(100vw - 16px)",maxHeight:"min(70vh,640px)",left:x+"px",top:y+"px",right:"auto",bottom:"auto"});
  };
  const track=()=>{if(!hover){raf=0;return}place();raf=win.requestAnimationFrame(track)};
  const setHover=value=>{
    hover=!!value;if(raf){win.cancelAnimationFrame(raf);raf=0}if(hideTimer){win.clearTimeout(hideTimer);hideTimer=0}
    if(settings.f5Mode==="off"||(!settings.extraInfo&&!settings.fps)){node.hidden=true;overlay?.apply(settings);return}
    if(settings.f5Mode!=="hover-eruda"){node.hidden=false;overlay?.apply(settings);return}
    if(!hover){hideTimer=win.setTimeout(()=>{node.hidden=true;overlay?.apply(settings)},220);return}
    node.hidden=false;overlay?.apply(settings);place();win.requestAnimationFrame(place);raf=win.requestAnimationFrame(track);
  };
  const enter=()=>setHover(true),leave=()=>setHover(false);
  const bind=()=>{
    const outer=win.eruda?._$el?.get?.(0),root=outer?.shadowRoot||outer;
    if(root&&root!==observedRoot){observedRoot=root;observer?.disconnect();observer=new win.MutationObserver(bind);observer.observe(root,{childList:true,subtree:true});}
    const next=findAnchor();if(next===anchor)return;
    anchor?.removeEventListener("pointerenter",enter);anchor?.removeEventListener("pointerleave",leave);
    anchor?.removeEventListener("focus",enter);anchor?.removeEventListener("blur",leave);
    anchor=next;
    if(anchor){anchor.addEventListener("pointerenter",enter);anchor.addEventListener("pointerleave",leave);anchor.addEventListener("focus",enter);anchor.addEventListener("blur",leave)}
  };
  node.addEventListener("pointerenter",()=>{if(hideTimer)win.clearTimeout(hideTimer);hideTimer=0;hover=true});
  node.addEventListener("pointerleave",leave);
  // Observe Eruda itself, never the inspected page subtree. This avoids
  // running a MutationObserver on every game/animation DOM update (notably Eaglercraft).
  bind();
  win.addEventListener("resize",place);win.addEventListener("scroll",place,true);
  const apply=value=>{
    settings={...settings,...(value||{})};bind();
    if(settings.f5Mode==="off"){node.hidden=true}
    else if(settings.f5Mode==="hover-eruda"&&anchor){if(hover){node.hidden=!(settings.extraInfo||settings.fps);place()}else node.hidden=true}
    else{node.hidden=!(settings.extraInfo||settings.fps);Object.assign(node.style,{position:"fixed",left:"12px",right:"auto",top:"auto",bottom:"12px",width:"min(560px,calc(100vw - 24px))",maxWidth:"calc(100vw - 24px)",maxHeight:"min(70vh,640px)"})}
    overlay?.apply(settings);
  };
  import("./f5-overlay.js").then(({createF5Overlay})=>{
    if(win.__n3xnF5Bridge?.destroyed)return;
    overlay=createF5Overlay({win,doc,node,target});apply(settings);
    win.__n3xnF5Bridge={apply,destroy(){this.destroyed=true;observer?.disconnect();if(raf)win.cancelAnimationFrame(raf);if(hideTimer)win.clearTimeout(hideTimer);win.removeEventListener("resize",place);win.removeEventListener("scroll",place,true);anchor?.removeEventListener("pointerenter",enter);anchor?.removeEventListener("pointerleave",leave);overlay?.destroy();host.remove()}};
  }).catch(error=>{win.__n3xnF5Bridge={state:"error",error};try{win.console.warn("[n3xn F5] Overlay module failed:",error)}catch(_){}});
  win.addEventListener("N3XN_DEXX_ERUDA_UI_SETTINGS",event=>apply(event.detail||{}));
  win.addEventListener("storage",event=>{if(event.key===GLOBAL_KEY||event.key===SITE_KEY)apply(mergeSettings(win,target))});
  win.__n3xnF5Bridge.apply=apply;
  return win.__n3xnF5Bridge;
}
