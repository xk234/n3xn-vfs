/* N3XN runtime telemetry agent. Passive browser timing plus Eruda's own event/request records. */
(function(win,doc){
  "use strict";
  if(!win||!doc||win.__n3xnRuntimeAgent)return;
  const script=doc.currentScript;
  const decode=value=>{try{return decodeURIComponent(value||"");}catch(_){return value||"";}};
  const runtimeId=decode(script&&script.dataset.runtimeId)||("runtime-"+Date.now().toString(36));
  const workspaceId=decode(script&&script.dataset.workspaceId);
  const channelType=workspaceId?"N3XN_RUNTIME_METRICS":"N3XN_STANDALONE_METRICS";
  const events=[],connections=[],consoleQueue=[];
  const networkSeen=new Map();
  let paused=false,fps=0,frames=0,frameStart=win.performance.now(),lastFrame=0;
  let consoleAttached=false;
  const safe=(value,max=1200)=>String(value==null?"":value).slice(0,max);
  const redactUrl=value=>{try{const url=new URL(String(value),win.location.href);url.username="";url.password="";for(const key of url.searchParams.keys())if(/token|key|auth|session|signature|sig|password|secret|credential/i.test(key))url.searchParams.set(key,"[redacted]");url.hash="";return safe(url.href,1200);}catch(_){return safe(value,1200);}};
  const safeHeaders=headers=>{const out={};if(!headers||typeof headers!=="object")return out;for(const [name,value] of Object.entries(headers).slice(0,80))out[safe(name,100)]=/authorization|cookie|token|api[-_]?key|secret|password|credential/i.test(name)?"[redacted]":safe(value,500);return out;};
  const serialize=value=>{
    try{
      if(value instanceof Error)return safe(value.stack||value.message,1200);
      if(typeof value==="string")return safe(value,1200);
      const text=JSON.stringify(value,(_key,item)=>typeof item==="bigint"?String(item)+"n":item);
      return safe(text===undefined?String(value):text,1200);
    }catch(_){return safe(value,1200);}
  };
  const push=(type,detail)=>{events.push({time:Date.now(),type,detail});if(events.length>120)events.splice(0,events.length-120);};
  const classify=url=>{
    const value=redactUrl(url),match=value.match(/^([a-z][a-z0-9+.-]*):/i),scheme=match?match[1].toLowerCase():"relative";
    const kind=scheme==="wss"||scheme==="ws"?( /wisp/i.test(value)?"wisp-websocket":"websocket" ):scheme==="https"?"https":scheme==="http"?"http":scheme==="blob"?"blob":scheme==="file"?"file":scheme==="data"?"data":scheme;
    return{scheme,kind};
  };
  const memory=()=>{const item=win.performance&&win.performance.memory;return item?{usedJSHeapSize:item.usedJSHeapSize,totalJSHeapSize:item.totalJSHeapSize,jsHeapSizeLimit:item.jsHeapSizeLimit}:null;};
  const capabilities=()=>{
    let local=false,session=false;try{local=!!win.localStorage;}catch(_){}try{session=!!win.sessionStorage;}catch(_){}
    return{secureContext:!!win.isSecureContext,origin:safe(win.location.origin,300),protocol:win.location.protocol,indexedDB:!!win.indexedDB,opfs:!!(win.navigator.storage&&win.navigator.storage.getDirectory),storageEstimate:!!(win.navigator.storage&&win.navigator.storage.estimate),cacheStorage:!!win.caches,serviceWorker:!!win.navigator.serviceWorker,localStorage:local,sessionStorage:session,worker:typeof win.Worker==="function",sharedWorker:typeof win.SharedWorker==="function",webSocket:typeof win.WebSocket==="function",webRTC:typeof win.RTCPeerConnection==="function",offscreenCanvas:typeof win.OffscreenCanvas==="function",wasm:!!win.WebAssembly};
  };
  function frame(now){
    if(!paused){
      if(lastFrame&&now-lastFrame>100)push("spike",{kind:"frame",duration:Math.round(now-lastFrame)+"ms"});
      frames++;
      if(now-frameStart>=1000){fps=Math.round(frames*1000/(now-frameStart));frames=0;frameStart=now;}
      lastFrame=now;
    }
    win.requestAnimationFrame(frame);
  }
  if(typeof win.requestAnimationFrame==="function")win.requestAnimationFrame(frame);
  function observe(type,callback){
    if(!win.PerformanceObserver)return;
    try{const observer=new win.PerformanceObserver(list=>list.getEntries().forEach(entry=>{try{callback(entry);}catch(_){}}));observer.observe({type,buffered:true});}catch(_){}
  }
  observe("resource",entry=>{
    const url=redactUrl(entry.name),kind=classify(url);
    const item={time:Date.now(),url,scheme:kind.scheme,kind:kind.kind,initiator:safe(entry.initiatorType,40),duration:Math.round(entry.duration*10)/10,transferSize:Number(entry.transferSize||0),encodedBodySize:Number(entry.encodedBodySize||0),decodedBodySize:Number(entry.decodedBodySize||0),responseStatus:Number(entry.responseStatus||0)};
    connections.push(item);if(connections.length>250)connections.splice(0,connections.length-250);
    if(entry.duration>1500)push("spike",{kind:"slow-resource",url,duration:item.duration+"ms"});
    if(entry.transferSize>5242880)push("spike",{kind:"large-transfer",url,bytes:entry.transferSize});
  });
  observe("longtask",entry=>{if(entry.duration>=50)push("spike",{kind:"long-task",duration:Math.round(entry.duration)+"ms",name:safe(entry.name,100)});});
  observe("long-animation-frame",entry=>{if(entry.duration>=50)push("spike",{kind:"long-animation-frame",duration:Math.round(entry.duration)+"ms"});});
  observe("event",entry=>{if(entry.duration>=100)push("spike",{kind:"slow-event",name:safe(entry.name,80),duration:Math.round(entry.duration)+"ms"});});
  win.addEventListener("error",event=>push("error",{message:safe(event.message||event.target&&(event.target.src||event.target.href)||"Resource/script error",1200),file:safe(event.filename,1000),line:event.lineno||0}),true);
  win.addEventListener("unhandledrejection",event=>push("unhandled-rejection",serialize(event.reason)));
  win.addEventListener("securitypolicyviolation",event=>push("csp",{directive:safe(event.violatedDirective,200),blockedURI:safe(event.blockedURI,1000),file:safe(event.sourceFile,1000)}));
  win.addEventListener("n3xn-eruda-error",event=>push("eruda-error",safe(event.detail,500)));
  win.addEventListener("n3xn-wisp-config",event=>{const endpoint=redactUrl(event.detail&&event.detail.endpoint||"");if(endpoint)push("wisp-config",{endpoint,kind:"wisp-websocket"});});
  const capturedConsoleMethods=["log","info","warn","error","debug","trace"];
  function attachConsoleCapture(){
    for(const level of capturedConsoleMethods){
      const current=win.console&&win.console[level];
      if(typeof current!=="function"||current.__n3xnRuntimeCapture)continue;
      const wrapped=function(...args){
        try{consoleQueue.push({time:Date.now(),level,args:args.slice(0,12).map(serialize)});if(consoleQueue.length>250)consoleQueue.shift();}catch(_){}
        return current.apply(this,args);
      };
      try{Object.defineProperty(wrapped,"__n3xnRuntimeCapture",{value:true});win.console[level]=wrapped;}catch(_){}
    }
  }
  function resolveFunction(path){
    const parts=String(path||"").split(".").filter(Boolean);
    if(!parts.length||parts.some(part=>!/^[$A-Z_a-z][$0-9A-Z_a-z]*$/.test(part)))throw new Error("Use a valid dotted global function path.");
    let owner=win;
    for(const part of parts.slice(0,-1)){owner=owner&&owner[part];if(owner==null)throw new Error("Function path not found: "+path);}
    const fn=owner&&owner[parts[parts.length-1]];
    if(typeof fn!=="function")throw new Error("Global function not found: "+path);
    return{owner,fn};
  }
  function attachEruda(){
    attachConsoleCapture();
    const eruda=win.eruda;if(!eruda||typeof eruda.get!=="function")return;
    try{
      const consoleTool=eruda.get("console");
      if(consoleTool&&!consoleTool.__n3xnBridgeAttached&&typeof consoleTool.on==="function"){
        consoleTool.__n3xnBridgeAttached=true;
        for(const level of ["trace","debug","info","warn","error","log","html"]){
          consoleTool.on(level,(...args)=>{
            consoleQueue.push({time:Date.now(),level,args:args.slice(0,12).map(serialize)});
            if(consoleQueue.length>100)consoleQueue.shift();
          });
        }
      }
      consoleAttached=!!consoleTool;
    }catch(_){}
  }
  function pollErudaNetwork(){
    const eruda=win.eruda;if(!eruda||typeof eruda.get!=="function")return;
    try{
      const tool=eruda.get("network"),requests=tool&&tool._requests;
      if(!requests)return;
      for(const [requestId,request] of Object.entries(requests)){
        if(!request||typeof request!=="object")continue;
        const url=redactUrl(request.url),kind=classify(url);
        const item={time:Date.now(),url,scheme:kind.scheme,kind:kind.kind,method:safe(request.method||"GET",20),status:Number(request.status||0),type:safe(request.type,40),subType:safe(request.subType,60),size:Number(request.size||0),duration:Number(request.time||0),failed:!!request.hasErr,done:!!request.done,requestHeaders:safeHeaders(request.reqHeaders),responseHeaders:safeHeaders(request.resHeaders),source:"eruda-network"};
        const signature=[item.status,item.size,item.duration,item.failed,item.done,item.type,item.subType].join("|");
        if(networkSeen.get(requestId)!==signature){
          networkSeen.set(requestId,signature);connections.push(item);
          if(connections.length>250)connections.splice(0,connections.length-250);
          push("network-request",item);
        }
      }
      if(networkSeen.size>1200){const keep=new Set(Object.keys(requests));for(const key of networkSeen.keys())if(!keep.has(key))networkSeen.delete(key);}
    }catch(_){}
  }
  function snapshot(){return{at:Date.now(),fps,memory:memory(),resourceCount:win.performance.getEntriesByType("resource").length,url:safe(win.location.href,1200),title:safe(doc.title,200),origin:safe(win.location.origin,300),protocol:win.location.protocol,consoleAttached};}
  const send=()=>{
    if(paused)return;
    attachEruda();pollErudaNetwork();
    const target=win.parent&&win.parent!==win?win.parent:win.opener;
    if(!target)return;
    const payload={snapshot:snapshot(),capabilities:capabilities(),events:events.splice(0,100),connections:connections.splice(0,100),consoleLogs:consoleQueue.splice(0,100)};
    try{target.postMessage({type:channelType,workspaceId:workspaceId||undefined,runtimeId,metrics:payload},"*");}catch(_){}
  };
  const mark=name=>{const value=safe(name||"n3xn-marker",100);win.performance.mark(value);return value;};
  win.n3xn=win.n3xn||{};
  win.n3xn.runtimeMonitor=Object.freeze({capabilities,snapshot,mark,pause(){paused=true;},resume(){paused=false;send();}});
  win.addEventListener("message",event=>{
    const data=event.data||{},port=event.ports&&event.ports[0];
    if(data.type!=="N3XN_RUNTIME_COMMAND"||!port)return;
    const expectedHost=win.parent&&win.parent!==win?win.parent:win.opener;
    if(!expectedHost||event.source!==expectedHost){try{port.postMessage({error:"Untrusted runtime bridge sender."});port.close();}catch(_){}return;}
    Promise.resolve().then(()=>{
      if(data.action==="pause"){paused=true;return{paused:true};}
      if(data.action==="resume"){paused=false;send();return{paused:false};}
      if(data.action==="snapshot")return{snapshot:snapshot(),capabilities:capabilities()};
      if(data.action==="mark")return{marked:mark(data.args&&data.args.name)};
      if(data.action==="capabilities")return capabilities();
      if(data.action==="evaluate"){
        const code=String(data.args&&data.args.code||"");
        if(!code.trim())throw new Error("No JavaScript supplied.");
        if(code.length>20000)throw new Error("Runtime command exceeds 20,000 characters.");
        const result=win.eval(code);
        return{value:serialize(result),type:typeof result};
      }
      if(data.action==="call"){
        const target=resolveFunction(data.args&&data.args.path);
        const args=Array.isArray(data.args&&data.args.args)?data.args.args:[];
        if(args.length>50)throw new Error("A function call is limited to 50 arguments.");
        const result=target.fn.apply(target.owner,args);
        if(result&&typeof result.then==="function")return Promise.resolve(result).then(value=>({value:serialize(value),type:typeof value,async:true}));
        return{value:serialize(result),type:typeof result,async:false};
      }
      if(data.action.startsWith("console.")){
        const level=data.action.slice(8);
        if(level==="clear"){win.console.clear&&win.console.clear();return{cleared:true};}
        if(!capturedConsoleMethods.includes(level))throw new Error("Unsupported console method.");
        win.console[level](...(Array.isArray(data.args&&data.args.values)?data.args.values:[data.args&&data.args.value]));
        return{logged:true,level};
      }
      if(data.action==="eruda.show"){if(win.eruda&&win.eruda.show)win.eruda.show();return{shown:!!win.eruda};}
      if(data.action==="eruda.hide"){if(win.eruda&&win.eruda.hide)win.eruda.hide();return{hidden:!!win.eruda};}
      throw new Error("Unsupported runtime command.");
    }).then(result=>port.postMessage({result}),error=>port.postMessage({error:safe(error.message,500)})).finally(()=>port.close());
  });
  win.__n3xnRuntimeAgent={runtimeId,workspaceId,capabilities,snapshot,send,pause(){paused=true;},resume(){paused=false;send();}};
  const workspaceConfig=win.n3xn&&win.n3xn.workspace&&win.n3xn.workspace.config;const wispEndpoint=workspaceConfig&&workspaceConfig.network&&workspaceConfig.network.wisp&&workspaceConfig.network.wisp.endpoint;if(wispEndpoint)push("wisp-config",{endpoint:redactUrl(wispEndpoint),kind:"wisp-websocket",enabled:!!workspaceConfig.network.wisp.enabled});
  push("runtime-ready",{runtimeId,workspaceId:workspaceId||null,protocol:win.location.protocol,capabilities:capabilities()});
  attachConsoleCapture();
  win.setInterval(send,500);
  win.setInterval(()=>{attachConsoleCapture();attachEruda();pollErudaNetwork();},500);
})(window,document);
