/**
 * n3xn MC launch controller — slow countdown + options, then main()
 */
(function n3xnMcLaunch() {
  "use strict";

  var TOTAL_MS = 30000;
  var TICK_MS = 100;
  var remaining = TOTAL_MS;
  var paused = false;
  var launched = false;
  var timerId = null;

  var SERVERS = (window.__n3xnMc && window.__n3xnMc.PUBLIC_SERVERS) || [
    { name: "WebMC", addr: "wss://play.webmc.fun", motd: "WebMC Network", status: "online", players: "—" },
    { name: "TotalFreedom", addr: "wss://sus.shhnowisnottheti.me", motd: "All-op", status: "online", players: "—" },
    { name: "VanillaMC", addr: "wss://vanillamc.org", motd: "Survival", status: "online", players: "—" },
    { name: "xenaMC", addr: "wss://xena.wtf", motd: "CHAPTER 9", status: "online", players: "—" },
  ];

  function $(id) {
    return document.getElementById(id);
  }

  function setStatus(msg, kind) {
    var el = $("launchStatus");
    if (!el) return;
    el.textContent = msg;
    el.className = "status" + (kind ? " " + kind : "");
  }

  function applyRelayFromUi() {
    var custom = ($("optRelayCustom") && $("optRelayCustom").value.trim()) || "";
    var sel = ($("optRelay") && $("optRelay").value) || "wss://relay.shhnowisnottheti.me/";
    var primary = custom || sel;
    window.eaglercraftXOpts = window.eaglercraftXOpts || {};
    window.eaglercraftXOpts.container = "game_frame";
    window.eaglercraftXOpts.worldsDB = window.eaglercraftXOpts.worldsDB || "worlds-n3xn";
    var relays = [
      { addr: primary, comment: "n3xn primary", primary: true },
      { addr: "wss://relay.shhnowisnottheti.me/", comment: "Eagler Public (shh)", primary: false },
      { addr: "wss://relay.deev.is/", comment: "lax1dude #1", primary: false },
      { addr: "wss://relay.lax1dude.net/", comment: "lax1dude #2", primary: false },
    ];
    var seen = {};
    window.eaglercraftXOpts.relays = relays.filter(function (r) {
      if (seen[r.addr]) return false;
      seen[r.addr] = true;
      return true;
    });
  }

  function assetsUrl() {
    try {
      return new URL("assets.epw", location.href).href;
    } catch (e) {
      return "assets.epw";
    }
  }

  async function ensureAssetsUri() {
    var url = assetsUrl();
    window.eaglercraftXOpts = window.eaglercraftXOpts || {};
    var prefetch = $("optPrefetch") && $("optPrefetch").checked;

    if (!prefetch) {
      window.eaglercraftXOpts.assetsURI = url;
      return url;
    }

    setStatus("Prefetching EPW into Cache API…", "");
    try {
      var cache = await caches.open("n3xn-mc-epw-v1");
      var hit = await cache.match(url);
      var res = hit || (await fetch(url, { cache: "force-cache" }));
      if (!res || !res.ok) throw new Error("HTTP " + (res && res.status));
      if (!hit) await cache.put(url, res.clone());
      var buf = await res.arrayBuffer();
      if (buf.byteLength < 1024) throw new Error("EPW too small (" + buf.byteLength + " bytes)");
      var blob = new Blob([buf], { type: "application/octet-stream" });
      var obj = URL.createObjectURL(blob);
      window.eaglercraftXOpts.assetsURI = obj;
      setStatus("EPW ready (" + Math.round(buf.byteLength / 1048576) + " MB blob) · launching…", "ok");
      return obj;
    } catch (e) {
      console.warn("[n3xn-mc] prefetch failed, using URL", e);
      window.eaglercraftXOpts.assetsURI = url;
      setStatus("Prefetch failed — using direct URL. " + (e && e.message ? e.message : e), "err");
      return url;
    }
  }

  async function doLaunch() {
    if (launched) return;
    launched = true;
    if (timerId) clearInterval(timerId);
    ["btnLaunchNow", "btnPause", "btnReset"].forEach(function (id) {
      var b = $(id);
      if (b) b.disabled = true;
    });
    applyRelayFromUi();
    setStatus("Preparing assets…", "");
    try {
      await ensureAssetsUri();
    } catch (e) {
      setStatus("Asset error: " + e, "err");
      launched = false;
      return;
    }
    var screen = $("launch_countdown_screen");
    if (screen && screen.parentNode) screen.parentNode.removeChild(screen);
    document.body.style.backgroundColor = "black";
    document.body.style.overflow = "hidden";
    if (typeof window.main === "function") {
      setStatus("Preparing N3XN_Runtime client window…", "ok");
      // The popup must be opened synchronously in the Launch click gesture.
      // Its controller then loads the original Minecraft page as an unrestricted
      // Blob document, allowing the runtime Eruda injector to inspect the game.
      var runtimeTarget = null;
      if (window.parent === window && !window.__N3XN_RUNTIME_GAME_BOOT__) {
        try { runtimeTarget = window.open("about:blank#N3XN_Runtime", "_blank", "popup=yes,width=1280,height=820,resizable=yes"); } catch (_) {}
      }
      if (runtimeTarget) {
        try {
          var runtimeOptions = Object.assign({}, window.eaglercraftXOpts || {});
          var clone = document.documentElement.cloneNode(true);
          var head = clone.querySelector("head");
          if (head) {
            var base = document.createElement("base");
            base.href = new URL("./", location.href).href;
            head.insertBefore(base, head.firstChild);
          }
          clone.querySelector("#launch_countdown_screen")?.remove();
          clone.querySelector('script[src="launch.js"],script[src="./launch.js"]')?.remove();
          var boot = document.createElement("script");
          boot.textContent = `(function(opts){
            window.__N3XN_RUNTIME_GAME_BOOT__=true;
            window.eaglercraftXOpts=Object.assign(window.eaglercraftXOpts||{},opts);
            var started=performance.now(),resourceBytes=0,resourceCount=0,stream=[],lag=0,last=performance.now(),history=Array(64).fill(0),ready=false;
            var overlay=document.createElement("section");overlay.id="n3xn-mc-runtime-loader";
            overlay.innerHTML='<canvas class="rain"></canvas><div class="veil"></div><div class="shell"><header><img src="../assets/boot/n3xn-sigil.svg"><div><b>N3XN // EAGLYMC</b><small>WASM-GC CLIENT INITIALIZATION</small></div><span class="tag">RUNTIME BOOT</span></header><main><small class="kicker">CLIENT · ASSET PIPELINE · RUNTIME TELEMETRY</small><h1>INITIALIZING <em>MINECRAFT</em></h1><p class="stage">Preparing game runtime…</p><div class="track"><i></i></div><div class="meta"><b class="pct">08%</b><span class="bytes">0 bytes reported</span><span class="elapsed">0.0s</span></div><div class="telemetry"><div><span>RESOURCE TRANSFERS</span><b class="count">0</b></div><div><span>EVENT LOOP DELAY</span><b class="lag">0 ms</b></div><canvas class="graph"></canvas></div><div class="feed">WAITING FOR GAME CORE</div></main><footer>LOCAL CLIENT · N3XN_RUNTIME · ERUDA ENABLED</footer></div>';
            var style=document.createElement("style");style.textContent='#n3xn-mc-runtime-loader{position:fixed;inset:0;z-index:2147483647;background:#000;color:#f2f4f8;font:12px ui-monospace,Consolas,monospace;overflow:hidden;isolation:isolate}#n3xn-mc-runtime-loader *{box-sizing:border-box}#n3xn-mc-runtime-loader .rain{position:absolute;inset:0;width:100%;height:100%;opacity:.34}#n3xn-mc-runtime-loader .veil{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%,#101a2b99,#000 78%),repeating-linear-gradient(0deg,transparent 0 3px,#ffffff08 4px)}#n3xn-mc-runtime-loader .shell{position:relative;z-index:1;max-width:920px;min-height:100%;margin:auto;padding:clamp(18px,4vw,46px);display:flex;flex-direction:column;justify-content:space-between}#n3xn-mc-runtime-loader header,#n3xn-mc-runtime-loader footer{display:flex;align-items:center;gap:12px;color:#91a0b6;font-size:9px;letter-spacing:.13em}#n3xn-mc-runtime-loader header img{width:48px;height:48px;filter:drop-shadow(0 0 12px #286bff)}#n3xn-mc-runtime-loader header div{display:grid;gap:4px}#n3xn-mc-runtime-loader header b{color:white;font-size:13px}#n3xn-mc-runtime-loader header small{color:#8da5c7}#n3xn-mc-runtime-loader .tag{margin-left:auto;border:1px solid #ff334f88;padding:5px 8px;color:#ff6578}#n3xn-mc-runtime-loader main{width:min(650px,100%);margin:auto}#n3xn-mc-runtime-loader .kicker{color:#8da5c7;letter-spacing:.18em;font-size:9px}#n3xn-mc-runtime-loader h1{font-size:clamp(25px,5vw,42px);margin:12px 0 5px;text-shadow:0 0 18px #286bff55}#n3xn-mc-runtime-loader h1 em{font-style:normal;color:white;text-shadow:0 0 14px #fff,0 0 28px #ff334f}#n3xn-mc-runtime-loader .stage{color:#aab4c4;min-height:20px}#n3xn-mc-runtime-loader .track{height:15px;border:1px solid #39475e;background:#03060b;overflow:hidden}#n3xn-mc-runtime-loader .track i{display:block;width:8%;height:100%;background:linear-gradient(90deg,#286bff,#f2f4f8,#ff334f,#32d982);box-shadow:0 0 15px #286bff;transition:width .25s ease}#n3xn-mc-runtime-loader .meta{display:flex;justify-content:space-between;gap:8px;margin:8px 0 15px;color:#91a0b6;font-size:9px}#n3xn-mc-runtime-loader .pct{font-size:20px;color:white}#n3xn-mc-runtime-loader .telemetry{display:grid;grid-template-columns:1fr 1fr;gap:7px;padding:10px;border:1px solid #25364e;background:#050912}#n3xn-mc-runtime-loader .telemetry div{display:grid;gap:3px;color:#8294ad;font-size:8px;letter-spacing:.1em}#n3xn-mc-runtime-loader .telemetry b{font-size:16px;color:white}#n3xn-mc-runtime-loader .graph{grid-column:1/-1;width:100%;height:64px}#n3xn-mc-runtime-loader .feed{margin-top:10px;padding:9px;border-left:2px solid #32d982;background:#050912;color:#91a0b6;font-size:9px}#n3xn-mc-runtime-loader footer{border-top:1px solid #25364e;padding-top:10px}#n3xn-mc-runtime-loader.exit{opacity:0;filter:blur(4px);transition:opacity .6s,filter .6s;pointer-events:none}';
            (document.head||document.documentElement).appendChild(style);(document.body||document.documentElement).appendChild(overlay);
            var $=function(s){return overlay.querySelector(s);},rain=$(".rain"),rctx=rain.getContext("2d"),graph=$(".graph"),gctx=graph.getContext("2d"),columns=[],dpr=Math.min(devicePixelRatio||1,1.5);
            function resize(){rain.width=Math.floor(innerWidth*dpr);rain.height=Math.floor(innerHeight*dpr);rctx.setTransform(dpr,0,0,dpr,0,0);columns=Array(Math.max(1,Math.floor(innerWidth/16))).fill(0);graph.width=Math.floor(graph.clientWidth*dpr);graph.height=Math.floor(64*dpr);gctx.setTransform(dpr,0,0,dpr,0,0);}
            resize();addEventListener("resize",resize);
            function paintRain(){var w=innerWidth,h=innerHeight;rctx.fillStyle="rgba(0,0,0,.12)";rctx.fillRect(0,0,w,h);rctx.font="12px monospace";columns.forEach(function(y,x){var item=stream.length?stream[(x+y)%stream.length]:null;if(!item)return;var glyph=item.charAt((y/18|0)%item.length)||"0";rctx.fillStyle=(x%7===0)?"#ff5268":(x%5===0)?"#6ba6ff":"#32d982";rctx.fillText(glyph,x*16,y);columns[x]=y>h+Math.random()*180?-Math.random()*220:y+18;});requestAnimationFrame(paintRain);}
            // Rain glyphs are drawn only from observed resource URLs and measured byte counts.
            var resourceObserver;try{resourceObserver=new PerformanceObserver(function(list){list.getEntries().forEach(function(e){var size=Number(e.transferSize||e.encodedBodySize||0);resourceBytes+=size;resourceCount++;var token=(e.name.split("/").pop()||"asset")+" "+size.toString(16).toUpperCase();stream.push(token);if(stream.length>240)stream.shift();});});resourceObserver.observe({type:"resource",buffered:true});}catch(_){}
            function graphTick(){var now=performance.now(),elapsed=now-last;lag=Math.max(0,elapsed-250);last=now;history.push(lag);history.shift();$(".lag").textContent=Math.round(lag)+" ms";gctx.clearRect(0,0,graph.clientWidth,64);gctx.strokeStyle="#24334a";for(var y=12;y<64;y+=16){gctx.beginPath();gctx.moveTo(0,y);gctx.lineTo(graph.clientWidth,y);gctx.stroke();}gctx.beginPath();history.forEach(function(v,i){var x=i/63*graph.clientWidth,y=60-Math.min(1,v/120)*52;i?gctx.lineTo(x,y):gctx.moveTo(x,y);});gctx.strokeStyle="#f2f4f8";gctx.lineWidth=1.5;gctx.stroke();$(".count").textContent=String(resourceCount);$(".bytes").textContent=resourceBytes.toLocaleString()+" bytes reported";$(".elapsed").textContent=((now-started)/1000).toFixed(1)+"s";var pct=ready?100:Math.min(86,8+resourceCount*1.6);$(".track i").style.width=pct+"%";$(".pct").textContent=String(Math.round(pct)).padStart(2,"0")+"%";setTimeout(graphTick,250);}
            requestAnimationFrame(paintRain);graphTick();
            var observer=new MutationObserver(function(){if(document.querySelector("canvas:not(.rain):not(.graph),#game_frame canvas")){ready=true;$(".stage").textContent="Game surface detected · finalizing renderer";$(".feed").textContent="RENDERER ACTIVE · "+resourceCount+" RESOURCES · "+resourceBytes.toLocaleString()+" BYTES REPORTED";if(performance.now()-started>=2000)finish();else setTimeout(finish,2000-(performance.now()-started));}});
            observer.observe(document.documentElement,{childList:true,subtree:true});
            function finish(){if(overlay.classList.contains("exit"))return;$(".track i").style.width="100%";$(".pct").textContent="100%";$(".stage").textContent="Minecraft runtime ready.";overlay.classList.add("exit");observer.disconnect();resourceObserver?.disconnect();setTimeout(function(){overlay.remove();style.remove();removeEventListener("resize",resize);},700);}
            addEventListener("load",function(){if(typeof window.main==="function"){try{window.main();$(".stage").textContent="Starting EaglercraftX renderer…";}catch(e){$(".stage").textContent="Client startup failed · see Eruda Console";console.error("[n3xn-mc] Runtime client start failed",e);}}else{$(".stage").textContent="Loader did not expose window.main";console.error("[n3xn-mc] Loader did not expose window.main");}},{once:true});
          })(${JSON.stringify(runtimeOptions).replace(/</g,"\\u003c")});`;
          clone.body.appendChild(boot);
          var html = "<!doctype html>\\n" + clone.outerHTML;
          var gameBlob = new Blob([html], { type: "text/html;charset=UTF-8" });
          var gameUrl = URL.createObjectURL(gameBlob);
          import("../js/runtime-window.js").then(function (runtime) {
            if (!runtime.writeN3xnRuntimeWindow(runtimeTarget, gameUrl, "Minecraft 1.8 · n3xn")) {
              setStatus("Runtime window could not be initialized; starting in this tab.", "err");
              if (typeof window.main === "function") window.main();
            }
          }).catch(function (error) {
            console.warn("[n3xn-mc] Runtime window module unavailable:", error);
            try { runtimeTarget.close(); } catch (_) {}
            if (typeof window.main === "function") window.main();
          });
          setStatus("Minecraft client opened in N3XN_Runtime with Eruda injection enabled.", "ok");
          return;
        } catch (error) {
          console.warn("[n3xn-mc] Runtime window launch failed; using current page:", error);
          try { runtimeTarget.close(); } catch (_) {}
        }
      }
      setStatus("Starting EaglercraftX…", "ok");
      window.main();
    } else {
      alert("Loader not ready (window.main missing). Check loader-1.js / loader-2.js.");
      launched = false;
    }
  }

  function renderTick() {
    var sec = Math.max(0, Math.ceil(remaining / 1000));
    var num = $("launchCountdownNumber");
    var bar = $("launchCountdownProgress");
    if (num) num.textContent = String(sec);
    if (bar) {
      var pct = Math.min(100, ((TOTAL_MS - remaining) / TOTAL_MS) * 100);
      bar.style.width = pct.toFixed(1) + "%";
    }
  }

  function tick() {
    if (paused || launched) return;
    remaining -= TICK_MS;
    if (remaining <= 0) {
      remaining = 0;
      renderTick();
      var auto = !$("optAutoLaunch") || $("optAutoLaunch").checked;
      if (auto) doLaunch();
      else {
        paused = true;
        setStatus("Timer finished — press Launch now when ready.", "ok");
      }
      return;
    }
    renderTick();
  }

  function copyText(t) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t);
    } catch (_) {}
    try {
      var ta = document.createElement("textarea");
      ta.value = t;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    } catch (_) {}
    return Promise.resolve();
  }

  function buildServers() {
    var host = $("serverList");
    if (!host) return;
    host.innerHTML = "";
    SERVERS.forEach(function (s) {
      var card = document.createElement("div");
      card.className = "server-card";
      card.setAttribute("data-n3xn", "safe");
      var on = s.status === "online";
      card.innerHTML =
        '<div class="top"><span class="dot' +
        (on ? " on" : "") +
        '"></span><span class="name"></span><span class="players"></span></div>' +
        '<div class="motd"></div>' +
        '<div class="addr-row"><code></code><button type="button" class="btn copy">Copy</button></div>';
      card.querySelector(".name").textContent = s.name;
      card.querySelector(".players").textContent = s.players || "";
      card.querySelector(".motd").textContent = s.motd || "";
      card.querySelector("code").textContent = s.addr;
      card.querySelector(".copy").onclick = function () {
        var btn = this;
        copyText(s.addr).then(function () {
          btn.textContent = "Copied";
          setTimeout(function () {
            btn.textContent = "Copy";
          }, 1000);
        });
      };
      host.appendChild(card);
    });
  }

  function bind() {
    var pathEl = $("assetsPath");
    if (pathEl) pathEl.textContent = "assets.epw";

    $("btnLaunchNow") && ($("btnLaunchNow").onclick = function () { doLaunch(); });
    $("btnPause") &&
      ($("btnPause").onclick = function () {
        paused = !paused;
        this.textContent = paused ? "Resume timer" : "Pause timer";
        setStatus(paused ? "Timer paused." : "Timer running.", "");
      });
    $("btnReset") &&
      ($("btnReset").onclick = function () {
        remaining = TOTAL_MS;
        paused = false;
        var p = $("btnPause");
        if (p) p.textContent = "Pause timer";
        renderTick();
        setStatus("Timer reset to 30s.", "");
      });

    var skip = $("skipCountdown");
    if (skip) skip.onclick = function () { doLaunch(); };

    buildServers();
    renderTick();
    timerId = setInterval(tick, TICK_MS);
    setStatus("Configure relay & servers, then launch — or wait for the timer.", "");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
