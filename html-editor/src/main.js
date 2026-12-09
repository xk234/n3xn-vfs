import { host, onHostEvent } from "./bridge.js";
import { state, loadProject, refreshFiles, createFile, createFolder, resolvePath, relativePath } from "./project.js";
import { initCodeEditor, openInEditor, saveOpenFiles, insertAtCursor, openPaths, getValue } from "./editor.js";
import { buildPreview, closePreview, setPreviewWidth } from "./preview.js";
import { insertSnippet, drawAsset, addMetadata, editImage, imageTag } from "./tools.js";
import { publishAsWorkspace, launchWorkspace } from "./workspaces.js";
const $=id=>document.getElementById(id);
const status=(message)=>{$("status-message").textContent=String(message);};
function fileIcon(path){const ext=path.split(".").pop().toLowerCase();return ({html:"🌐",htm:"🌐",css:"🎨",js:"⌘",png:"▧",jpg:"▧",jpeg:"▧",svg:"◇",json:"{}",md:"▤"})[ext]||"·";}
function renderFiles(){
 const tree=$("file-tree");tree.replaceChildren();
 const files=[...state.files].sort((a,b)=>a.path.localeCompare(b.path));
 if(!files.length){const empty=document.createElement("div");empty.className="empty";empty.textContent="No files yet. Create a starter site.";tree.append(empty);return;}
 for(const file of files){const row=document.createElement("div");row.className="file-entry"+(file.type==="dir"?" dir":"")+(file.path===state.activePath?" active":"");row.style.paddingLeft=(8+(file.path.slice(state.root.length).split("/").length-1)*10)+"px";const icon=document.createElement("span");icon.className="file-icon";icon.textContent=file.type==="dir"?"▸":fileIcon(file.path);const label=document.createElement("span");label.className="file-label";label.textContent=file.path.split("/").pop();row.append(icon,label);row.title=file.path;if(file.type==="file")row.addEventListener("click",()=>openFile(file.path));tree.append(row);}
}
function renderTabs(){
 const bar=$("tabbar");bar.replaceChildren();
 for(const path of openPaths()){const btn=document.createElement("button");btn.className="file-tab"+(path===state.activePath?" active":"");btn.textContent=path.split("/").pop()+(state.dirty.has(path)?" ●":"");btn.addEventListener("click",()=>openFile(path));bar.append(btn);}
}
async function openFile(path){try{await openInEditor(path);renderFiles();renderTabs();$("editor-empty").hidden=true;status("Editing "+path);}catch(e){status("Open failed: "+e.message);}}
async function createStarter(){
 const root=state.root;
 await host.mkdir(root);
 await createFolder(root+"/assets");
 await createFolder(root+"/css");
 await createFolder(root+"/js");
 await createFile(root+"/index.html",`<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width,initial-scale=1">\n  <title>My new website</title>\n  <link rel="stylesheet" href="./css/style.css">\n</head>\n<body>\n  <nav class="site-nav"><a class="brand" href="./index.html">My Site</a><div><a href="./index.html">Home</a><a href="./about.html">About</a></div></nav>\n  <main class="hero"><p class="eyebrow">WELCOME</p><h1>Your website starts here.</h1><p>Edit this page, add files, and preview your work.</p><a class="button" href="./about.html">About this site</a></main>\n  <script src="./js/main.js"></script>\n</body>\n</html>`);
 await createFile(root+"/about.html",`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>About</title><link rel="stylesheet" href="./css/style.css"></head><body><main class="hero"><h1>About this site</h1><p>Add your story here.</p><a href="./index.html">Home</a></main></body></html>`);
 await createFile(root+"/css/style.css",`:root{font-family:system-ui,sans-serif;color:#e8edf5;background:#0b1220}*{box-sizing:border-box}body{margin:0}.site-nav{display:flex;justify-content:space-between;padding:18px max(5vw,20px);background:#101a2a}.site-nav a{color:inherit;text-decoration:none;margin-right:14px}.brand{font-weight:800;color:#70e7d0!important}.hero{max-width:960px;margin:10vh auto;padding:40px 24px}.hero h1{font-size:clamp(2.4rem,7vw,5rem);line-height:1.02;max-width:12ch}.hero p{color:#a8b8ca;max-width:60ch}.eyebrow{color:#70e7d0;text-transform:uppercase;letter-spacing:.2em;font-size:12px}.button{display:inline-block;padding:12px 18px;border-radius:7px;background:#70e7d0;color:#07110f;text-decoration:none;font-weight:700}`);
 await createFile(root+"/js/main.js",`document.querySelectorAll(".site-nav a").forEach((link)=>link.addEventListener("click",()=>console.log("Navigate:",link.href)));\n`);
 await refreshFiles();renderFiles();await openFile(root+"/index.html");
}
async function createNewFile(isPage){
 const name=prompt(isPage?"New page name (example: contact.html):":"New file path (example: css/theme.css):",isPage?"new-page.html":"css/new.css");
 if(!name)return;
 const rootPrefix=state.root.endsWith("/")?state.root.slice(0,-1):state.root;const path=name.startsWith("/")?name:rootPrefix+"/"+name;
 try{await createFile(path,isPage?"<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>New page</title></head><body>\n  <main><h1>New page</h1></main>\n</body></html>\n":"");renderFiles();await openFile(path);}catch(e){status("Create failed: "+e.message);}
}
async function checkPage(){
 const html=getValue();if(!html){status("Open an HTML file first.");return;}
 const doc=new DOMParser().parseFromString(html,"text/html");const issues=[];
 if(!doc.querySelector("title"))issues.push("Missing <title>.");
 if(!doc.querySelector('meta[name="viewport"]'))issues.push("Missing responsive viewport metadata.");
 doc.querySelectorAll("img:not([alt])").forEach((img,i)=>issues.push("Image "+(i+1)+" is missing alt text."));
 if(!doc.querySelector("main"))issues.push("No <main> landmark found.");
 const headings=[...doc.querySelectorAll("h1,h2,h3,h4,h5,h6")];if(!headings.some(h=>h.tagName==="H1"))issues.push("No primary H1 heading.");
 status(issues.length?issues.length+" page checks need attention. "+issues.join(" "):"Basic page checks passed. This is a quick static check, not a full accessibility audit.");
}
async function exportProject(){
 if(!window.JSZip){status("ZIP library unavailable. Use VFS export for this project.");return;}
 const zip=new JSZip();for(const file of state.files.filter(x=>x.type==="file")){const r=await host.read(file.path);const rel=file.path.slice(state.root.length).split("/").filter(Boolean).join("/");zip.file(rel,r.content||"");}
 const blob=await zip.generateAsync({type:"blob"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=(state.root.split("/").pop()||"website")+".zip";a.click();URL.revokeObjectURL(url);status("Project ZIP exported.");
}
async function insertSavedDrawing(){
 const chosen=prompt("Enter an image path relative to this page or as a VFS path:","assets/drawing.png");
 if(!chosen)return;
 if(chosen.includes("\"")||chosen.includes("'")||chosen.includes("<")||chosen.includes(">")){status("Unsupported characters in image path.");return;}
 try{const path=resolvePath(state.activePath||state.entry,chosen);await host.read(path);const rel=relativePath(state.activePath||state.entry,path);insertAtCursor("<img src=\""+rel+"\" alt=\"Drawing\">");status("Inserted "+path);}catch(error){status("Could not load drawing: "+error.message);}
}
async function onPaintClosed(detail){
 if(!detail.path)return;
 await refreshFiles();renderFiles();
 const img=imageTag(detail.path);insertAtCursor(img);renderTabs();status("Drawing saved to "+detail.path+" and inserted into the page.");
}
function bind(){
 $("btn-save").onclick=async()=>{try{const saved=await saveOpenFiles();status(saved.length?"Saved "+saved.length+" file(s).":"Everything is already saved.");renderTabs();renderFiles();}catch(e){status("Save failed: "+e.message);}};
 $("btn-preview").onclick=async()=>{try{await saveOpenFiles();const path=state.activePath||state.entry;await buildPreview(path);status("Preview ready (relative assets resolved where available).");}catch(e){status("Preview failed: "+e.message);}};
 $("btn-preview-close").onclick=closePreview;
 document.querySelectorAll("[data-preview-width]").forEach(b=>b.onclick=()=>setPreviewWidth(b.dataset.previewWidth));
 document.querySelectorAll("[data-viewport]").forEach(b=>b.onclick=()=>setPreviewWidth(b.dataset.viewport));
 $("btn-new-page").onclick=()=>createNewFile(true);$("btn-new-file").onclick=()=>createNewFile(false);
 $("btn-refresh-files").onclick=async()=>{await refreshFiles();renderFiles();status("Project files refreshed.");};
 $("btn-starter").onclick=createStarter;
 $("btn-draw").onclick=async()=>{try{await drawAsset();status("JS Paint opened. Save your drawing to add it to this project.");}catch(e){status("Could not open JS Paint: "+e.message);}};
 $("btn-add-drawing").onclick=insertSavedDrawing;
 $("btn-visual").onclick=()=>host.openVisual(state.activePath||state.entry);
 $("btn-check").onclick=checkPage;$("btn-meta").onclick=addMetadata;$("btn-export").onclick=exportProject;
 $("btn-image-edit").onclick=async()=>{const src=getValue().match(/<img[^>]+src=[\"']([^\"']+)/i)?.[1];if(!src){status("Select or add an image element first.");return;}const path=resolvePath(state.activePath||state.entry,src);try{await editImage(path);}catch(e){status("Image edit failed: "+e.message);}};
 $("btn-import").onclick=()=>$("file-import-input").click();$("btn-import-folder").onclick=()=>$("folder-import-input").click();
 const importInputs=[$("file-import-input"),$("folder-import-input")];
 importInputs.forEach(input=>input.addEventListener("change",async()=>{const picked=[...(input.files||[])];if(!picked.length)return;try{for(const file of picked){const relative=file.webkitRelativePath||file.name;const rootPrefix=state.root.endsWith("/")?state.root.slice(0,-1):state.root;const path=rootPrefix+"/"+relative;await host.write(path,file,{mime:file.type||"application/octet-stream"});}await refreshFiles();renderFiles();status("Imported "+picked.length+" file(s) into the project.");}catch(error){status("Import failed: "+error.message);}finally{input.value="";}}));
 $("btn-workspace").onclick=async()=>{try{const result=await publishAsWorkspace();status("Created WorkSpace "+result.id+".");if(confirm("Launch this WorkSpace now?"))await launchWorkspace(result.id);}catch(e){status("WorkSpace publish failed: "+e.message);}};
 $("btn-close").onclick=()=>host.close();
 document.querySelectorAll("[data-snippet]").forEach(b=>b.onclick=()=>insertSnippet(b.dataset.snippet));
 window.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();$("btn-save").click();}if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){$("btn-preview").click();}});
}
async function boot(){
 // Wire the shell immediately. A VFS or Monaco startup failure must not leave
 // every visible control inert; the status bar and Eruda remain usable.
 try { bind(); } catch (error) { console.error("[HTML+] UI binding failed:", error); status("UI binding failed: " + error.message); }
 try{
  const params=new URLSearchParams(location.search);const root=params.get("root");const path=params.get("path");const workspace=params.get("workspace");
  // Register response handling before the first VFS request.
    onHostEvent((event,detail)=>{if(event==="paint.closed")onPaintClosed(detail);});
  status("Connecting to n3xn VFS…");
  await loadProject({root,path,workspaceId:workspace});
  renderFiles();$("project-name").textContent=state.root.split("/").filter(Boolean).pop()||"My website";
  await initCodeEditor($("monaco-editor"));
  const entry=state.files.find(f=>f.path===state.entry&&f.type==="file")?state.entry:state.files.find(f=>/\.html?$/i.test(f.path))?.path;
  if(entry)await openFile(entry);else $("editor-empty").hidden=false;
  status("Connected to encrypted n3xn VFS · "+state.files.length+" entries");

 }catch(e){status("Startup failed: "+e.message);console.error("[HTML+]",e);}
}
boot();
