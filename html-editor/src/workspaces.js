import { state } from "./project.js";
import { host } from "./bridge.js";
export async function publishAsWorkspace(){
  const files=state.files.filter(x=>x.type==="file");
  const entryRelative=state.entry.startsWith(state.root)?state.entry.slice(state.root.length).replace(/^\//,""):state.entry.split("/").pop();
  const result=await host.createWorkspace({root:state.root,id:state.root.split("/").filter(Boolean).pop()||"html-site",name:document.getElementById("project-name").textContent||"HTML+ Site",entry:entryRelative,files});
  return result;
}
export async function launchWorkspace(id){return host.launchWorkspace(id);}
