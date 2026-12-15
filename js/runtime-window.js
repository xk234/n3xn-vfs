/**
 * n3xn external runtime window chrome.
 * All VFS-created popouts use the same lightweight app-style top bar.
 */
export function openN3xnRuntimeWindow(url, label = "Runtime", features) {
  const target = window.open("about:blank", "_blank", features);
  if (!target) return null;

  const title = String(label || "Runtime");
  const safeTitle = title.replace(/[&<>"']/g, (c) => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[c]);
  const doc = target.document;
  doc.open();
  doc.write(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#080b12">
<title>n3xn · ${safeTitle}</title>
<link rel="icon" href="/icons/icon-192.png">
<style>
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#05070c;color:#e8edf5}
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}
body{display:flex;flex-direction:column;background:#05070c}
#n3xn-runtime-bar{height:42px;min-height:42px;display:flex;align-items:center;gap:10px;padding:0 10px;background:#080b12;border-bottom:1px solid #263244;box-shadow:0 2px 12px #0008;z-index:2}
#n3xn-brand{font:700 13px ui-monospace,monospace;letter-spacing:.08em;color:#f1f5f9}
#n3xn-label{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#aab6c6;font:12px ui-monospace,monospace}
button{border:1px solid #344256;background:#111a27;color:#dce8f7;border-radius:6px;padding:5px 9px;font:12px system-ui;cursor:pointer}
button:hover{border-color:#398bff;background:#17263a}
#n3xn-runtime-frame{border:0;display:block;flex:1;width:100%;min-height:0;background:#fff}
</style>
</head>
<body>
<header id="n3xn-runtime-bar">
  <strong id="n3xn-brand">n3xn</strong>
  <span id="n3xn-label">${safeTitle}</span>
  <button id="n3xn-reload" type="button">↻</button>
  <button id="n3xn-open" type="button">Open raw</button>
  <button id="n3xn-fullscreen" type="button">⛶</button>
</header>
<iframe id="n3xn-runtime-frame" allow="accelerometer; autoplay; bluetooth; camera; display-capture; encrypted-media; fullscreen; gamepad; geolocation; gyroscope; hid; microphone; midi; payment; picture-in-picture; screen-wake-lock; serial; usb; web-share; xr-spatial-tracking; clipboard-read; clipboard-write" allowfullscreen referrerpolicy="no-referrer"></iframe>
<script>
(function(){
  const frame=document.getElementById("n3xn-runtime-frame");
  const src=${JSON.stringify(String(url))};
  frame.src=src;
  document.getElementById("n3xn-reload").onclick=()=>{try{frame.contentWindow.location.reload()}catch(_){frame.src=src}};
  document.getElementById("n3xn-open").onclick=()=>window.open(src,"_blank","noopener");
  document.getElementById("n3xn-fullscreen").onclick=()=>{try{(frame.contentDocument?.documentElement||frame).requestFullscreen?.()}catch(_){frame.requestFullscreen?.()}};
  frame.addEventListener("load",()=>{try{if(frame.contentDocument?.title)document.title=frame.contentDocument.title+" · n3xn"}catch(_){}});
})();
</script>
</body>
</html>`);
  doc.close();
  try { target.focus(); } catch (_) {}
  return target;
}
