/**
 * Honest installed-app notice. Only browser-reported display mode counts;
 * URL parameters cannot force app-mode detection.
 */
import { getAppMode } from "../n3xn-cloak-privacy-tools/app-mode.js";

const mode = getAppMode();
if (mode.installedLike && !sessionStorage.getItem("n3xn_app_window_notice_v2")) {
  sessionStorage.setItem("n3xn_app_window_notice_v2", "1");
  const style = document.createElement("style");
  style.textContent = `
    #n3xn-app-window-notice{position:fixed;inset:0;z-index:2147483000;background:#000b;display:grid;place-items:center;padding:18px;font:14px system-ui}
    #n3xn-app-window-notice section{max-width:520px;background:var(--panel,#080b12);color:var(--text,#f2f4f8);border:1px solid var(--border,#303746);border-radius:14px;padding:22px;box-shadow:0 20px 70px #0008}
    #n3xn-app-window-notice h2{margin:0 0 10px}
    #n3xn-app-window-notice p{line-height:1.5;color:var(--muted,#aab)}
    #n3xn-app-window-notice button{margin-top:14px;padding:9px 14px;border:0;border-radius:7px;background:var(--accent,#ff334f);color:#080b12;font-weight:700}
  `;
  document.head.append(style);
  const overlay = document.createElement("div");
  overlay.id = "n3xn-app-window-notice";
  const section = document.createElement("section");
  section.setAttribute("role", "dialog");
  section.setAttribute("aria-modal", "true");
  const heading = document.createElement("h2");
  heading.textContent = "n3xn App Window";
  const message = document.createElement("p");
  message.textContent = "n3xn is running in " + mode.displayMode + " display mode. This changes the app presentation, not the browser's security model or device-management visibility.";
  const detail = document.createElement("p");
  detail.textContent = "Your browser and device administrator may still manage, observe, or close this session according to their policies.";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Continue";
  button.addEventListener("click", () => overlay.remove(), { once: true });
  section.append(heading, message, detail, button);
  overlay.append(section);
  document.body.append(overlay);
}
