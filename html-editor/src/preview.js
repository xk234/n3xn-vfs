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
  const records=new Map();
  for(const file of files) records.set(file.path,await host.read(file.path));
  const urlMap=new Map();
  for(const [filePath,record] of records){
    if(/\.css$/i.test(filePath))continue;
    const url=URL.createObjectURL(new Blob([record.content||""],{type:record.mime||mime(filePath)}));
    objectUrls.push(url);urlMap.set(filePath,url);
  }
  for(const [filePath,record] of records){
    if(!/\.css$/i.test(filePath))continue;
    let css=typeof record.content==="string"?record.content:new TextDecoder().decode(record.content||new Uint8Array());
    css=css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi,(whole,q,ref)=>{
      const local=resolveLocal(filePath,ref);return local&&urlMap.has(local)?"url("+q+urlMap.get(local)+q+")":whole;
    });
    css=css.replace(/@import\s+(["'])([^"']+)\1/gi,(whole,q,ref)=>{
      const local=resolveLocal(filePath,ref);return local&&urlMap.has(local)?'@import "'+urlMap.get(local)+'"':whole;
    });
    const url=URL.createObjectURL(new Blob([css],{type:"text/css"}));objectUrls.push(url);urlMap.set(filePath,url);
  }
  const entry=records.get(path)||await host.read(path);
  let html=typeof entry.content==="string"?entry.content:new TextDecoder().decode(entry.content||new Uint8Array());
  html=html.replace(/\b(src|href|poster)=(["'])([^"']+)\2/gi,(whole,attr,q,ref)=>{
    const local=resolveLocal(path,ref);return local&&urlMap.has(local)?attr+"="+q+urlMap.get(local)+q:whole;
  });
  const frame=document.getElementById("preview-frame");
  frame.srcdoc=html;
  document.getElementById("preview-overlay").hidden=false;
  return {path,files:files.length};
}
export function closePreview(){document.getElementById("preview-overlay").hidden=true;document.getElementById("preview-frame").srcdoc="";}
export function setPreviewWidth(width){document.getElementById("preview-frame").style.width=width;}
