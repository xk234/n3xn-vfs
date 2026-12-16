import{encodeCodec,decodeCodec,inspectText,bytesToBase64,base64ToBytes}from"./codecs.js";import{xorEncode,xorDecode,caesar,rot47,atbash,vigenere,railFence,byteShift,byteShiftDecode,byteShuffle,byteShuffleDecode,glyphEncode,glyphDecode}from"./ciphers.js";import{aesEncrypt,aesDecrypt,aesEncryptBytes,aesDecryptBytes,sha256,hmacSha256,generateSecret,d3xxEncryptText,d3xxDecryptText,d3xxEncryptBytes,d3xxDecryptBytes,d3xxEncryptFileBundle}from"./crypto.js";
const $=id=>document.getElementById(id),algorithm=$("algorithm"),direction=$("direction"),key=$("key"),parameter=$("parameter"),input=$("input"),output=$("output"),message=$("message"),coverLength=$("cover-length"),codecNames=new Set(["base64","hex","binary","url","ascii","unicode"]);
function setMessage(text,error=false){message.textContent=text;message.classList.toggle("error",error);}
function syncControls(){const a=algorithm.value,needsKey=["aes","hmac","xor","vigenere","d3xx-cipher"].includes(a);$("key-wrap").style.display=needsKey?"block":"none";$("param-wrap").style.display=["caesar","railfence","byte-shift","byte-shuffle"].includes(a)?"block":"none";$("key-wrap").firstChild.textContent=a==="d3xx-cipher"?"OPTIONAL PASSPHRASE · BUILT-IN DEFAULT IF EMPTY":a==="aes"?"PASSPHRASE":a==="hmac"?"HMAC SECRET KEY":"KEY / SEED";direction.disabled=a==="sha256"||a==="hmac";if(direction.disabled)direction.value="encode";parameter.value=a==="railfence"?"3":a==="byte-shuffle"?"1337":"13";}
async function execute(){const text=input.value,dec=direction.value==="decode",a=algorithm.value;setMessage("Processing locally…");$("run").disabled=true;try{let result;if(a==="d3xx-cipher")result=dec?(await d3xxDecryptText(text,key.value)).text:await d3xxEncryptText(text,key.value,{coverLength:coverLength?.value==="auto"?undefined:Number(coverLength?.value)});else if(a==="aes")result=dec?await aesDecrypt(text,key.value):await aesEncrypt(text,key.value);else if(a==="sha256")result=await sha256(text);else if(a==="hmac")result=await hmacSha256(text,key.value);else if(a==="xor")result=dec?xorDecode(text,key.value):xorEncode(text,key.value);else if(a==="byte-shift")result=dec?byteShiftDecode(text,parameter.value):byteShift(text,parameter.value);else if(a==="byte-reverse"){if(dec){const raw=text.replace(/^REV1:/,""),bytes=base64ToBytes(raw);bytes.reverse();result=new TextDecoder().decode(bytes);}else{const bytes=new TextEncoder().encode(text);bytes.reverse();result="REV1:"+bytesToBase64(bytes);}}else if(a==="byte-shuffle")result=dec?byteShuffleDecode(text,parameter.value):byteShuffle(text,parameter.value);else if(a==="glyph")result=dec?glyphDecode(text):glyphEncode(text);else if(a==="caesar")result=caesar(text,parameter.value,dec);else if(a==="rot47")result=rot47(text);else if(a==="vigenere")result=vigenere(text,key.value,dec);else if(a==="atbash")result=atbash(text);else if(a==="railfence")result=railFence(text,parameter.value,dec);else if(codecNames.has(a))result=dec?decodeCodec(a,text):encodeCodec(a,text);else throw new Error("Unsupported algorithm.");output.value=result;$("output-count").textContent=result.length+" chars";setMessage(a==="d3xx-cipher"?(dec?"D3XX authenticated packet restored.":"D3XX Cipher sealed · AES-256-GCM · {{# ... #}} cover"):a==="sha256"?"SHA-256 digest generated.":a==="hmac"?"HMAC signature generated.":"Transform complete · local processing only.");}catch(e){setMessage(e?.message||String(e),true);}finally{$("run").disabled=false;}}
function inspect(){const info=inspectText(input.value);$("byte-length").textContent=info.bytes.length;$("codepoint-length").textContent=info.codepoints;$("hex-view").textContent=info.hex;$("glyph-view").textContent=info.glyph||"—";$("input-count").textContent=input.value.length+" chars";}
algorithm.addEventListener("change",syncControls);input.addEventListener("input",inspect);$("run").addEventListener("click",execute);$("generate-key").addEventListener("click",()=>{key.value=generateSecret(32);setMessage("Generated 256-bit random key material. Store it securely.");});$("swap").addEventListener("click",()=>{input.value=output.value;output.value="";inspect();$("output-count").textContent="0 chars";setMessage("Output moved to input.");});$("copy").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(output.value);setMessage("Output copied.");}catch{output.focus();output.select();setMessage("Clipboard permission unavailable — output selected for manual copy.");}});$("clear").addEventListener("click",()=>{input.value="";output.value="";$("output-count").textContent="0 chars";inspect();setMessage("Buffers cleared.");});input.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key==="Enter")execute();});syncControls();inspect();if("serviceWorker"in navigator)navigator.serviceWorker.ready.then(()=>$("offline-status").innerHTML="<i></i> OFFLINE CACHE ACTIVE").catch(()=>{});
function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name||"download.bin";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}
$("encrypt-file").addEventListener("click",async()=>{const file=$("file-input").files?.[0];if(!file){setMessage("Choose a file first.",true);return;}algorithm.value="d3xx-cipher";syncControls();setMessage("D3XX Cipher · adaptive GZIP then authenticated encryption…");$("encrypt-file").disabled=true;try{const bytes=new Uint8Array(await file.arrayBuffer()),payload=await d3xxEncryptBytes(bytes,key.value,{kind:"file",filename:file.name,mime:file.type||"application/octet-stream",lastModified:file.lastModified,size:file.size},{coverLength:coverLength?.value==="auto"?undefined:Number(coverLength?.value)});if(payload.length<1000000){output.value=payload;$("output-count").textContent=payload.length+" chars";}else{output.value="";$("output-count").textContent="Large file payload";}downloadBlob(new Blob([payload],{type:"text/plain;charset=utf-8"}),file.name+".d3xx");setMessage("D3XX encrypted "+file.name+" · "+bytes.length+" bytes · adaptive GZIP · downloaded as .d3xx.");}catch(e){setMessage(e?.message||String(e),true);}finally{$("encrypt-file").disabled=false;}});
$("decrypt-file").addEventListener("click",async()=>{const file=$("file-input").files?.[0];if(!file){setMessage("Choose a .d3xx file first.",true);return;}algorithm.value="d3xx-cipher";syncControls();setMessage("Extracting and authenticating D3XX hidden payload…");$("decrypt-file").disabled=true;try{const payload=await file.text(),result=await d3xxDecryptBytes(payload,key.value),name=result.metadata.filename||"decrypted.bin",mime=result.metadata.mime||"application/octet-stream";downloadBlob(new Blob([result.bytes],{type:mime}),name);setMessage("D3XX authenticated · "+name+" · "+result.bytes.length+" bytes restored.");}catch(e){setMessage(e?.message||String(e),true);}finally{$("decrypt-file").disabled=false;}});

const batchFiles=$("batch-files"),batchFolder=$("batch-folder"),batchEncrypt=$("batch-encrypt"),batchSelection=$("batch-selection"),batchProgress=$("batch-progress-bar"),batchProgressText=$("batch-progress-text");
let selectedBatchFiles=[];
function batchBytes(n){if(n<1024)return n+" B";if(n<1048576)return(n/1024).toFixed(1)+" KB";if(n<1073741824)return(n/1048576).toFixed(2)+" MB";return(n/1073741824).toFixed(2)+" GB";}
function setBatchFiles(list){
 selectedBatchFiles=Array.from(list||[]);
 const count=selectedBatchFiles.length,total=selectedBatchFiles.reduce((sum,file)=>sum+file.size,0);
 batchSelection.textContent=count?count+" FILE"+(count===1?"":"S")+" SELECTED · "+batchBytes(total)+" TOTAL · "+(selectedBatchFiles[0].webkitRelativePath?.split("/")[0]||"MULTI-FILE SELECTION"):"No files selected. Choose individual files or a folder.";
 batchEncrypt.disabled=!count;
 batchProgress.style.width="0%";
 batchProgress.parentElement.setAttribute("aria-valuenow","0");
 batchProgressText.textContent=count?"READY · "+count+" ENTRIES QUEUED":"READY · CHUNKED LOCAL PROCESSING";
}
$("batch-pick-files").addEventListener("click",()=>batchFiles.click());
$("batch-pick-folder").addEventListener("click",()=>batchFolder.click());
batchFiles.addEventListener("change",()=>setBatchFiles(batchFiles.files));
batchFolder.addEventListener("change",()=>setBatchFiles(batchFolder.files));
batchEncrypt.addEventListener("click",async()=>{
 if(!selectedBatchFiles.length)return;
 const files=selectedBatchFiles.slice(),total=files.reduce((sum,file)=>sum+file.size,0);
 const controls=[$("batch-pick-files"),$("batch-pick-folder"),batchEncrypt,$("encrypt-file"),$("decrypt-file")];
 controls.forEach(button=>{if(button)button.disabled=true;});
 algorithm.value="d3xx-cipher";syncControls();
 batchProgress.style.width="0%";batchProgress.parentElement.setAttribute("aria-valuenow","0");
 batchProgressText.textContent="INITIALIZING · "+files.length+" FILES · "+batchBytes(total);
 setMessage("File Mode started · processing one file in small authenticated chunks…");
 try{
  const result=await d3xxEncryptFileBundle(files,key.value,{coverLength:coverLength?.value==="auto"?undefined:Number(coverLength?.value)},progress=>{
   const pct=Number(progress.percent)||0;
   batchProgress.style.width=pct.toFixed(2)+"%";
   batchProgress.parentElement.setAttribute("aria-valuenow",String(Math.round(pct)));
   const label=progress.phase==="file-complete"?"FILE SEALED":"ENCRYPTING";
   batchProgressText.textContent=label+" · "+(progress.fileIndex+1)+"/"+progress.fileCount+" · "+progress.fileName+" · "+batchBytes(progress.bytesDone)+"/"+batchBytes(progress.totalBytes)+" · "+pct.toFixed(1)+"%";
   setMessage("D3XX File Mode · "+(progress.fileIndex+1)+"/"+progress.fileCount+" · "+progress.fileName);
  });
  const firstPath=files[0].webkitRelativePath||"";
  const folderName=firstPath.includes("/")?firstPath.split("/")[0]:"D3XX-files";
  const safeName=folderName.replace(/[^a-z0-9._-]+/gi,"-").replace(/^[-.]+|[-.]+$/g,"")||"D3XX-files";
  downloadBlob(result.blob,safeName+".D3XX");
  batchProgress.style.width="100%";batchProgress.parentElement.setAttribute("aria-valuenow","100");
  batchProgressText.textContent="COMPLETE · "+result.fileCount+" FILES · "+batchBytes(result.totalBytes)+" · EXPORTED";
  setMessage("D3XX bundle exported · "+result.fileCount+" files · "+batchBytes(result.totalBytes)+" source data · all entries encrypted locally.");
 }catch(error){
  batchProgressText.textContent="FAILED · "+(error?.message||String(error));
  setMessage(error?.message||String(error),true);
 }finally{
  controls.forEach(button=>{if(button)button.disabled=false;});
  batchEncrypt.disabled=!selectedBatchFiles.length;
 }
});
