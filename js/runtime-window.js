/**
 * DexX-style runtime controller:
 * about:blank top window (inherits this VFS origin), directly written shell,
 * then the original runtime URL inside one unrestricted iframe.
 *
 * The controller is intentionally not a Blob or HTTPS document. Its frame has
 * no sandbox attribute, and the user's HTML is never rewritten here.
 */
let sharedRuntimeWindow = null;

const FRAME_ALLOW = [
  "accelerometer", "ambient-light-sensor", "autoplay", "battery", "bluetooth",
  "camera", "clipboard-read", "clipboard-write", "display-capture",
  "encrypted-media", "fullscreen", "gamepad", "geolocation", "gyroscope",
  "hid", "idle-detection", "magnetometer", "microphone", "midi", "payment",
  "picture-in-picture", "publickey-credentials-get", "screen-wake-lock",
  "serial", "usb", "web-share", "xr-spatial-tracking"
].map(feature => feature + " *").join("; ");

function safeScriptValue(value) {
  return JSON.stringify(String(value ?? "")).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

function controllerDocument(targetUrl, label) {
  const target = safeScriptValue(targetUrl);
  const fallback = safeScriptValue(label || "n3xn Runtime");
  const allow = FRAME_ALLOW.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<base href="/">
<meta name="theme-color" content="#000000">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icons/icon-192.png" type="image/png">
<title>n3xn Runtime</title>
<style>
html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#000}
#n3xn-runtime-frame{display:block;width:100%;height:100%;border:0;background:#000}
</style></head><body>
<iframe id="n3xn-runtime-frame" allow="${allow}" allowfullscreen referrerpolicy="no-referrer"></iframe>
<script>
(function(){
"use strict";
var TARGET=${target}, FALLBACK=${fallback};
var frame=document.getElementById("n3xn-runtime-frame");
var icon=document.createElement("link");icon.id="n3xn-runtime-favicon";icon.rel="icon";document.head.appendChild(icon);
var observer=null,lastTitle="",lastIcon="";
window.addEventListener("message",function(event){
 var data=event&&event.data;
 if(!data||event.source!==frame.contentWindow)return;
 // The shared runner bridge is relayed through this controller because the
 // actual project document lives one frame below the popout window.
 if(data.__n3xnRuntime===true){
  try{if(window.opener&&!window.opener.closed)window.opener.postMessage(data,"*");}catch(_){}
  return;
 }
 if(data.type!=="N3XN_FRAME_CONSOLE"||!data.record)return;
 try{if(window.opener&&!window.opener.closed)window.opener.postMessage(data,"*");}catch(_){}
 try{var level=["log","info","warn","error","debug","trace"].includes(data.record.level)?data.record.level:"log";console[level]("[runtime iframe]",...(data.record.args||[]));}catch(_){}
});
function syncIdentity(){
 try{
  var child=frame.contentDocument, childWindow=frame.contentWindow;
  if(!child||!childWindow||!child.documentElement)return;
  var title=child.title||FALLBACK;
  if(title!==lastTitle){lastTitle=title;document.title=title;}
  var node=child.querySelector('link[rel~="icon"],link[rel="shortcut icon"]');
  var href="";
  if(node){var raw=node.getAttribute("href")||node.href||"";if(raw)href=new URL(raw,childWindow.location.href).href;}
  if(href!==lastIcon){lastIcon=href;if(href)icon.href=href;else icon.removeAttribute("href");}
 }catch(_){/* Cross-origin documents cannot expose title/favicon to the controller. */}
}
function bootstrapFrame(){
 try{
  var child=frame.contentDocument, childWindow=frame.contentWindow;
  if(!child||!childWindow||!child.documentElement)return false;
  if(childWindow.__penguinErudaReady||childWindow.__penguinErudaLoading||
     child.querySelector('script[data-penguin-eruda-host],script[data-n3xn-runtime-devtools]'))return true;
  var script=child.createElement("script");
  script.src=new URL("/js/penguin-eruda.js",location.origin).href;
  script.async=false;
  script.dataset.penguinErudaHost="1";
  var nonce=document.querySelector("script[nonce]")?.nonce;
  if(nonce)script.nonce=nonce;
  (child.head||child.documentElement).appendChild(script);
  return true;
 }catch(error){
  console.debug("[n3xn runtime] Eruda cannot access this frame; browser origin policy may restrict it.",error);
  return false;
 }
}
function observeFrame(){
 try{
  if(observer)observer.disconnect();
  var child=frame.contentDocument;
  if(!child)return;
  observer=new MutationObserver(syncIdentity);
  observer.observe(child.documentElement||child,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["href","rel"]});
  syncIdentity();
 }catch(_){}
}
frame.addEventListener("load",function(){bootstrapFrame();observeFrame();});
frame.addEventListener("error",function(){document.title=FALLBACK;});
document.addEventListener("visibilitychange",syncIdentity);
var poll=setInterval(syncIdentity,250);
window.addEventListener("pagehide",function(){clearInterval(poll);if(observer)observer.disconnect();},{once:true});
window.__N3XN_RUNTIME_FRAME__=frame;
window.__N3XN_RUNTIME_STORAGE__={
 origin:location.origin,
 indexedDB:!!window.indexedDB,
 localStorage:(function(){try{return !!window.localStorage;}catch(_){return false;}})(),
 sessionStorage:(function(){try{return !!window.sessionStorage;}catch(_){return false;}})(),
 opfs:!!(navigator.storage&&navigator.storage.getDirectory),
 note:"The child Blob inherits this about:blank controller's creator origin; storage is origin-scoped."
};
document.title=FALLBACK;
frame.src=TARGET;
})();
</script></body></html>`;
}

/** Write the controller shell directly into an already-open about:blank window. */
export function writeN3xnRuntimeWindow(target, url, label = "Runtime") {
  if (!target || target.closed || !url) return null;
  try {
    target.document.open();
    target.document.write(controllerDocument(url, label));
    target.document.close();
    try { target.focus(); } catch (_) {}
    return target;
  } catch (error) {
    console.error("[n3xn runtime] Could not write controller window:", error);
    return null;
  }
}

/** Open about:blank synchronously, then directly write its controller shell. */
export function openN3xnRuntimeWindow(url, label = "Runtime", features) {
  if (!url) return null;
  // All execution modes share one persistent popout. Re-running another file
  // replaces its child document instead of spawning a second runtime window.
  let target = sharedRuntimeWindow;
  try { if (!target || target.closed) target = null; } catch (_) { target = null; }
  if (!target) {
    // Match DexX's ChromeOS/Chromium popup request instead of silently asking
    // for a normal tab. The controller remains an inherited-origin about:blank.
    const popupFeatures = features || "popup=yes,width=1100,height=800,resizable=yes";
    target = window.open("about:blank#N3XN_Runtime", "_blank", popupFeatures);
    if (!target) return null;
    sharedRuntimeWindow = target;
  }
  const written = writeN3xnRuntimeWindow(target, url, label);
  if (!written) {
    try { if (target.closed) sharedRuntimeWindow = null; } catch (_) { sharedRuntimeWindow = null; }
  }
  return written;
}
