import * as fs from "./fs.js";
import * as htmlVisual from "./html-visual.js";
import * as paint from "./jspaint-bridge.js";
import * as workspaces from "./workspaces.js";

let overlay = null, frame = null, activeRoot = "/Sites/My Website";
const sessions = new Map();
function cleanPath(value) {
  const raw=String(value||"/").replace(/\\\\/g,"/").trim();
  const parts=[];
  for(const part of raw.split("/")){if(!part||part===".")continue;if(part===".."){if(parts.length)parts.pop();}else parts.push(part);}
  return "/"+parts.join("/");
}
function withinRoot(path,root=activeRoot){
  const p=cleanPath(path),r=cleanPath(root);
  if(r==="/")return p==="/"?p:p;
  if(p!==r&&!p.startsWith(r+"/"))throw new Error("HTML+ attempted to access a file outside the active project.");
  return p;
}
function send(child,type,data={}){try{child?.postMessage({type,...data},location.origin);}catch(error){console.warn("[HTML+] host event failed",error);}}
function showEditorFrame(options={}){
  if(overlay&&overlay.isConnected){frame?.remove();}else{
    overlay=document.createElement("section");overlay.id="n3xn-html-editor-host";
    Object.assign(overlay.style,{position:"fixed",inset:"0",zIndex:"13000",background:"#080b12",display:"flex",flexDirection:"column"});
    const bar=document.createElement("div");bar.style.cssText="height:30px;flex:none;display:flex;align-items:center;justify-content:flex-end;padding:2px 8px;background:#0e1520;border-bottom:1px solid #273447";
    const close=document.createElement("button");close.type="button";close.textContent="Close HTML+ Studio";close.style.cssText="padding:3px 10px;border:1px solid #273447;border-radius:5px;background:#172333;color:#e8edf5;cursor:pointer";
    close.addEventListener("click",()=>{frame?.remove();overlay?.remove();frame=null;overlay=null;});
    bar.append(close);overlay.append(bar);document.body.append(overlay);
  }
  frame=document.createElement("iframe");frame.title="n3xn HTML+ Studio";frame.allow="clipboard-read; clipboard-write";frame.referrerPolicy="same-origin";frame.style.cssText="border:0;flex:1;min-height:0;width:100%;background:#080b12";
  const cleanEntry=options.path?cleanPath(options.path):null;
  const root=cleanPath(options.root||(cleanEntry?cleanEntry.slice(0,cleanEntry.lastIndexOf("/"))||"/":"/Sites/My Website"));
  activeRoot=root;
  const url=new URL("/html-editor/index.html",location.origin);
  url.searchParams.set("root",root);
  if(options.path)url.searchParams.set("path",cleanPath(options.path));
  if(options.workspaceId)url.searchParams.set("workspace",options.workspaceId);
  frame.src=url.href;overlay.append(frame);
  return frame;
}
function sendResponse(child,id,ok,result){
  try{child.postMessage(ok?{type:"N3XN_HTML_EDITOR_RESPONSE",id,ok:true,result}:{type:"N3XN_HTML_EDITOR_RESPONSE",id,ok:false,error:String(result?.message||result||"Request failed")},location.origin);}catch(error){console.error("[HTML+] response error",error);}
}
async function handle(child,action,args={}){
  switch(action){
    case "fs.list": {
      const root=withinRoot(args.root||activeRoot);
      if(!fs.exists(root))return [];
      return fs.flatten(root);
    }
    case "fs.read": {
      const path=withinRoot(args.path);
      const file=await fs.readFile(path);
      return {path,mime:file.mime||"application/octet-stream",encoding:file.encoding||"utf-8",content:file.content||new Uint8Array()};
    }
    case "fs.write": {
      const path=withinRoot(args.path);
      const parent=path.slice(0,path.lastIndexOf("/"))||"/";
      if(!fs.exists(parent))await fs.mkdir(parent,{parents:true});
      await fs.writeFile(path,args.content??"",args.meta||{});
      return {path,ok:true};
    }
    case "fs.mkdir": {
      const path=withinRoot(args.path);
      await fs.mkdir(path,{parents:true});return {path,ok:true};
    }
    case "fs.remove": {
      const path=withinRoot(args.path);
      if(path===cleanPath(activeRoot))throw new Error("The active project root cannot be deleted from HTML+.");
      await fs.removeRecursive(path);return {path,ok:true};
    }
    case "workspace.list": return workspaces.listWorkspaces();
    case "workspace.create": {
      const root=withinRoot(args.root||activeRoot);
      const rawEntry=String(args.entry||"index.html");
      if(rawEntry.split("/").some(part=>part===".."||part==="."))throw new Error("Workspace entry cannot contain relative path segments.");
      const entry=rawEntry.split("/").filter(Boolean).join("/");
      const files=fs.flatten(root).filter(x=>x.type==="file");
      const entryPath=withinRoot(root+"/"+entry,root);
      const entryRecord=await fs.readFile(entryPath);
      const handle=await workspaces.createWorkspace({id:args.id,name:args.name||args.id,description:"Created with n3xn HTML+ Studio"},{config:{project:{root:".",entry,type:"application",files:"folder"}},entryContent:entryRecord.text?entryRecord.text():new TextDecoder().decode(entryRecord.content||new Uint8Array())});
      for(const file of files){
        if(file.path===entryPath)continue;
        const record=await fs.readFile(file.path);
        const relative=file.path.slice(root.length).split("/").filter(Boolean).join("/");
        await handle.fs.write(relative,record.content||new Uint8Array(),{mime:record.mime||"application/octet-stream"});
      }
      return {id:handle.id,root:handle.root,entry};
    }
    case "workspace.launch": {
      const handle=await workspaces.openWorkspace(args.id);
      const launchOverlay=document.createElement("section");launchOverlay.style.cssText="position:fixed;inset:0;z-index:14000;background:#05070d;display:flex;flex-direction:column";
      const top=document.createElement("header");top.style.cssText="height:38px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 10px;background:#111827;color:#e8edf5";
      const title=document.createElement("strong");title.textContent="WorkSpace · "+args.id;
      const close=document.createElement("button");close.textContent="Close";close.onclick=()=>launchOverlay.remove();top.append(title,close);
      const runtime=document.createElement("iframe");runtime.title="WorkSpace runtime";runtime.style.cssText="border:0;flex:1;min-height:0;width:100%";
      launchOverlay.append(top,runtime);document.body.append(launchOverlay);
      try{const result=await handle.launch({frame:runtime,onProgress:(stage,detail,level)=>send(child,"N3XN_HTML_EDITOR_EVENT",{event:"workspace.progress",detail:{stage,detail,level}})});if(result?.cancelled)launchOverlay.remove();return {id:args.id,cancelled:!!result?.cancelled};}
      catch(error){launchOverlay.remove();throw error;}
    }
    case "paint.open": {
      let session=null;
      const imagePath=args.path?withinRoot(args.path):null;
      const saveDirectory=withinRoot(args.saveDirectory||cleanPath(activeRoot+"/assets"));
      session=await paint.openImageEditor({path:imagePath,fileName:args.fileName||"drawing.png",saveDirectory,onClose:()=>send(child,"N3XN_HTML_EDITOR_EVENT",{event:"paint.closed",detail:{path:session?.path||null}})});
      return {opened:true,path:session?.path||null};
    }
    case "visual.open": htmlVisual.openHtmlVisual(withinRoot(args.path));return {opened:true};
    case "editor.close": overlay?.remove();overlay=null;frame=null;return {closed:true};
    default: throw new Error("Unknown HTML+ host action: "+action);
  }
}
export function openHtmlEditor(options={}){
  const path=options.path||null;
  const cleanEntry=path?cleanPath(path):null;
  const root=options.root||(cleanEntry?cleanEntry.slice(0,cleanEntry.lastIndexOf("/"))||"/":"/Sites/My Website");
  if(!fs.exists(root))fs.mkdir(root,{parents:true}).catch(error=>console.warn("[HTML+] project folder init failed",error));
  showEditorFrame({...options,root});
  return true;
}
export function installHtmlEditorHost(){
  if(window.__n3xnHtmlEditorHostInstalled)return;
  window.__n3xnHtmlEditorHostInstalled=true;
  window.addEventListener("message",async(event)=>{
    const activeFrame=frame;
    if(event.origin!==location.origin||!activeFrame?.isConnected||event.source!==activeFrame.contentWindow||!event.data)return;
    const data=event.data;
    if(data.type==="N3XN_HTML_EDITOR_READY"){send(frame.contentWindow,"N3XN_HTML_EDITOR_EVENT",{event:"host.ready",detail:{root:activeRoot}});return;}
    if(data.type!=="N3XN_HTML_EDITOR_REQUEST"||!data.id)return;
    try{const result=await handle(frame.contentWindow,data.action,data.args||{});sendResponse(frame.contentWindow,data.id,true,result);}
    catch(error){console.error("[HTML+] request failed",data.action,error);sendResponse(frame.contentWindow,data.id,false,error);}
  });
  window.n3xn=window.n3xn||{};
  window.n3xn.htmlEditor=Object.freeze({
    open:openHtmlEditor,
    close:()=>{overlay?.remove();overlay=null;frame=null;},
    openProject:(root,entry)=>openHtmlEditor({root,path:entry?cleanPath(root+"/"+entry):null}),
    openFile:(path)=>openHtmlEditor({path}),
    openVisual:(path)=>htmlVisual.openHtmlVisual(path||"/index.html"),
    draw:(options={})=>paint.openImageEditor({...options,saveDirectory:options.saveDirectory||cleanPath(activeRoot+"/assets")}),
    async createProject(options={}){const root=cleanPath(options.root||"/Sites/"+(options.name||"New Website"));if(!fs.exists(root))await fs.mkdir(root,{parents:true});const entry=options.entry||"index.html";if(options.entryContent!=null)await fs.writeFile(root+"/"+entry,String(options.entryContent),{mime:"text/html"});return {root,entry:root+"/"+entry};},
    version:"1.0.0"
  });
  window.openHtmlEditor=openHtmlEditor;
}
