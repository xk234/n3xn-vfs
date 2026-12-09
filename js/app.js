/**
 * n3xn Virtual FileSystem v4 — Main Application
 */

import * as db from "./db.js";
import * as fs from "./fs.js";
import * as vfsPicker from "./vfs-picker.js";
import * as term from "./terminal.js";
import * as ed from "./editor.js";
import * as runner from "./runner.js";
import * as media from "./media-editor.js";
import * as htmlVisual from "./html-visual.js";
import * as eruda from "./eruda.js";
import * as modal from "./modal.js";
import * as offlineProxy from "./offline-proxy.js";
import { installWorkspaceGlobal, installWorkspaceVfsBridge } from "./workspaces.js";
import { loadSavedAppTheme } from "./themes-catalog.js";

// Independent shell diagnostics record WorkSpaces startup even if later modules fail.
const workspaceBootLog = (stage, detail, level = "info") => { try { window.__n3xnWorkspaceDiag?.log(stage,detail,level); } catch (_) {} };
workspaceBootLog("app.module.evaluated",{url:import.meta.url});
try { loadSavedAppTheme(); workspaceBootLog("app.theme.ready"); } catch (error) { workspaceBootLog("app.theme.failed",{message:error.message,stack:error.stack},"error"); }
window.n3xnOfflineProxy = offlineProxy;
try { installWorkspaceGlobal(); workspaceBootLog("workspace.global.installed",{api:!!window.n3xn?.workspaces}); } catch(error) { workspaceBootLog("workspace.global.install.failed",{name:error.name,message:error.message,stack:error.stack},"error"); }
try { installWorkspaceVfsBridge(); workspaceBootLog("workspace.host-bridge.installed",{serviceWorker:!!navigator.serviceWorker,controller:!!navigator.serviceWorker?.controller}); } catch(error) { workspaceBootLog("workspace.host-bridge.install.failed",{name:error.name,message:error.message,stack:error.stack},"error"); }

// WorkSpaces launcher: visible picker + persistent runtime diagnostics.
const workspacesButton = document.getElementById("btn-workspaces");
if (workspacesButton && !workspacesButton.__n3xnBound) {
  workspacesButton.__n3xnBound = true;
  workspacesButton.addEventListener("click", async () => {
    const popup = window.open("about:blank", "_blank");
    if (!popup) { await modal.alert("Allow pop-ups to launch a N3XN workspace.", { title: "Pop-up blocked" }); return; }
    const logBuffer = popup.__n3xnWorkspaceLogBuffer = [];
    const startedAt = Date.now();
    const docLine = entry => {
      const elapsed = Math.max(0, Number(entry.elapsed) || 0).toString().padStart(5, " ");
      const detail = entry.detail == null ? "" : "  " + (typeof entry.detail === "string" ? entry.detail : JSON.stringify(entry.detail));
      return elapsed + "ms [" + String(entry.level || "info").toUpperCase() + "] " + entry.stage + detail;
    };
    const renderEntry = entry => {
      try {
        const log = popup.document && popup.document.getElementById("ws-log");
        if (!log) return;
        log.textContent += (log.textContent ? "\n" : "") + docLine(entry);
        log.scrollTop = log.scrollHeight;
      } catch (_) {}
    };
    const logEvent = (stage, detail = "", level = "info") => {
      try { window.__n3xnWorkspaceDiag?.log(stage,detail,level); } catch (_) {}
      const entry = { ts: Date.now(), elapsed: Date.now() - startedAt, stage: String(stage), detail, level };
      logBuffer.push(entry);
      if (logBuffer.length > 500) logBuffer.splice(0, logBuffer.length - 500);
      renderEntry(entry);
      try { popup.__n3xnWorkspaceLogRender?.(entry); } catch (_) {}
      try {
        const progress = popup.document && popup.document.getElementById("ws-progress");
        if (progress) progress.textContent = String(stage).replace(/[._-]+/g, " ") + (detail && typeof detail === "string" ? " — " + detail : "");
      } catch (_) {}
      return entry;
    };
    popup.__n3xnWorkspaceLogRender = entry => renderEntry(entry);
    logEvent("launcher.popup.opened", { url: popup.location.href, opener: !!popup.opener });
    try {
      popup.document.open();
      const assetUrl = path => new URL("../" + path, import.meta.url).href;
      popup.document.write(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#000000">
  <title>N3XN WorkSpaces</title>
  <link rel="stylesheet" href="${assetUrl("css/theme.css")}">
  <link rel="stylesheet" href="${assetUrl("css/app.css")}">
  <link rel="stylesheet" href="${assetUrl("css/crt-polish.css")}">
  <style>
    html,body{height:auto;min-height:100%;overflow:auto}
    body{padding:clamp(16px,4vw,36px);background:var(--bg);color:var(--text)}
    main{width:min(900px,100%);margin:0 auto;display:grid;gap:16px}
    .ws-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:8px 2px 14px;border-bottom:1px solid var(--border)}
    .ws-eyebrow{color:var(--accent);font-size:10px;letter-spacing:2px;text-transform:uppercase;margin-bottom:8px}
    h1{font-size:clamp(22px,4vw,32px);letter-spacing:-1px;margin:0 0 7px}
    h2{font-size:14px;letter-spacing:.5px;margin:0 0 14px}
    p{color:var(--text-dim);line-height:1.6}
    .ws-panel{min-width:0;padding:clamp(15px,3vw,22px);background:var(--bg-panel);border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--glow)}
    .ws-items{display:grid;gap:8px}
    .ws-item{display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;padding:12px 13px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:var(--radius)}
    .ws-item-name{min-width:0;overflow-wrap:anywhere;color:var(--text)}
    .ws-create-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
    .ws-create-grid .form-group{margin:0}
    .ws-create-action{display:flex;align-items:center;gap:12px;margin-top:14px;flex-wrap:wrap}
    .ws-status{min-height:24px;white-space:pre-wrap;color:var(--accent-blue);font-size:12px}
    .ws-status.error{color:var(--error)}
    .ws-muted{font-size:11px;color:var(--text-dim)}
    .ws-log{height:230px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;background:#05080d;color:#b9f6d2;border:1px solid var(--border);border-radius:8px;padding:12px;font:11px/1.55 ui-monospace,monospace;user-select:text}
    .ws-progress{font-size:12px;color:var(--accent-blue);margin:0 0 10px}
    .ws-tools{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}
    button:disabled{opacity:.5;cursor:wait}
    @media(max-width:560px){.ws-create-grid{grid-template-columns:1fr}.ws-heading{display:block}.ws-item{align-items:flex-start}.ws-log{height:190px}}
  </style>
  <script src="${assetUrl("js/runtime-monitor.js")}"></script>
  <script src="${assetUrl("js/penguin-eruda.js")}"></script>
</head>
<body>
  <main>
    <header class="ws-heading">
      <div><div class="ws-eyebrow">N3XN / APPLICATION RUNTIME</div><h1>WorkSpaces</h1><p>Launch an existing VFS project or create a new application workspace.</p></div>
      <span class="n3xn-version">N3XN VFS</span>
    </header>
    <section class="ws-panel"><h2>Existing WorkSpaces</h2><div id="items" class="ws-items">Loading WorkSpaces…</div></section>
    <section class="ws-panel">
      <h2>Create WorkSpace</h2>
      <div class="ws-create-grid">
        <div class="form-group"><label for="ws-id">Workspace ID</label><input id="ws-id" placeholder="my-application" maxlength="64" autocomplete="off"></div>
        <div class="form-group"><label for="ws-name">Display name</label><input id="ws-name" placeholder="My application" maxlength="100" autocomplete="off"></div>
      </div>
      <div class="ws-create-action"><button class="btn primary" id="ws-create">Create and launch</button><span class="ws-muted">Projects are stored in your encrypted N3XN VFS.</span></div>
    </section>
    <section class="ws-panel">
      <h2>Connection diagnostics</h2><p id="ws-progress" class="ws-progress">Starting launcher…</p>
      <div class="ws-tools"><button class="btn small" id="ws-copy-log" type="button">Copy logs</button><button class="btn small ghost" id="ws-clear-log" type="button">Clear view</button></div>
      <pre id="ws-log" class="ws-log" aria-live="polite"></pre>
      <p class="ws-muted">Captures handshakes, message acknowledgements, service-worker state, VFS requests, failures, and timeouts—even if DevTools stays silent.</p>
    </section>
    <p id="ws-status" class="ws-status">Connecting to N3XN…</p>
    <p class="ws-muted">Keep this window open while the workspace is being prepared.</p>
  </main>
</body>
</html>`);
      popup.document.close();
      const doc = popup.document, status = doc.getElementById("ws-status");
      const list = doc.getElementById("items"), createButton = doc.getElementById("ws-create");
      const logElement = doc.getElementById("ws-log");
      const setStatus = (message, error = false) => {
        status.textContent = message;
        status.className = error ? "ws-status error" : "ws-status";
        logEvent("ui.status", message, error ? "error" : "info");
      };
      doc.getElementById("ws-copy-log").addEventListener("click", async () => {
        try { await popup.navigator.clipboard.writeText(logBuffer.map(docLine).join("\n")); logEvent("diagnostics.copy.complete", "Copied " + logBuffer.length + " events."); }
        catch (error) { logEvent("diagnostics.copy.failed", error.message || String(error), "error"); }
      });
      doc.getElementById("ws-clear-log").addEventListener("click", () => { logElement.textContent = ""; logEvent("diagnostics.view.cleared", "History retained for export."); });
      const setBusy = busy => { createButton.disabled = busy; list.querySelectorAll("button").forEach(button => button.disabled = busy); };
      logEvent("launcher.dom.ready", { apiPresent:!!(window.n3xn && window.n3xn.workspaces), secureContext:window.isSecureContext });
      logEvent("service-worker.snapshot", { supported:"serviceWorker" in navigator, controlled:!!navigator.serviceWorker?.controller, controllerScript:navigator.serviceWorker?.controller?.scriptURL || null });
      const launch = async (id, create = false, name = id) => {
        setBusy(true); setStatus((create ? "Creating " : "Opening ") + id + "…");
        logEvent("workspace.launch.request", { id, create });
        try {
          const api = window.n3xn && window.n3xn.workspaces;
          if (!api) throw new Error("N3XN WorkSpaces API is not initialized. Return to N3XN, sign in, and try again.");
          logEvent("workspace.api.available", { version:api.version });
          const escaped = value => String(value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/\x27/g,"&#39;");
          const starter = "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>" + escaped(name) + "</title></head><body style='font:16px system-ui;max-width:760px;margin:3rem auto;padding:1rem'><h1>" + escaped(name) + "</h1><p>Your N3XN application workspace is ready.</p><pre>Try n3xn.fs, n3xn.python, n3xn.proxy, and n3xn.storage.</pre></body></html>";
          logEvent("workspace.registry." + (create ? "create" : "open") + ".start", id);
          const workspace = create ? await api.create({ id, name }, { entryContent:starter }) : await api.open(id);
          logEvent("workspace.registry.ready", { id:workspace.id, root:workspace.root });
          const result = await workspace.launch({ window:popup, onProgress:(stage,detail,level)=>logEvent(stage,detail,level) });
          if (result && result.cancelled) setStatus("Launch cancelled during the security review.");
          else logEvent("workspace.launch.returned", { mode:result?.mode, url:result?.url });
        } catch (error) {
          setBusy(false);
          logEvent("workspace.launch.failed", { name:error?.name, message:error?.message || String(error), stack:error?.stack || null }, "error");
          setStatus("Could not launch " + id + ": " + (error && error.message || error), true);
        }
      };
      const refresh = async () => {
        logEvent("workspace.registry.list.start");
        try {
          const api = window.n3xn && window.n3xn.workspaces;
          if (!api) throw new Error("N3XN WorkSpaces API is not initialized. Return to N3XN, sign in, and try again.");
          const items = await api.list();
          logEvent("workspace.registry.list.complete", { count:items.length, ids:items.map(item=>item.id) });
          list.textContent = "";
          if (!items.length) { const empty=doc.createElement("p"); empty.textContent="No WorkSpaces yet. Create your first one below."; list.appendChild(empty); }
          items.forEach(item => {
            const row=doc.createElement("div"); row.className="ws-item";
            const label=doc.createElement("span"); label.className="ws-item-name"; label.textContent=item.id;
            const button=doc.createElement("button"); button.className="btn small primary"; button.textContent="Open";
            button.addEventListener("click",()=>launch(item.id)); row.append(label,button); list.appendChild(row);
          });
          setStatus(items.length + " workspace(s) available.");
        } catch (error) {
          logEvent("workspace.registry.list.failed", { name:error?.name, message:error?.message || String(error), stack:error?.stack || null }, "error");
          list.textContent="Could not load WorkSpaces."; setStatus(error && error.message || String(error),true);
        }
      };
      createButton.addEventListener("click",()=>{const id=doc.getElementById("ws-id").value.trim(),name=doc.getElementById("ws-name").value.trim()||id;if(!id){setStatus("Enter a workspace ID first.",true);return;}launch(id,true,name);});
      logEvent("launcher.ready","Waiting for a workspace selection."); refresh();
    } catch (error) {
      logEvent("launcher.initialization.failed", { name:error?.name, message:error?.message || String(error), stack:error?.stack || null }, "error");
      try { popup.document.body.textContent="N3XN WorkSpaces could not start: "+(error.message||error); } catch (_) {}
    }
  });
  window.__n3xnWorkspacesLauncherBound = true;
  try { window.__n3xnWorkspaceDiag?.log("launcher.handler.bound",{buttonId:workspacesButton.id}); } catch (_) {}
} else {
  try { window.__n3xnWorkspaceDiag?.log("launcher.button.missing",{found:!!workspacesButton},"error"); } catch (_) {}
}

// Optional modules — dynamic so a missing/CDN MIME failure cannot blank the auth UI
async function loadMonacoSettings() {
  return import("./monaco-settings.js");
}

// ========== AUTH ==========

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

function showAuth() {
  document.getElementById("auth-screen").classList.remove("hidden");
  document.getElementById("app-screen").classList.add("hidden");
  refreshAccountList();
  applyDevicePasswordSavePreference();
}

function showApp() {
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  document.getElementById("current-user").textContent = db.getCurrentUser();
}

function refreshAccountList() {
  const select = document.getElementById("account-select");
  if (!select) return;
  select.innerHTML = "";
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
    opt.textContent = "No accounts — create one";
    select.appendChild(opt);
  } else {
    accounts.forEach((a) => {
      const opt = document.createElement("option");
      opt.value = a.username;
      opt.textContent = a.username || "(unnamed)";
      select.appendChild(opt);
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
    await bootApp();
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
    await bootApp();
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

// Import accounts / full export
document.getElementById("btn-import-accounts").onclick = () => {
  document.getElementById("json-import").click();
};

document.getElementById("json-import").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error("File is not valid JSON");
    }
    const pass = await modal.prompt(
      "Password for this export" +
        (db.getCurrentUser()
          ? " (files merge into your current account if export account password differs)"
          : "") +
        ":"
    );
    if (!pass) return;
    setStatus("Importing filesystem…");
    const result = await db.importEverything(json, pass, {
      mergeIntoCurrent: !!db.getCurrentUser(),
    });
    const user = result.username || result;
    const n = result.files != null ? result.files : "?";
    if (db.getCurrentUser()) {
      await fs.loadTree();
      await fs.rebuildTreeFromFiles();
      await refreshTree();
      setStatus(`FS imported: ${n} files → ${user}`);
      await modal.alert(`Imported ${n} file(s) into account "${user}". Tree rebuilt.`, { title: "Import complete" });
    } else {
      await modal.alert(`Imported for ${user}. Sign in with that account + password.`, { title: "Import complete" });
      refreshAccountList();
      const sel = document.getElementById("account-select");
      if (sel) sel.value = user;
    }
  } catch (err) {
    console.error(err);
    await modal.alert("Import failed: " + (err.message || err), { title: "Import failed" });
    setStatus("Import failed");
  }
  e.target.value = "";
};

// ========== BOOT ==========

// Keep DevTools entry points singular across repeated application boots.
function normalizeDevtoolsControls() {
  for (const selector of ['#btn-eruda', '[data-ide-action="eruda"]']) {
    const nodes = Array.from(document.querySelectorAll(selector));
    nodes.slice(1).forEach((node) => node.remove());
  }
  let keptLegacy = false;
  for (const button of document.querySelectorAll("button")) {
    const label = (button.textContent || "").replace(/\s+/g, " ").trim();
    if (label !== "⌘ DevTools" || button.id === "btn-eruda") continue;
    if (keptLegacy) button.remove();
    else keptLegacy = true;
  }
}

async function bootApp() {
  normalizeDevtoolsControls();
  showApp();
  await fs.loadTree();
  // Ensure tree matches stored files
  try {
    const t = fs.getTree();
    if (!t?.children || Object.keys(t.children).length === 0) {
      await fs.rebuildTreeFromFiles();
    }
  } catch (e) {
    console.warn(e);
  }
  term.initTerminal();
  await ed.initEditor();
  try {
    const pluginHost = await import("./plugin-system.js");
    await pluginHost.bootLocalPlugins({ fs, editor: ed, terminal: term, app: window });
    const pluginButton = document.getElementById("btn-plugins");
    if (pluginButton && !pluginButton.__n3xnBound) {
      pluginButton.__n3xnBound = true;
      pluginButton.addEventListener("click", () => pluginHost.openPluginManager(fs));
    }
  } catch (error) {
    console.warn("[n3xn] Plugin host initialization failed", error);
  }
  await refreshTree();
  window.refreshTree = refreshTree;
  window.__n3xnOpenFile = async (path) => {
    try {
      await ed.openFile(path);
      import("./collab.js").then((c) => c.refreshRemoteCursorsForActiveModel?.()).catch(() => {});
    } catch (e) {
      console.warn(e);
    }
  };
  bindToolButtons(); // re-bind after UI is visible
  import("./github.js")
    .then((gh) => gh.loadSavedToken())
    .then((u) => {
      if (u) setStatus("Ready · GitHub @" + u.login);
    })
    .catch(() => {});
  setStatus("Ready — encrypted & local");
}

// ========== FILE TREE ==========

let collabFsMode = false;

function renderCollabFsList(list) {
  const container = document.getElementById("file-tree");
  if (!container || !collabFsMode) return;
  container.innerHTML = "";
  const header = document.createElement("div");
  header.className = "tree-item";
  header.style.opacity = "0.85";
  header.innerHTML = `<span class="icon">🔗</span><span class="name">Collab FS (${list.length})</span>`;
  container.appendChild(header);
  const back = document.createElement("div");
  back.className = "tree-item";
  back.innerHTML = `<span class="icon">←</span><span class="name">Back to local VFS</span>`;
  back.onclick = () => {
    collabFsMode = false;
    refreshTree();
  };
  container.appendChild(back);
  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "tree-empty";
    empty.innerHTML = `<p>No shared files yet</p><p class="hint">wss share /path · peers' shares appear when streaming completes</p>`;
    container.appendChild(empty);
    return;
  }
  for (const f of list) {
    const item = document.createElement("div");
    item.className = "tree-item";
    const st =
      f.status === "streaming"
        ? "… "
        : f.status === "announced"
          ? "📡 "
          : "";
    item.innerHTML = `<span class="icon">📄</span><span class="name">${st}${escapeTree(f.key)}</span>`;
    item.title = `${f.fromUser || f.from} · ${f.mime || ""} · ${f.size || 0}b · ${f.status}`;
    item.onclick = async () => {
      document.querySelectorAll(".tree-item").forEach((el) => el.classList.remove("active"));
      item.classList.add("active");
      document.getElementById("current-path").textContent = f.key;
      if (f.status === "announced") {
        setStatus("Announced only — request: wss pull " + f.path);
        return;
      }
      if (f.status === "streaming") {
        setStatus("Still receiving chunks…");
        return;
      }
      try {
        const collab = await import("./collab.js");
        const bytes = collab.readSharedContent(f.key);
        if (bytes && window.__n3xnOpenMemoryFile) {
          await window.__n3xnOpenMemoryFile(f.key, bytes, f.mime);
        } else if (bytes) {
          // fallback: write temp not in collab path
          setStatus("Opening shared " + f.key);
          const { openFile } = await import("./editor.js");
          // inject via editor if available
          await ed.openFile(f.path);
        } else {
          await ed.openFile(f.path);
        }
      } catch (e) {
        setStatus("Open failed: " + e.message);
      }
    };
    container.appendChild(item);
  }
}

window.__n3xnRefreshCollabFs = (list) => {
  if (collabFsMode) renderCollabFsList(list || []);
};

window.__n3xnOpenCollabFs = () => {
  collabFsMode = true;
  import("./collab.js").then((c) => {
    renderCollabFsList(c.listSharedFiles());
  }).catch(() => renderCollabFsList([]));
};

async function refreshTree() {
  if (collabFsMode) {
    import("./collab.js")
      .then((c) => renderCollabFsList(c.listSharedFiles()))
      .catch(() => renderCollabFsList([]));
    return;
  }

  const container = document.getElementById("file-tree");
  if (!container) return;
  container.innerHTML = "";
  let root = fs.getTree();
  if (!root || !root.children) {
    root = { type: "dir", children: {} };
  }
  const entries = Object.keys(root.children || {}).filter((name) => name !== ".n3xn");
  if (entries.length === 0) {
    // Try rebuild from IndexedDB in case meta drifted
    try {
      await fs.rebuildTreeFromFiles();
      root = fs.getTree();
    } catch (e) {
      console.warn(e);
    }
  }
  const stillEmpty = !root.children || Object.keys(root.children).length === 0;
  if (stillEmpty) {
    const empty = document.createElement("div");
    empty.className = "tree-empty";
    empty.innerHTML = `<p>No files yet</p><p class="hint">New File · Import · Import FS</p>`;
    container.appendChild(empty);
    return;
  }
  renderNode(container, root, "/", 0);
}

function renderNode(container, node, path, depth) {
  if (!node || node.type !== "dir") return;
  const children = node.children || {};
  const entries = Object.entries(children).sort((a, b) => {
    const ta = a[1]?.type || "file";
    const tb = b[1]?.type || "file";
    if (ta !== tb) return ta === "dir" ? -1 : 1;
    return a[0].localeCompare(b[0]);
  });

  for (const [name, child] of entries) {
    if (!child) continue;
    if (name === ".n3xn" && path === "/") continue; // Internal app/plugin data
    if (name === "collab" && path === "/") continue; // Collab FS only, not VFS
    if (name === ".n3xn-collab" && path === "/") continue; // internal IDB collab cache
    const full = path === "/" ? "/" + name : path + "/" + name;
    const item = document.createElement("div");
    item.className = "tree-item";
    item.style.paddingLeft = 10 + depth * 12 + "px";
    const isDir = child.type === "dir";
    const isImage = /\.(png|jpe?g|gif|webp|bmp|ico|svg)$/i.test(name);
    item.innerHTML = `<span class="icon">${isDir ? "📁" : isImage ? "🖼️" : "📄"}</span><span class="name">${escapeTree(name)}</span>`;
    item.onclick = async () => {
      document.querySelectorAll(".tree-item").forEach((el) => el.classList.remove("active"));
      item.classList.add("active");
      document.getElementById("current-path").textContent = full;
    };
    item.ondblclick = async () => {
      if (isDir) return;
      try {
        if (isImage) {
          const { openImageEditor } = await import("./jspaint-bridge.js");
          await openImageEditor({ path: full });
          setStatus("JSPaint · " + full);
        } else {
          await ed.openFile(full);
        }
      } catch (e) {
        setStatus("Error: " + e.message);
      }
    };
    item.oncontextmenu = async (e) => {
      e.preventDefault();
      const action = await modal.choose({ title: "File actions", message: full, options: [{id:"rename",title:"Rename"},{id:"delete",title:"Delete"},{id:"download",title:"Download"}] });
      if (action === "delete") {
        if (await modal.confirm(`Delete ${full}?`, { title: "Delete item", danger: true, okText: "Delete" })) {
          fs.removeRecursive(full).then(() => refreshTree());
        }
      } else if (action === "download") {
        downloadPath(full);
      } else if (action === "rename") {
        const newName = await modal.prompt("Choose a new name:", name, { title: "Rename item", maxLength: 255 });
        if (newName && newName !== name) {
          const parent = full.split("/").slice(0, -1).join("/") || "/";
          const dest = parent === "/" ? "/" + newName : parent + "/" + newName;
          (async () => {
            if (!isDir) {
              const f = await fs.readFile(full);
              await fs.writeFile(dest, f.content, { mime: f.mime, fileId: f.fileId });
              await fs.remove(full);
            }
            await refreshTree();
          })();
        }
      }
    };
    container.appendChild(item);
    if (isDir) {
      renderNode(container, child, full, depth + 1);
    }
  }
}

function escapeTree(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// ========== SIDEBAR ACTIONS ==========

document.getElementById("btn-collab-fs")?.addEventListener("click", async () => {
  try {
    const collab = await import("./collab.js");
    if (!collab.isConnected()) {
      setStatus("Connect WSS first: wss connect <url> <password>");
      return;
    }
    collab.openCollabFs();
  } catch (e) {
    setStatus(String(e.message || e));
  }
});

document.getElementById("btn-new-file").onclick = async () => {
  try {
    const dest = await vfsPicker.chooseDestination("file");
    if (!dest || dest.mode === "url") {
      if (dest?.mode === "url") {
        const { buf, name, mime } = await vfsPicker.fetchUrlToBytes(dest.url);
        const dir = dest.dir || "/";
        const path = dir.replace(/\/$/, "") + "/" + name;
        await fs.writeFile(path, new Uint8Array(buf), { mime });
        refreshTree();
        await ed.openFile(path);
        setStatus("Fetched " + path);
        return;
      }
      return;
    }
    const name = await modal.prompt("Choose a name for the new file:", "", { title: "New file", maxLength: 255 });
    if (!name) return;
    const base = dest.path || "/";
    const path = (base === "/" ? "" : base.replace(/\/$/, "")) + "/" + name.replace(/^\/+/, "");
    await fs.mkdir(vfsPicker.resolveWorkDir(path), { parents: true }).catch(() => {});
    // ensure parent of file
    const parent = path.slice(0, path.lastIndexOf("/")) || "/";
    if (parent !== "/") await fs.mkdir(parent, { parents: true });
    await fs.writeFile(path, "");
    refreshTree();
    await ed.openFile(path);
    setStatus("Created " + path);
  } catch (e) {
    setStatus(String(e.message || e));
  }
};

document.getElementById("btn-new-folder").onclick = async () => {
  try {
    const dest = await vfsPicker.chooseDestination("folder");
    if (!dest) return;
    if (dest.mode === "url") {
      setStatus("URL import is for files — use Import");
      return;
    }
    const name = await modal.prompt("Choose a name for the new folder:", "", { title: "New folder", maxLength: 255 });
    if (!name) return;
    const base = dest.path || "/";
    const path = (base === "/" ? "" : base.replace(/\/$/, "")) + "/" + name.replace(/^\/+/, "");
    await fs.mkdir(path, { parents: true });
    refreshTree();
    setStatus("Created folder " + path);
  } catch (e) {
    setStatus(String(e.message || e));
  }
};

document.getElementById("btn-import").onclick = async () => {
  try {
    const kindChoice = await vfsPicker.glassConfirm({
      title: "Import",
      hint: "What are you bringing in?",
      options: [
        { id: "1", title: "Files", desc: "One or more files from the device" },
        { id: "2", title: "Folder", desc: "Entire folder tree" },
        { id: "3", title: "ZIP archive", desc: "Extract or place archive in VFS" },
        { id: "url", title: "From URL", desc: "http(s) / data / blob into VFS" },
      ],
    });
    if (!kindChoice) return;
    if (kindChoice === "url") {
      const dest = await vfsPicker.chooseDestination("import");
      const url = dest?.mode === "url" ? dest.url : vfsPicker.normalizeFetchUrl(await modal.prompt("Enter the URL to import:", "", { title: "Import from URL", maxLength: 4096 }));
      if (!url) return;
      const dir = dest?.path || dest?.dir || vfsPicker.resolveWorkDir(document.getElementById("current-path")?.textContent);
      const { buf, name, mime } = await vfsPicker.fetchUrlToBytes(url);
      const path = (dir === "/" ? "" : dir.replace(/\/$/, "")) + "/" + name;
      await fs.writeFile(path, new Uint8Array(buf), { mime });
      refreshTree();
      setStatus("Imported URL → " + path);
      return;
    }
    window.__n3xnImportDest = await vfsPicker.chooseDestination(kindChoice === "3" ? "import-zip" : "import");
    if (!window.__n3xnImportDest) return;
    if (kindChoice === "1") document.getElementById("file-input").click();
    else if (kindChoice === "2") document.getElementById("folder-input").click();
    else if (kindChoice === "3") document.getElementById("zip-input").click();
  } catch (e) {
    setStatus(String(e.message || e));
  }
};

document.getElementById("btn-import-fs").onclick = () => {
  document.getElementById("json-import").click();
};

document.getElementById("btn-rebuild-tree").onclick = async () => {
  setStatus("Rebuilding file tree…");
  try {
    await fs.rebuildTreeFromFiles();
    await refreshTree();
    setStatus("Tree rebuilt from storage");
  } catch (e) {
    setStatus("Rebuild failed: " + e.message);
  }
};

document.getElementById("file-input").onchange = async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;
  const dest = window.__n3xnImportDest;
  window.__n3xnImportDest = null;
  let target = dest?.path || document.getElementById("current-path").textContent || "/";
  if (dest?.mode === "replace" && files[0]) {
    setStatus("Replacing " + dest.path);
    try {
      const buf = await files[0].arrayBuffer();
      await fs.writeFile(dest.path, new Uint8Array(buf), { mime: files[0].type || "application/octet-stream" });
      refreshTree();
      setStatus("Replaced " + dest.path);
    } catch (err) {
      setStatus(String(err.message || err));
    }
    e.target.value = "";
    return;
  }
  if (!fs.isDir(target)) target = vfsPicker.resolveWorkDir(target);
  setStatus(`Importing ${files.length} file(s)...`);
  try {
    await fs.importFiles(files, target);
    refreshTree();
    setStatus(`Imported ${files.length} file(s)`);
  } catch (err) {
    setStatus("Import error: " + err.message);
  }
  e.target.value = "";
};

document.getElementById("folder-input").onchange = async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;
  const target = document.getElementById("current-path").textContent || "/";
  setStatus(`Importing folder (${files.length} items)...`);
  try {
    await fs.importFiles(files, fs.isDir(target) ? target : "/");
    refreshTree();
    setStatus("Folder imported");
  } catch (err) {
    setStatus("Import error: " + err.message);
  }
  e.target.value = "";
};

document.getElementById("zip-input").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const target = document.getElementById("current-path").textContent || "/";
  setStatus("Importing ZIP...");
  try {
    await fs.importZip(file, fs.isDir(target) ? target : "/");
    refreshTree();
    setStatus("ZIP imported");
  } catch (err) {
    setStatus("ZIP error: " + err.message);
  }
  e.target.value = "";
};

// Chromebook / Downloads folder import via File System Access API
document.getElementById("btn-import-downloads").onclick = async () => {
  if (!window.showDirectoryPicker) {
    await modal.alert("File System Access API not supported in this browser.\nUse the regular Folder import instead (works on Chromebook too).", { title: "Folder picker unavailable" });
    document.getElementById("folder-input").click();
    return;
  }
  try {
    const dirHandle = await window.showDirectoryPicker({
      id: "n3xn-downloads",
      mode: "read",
      startIn: "downloads",
    });
    setStatus("Scanning Downloads...");
    const files = [];
    async function walk(handle, path = "") {
      for await (const [name, entry] of handle.entries()) {
        if (entry.kind === "file") {
          const file = await entry.getFile();
          // Fake webkitRelativePath
          Object.defineProperty(file, "webkitRelativePath", {
            value: path ? path + "/" + name : name,
          });
          files.push(file);
        } else if (entry.kind === "directory") {
          await walk(entry, path ? path + "/" + name : name);
        }
      }
    }
    await walk(dirHandle);
    if (files.length === 0) {
      setStatus("No files found");
      return;
    }
    const target = await modal.prompt(`Found ${files.length} files. Choose the destination VFS path.`, "/downloads", { title: "Import Downloads", maxLength: 1024 });
    if (!target) return;
    if (!fs.exists(target)) await fs.mkdir(target);
    await fs.importFiles(files, target);
    refreshTree();
    setStatus(`Imported ${files.length} files from Downloads`);
  } catch (err) {
    if (err.name !== "AbortError") {
      setStatus("Downloads import failed: " + err.message);
      // Fallback
      document.getElementById("folder-input").click();
    }
  }
};

// Export entire FS
document.getElementById("btn-export-fs").onclick = async () => {
  setStatus("Encrypting & exporting...");
  try {
    const data = await db.exportEverything(true);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `n3xn-vfs-${db.getCurrentUser()}-${Date.now()}.n3xn.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setStatus("Encrypted export downloaded");
  } catch (err) {
    setStatus("Export failed: " + err.message);
  }
};

async function downloadPath(path) {
  try {
    if (fs.isDir(path)) {
      const blob = await fs.exportZip(path);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (path.split("/").pop() || "export") + ".zip";
      a.click();
    } else {
      const file = await fs.readFileStream(path);
      const name = path.split("/").pop();
      // Prefer a direct stream to the user's chosen destination for large files.
      let downloadStream = file.stream;
      if (file && typeof window.showSaveFilePicker === "function") {
        try {
          const handle = await window.showSaveFilePicker({ suggestedName: name });
          const writable = await handle.createWritable();
          await downloadStream.pipeTo(writable);
          setStatus("Saved " + name + " from OPFS stream");
          return;
        } catch (pickerError) {
          if (pickerError && pickerError.name === "AbortError") return;
          downloadStream = (await fs.readFileStream(path)).stream;
        }
      }
      // Fallback for browsers without the File System Access API.
      const chunks = [];
      const reader = downloadStream.getReader();
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        chunks.push(part.value);
      }
      const blob = new Blob(chunks, { type: file.mime || "application/octet-stream" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  } catch (e) {
    setStatus("Download error: " + e.message);
  }
}

document.getElementById("btn-clear-term").onclick = (e) => {
  e.stopPropagation();
  term.clearTerminal();
};

// ========== RUN / PREVIEW ==========
async function runActiveFile() {
  const path = window.__n3xnActivePath;
  if (!path) {
    setStatus("No file open");
    return;
  }
  const modeSel = document.getElementById("run-mode");
  const mode = modeSel && modeSel.value !== "auto" ? modeSel.value : undefined;
  setStatus(`Running ${path}…`);
  try {
    // Save first so preview uses latest content
    await ed.saveActive();
    await runner.run(path, mode);
    const closeBtn = document.getElementById("btn-preview-close-bar");
    if (closeBtn && runner.isPreviewVisible()) closeBtn.classList.remove("hidden");
    setStatus(`Ran ${path}`);
  } catch (err) {
    if (err && err.code === "N3XN_RUN_CANCELLED") { setStatus("Run cancelled after security review"); return; }
    setStatus("Run error: " + err.message);
    console.error(err);
  }
}

window.__n3xnRunActive = runActiveFile;
window.__n3xnHidePreview = () => {
  runner.hidePreview();
  const closeBtn = document.getElementById("btn-preview-close-bar");
  if (closeBtn) closeBtn.classList.add("hidden");
};

document.getElementById("btn-save").onclick = async () => {
  try {
    await ed.saveActive();
  } catch (e) {
    await modal.alert("Save failed: " + e.message, { title: "Save failed" });
  }
};

document.getElementById("btn-run").onclick = () => runActiveFile();

const runSettingsButton = document.getElementById("btn-run-settings");
if (runSettingsButton) {
  runSettingsButton.onclick = async () => {
    const path = window.__n3xnActivePath;
    if (!path) return setStatus("Open a file first");
    try {
      const current = await db.getFileRunSettings(path);
      const saveResourcesOffline = await modal.confirm(
        "Save public remote scripts, styles, images, fonts, and related assets for offline replay?\n\nCurrent: " + (current.saveResourcesOffline ? "ON" : "OFF"), { title: "Offline resource caching", okText: "Enable" }
      );
      const rewriteBaseUrls = await modal.confirm(
        "Rewrite remote base URLs so relative assets use the N3XN offline cache?\n\nCurrent: " + (current.rewriteBaseUrls ? "ON" : "OFF"), { title: "Rewrite base URLs", okText: "Enable" }
      );
      await db.setFileRunSettings(path, { saveResourcesOffline, rewriteBaseUrls });
      setStatus("Encrypted run settings saved for " + path);
    } catch (error) {
      setStatus("Run settings failed: " + (error.message || error));
    }
  };
}
document.getElementById("btn-preview-close-bar").onclick = () => {
  window.__n3xnHidePreview();
};

// Fullscreen helpers
function toggleFs(el) {
  if (!el) return;
  if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.();
}

document.getElementById("btn-fs-app").onclick = () => {
  toggleFs(document.getElementById("app-screen"));
};
document.getElementById("btn-fs-editor").onclick = () => {
  toggleFs(document.getElementById("editor-area"));
};

const msBtn = document.getElementById("btn-monaco-settings");
if (msBtn) {
  msBtn.onclick = async () => {
    try {
      const monacoSettings = await loadMonacoSettings();
      monacoSettings.defineExtraThemes();
      monacoSettings.openSettingsDrawer();
    } catch (e) {
      await modal.alert("Settings: " + e.message, { title: "Settings error" });
    }
  };
}

// PenguinProxy-compatible Eruda; it is lazy-loaded and remains hidden until requested.
const erudaBtn = document.getElementById("btn-eruda");
if (erudaBtn) {
  erudaBtn.onclick = async () => {
    try {
      await eruda.toggleEruda();
      setStatus("Eruda DevTools");
    } catch (error) {
      console.error("[n3xn Eruda]", error);
      setStatus("Eruda failed: " + (error.message || error));
    }
  };
}

// Welcome-screen actions intentionally reuse the existing file/import flows.
document.getElementById("welcome-new-file")?.addEventListener("click", () => document.getElementById("btn-new-file")?.click());
document.getElementById("welcome-import")?.addEventListener("click", () => document.getElementById("btn-import")?.click());
document.getElementById("welcome-github")?.addEventListener("click", () => document.getElementById("btn-github")?.click());

// Activity bar shortcuts reuse the existing, working IDE controls.
document.querySelectorAll("[data-ide-action]").forEach((button) => {
  button.addEventListener("click", () => {
    const action = button.dataset.ideAction;
    if (action === "explorer") document.querySelector(".sidebar")?.classList.remove("hidden");
    if (action === "terminal") document.getElementById("btn-toggle-term")?.click();
    if (action === "eruda") document.getElementById("btn-eruda")?.click();
    if (action === "settings") document.getElementById("btn-monaco-settings")?.click();
    document.querySelectorAll("[data-ide-action]").forEach((item) => item.classList.toggle("active", item === button));
  });
});

// Surface load errors instead of a silent blank UI
window.addEventListener("unhandledrejection", (e) => {
  console.error("Unhandled rejection", e.reason);
});
window.addEventListener("error", (e) => {
  console.error("Script error", e.message, e.filename);
});

// Media / HTML visual editors — bind safely
function bindToolButtons() {
  const mediaBtn = document.getElementById("btn-media");
  const htmlBtn = document.getElementById("btn-html-visual");

  if (mediaBtn) {
    mediaBtn.onclick = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        const p = window.__n3xnActivePath || null;
        const ext = (p || "").split(".").pop()?.toLowerCase() || "";
        setStatus("Opening Media editor…");
        if (["mp4", "webm", "mov"].includes(ext)) media.openAVEditor(p, "video");
        else if (["mp3", "wav", "ogg", "m4a"].includes(ext)) media.openAVEditor(p, "audio");
        else media.openMediaEditor(p);
        setStatus("Media editor open");
      } catch (err) {
        console.error(err);
        await modal.alert("Media button error: " + err.message, { title: "Media editor error" });
        setStatus("Media editor failed");
      }
    };
  }

  if (htmlBtn) {
    htmlBtn.onclick = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        let p = window.__n3xnActivePath;
        if (!p || !/\.html?$/i.test(p)) {
          p = await modal.prompt("Enter the HTML file path in VFS:", p || "/index.html", { title: "Open HTML visual editor", maxLength: 1024 });
        }
        if (!p) return;
        setStatus("Opening HTML visual editor…");
        htmlVisual.openHtmlVisual(p);
        setStatus("HTML visual editor open");
      } catch (err) {
        console.error(err);
        await modal.alert("HTML+ button error: " + err.message, { title: "HTML visual editor error" });
        setStatus("HTML visual failed");
      }
    };
  }
}

bindToolButtons();

// Console helpers: openMediaEditor() / openHtmlVisual('/page.html')
window.openMediaEditor = (p) => media.openMediaEditor(p || window.__n3xnActivePath || null);
window.openHtmlVisual = (p) =>
  htmlVisual.openHtmlVisual(p || window.__n3xnActivePath || "/index.html");

document.addEventListener("fullscreenchange", () => {
  requestAnimationFrame(() => {
    const inst = ed.getEditor && ed.getEditor();
    if (inst) inst.layout();
  });
});

// Collapsible terminal
const termPanel = document.getElementById("terminal-panel");
const termToggleBtn = document.getElementById("btn-toggle-term");

function toggleTerminal() {
  termPanel.classList.toggle("collapsed");
  const collapsed = termPanel.classList.contains("collapsed");
  termToggleBtn.textContent = collapsed ? "▲" : "▼";
  // Resize Monaco after terminal height change
  requestAnimationFrame(() => {
    const edInstance = ed.getEditor && ed.getEditor();
    if (edInstance) edInstance.layout();
  });
}

document.getElementById("terminal-toggle").onclick = (e) => {
  // Don't toggle when clicking clear button
  if (e.target.closest("#btn-clear-term")) return;
  toggleTerminal();
};

document.getElementById("btn-toggle-term").onclick = (e) => {
  e.stopPropagation();
  toggleTerminal();
};

function setStatus(msg) {
  document.getElementById("status-msg").textContent = msg;
}

window.addEventListener("n3xn-storage-progress", (event) => {
  const progress = event.detail || {};
  const path = String(progress.path || "file");
  const percent = Number.isFinite(progress.percent) ? progress.percent : 0;
  if (progress.phase === "saved") setStatus("Saved " + path);
  else if (progress.phase === "error") setStatus("Storage write failed: " + path);
  else setStatus("Compressing + encrypting " + path + " · " + percent + "%");
});

// Start
showAuth();


/* ========== PWA / Service Worker (ChromeOS install) ========== */
let deferredInstallPrompt = null;

export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const swUrl = new URL("../sw.js", import.meta.url);
  // Prefer root-relative so scope covers the app
  const path = "./sw.js";
  navigator.serviceWorker
    .register(path, { scope: "./" })
    .then((reg) => {
      console.log("[n3xn] SW registered", reg.scope);
      reg.update().catch(() => {});
    })
    .catch((err) => console.warn("[n3xn] SW register failed (ignored)", err && err.message ? err.message : err));
}

function setupInstallPrompt() {
  const btn = document.getElementById("btn-install-pwa");
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (btn) {
      btn.classList.remove("hidden");
      btn.style.display = "inline-block";
    }
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (btn) {
      btn.style.display = "none";
      btn.classList.add("hidden");
    }
    setStatus?.("App installed");
  });
  if (btn) {
    btn.onclick = async () => {
      if (!deferredInstallPrompt) {
        await modal.alert("Install not available yet.\n\nOn ChromeOS: open the browser menu (⋮) → Install page / Save and share → Install N3XN VFS.\n\nNeeds HTTPS + this site opened in Chrome.", { title: "Install N3XN" });
        return;
      }
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      if (btn) btn.style.display = "none";
      console.log("[n3xn] install choice", choice);
    };
  }
}

registerServiceWorker();
setupInstallPrompt();


/* ========== GitHub panel ========== */
(function setupGithubUi() {
  const btn = document.getElementById("btn-github");
  if (!btn) return;
  btn.onclick = async () => {
    try {
      const gh = await import("./github.js");
      const storage = await import("./storage-backends.js");
      gh.setLogger((msg) => {
        try {
          const el = document.getElementById("terminal-output");
          if (el) {
            const d = document.createElement("div");
            d.className = "out";
            d.textContent = msg;
            el.appendChild(d);
          }
        } catch (_) {}
      });
      // try restore token
      if (!gh.isAuthed() && db.isUnlocked()) {
        await gh.loadSavedToken().catch(() => {});
      }
      openGithubPanel(gh, storage);
    } catch (e) {
      await modal.alert("GitHub module: " + e.message, { title: "GitHub module error" });
    }
  };

  function openGithubPanel(gh, storage) {
    let panel = document.getElementById("github-panel");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "github-panel";
      panel.style.cssText =
        "position:fixed;inset:24px;z-index:99998;background:#0a0a0f;border:1px solid #333;" +
        "border-radius:8px;display:flex;flex-direction:column;box-shadow:0 0 40px rgba(255,255,255,0.1);overflow:hidden";
      panel.innerHTML = `
        <div style="padding:10px 14px;border-bottom:1px solid #333;display:flex;justify-content:space-between;align-items:center">
          <strong style="color:#8cf">GitHub VFS</strong>
          <button type="button" id="gh-close" class="btn small ghost">✕</button>
        </div>
        <div style="padding:12px 14px;overflow:auto;flex:1;font-size:12px;color:#ccc" id="gh-body"></div>
      `;
      document.body.appendChild(panel);
      panel.querySelector("#gh-close").onclick = () => {
        panel.style.display = "none";
      };
    }
    panel.style.display = "flex";
    const body = panel.querySelector("#gh-body");
    const u = gh.getUser();
    const cr = gh.getCurrentRepo();
    body.innerHTML = `
      <p style="color:#888;margin:0 0 10px">Separate from local VFS. Cache under <code>/gh/owner/repo/</code>. Token encrypted with account password.</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">
        <button type="button" class="btn small primary" id="gh-auth">Set classic PAT</button>
        <button type="button" class="btn small" id="gh-repos">List repos</button>
        <button type="button" class="btn small" id="gh-pull">Pull tree</button>
        <button type="button" class="btn small" id="gh-help">Token help</button>
        <button type="button" class="btn small ghost" id="gh-logout">Clear token</button>
      </div>
      <p><b>User:</b> ${u ? u.login : "(not signed in)"}</p>
      <p><b>Repo:</b> ${cr ? cr.owner + "/" + cr.repo + "@" + cr.branch : "(none — gh use owner/repo)"}</p>
      <p><b>Cache storage:</b> ${storage.getBackendId()} —
        <select id="gh-storage">
          ${storage.listBackends().map((b) => `<option value="${b.id}" ${b.id === storage.getBackendId() ? "selected" : ""}>${b.label}</option>`).join("")}
        </select>
      </p>
      <label>owner/repo</label>
      <input id="gh-repo-input" placeholder="owner/repo" value="${cr ? cr.owner + "/" + cr.repo : ""}"
        style="width:100%;margin:4px 0 8px;padding:6px;background:#111;border:1px solid #333;color:#eee" />
      <button type="button" class="btn small" id="gh-use">Use repo</button>
      <pre id="gh-out" style="margin-top:12px;background:#05070f;padding:8px;max-height:40vh;overflow:auto;white-space:pre-wrap"></pre>
    `;
    const out = (s) => {
      body.querySelector("#gh-out").textContent = typeof s === "string" ? s : JSON.stringify(s, null, 2);
    };
    body.querySelector("#gh-auth").onclick = async () => {
      const tok = await modal.prompt("Enter your GitHub classic token. It is sent only to the GitHub module.", "", { title: "GitHub sign-in", type: "password", maxLength: 512 });
      if (!tok) return;
      try {
        const user = await gh.setToken(tok);
        out("Signed in as " + user.login);
        openGithubPanel(gh, storage);
      } catch (e) {
        out("Error: " + e.message);
      }
    };
    body.querySelector("#gh-logout").onclick = async () => {
      await gh.clearToken();
      openGithubPanel(gh, storage);
    };
    body.querySelector("#gh-help").onclick = () => out(gh.tokenHelp());
    body.querySelector("#gh-repos").onclick = async () => {
      try {
        const repos = await gh.listRepos();
        out(repos.map((r) => `${r.private ? "[private]" : "[public]"} ${r.full_name}`).join("\n"));
      } catch (e) {
        out(e.message);
      }
    };
    body.querySelector("#gh-use").onclick = async () => {
      const spec = body.querySelector("#gh-repo-input").value.trim();
      if (!spec.includes("/")) return out("owner/repo required");
      const [o, r] = spec.split("/");
      try {
        await gh.setRepo(o, r);
        openGithubPanel(gh, storage);
      } catch (e) {
        out(e.message);
      }
    };
    body.querySelector("#gh-pull").onclick = async () => {
      const cr2 = gh.getCurrentRepo();
      if (!cr2) return out("Select a repo first");
      try {
        const n = await gh.pullTree(cr2.owner, cr2.repo, cr2.branch);
        out("Pulled " + n + " files");
        if (window.refreshTree) window.refreshTree();
      } catch (e) {
        out(e.message);
      }
    };
    body.querySelector("#gh-storage").onchange = (e) => {
      storage.setBackend(e.target.value);
      out("Storage: " + storage.getBackendId());
    };
  }
})();

// Restore GitHub token after login
const _bootApp = typeof bootApp === "function" ? bootApp : null;


/* ========== Chat sidebar (public rooms) ========== */
(function initChatSidebar() {
  const side = document.getElementById("chat-sidebar");
  if (!side) {
    console.warn("[n3xn] chat-sidebar element missing from DOM");
    return;
  }
  document.querySelectorAll(".open-chat-btn, #btn-chat-toggle").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      if (btn.id === "btn-chat-toggle") {
        side.classList.toggle("collapsed");
      } else {
        side.classList.remove("collapsed");
      }
      side.style.display = "flex";
      const collapsed = side.classList.contains("collapsed");
      import("./chat.js").then((c) => c.setSidebarCollapsed?.(collapsed)).catch(() => {});
    });
  });

  const msgs = document.getElementById("chat-messages");
  const peersEl = document.getElementById("chat-peers");
  const micBtn = document.getElementById("btn-mic");
  let videoOn = false;

  function appendMsg(m) {
    if (!msgs) return;
    import("./collab.js").then(async (collab) => {
      // reuse markdown renderer from collab if exported
      let body;
      try {
        const { renderMarkdownSafe } = await import("./collab.js");
        body = renderMarkdownSafe(m.text);
      } catch {
        body = document.createElement("div");
        body.textContent = m.text;
      }
      const wrap = document.createElement("div");
      wrap.className = "chat-msg";
      const meta = document.createElement("div");
      meta.className = "chat-msg-meta";
      meta.textContent = `${m.user || m.from} · ${new Date(m.ts || Date.now()).toLocaleTimeString()}`;
      const content = document.createElement("div");
      content.className = "chat-msg-body";
      content.appendChild(body);
      wrap.appendChild(meta);
      wrap.appendChild(content);
      msgs.appendChild(wrap);
      msgs.scrollTop = msgs.scrollHeight;
    });
  }

  function renderPeers(st) {
    if (!peersEl) return;
    peersEl.innerHTML = "";
    (st.peers || []).forEach((p) => {
      const el = document.createElement("span");
      el.className = "chat-peer" + (p.mic ? " mic-on" : "") + (p.level > 0.12 ? " talking" : "");
      el.id = "chat-peer-" + p.id;
      el.textContent = (p.user || p.id).slice(0, 16) + (p.mic ? " 🎤" : "");
      el.style.boxShadow = p.level > 0.05 ? `0 0 ${8 + p.level * 20}px rgba(0,243,255,${0.3 + p.level * 0.5})` : "";
      peersEl.appendChild(el);
    });
    if (micBtn) {
      micBtn.classList.toggle("mic-on", st.mic);
      micBtn.classList.toggle("mic-off", !st.mic);
    }
  }

  // toggle handled via .open-chat-btn / #btn-chat-toggle above

  // offer file-bound room when a collab path is active
  const roomSel = document.getElementById("chat-room-select");
  setInterval(() => {
    if (!roomSel) return;
    const path = window.__n3xnActivePath;
    let opt = roomSel.querySelector('option[data-file-room]');
    if (path && path.startsWith("/collab/")) {
      if (!opt) {
        opt = document.createElement("option");
        opt.dataset.fileRoom = "1";
        roomSel.appendChild(opt);
      }
      const rid = "file-" + path.replace(/\W+/g, "-").slice(0, 40);
      opt.value = rid;
      opt.textContent = "File: " + path.slice(0, 28);
    } else if (opt) {
      opt.remove();
    }
  }, 1000);

  document.getElementById("btn-chat-join")?.addEventListener("click", async () => {
    const chat = await import("./chat.js");
    const relay = document.getElementById("chat-relay-url")?.value?.trim();
    const room = document.getElementById("chat-room-select")?.value || "global-text";
    if (!relay) {
      setStatus("Enter WSS relay base URL");
      return;
    }
    chat.setChatHandlers({
      log: (m, c) => setStatus(m),
      message: appendMsg,
      presence: renderPeers,
      vcLevel: (id, level) => {
        const el = document.getElementById("chat-peer-" + id);
        if (el) {
          el.classList.toggle("talking", level > 0.12);
          el.style.boxShadow =
            level > 0.05 ? `0 0 ${8 + level * 20}px rgba(0,243,255,${0.3 + level * 0.5})` : "";
        }
      },
    });
    await chat.chatConnect(relay, room);
    setStatus("Joined chat room " + room);
  });

  document.getElementById("btn-chat-leave")?.addEventListener("click", async () => {
    const chat = await import("./chat.js");
    await chat.chatDisconnect();
  });

  document.getElementById("btn-chat-send")?.addEventListener("click", async () => {
    const chat = await import("./chat.js");
    const input = document.getElementById("chat-input");
    const text = input?.value || "";
    await chat.sendChat(text);
    if (input) input.value = "";
  });

  document.getElementById("chat-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      document.getElementById("btn-chat-send")?.click();
    }
  });

  micBtn?.addEventListener("click", async () => {
    const chat = await import("./chat.js");
    if (!chat.isChatConnected()) {
      // fall back: collab room mic if available
      setStatus("Join a chat room first (or use wss VC)");
    }
    const on = await chat.toggleMic();
    setStatus(on ? "Mic on" : "Mic off");
  });

  document.getElementById("btn-vc-join")?.addEventListener("click", async () => {
    const chat = await import("./chat.js");
    await chat.joinVcMesh();
  });

  document.getElementById("btn-vc-video")?.addEventListener("click", async () => {
    const chat = await import("./chat.js");
    videoOn = !videoOn;
    await chat.setVideo(videoOn);
    setStatus(videoOn ? "Video on" : "Video off");
  });
})();


import("./n3xn-devtools.js")
  .then((dt) => { try { if (localStorage.getItem("n3xn_devtools_auto") === "1") dt.mountHostDevtools(); } catch (_) {} })
  .catch((e) => console.warn("[n3xn] devtools", e));

window.__n3xnRunXdebug = async (path) => {
  try {
    const xd = await import("./xdebug.js");
    const p = path || window.__n3xnActivePath;
    if (!p) {
      console.warn("[n3xn xdebug] no active file path");
      return { ok: false, error: "no path" };
    }
    const r = await xd.xdebugPath(p, { live: false });
    console.info("[n3xn xdebug]", xd.formatReport?.(r, p) || r);
    return r;
  } catch (e) {
    console.error(e);
    throw e;
  }
};

try { vfsPicker.installApi?.(); } catch (_e) {}


/* Terminal vertical resize — workspace flexes to fit */
(function initTermResize() {
  const panel = document.getElementById("terminal-panel");
  if (!panel || panel.querySelector(".terminal-resize-handle")) return;
  const handle = document.createElement("div");
  handle.className = "terminal-resize-handle";
  handle.title = "Drag to resize terminal";
  panel.prepend(handle);
  let startY = 0, startH = 0;
  const onMove = (e) => {
    const y = e.touches ? e.touches[0].clientY : e.clientY;
    const dy = startY - y;
    const h = Math.min(window.innerHeight * 0.7, Math.max(32, startH + dy));
    document.documentElement.style.setProperty("--n3xn-term-h", h + "px");
    panel.style.height = h + "px";
    panel.classList.toggle("collapsed", h <= 36);
    try { window.__n3xnEditor?.layout?.(); } catch (_) {}
  };
  const onUp = () => {
    handle.classList.remove("dragging");
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
    window.removeEventListener("touchmove", onMove);
    window.removeEventListener("touchend", onUp);
  };
  const onDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    handle.classList.add("dragging");
    startY = e.touches ? e.touches[0].clientY : e.clientY;
    startH = panel.getBoundingClientRect().height;
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onUp);
  };
  handle.addEventListener("mousedown", onDown);
  handle.addEventListener("touchstart", onDown, { passive: false });
})();
