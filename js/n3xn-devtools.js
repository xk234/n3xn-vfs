/**
 * n3xn DevTools integration (ES module) — v3.0.5-beta
 * Host + runner inject are OPT-IN via localStorage.
 */

const STANDALONE_SRC = "/devtools.js";
const CSS_SRC = "/css/devtools.css";

let hostScriptPromise = null;

export function mountHostDevtools() {
  if (typeof document === "undefined") return;
  if (window.__n3xn_devtools_host_loaded) return;
  window.__n3xn_devtools_host_loaded = true;

  if (!document.getElementById("n3xn_devtools_css_link")) {
    const link = document.createElement("link");
    link.id = "n3xn_devtools_css_link";
    link.rel = "stylesheet";
    link.href = CSS_SRC;
    link.onerror = () => {
      link.href =
        "https://cdn.jsdelivr.net/gh/kbsigmaboy67AtSchool/git@main/public/devtools.css";
    };
    document.head.appendChild(link);
  }

  if (!hostScriptPromise) {
    hostScriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector("script[data-n3xn-devtools-host]");
      if (existing) {
        resolve();
        return;
      }
      const s = document.createElement("script");
      s.src = STANDALONE_SRC + "?v=" + Date.now();
      s.async = true;
      s.dataset.n3xnDevtoolsHost = "1";
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Failed to load " + STANDALONE_SRC));
      document.head.appendChild(s);
    }).catch((e) => console.warn("[n3xn] DevTools host load", e));
  }
  return hostScriptPromise;
}

export function openDevtools() {
  mountHostDevtools();
  setTimeout(() => {
    try {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "F12", bubbles: true })
      );
    } catch (_) {}
  }, 400);
}

export function closeDevtools() {
  try {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
  } catch (_) {}
}

export async function getStandaloneScriptSource() {
  try {
    const res = await fetch(STANDALONE_SRC + "?inline=1");
    if (res.ok) return await res.text();
  } catch (_) {}
  try {
    const res = await fetch(
      "https://cdn.jsdelivr.net/gh/kbsigmaboy67AtSchool/git@main/public/devtools.js"
    );
    if (res.ok) return await res.text();
  } catch (_) {}
  throw new Error("Could not load standalone DevTools script");
}

const PENGUIN_ERUDA_SRC = new URL("./penguin-eruda.js", import.meta.url).href;
const RUNTIME_MONITOR_SRC = new URL("./runtime-monitor.js", import.meta.url).href;

// Eruda is a baseline runtime tool, not an opt-in n3xn DevTools preference.
// Inject it into every generated HTML document, including user-created VFS files.
function injectPenguinEruda(html, meta = {}) {
  let out = String(html || "").replace(/^\uFEFF/, "");
  if (typeof out.toWellFormed === "function") out = out.toWellFormed();
  else {
    let normalized = "";
    for (let i = 0; i < out.length; i++) {
      const code = out.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF) {
        const next = out.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) normalized += out[i] + out[++i];
        else normalized += String.fromCharCode(0xFFFD);
      } else if (code >= 0xDC00 && code <= 0xDFFF) normalized += String.fromCharCode(0xFFFD);
      else normalized += out[i];
    }
    out = normalized;
  }
  if (/<head(?:\s[^>]*)?>/i.test(out)) {
    out = out.replace(/<head(?:\s[^>]*)?>/i, match => match + '<meta charset="utf-8">');
  } else if (/<html[^>]*>/i.test(out)) {
    out = out.replace(/<html[^>]*>/i, match => match + '<head><meta charset="utf-8"></head>');
  } else {
    out = '<!doctype html><html><head><meta charset="utf-8"></head><body>' + out + '</body></html>';
  }
  const hasEruda = /data-penguin-eruda(?:\s|=|>)/i.test(out);
  if (/data-n3xn-standalone-runtime=/.test(out)) return out;
  const runtimeId = String(meta.path || "standalone");
  const runtimeIdLiteral = JSON.stringify(runtimeId).replace(/</g, "\\u003c");
  const agent = `<script data-n3xn-standalone-runtime="1">
(() => {
  const runtimeId = ${runtimeIdLiteral};
  if (window.__n3xnStandaloneRuntimeAgent) return;
  window.__n3xnStandaloneRuntimeAgent = true;
  const events = [], connections = [];
  let paused = false, fps = 0, frames = 0, start = performance.now(), last = 0;
  const safe = (v,n=1000) => String(v == null ? "" : v).slice(0,n);
  const push = (type,detail) => { events.push({time:Date.now(),type,detail}); if(events.length>80)events.shift(); };
  const memory = () => { const m=performance.memory; return m?{usedJSHeapSize:m.usedJSHeapSize,totalJSHeapSize:m.totalJSHeapSize}:null; };
  function tick(now){if(!paused){if(last&&now-last>100)push("spike",{kind:"frame",duration:Math.round(now-last)+"ms"});frames++;if(now-start>=1000){fps=Math.round(frames*1000/(now-start));frames=0;start=now;}last=now;}requestAnimationFrame(tick);}
  requestAnimationFrame(tick);
  function observe(type,fn){if(!window.PerformanceObserver)return;try{const o=new PerformanceObserver(list=>list.getEntries().forEach(e=>{try{fn(e);}catch(_){}}));o.observe({type,buffered:true});}catch(_){}}
  observe("resource",e=>{const item={time:Date.now(),url:safe(e.name,1200),initiator:safe(e.initiatorType,40),duration:Math.round(e.duration*10)/10,transferSize:e.transferSize||0,responseStatus:e.responseStatus||0};connections.push(item);if(e.duration>1500)push("spike",{kind:"slow-resource",url:item.url,duration:item.duration+"ms"});if(e.transferSize>5242880)push("spike",{kind:"large-transfer",url:item.url,bytes:e.transferSize});});
  observe("longtask",e=>{if(e.duration>=50)push("spike",{kind:"long-task",duration:Math.round(e.duration)+"ms"});});
  observe("long-animation-frame",e=>{if(e.duration>=50)push("spike",{kind:"long-animation-frame",duration:Math.round(e.duration)+"ms"});});
  addEventListener("error",e=>push("error",{message:safe(e.message||"resource error",1000),file:safe(e.filename,1000),line:e.lineno||0}),true);
  addEventListener("unhandledrejection",e=>push("unhandled-rejection",safe(e.reason&&(e.reason.stack||e.reason.message)||e.reason,1200)));
  addEventListener("securitypolicyviolation",e=>push("csp",{directive:safe(e.violatedDirective,200),blockedURI:safe(e.blockedURI,1000)}));
  function send(){if(paused)return;const target=window.parent&&window.parent!==window?window.parent:window.opener;if(!target)return;const metrics={snapshot:{at:Date.now(),fps,memory:memory(),resourceCount:performance.getEntriesByType("resource").length,url:safe(location.href,1200)},events:events.splice(0),connections:connections.splice(0,100)};try{target.postMessage({type:"N3XN_STANDALONE_METRICS",runtimeId,metrics},"*");}catch(_){}}
  addEventListener("message",e=>{const d=e.data||{},p=e.ports&&e.ports[0];if(d.type!=="N3XN_RUNTIME_COMMAND"||!p)return;Promise.resolve().then(()=>{if(d.action==="pause"){paused=true;return{paused:true};}if(d.action==="resume"){paused=false;send();return{paused:false};}if(d.action==="snapshot")return{fps,memory:memory(),url:location.href};if(d.action==="mark"){performance.mark(safe(d.args&&d.args.name||"n3xn-marker",100));return{marked:true};}throw new Error("Unsupported command");}).then(result=>p.postMessage({result}),error=>p.postMessage({error:safe(error.message)})).finally(()=>p.close());});
  window.n3xn=window.n3xn||{};window.n3xn.runtimeMonitor=Object.freeze({capabilities:()=>({secureContext:!!isSecureContext,indexedDB:!!indexedDB,opfs:!!(navigator.storage&&navigator.storage.getDirectory),cacheStorage:!!window.caches,serviceWorker:!!navigator.serviceWorker,worker:typeof Worker==="function",sharedWorker:typeof SharedWorker==="function",webSocket:typeof WebSocket==="function",webRTC:typeof RTCPeerConnection==="function",wasm:!!window.WebAssembly,offscreenCanvas:typeof OffscreenCanvas==="function",localStorage:(()=>{try{return!!localStorage;}catch(_){return false;}})(),sessionStorage:(()=>{try{return!!sessionStorage;}catch(_){return false;}})()}),snapshot:()=>({fps,memory:memory(),resources:performance.getEntriesByType("resource").length,url:location.href}),mark(name){const value=safe(name||"n3xn-marker",100);performance.mark(value);return value;}});
  setInterval(send,1000);
})();
</script>`;
  const monitorTag = `<script src="${RUNTIME_MONITOR_SRC}" data-n3xn-runtime-host="1"></script>\n`;
  const tag = monitorTag + (hasEruda ? "" : `<script src="${PENGUIN_ERUDA_SRC}" data-penguin-eruda="1"></script>\n`) + agent;
  if (/<\/head>/i.test(out)) out = out.replace(/<\/head>/i, tag + "</head>");
  else if (/<html[^>]*>/i.test(out)) out = out.replace(/<html[^>]*>/i, (match) => match + "\n" + tag);
  else out = tag + out;
  return out;
}

export function injectIntoHtml(html, meta = {}) {
  const s = injectPenguinEruda(html, meta);
  let enableN3xnDevtools = false;
  try {
    enableN3xnDevtools = localStorage.getItem("n3xn_devtools_in_runners") === "1";
  } catch (_) {}
  if (!enableN3xnDevtools || /data-n3xn-devtools=/.test(s)) return s;
  const headBits = `
<link rel="stylesheet" href="${CSS_SRC}" data-n3xn-devtools="css"
  onerror="this.onerror=null;this.href='https://cdn.jsdelivr.net/gh/kbsigmaboy67AtSchool/git@main/public/devtools.css'"/>
`;
  const boot = `
<script data-n3xn-devtools="1">
(function(){
  if(window.__n3xn_devtools_injected)return;
  window.__n3xn_devtools_injected=1;
  var s=document.createElement("script");
  s.src="${STANDALONE_SRC}";
  s.async=true;
  s.onerror=function(){
    s.onerror=null;
    s.src="https://cdn.jsdelivr.net/gh/kbsigmaboy67AtSchool/git@main/public/devtools.js";
  };
  document.documentElement.appendChild(s);
})();
</script>
`;
  let out = s;
  if (/<\/head>/i.test(out)) out = out.replace(/<\/head>/i, headBits + "</head>");
  else out = headBits + out;
  if (/<\/body>/i.test(out)) out = out.replace(/<\/body>/i, boot + "</body>");
  else out = out + boot;
  return out;
}

export async function injectIntoHtmlInline(html, meta = {}) {
  try {
    if (localStorage.getItem("n3xn_devtools_in_runners") !== "1") return String(html || "");
  } catch (_) {
    return String(html || "");
  }
  let script = await getStandaloneScriptSource();
  script = script.replace(
    /window\.prompt\(\s*["']n3xn DevTools password:["']\s*\)/g,
    "null"
  );
  const s = String(html || "");
  if (/data-n3xn-devtools-inline=/.test(s)) return s;
  const headBits = `
<link rel="stylesheet" href="${CSS_SRC}" data-n3xn-devtools="css"
  onerror="this.onerror=null;this.href='https://cdn.jsdelivr.net/gh/kbsigmaboy67AtSchool/git@main/public/devtools.css'"/>
`;
  const boot = `\n<script data-n3xn-devtools-inline="1">\n${script}\n</script>\n`;
  let out = s;
  if (/<\/head>/i.test(out)) out = out.replace(/<\/head>/i, headBits + "</head>");
  else out = headBits + out;
  if (/<\/body>/i.test(out)) out = out.replace(/<\/body>/i, boot + "</body>");
  else out = out + boot;
  return out;
}

export async function installToVfs(targets, opts = {}) {
  const fs = await import("./fs.js");
  const inline = !!opts.inline;
  const recursive = opts.recursive !== false;
  const results = [];

  async function walkDir(dir) {
    const entries = fs.ls(dir);
    for (const e of entries) {
      const p = (dir === "/" ? "" : dir) + "/" + e.name;
      if (e.type === "dir") {
        if (recursive) await walkDir(p);
      } else if (/\.html?$/i.test(e.name)) {
        await installOne(p);
      }
    }
  }

  async function installOne(path) {
    const f = await fs.readFile(path);
    if (!f) {
      results.push({ path, ok: false, error: "not found" });
      return;
    }
    let text = f.text();
    if (/data-n3xn-devtools/.test(text)) {
      results.push({ path, ok: true, skipped: true, note: "already installed" });
      return;
    }
    text = inline
      ? await injectIntoHtmlInline(text, { path })
      : injectIntoHtml(text, { path });
    await fs.writeFile(path, text, { mime: "text/html" });
    results.push({ path, ok: true, inline });
  }

  for (const raw of targets) {
    let path = String(raw).trim();
    if (!path.startsWith("/")) path = "/" + path.replace(/^\.\//, "");
    if (!fs.exists(path)) {
      results.push({ path, ok: false, error: "not found" });
      continue;
    }
    if (fs.isDir(path)) await walkDir(path);
    else await installOne(path);
  }
  return results;
}

export function parseInstallTargets(argStr, cwd = "/") {
  const s = String(argStr || "").trim();
  if (!s || s === "*" || s.toLowerCase() === "all") return [cwd === "/" ? "/" : cwd];
  return s
    .split(/[,]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

if (typeof window !== "undefined") {
  const boot = () => {
    try {
      if (localStorage.getItem("n3xn_devtools_auto") === "1") {
        mountHostDevtools();
      }
    } catch (e) {
      console.warn("[n3xn] DevTools", e);
    }
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    setTimeout(boot, 0);
  }
  window.__n3xnOpenDevtools = openDevtools;
}
