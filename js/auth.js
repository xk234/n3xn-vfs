/**
 * n3xn VFS authentication controller.
 * Loaded independently so the login form is live while the editor/workspace
 * module graph is still downloading or initializing.
 */
import * as db from "./db.js";

// n3xn authentication UI — intentionally independent from the full workspace boot.

const PASSWORD_SAVE_KEY = "n3xn_allow_device_password_save";

function isDevicePasswordSaveAllowed() {
  try { return localStorage.getItem(PASSWORD_SAVE_KEY) === "1"; } catch (_) { return false; }
}

function applyDevicePasswordSavePreference() {
  const allowed = isDevicePasswordSaveAllowed();
  const toggle = document.getElementById("allow-device-password-save");
  if (toggle) toggle.checked = allowed;
  const loginForm = document.getElementById("login-form");
  const createForm = document.getElementById("create-form");
  [loginForm, createForm].forEach((form) => {
    if (form) form.setAttribute("autocomplete", allowed ? "on" : "off");
  });
  const configure = (id, options) => {
    const input = document.getElementById(id);
    if (!input) return;
    if (allowed) {
      input.type = options.enabledType;
      input.setAttribute("autocomplete", options.enabledAutocomplete);
      input.setAttribute("name", options.enabledName);
      input.style.webkitTextSecurity = "";
      input.readOnly = false;
      input.removeAttribute("data-n3xn-no-save");
    } else {
      // Chromium may ignore autocomplete=off on credential forms. Avoid
      // password-type controls and conventional credential field names.
      input.type = "text";
      input.setAttribute("autocomplete", "off");
      input.removeAttribute("name");
      input.style.webkitTextSecurity = "disc";
      input.setAttribute("data-n3xn-no-save", "1");
      input.setAttribute("spellcheck", "false");
      input.setAttribute("autocapitalize", "off");
      input.readOnly = true;
      if (!input.__n3xnNoSaveBound) {
        input.__n3xnNoSaveBound = true;
        const unlock = () => { if (!isDevicePasswordSaveAllowed()) input.readOnly = false; };
        input.addEventListener("pointerdown", unlock);
        input.addEventListener("focus", unlock);
      }
    }
  };
  configure("account-select", { enabledType: "text", enabledAutocomplete: "username", enabledName: "username" });
  configure("login-password", { enabledType: "password", enabledAutocomplete: "current-password", enabledName: "password" });
  configure("new-username", { enabledType: "text", enabledAutocomplete: "username", enabledName: "username" });
  configure("new-password", { enabledType: "password", enabledAutocomplete: "new-password", enabledName: "new-password" });
  configure("new-password2", { enabledType: "password", enabledAutocomplete: "new-password", enabledName: "confirm-password" });
}

const passwordSaveToggle = document.getElementById("allow-device-password-save");
if (passwordSaveToggle) {
  passwordSaveToggle.addEventListener("change", () => {
    try { localStorage.setItem(PASSWORD_SAVE_KEY, passwordSaveToggle.checked ? "1" : "0"); } catch (_) {}
    applyDevicePasswordSavePreference();
  });
}

export function showAuth() {
  document.getElementById("auth-screen").classList.remove("hidden");
  document.getElementById("app-screen").classList.add("hidden");
  refreshAccountList();
  applyDevicePasswordSavePreference();
}

export function showApp() {
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  document.getElementById("current-user").textContent = db.getCurrentUser();
}

export function refreshAccountList() {
  const input = document.getElementById("account-select");
  const list = document.getElementById("account-options");
  if (!input || !list) return;
  list.replaceChildren();
  let accounts = [];
  try {
    accounts = db.listAccounts() || [];
  } catch (e) {
    console.error("listAccounts failed", e);
    accounts = [];
  }
  if (accounts.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.label = "No accounts — create one";
    list.appendChild(opt);
  } else {
    accounts.forEach((account) => {
      const opt = document.createElement("option");
      opt.value = account.username;
      opt.label = account.username || "(unnamed)";
      list.appendChild(opt);
    });
  }
}

document.getElementById("btn-show-create").onclick = () => {
  document.getElementById("login-view").classList.add("hidden");
  document.getElementById("create-view").classList.remove("hidden");
  document.getElementById("auth-error").textContent = "";
};

document.getElementById("btn-show-login").onclick = () => {
  document.getElementById("create-view").classList.add("hidden");
  document.getElementById("login-view").classList.remove("hidden");
  document.getElementById("auth-error").textContent = "";
};

async function handleCreateSubmit() {
  const user = document.getElementById("new-username").value.trim();
  const pass = document.getElementById("new-password").value;
  const pass2 = document.getElementById("new-password2").value;
  const err = document.getElementById("auth-error");
  if (!user || !pass) {
    err.textContent = "Username and password required";
    return;
  }
  if (pass !== pass2) {
    err.textContent = "Passwords do not match";
    return;
  }
  if (pass.length < 6) {
    err.textContent = "Password must be at least 6 characters";
    return;
  }
  try {
    await db.createAccount(user, pass);
    await db.login(user, pass);
    err.textContent = "";
    window.dispatchEvent(new Event("n3xn-authenticated"));
  } catch (e) {
    err.textContent = e.message;
  }
}

async function handleLoginSubmit() {
  const user = document.getElementById("account-select").value;
  const pass = document.getElementById("login-password").value;
  const err = document.getElementById("auth-error");
  if (!user) {
    err.textContent = "Select or create an account";
    return;
  }
  try {
    await db.login(user, pass);
    err.textContent = "";
    window.dispatchEvent(new Event("n3xn-authenticated"));
  } catch (e) {
    err.textContent = e.message;
  }
}

document.getElementById("create-form").addEventListener("submit", (event) => {
  event.preventDefault();
  handleCreateSubmit();
});
document.getElementById("login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  handleLoginSubmit();
});

document.getElementById("btn-logout").onclick = () => {
  db.logout();
  showAuth();
};


// Make the login form usable before the heavier workspace module graph resolves.
showAuth();
window.__n3xnAuthHandlersReady = true;
try { window.__n3xnWorkspaceDiag?.log("auth.handlers.ready",{login:!!document.getElementById("login-form"),create:!!document.getElementById("create-form")}); } catch (_) {}
