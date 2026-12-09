/**
 * PenguinProxy-style installed-app cloak shell for n3xn.
 *
 * In browser-reported installed display modes, the HTTPS entry document
 * becomes a blob: top-level shell. The original HTTPS n3xn URL is loaded
 * through the same nested-frame layers used by the PenguinProxy pop-out shell so the app, service worker,
 * OPFS, IndexedDB, and its real origin remain intact.
 *
 * This ports the shell/framing and live title/favicon synchronization only.
 * It intentionally does not port proxying, anti-monitoring, anti-close, or
 * page-interference scripts.
 */
import { getAppMode } from "./app-mode.js";

const SANDBOX =
  "allow-downloads allow-forms allow-modals allow-orientation-lock " +
  "allow-pointer-lock allow-popups allow-popups-to-escape-sandbox " +
  "allow-presentation allow-same-origin allow-scripts";
const ALLOW =
  "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; " +
  "picture-in-picture; web-share; fullscreen; microphone; camera; display-capture";

function escapeAttribute(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function buildWrapperDocument(appUrl, fallbackIcon) {
  const safeUrl = escapeAttribute(appUrl);
  const safeIcon = escapeAttribute(fallbackIcon);
  const sandbox = escapeAttribute(SANDBOX);
  const allow = escapeAttribute(ALLOW);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}
#n3xn-main{position:fixed;inset:0;width:100%;height:100%;border:0;background:#000}
</style>
</head>
<body>
<iframe id="n3xn-main" title="n3xn workspace" src="${safeUrl}"
 sandbox="${sandbox}" allow="${allow}" allowfullscreen
 referrerpolicy="no-referrer" loading="eager"></iframe>
<script>
(function(){
  const main=document.getElementById("n3xn-main");
  const fallback=${JSON.stringify(fallbackIcon)};
  let observer=null;

  function setTopChrome(title,iconUrl){
    const message = {
      type: "n3xn-cloak-chrome",
      title: String(title || "n3xn VFS"),
      iconUrl: String(iconUrl || fallback)
    };
    // postMessage works even when the optional xd:// document has a distinct origin.
    try { window.top.postMessage(message, "*"); } catch (_) {}
    try {
      const topDoc=window.top.document;
      topDoc.title=message.title;
      let icon=topDoc.querySelector("link#n3xn-cloak-icon");
      if(!icon){
        icon=topDoc.createElement("link");
        icon.id="n3xn-cloak-icon";
        icon.rel="icon";
        topDoc.head.appendChild(icon);
      }
      icon.href=message.iconUrl;
      let shortcut=topDoc.querySelector("link#n3xn-cloak-shortcut-icon");
      if(!shortcut){
        shortcut=topDoc.createElement("link");
        shortcut.id="n3xn-cloak-shortcut-icon";
        shortcut.rel="shortcut icon";
        topDoc.head.appendChild(shortcut);
      }
      shortcut.href=message.iconUrl;
    }catch(error){
      console.debug("[n3xn cloak] top-level chrome sync deferred:",error);
    }
  }

  function sync(){
    try{
      const doc=main.contentDocument;
      if(!doc)return;
      const title=doc.title||"n3xn VFS";
      const link=doc.querySelector('link[rel~="icon"],link[rel="shortcut icon"]');
      let iconUrl=fallback;
      if(link){
        try{
          const candidate=new URL(link.getAttribute("href")||link.href,main.contentWindow.location.href);
          if(["https:","data:","blob:"].includes(candidate.protocol))iconUrl=candidate.href;
        }catch(_){}
      }
      setTopChrome(title,iconUrl);
      if(observer)observer.disconnect();
      if(doc.documentElement&&typeof MutationObserver!=="undefined"){
        observer=new MutationObserver(sync);
        observer.observe(doc.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});
      }
    }catch(_){
      setTopChrome("n3xn VFS",fallback);
    }
  }

  main.addEventListener("load",sync);
  sync();
  setTopChrome("n3xn VFS",fallback);
})();
</script>
</body>
</html>`;
}

/**
 * Turn the current HTTPS document into a blob:-top shell only when the
 * browser reports an installed/app display mode. The nested HTTPS document
 * detects window.top !== window and therefore does not redirect again.
 */
export function activatePenguinStyleCloakShell({
  force = false,
  appUrl = globalThis.location?.href,
} = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { activated: false, reason: "no-window" };
  }
  if (window.top !== window) {
    return { activated: false, reason: "nested-frame" };
  }
  if (location.protocol === "blob:") {
    return { activated: false, reason: "already-in-blob-shell" };
  }
  if (!appUrl || !/^https:\/\//i.test(appUrl)) {
    return { activated: false, reason: "https-entry-required" };
  }

  const mode = getAppMode();
  if (!force && !mode.installedLike) {
    return { activated: false, reason: "not-installed-app-mode", mode };
  }

  const fallbackIcon = new URL("/icons/icon-192.png", location.origin).href;
  const wrapper = buildWrapperDocument(appUrl, fallbackIcon);
  const nestedWrapper = `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}#n3xn-wrapper{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head><body><iframe id="n3xn-wrapper" title="n3xn nested wrapper" srcdoc="${escapeAttribute(wrapper)}" sandbox="${escapeAttribute(SANDBOX)}" allow="${escapeAttribute(ALLOW)}" allowfullscreen referrerpolicy="no-referrer" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe></body></html>`;
  const wrapperAttribute = escapeAttribute(nestedWrapper);
  const shellHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#000000">
<title>n3xn VFS</title>
<link id="n3xn-cloak-icon" rel="icon" href="${escapeAttribute(fallbackIcon)}">
<link id="n3xn-cloak-shortcut-icon" rel="shortcut icon" href="${escapeAttribute(fallbackIcon)}">
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}
#n3xn-xd-shell{position:fixed;inset:0;width:100%;height:100%;border:0;background:#000}
</style>
</head>
<body>
<iframe id="n3xn-xd-shell" title="n3xn XD shell" src="xd://"
 sandbox="${escapeAttribute(SANDBOX)}" allow="${escapeAttribute(ALLOW)}"
 allowfullscreen referrerpolicy="no-referrer"
 style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>
<script>
(function(){
  const shell=document.getElementById("n3xn-xd-shell");
  const nestedMarkup=${JSON.stringify(nestedWrapper)};
  let filled=false;
  let attempts=0;
  function fill(doc){
    if(filled)return true;
    if(!doc||!doc.documentElement)return false;
    try{
      doc.open();
      doc.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}#n3xn-nested{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head><body><iframe id="n3xn-nested" title="n3xn nested shell" sandbox="${escapeAttribute(SANDBOX)}" allow="${escapeAttribute(ALLOW)}" allowfullscreen style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe></body></html>');
      doc.close();
      const nested=doc.getElementById("n3xn-nested");
      if(!nested)return false;
      nested.srcdoc=nestedMarkup;
      filled=true;
      window.__n3xnXDShellSupported=shell.getAttribute("src")==="xd://";
      window.__n3xnXDShellActive=true;
      return true;
    }catch(error){
      return false;
    }
  }
  function probe(){
    if(filled)return;
    attempts++;
    try{
      const doc=shell.contentDocument||shell.contentWindow?.document;
      if(fill(doc))return;
    }catch(_){}
    if(attempts<40){setTimeout(probe,25);return;}
    // Match PenguinProxy: retain xd:// when writable; only recover through
    // about:blank when the custom-scheme document cannot be gained.
    if(shell.getAttribute("src")==="xd://"){
      shell.addEventListener("load",()=>{
        try{fill(shell.contentDocument||shell.contentWindow?.document);}catch(_){}
      },{once:true});
      shell.src="about:blank";
    }
  }
  shell.addEventListener("load",probe);
  setTimeout(probe,80);
  window.addEventListener("message",function(event){
    const data=event.data;
    if(!data||data.type!=="n3xn-cloak-chrome")return;
    document.title=String(data.title||"n3xn VFS");
    let iconUrl="";
    try{
      const candidate=new URL(String(data.iconUrl||""),location.href);
      if(["https:","data:","blob:"].includes(candidate.protocol))iconUrl=candidate.href;
    }catch(_){}
    if(iconUrl){
      for(const id of ["n3xn-cloak-icon","n3xn-cloak-shortcut-icon"]){
        let icon=document.getElementById(id);
        if(!icon){icon=document.createElement("link");icon.id=id;icon.rel=id.endsWith("shortcut-icon")?"shortcut icon":"icon";document.head.appendChild(icon);}
        icon.href=iconUrl;
      }
    }
  });
})();
</script>
</body>
</html>`;

  try {
    const blobUrl = URL.createObjectURL(new Blob([shellHtml], { type: "text/html;charset=utf-8" }));
    window.__n3xnCloakShellUrl = blobUrl;
    location.replace(blobUrl);
    return { activated: true, mode, blobUrl };
  } catch (error) {
    console.error("[n3xn cloak] Could not activate blob shell:", error);
    return { activated: false, reason: "blob-shell-failed", error };
  }
}

// This module is intentionally loaded before the main app module.
export const cloakShellResult = activatePenguinStyleCloakShell({ force: !!globalThis.__N3XN_FORCE_PROXY_CLOAK });
