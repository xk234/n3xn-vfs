/* Relays only the N3XN workspace protocol between the srcdoc frame and its opener. */
(function(win,doc){
  "use strict";
  const opener=win.opener;
  if(!opener||win.__n3xnWorkspaceRelay)return;
  win.__n3xnWorkspaceRelay=true;
  win.addEventListener("message",event=>{
    const data=event.data||{},port=event.ports&&event.ports[0],frame=doc.querySelector("iframe");
    if(event.source===opener&&data.type==="N3XN_RUNTIME_COMMAND"&&port){
      if(frame&&frame.contentWindow){try{frame.contentWindow.postMessage(data,"*",[port]);}catch(_){try{port.postMessage({error:"Runtime command relay unavailable."});}catch(__){}}}
      else try{port.postMessage({error:"Workspace frame is not ready."});}catch(_){}
      return;
    }
    if(!frame||event.source!==frame.contentWindow)return;
    if(data.type==="N3XN_RUNTIME_METRICS"){try{opener.postMessage(data,"*");}catch(_){}return;}
    if(port&&data.type&&String(data.type).startsWith("N3XN_WORKSPACE_")){
      try{opener.postMessage(data,"*",[port]);}catch(_){try{port.postMessage({error:"Workspace relay unavailable."});}catch(__){}}
    }
  });
})(window,document);
