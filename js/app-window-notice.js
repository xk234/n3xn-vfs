// Transparent notice for installed/app-window launches. This does not alter tab visibility or browser controls.
const standalone=!!(window.matchMedia?.("(display-mode: standalone)")?.matches||navigator.standalone===true);
const appWindow=standalone||new URLSearchParams(location.search).has("n3xn_app_window");
if(appWindow&&!sessionStorage.getItem("n3xn_app_window_notice_v1")){
 sessionStorage.setItem("n3xn_app_window_notice_v1","1");
 const style=document.createElement("style");style.textContent="#n3xn-app-window-notice{position:fixed;inset:0;z-index:2147483000;background:#000b;display:grid;place-items:center;padding:18px;font:14px system-ui}#n3xn-app-window-notice section{max-width:520px;background:var(--panel,#080b12);color:var(--text,#f2f4f8);border:1px solid var(--border,#303746);border-radius:14px;padding:22px;box-shadow:0 20px 70px #0008}#n3xn-app-window-notice h2{margin:0 0 10px}#n3xn-app-window-notice p{line-height:1.5;color:var(--muted,#aab)}#n3xn-app-window-notice button{margin-top:14px;padding:9px 14px;border:0;border-radius:7px;background:var(--accent,#ff334f);color:#080b12;font-weight:700}";
 document.head.append(style);
 const overlay=document.createElement("div");overlay.id="n3xn-app-window-notice";overlay.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="n3xn-app-window-title"><h2 id="n3xn-app-window-title">App Window Mode</h2><p>App Window Mode changes how n3xn is presented. It does not hide this activity from Blocksi or other device-management tools, and it cannot guarantee that a screen or tab is unmonitored.</p><p>Your browser and device administrator may still manage, observe, or close this session according to their policies.</p><button type="button">Continue</button></section>';
 overlay.querySelector("button").addEventListener("click",()=>overlay.remove());document.body.append(overlay);
}
