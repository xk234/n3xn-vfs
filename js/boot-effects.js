/* Byte-accurate visual streams for the n3xn startup screen. */
export function createBootEffects(canvas, onBytes=()=>{}){
 const ctx=canvas.getContext("2d");let width=0,height=0,dpr=1,columns=[],raf=0,last=0,active=true,streams=[],byteTotal=0,stage=0;
 const palette=["#286bff","#ff334f","#f2f4f8","#32d982"];
 const resize=()=>{const r=canvas.getBoundingClientRect();dpr=Math.min(devicePixelRatio||1,1.35);width=r.width;height=r.height;canvas.width=Math.max(1,Math.floor(width*dpr));canvas.height=Math.max(1,Math.floor(height*dpr));ctx.setTransform(dpr,0,0,dpr,0,0);columns=Array.from({length:Math.ceil(width/116)},(_,i)=>({x:i*116,y:Math.random()*-height,phase:i%4}));};const ro=new ResizeObserver(resize);ro.observe(canvas);resize();
 function push(record){if(!record||!Number.isFinite(Number(record.bytes))||Number(record.bytes)<=0)return;byteTotal+=Number(record.bytes);const hex="0x"+Math.floor(Number(record.bytes)).toString(16).toUpperCase();streams.push({text:hex+" B",path:String(record.resource||record.detail||"ASSET").split("/").slice(-2).join("/").slice(0,26),y:0,alpha:1,phase:stage%4,lane:streams.length%Math.max(1,columns.length)});if(streams.length>64)streams.splice(0,streams.length-64);onBytes(byteTotal,record);}
 function setStage(value){stage=Number(value)||0;}
 function draw(now){if(!active)return;if(now-last>32){last=now;ctx.fillStyle="rgba(0,0,0,.18)";ctx.fillRect(0,0,width,height);ctx.font="10px ui-monospace,monospace";
  const labels=["CORE SHELL","MONACO CORE","ERUDA / DEXX","SYSTEM READY"];
  for(const col of columns){const row=col.y;ctx.fillStyle=palette[stage%4]+"99";ctx.fillText(labels[stage]||"LOCAL STARTUP",col.x,row);ctx.fillStyle=palette[stage%4];ctx.fillText("BYTES "+byteTotal.toLocaleString(),col.x,row+14);ctx.fillStyle="#f2f4f8";ctx.fillText("STAGE "+(stage+1)+"/4",col.x,row+28);col.y+=1.1;if(col.y>height+48)col.y=-Math.random()*height*.6;}
  for(const s of streams){const x=Math.max(4,Math.min(width-100,s.lane*116));ctx.fillStyle=palette[s.phase];ctx.globalAlpha=s.alpha;ctx.fillText(s.text,x,s.y);ctx.globalAlpha=.65;ctx.fillText(s.path,x,s.y+13);ctx.globalAlpha=1;s.y+=1.5;s.alpha-=.0018;}streams=streams.filter(s=>s.alpha>0&&s.y<height+40);
 }raf=requestAnimationFrame(draw);}
 raf=requestAnimationFrame(draw);
 return{push,setStage,get bytes(){return byteTotal},destroy(){active=false;cancelAnimationFrame(raf);ro.disconnect();ctx.clearRect(0,0,width,height);}};
}
