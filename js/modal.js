let styled=false;
function styles(){
 if(styled)return;styled=true;
 const s=document.createElement("style");s.dataset.n3xnModal="1";
 s.textContent=".n3xn-modal{position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(92vw,460px);max-width:calc(100vw - 24px);max-height:min(82vh,720px);max-height:min(82dvh,720px);height:fit-content;overflow:auto;overscroll-behavior:contain;padding:0;color:var(--text,#edf1ff);background:var(--panel,#171d2b);border:1px solid var(--border,#3a4560);border-radius:18px;box-shadow:0 24px 80px #0009}.n3xn-modal[data-fallback]::before{content:\"\";position:fixed;inset:0;z-index:-1;background:#050914b8;backdrop-filter:blur(5px)}.n3xn-modal::backdrop{background:#050914b8;backdrop-filter:blur(5px)}.n3xn-modal-wrap{padding:22px;display:grid;gap:14px}.n3xn-modal h2{margin:0;font:650 19px/1.3 system-ui}.n3xn-modal p{margin:0;color:var(--muted,#aab5cb);line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}.n3xn-modal input,.n3xn-modal textarea{box-sizing:border-box;width:100%;padding:12px;border:1px solid var(--border,#46516a);border-radius:10px;background:var(--input,#0e1420);color:inherit;font:inherit}.n3xn-modal textarea{min-height:100px;resize:vertical}.n3xn-modal-actions{display:flex;justify-content:flex-end;gap:9px;flex-wrap:wrap}.n3xn-modal button{border:1px solid var(--border,#46516a);border-radius:10px;padding:9px 15px;color:inherit;background:var(--button,#252e42);font:600 14px system-ui;cursor:pointer}.n3xn-modal button.primary{background:var(--accent,#647cf6);border-color:transparent;color:white}.n3xn-modal button:focus-visible,.n3xn-modal input:focus-visible,.n3xn-modal textarea:focus-visible{outline:2px solid var(--accent,#8da0ff);outline-offset:2px}.n3xn-modal-options{display:grid;gap:8px}.n3xn-modal-options button{text-align:left;display:grid;gap:3px}.n3xn-modal-options small{color:var(--muted,#aab5cb);font-weight:400}";
 document.head.appendChild(s);
}
function show(o){
 styles();return new Promise(resolve=>{
  const d=document.createElement("dialog");d.className="n3xn-modal";d.setAttribute("aria-labelledby","n3xn-modal-title");
  const w=document.createElement("div");w.className="n3xn-modal-wrap";const h=document.createElement("h2");h.id="n3xn-modal-title";h.textContent=String(o.title||"N3XN");w.appendChild(h);
  if(o.message){const p=document.createElement("p");p.textContent=String(o.message);w.appendChild(p);}
  let field=null;if(o.input){field=document.createElement(o.input.multiline?"textarea":"input");if(!o.input.multiline)field.type=o.input.type||"text";field.value=o.input.value==null?"":String(o.input.value);field.placeholder=o.input.placeholder||"";field.maxLength=o.input.maxLength||10000;field.autocomplete="off";field.setAttribute("aria-label",o.input.label||o.title||"Value");w.appendChild(field);}
  let done=false;const finish=v=>{if(done)return;done=true;try{d.close()}catch(_){}d.remove();resolve(v)};
  if(o.options){const box=document.createElement("div");box.className="n3xn-modal-options";o.options.forEach(x=>{const b=document.createElement("button");b.type="button";const strong=document.createElement("strong");strong.textContent=String(x.title||x.label||x.id);b.appendChild(strong);if(x.desc||x.description){const sm=document.createElement("small");sm.textContent=String(x.desc||x.description);b.appendChild(sm)}b.addEventListener("click",()=>finish(x.value??x.id));box.appendChild(b)});w.appendChild(box);}
  const actions=document.createElement("div");actions.className="n3xn-modal-actions";
  if(o.confirm||o.input||o.options){const c=document.createElement("button");c.type="button";c.textContent=o.cancelText||"Cancel";c.onclick=()=>finish(null);actions.appendChild(c);}
  if(o.confirm||o.input||!o.options){const ok=document.createElement("button");ok.type="button";ok.className="primary";ok.textContent=o.okText||"OK";if(o.danger)ok.style.background="#b94154";ok.onclick=()=>finish(field?field.value:true);actions.appendChild(ok);}
  w.appendChild(actions);d.appendChild(w);document.body.appendChild(d);
  d.addEventListener("cancel",e=>{e.preventDefault();finish(null)});d.addEventListener("click",e=>{if(e.target===d)finish(null)});d.addEventListener("close",()=>finish(null));
  try{d.showModal()}catch(_){d.dataset.fallback="true";d.setAttribute("open","")}
  if(field){field.focus();if(!o.input.multiline)field.select()}else (o.options?w.querySelector(".n3xn-modal-options button"):actions.querySelector(".primary"))?.focus();
 });
}
export async function alert(message,opts={}){await show({title:opts.title||"Notice",message,okText:opts.okText||"OK"})}
export async function confirm(message,opts={}){return (await show({title:opts.title||"Confirm",message,confirm:true,okText:opts.okText||"Continue",cancelText:opts.cancelText||"Cancel",danger:!!opts.danger}))===true}
export async function prompt(message,value="",opts={}){return show({title:opts.title||"Input required",message,input:{value,type:opts.type||"text",placeholder:opts.placeholder||"",maxLength:opts.maxLength||10000,label:opts.label||opts.title||"Value",multiline:!!opts.multiline},okText:opts.okText||"Continue"})}
export async function choose(opts={}){return show({title:opts.title||"Choose an action",message:opts.message||"",options:opts.options||[],cancelText:opts.cancelText||"Cancel"})}
