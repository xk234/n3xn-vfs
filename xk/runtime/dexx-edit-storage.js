/* DexX Edit Page storage explorer.
 * Same-origin storage only. Enumerates metadata first, reads selected values lazily,
 * and caps previews to avoid freezing on large/cyclic records.
 */
export function mountEditPageStorage(host, win = window, doc = win.document) {
  if (!host || host.__n3xnStorageMounted) return;
  host.__n3xnStorageMounted = true;
  host.innerHTML = `
    <style>
      .eps{height:100%;min-height:0;width:100%;display:flex;flex-direction:column;overflow:hidden;background:var(--n3xn-eruda-panel,#090d15);color:var(--n3xn-eruda-text,#f2f4f8);font:12px/1.4 ui-monospace,"SFMono-Regular",Consolas,monospace;color-scheme:dark}
      .eps *{box-sizing:border-box}.eps button,.eps select{background:var(--n3xn-eruda-bg,#05070c);color:inherit;border:1px solid var(--n3xn-eruda-border,rgba(146,155,168,.24));border-radius:4px;padding:6px}
      .eps button{cursor:pointer}.eps .bar{display:flex;flex:0 0 auto;gap:6px;flex-wrap:wrap;padding:7px;border-bottom:1px solid var(--n3xn-eruda-border,rgba(146,155,168,.24))}
      .eps .grid{display:grid;grid-template-columns:minmax(130px,35%) minmax(0,1fr);gap:8px;padding:8px;flex:1 1 auto;min-height:0;overflow:hidden}
      .eps .items{min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;border:1px solid var(--n3xn-eruda-border,rgba(146,155,168,.24));border-radius:4px}
      .eps .items button{display:block;width:100%;text-align:left;border:0;border-radius:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .eps .items button:focus,.eps .items button:hover{background:color-mix(in srgb,var(--n3xn-eruda-accent,#ff334f) 15%,transparent)}
      .eps .editor{display:flex;flex-direction:column;min-width:0;min-height:0;gap:6px;overflow:hidden}
      .eps textarea{display:block;width:100%;flex:1 1 auto;min-height:0;height:100%;resize:none;background:var(--n3xn-eruda-bg,#05070c);color:var(--n3xn-eruda-text,#f2f4f8);border:1px solid var(--n3xn-eruda-border,rgba(146,155,168,.24));border-radius:4px;padding:8px;font:12px/1.5 ui-monospace,monospace}
      .eps .meta{flex:0 0 auto;color:inherit;opacity:.72;overflow-wrap:anywhere;max-height:5em;overflow:auto}
      .eps .status{flex:0 0 auto;padding:6px 8px;color:inherit;opacity:.72;border-top:1px solid var(--n3xn-eruda-border,rgba(146,155,168,.24))}
      @media(max-width:520px){.eps .grid{grid-template-columns:minmax(0,38%) minmax(0,1fr);gap:5px;padding:5px}}
    </style>
    <div class="eps">
      <div class="bar">
        <select data-kind><option value="local">localStorage</option><option value="session">sessionStorage</option><option value="cookies">Cookies</option><option value="idb">IndexedDB</option><option value="cache">CacheStorage</option><option value="opfs">OPFS</option></select>
        <select data-db hidden></select><select data-store hidden></select>
        <button data-act="refresh">Refresh</button><button data-act="add">Add key</button><button data-act="save">Save value</button><button data-act="delete">Delete</button><button data-act="export">Export</button>
      </div>
      <div class="grid"><div class="items" data-items></div><div class="editor"><div class="meta" data-meta>Select an entry. Values are fetched only when selected.</div><textarea data-value spellcheck="false" placeholder="Selected value (JSON or text)"></textarea></div></div>
      <div class="status" data-status>Storage access is limited to the current document's origin and browser permissions.</div>
    </div>`;
  const $ = s => host.querySelector(s), kind=$("[data-kind]"), list=$("[data-items]"), value=$("[data-value]"), meta=$("[data-meta]"), status=$("[data-status]"), dbSelect=$("[data-db]"), storeSelect=$("[data-store]");
  const LIMIT=128*1024, entries=[]; let selected=null, dbHandles=[];
  const safeString = v => {
    if (typeof v === "string") return v;
    try {
      let budget = 5000;
      const text = JSON.stringify(v, (key, value) => {
        if (typeof value === "string" && value.length > 10000) return value.slice(0, 10000) + "…[string truncated]";
        if (value && typeof value === "object" && --budget < 0) return "[preview node limit reached]";
        return value;
      }, 2);
      return text ?? String(v);
    } catch (_) { return String(v); }
  };
  const show = async entry => {
    selected=entry; meta.textContent="Loading "+entry.label+"…";
    try { const raw=await entry.read(); const str=safeString(raw); value.value=str.length>LIMIT?str.slice(0,LIMIT)+"\n… preview capped at 128 KiB; underlying value was not changed":str; meta.textContent=entry.detail+" • "+str.length.toLocaleString()+" characters"+(str.length>LIMIT?" (preview capped)":""); }
    catch(e){meta.textContent="Read failed: "+(e.message||e)}
  };
  const add = entry => {
    entries.push(entry); const b=doc.createElement("button");b.type="button";b.textContent=entry.label;b.title=entry.detail||entry.label;b.addEventListener("click",()=>show(entry));list.appendChild(b);
  };
  const openDb = name => new Promise((resolve,reject)=>{const req=win.indexedDB.open(name);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
  const cursorKeys = (db,storeName,limit=300) => new Promise((resolve,reject)=>{
    const keys=[];const tx=db.transaction(storeName,"readonly"),req=tx.objectStore(storeName).openKeyCursor();
    req.onsuccess=()=>{const cur=req.result;if(cur&&keys.length<limit){keys.push(cur.primaryKey);cur.continue()}else resolve(keys)};
    req.onerror=()=>reject(req.error);
  });
  const refresh = async () => {
    entries.length=0;list.replaceChildren();value.value="";selected=null;dbHandles.forEach(db=>db.close());dbHandles=[];
    dbSelect.hidden=storeSelect.hidden=true;status.textContent="Enumerating metadata…";const type=kind.value;
    try {
      if(type==="local"||type==="session"){
        const s=type==="local"?win.localStorage:win.sessionStorage;
        for(let i=0;i<s.length;i++){const key=s.key(i);add({label:key,detail:type+" key • "+key,read:()=>s.getItem(key),write:v=>s.setItem(key,v),remove:()=>s.removeItem(key)});}
      } else if(type==="cookies"){
        String(doc.cookie||"").split(/;\s*/).filter(Boolean).forEach(pair=>{const i=pair.indexOf("="),key=decodeURIComponent(i<0?pair:pair.slice(0,i));add({label:key,detail:"Cookie • HttpOnly cookies are not visible to JavaScript",read:()=>decodeURIComponent(i<0?"":pair.slice(i+1)),write:v=>{doc.cookie=encodeURIComponent(key)+"="+encodeURIComponent(v)+"; path=/; SameSite=Lax"},remove:()=>{doc.cookie=encodeURIComponent(key)+"=; Max-Age=0; path=/"}})});
      } else if(type==="idb"){
        if(!win.indexedDB.databases) throw new Error("This browser does not support IndexedDB database enumeration.");
        const dbs=await win.indexedDB.databases();dbSelect.hidden=false;dbSelect.replaceChildren(...dbs.map(d=>{const o=doc.createElement("option");o.value=d.name;o.textContent=d.name+" (v"+d.version+")";return o}));
        for(const info of dbs){const db=await openDb(info.name);dbHandles.push(db);
          for(const storeName of Array.from(db.objectStoreNames)){const keys=await cursorKeys(db,storeName,300);
            for(const key of keys){const keyLabel=safeString(key).slice(0,120);add({label:info.name+" / "+storeName+" / "+keyLabel,detail:"IndexedDB record • "+info.name+" / "+storeName,read:()=>new Promise((resolve,reject)=>{const r=db.transaction(storeName,"readonly").objectStore(storeName).get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)}),write:v=>new Promise((resolve,reject)=>{const tx=db.transaction(storeName,"readwrite");tx.objectStore(storeName).put(v,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)}),remove:()=>new Promise((resolve,reject)=>{const tx=db.transaction(storeName,"readwrite");tx.objectStore(storeName).delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})})}
          }
        }
        status.textContent="IndexedDB: showing up to 300 primary keys per object store. Values load individually.";
      } else if(type==="cache"){
        for(const name of await win.caches.keys()){const cache=await win.caches.open(name);for(const request of await cache.keys()){add({label:name+" / "+new URL(request.url).pathname,detail:"CacheStorage • "+request.url,read:async()=>{const r=await cache.match(request);if(!r)return "";if(!r.body)return "";const reader=r.body.getReader();const chunks=[];let size=0;while(size<LIMIT){const part=await reader.read();if(part.done)break;const chunk=part.value.subarray(0,Math.max(0,LIMIT-size));chunks.push(chunk);size+=chunk.byteLength;if(size>=LIMIT){await reader.cancel();break}}const joined=new Uint8Array(size);let offset=0;for(const chunk of chunks){joined.set(chunk,offset);offset+=chunk.byteLength}return new TextDecoder().decode(joined)},write:v=>cache.put(request,new Response(v,{headers:{"content-type":"text/plain;charset=utf-8"}})),remove:()=>cache.delete(request)})}}
      } else if(type==="opfs"){
        const root=await win.navigator.storage?.getDirectory?.();if(!root)throw new Error("Origin Private File System is unavailable in this browser.");
        const walk=async(dir,path="")=>{for await(const [name,handle] of dir.entries()){const full=path?path+"/"+name:name;if(handle.kind==="file")add({label:full,detail:"OPFS file • "+full,read:async()=>{const f=await handle.getFile();return f.slice(0,LIMIT).text()},write:async v=>{const w=await handle.createWritable();await w.write(v);await w.close()},remove:()=>dir.removeEntry(name)});else await walk(handle,full)}};
        await walk(root);
      }
    } catch(e){status.textContent="Inventory warning: "+(e.message||e)}
    if(!status.textContent.startsWith("IndexedDB:"))status.textContent=entries.length+" entries • "+type+". Large values are never loaded until selected.";
  };
  kind.addEventListener("change",refresh);
  host.addEventListener("click",async e=>{const act=e.target.closest("[data-act]")?.dataset.act;if(!act)return;
    try{
      if(act==="refresh")await refresh();
      if(act==="save"&&selected){let parsed=value.value;try{parsed=JSON.parse(parsed)}catch(_){}await selected.write(parsed);status.textContent="Saved "+selected.label}
      if(act==="delete"&&selected&&win.confirm("Delete "+selected.label+"?")){await selected.remove();await refresh();status.textContent="Entry deleted."}
      if(act==="add"){const key=win.prompt("New key or cookie name:");if(key){if(kind.value==="local")win.localStorage.setItem(key,"");else if(kind.value==="session")win.sessionStorage.setItem(key,"");else if(kind.value==="cookies")doc.cookie=encodeURIComponent(key)+"=; path=/";await refresh()}}
      if(act==="export"&&selected){const blob=new win.Blob([value.value],{type:"text/plain;charset=utf-8"}),url=win.URL.createObjectURL(blob),a=doc.createElement("a");a.href=url;a.download="storage-entry.txt";a.click();win.setTimeout(()=>win.URL.revokeObjectURL(url),1000)}
    }catch(error){status.textContent="Operation failed: "+(error.message||error)}
  });
  refresh();
  return {refresh,destroy(){dbHandles.forEach(db=>db.close());host.replaceChildren();host.__n3xnStorageMounted=false}};
}
