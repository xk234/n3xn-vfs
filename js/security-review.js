/**
 * N3XN Security Review — read-only static inspection of VFS files.
 * Findings are indicators, not proof; absence of findings is not a safety guarantee.
 */
import * as fs from "./fs.js";

const DISMISS_KEY = "n3xn.securityReview.dismissed.v1";
const MAX_FILES = 250, MAX_FILE_CHARS = 1500000, MAX_TOTAL_CHARS = 8000000;
const TEXT_EXT = /\.(?:html?|xhtml|svg|js|mjs|cjs|jsx|ts|tsx|py|pyw|sh|bash|zsh|bat|cmd|ps1|css|json|xml|lua|rb|php|java|c|cc|cpp|h|hpp|rs|go|sql|scm)$/i;
const RULES = [
  {id:"ip-endpoint",severity:"high",title:"Explicit IP lookup endpoint",re:/(?:api\d*\.ipify\.org|ipinfo\.io|ip-api\.com|ipwho\.is|icanhazip\.com|ifconfig\.me|checkip\.amazonaws\.com|ipgeolocation|ipapi\.co|ident\.me|seeip\.org)/ig,why:"References a service commonly used to obtain the user's public IP address. A request can reveal that IP and connection metadata to the service."},
  {id:"network",severity:"info",title:"Network request / remote resource",re:/(?:\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\s*\(|\bEventSource\s*\(|\bsendBeacon\s*\(|\.src\s*=|\bimport\s*\(|\bhttps?:\/\/|\burl\s*\()/ig,why:"Network access can expose the user's public IP, request timing, headers, and connection metadata. This is common functionality, not proof of malicious intent."},
  {id:"webrtc",severity:"medium",title:"WebRTC / peer connection",re:/(?:RTCPeerConnection|webkitRTCPeerConnection|iceServers|stun:|turn:)/ig,why:"WebRTC can establish peer connections and reveal network information to peers or STUN/TURN infrastructure, depending on browser privacy protections."},
  {id:"fingerprint",severity:"medium",title:"Browser / device fingerprinting indicators",re:/(?:canvas\.toDataURL\s*\(|getImageData\s*\(|WEBGL_debug_renderer_info|AudioContext|OfflineAudioContext|navigator\.(?:userAgent|platform|hardwareConcurrency|deviceMemory|languages)|screen\.(?:width|height|colorDepth)|getBattery\s*\()/ig,why:"This code reads browser, device, graphics, audio, or screen characteristics that can contribute to a persistent browser fingerprint. These APIs can also have legitimate uses."},
  {id:"dynamic-code",severity:"high",title:"Dynamic code execution",re:/(?:\beval\s*\(|\bnew\s+Function\s*\(|\bFunction\s*\(|setTimeout\s*\(\s*['"]|setInterval\s*\(\s*['"])/ig,why:"Executes code assembled at runtime, making behavior harder to review and potentially enabling injected code."},
  {id:"blob-code",severity:"medium",title:"Blob / generated executable content",re:/(?:URL\.createObjectURL\s*\(|blob:)/ig,why:"Blob URLs or generated documents can contain executable content that may not exist as a separately reviewable source file."},
  {id:"unsafe-shell",severity:"high",title:"Potentially destructive shell command",re:/(?:\brm\s+-rf\b|\bsudo\b|\bcurl\b[^\n|]*\|\s*(?:sh|bash)|\bwget\b[^\n|]*\|\s*(?:sh|bash)|\bInvoke-Expression\b|\biex\b|Remove-Item[^\n]*-Recurse|\bchmod\s+777\b|\bdd\s+if=|\bdel\s+\/[sfq])/ig,why:"This command pattern can download and execute remote code, elevate privileges, recursively delete files, or overwrite data. Review the exact command before running it."},
  {id:"dom-injection",severity:"high",title:"HTML / DOM injection sink",re:/(?:\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML\s*\(|document\.write\s*\()/ig,why:"Writing strings into HTML parsing sinks can create cross-site scripting vulnerabilities if any part of the string is untrusted."},
  {id:"script-url",severity:"high",title:"Remote script or module loading",re:/(?:<script[^>]+src\s*=|import\s*\(\s*['"]https?:|from\s+['"]https?:|\.src\s*=\s*['"]https?:)/ig,why:"Remote scripts execute with the privileges of the page that loads them and may change after this review."},
  {id:"credential-access",severity:"high",title:"Cookie / credential / token reference",re:/(?:document\.cookie|localStorage\s*\.|sessionStorage\s*\.|indexedDB\.open|password|authorization|access[_-]?token|refresh[_-]?token|api[_-]?key)/ig,why:"References browser storage or credential-like data. Context matters, but stolen tokens or session data can expose accounts."},
  {id:"clipboard",severity:"medium",title:"Clipboard access",re:/(?:navigator\.clipboard|readText\s*\(|writeText\s*\()/ig,why:"Clipboard APIs can read or change clipboard contents when browser permission and user-gesture rules allow it."},
  {id:"device-permission",severity:"medium",title:"Sensitive device / permission API",re:/(?:getCurrentPosition\s*\(|watchPosition\s*\(|getUserMedia\s*\(|enumerateDevices\s*\(|Notification\.requestPermission|requestPermission\s*\()/ig,why:"References location, camera, microphone, or notification permissions. Actual access is subject to browser permission controls."},
  {id:"command-exec",severity:"high",title:"Shell / operating-system command execution",re:/(?:child_process|execSync?\s*\(|spawn\s*\(|subprocess\.(?:run|Popen|call)|os\.system\s*\(|Runtime\.getRuntime\s*\(|ProcessBuilder|powershell(?:\.exe)?|cmd\.exe|\/bin\/(?:sh|bash))/ig,why:"References command execution or process APIs. If run in an environment that exposes them, commands may modify files or system state."},
  {id:"python-danger",severity:"high",title:"Python dynamic execution / process / network APIs",re:/(?:\bexec\s*\(|\beval\s*\(|pickle\.loads|marshal\.loads|import\s+(?:subprocess|socket|requests|urllib|ftplib)|from\s+(?:subprocess|socket|urllib)\s+import)/ig,why:"Python dynamic execution, deserialization, process, or network APIs can run untrusted code, contact servers, or invoke commands."},
  {id:"service-worker",severity:"medium",title:"Service worker registration",re:/(?:serviceWorker\.register\s*\(|navigator\.serviceWorker)/ig,why:"A service worker can intercept requests within its allowed scope and persist after a page closes. Review its code and scope."},
  {id:"wildcard-message",severity:"medium",title:"Wildcard postMessage target",re:/(?:postMessage\s*\([^;]{0,300},\s*['"]\*['"])/ig,why:"Sending messages to any origin can leak data if the message contains sensitive information. Validate target origins and message contents."},
  {id:"obfuscation",severity:"medium",title:"Possible code obfuscation / decoding",re:/(?:atob\s*\(|fromCharCode\s*\(|TextDecoder\s*\(|\bunescape\s*\(|\bdecodeURIComponent\s*\(|\[['"]constructor['"]\]\[['"]constructor['"]\])/ig,why:"Encoded or dynamically reconstructed strings can conceal behavior. These APIs also have legitimate uses; inspect surrounding code."},
  {id:"wasm",severity:"medium",title:"WebAssembly module",re:/(?:WebAssembly\.(?:instantiate|compile|instantiateStreaming)|\.wasm\b)/ig,why:"WebAssembly is executable code and is difficult to inspect with this text scanner. Verify the module's source and integrity."},
  {id:"external-form",severity:"medium",title:"Form or resource sends data to a remote destination",re:/(?:<form[^>]+action\s*=|<img[^>]+src\s*=|<iframe[^>]+src\s*=|<link[^>]+href\s*=)/ig,why:"HTML resources and forms can cause automatic requests or submit user-provided data to remote servers."}
];

function lineAt(source,index){return source.slice(0,index).split("\n").length;}
function rank(value){return value==="high"?3:value==="medium"?2:value==="info"?1:0;}

export function scanSource(source,path="source"){
  const text=String(source??""),findings=[];
  for(const rule of RULES){
    if(rule.id==="python-danger"&&!/\.(?:py|pyw)$/i.test(path))continue;
    if(rule.id==="unsafe-shell"&&!/\.(?:sh|bash|zsh|bat|cmd|ps1)$/i.test(path))continue;
    rule.re.lastIndex=0;let match,count=0;
    while((match=rule.re.exec(text))&&count<30){
      const line=lineAt(text,match.index),key=rule.id+":"+path+":"+line;
      if(!findings.some(item=>item.key===key))findings.push({key,id:rule.id,severity:rule.severity,title:rule.title,path,line,sample:match[0].slice(0,100),explanation:rule.why});
      count++;if(!match[0].length)rule.re.lastIndex++;
    }
  }
  const htmlRules=[
    {re:/\son[a-z]+\s*=\s*['"][^'"]*['"]/ig,id:"inline-handler",title:"Inline HTML event handler",severity:"medium",explanation:"Inline event handlers execute script in response to page events and can become an XSS sink."},
    {re:/\bjavascript\s*:/ig,id:"javascript-url",title:"javascript: URL",severity:"high",explanation:"javascript: URLs execute script when activated or loaded in certain contexts."}
  ];
  for(const rule of htmlRules){rule.re.lastIndex=0;let m,count=0;while((m=rule.re.exec(text))&&count++<30){const line=lineAt(text,m.index);findings.push({key:rule.id+":"+path+":"+line,id:rule.id,severity:rule.severity,title:rule.title,path,line,sample:m[0].slice(0,100),explanation:rule.explanation});}}
  const remoteUrls=[...text.matchAll(/https?:\/\/[^\s"'<>)}\]]+/ig)].slice(0,100).map(m=>({url:m[0].slice(0,300),line:lineAt(text,m.index)}));
  return {path,chars:text.length,findings,remoteUrls};
}

export function scanFiles(files=[]){
  const all=[],urls=[];let chars=0,scanned=0;const skipped=[];
  for(const file of files){
    const path=String(file.path||"unknown");
    if(file.binary||!TEXT_EXT.test(path)){skipped.push(path);continue;}
    const source=String(file.content??"");
    if(source.length>MAX_FILE_CHARS){skipped.push(path+" (over size limit)");continue;}
    if(chars+source.length>MAX_TOTAL_CHARS||scanned>=MAX_FILES){skipped.push(path+" (scan limit)");continue;}
    chars+=source.length;scanned++;
    const result=scanSource(source,path);all.push(...result.findings);urls.push(...result.remoteUrls.map(item=>({...item,path})));
    if(/(?:^|\/)n3xn\.app\.json$/i.test(path)){
      try{
        const config=JSON.parse(source);
        const addConfig=(id,severity,title,field,explanation)=>{
          const marker='"'+field.split(".").pop()+'"',at=source.indexOf(marker),line=at>=0?lineAt(source,at):1;
          all.push({key:"config:"+id+":"+path,id:"config-"+id,severity,title,path,line,sample:field,explanation});
        };
        if(config.network?.enabled!==false&&config.apis?.network!==false)
          addConfig("network-enabled","info","Workspace network API enabled","network.enabled","This WorkSpace can make network requests through its configured APIs. Network-capable code can expose the user's public IP and connection metadata.");
        if(["http","external"].includes(config.runtime?.document))
          addConfig("remote-document","high","Remote HTTP(S) document mode","runtime.document","The WorkSpace opens remote page content. N3XN cannot fully inspect that remote code before it runs, and extensions with site access may inspect or modify it.");
        if(config.runtime?.document==="https")
          addConfig("top-level-https","medium","Top-level HTTPS WorkSpace","runtime.document","HTTPS encrypts network transport, but browser extensions with permission for the N3XN origin may still inspect or modify this page.");
        if(config.security?.isolation?.level==="same-origin-path")
          addConfig("trusted-origin","high","Trusted same-origin compatibility mode","security.isolation.level","This mode is not an origin security boundary. Code may share origin-scoped access with N3XN resources and storage.");
        if(config.serviceWorker?.mode==="native"&&config.serviceWorker?.enabled!==false)
          addConfig("native-sw","high","Native service worker enabled","serviceWorker.mode","A native service worker can intercept requests within its scope and persist after the page closes. Review its script and scope.");
        if(config.python?.enabled===true||config.apis?.python===true)
          addConfig("python-enabled","medium","Python runtime enabled","python.enabled","This WorkSpace can execute Python code. Review scripts and packages before running them.");
        if(config.apis?.terminal===true)
          addConfig("terminal-enabled","high","Terminal API enabled","apis.terminal","The WorkSpace requests terminal capability. Commands may have effects beyond ordinary page rendering, depending on the host implementation.");
        for(const key of ["localStorage","sessionStorage","indexedDB","cacheStorage","opfs"]){
          if(config.storage?.[key]===true)addConfig("native-storage-"+key,"medium","Direct browser storage enabled: "+key,"storage."+key,"The WorkSpace requests direct access to origin-scoped browser storage. This storage is not the encrypted VFS and may be shared by pages on the same origin.");
        }
        const sensitive=(config.permissions?.allow||[]).filter(value=>["geolocation","camera","microphone","clipboard-read","clipboard-write"].includes(value));
        if(sensitive.length)addConfig("sensitive-permissions","medium","Sensitive browser permissions requested","permissions.allow","The manifest allows sensitive permissions: "+sensitive.join(", ")+". Actual access still depends on browser prompts and policy.");
      }catch(_){}
    }
  }
  const findings=[...new Map(all.map(item=>[item.key,item])).values()].sort((a,b)=>rank(b.severity)-rank(a.severity)||a.path.localeCompare(b.path)||a.line-b.line);
  return {findings,remoteUrls:urls,scannedFiles:scanned,scannedChars:chars,skipped,complete:skipped.length===0};
}

async function readVfsText(path){
  const file=await fs.readFile(path);
  if(typeof file==="string")return file;
  if(file?.text)return file.text();
  if(file instanceof Uint8Array)return new TextDecoder().decode(file);
  if(file instanceof ArrayBuffer)return new TextDecoder().decode(file);
  return "";
}

export async function collectWorkspaceFiles(root,options={}){
  const files=[],maxFiles=options.maxFiles||MAX_FILES;
  async function walk(dir){
    if(files.length>=maxFiles)return;
    let entries;try{entries=fs.ls(dir)||[];}catch(_){return;}
    for(const entry of entries){
      if(files.length>=maxFiles)return;
      const path=dir.replace(/\/$/,"")+"/"+entry.name;
      if(entry.type==="dir")await walk(path);
      else if(TEXT_EXT.test(entry.name)){try{files.push({path,content:await readVfsText(path)});}catch(error){files.push({path,content:"",error:String(error.message||error)});}}
      else files.push({path,binary:true});
    }
  }
  await walk(root);return files;
}

function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;}
export function isGeneralWarningDismissed(){try{return localStorage.getItem(DISMISS_KEY)==="1";}catch(_){return false;}}
export function reviewFiles(files,options={}){return showReview(scanFiles(files),options);}
export function reviewSource(source,path,options={}){return reviewFiles([{path,content:source}],options);}
export function isReviewableFile(path, mode) {
  if (["html","html-window","js","python","py","lua","c","cpp","rust","go","react","jsx","tsx","n3-site","n3site","kaboom","phaser","pixi","three","matter","p5","game","blob-open"].includes(String(mode || "").toLowerCase())) return true;
  return /\.(?:html?|svg|js|mjs|cjs|jsx|ts|tsx|py|pyw|sh|bash|zsh|bat|cmd|ps1|css|wasm|lua|rb|php|java|c|cc|cpp|h|hpp|rs|go|sql|scm)$/i.test(String(path || ""));
}
export async function reviewWorkspace(root,options={}){return reviewFiles(await collectWorkspaceFiles(root,options),options);}

export async function reviewVfsFile(path, source, options = {}) {
  const files = [{ path, content: String(source ?? "") }];
  const base = String(path).slice(0, String(path).lastIndexOf("/") + 1);
  const sourceText = String(source ?? "");
  const refs = [
    ...[...sourceText.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/ig)].map(match => match[1]),
    ...[...sourceText.matchAll(/(?:import|export)\s+(?:[^'"]+?\s+from\s*)?["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)/ig)].map(match => match[1] || match[2]),
    ...[...sourceText.matchAll(/@import\s+(?:url\()?["']([^"']+)["']/ig)].map(match => match[1])
  ].filter(value => value && !/^(?:[a-z]+:|\/\/|#|data:|blob:|javascript:)/i.test(value));
  const seen = new Set([path]);
  for (const ref of refs.slice(0, 80)) {
    const clean = ref.split(/[?#]/)[0];
    if (!clean) continue;
    const parts = (clean.startsWith("/") ? clean : base + clean).replace(/\\/g,"/").split("/");
    const normalized = [];
    for (const part of parts) {
      if (!part || part === ".") continue;
      if (part === "..") normalized.pop(); else normalized.push(part);
    }
    const candidate = "/" + normalized.join("/");
    if (seen.has(candidate) || !TEXT_EXT.test(candidate) || !fs.exists(candidate)) continue;
    try { files.push({ path: candidate, content: await readVfsText(candidate) }); } catch (_) {}
  }
  return reviewFiles(files, options);
}


function showReview(report,options={}){
  const dismissed=isGeneralWarningDismissed();
  if(dismissed&&report.findings.length===0&&!options.force&&!options.notice)return Promise.resolve(true);
  return new Promise(resolve=>{
    document.getElementById("n3xn-security-review")?.remove();
    const overlay=el("div","n3xn-security-overlay");overlay.id="n3xn-security-review";
    const panel=el("section","n3xn-security-panel");panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");panel.setAttribute("aria-labelledby","n3xn-security-title");
    const header=el("header","n3xn-security-header"),title=el("h2","","N3XN Security Review");title.id="n3xn-security-title";
    header.append(title,el("span","n3xn-security-subtitle",options.title||"Before running untrusted code"));
    const intro=el("p","n3xn-security-intro","Code can run from almost anywhere. Any code with network access may contact a server and reveal your public IP address, request timing, and connection metadata. This can happen through JavaScript, HTML resources, Python, WebAssembly, and other runtimes—not only HTTP/HTTPS WorkSpaces. This review only reads stored text; it does not execute, rewrite, or repair your files.");
    const risks=el("ul","n3xn-security-risks");
    [
      "IP collection, tracking, browser fingerprinting, analytics, remote requests, and data exfiltration.",
      "Access to data the running app can reach, including its own decrypted workspace files and permissions you grant.",
      "Unsafe commands or code that may alter or delete data when the runtime exposes those capabilities.",
      "Credential, cookie, clipboard, location, camera, microphone, or notification access where browser permissions allow it.",
      "Malicious browser extensions may inspect or modify pages they can access. N3XN cannot reliably detect or block them.",
      "VFS encryption protects stored data at rest; it cannot make actively running code or a compromised shell completely safe."
    ].forEach(value=>risks.append(el("li","",value)));
    const high=report.findings.some(f=>f.severity==="high"),medium=report.findings.some(f=>f.severity==="medium");
    const notice=options.notice?el("p","n3xn-security-notice",options.notice):null;
    const summary=el("div","n3xn-security-summary",report.findings.length?report.findings.length+" potential indicator(s) found across "+report.scannedFiles+" scanned file(s).":"No known indicators found in scanned text. This does NOT mean the code is safe.");
    summary.dataset.level=high?"high":medium?"medium":"info";
    const results=el("div","n3xn-security-findings");
    if(report.findings.length){
      for(const finding of report.findings.slice(0,150)){
        const item=el("article","n3xn-security-finding"),top=el("div","n3xn-security-finding-top");
        const badge=el("span","n3xn-security-badge",finding.severity.toUpperCase());badge.dataset.level=finding.severity;top.append(el("strong","",finding.title),badge);
        item.append(top,el("code","n3xn-security-location",finding.path+":"+finding.line),el("p","",finding.explanation),el("code","n3xn-security-sample",finding.sample));results.append(item);
      }
      if(report.findings.length>150)results.append(el("p","","Showing 150 of "+report.findings.length+" indicators."));
    }else results.append(el("p","n3xn-security-empty","The scanner cannot inspect runtime behavior, hidden binary payloads, remote code after download, or every possible obfuscation."));
    if(report.remoteUrls.length){
      const details=el("details","n3xn-security-urls");details.append(el("summary","","Remote URLs referenced ("+report.remoteUrls.length+")"));
      for(const item of report.remoteUrls.slice(0,100))details.append(el("div","n3xn-security-url",item.path+":"+item.line+" · "+item.url));results.append(details);
    }
    if(!report.complete)results.append(el("p","n3xn-security-limit","Scan was partial. Skipped: "+report.skipped.slice(0,12).join(", ")));
    const rememberRow=el("label","n3xn-security-remember"),remember=document.createElement("input");remember.type="checkbox";rememberRow.append(remember,el("span","","Don't show the general warning again"));
    const footer=el("footer","n3xn-security-actions"),cancel=el("button","n3xn-security-cancel","Cancel"),once=el("button","n3xn-security-continue","Continue once"),always=el("button","n3xn-security-remember-button","Continue & don't show again");
    footer.append(cancel,once,always);panel.append(header);if(!dismissed)panel.append(intro);if(notice)panel.append(notice);if(!dismissed)panel.append(risks);panel.append(summary,results,rememberRow,footer);overlay.append(panel);document.body.append(overlay);
    const finish=accepted=>{if(accepted&&(remember.checked||accepted==="remember")){try{localStorage.setItem(DISMISS_KEY,"1");}catch(_){}}overlay.remove();resolve(!!accepted);};
    cancel.addEventListener("click",()=>finish(false));once.addEventListener("click",()=>finish(true));always.addEventListener("click",()=>finish("remember"));
    overlay.addEventListener("click",event=>{if(event.target===overlay)finish(false);});cancel.focus();
  });
}
