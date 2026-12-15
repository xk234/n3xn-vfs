/**
 * Workspace status and sticky notification note.
 * Owns notification history and toolbar scrolling controls.
 */
const workspaceNotifications = [];
export function addWorkspaceNotification(message, kind = "info") {
  const text = String(message || "").trim();
  if (!text) return;
  workspaceNotifications.unshift({ message:text, kind, time:Date.now() });
  if (workspaceNotifications.length > 30) workspaceNotifications.length = 30;
  const list = document.getElementById("notification-list");
  const count = document.getElementById("notification-count");
  if (count) count.textContent = String(workspaceNotifications.length);
  if (list) {
    list.replaceChildren();
    for (const entry of workspaceNotifications.slice(0, 12)) {
      const row = document.createElement("div");
      row.className = "notification-item" + (entry.kind === "error" ? " is-error" : "");
      row.textContent = entry.message;
      const time = document.createElement("time");
      time.textContent = new Date(entry.time).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});
      row.append(time); list.append(row);
    }
  }
  const toggle = document.getElementById("btn-notifications");
  if (toggle) toggle.dataset.unread = "true";
}
export function setStatus(msg) {
  const status = document.getElementById("status-msg");
  if (status) status.textContent = msg;
  addWorkspaceNotification(msg, /fail|error|blocked/i.test(String(msg)) ? "error" : "info");
}

export function installWorkspaceNotificationUi() {
  const note=document.getElementById("notification-note"), toggle=document.getElementById("btn-notifications");
  const list=document.getElementById("notification-list"), viewport=document.getElementById("run-bar-viewport");
  const left=document.getElementById("runbar-scroll-left"), right=document.getElementById("runbar-scroll-right");
  const update=()=>{
    if(!viewport)return;
    const max=Math.max(0,viewport.scrollWidth-viewport.clientWidth);
    if(left)left.disabled=viewport.scrollLeft<=1;
    if(right)right.disabled=viewport.scrollLeft>=max-1;
  };
  left?.addEventListener("click",()=>viewport?.scrollBy({left:-Math.max(180,viewport.clientWidth*.72),behavior:"smooth"}));
  right?.addEventListener("click",()=>viewport?.scrollBy({left:Math.max(180,viewport.clientWidth*.72),behavior:"smooth"}));
  viewport?.addEventListener("scroll",update,{passive:true});
  if(typeof ResizeObserver!=="undefined"&&viewport)new ResizeObserver(update).observe(viewport);
  window.addEventListener("resize",update,{passive:true}); update();
  const open=value=>{
    if(!note||!toggle)return;
    note.classList.toggle("hidden",!value); toggle.setAttribute("aria-expanded",String(value));
    if(value)delete toggle.dataset.unread;
  };
  toggle?.addEventListener("click",()=>open(note?.classList.contains("hidden")));
  document.getElementById("btn-notifications-close")?.addEventListener("click",()=>open(false));
  document.getElementById("btn-notifications-clear")?.addEventListener("click",()=>{
    workspaceNotifications.length=0;
    if(list)list.innerHTML='<div class="notification-empty">No notifications yet.</div>';
    const count=document.getElementById("notification-count"); if(count)count.textContent="0";
    if(toggle)delete toggle.dataset.unread;
  });
  const intelligence=document.getElementById("intelligence-status");
  if(intelligence&&typeof MutationObserver!=="undefined")new MutationObserver(()=>addWorkspaceNotification(intelligence.textContent)).observe(intelligence,{childList:true,subtree:true,characterData:true});
}
installWorkspaceNotificationUi();
