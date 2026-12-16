(() => {
  if (window.__n3xnBootOverlay) return;
  const state = { progress: 0, stage: "INITIALIZING", detail: "Preparing local runtime…", cpu: 0, history: Array(48).fill(0), done: false };
  window.__n3xnBootState = state;
  const root = document.createElement("section");
  root.id = "n3xn-boot-overlay";
  root.setAttribute("role","status");
  root.setAttribute("aria-live","polite");
  root.innerHTML = '<canvas class="n3xn-matrix" aria-hidden="true"></canvas><div class="n3xn-boot-scan"></div><div class="n3xn-boot-shell"><header><span class="n3xn-boot-mark">N3XN<span>_</span></span><span class="n3xn-boot-version">LOCAL SYSTEM / SECURE BOOT</span></header><div class="n3xn-boot-center"><div class="n3xn-boot-kicker">VIRTUAL FILESYSTEM · INITIALIZATION</div><h1>Entering <em>n3xn</em> VFS</h1><p class="n3xn-boot-detail">Preparing local runtime…</p><div class="n3xn-boot-track"><div class="n3xn-boot-fill"></div><i></i></div><div class="n3xn-boot-metrics"><span class="n3xn-boot-percent">0%</span><span class="n3xn-boot-stage">INITIALIZING</span></div><div class="n3xn-boot-terminal"><div><b>SYS</b> <span class="n3xn-boot-log">Establishing local environment</span></div><div><b>SW</b> <span class="n3xn-boot-sw">Waiting for service worker</span></div><div><b>VFS</b> <span class="n3xn-boot-vfs">Encrypted storage pending</span></div></div><div class="n3xn-boot-cpu"><div class="n3xn-boot-cpu-head"><span>CPU ACTIVITY / EVENT-LOOP LOAD</span><strong class="n3xn-boot-cpu-value">0%</strong></div><canvas class="n3xn-cpu-chart" aria-label="Estimated CPU activity graph"></canvas><small>LIVE MAIN-THREAD PRESSURE · ESTIMATED FROM EVENT-LOOP LATENCY</small></div></div><footer><span>CRT PHOSPHOR // LOCAL-FIRST</span><span class="n3xn-boot-footer">DO NOT CLOSE THIS WINDOW</span></footer></div>';
  const css = document.createElement("link"); css.rel="stylesheet"; css.href="/css/boot-loader.css"; document.head.appendChild(css);
  (document.body || document.documentElement).appendChild(root);
  window.__n3xnBootOverlay = root;
  const $ = s => root.querySelector(s);
  const matrix = $(".n3xn-matrix"), mctx = matrix.getContext("2d");
  const chart = $(".n3xn-cpu-chart"), cctx = chart.getContext("2d");
  let columns=[], lastFrame=0, lastSample=performance.now(), sampleTimer=performance.now(), frame=0;
  const glyphs="アカサタナハマヤラワ012345789ABCDEFGHIJKLMNOPQRSTUVWXYZ#$%&*+-<>/";
  function resize(){
    const w=root.clientWidth,h=root.clientHeight,dpr=Math.min(devicePixelRatio||1,1.25);
    matrix.width=Math.floor(w*dpr);matrix.height=Math.floor(h*dpr);mctx.setTransform(dpr,0,0,dpr,0,0);
    columns=Array(Math.ceil(w/17)).fill(0).map(()=>Math.random()*-h/16);
    chart.width=Math.max(240,Math.floor(chart.clientWidth*dpr));chart.height=Math.floor(72*dpr);cctx.setTransform(dpr,0,0,dpr,0,0);
  }
  const ro=new ResizeObserver(resize);ro.observe(root);resize();
  function draw(now){
    if(state.done) return;
    if(now-lastFrame>45){
      lastFrame=now;frame++;
      const w=root.clientWidth,h=root.clientHeight;
      mctx.fillStyle="rgba(0,0,0,.10)";mctx.fillRect(0,0,w,h);
      mctx.font="12px monospace";
      for(let i=0;i<columns.length;i++){
        const y=columns[i]*16, ch=glyphs[(Math.random()*glyphs.length)|0];
        mctx.fillStyle=Math.random()>.985?"#d7ffe4":"rgba(42,255,120,"+(0.18+Math.random()*.48)+")";
        mctx.fillText(ch,i*17,y);
        if(y>h&&Math.random()>.975)columns[i]=0;else columns[i]+=.55+Math.random()*.75;
      }
      drawChart();
    }
    requestAnimationFrame(draw);
  }
  function drawChart(){
    const w=chart.clientWidth,h=72,values=state.history;
    cctx.clearRect(0,0,w,h);cctx.strokeStyle="rgba(60,255,130,.12)";cctx.lineWidth=1;
    for(let y=12;y<h;y+=18){cctx.beginPath();cctx.moveTo(0,y);cctx.lineTo(w,y);cctx.stroke();}
    cctx.beginPath();values.forEach((v,i)=>{const x=i/(values.length-1)*w,y=h-5-(v/100)*(h-12);i?cctx.lineTo(x,y):cctx.moveTo(x,y);});
    cctx.strokeStyle="#4dff91";cctx.lineWidth=1.7;cctx.shadowColor="#2aff83";cctx.shadowBlur=8;cctx.stroke();cctx.shadowBlur=0;
    cctx.lineTo(w,h);cctx.lineTo(0,h);cctx.closePath();cctx.fillStyle="rgba(28,255,112,.10)";cctx.fill();
  }
  let lag=0;
  function sample(){
    const now=performance.now(),expected=sampleTimer+250,delay=Math.max(0,now-expected);
    lag=lag*.62+Math.min(100,delay*2.8)*.38;
    state.cpu=Math.round(lag);
    state.history.push(state.cpu);state.history.shift();
    $(".n3xn-boot-cpu-value").textContent=state.cpu+"%";
    sampleTimer=now;setTimeout(sample,250);
  }
  sample();requestAnimationFrame(draw);
  function setProgress(p,stage,detail){
    state.progress=Math.max(state.progress,Math.min(100,Math.round(p)));
    if(stage)state.stage=stage;if(detail)state.detail=detail;
    $(".n3xn-boot-fill").style.width=state.progress+"%";
    $(".n3xn-boot-percent").textContent=state.progress+"%";
    $(".n3xn-boot-stage").textContent=state.stage;
    $(".n3xn-boot-detail").textContent=state.detail;
    $(".n3xn-boot-log").textContent=state.detail;
  }
  navigator.serviceWorker?.addEventListener("message",e=>{
    const d=e.data||{};
    if(d.type==="N3XN_BOOT_PROGRESS"){
      setProgress(d.progress||0,d.stage,d.detail);
      $(".n3xn-boot-sw").textContent=(d.completed||0)+"/"+(d.total||0)+" tasks · "+(d.stage||"WORKING");
    }
    if(d.type==="N3XN_BOOT_COMPLETE")finish();
  });
  let resolveBoot;
  window.__n3xnBootReady=new Promise(resolve=>{resolveBoot=resolve;});
  function finish(){
    if(state.done)return;state.done=true;
    try{resolveBoot(true);}catch(_){}
    setProgress(100,"SYSTEM READY","Local runtime initialized. Welcome back.");
    $(".n3xn-boot-sw").textContent="Service worker active";
    $(".n3xn-boot-vfs").textContent="Encrypted storage ready";
    $(".n3xn-boot-footer").textContent="SYSTEM ONLINE";
    root.classList.add("n3xn-boot-exit");
    setTimeout(()=>{root.remove();window.__n3xnBootOverlay=null;},650);
  }
  window.__n3xnBootFinish=finish;
  window.__n3xnBootSetProgress=setProgress;
  window.__n3xnResolveBoot=resolveBoot;
  // A worker already installed from a previous visit reports its persisted state.
  const ask=async()=>{
    try{
      const reg=await navigator.serviceWorker?.ready;
      const worker=navigator.serviceWorker.controller||reg?.active;
      if(!worker){setProgress(8,"NO SERVICE WORKER","Continuing with browser-managed startup.");finish();return;}
      worker.postMessage({type:"N3XN_BOOT_STATUS"});
      const fallback=setTimeout(()=>{if(!state.done){setProgress(12,"SERVICE WORKER","Waiting for the local runtime…");}},9000);
      window.addEventListener("n3xn-boot-timeout",()=>clearTimeout(fallback),{once:true});
    }catch(_){finish();}
  };
  window.addEventListener("load",()=>{ask();},{once:true});
  if(document.readyState==="complete")ask();
  const oldFinish=window.__n3xnBootFinish;

})();