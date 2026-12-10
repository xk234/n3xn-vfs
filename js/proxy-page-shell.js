/**
 * n3xn proxy-page cloak shell.
 *
 * The service worker injects this into proxied HTML. Only the actual browser
 * tab frame (marked by Dexx / n3xn_OS) or a directly opened top-level page is
 * wrapped. The inner page is reloaded once in an unmarked child frame, so its
 * scripts and relative URLs keep their normal proxy origin without recursive
 * cloak injection. Title and favicon are mirrored back to the outer document.
 */
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (document.documentElement?.hasAttribute("data-n3xn-proxy-shell")) return;

  let isTabRoot = window.top === window;
  try {
    isTabRoot = isTabRoot || !!window.frameElement?.hasAttribute("data-n3xn-proxy-top-level");
  } catch (_) {}
  if (!isTabRoot || document.contentType !== "text/html" || !/^https?:$/.test(location.protocol)) return;

  const bootstrapScript = document.currentScript;
  const proxyRoute = bootstrapScript?.dataset?.n3xnProxyUrl || "";
  const initialTargetUrl = bootstrapScript?.dataset?.n3xnTargetUrl || "";
  let targetUrl = proxyRoute;
  if (!targetUrl) {
    try { targetUrl = window.frameElement?.getAttribute("src") || ""; } catch (_) {}
  }
  if (!targetUrl) targetUrl = location.href;
  try { targetUrl = new URL(targetUrl, location.href).href; } catch (_) { targetUrl = location.href; }
  const initialTitle = document.title || "n3xn";
  const fallbackIcon = new URL("/icons/icon-192.png", location.origin).href;
  const escapeAttr = (value) => String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
  const nonce = bootstrapScript?.nonce || "";
  const nonceAttr = nonce ? ' nonce="' + escapeAttr(nonce) + '"' : "";
  const shell = `<!doctype html>
<html lang="en" data-n3xn-proxy-shell="1" data-n3xn-target-url="${escapeAttr(initialTargetUrl)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeAttr(initialTitle)}</title>
<link id="n3xn-proxy-icon" rel="icon" href="${escapeAttr(fallbackIcon)}">
<script src="/js/penguin-eruda.js" data-n3xn-runtime-devtools="1" data-n3xn-asset-base="${escapeAttr(location.origin + "/")}"${nonceAttr}></script>
<script src="/js/eruda-controls.js" data-n3xn-eruda-controls="1"${nonceAttr}></script>
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}
#n3xn-proxy-page{position:fixed;inset:0;width:100%;height:100%;border:0;background:#000}
</style>
</head>
<body>
<iframe id="n3xn-proxy-page" title="${escapeAttr(initialTitle)}" src="${escapeAttr(targetUrl)}" referrerpolicy="no-referrer" loading="eager"></iframe>
<script>
(function(){
  const page=document.getElementById("n3xn-proxy-page");
  const icon=document.getElementById("n3xn-proxy-icon");
  let observer=null;
  function sync(){
    try{
      const doc=page.contentDocument;
      if(!doc)return;
      const title=doc.title||"n3xn";
      document.title=title;
      page.title=title;
      const link=doc.querySelector('link[rel~="icon"],link[rel="shortcut icon"]');
      if(link){
        const href=new URL(link.getAttribute("href")||link.href,page.contentWindow.location.href);
        if(["https:","http:","data:","blob:"].includes(href.protocol))icon.href=href.href;
      }
      if(observer)observer.disconnect();
      if(doc.documentElement&&typeof MutationObserver!=="undefined"){
        observer=new MutationObserver(sync);
        observer.observe(doc.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});
      }
      try{window.parent.postMessage({type:"n3xn-proxy-page-chrome",title,iconUrl:icon.href,url:page.contentWindow.location.href||initialTargetUrl},"*");}catch(_){}
    }catch(_){}
  }
  page.addEventListener("load",sync);
  sync();
})();
</script>
</body>
</html>`;
  try {
    document.open();
    document.write(shell);
    document.close();
  } catch (error) {
    console.warn("[n3xn proxy cloak] Could not install the page shell:", error);
  }
})();