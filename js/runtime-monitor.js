/* N3XN Runtime Monitor: host-side metrics and explicit workspace controls.
 * It never patches fetch, XHR, console, DOM APIs, or application globals.
 */
(function(win){
"use strict";
if(!win||win.__n3xnRuntimeMonitor)return;
const events=[],workspaces=new Map(),standaloneTargets=new Map(),standaloneTargetIds=new WeakMap(),MAX=900;
let standaloneSequence=0;
let paused=false,fps=0,frames=0,frameStart=performance.now(),lastFrame=0,raf=0;
const str=(v,n=1000)=>String(v==null?"":v).slice(0,n);
function push(type,detail,source="n3xn"){events.push({time:Date.now(),type,detail,source});if(events.length>MAX)events.splice(0,events.length-MAX);}
function frame(now){if(!paused){if(lastFrame&&now-lastFrame>100)push("spike",{kind:"frame",duration:Math.round(now-lastFrame)+"ms"},"host");frames++;if(now-frameStart>=1000){fps=Math.round(frames*1000/(now-frameStart));frames=0;frameStart=now;}lastFrame=now;}raf=win.requestAnimationFrame(frame);}
raf=win.requestAnimationFrame(frame);
function observe(type,fn){if(!win.PerformanceObserver)return;try{const o=new win.PerformanceObserver(list=>list.getEntries().forEach(e=>{try{fn(e);}catch(_){}}));o.observe({type,buffered:true});}catch(_){}}
observe("resource",e=>{const url=str(e.name,1200),match=url.match(/^([a-z][a-z0-9+.-]*):/i),scheme=match?match[1].toLowerCase():"relative",kind=scheme==="wss"||scheme==="ws"?( /wisp/i.test(url)?"wisp-websocket":"websocket" ):scheme==="https"?"https":scheme==="http"?"http":scheme;const detail={url,scheme,kind,initiator:str(e.initiatorType,40),duration:Math.round(e.duration*10)/10,transferSize:e.transferSize||0,encodedBodySize:e.encodedBodySize||0,decodedBodySize:e.decodedBodySize||0,responseStatus:e.responseStatus||0};push("connection",detail,"host");if(e.duration>1500)push("spike",{kind:"slow-resource",url:detail.url,duration:detail.duration+"ms"},"host");if(e.transferSize>5242880)push("spike",{kind:"large-transfer",url:detail.url,bytes:e.transferSize},"host");});
observe("longtask",e=>{if(e.duration>=50)push("spike",{kind:"long-task",duration:Math.round(e.duration)+"ms",name:str(e.name,120)},"host");});
observe("long-animation-frame",e=>{if(e.duration>=50)push("spike",{kind:"long-animation-frame",duration:Math.round(e.duration)+"ms"},"host");});
observe("event",e=>{if(e.duration>=100)push("spike",{kind:"slow-event",name:str(e.name,80),duration:Math.round(e.duration)+"ms"},"host");});
win.addEventListener("error",e=>push("error",{message:str(e.message||e.target&&(e.target.src||e.target.href)||"Resource error",1200),file:str(e.filename,1000),line:e.lineno||0},"host"),true);
win.addEventListener("unhandledrejection",e=>push("unhandled-rejection",str(e.reason&&(e.reason.stack||e.reason.message)||e.reason,1500),"host"));
win.addEventListener("securitypolicyviolation",e=>push("csp",{directive:str(e.violatedDirective,200),blockedURI:str(e.blockedURI,1000),file:str(e.sourceFile,1000)},"host"));
function memory(){const m=win.performance&&win.performance.memory;return m?{usedJSHeapSize:m.usedJSHeapSize,totalJSHeapSize:m.totalJSHeapSize,jsHeapSizeLimit:m.jsHeapSizeLimit}:null;}
function hostSnapshot(){return{at:Date.now(),fps,memory:memory(),resourceCount:performance.getEntriesByType("resource").length};}
function ingestWorkspace(id,payload){if(!payload||typeof payload!=="object")return;const item=workspaces.get(id)||{id,events:[],connections:[]};item.lastSeen=Date.now();item.snapshot=payload.snapshot||item.snapshot||null;item.capabilities=payload.capabilities||item.capabilities||null;for(const e of(Array.isArray(payload.events)?payload.events:[]).slice(-100)){item.events.push(e);push(e.type||"runtime",e.detail||e,id);if(item.events.length>300)item.events.shift();}for(const c of(Array.isArray(payload.connections)?payload.connections:[]).slice(-100)){item.connections.push(c);push("connection",c,id);if(item.connections.length>500)item.connections.shift();}
for(const log of(Array.isArray(payload.consoleLogs)?payload.consoleLogs:[]).slice(-100))push("console",{level:str(log.level,30),args:Array.isArray(log.args)?log.args.slice(0,12):[]},id);
workspaces.set(id,item);render();}
function workspaceList(){for(const [id,target] of standaloneTargets){if(!target||target.closed){standaloneTargets.delete(id);workspaces.delete(id);}}const managed=win.__n3xnWorkspaceRuntimeTargets;if(managed)for(const [id,target] of managed){if(!target||target.closed){managed.delete(id);workspaces.delete(id);}else if(!workspaces.has(id))workspaces.set(id,{id,lastSeen:Date.now(),events:[],connections:[],snapshot:null,capabilities:null});}return Array.from(workspaces.values()).map(w=>({id:w.id,lastSeen:w.lastSeen,snapshot:w.snapshot,capabilities:w.capabilities}));}
function registerStandaloneTarget(id,target){if(!id||!target)return null;const key=str(id,240)+" #"+(++standaloneSequence);standaloneTargets.set(key,target);standaloneTargetIds.set(target,key);if(!workspaces.has(key))workspaces.set(key,{id:key,lastSeen:Date.now(),events:[],connections:[],snapshot:null,capabilities:null});render();return key;}
win.addEventListener("message",event=>{const data=event.data||{};if(data.type!=="N3XN_STANDALONE_METRICS")return;const key=standaloneTargetIds.get(event.source);if(!key)return;ingestWorkspace(key,data.metrics);});
if(win.navigator&&win.navigator.serviceWorker)win.navigator.serviceWorker.addEventListener("message",event=>{const data=event.data||{};if(data.type!=="N3XN_SW_LOG")return;push("service-worker-log",{level:str(data.level,24),args:Array.isArray(data.args)?data.args.slice(0,12):[]},"service-worker");render();});
win.addEventListener("message",event=>{const data=event.data||{};if(data.type!=="N3XN_RUNTIME_METRICS"||!data.runtimeId)return;const targets=win.__n3xnWorkspaceRuntimeTargets,target=targets&&targets.get(data.runtimeId);if(!target||target!==event.source)return;ingestWorkspace(data.runtimeId,data.metrics);});
function controlWorkspace(id,action,args={}){const targets=win.__n3xnWorkspaceRuntimeTargets,target=standaloneTargets.get(id)||(targets&&targets.get(id));if(!target||target.closed)return Promise.reject(new Error("Workspace runtime is not connected."));return new Promise((resolve,reject)=>{const channel=new MessageChannel(),timer=win.setTimeout(()=>{channel.port1.close();reject(new Error("Workspace did not respond."));},5000);channel.port1.onmessage=e=>{win.clearTimeout(timer);channel.port1.close();const d=e.data||{};d.error?reject(new Error(d.error)):resolve(d.result);};try{target.postMessage({type:"N3XN_RUNTIME_COMMAND",action,args},"*",[channel.port2]);}catch(e){win.clearTimeout(timer);channel.port1.close();reject(e);}});}
function snapshot(){return{host:hostSnapshot(),workspaces:workspaceList(),events:events.slice(-250)};}
function clear(){events.length=0;for(const w of workspaces.values()){w.events=[];w.connections=[];}render();}
let root=null,output=null,summary=null,filterValue="all",commandInput=null,commandOutput=null;
function render(){if(!root||!output)return;const rows=events.slice().reverse().filter(e=>filterValue==="all"||e.source===filterValue);output.textContent=rows.slice(0,180).map(e=>new Date(e.time).toLocaleTimeString()+" ["+e.source+"] "+e.type+" "+str(typeof e.detail==="string"?e.detail:JSON.stringify(e.detail),500)).join("\n")||"No runtime events captured yet.";if(summary){const h=hostSnapshot(),ws=workspaceList();const fpsText=filterValue==="all"?["Host "+h.fps+" FPS",...ws.map(w=>w.id+" "+(w.snapshot&&w.snapshot.fps!=null?w.snapshot.fps:"—")+" FPS")].join(" / "):(workspaces.get(filterValue)&&workspaces.get(filterValue).snapshot?"Runtime "+workspaces.get(filterValue).snapshot.fps+" FPS":"Runtime FPS pending");summary.textContent=fpsText+" · Resources "+h.resourceCount+" · Connected runtimes "+ws.length+" · Events "+events.length+(h.memory?" · JS heap "+Math.round(h.memory.usedJSHeapSize/1048576)+"/"+Math.round(h.memory.totalJSHeapSize/1048576)+" MB":"");}}
function installTool(eruda){if(!eruda||typeof eruda.add!=="function"||eruda.__n3xnRuntimeTool)return;eruda.__n3xnRuntimeTool=true;try{eruda.add("n3xn-runtime",{name:"Runtime",init($el){root=$el&&typeof $el.get==="function"?$el.get(0):$el&&$el[0]||$el;if(!root)return;root.textContent="";const style=win.document.createElement("style");style.textContent=".n3xn-rt{height:100%;display:flex;flex-direction:column;background:#101018;color:#e8e8f2;font:12px ui-monospace,monospace}.n3xn-rt-bar{display:flex;gap:5px;flex-wrap:wrap;padding:8px;border-bottom:1px solid #444}.n3xn-rt button,.n3xn-rt select{background:#252535;color:inherit;border:1px solid #555;border-radius:4px;padding:5px}.n3xn-rt-summary{padding:8px;color:#9de8ff}.n3xn-rt pre{white-space:pre-wrap;overflow:auto;flex:1;margin:0;padding:8px;line-height:1.5;word-break:break-word}";const panel=win.document.createElement("div");panel.className="n3xn-rt";const bar=win.document.createElement("div");bar.className="n3xn-rt-bar";const select=win.document.createElement("select");select.add(new Option("All runtimes","all"));select.onchange=()=>{filterValue=select.value;render();};bar.appendChild(select);const button=(label,fn)=>{const b=win.document.createElement("button");b.textContent=label;b.onclick=fn;bar.appendChild(b);};button("Snapshot",async()=>{for(const w of workspaceList()){const result=await controlWorkspace(w.id,"snapshot").catch(()=>null);if(result){const item=workspaces.get(w.id)||{id:w.id,events:[],connections:[]};item.snapshot=result.snapshot||item.snapshot;item.capabilities=result.capabilities||item.capabilities;workspaces.set(w.id,item);}}render();});button("Pause all",async()=>{paused=true;for(const w of workspaceList())await controlWorkspace(w.id,"pause").catch(()=>{});});button("Resume all",async()=>{paused=false;for(const w of workspaceList())await controlWorkspace(w.id,"resume").catch(()=>{});});button("Mark all",async()=>{for(const w of workspaceList())await controlWorkspace(w.id,"mark",{name:"n3xn-eruda-mark"}).catch(()=>{});});
button("Show Eruda",async()=>{const id=select.value;if(id==="all"){for(const w of workspaceList())await controlWorkspace(w.id,"eruda.show").catch(()=>{});}else await controlWorkspace(id,"eruda.show").catch(error=>push("bridge-error",str(error.message),id));});
button("Hide Eruda",async()=>{const id=select.value;if(id==="all"){for(const w of workspaceList())await controlWorkspace(w.id,"eruda.hide").catch(()=>{});}else await controlWorkspace(id,"eruda.hide").catch(error=>push("bridge-error",str(error.message),id));});
button("Clear log",clear);
const commandBox=win.document.createElement("div");
commandBox.style.cssText="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;padding:8px;border-bottom:1px solid #444";
commandInput=win.document.createElement("textarea");
commandInput.rows=3;
commandInput.placeholder='JavaScript to run, or JSON such as {"path":"myFunction","args":[1,"hello"]}';
commandInput.style.cssText="min-width:0;resize:vertical;background:#090910;color:inherit;border:1px solid #555;padding:7px;font:12px ui-monospace,monospace";
commandOutput=win.document.createElement("pre");
commandOutput.style.cssText="white-space:pre-wrap;max-height:90px;overflow:auto;margin:0;padding:6px;color:#a9e6ff";
const commandButtons=win.document.createElement("div");
commandButtons.style.cssText="display:flex;flex-direction:column;gap:5px";
const runCommand=async(action,args)=>{
const id=select.value;
if(id==="all"){commandOutput.textContent="Select one runtime first.";return;}
try{const result=await controlWorkspace(id,action,args);push("command-result",result,id);commandOutput.textContent=JSON.stringify(result,null,2);}
catch(error){push("bridge-error",str(error.message),id);commandOutput.textContent=error.message;}
render();
};
const runButton=win.document.createElement("button");runButton.textContent="Run JS";runButton.onclick=()=>runCommand("evaluate",{code:commandInput.value});
const callButton=win.document.createElement("button");callButton.textContent="Call function";callButton.onclick=()=>{let request;try{request=JSON.parse(commandInput.value);}catch(_){commandOutput.textContent='Use JSON: {"path":"myFunction","args":[]}';return;}runCommand("call",request);};
commandButtons.append(runButton,callButton);
commandBox.append(commandInput,commandButtons);
summary=win.document.createElement("div");summary.className="n3xn-rt-summary";output=win.document.createElement("pre");panel.append(style,bar,summary,commandBox,commandOutput,output);root.appendChild(panel);const refresh=()=>{const current=select.value;while(select.options.length>1)select.remove(1);workspaceList().forEach(w=>select.add(new Option("Runtime: "+w.id,w.id)));select.value=current;};refresh();render();this._n3xnTimer=win.setInterval(refresh,2000);},show(){render();},hide(){}});}catch(e){push("monitor-tool-error",str(e.message));}}
const api={push,ingestWorkspace,workspaceList,registerStandaloneTarget,controlWorkspace,snapshot,clear,installTool,setPaused(v){paused=!!v;},get paused(){return paused;}};
win.__n3xnRuntimeMonitor=api;
win.addEventListener("beforeunload",()=>{try{win.cancelAnimationFrame(raf);}catch(_){}});
const tryTool=()=>{if(win.eruda)installTool(win.eruda);};tryTool();const mo=new MutationObserver(tryTool);mo.observe(win.document.documentElement,{childList:true,subtree:true});win.setTimeout(()=>mo.disconnect(),30000);
push("monitor-ready","Host telemetry active; inspected page APIs are not patched.","n3xn");
})(typeof window!=="undefined"?window:null);
