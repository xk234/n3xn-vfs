/* N3XN per-runtime Eruda bootstrap. This runs inside the inspected document. */
(function(win,doc){
  "use strict";
  if(!win||!doc||win.__n3xnErudaBootStarted)return;
  win.__n3xnErudaBootStarted=true;
  const boot=doc.currentScript;
  const bundleUrl=boot&&boot.src?new URL("../eruda/eruda.js",boot.src).href:"/eruda/eruda.js";
  function initialize(){
    try{
      if(!win.eruda||typeof win.eruda.init!=="function")throw new Error("Eruda bundle did not expose its API.");
      if(!win.__n3xnErudaInitialized){
        win.eruda.init({tool:["console","elements","network","resources","sources","info","snippets"],useShadowDom:true,autoScale:true,defaults:{theme:"AMOLED",transparency:0.71,displaySize:46}});
        win.__n3xnErudaInitialized=true;
      }
      const consoleTool=win.eruda.get&&win.eruda.get("console");
      if(consoleTool&&consoleTool.config&&consoleTool.config.set){
        consoleTool.config.set("overrideConsole",true);
        consoleTool.config.set("catchGlobalErr",true);
        consoleTool.config.set("maxLogNum","infinite");
        consoleTool.config.set("asyncRender",true);
        consoleTool.config.set("displayExtraInfo",true);
      }
      win.__n3xnErudaReady=true;
      win.dispatchEvent(new Event("n3xn-eruda-ready"));
    }catch(error){
      win.dispatchEvent(new CustomEvent("n3xn-eruda-error",{detail:String(error&&error.message||error)}));
    }
  }
  if(win.eruda){initialize();return;}
  const script=doc.createElement("script");
  script.src=bundleUrl;
  script.async=true;
  script.dataset.n3xnErudaBundle="1";
  script.onload=initialize;
  script.onerror=()=>win.dispatchEvent(new CustomEvent("n3xn-eruda-error",{detail:"Could not load the local Eruda bundle: "+bundleUrl}));
  (doc.head||doc.documentElement).appendChild(script);
})(window,document);
