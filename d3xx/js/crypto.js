import{toBytes,fromBytes,bytesToBase64,base64ToBytes,bytesToHex}from"./codecs.js";const subtle=()=>{if(!globalThis.crypto?.subtle)throw new Error("Web Crypto is unavailable. Open D3xX over HTTPS or localhost.");return crypto.subtle;};function randomBytes(n){const b=new Uint8Array(n);crypto.getRandomValues(b);return b;}
async function derive(pass,salt,usages){const material=await subtle().importKey("raw",toBytes(pass),"PBKDF2",false,["deriveKey"]);return subtle().deriveKey({name:"PBKDF2",salt,iterations:250000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,usages);}
export async function aesEncrypt(plain,pass){if(!String(pass))throw new Error("AES-GCM needs a passphrase.");const salt=randomBytes(16),iv=randomBytes(12),key=await derive(pass,salt,["encrypt"]),cipher=new Uint8Array(await subtle().encrypt({name:"AES-GCM",iv,tagLength:128},key,toBytes(plain))),packed=new Uint8Array(salt.length+iv.length+cipher.length);packed.set(salt);packed.set(iv,16);packed.set(cipher,28);return"D3XX1:"+bytesToBase64(packed);}
export async function aesDecrypt(payload,pass){if(!String(pass))throw new Error("AES-GCM needs the original passphrase.");const raw=String(payload).startsWith("D3XX1:")?String(payload).slice(6):String(payload),packed=base64ToBytes(raw);if(packed.length<45)throw new Error("Not a valid D3XX1 AES-GCM payload.");const salt=packed.slice(0,16),iv=packed.slice(16,28),cipher=packed.slice(28),key=await derive(pass,salt,["decrypt"]),plain=await subtle().decrypt({name:"AES-GCM",iv,tagLength:128},key,cipher);return fromBytes(new Uint8Array(plain));}
export async function sha256(text){return bytesToHex(new Uint8Array(await subtle().digest("SHA-256",toBytes(text))));}
export async function hmacSha256(text,keyText){if(!String(keyText))throw new Error("HMAC needs a secret key.");const key=await subtle().importKey("raw",toBytes(keyText),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return bytesToHex(new Uint8Array(await subtle().sign("HMAC",key,toBytes(text))));}
export function generateSecret(bytes=32){return bytesToHex(randomBytes(bytes));}
export async function aesEncryptBytes(inputBytes,pass,metadata={}){if(!String(pass))throw new Error("AES-GCM needs a passphrase.");const meta=toBytes(JSON.stringify(metadata||{})),plain=new Uint8Array(4+meta.length+inputBytes.length);new DataView(plain.buffer).setUint32(0,meta.length,false);plain.set(meta,4);plain.set(inputBytes,4+meta.length);const salt=randomBytes(16),iv=randomBytes(12),key=await derive(pass,salt,["encrypt"]),cipher=new Uint8Array(await subtle().encrypt({name:"AES-GCM",iv,tagLength:128},key,plain)),packed=new Uint8Array(28+cipher.length);packed.set(salt);packed.set(iv,16);packed.set(cipher,28);return"D3XX2:"+bytesToBase64(packed);}
export async function aesDecryptBytes(payload,pass){if(!String(pass))throw new Error("AES-GCM needs the original passphrase.");const raw=String(payload).startsWith("D3XX2:")?String(payload).slice(6):String(payload),packed=base64ToBytes(raw);if(packed.length<49)throw new Error("Not a valid D3XX2 encrypted file.");const salt=packed.slice(0,16),iv=packed.slice(16,28),cipher=packed.slice(28),key=await derive(pass,salt,["decrypt"]),plain=new Uint8Array(await subtle().decrypt({name:"AES-GCM",iv,tagLength:128},key,cipher));if(plain.length<4)throw new Error("Encrypted file metadata is missing.");const metaLength=new DataView(plain.buffer,plain.byteOffset,plain.byteLength).getUint32(0,false);if(metaLength>plain.length-4)throw new Error("Encrypted file metadata is invalid.");let metadata={};try{metadata=JSON.parse(fromBytes(plain.slice(4,4+metaLength)));}catch(_){throw new Error("Encrypted file metadata could not be decoded.");}return{bytes:plain.slice(4+metaLength),metadata};}

const D3XX_BUILTIN_PASSWORD="n3xn::D3XX::built-in::cipher::v1::xF0e-7a9+";
const D3XX_ZWS=["\u200B","\u200C","\u200D","\u2060","\u2063"];
const D3XX_ALPHABET="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+::_-";
const D3XX_MAX_RESTORE=536870912;
function d3xxRand(n){return new DataView(randomBytes(4).buffer).getUint32(0,false)%n;}
function d3xxChar(){return D3XX_ALPHABET[d3xxRand(D3XX_ALPHABET.length)];}
function d3xxCover(length){const n=Number.isInteger(length)?Math.max(3,Math.min(9,length)):4+d3xxRand(4);let id="";for(let i=0;i<n;i++)id+=d3xxChar();return id;}
function d3xxToQ(bytes){let s="";for(const b of bytes){s+=D3XX_ZWS[Math.floor(b/125)]+D3XX_ZWS[Math.floor(b%125/25)]+D3XX_ZWS[Math.floor(b%25/5)]+D3XX_ZWS[b%5];}return s;}
function d3xxFromQ(s){const d=[];for(const c of s){const n=D3XX_ZWS.indexOf(c);if(n>=0)d.push(n);}if(!d.length||d.length%4)throw Error("D3XX invisible payload is incomplete or was stripped.");const out=new Uint8Array(d.length/4);for(let i=0,j=0;i<d.length;i+=4,j++){const n=d[i]*125+d[i+1]*25+d[i+2]*5+d[i+3];if(n>255)throw Error("D3XX payload is corrupted.");out[j]=n;}return out;}
function d3xxWrap(hidden,coverLength){let out="",i=0,k=0;const id=d3xxCover(coverLength),f=["xF0e","0x_f","f:0e",";x_0","+e;f","0x7f","x;f0","_e+0","f0:x",";0x_"];out+=id+";";while(i<hidden.length){const n=Math.min(hidden.length-i,2+d3xxRand(5));out+=hidden.slice(i,i+n);i+=n;out+=f[d3xxRand(f.length)]+d3xxChar();k++;}return "{{#"+out+"#}}";}
async function d3xxStream(bytes,kind){const C=kind==="gzip"?globalThis.CompressionStream:globalThis.DecompressionStream;if(!C)throw Error(kind+" stream is unsupported.");return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new C(kind))).arrayBuffer());}
async function d3xxCompress(bytes){try{const z=await d3xxStream(bytes,"gzip");return z.length<bytes.length?{bytes:z,compressed:true}:{bytes,compressed:false};}catch(e){if(/unsupported/i.test(e.message))return{bytes,compressed:false};throw e;}}
function d3xxHeader(flags,size,id,salt,iv){const h=new Uint8Array(50);h.set([68,51,88,51,1,flags]);new DataView(h.buffer).setUint32(6,size,false);h.set(id,10);h.set(salt,22);h.set(iv,38);return h;}
function d3xxPass(p){return String(p||"")||D3XX_BUILTIN_PASSWORD;}
export async function d3xxEncryptBytes(input,password="",metadata={},options={}){const src=input instanceof Uint8Array?input:new Uint8Array(input);if(src.length>D3XX_MAX_RESTORE)throw Error("D3XX currently supports inputs up to 512 MiB per packet.");const packed=await d3xxCompress(src),meta=toBytes(JSON.stringify(metadata||{})),plain=new Uint8Array(4+meta.length+packed.bytes.length);new DataView(plain.buffer).setUint32(0,meta.length,false);plain.set(meta,4);plain.set(packed.bytes,4+meta.length);const salt=randomBytes(16),iv=randomBytes(12),id=randomBytes(12),header=d3xxHeader(packed.compressed?1:0,src.length,id,salt,iv),key=await derive(d3xxPass(password),salt,["encrypt"]),cipher=new Uint8Array(await subtle().encrypt({name:"AES-GCM",iv,additionalData:header,tagLength:128},key,plain)),packet=new Uint8Array(50+cipher.length);packet.set(header);packet.set(cipher,50);return d3xxWrap(d3xxToQ(packet),options.coverLength);}
export async function d3xxDecryptBytes(cover,password=""){const s=String(cover).trim();if(!s.startsWith("{{#")||!s.endsWith("#}}"))throw Error("Expected D3XX {{# ... #}} framing.");const p=d3xxFromQ(s.slice(3,-3));if(p.length<66||p[0]!==68||p[1]!==51||p[2]!==88||p[3]!==51||p[4]!==1)throw Error("Unknown or damaged D3XX packet.");const flags=p[5];if(flags&~1)throw Error("Unsupported D3XX flags.");const header=p.slice(0,50),v=new DataView(p.buffer,p.byteOffset,p.byteLength),size=v.getUint32(6,false);if(size>D3XX_MAX_RESTORE)throw Error("Restore blocked: output exceeds the 512 MiB safety limit.");const salt=p.slice(22,38),iv=p.slice(38,50),key=await derive(d3xxPass(password),salt,["decrypt"]),plain=new Uint8Array(await subtle().decrypt({name:"AES-GCM",iv,additionalData:header,tagLength:128},key,p.slice(50)));if(plain.length<4)throw Error("D3XX metadata is missing.");const m=new DataView(plain.buffer,plain.byteOffset,plain.byteLength).getUint32(0,false);if(m>plain.length-4)throw Error("D3XX metadata length is invalid.");let metadata={};try{metadata=JSON.parse(fromBytes(plain.slice(4,4+m)));}catch(_){throw Error("D3XX metadata is invalid.");}let bytes=plain.slice(4+m);if(flags&1)bytes=await d3xxStream(bytes,"gunzip");if(bytes.length!==size)throw Error("D3XX decompressed size check failed.");return{bytes,metadata,compressed:!!(flags&1)};}
export async function d3xxEncryptText(s,password="",options={}){return d3xxEncryptBytes(toBytes(s),password,{kind:"text",encoding:"utf-8"},options);}
export async function d3xxDecryptText(s,password=""){const r=await d3xxDecryptBytes(s,password);return{...r,text:fromBytes(r.bytes)};}

const D3XX_BUNDLE_CHUNK_SIZE=2*1024*1024;
const d3xxYield=()=>new Promise(resolve=>setTimeout(resolve,0));
/**
 * Build one portable D3XX bundle without reading the whole selection into RAM.
 * Every file is read sequentially in 2 MiB slices; each slice is independently
 * compressed (only retained when smaller) and authenticated/encrypted.
 */
export async function d3xxEncryptFileBundle(fileList,password="",options={},onProgress=()=>{}){
 const files=Array.from(fileList||[]).filter(file=>file&&typeof file.slice==="function");
 if(!files.length)throw Error("Choose at least one file or folder first.");
 const totalBytes=files.reduce((sum,file)=>sum+(Number(file.size)||0),0);
 const parts=["D3XX-BUNDLE/1\n",'{"format":"D3XX-BUNDLE","version":1,"entries": ['];
 let completedBytes=0;
 for(let fileIndex=0;fileIndex<files.length;fileIndex++){
  const file=files[fileIndex],relativePath=String(file.webkitRelativePath||file.name||("file-"+fileIndex)).replace(/\\/g,"/").replace(/^\/+/, "");
  const pathPacket=await d3xxEncryptText(JSON.stringify({path:relativePath,name:file.name||relativePath.split("/").pop(),size:file.size,lastModified:file.lastModified||0,mime:file.type||"application/octet-stream"}),password,options);
  if(fileIndex)parts.push(",");
  parts.push("{\"path\":",JSON.stringify(pathPacket),",\"chunks\":[");
  const chunkCount=Math.max(1,Math.ceil(file.size/D3XX_BUNDLE_CHUNK_SIZE));
  for(let chunkIndex=0;chunkIndex<chunkCount;chunkIndex++){
   const start=chunkIndex*D3XX_BUNDLE_CHUNK_SIZE,end=Math.min(file.size,start+D3XX_BUNDLE_CHUNK_SIZE);
   const bytes=new Uint8Array(await file.slice(start,end).arrayBuffer());
   const packet=await d3xxEncryptBytes(bytes,password,{kind:"bundle-chunk",fileIndex,chunkIndex,chunkCount},{coverLength:options.coverLength});
   if(chunkIndex)parts.push(",");
   parts.push(JSON.stringify(packet));
   completedBytes+=bytes.length;
   onProgress({phase:"encrypting",fileIndex,fileCount:files.length,fileName:relativePath,chunkIndex:chunkIndex+1,chunkCount,bytesDone:completedBytes,totalBytes,percent:totalBytes?Math.min(100,completedBytes/totalBytes*100):((fileIndex+1)/files.length*100)});
   await d3xxYield();
  }
  parts.push("]}");
  onProgress({phase:"file-complete",fileIndex,fileCount:files.length,fileName:relativePath,bytesDone:completedBytes,totalBytes,percent:totalBytes?Math.min(100,completedBytes/totalBytes*100):((fileIndex+1)/files.length*100)});
  await d3xxYield();
 }
 parts.push("]}");
 const blob=new Blob(parts,{type:"application/vnd.n3xn.d3xx"});
 return{blob,fileCount:files.length,totalBytes};
}
