import { state } from "./project.js";
import { host } from "./bridge.js";
let objectUrls = [];
function mime(path) { const ext=path.split(".").pop().toLowerCase(); return ({html:"text/html",htm:"text/html",css:"text/css",js:"text/javascript",mjs:"text/javascript",svg:"image/svg+xml",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",gif:"image/gif",webp:"image/webp",avif:"image/avif",woff:"font/woff",woff2:"font/woff2",json:"application/json"})[ext] || "application/octet-stream"; }
function resolveLocal(from, ref) {
  const value=String(ref||"").trim();
  if(!value || /^(?:[a-z]+:|\/\/|#|data:|blob:)/i.test(value)) return null;
  const base=from.slice(0,from.lastIndexOf("/")+1);
  const parts=(base+value.split(/[?#]/)[0]).split("/");
  const clean=[]; for(const part of parts){if(!part||part===".")continue;if(part==="..")clean.pop();else clean.push(part);}
  return "/"+clean.join("/");
}
export async function buildPreview(path) {
  objectUrls.forEach(URL.revokeObjectURL); objectUrls=[];
  const files=state.files.filter(x=>x.type==="file");
  const urlMap=new Map();
  for(const file of files){
    const record=await host.read(file.path);
    const blob=new Blob([record.content||""],{type:record.mime||mime(file.path)});
    const url=URL.createObjectURL(blob);objectUrls.push(url);urlMap.set(file.path,url);
  }
  const entry=await host.read(path);
  let html=entry.text || new TextDecoder().decode(entry.content||new Uint8Array());
  html=html.replace(/\b(src|href|poster)=(["'])([^"']+)\2/gi,(whole,attr,q,ref)=>{
    const local=resolveLocal(path,ref);return local&&urlMap.has(local)?attr+"="+q+urlMap.get(local)+q:whole;
  });
  html=html.replace(/<link([^>]+)href=(["'])([^"']+\.css(?:[?#][^"']*)?)\2([^>]*)>/gi,(whole,before,q,ref,after)=>{
    const local=resolveLocal(path,ref);return local&&urlMap.has(local)?whole.replace(ref,urlMap.get(local)):whole;
  });
  const frame=document.getElementById("preview-frame");
  frame.srcdoc=html;
  document.getElementById("preview-overlay").hidden=false;
  return {path,files:files.length};
}
export function closePreview(){document.getElementById("preview-overlay").hidden=true;document.getElementById("preview-frame").srcdoc="";}
export function setPreviewWidth(width){document.getElementById("preview-frame").style.width=width;}
