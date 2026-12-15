/* DexX Visual Editor engine.
 * Edits the isolated visual snapshot, keeps bounded transactional history,
 * highlights dense DOM without layout changes, reorders nodes without transforms,
 * and stores image annotations as ordinary transparent PNG overlays.
 */
export function createVisualEditor({visual,win=window,onChange=()=>{},onStatus=()=>{},isProtected=()=>false}={}){
 if(!visual)throw new TypeError("Visual editor requires a visual surface");
 const doc=visual.ownerDocument,root=visual.getRootNode?.();
 let selected=null,hovered=null,drawMode=false,drawColor="#39ff14",drawWidth=4,drawing=null,drag=null,suppressClick=false,highlightEnabled=true,dragEnabled=true,highlightStrength=16;
 let history=[],index=-1,historyBytes=0,inputTimer=0,destroyed=false;
 const MAX_STATES=40,MAX_BYTES=10*1024*1024;
 const accent=()=>{try{return win.getComputedStyle(visual).getPropertyValue("--n3xn-eruda-accent").trim()||"#39ff14"}catch(_){return"#39ff14"}};
 const blend=()=>{const a=accent();return "color-mix(in srgb, "+a+" 18%, transparent)"};
 const eligible=node=>!!node&&node.nodeType===1&&node!==visual&&visual.contains(node)&&!isProtected(node)&&!node.matches("[data-ep-overlay],[data-ep-drawing-layer],.ep-ui");
 const elementAt=(x,y)=>{let n=null;try{n=root?.elementFromPoint?.(x,y)||doc.elementFromPoint(x,y)}catch(_){}if(n&&n.nodeType!==1)n=n.parentElement;if(n&&visual.contains(n))return n;let best=null,bestArea=Infinity;for(const candidate of visual.querySelectorAll("*")){if(!eligible(candidate))continue;const r=candidate.getBoundingClientRect();if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom){const area=Math.max(1,r.width*r.height);if(area<bestArea){best=candidate;bestArea=area}}}return best};
 const clearMark=(node,attr)=>{if(!node)return;const old=node.getAttribute(attr);if(old!==null){if(old==="")node.removeAttribute(attr);else node.setAttribute(attr,old)}};
 function paintMarks(){
  visual.querySelectorAll("[data-ep-hover],[data-ep-selected]").forEach(n=>{n.removeAttribute("data-ep-hover");n.removeAttribute("data-ep-selected")});
  if(highlightEnabled&&hovered&&eligible(hovered))hovered.setAttribute("data-ep-hover","");
  if(highlightEnabled&&selected&&eligible(selected))selected.setAttribute("data-ep-selected","");
 }
 function select(node){if(!eligible(node))return false;selected=node;paintMarks();onStatus("Selected <"+node.localName+"> · drag to reorder · Alt+Backspace/Delete to remove.");return true}
 function clearSelection(){selected=null;paintMarks()}
 const selectedElement=()=>selected&&eligible(selected)?selected:null;
 function snapshot(){const clone=visual.cloneNode(true);clone.querySelectorAll("[data-ep-hover],[data-ep-selected]").forEach(n=>{n.removeAttribute("data-ep-hover");n.removeAttribute("data-ep-selected")});return clone.innerHTML}
 function commit(label="Change"){
  if(destroyed)return;const html=snapshot();if(index>=0&&history[index]===html)return;
  history=history.slice(0,index+1);historyBytes=history.reduce((n,x)=>n+x.length*2,0);
  const size=html.length*2;
  if(size>MAX_BYTES){onStatus("This page snapshot is too large for full undo history; use Export HTML before continuing.");onChange(html,label);return}
  while(history.length>=MAX_STATES||historyBytes+size>MAX_BYTES){if(history.length<=1)break;historyBytes-=history.shift().length*2;index--}
  history.push(html);historyBytes+=size;index=history.length-1;onChange(html,label);
 }
 function restore(next,kind){if(next<0||next>=history.length)return false;index=next;visual.innerHTML=history[index];selected=null;hovered=null;paintMarks();onChange(history[index],kind);onStatus(kind+" · "+(index+1)+"/"+history.length);return true}
 function undo(){return restore(index-1,"Undo")}
 function redo(){return restore(index+1,"Redo")}
 function scheduleCommit(){win.clearTimeout(inputTimer);inputTimer=win.setTimeout(()=>commit("Text edit"),350)}
 function safeTarget(target){let node=target?.nodeType===1?target:target?.parentElement;while(node&&node!==visual&&!eligible(node))node=node.parentElement;return node&&node!==visual?node:null}
 function removeSelected(){const node=selectedElement();if(!node)return false;const parent=node.parentElement;node.remove();selected=null;paintMarks();commit("Delete element");if(parent&&parent!==visual)select(parent);return true}
 function moveNode(node,before){if(!eligible(node)||!before||node===before||node.contains(before))return false;const parent=before.parentNode;if(!parent||!visual.contains(parent))return false;parent.insertBefore(node,before);select(node);commit("Move element");return true}
 function onPointerMove(e){
  if(drawing){const r=drawing.canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;const ctx=drawing.ctx;ctx.lineTo(x,y);ctx.stroke();e.preventDefault();return}
  if(drag){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.started&&Math.hypot(dx,dy)<5)return;if(!drag.started){drag.started=true;try{visual.setPointerCapture(e.pointerId)}catch(_){}}const target=safeTarget(elementAt(e.clientX,e.clientY));if(!target||target===drag.node||drag.node.contains(target))return;const left=parseFloat(drag.startLeft)||0,top=parseFloat(drag.startTop)||0;drag.node.style.left=(left+dx)+"px";drag.node.style.top=(top+dy)+"px";paintMarks();e.preventDefault();return}
  const next=safeTarget(elementAt(e.clientX,e.clientY));if(next!==hovered){hovered=next;paintMarks()}
 }
 function finishDrag(){if(!drag)return;const changed=drag.started;drag.node.removeAttribute("data-ep-dragging");drag=null;if(changed){suppressClick=true;commit("Reorder elements")}}
 function onPointerUp(e){if(drawing){const d=drawing;drawing=null;try{d.canvas.releasePointerCapture?.(e.pointerId)}catch(_){}suppressClick=e.type!=="pointercancel";if(e.type==="pointercancel"){d.canvas.remove();onStatus("Image annotation cancelled.");return}const overlay=doc.createElement("img");overlay.alt="";overlay.src=d.canvas.toDataURL("image/png");overlay.dataset.epDrawingLayer="1";overlay.style.cssText="position:absolute;inset:0;width:100%;height:100%;object-fit:fill;pointer-events:none;max-width:none";d.wrapper.appendChild(overlay);d.canvas.remove();commit("Image annotation");onStatus("Image drawing saved as an editable transparent overlay.");return}finishDrag()}
 function startDrawing(image,e){
  if(!image||image.localName!=="img")return false;
  let wrapper=image.parentElement?.matches("[data-ep-drawing-wrapper]")?image.parentElement:null;
  if(!wrapper){wrapper=doc.createElement("span");wrapper.dataset.epDrawingWrapper="1";wrapper.style.cssText="position:relative;display:inline-block;max-width:100%;vertical-align:middle";image.before(wrapper);wrapper.appendChild(image)}
  const rect=image.getBoundingClientRect();if(!rect.width||!rect.height)return false;
  const canvas=doc.createElement("canvas");canvas.dataset.epDrawingCanvas="1";canvas.width=Math.max(1,Math.round(rect.width*(win.devicePixelRatio||1)));canvas.height=Math.max(1,Math.round(rect.height*(win.devicePixelRatio||1)));
  canvas.style.cssText="position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair;z-index:2;max-width:none";
  wrapper.style.width=rect.width+"px";wrapper.style.height=rect.height+"px";wrapper.appendChild(canvas);
  const ctx=canvas.getContext("2d");ctx.scale(canvas.width/rect.width,canvas.height/rect.height);ctx.strokeStyle=drawColor;ctx.lineWidth=drawWidth;ctx.lineCap="round";ctx.lineJoin="round";
  const p=canvas.getBoundingClientRect();ctx.beginPath();ctx.moveTo(e.clientX-p.left,e.clientY-p.top);ctx.stroke();
  drawing={canvas,ctx,wrapper};canvas.setPointerCapture?.(e.pointerId);return true;
 }
 const onClick=e=>{
  if(suppressClick){suppressClick=false;e.preventDefault();e.stopPropagation();return}
  if(drawMode){e.preventDefault();e.stopPropagation();return}
  if(e.altKey){const target=safeTarget(e.target);if(target){e.preventDefault();e.stopPropagation();select(target);removeSelected()}return}
  const target=safeTarget(e.target);if(target){select(target);if(!editable())e.preventDefault()}
 };
 function editable(){return visual.getAttribute("contenteditable")==="true"}
 const onInput=()=>{if(editable())scheduleCommit()};
 const onKeyDown=e=>{
  const mod=e.ctrlKey||e.metaKey;
  if(mod&&e.key.toLowerCase()==="z"){e.preventDefault();e.stopPropagation();if(e.shiftKey)redo();else undo();return}
  if((e.altKey&&e.key.toLowerCase()==="r")||(e.getModifierState?.("Fn")&&e.key.toLowerCase()==="r")){e.preventDefault();e.stopPropagation();redo();return}
  if(((e.altKey&&(e.key==="Backspace"||e.key==="Delete"))||(!editable()&&(e.key==="Backspace"||e.key==="Delete")))&&selectedElement()){e.preventDefault();e.stopPropagation();removeSelected()}
 };
 const onPointerDown=e=>{
  if(e.button!==0)return;
  if(drawMode){const target=safeTarget(e.target);if(target?.localName==="img"){e.preventDefault();e.stopPropagation();if(startDrawing(target,e))suppressClick=true;else onStatus("Could not start drawing on that image.")}return;}
  const node=selectedElement();if(!dragEnabled)return;if(editable()&&!e.altKey)return;if(!node||!node.contains(e.target)&&node!==e.target)return;
  const cs=win.getComputedStyle(node);drag={node,x:e.clientX,y:e.clientY,started:false,startLeft:cs.left==="auto"?0:parseFloat(cs.left)||0,startTop:cs.top==="auto"?0:parseFloat(cs.top)||0,oldPosition:node.style.position};if(cs.position==="static")node.style.position="relative";node.setAttribute("data-ep-dragging","");
 };
 visual.addEventListener("pointermove",onPointerMove,true);visual.addEventListener("pointerdown",onPointerDown,true);visual.addEventListener("pointerup",onPointerUp,true);visual.addEventListener("pointercancel",onPointerUp,true);
 visual.addEventListener("click",onClick,true);visual.addEventListener("input",onInput,true);visual.addEventListener("keydown",onKeyDown,true);
 const style=doc.createElement("style");style.dataset.epVisualEngine="1";style.textContent=`
 .ep-visual [data-ep-hover]{outline:1px solid color-mix(in srgb,var(--n3xn-eruda-accent,#39ff14) 45%,transparent)!important;outline-offset:-1px;background-color:color-mix(in srgb,var(--n3xn-eruda-accent,#39ff14) 5%,transparent)!important}
 .ep-visual [data-ep-selected]{outline:2px solid color-mix(in srgb,var(--n3xn-eruda-accent,#39ff14) 82%,white 18%)!important;outline-offset:-2px;box-shadow:0 0 0 3px color-mix(in srgb,var(--n3xn-eruda-accent,#39ff14) var(--ep-selection-strength,16%),transparent)!important}
 .ep-visual [data-ep-dragging]{opacity:.68!important;outline:2px dashed var(--n3xn-eruda-accent,#39ff14)!important}
 .ep-visual [data-ep-drawing-wrapper]{position:relative;display:inline-block;max-width:100%}
 `;const styleRoot=root&&root.nodeType===11?root:(doc.head||doc.documentElement);styleRoot.appendChild(style);
 const onExternalChange=()=>paintMarks();const observer=win.MutationObserver?new win.MutationObserver(onExternalChange):null;observer?.observe(visual,{childList:true,subtree:true});
 commit("Initial visual snapshot");
 return{
  select,clearSelection,selectedElement,removeSelected,undo,redo,commit,
  setDrawMode(value){drawMode=!!value;onStatus(drawMode?"Draw mode: select an image, then draw over it.":"Draw mode disabled.")},
  setDrawColor(value){drawColor=value},setDrawWidth(value){drawWidth=Math.max(1,Math.min(32,Number(value)||4))},
  setHighlightEnabled(value){highlightEnabled=!!value;paintMarks()},setDragEnabled(value){dragEnabled=!!value},setHighlightStrength(value){highlightStrength=Math.max(0,Math.min(50,Number(value)||0));visual.style.setProperty("--ep-selection-strength",highlightStrength+"%")},
  setHTML(html){visual.innerHTML=html;selected=null;history=[];historyBytes=0;index=-1;commit("Load visual snapshot")},
  syncHTML(html,label="Applied changes"){visual.innerHTML=html;selected=null;paintMarks();commit(label)},
  getHTML:snapshot,
  destroy(){destroyed=true;win.clearTimeout(inputTimer);observer?.disconnect();visual.removeEventListener("pointermove",onPointerMove,true);visual.removeEventListener("pointerdown",onPointerDown,true);visual.removeEventListener("pointerup",onPointerUp,true);visual.removeEventListener("pointercancel",onPointerUp,true);visual.removeEventListener("click",onClick,true);visual.removeEventListener("input",onInput,true);visual.removeEventListener("keydown",onKeyDown,true);style.remove();if(drawing?.canvas?.isConnected)drawing.canvas.remove()}
 };
}


/* Live-page editing mode. Changes are made directly to the real document;
 * the fixed toolbar is protected from selection and never enters page content. */
export function createOnPageEditor({win=window,doc=win.document,onStatus=()=>{},onExit=()=>{}}={}){
 const body=doc.body;if(!body)throw new Error("On-page editor requires document.body");
 let selected=null,hovered=null,drag=null,editing=false,editingOriginal=null,disposed=false,undo=[],redo=[],historyTimer=0,textEditBefore=null;
 const protectedNode=n=>!n||n.nodeType!==1||n===bar||n.closest?.("[data-dexx-onpage-ui]")||!!n.shadowRoot||n.hasAttribute("data-eruda")||/eruda|dexx-f5/i.test((n.id||"")+" "+(typeof n.className==="string"?n.className:""));
 const eligible=n=>n&&n.nodeType===1&&body.contains(n)&&!protectedNode(n)&&!["html","body","script","style","link","meta","head"].includes(n.localName);
 const bar=doc.createElement("div");bar.dataset.dexxOnpageUi="1";bar.setAttribute("role","toolbar");bar.setAttribute("aria-label","DexX on-page editor");
 bar.style.cssText="position:fixed;z-index:2147483646;top:12px;left:50%;transform:translateX(-50%);display:flex;gap:6px;align-items:center;flex-wrap:wrap;max-width:calc(100vw - 24px);padding:8px 10px;border:1px solid #39ff1480;border-radius:12px;background:rgba(5,10,8,.94);color:#d9ffe0;box-shadow:0 8px 32px #0007;backdrop-filter:blur(14px);font:12px/1.3 system-ui,sans-serif";
 const style=doc.createElement("style");style.dataset.dexxOnpageUi="1";style.textContent='[data-dexx-onpage-selected="1"]{outline:2px solid #39ff14!important;outline-offset:2px!important;box-shadow:0 0 0 4px #39ff1426!important}[data-dexx-onpage-hover="1"]{outline:1px dashed #39ff1499!important;outline-offset:1px!important}';
 (doc.head||doc.documentElement).append(style);
 const button=(label,action)=>{const b=doc.createElement("button");b.type="button";b.textContent=label;b.dataset.action=action;b.style.cssText="border:1px solid #39ff1466;border-radius:7px;padding:6px 9px;background:#102017;color:#e4ffe9;font:inherit;cursor:pointer";bar.append(b);return b};
 const title=doc.createElement("strong");title.textContent="DexX · On-page";title.style.cssText="padding:0 5px";bar.append(title);
 const editBtn=button("Text: off","edit"),undoBtn=button("Undo","undo"),redoBtn=button("Redo","redo"),dupBtn=button("Duplicate","duplicate"),delBtn=button("Delete","delete");
 button("Add element","add");button("Edit CSS","css");button("Link","link");button("Image","image");button("Text color","color");button("Background","background");button("Hide/show","hide");button("Move up","up");button("Move down","down");button("Apply & close","finish");
 const status=doc.createElement("span");status.style.cssText="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.8";bar.append(status);
 const say=s=>{status.textContent=s;onStatus(s)};
 const mark=()=>{body.querySelectorAll('[data-dexx-onpage-selected],[data-dexx-onpage-hover]').forEach(n=>{n.removeAttribute("data-dexx-onpage-selected");n.removeAttribute("data-dexx-onpage-hover")});if(selected?.isConnected)selected.setAttribute("data-dexx-onpage-selected","1")};
 const select=n=>{if(!eligible(n))return;selected=n;hovered=null;mark();say("<"+n.localName+"> selected · drag to position");};
 const state=()=>selected?{node:selected,html:selected.innerHTML,attrs:Array.from(selected.attributes).filter(a=>!a.name.startsWith("data-dexx-onpage")).map(a=>[a.name,a.value]),style:selected.getAttribute("style"),parent:selected.parentElement,after:selected.nextSibling}:null;
 const save=()=>{if(!selected?.isConnected)return;const s=state();undo.push(s);if(undo.length>40)undo.shift();redo.length=0;};
 const applyState=s=>{if(!s?.node)return;const n=s.node;if(s.parent?.isConnected&&n.parentNode!==s.parent)s.parent.insertBefore(n,s.after?.parentNode===s.parent?s.after:null);n.innerHTML=s.html;Array.from(n.attributes).forEach(a=>{if(!s.attrs.some(x=>x[0]===a.name)&&a.name!=="data-dexx-onpage-selected")n.removeAttribute(a.name)});s.attrs.forEach(([k,v])=>n.setAttribute(k,v));if(s.style===null)n.removeAttribute("style");else n.setAttribute("style",s.style);select(n)};
 const historyPush=()=>{save();say("Change applied live.")};
 const point=e=>{let n=doc.elementFromPoint(e.clientX,e.clientY);while(n&&!eligible(n))n=n.parentElement;return n};
 const onMove=e=>{
  if(drag){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.started&&Math.hypot(dx,dy)<4)return;if(!drag.started){drag.started=true;save();try{drag.node.setPointerCapture(e.pointerId)}catch(_){}}drag.node.style.position=drag.position==="static"?"relative":drag.position;drag.node.style.left=(drag.left+dx)+"px";drag.node.style.top=(drag.top+dy)+"px";e.preventDefault();return}
  const n=point(e);
  if(hovered!==n){
   if(hovered&&hovered!==selected)hovered.removeAttribute("data-dexx-onpage-hover");
   hovered=n&&n!==selected?n:null;
   if(hovered)hovered.setAttribute("data-dexx-onpage-hover","1");
  }
 };
 const onDown=e=>{if(e.button!==0||bar.contains(e.target)||editing)return;const n=point(e);if(!n)return;select(n);drag={node:n,x:e.clientX,y:e.clientY,left:parseFloat(win.getComputedStyle(n).left)||0,top:parseFloat(win.getComputedStyle(n).top)||0,position:win.getComputedStyle(n).position,started:false};e.preventDefault();};
 const onUp=()=>{if(!drag)return;const moved=drag.started;drag=null;if(moved)say("Position updated · live on page.")};
 const onClick=e=>{
  if(bar.contains(e.target))return;
  const inEditable=editing&&selected&&(e.target===selected||selected.contains(e.target));
  const link=e.target?.closest?.("a[href],area[href],[role=link]");
  if(!inEditable||link)e.preventDefault();
  e.stopPropagation();
  if(editing)return;
  const n=point(e);if(n)select(n)
 };
 const setTextEditing=enabled=>{if(enabled){if(!selected?.isConnected){say("Select an element before enabling text editing.");return}if(!editing){editingOriginal={node:selected,contenteditable:selected.getAttribute("contenteditable"),tabindex:selected.getAttribute("tabindex"),spellcheck:selected.getAttribute("spellcheck")};selected.setAttribute("contenteditable","true");selected.setAttribute("spellcheck","true");editing=true}editBtn.textContent="Text: on";try{selected.focus({preventScroll:true})}catch(_){try{selected.focus()}catch(__){}}say("Text editing on · click or place the caret inside the selected element.")}else{editing=false;if(editingOriginal?.node?.isConnected){const n=editingOriginal.node;if(editingOriginal.contenteditable===null)n.removeAttribute("contenteditable");else n.setAttribute("contenteditable",editingOriginal.contenteditable);if(editingOriginal.tabindex===null)n.removeAttribute("tabindex");else n.setAttribute("tabindex",editingOriginal.tabindex);if(editingOriginal.spellcheck===null)n.removeAttribute("spellcheck");else n.setAttribute("spellcheck",editingOriginal.spellcheck)}editingOriginal=null;editBtn.textContent="Text: off";say("Text editing off.")}};
 const onKey=e=>{if(e.key==="Escape"&&!e.ctrlKey){if(editing){setTextEditing(false)}else finish();return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();const s=undo.pop();if(s){redo.push(state());applyState(s)}return}if(e.key==="Delete"&&selected&&!editing){e.preventDefault();historyPush();selected.remove();selected=null;mark()}};

 let erudaDragActive=false;
 const eventPath=e=>{try{return e.composedPath?.()||[]}catch(_){return[]}};
 const isErudaLauncherEvent=e=>eventPath(e).some(n=>n&&(
   n.id==="eruda"||n.classList?.contains?.("eruda-entry-btn")||
   n.closest?.("#eruda,.eruda-container,.eruda-entry-btn")||
   n.hasAttribute?.("data-eruda")
 ));
 const isErudaDragContinuation=e=>erudaDragActive&&[
   "pointermove","pointerup","pointercancel","mousemove","mouseup","touchmove","touchend","touchcancel"
 ].includes(e.type);
 const pageEventFirewall=e=>{
   if(bar.contains(e.target))return;
   const launcherEvent=isErudaLauncherEvent(e);
   if(launcherEvent&&["pointerdown","mousedown","touchstart"].includes(e.type)){
     erudaDragActive=true;
     return;
   }
   if(launcherEvent||isErudaDragContinuation(e)){
     if(["pointerup","pointercancel","mouseup","touchend","touchcancel"].includes(e.type))erudaDragActive=false;
     return;
   }
   if(e.type==="pointermove")onMove(e);
   else if(e.type==="pointerdown")onDown(e);
   else if(e.type==="pointerup"||e.type==="pointercancel")onUp(e);
   else if(["click","auxclick","dblclick"].includes(e.type))onClick(e);
   else if(e.type==="keydown"||e.type==="keyup"){
     onKey(e);
     if(e.type==="keydown"&&e.key==="Enter"&&e.target?.closest?.("a[href],area[href],[role=link]"))e.preventDefault();
   }
   else if(["submit","reset","contextmenu"].includes(e.type)){e.preventDefault();e.stopPropagation()}
   else if(e.type==="focusin")onFocusIn(e);
   else if(e.type==="focusout")onFocusOut();
   else if(["input","change"].includes(e.type)&&(!editing||!selected?.contains(e.target))){e.preventDefault();e.stopPropagation()}
   e.stopImmediatePropagation();
 };
 const firewallEvents=["pointermove","pointerdown","pointerup","pointercancel","pointerenter","pointerleave","pointerover","pointerout","click","auxclick","dblclick","mousedown","mouseup","mouseenter","mouseleave","mouseover","mouseout","mousemove","touchstart","touchmove","touchend","touchcancel","wheel","keydown","keyup","keypress","submit","reset","contextmenu","dragstart","drop","focus","blur","focusin","focusout","beforeinput","input","change","compositionstart","compositionupdate","compositionend"];
 const installFirewall=()=>firewallEvents.forEach(type=>win.addEventListener(type,pageEventFirewall,true));
 const removeFirewall=()=>firewallEvents.forEach(type=>win.removeEventListener(type,pageEventFirewall,true));
 const pauseStyle=doc.createElement("style");
 pauseStyle.dataset.dexxOnpageUi="1";
 pauseStyle.textContent="*,*::before,*::after{animation-play-state:paused!important;scroll-behavior:auto!important}";
 (doc.head||doc.documentElement).append(pauseStyle);
 const pausedMedia=Array.from(doc.querySelectorAll("video,audio")).filter(media=>!media.paused);
 pausedMedia.forEach(media=>{try{media.pause()}catch(_){}});
 const runningAnimations=doc.getAnimations?doc.getAnimations().filter(animation=>animation.playState==="running"):[];
 runningAnimations.forEach(animation=>{try{animation.pause()}catch(_){}});
 const originalWindowOpen=win.open;
 let windowOpenPatched=false;
 try{win.open=function(){say("Navigation blocked while editing.");return null};windowOpenPatched=true}catch(_){}
 const onFocusIn=e=>{if(editing&&selected&&(e.target===selected||selected.contains(e.target)))textEditBefore=state()};
 const onFocusOut=()=>{if(!textEditBefore)return;const after=state();if(after&&textEditBefore.html!==after.html){undo.push(textEditBefore);if(undo.length>40)undo.shift();redo.length=0;say("Text edit saved to undo history.")}textEditBefore=null};
 const finish=()=>{if(disposed)return;disposed=true;removeFirewall();bar.remove();style.remove();pauseStyle.remove();if(windowOpenPatched)try{win.open=originalWindowOpen}catch(_){}pausedMedia.forEach(media=>{if(media.isConnected)try{const p=media.play();p?.catch?.(()=>{})}catch(_){}});runningAnimations.forEach(animation=>{try{animation.play()}catch(_){}});if(editing)setTextEditing(false);if(selected)selected.removeAttribute("data-dexx-onpage-selected");if(hovered)hovered.removeAttribute("data-dexx-onpage-hover");onExit()};
 bar.addEventListener("click",e=>{
  const action=e.target.closest("button")?.dataset.action;if(!action)return;
  if(action==="edit"){setTextEditing(!editing)}
  else if(action==="undo"){const s=undo.pop();if(s){redo.push(state());applyState(s)}}
  else if(action==="redo"){const s=redo.pop();if(s){undo.push(state());applyState(s)}}
  else if(action==="duplicate"&&selected){historyPush();const c=selected.cloneNode(true);c.removeAttribute("data-dexx-onpage-selected");selected.after(c);select(c)}
  else if(action==="delete"&&selected){historyPush();selected.remove();selected=null;mark();say("Element deleted.")}
  else if(action==="add"){const tag=(win.prompt("Add element: div, section, p, h2, button, a, img…","section")||"").toLowerCase().trim();if(!/^[a-z][a-z0-9-]{0,30}$/.test(tag))return;const n=doc.createElement(tag);if(tag==="img"){const src=win.prompt("Image URL:");if(!src)return;n.src=src;n.alt=""}else n.textContent=tag==="button"?"New button":"New "+tag;(selected?.parentNode||body).insertBefore(n,selected?.nextSibling||null);select(n);say("Element added live.")}
  else if(action==="css"&&selected){const css=win.prompt("Inline CSS declarations:",selected.style.cssText);if(css!==null){historyPush();selected.style.cssText=css;say("Styles applied live.")}}
  else if(action==="link"&&selected){const url=win.prompt("Link URL:",selected.getAttribute("href")||"https://");if(url!==null){historyPush();selected.setAttribute("href",url);if(selected.localName!=="a")selected.setAttribute("role","link");say("Link updated.")}}
  else if(action==="image"&&selected){const url=win.prompt("Image URL:",selected.localName==="img"?selected.getAttribute("src")||"": "https://");if(url!==null){historyPush();if(selected.localName==="img")selected.src=url;else{const img=doc.createElement("img");img.src=url;img.alt="";selected.after(img);select(img)}say("Image updated.")}}
  else if(action==="color"&&selected){const color=win.prompt("Text color:",win.getComputedStyle(selected).color);if(color!==null){historyPush();selected.style.color=color}}
  else if(action==="background"&&selected){const color=win.prompt("Background:",win.getComputedStyle(selected).backgroundColor);if(color!==null){historyPush();selected.style.backgroundColor=color}}
  else if(action==="hide"&&selected){historyPush();selected.hidden=!selected.hidden;say(selected.hidden?"Element hidden.":"Element shown.")}
  else if((action==="up"||action==="down")&&selected){const sibling=action==="up"?selected.previousElementSibling:selected.nextElementSibling;if(sibling){historyPush();if(action==="up")selected.parentNode.insertBefore(selected,sibling);else selected.parentNode.insertBefore(sibling,selected);}}
  else if(action==="finish")finish()
 });
 doc.documentElement.append(bar);installFirewall();
 say("Live editing active · select an element, then drag it to position.");return{finish,select,get selected(){return selected},destroy:finish};
}
