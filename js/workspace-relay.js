/* Workspace srcdoc relay + always-visible connection diagnostics. */
(function(win,doc){
  "use strict";
  const opener=win.opener;
  if(!opener||win.__n3xnWorkspaceRelay)return;
  win.__n3xnWorkspaceRelay=true;
  const buffer=Array.isArray(win.__n3xnWorkspaceLogBuffer)?win.__n3xnWorkspaceLogBuffer:[];
  const style=doc.createElement("style");
  style.textContent=`
    #n3xn-ws-diag{position:fixed;z-index:2147483647;right:12px;bottom:12px;width:min(560px,calc(100vw - 24px));max-height:min(42vh,360px);display:flex;flex-direction:column;background:rgba(4,9,16,.96);color:#d5e7f7;border:1px solid #34516a;border-radius:10px;box-shadow:0 8px 36px #0009;font:12px/1.45 ui-monospace,monospace;backdrop-filter:blur(12px)}
    #n3xn-ws-diag header{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #294052;font:600 11px system-ui,sans-serif}
    #n3xn-ws-diag header strong{flex:1;color:#7ee7c4}#n3xn-ws-diag button{border:1px solid #36536a;background:#122536;color:#d5e7f7;border-radius:5px;padding:4px 7px;font:11px system-ui;cursor:pointer}
    #n3xn-ws-diag pre{margin:0;padding:9px 10px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;user-select:text}
    #n3xn-ws-diag[data-collapsed="true"] pre{display:none}#n3xn-ws-diag .err{color:#ff9c9c}#n3xn-ws-diag .warn{color:#ffd28a}
  `;
  (doc.head||doc.documentElement).appendChild(style);
  const panel=doc.createElement("section");panel.id="n3xn-ws-diag";
  panel.innerHTML='<header><strong>WorkSpaces · live connection trace</strong><button type="button" data-action="copy">Copy</button><button type="button" data-action="clear">Clear</button><button type="button" data-action="toggle">Hide</button></header><pre id="n3xn-ws-diag-log" aria-live="polite"></pre>';
  const attachPanel=()=>{if(!panel.isConnected)(doc.body||doc.documentElement).appendChild(panel);};
  if(doc.body)attachPanel();else doc.addEventListener("DOMContentLoaded",attachPanel,{once:true});
  const output=panel.querySelector("pre");
  const format=entry=>Math.max(0,Number(entry.elapsed)||0).toString().padStart(5," ")+"ms ["+String(entry.level||"info").toUpperCase()+"] "+String(entry.stage||"event")+(entry.detail==null?"":"  "+(typeof entry.detail==="string"?entry.detail:JSON.stringify(entry.detail)));
  const append=entry=>{if(!entry)return;const line=doc.createElement("div");line.className=entry.level==="error"?"err":entry.level==="warn"?"warn":"";line.textContent=format(entry);output.appendChild(line);while(output.childNodes.length>500)output.removeChild(output.firstChild);output.scrollTop=output.scrollHeight;};
  const record=entry=>{if(!entry)return;const item={...entry,elapsed:entry.elapsed??Math.max(0,Date.now()-(buffer[0]?.ts||Date.now()))};buffer.push(item);if(buffer.length>500)buffer.splice(0,buffer.length-500);append(item);};
  win.__n3xnWorkspaceLogRender=append;buffer.forEach(append);
  win.addEventListener("error",event=>record({stage:"popup.window.error",detail:{message:event.message,source:event.filename,line:event.lineno},level:"error"}));
  win.addEventListener("unhandledrejection",event=>record({stage:"popup.unhandledrejection",detail:String(event.reason?.stack||event.reason?.message||event.reason),level:"error"}));
  panel.addEventListener("click",async event=>{
    const action=event.target&&event.target.getAttribute("data-action");
    if(action==="toggle"){const collapsed=panel.dataset.collapsed!=="true";panel.dataset.collapsed=String(collapsed);event.target.textContent=collapsed?"Show":"Hide";}
    else if(action==="clear"){output.textContent="";append({stage:"diagnostics.view.cleared",detail:"Log buffer retained.",level:"info"});}
    else if(action==="copy"){try{await win.navigator.clipboard.writeText(buffer.map(format).join("\n"));append({stage:"diagnostics.copy.complete",detail:buffer.length+" buffered events"});}catch(error){append({stage:"diagnostics.copy.failed",detail:error.message||String(error),level:"error"});}}
  });
  const frame=()=>doc.querySelector("iframe");
  win.addEventListener("message",event=>{
    const data=event.data||{},port=event.ports&&event.ports[0],activeFrame=frame();
    if(event.source===opener&&data.type==="N3XN_RUNTIME_COMMAND"&&port){
      if(activeFrame&&activeFrame.contentWindow){try{activeFrame.contentWindow.postMessage(data,"*",[port]);}catch(_){try{port.postMessage({error:"Runtime command relay unavailable."});}catch(__){}}}
      else try{port.postMessage({error:"Workspace frame is not ready."});}catch(_){}
      return;
    }
    if(!activeFrame||event.source!==activeFrame.contentWindow)return;
    if(data.type==="N3XN_RUNTIME_METRICS"){try{opener.postMessage(data,"*");}catch(_){}return;}
    if(data.type==="N3XN_WORKSPACE_DIAGNOSTIC"){
      record({ts:data.ts||Date.now(),stage:data.stage,detail:data.detail,level:data.level||"info"});
      try{opener.postMessage(data,"*");}catch(_){}return;
    }
    if(port&&data.type&&String(data.type).startsWith("N3XN_WORKSPACE_")){try{opener.postMessage(data,"*",[port]);}catch(_){try{port.postMessage({error:"Workspace relay unavailable."});}catch(__){}}}
  });
  if(win.navigator.serviceWorker)win.navigator.serviceWorker.addEventListener("message",event=>{const data=event.data||{};if(data.type==="N3XN_WORKSPACE_DIAGNOSTIC")record({ts:data.ts||Date.now(),stage:data.stage,detail:data.detail,level:data.level||"info"});});
  record({stage:"runtime.relay.ready",detail:{opener:!!opener,iframePresent:!!frame()},level:"info"});
})(window,document);
