/**
 * N3XN WorkSpaces same-tab launcher.
 * The workspace runtime lives in an iframe inside the current N3XN document;
 * no popup, opener, popup relay, or cross-window bridge is involved.
 */
export function installWorkspaceLauncher() {
  const button = document.getElementById("btn-workspaces");
  if (!button || button.__n3xnSameTabBound) return;
  button.__n3xnSameTabBound = true;

  const overlay = document.createElement("section");
  overlay.id = "n3xn-workspaces-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `
    <style>
      #n3xn-workspaces-overlay{position:fixed;inset:0;z-index:10000;background:var(--bg,#080b12);color:var(--text,#e8edf5);display:flex;flex-direction:column;overflow:hidden}
      #n3xn-workspaces-overlay[hidden]{display:none!important}
      #n3xn-workspaces-overlay .ws-top{height:48px;flex:none;display:flex;align-items:center;gap:10px;padding:0 14px;background:var(--bg-panel,#111827);border-bottom:1px solid var(--border,#293449)}
      #n3xn-workspaces-overlay .ws-top strong{flex:1;font:600 13px system-ui;letter-spacing:.08em}
      #n3xn-workspaces-overlay .ws-body{flex:1;min-height:0;overflow:auto;padding:clamp(12px,3vw,28px)}
      #n3xn-workspaces-overlay .ws-layout{width:min(980px,100%);margin:auto;display:grid;gap:14px}
      #n3xn-workspaces-overlay .ws-panel{padding:16px;background:var(--bg-panel,#111827);border:1px solid var(--border,#293449);border-radius:10px}
      #n3xn-workspaces-overlay h1{font-size:24px;margin:0 0 6px}
      #n3xn-workspaces-overlay h2{font-size:13px;margin:0 0 12px}
      #n3xn-workspaces-overlay p{color:var(--text-dim,#9aa8ba);font-size:12px;line-height:1.5}
      #n3xn-workspaces-overlay .ws-items{display:grid;gap:8px}
      #n3xn-workspaces-overlay .ws-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px;background:var(--bg-elevated,#182233);border:1px solid var(--border,#293449);border-radius:7px}
      #n3xn-workspaces-overlay .ws-item span{overflow-wrap:anywhere}
      #n3xn-workspaces-overlay .ws-create{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
      #n3xn-workspaces-overlay label{display:grid;gap:5px;font-size:11px;color:var(--text-dim,#9aa8ba)}
      #n3xn-workspaces-overlay input{width:100%;min-width:0;padding:9px;background:var(--bg,#080b12);color:var(--text,#e8edf5);border:1px solid var(--border,#293449);border-radius:6px}
      #n3xn-workspaces-overlay .ws-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
      #n3xn-workspaces-overlay .ws-status{min-height:20px;white-space:pre-wrap;color:var(--accent-blue,#7dd3fc)}
      #n3xn-workspaces-overlay .ws-status.error{color:var(--error,#fb7185)}
      #n3xn-workspaces-overlay .ws-log{height:190px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;background:#05080d;color:#b9f6d2;border:1px solid var(--border,#293449);border-radius:7px;padding:10px;font:11px/1.5 ui-monospace,monospace;user-select:text}
      #n3xn-workspaces-overlay .ws-runtime{flex:1;min-height:0;display:none}
      #n3xn-workspaces-overlay .ws-runtime.active{display:block;position:relative}
      #n3xn-workspaces-overlay .ws-runtime iframe{display:block;width:100%;height:100%;border:0;background:white}
      #n3xn-workspaces-overlay .ws-picker[hidden]{display:none}
      @media(max-width:560px){#n3xn-workspaces-overlay .ws-create{grid-template-columns:1fr}#n3xn-workspaces-overlay .ws-log{height:150px}}
    </style>
    <header class="ws-top">
      <button type="button" class="btn small ghost" data-ws-action="back" hidden>← WorkSpaces</button>
      <strong>N3XN / WORKSPACES</strong>
      <button type="button" class="btn small ghost" data-ws-action="close">Close ✕</button>
    </header>
    <div class="ws-body ws-picker">
      <div class="ws-layout">
        <section class="ws-panel"><h1>WorkSpaces</h1><p>Open or create an application workspace. The runtime stays inside this tab.</p></section>
        <section class="ws-panel"><h2>Existing WorkSpaces</h2><div class="ws-items" data-ws-items>Loading…</div></section>
        <section class="ws-panel">
          <h2>Create WorkSpace</h2>
          <div class="ws-create">
            <label>Workspace ID<input data-ws-id maxlength="64" placeholder="my-application" autocomplete="off"></label>
            <label>Display name<input data-ws-name maxlength="100" placeholder="My application" autocomplete="off"></label>
          </div>
          <div class="ws-actions"><button type="button" class="btn primary" data-ws-action="create">Create and launch</button></div>
        </section>
        <section class="ws-panel">
          <h2>Connection diagnostics</h2>
          <p data-ws-progress>Starting same-tab launcher…</p>
          <div class="ws-actions"><button type="button" class="btn small" data-ws-action="copy">Copy logs</button><button type="button" class="btn small ghost" data-ws-action="clear">Clear view</button></div>
          <pre class="ws-log" data-ws-log aria-live="polite"></pre>
          <p>Logs are also forwarded to the independent WorkSpaces trace panel.</p>
        </section>
        <p class="ws-status" data-ws-status>Connecting to N3XN…</p>
      </div>
    </div>
    <div class="ws-runtime" data-ws-runtime></div>
  `;
  document.body.appendChild(overlay);

  const $ = selector => overlay.querySelector(selector);
  const picker = $(".ws-picker"), runtime = $("[data-ws-runtime]");
  const items = $("[data-ws-items]"), status = $("[data-ws-status]");
  const progress = $("[data-ws-progress]"), logElement = $("[data-ws-log]");
  const backButton = $('[data-ws-action="back"]');
  const logBuffer = [];
  let activeFrame = null, busy = false;

  const log = (stage, detail = "", level = "info") => {
    const entry = { ts:Date.now(), elapsed:logBuffer.length ? Date.now()-logBuffer[0].ts : 0, stage, detail, level };
    logBuffer.push(entry);
    if (logBuffer.length > 500) logBuffer.shift();
    const line = entry.elapsed + "ms [" + level.toUpperCase() + "] " + stage +
      (detail === "" ? "" : "  " + (typeof detail === "string" ? detail : JSON.stringify(detail)));
    logElement.textContent += (logElement.textContent ? "\n" : "") + line;
    logElement.scrollTop = logElement.scrollHeight;
    progress.textContent = stage.replace(/[._-]+/g," ") + (typeof detail === "string" && detail ? " — " + detail : "");
    try { window.__n3xnWorkspaceDiag?.log(stage,detail,level); } catch (_) {}
  };
  const setStatus = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle("error",error);
    log("ui.status",message,error?"error":"info");
  };
  const setBusy = value => {
    busy = value;
    overlay.querySelectorAll("button").forEach(item => {
      if (item.dataset.wsAction !== "close" && item.dataset.wsAction !== "back") item.disabled = value;
    });
  };
  const showPicker = () => {
    runtime.classList.remove("active");
    picker.hidden = false;
    backButton.hidden = true;
    if (activeFrame) { activeFrame.remove(); activeFrame = null; }
  };
  const showRuntime = () => {
    picker.hidden = true;
    runtime.classList.add("active");
    backButton.hidden = false;
  };
  const refresh = async () => {
    log("workspace.registry.list.start");
    try {
      const api = window.n3xn?.workspaces;
      if (!api) throw new Error("N3XN WorkSpaces API is not initialized. Sign in and try again.");
      const rows = await api.list();
      log("workspace.registry.list.complete",{count:rows.length,ids:rows.map(item=>item.id)});
      items.textContent = "";
      if (!rows.length) {
        const empty = document.createElement("p");
        empty.textContent = "No WorkSpaces yet. Create your first one below.";
        items.appendChild(empty);
      }
      rows.forEach(item => {
        const row = document.createElement("div"); row.className = "ws-item";
        const label = document.createElement("span"); label.textContent = item.id;
        const open = document.createElement("button"); open.type = "button"; open.className = "btn small primary"; open.textContent = "Open";
        open.addEventListener("click",() => launch(item.id,false,item.id));
        row.append(label,open); items.appendChild(row);
      });
      setStatus(rows.length + " workspace(s) available.");
    } catch (error) {
      log("workspace.registry.list.failed",{name:error.name,message:error.message,stack:error.stack},"error");
      items.textContent = "Could not load WorkSpaces.";
      setStatus(error.message || String(error),true);
    }
  };
  const launch = async (id, create = false, name = id) => {
    if (busy) return;
    setBusy(true);
    setStatus((create?"Creating ":"Opening ")+id+"…");
    log("workspace.launch.request",{id,create,target:"same-tab-iframe"});
    try {
      const api = window.n3xn?.workspaces;
      if (!api) throw new Error("N3XN WorkSpaces API is not initialized.");
      let workspace;
      if (create) {
        const safeName = String(name || id).replace(/[&<>"]/g,"");
        const starter = "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>"+safeName+"</title></head><body style='font:16px system-ui;max-width:760px;margin:3rem auto;padding:1rem'><h1>"+safeName+"</h1><p>Your N3XN application workspace is ready.</p><pre>Try n3xn.fs, n3xn.python, n3xn.proxy, and n3xn.storage.</pre></body></html>";
        log("workspace.registry.create.start",id);
        workspace = await api.create({id,name:name||id},{entryContent:starter});
      } else {
        log("workspace.registry.open.start",id);
        workspace = await api.open(id);
      }
      log("workspace.registry.ready",{id:workspace.id,root:workspace.root});
      showRuntime();
      activeFrame = document.createElement("iframe");
      activeFrame.title = workspace.config?.app?.name || workspace.id;
      activeFrame.setAttribute("allow","fullscreen; autoplay; clipboard-read; clipboard-write");
      activeFrame.style.cssText = "width:100%;height:100%;border:0;display:block;background:#fff";
      runtime.appendChild(activeFrame);
      log("runtime.frame.created",{sameTab:true,connected:activeFrame.isConnected});
      const result = await workspace.launch({
        frame:activeFrame,
        onProgress:(stage,detail,level)=>log(stage,detail,level)
      });
      if (result?.cancelled) {
        setStatus("Launch cancelled during the security review.");
        showPicker();
      } else {
        log("workspace.launch.returned",{mode:result?.mode,url:result?.url,sameTab:true});
        setStatus("Workspace running in this tab.");
      }
    } catch (error) {
      log("workspace.launch.failed",{name:error?.name,message:error?.message||String(error),stack:error?.stack||null},"error");
      setStatus("Could not launch "+id+": "+(error.message||error),true);
      showPicker();
    } finally { setBusy(false); }
  };

  button.addEventListener("click",() => {
    overlay.hidden = false;
    showPicker();
    log("launcher.opened",{sameTab:true,serviceWorker:!!navigator.serviceWorker?.controller});
    refresh();
  });
  overlay.addEventListener("click",event => {
    const action = event.target.closest("[data-ws-action]")?.dataset.wsAction;
    if (!action) return;
    if (action === "close") {
      overlay.hidden = true;
      showPicker();
    } else if (action === "back") {
      showPicker();
      refresh();
    } else if (action === "create") {
      const id = $("[data-ws-id]").value.trim();
      const name = $("[data-ws-name]").value.trim() || id;
      if (!id) { setStatus("Enter a workspace ID first.",true); return; }
      launch(id,true,name);
    } else if (action === "copy") {
      navigator.clipboard.writeText(logBuffer.map(entry=>entry.elapsed+"ms ["+entry.level.toUpperCase()+"] "+entry.stage+" "+(typeof entry.detail==="string"?entry.detail:JSON.stringify(entry.detail))).join("\n"))
        .then(()=>log("diagnostics.copy.complete",{events:logBuffer.length}))
        .catch(error=>log("diagnostics.copy.failed",error.message||String(error),"error"));
    } else if (action === "clear") {
      logElement.textContent = "";
      log("diagnostics.view.cleared","Log buffer retained.");
    }
  });
  window.__n3xnWorkspacesLauncherBound = true;
  log("launcher.handler.bound",{buttonId:button.id,mode:"same-tab"});
  return overlay;
}
