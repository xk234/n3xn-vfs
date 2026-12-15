/* DexX / Eruda Edit Page tool.
 * Direct page editing with isolated UI, lazy Monaco enhancement, and safe teardown.
 */
import { createVisualEditor, createOnPageEditor } from "./dexx-edit-visual.js?v=4.9.41";

export function installEditPageTool(win = window, doc = win.document, loadMonaco = null) {
  if (!win?.eruda || !doc || win.__n3xnEditPageInstalled) return false;
  const eruda = win.eruda;
  const tool = {
    name: "Edit Page",
    init($el) {
      this.$el = $el;
      this.host = $el?.get?.(0) || $el?.[0] || $el;
      this.mount();
    },
    show() { this.$el?.show?.(); this.layout?.(); this.ensureMonaco?.(); return this; },
    hide() { this.$el?.hide?.(); return this; },
    destroy() { this.dispose?.(); this.$el?.remove?.(); }
  };
  tool.mount = function () {
    const host = this.host;
    if (!host) return;
    host.replaceChildren();
    host.style.cssText = "width:100%;height:100%;min-height:0;overflow:hidden;box-sizing:border-box;";
    const root = doc.createElement("section");
    root.className = "n3xn-edit-page";
    root.innerHTML = `
      <style>
        .n3xn-edit-page{height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden;background:var(--n3xn-eruda-panel,#090d15);color:var(--n3xn-eruda-text,#f2f4f8);font:12px/1.4 ui-monospace,"SFMono-Regular",Consolas,monospace;color-scheme:dark}
        .n3xn-edit-page *{box-sizing:border-box}
        .n3xn-edit-page button,.n3xn-edit-page select,.n3xn-edit-page input{font:inherit;color:inherit;background:var(--n3xn-eruda-bg,#05070c);border:1px solid var(--n3xn-eruda-border,rgba(146,155,168,.24));border-radius:4px;padding:6px 9px}
        .n3xn-edit-page button{cursor:pointer}.n3xn-edit-page button[aria-pressed=true],.n3xn-edit-page button.active{border-color:var(--n3xn-eruda-accent,#ff334f);background:color-mix(in srgb,var(--n3xn-eruda-accent,#ff334f) 16%,transparent)}
        .n3xn-edit-page button:disabled{opacity:.4;cursor:not-allowed}
        .n3xn-edit-page .ep-top{display:flex;gap:6px;align-items:center;padding:8px;border-bottom:1px solid var(--n3xn-eruda-border,rgba(146,155,168,.24));flex-wrap:wrap}
        .n3xn-edit-page .ep-title{font-weight:700;margin-right:auto}.n3xn-edit-page .ep-status{padding:5px 9px;color:inherit;opacity:.72;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .n3xn-edit-page .ep-toolbar{display:flex;gap:5px;align-items:center;padding:7px;flex-wrap:wrap;border-bottom:1px solid var(--n3xn-eruda-border,rgba(146,155,168,.24))}
        .n3xn-edit-page .ep-work{display:flex;flex:1 1 0;min-height:260px;height:auto;position:relative;overflow:hidden}
        .n3xn-edit-page .ep-code{position:absolute;inset:0;width:100%;height:100%;min-height:260px;border:0;border-radius:0;resize:none;padding:12px;background:var(--n3xn-eruda-bg,#05070c);color:var(--n3xn-eruda-text,#f2f4f8);font:12px/1.5 ui-monospace,monospace;tab-size:2}
        .n3xn-edit-page .ep-code.penguin-source-monaco{position:relative;inset:auto;display:block;flex:1 1 auto;min-width:0;min-height:260px;height:100%;width:100%;padding:0;overflow:hidden;cursor:text;pointer-events:auto}
        .n3xn-edit-page .ep-visual{position:absolute;inset:0;width:100%;height:100%;overflow:auto;padding:18px;font:14px/1.55 system-ui;background:#fff;color:#172033;outline:0}
        .n3xn-edit-page .ep-visual[contenteditable=true]{outline:2px solid var(--n3xn-eruda-accent,#39ff14);outline-offset:-2px}.n3xn-edit-page .ep-visual{background:var(--n3xn-eruda-bg,#020704);color:var(--n3xn-eruda-text,#c8ffd5)}.n3xn-edit-page .ep-visual img{max-width:100%;height:auto}
        .n3xn-edit-page .ep-hidden{display:none!important}
        .n3xn-edit-page .ep-storage{display:flex;flex:1 1 auto;min-height:0;height:100%;overflow:hidden}
        .n3xn-edit-page .ep-help{padding:5px 9px;color:inherit;opacity:.65;font-size:11px;border-top:1px solid var(--n3xn-eruda-border,rgba(146,155,168,.24))}
        .n3xn-edit-page .ep-work.ep-hidden,.n3xn-edit-page .ep-storage.ep-hidden{display:none!important}
      </style>
      <div class="ep-top">
        <span class="ep-title">Edit Page</span>
        <button type="button" data-mode="code" aria-pressed="false">‹code› Code</button>
        <button type="button" data-mode="visual" aria-pressed="true">‹visual› Visual</button><button type="button" data-mode="storage" aria-pressed="false">Storage</button>
        <button type="button" data-action="refresh">Refresh snapshot</button><button type="button" data-action="listeners">Track listeners: off</button><button type="button" data-action="blocksi">Blocksi cleanup: off</button><label>Startup logs <select data-diag-limit><option value="100">100</option><option value="250">250</option><option value="500">500</option><option value="1000">1,000</option></select></label><label>Args/log <select data-diag-args><option value="8">8</option><option value="16">16</option><option value="32">32</option></select></label><label>Console history <select data-log-limit><option value="300">300</option><option value="1000">1,000</option><option value="3000">3,000</option><option value="10000">10,000</option></select></label>
        <button type="button" data-action="export">Export HTML</button>
        <button type="button" data-action="undo">Undo</button>
        <button type="button" data-action="redo">Redo</button>
      </div>
      <div class="ep-toolbar ep-hidden" data-code-tools>
        <button type="button" data-action="apply-code">Apply code</button>
        <button type="button" data-action="format">Format HTML</button>
        <button type="button" data-action="find">Find</button>
        <label>Indent <select data-indent><option value="2">2</option><option value="4">4</option><option value="tab">Tab</option></select></label>
      </div>
      <div class="ep-toolbar" data-visual-tools>
        <button type="button" data-action="toggle-edit" aria-pressed="false">Enable text editing</button><button type="button" data-action="apply-visual">Apply visual changes</button><button type="button" data-action="on-page">On-page edit</button><button type="button" data-action="clear-selection">Clear selection</button><button type="button" data-action="toggle-draw" aria-pressed="false">Draw on image</button><button type="button" data-action="toggle-drag" aria-pressed="true">Drag: on</button><label>Highlights <input type="checkbox" data-highlight-toggle checked></label><label>Blend <input type="range" data-highlight-strength min="0" max="50" value="16"></label><label>Ink <input type="color" data-draw-color value="#39ff14"></label><label>Width <input type="range" data-draw-width min="1" max="24" value="4"></label>
        <button type="button" data-command="bold"><b>B</b></button><button type="button" data-command="italic"><i>I</i></button><button type="button" data-command="underline"><u>U</u></button>
        <button type="button" data-command="insertUnorderedList">Bullets</button><button type="button" data-command="insertOrderedList">Numbered</button>
        <select data-format><option value="">Format</option><option value="p">Paragraph</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option><option value="blockquote">Quote</option><option value="pre">Code block</option></select>
        <button type="button" data-action="link">Link</button><button type="button" data-action="image">Image</button><button type="button" data-action="background">Background</button><button type="button" data-action="edit-css">Edit CSS</button><button type="button" data-action="add-element">Add element</button><button type="button" data-action="hide">Hide / show</button><select data-align><option value="">Align</option><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option><option value="justify">Justify</option></select>
        <button type="button" data-action="color">Text color</button><button type="button" data-action="remove-format">Clear format</button>
        <button type="button" data-action="duplicate">Duplicate</button><button type="button" data-action="delete">Delete</button>
        <button type="button" data-action="up">Move up</button><button type="button" data-action="down">Move down</button>
        <button type="button" data-action="inspect">Inspect selection</button>
      </div>
      <div class="ep-storage ep-hidden" data-storage-host></div><div class="ep-work">
        <textarea class="ep-code" spellcheck="false" aria-label="HTML source editor"></textarea>
        <article class="ep-visual ep-hidden" tabindex="0" aria-label="Visual page editor"></article>
      </div>
      <div class="ep-status" role="status">Ready. Code edits apply to the live body; scripts and Eruda-owned nodes are protected.</div>
      <div class="ep-help">Select elements to highlight. Drag a selected element to reorder it; enable text editing to change copy. Alt+Backspace/Delete removes selection, Ctrl+Z undoes, Alt+R redoes. Draw mode adds transparent annotations to images. Apply commits changes to the live page; nothing is uploaded to the site.</div>
    `;
    host.appendChild(root);
    this.root = root;
    const $ = (selector) => root.querySelector(selector);
    const codeSurface = () => this.codeHost || code;
    const code = $(".ep-code"), visual = $(".ep-visual"), status = $(".ep-status"), storageHost = $("[data-storage-host]"), work = $(".ep-work");
    let mode = "visual", editable = false, editor = null, history = [], historyIndex = -1, historyBytes=0, blocksiObserver = null, listenerTracking = false, storageMounted = false;
    let baseline = "", disposed = false, liveKeyCounter=0;
    const liveKeys=new WeakMap(),liveNodesByKey=new Map();
    const setStatus = (message) => { if (status.isConnected) status.textContent = message; };
    const defineThemeForEditPage = (targetWindow) => {
      const monaco = targetWindow.monaco;
      if (!monaco?.editor) return "vs-dark";
      const t=targetWindow.__DEXX_THEME__||{};
      const pick=(key,fallback)=>/^#[0-9a-f]{6}$/i.test(String(t[key]||""))?t[key]:fallback;
      const bg=pick("code","#010503"),panel=pick("surface","#09170d"),text=pick("text","#c8ffd5"),muted=pick("muted","#69a87b"),accent=pick("accent","#39ff14"),border=pick("border","#174b27");
      const name = "n3xn-eruda-edit-page";
      try {
        monaco.editor.defineTheme(name, {
          base:"vs-dark",inherit:true,rules:[],
          colors:{
            "editor.background":bg,"editor.foreground":text,"editorCursor.foreground":accent,
            "editor.selectionBackground":accent+"44","editor.inactiveSelectionBackground":accent+"25",
            "editorLineNumber.foreground":muted,"editorLineNumber.activeForeground":text,
            "editor.lineHighlightBackground":accent+"0d","editorWidget.background":panel,
            "editorWidget.border":border,"editorSuggestWidget.background":panel,
            "editorSuggestWidget.border":border,"editorHoverWidget.background":panel,
            "editorHoverWidget.border":border,"minimap.background":bg,"editorGutter.background":bg
          }
        });
        return name;
      } catch (_) { return "vs-dark"; }
    };

    const knownBlocksi = (node) => {
      if (!node || node.nodeType !== 1) return false;
      const id = String(node.id || "").toLowerCase();
      const cls = typeof node.className === "string" ? node.className.toLowerCase() : "";
      return id === "__blocksi_iframe_blocked__" ||
        ((id.includes("blocksi") || cls.includes("blocksi")) && /blocked|overlay/.test(id + " " + cls));
    };
    const cleanBlocksiTree = (node) => {
      if (!node || node.nodeType !== 1) return 0;
      let removed = 0;
      if (knownBlocksi(node)) { node.remove(); return 1; }
      for (const child of Array.from(node.querySelectorAll?.("*") || [])) {
        if (knownBlocksi(child)) { child.remove(); removed++; }
      }
      return removed;
    };
    const setBlocksiCleanup = (enabled) => {
      if (blocksiObserver) { blocksiObserver.disconnect(); blocksiObserver = null; }
      if (enabled) {
        const removed = cleanBlocksiTree(doc.body);
        blocksiObserver = new win.MutationObserver(records => {
          for (const record of records) for (const node of record.addedNodes) cleanBlocksiTree(node);
        });
        blocksiObserver.observe(doc.body, {childList:true,subtree:true});
        setStatus("Targeted Blocksi cleanup enabled. Watching added nodes only; no attribute/text observation.");
        return removed;
      }
      setStatus("Targeted Blocksi cleanup disabled.");
      return 0;
    };
    const listenerPref = (() => { try { return win.localStorage.getItem("n3xn_eruda_listener_tracking") === "1"; } catch (_) { return false; } })();
    const applyListenerTracking = (enabled) => {
      listenerTracking = !!enabled;
      try { eruda.get("elements")?.config?.set?.("overrideEventTarget", listenerTracking); } catch (_) {}
      try { win.localStorage.setItem("n3xn_eruda_listener_tracking", listenerTracking ? "1" : "0"); } catch (_) {}
      const button = $('[data-action="listeners"]');
      if (button) button.textContent = "Track listeners: " + (listenerTracking ? "on" : "off");
      setStatus(listenerTracking ? "Elements event-listener tracking enabled; page listener registration is now instrumented." : "Elements event-listener tracking disabled.");
    };
    const diagLimit = $('[data-diag-limit]');
    const diagArgs = $('[data-diag-args]');
    try {
      diagLimit.value = win.localStorage.getItem("n3xn_eruda_diagnostic_limit") || "100";
      diagArgs.value = win.localStorage.getItem("n3xn_eruda_diagnostic_args") || "8";
    } catch (_) {}
    const saveDiagnostics = () => {
      try {
        win.localStorage.setItem("n3xn_eruda_diagnostic_limit", diagLimit.value);
        win.localStorage.setItem("n3xn_eruda_diagnostic_args", diagArgs.value);
      } catch (_) {}
      setStatus("Startup diagnostic limits saved for the next page load.");
    };
    diagLimit.addEventListener("change", saveDiagnostics);
    diagArgs.addEventListener("change", saveDiagnostics);
    const historySelect = $('[data-log-limit]');
    try { historySelect.value = win.localStorage.getItem("n3xn_eruda_log_limit") || "300"; } catch (_) {}
    historySelect.addEventListener("change", () => {
      const limit = Math.max(100, Math.min(10000, Number(historySelect.value) || 300));
      try { eruda.get("console")?.config?.set?.("maxLogNum", limit); } catch (_) {}
      try { win.localStorage.setItem("n3xn_eruda_log_limit", String(limit)); } catch (_) {}
      setStatus("Console history limit set to " + limit.toLocaleString() + " entries.");
    });
    applyListenerTracking(listenerPref);
    const previewStyleProperties=["display","box-sizing","margin-top","margin-right","margin-bottom","margin-left","padding-top","padding-right","padding-bottom","padding-left","color","background-color","background-image","background-size","background-position","background-repeat","font-family","font-size","font-weight","font-style","line-height","letter-spacing","text-align","text-decoration","text-transform","border-top-width","border-top-style","border-top-color","border-right-width","border-right-style","border-right-color","border-bottom-width","border-bottom-style","border-bottom-color","border-left-width","border-left-style","border-left-color","border-radius","box-shadow","opacity","overflow","vertical-align","object-fit","flex","flex-direction","flex-wrap","justify-content","align-items","gap","grid-template-columns","grid-template-rows"];
    const cleanPreviewMetadata=container=>{
      container.querySelectorAll("[data-ep-preview-style]").forEach(node=>{
        const generated=doc.createElement("span").style,original=doc.createElement("span").style;
        generated.cssText=node.getAttribute("data-ep-preview-style")||"";
        original.cssText=node.getAttribute("data-ep-preview-original")||"";
        const current=node.style,names=new Set();
        for(let i=0;i<generated.length;i++)names.add(generated[i]);
        for(let i=0;i<current.length;i++)names.add(current[i]);
        for(const name of names){
          const before=generated.getPropertyValue(name),after=current.getPropertyValue(name);
          if(before!==after){if(after)original.setProperty(name,after,current.getPropertyPriority(name));else original.removeProperty(name)}
        }
        if(original.cssText)node.setAttribute("style",original.cssText);else node.removeAttribute("style");
        node.removeAttribute("data-ep-preview-style");node.removeAttribute("data-ep-preview-original");
      });
    };
    const snapshot = () => {
      const clone = doc.body.cloneNode(true);
      const liveElements=Array.from(doc.body.querySelectorAll("*")),cloneElements=Array.from(clone.querySelectorAll("*"));
      for(let i=0;i<Math.min(liveElements.length,cloneElements.length);i++){
        const live=liveElements[i],copy=cloneElements[i];let key=liveKeys.get(live);
        if(!key){key="ep"+(++liveKeyCounter).toString(36);liveKeys.set(live,key)}
        liveNodesByKey.set(key,live);copy.setAttribute("data-ep-live-key",key);
        try{
          const computed=win.getComputedStyle(live);copy.setAttribute("data-ep-preview-original",live.getAttribute("style")||"");
          copy.style.cssText="";for(const property of previewStyleProperties){const value=computed.getPropertyValue(property);if(value)copy.style.setProperty(property,value)}
          copy.setAttribute("data-ep-preview-style",copy.style.cssText);
        }catch(_){}
      }
      try{
        const bodyStyle=win.getComputedStyle(doc.body),htmlStyle=win.getComputedStyle(doc.documentElement);
        visual.style.backgroundColor=bodyStyle.backgroundColor==="rgba(0, 0, 0, 0)"?htmlStyle.backgroundColor:bodyStyle.backgroundColor;
        visual.style.backgroundImage=bodyStyle.backgroundImage==="none"?htmlStyle.backgroundImage:bodyStyle.backgroundImage;
        visual.style.color=bodyStyle.color;visual.style.fontFamily=bodyStyle.fontFamily;visual.style.fontSize=bodyStyle.fontSize;visual.style.lineHeight=bodyStyle.lineHeight;
      }catch(_){}
      clone.querySelectorAll("[data-eruda],.eruda-container,.eruda-entry-btn,[data-n3xn-edit-page-ui]").forEach(node => node.remove());
      clone.querySelectorAll("script").forEach(node => node.remove());
      return clone.innerHTML;
    };
    const remember = (value) => {
      if (historyIndex >= 0 && history[historyIndex] === value) return;
      history = history.slice(0, historyIndex + 1);
      historyBytes=history.reduce((n,item)=>n+item.length*2,0);
      history.push(value);historyBytes+=value.length*2;
      while((history.length>20||historyBytes>5*1024*1024)&&history.length>1){historyBytes-=history.shift().length*2}
      historyIndex = history.length - 1;
    };
    const setCode = (value) => {
      if (editor) editor.setValue(value);
      code.value = value;
    };
    const getCode = () => editor ? editor.getValue() : code.value;
    const refresh = () => {
      baseline = snapshot();
      setCode(baseline);
      visual.innerHTML = baseline;visualEditor?.setHTML(baseline);
      remember(baseline);
      setStatus("Snapshot refreshed from the live page.");
    };
    const isProtected = (node) => {
      if (!node || node.nodeType !== 1) return false;
      const identity = ((node.id || "") + " " +
        (typeof node.className === "string" ? node.className : "")).toLowerCase();
      return !!node.shadowRoot || identity.includes("eruda") ||
        node.hasAttribute("data-eruda") || node.localName === "script";
    };
    const sameNodeKind = (live, target) => {
      if (!live || !target || live.nodeType !== target.nodeType) return false;
      if (live.nodeType === 1) return live.namespaceURI === target.namespaceURI && live.localName === target.localName;
      return live.nodeType === 3 || live.nodeType === 8;
    };
    const preserveLiveResourceAttribute = (tag, attribute) => {
      const name = String(attribute || "").toLowerCase();
      if (["img","source","picture"].includes(tag))
        return ["src","srcset","sizes","crossorigin","referrerpolicy","loading","decoding"].includes(name);
      if (tag === "iframe" || tag === "frame") return ["src","srcdoc","name","sandbox","allow","allowfullscreen","loading","referrerpolicy","credentialless"].includes(name);
      if (tag === "video" || tag === "audio")
        return ["src","poster","preload","crossorigin"].includes(name);
      return false;
    };
    const syncElementAttributes = (live, target) => {
      const tag = String(live.localName || "").toLowerCase();
      Array.from(live.attributes).forEach(attr => {
        if (attr.name === "data-ep-live-key" || preserveLiveResourceAttribute(tag, attr.name)) return;
        if (!target.hasAttributeNS(attr.namespaceURI, attr.localName))
          live.removeAttributeNS(attr.namespaceURI, attr.localName);
      });
      Array.from(target.attributes).forEach(attr => {
        if (attr.name === "data-ep-live-key" || preserveLiveResourceAttribute(tag, attr.name)) return;
        if (live.getAttributeNS(attr.namespaceURI, attr.localName) !== attr.value)
          live.setAttributeNS(attr.namespaceURI, attr.name, attr.value);
      });
    };
    // This mirrors the in-place Sources apply path: reuse matching live nodes,
    // preserve listeners/framework references/form state/resources, and never
    // replace the body or debugger-owned subtrees.
    const patchNode = (live, target, isRoot = false) => {
      if (!sameNodeKind(live, target)) return false;
      if (live.nodeType === 3 || live.nodeType === 8) {
        if (live.nodeValue !== target.nodeValue) live.nodeValue = target.nodeValue;
        return true;
      }
      if (isProtected(live) || isProtected(target)) return true;
      if (!isRoot) syncElementAttributes(live, target);
      if (!isRoot && ["input","textarea","select"].includes(live.localName)) return true;
      const targetChildren = Array.from(target.childNodes).filter(node =>
        !(node.nodeType === 1 && node.localName === "script")
      );
      let cursor=live.firstChild;
      for(const targetChild of targetChildren){
        while(cursor&&isProtected(cursor))cursor=cursor.nextSibling;
        const key=targetChild.nodeType===1?targetChild.getAttribute("data-ep-live-key"):null;
        const keyed=key?liveNodesByKey.get(key):null;
        let current=keyed&&keyed.isConnected&&sameNodeKind(keyed,targetChild)&&!isProtected(keyed)?keyed:null;
        if(current){
          if(current.parentNode!==live||current!==cursor)live.insertBefore(current,cursor);
          patchNode(current,targetChild);current.removeAttribute("data-ep-live-key");cursor=current.nextSibling;
        }else if(cursor&&sameNodeKind(cursor,targetChild)){
          current=cursor;patchNode(current,targetChild);current.removeAttribute?.("data-ep-live-key");cursor=current.nextSibling;
        }else{
          const inserted=doc.importNode(targetChild,true);
          live.insertBefore(inserted,cursor);
          if(inserted.nodeType===1)patchNode(inserted,targetChild);
          cursor=inserted.nextSibling;
        }
      }
      while(cursor){const next=cursor.nextSibling;if(!isProtected(cursor))cursor.remove();cursor=next}
      return true;
    };
    const executeNewScripts = parsedBody => {
      const scripts = Array.from(parsedBody?.querySelectorAll?.("script") || []);
      const signature = node => [node.getAttribute("src") || "", node.type || "", node.textContent || ""].join("\\n");
      const existing = new Set(Array.from(doc.scripts, signature));
      for (const source of scripts) {
        const key = signature(source);
        if (existing.has(key)) continue;
        existing.add(key);
        const script = doc.createElement("script");
        for (const attr of Array.from(source.attributes)) script.setAttribute(attr.name, attr.value);
        if (source.hasAttribute("src")) { script.src = source.getAttribute("src"); script.async = false; }
        else script.textContent = source.textContent + "\\n//# sourceURL=dexx-edit-page-added.js";
        (doc.head || doc.documentElement).appendChild(script);
      }
    };
    const applyParsedBody = parsedBody => {
      if(parsedBody)cleanPreviewMetadata(parsedBody);
      if (!doc.body) throw new Error("The current page has no body element.");
      if (!parsedBody) throw new Error("The edited HTML has no body element.");
      cleanBlocksiTree(parsedBody);
      patchNode(doc.body, parsedBody, true);
      cleanBlocksiTree(doc.body);
      executeNewScripts(parsedBody);
    };
    const applyCode = () => {
      if (!editor) {
        setStatus("Apply is paused because Monaco has not initialized. Reopen Code and wait for “Monaco ready”; no page changes were made.");
        return;
      }
      try {
        const parsed = new win.DOMParser().parseFromString(getCode(), "text/html");
        if (!parsed.body) throw new Error("Could not parse HTML.");
        if (!win.confirm("Apply this HTML to the live page body? Scripts and Eruda UI are preserved; ordinary DOM content and attributes will change.")) return;
        applyParsedBody(parsed.body);
        if (parsed.title) doc.title = parsed.title;
        baseline = snapshot();
        visual.innerHTML = baseline;visualEditor?.setHTML(baseline);
        remember(baseline);
        setStatus("HTML applied to the live page. Scripts were not executed.");
      } catch (error) { setStatus("Apply failed: " + (error.message || error)); }
    };
    const setMode = (next) => {
      mode = next;
      codeSurface().classList.toggle("ep-hidden", next !== "code");
      visual.classList.toggle("ep-hidden", next !== "visual");
      storageHost.classList.toggle("ep-hidden", next !== "storage");
      work.classList.toggle("ep-hidden", next === "storage");
      $("[data-code-tools]").classList.toggle("ep-hidden", next !== "code");
      $("[data-visual-tools]").classList.toggle("ep-hidden", next !== "visual");
      root.querySelectorAll("[data-mode]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mode === next)));
      if (next === "visual") { if(visual.innerHTML!==getCode())visualEditor?.setHTML(getCode()); visual.contentEditable = String(editable); }
      if (next === "storage" && !storageMounted) { storageMounted = true; import("/xk/runtime/dexx-edit-storage.js?v=4.9.17").then(({mountEditPageStorage}) => mountEditPageStorage(storageHost, win, doc)).catch(error => { storageHost.textContent = "Storage explorer failed to load: " + (error.message || error); }); }
      else if (editor) win.requestAnimationFrame(() => { try { editor.layout(); } catch (_) {} });
    };
    let visualEditor=null;
    const selectedElement=()=>visualEditor?.selectedElement?.()||null;
    const clearSelection=()=>visualEditor?.clearSelection?.();
    const selectVisualNode=node=>visualEditor?.select?.(node);
    const applyVisual = () => {
      if (!win.confirm("Apply Visual mode changes to the live page? Scripts and Eruda UI are protected.")) return;
      try {
        const visualCopy = visual.cloneNode(true);
        visualCopy.querySelectorAll("[data-ep-selected],[data-ep-hover],[data-ep-dragging]").forEach(node => {node.removeAttribute("data-ep-selected");node.removeAttribute("data-ep-hover");node.removeAttribute("data-ep-dragging")});
        const parsed = new win.DOMParser().parseFromString(visualCopy.innerHTML, "text/html");
        applyParsedBody(parsed.body);
        baseline = snapshot(); setCode(baseline);
        clearSelection(); visualEditor?.syncHTML?.(baseline,"Applied to live page");remember(baseline); setStatus("Visual changes applied. Undo remains available.");
      } catch (error) { setStatus("Visual apply failed: " + (error.message || error)); }
    };
    const command = (name, value) => { visual.focus(); doc.execCommand(name, false, value); setCode(visual.innerHTML);visualEditor?.commit?.("Format text"); };
    root.addEventListener("click", async (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.dataset.mode) { setMode(button.dataset.mode); if (button.dataset.mode === "code") this.ensureMonaco?.(); return; }
      const action = button.dataset.action;
      try {
        if (action === "refresh") refresh();
        else if (action === "apply-visual") applyVisual();
        else if (action === "on-page") { if(this.onPageEditor){this.onPageEditor.destroy();this.onPageEditor=null;} this.onPageEditor=createOnPageEditor({win,doc,onStatus:setStatus,onExit:()=>{this.onPageEditor=null;try{eruda.show()}catch(_){}setStatus("On-page editor closed. Changes were applied live.")}}); try{eruda.hide()}catch(_){} }
        else if (action === "clear-selection") { clearSelection(); setStatus("Selection cleared."); }
        else if (action === "toggle-draw") { const enabled=button.getAttribute("aria-pressed")!=="true";button.setAttribute("aria-pressed",String(enabled));button.classList.toggle("active",enabled);visualEditor?.setDrawMode(enabled); }
        else if (action === "toggle-drag") {const enabled=button.getAttribute("aria-pressed")!=="true";button.setAttribute("aria-pressed",String(enabled));button.textContent="Drag: "+(enabled?"on":"off");visualEditor?.setDragEnabled(enabled)}
        else if (action === "listeners") applyListenerTracking(!listenerTracking);
        else if (action === "blocksi") {
          const enabled = !blocksiObserver;
          setBlocksiCleanup(enabled);
          button.textContent = "Blocksi cleanup: " + (enabled ? "on" : "off");
        }
        else if (action === "apply-code") applyCode();
        else if (action === "toggle-edit") {
          editable = !editable; visual.contentEditable = String(editable);
          button.setAttribute("aria-pressed", String(editable)); button.textContent = editable ? "Disable editing" : "Enable editing";
          setStatus(editable ? "Visual editing enabled. Select and edit page content." : "Visual editing disabled.");
        } else if (action === "format") {
          const indent = $("[data-indent]").value;
          const source = getCode().replace(/>\s*</g, ">\n<").replace(/\n{3,}/g, "\n\n");
          setCode(source); setStatus("Basic HTML whitespace formatting applied; attributes and inline text preserved.");
        } else if (action === "find") {
          const query = win.prompt("Find text in HTML source:");
          if (query) { const at = getCode().toLowerCase().indexOf(query.toLowerCase()); if (at >= 0) { code.focus(); code.setSelectionRange(at, at + query.length); } else setStatus("Text not found."); }
        } else if (action === "export") {
          const exportBody=new win.DOMParser().parseFromString(getCode(),"text/html");cleanPreviewMetadata(exportBody.body);exportBody.body.querySelectorAll("[data-ep-live-key]").forEach(node=>node.removeAttribute("data-ep-live-key"));
          const html = "<!doctype html>\n<html>\n<head><meta charset=\"utf-8\"><title>" + (doc.title || "Edited page") + "</title></head>\n<body>\n" + exportBody.body.innerHTML + "\n</body>\n</html>";
          const url = win.URL.createObjectURL(new win.Blob([html], {type:"text/html;charset=utf-8"}));
          const a = doc.createElement("a"); a.href = url; a.download = "edited-page.html"; a.click(); win.setTimeout(() => win.URL.revokeObjectURL(url), 1200);
          setStatus("Exported edited-page.html.");
        } else if (action === "undo" || action === "redo") {
          if(mode==="visual"&&visualEditor){action==="undo"?visualEditor.undo():visualEditor.redo();return;}
          const next = historyIndex + (action === "undo" ? -1 : 1);
          if (next >= 0 && next < history.length) { historyIndex = next; setCode(history[next]); visual.innerHTML = history[next];visualEditor?.setHTML(history[next]); setStatus(action === "undo" ? "Undo." : "Redo."); }
        } else if (action === "link") { const url = win.prompt("Link URL:"); if (url) command("createLink", url); }
        else if (action === "image") { const url = win.prompt("Image URL:"); if (url) command("insertImage", url); }
        else if (action === "background") {const node=selectedElement()||visual;const color=win.prompt("CSS background color:",win.__DEXX_THEME__?.accent||"#39ff14");if(color){node.style.backgroundColor=color;visualEditor?.commit?.("Background color")}}
        else if (action === "edit-css") {const node=selectedElement();if(!node){setStatus("Select an element first.");return}const css=win.prompt("Edit inline CSS declarations:",node.style.cssText);if(css!==null){node.style.cssText=css;visualEditor?.commit?.("Edit CSS")}}
        else if (action === "add-element") {const tag=(win.prompt("Element tag (div, p, h2, button, a, img, section, etc.):","div")||"").trim().toLowerCase();if(!/^[a-z][a-z0-9-]{0,30}$/.test(tag)){setStatus("Invalid element tag.");return}const node=doc.createElement(tag);if(tag==="img"){const src=win.prompt("Image URL:");if(!src)return;node.src=src;node.alt=""}else if(tag==="a"){node.href=win.prompt("Link URL:")||"#";node.textContent="New link"}else node.textContent=tag==="button"?"New button":"New "+tag;const parent=selectedElement();if(parent&&parent!==visual)parent.after(node);else visual.append(node);selectVisualNode(node);visualEditor?.commit?.("Add element")}
        else if (action === "hide") {const node=selectedElement();if(node){node.hidden=!node.hidden;visualEditor?.commit?.(node.hidden?"Hide element":"Show element")}}
        else if (action === "color") { const color = win.prompt("CSS color:", win.__DEXX_THEME__?.accent||"#39ff14"); if (color) command("foreColor", color); }
        else if (action === "remove-format") command("removeFormat");
        else if (action === "duplicate" || action === "delete" || action === "up" || action === "down") {
          const node = selectedElement();
          if (!node || node === visual) { setStatus("Select an element in Visual mode first."); return; }
          if (action === "duplicate") {const copy=node.cloneNode(true);copy.querySelectorAll("[data-ep-live-key]").forEach(n=>n.removeAttribute("data-ep-live-key"));copy.removeAttribute("data-ep-live-key");node.after(copy)}
          if (action === "delete") {visualEditor?.removeSelected?.();return;}
          if (action === "up" && node.previousElementSibling) node.parentNode.insertBefore(node, node.previousElementSibling);
          if (action === "down" && node.nextElementSibling) node.parentNode.insertBefore(node.nextElementSibling, node);
          visualEditor?.commit?.(action==="duplicate"?"Duplicate element":"Reorder element");setCode(visual.innerHTML);
        } else if (action === "inspect") {
          const node = selectedElement();
          if (node) { eruda.get("elements")?.select?.(node); eruda.show("elements"); }
        }
      } catch (error) { setStatus("Action failed: " + (error.message || error)); }
    });
    root.querySelectorAll("[data-command]").forEach(button => button.addEventListener("click", () => command(button.dataset.command)));
    $("[data-format]").addEventListener("change", event => { if (event.target.value) command("formatBlock", event.target.value); event.target.value = ""; });
    $("[data-align]").addEventListener("change",event=>{const value=event.target.value;if(value)command(value==="left"?"justifyLeft":value==="center"?"justifyCenter":value==="right"?"justifyRight":"justifyFull");event.target.value=""});
    code.addEventListener("input", () => setStatus("Unsaved code changes."));
    code.addEventListener("blur", () => remember(getCode()));
    visual.addEventListener("input", () => { setCode(visual.innerHTML); setStatus("Unsaved visual changes."); });
    visual.addEventListener("blur", () => remember(visual.innerHTML));
    const drawColorInput=$("[data-draw-color]"),drawWidthInput=$("[data-draw-width]"),highlightToggle=$("[data-highlight-toggle]"),highlightStrength=$("[data-highlight-strength]");
    drawColorInput.addEventListener("input",()=>visualEditor?.setDrawColor(drawColorInput.value));
    drawWidthInput.addEventListener("input",()=>visualEditor?.setDrawWidth(drawWidthInput.value));
    highlightToggle.addEventListener("change",()=>visualEditor?.setHighlightEnabled(highlightToggle.checked));
    highlightStrength.addEventListener("input",()=>visualEditor?.setHighlightStrength(highlightStrength.value));
    const initial = snapshot();
    baseline = initial; setCode(initial); visual.innerHTML = initial; remember(initial);
    visualEditor=createVisualEditor({visual,win,onChange:(html,label)=>{setCode(html)},onStatus:setStatus,isProtected:node=>isProtected(node)});
    visualEditor.setDrawColor(drawColorInput.value);visualEditor.setDrawWidth(drawWidthInput.value);visualEditor.setHighlightEnabled(highlightToggle.checked);visualEditor.setHighlightStrength(highlightStrength.value);
    setMode("visual");
    this.ensureMonaco = () => {
      if (editor || !loadMonaco || disposed) return;
      const currentValue = getCode();
      const fallbackHost = code;
      setStatus("Loading the locally cached Monaco editor…");
      Promise.resolve().then(() => loadMonaco()).then((base) => {
        if (disposed || !fallbackHost.isConnected || !win.monaco?.editor) return;
        const styleRoot = root.getRootNode?.();
        const cssRoot = styleRoot && styleRoot.nodeType === 11 ? styleRoot : (doc.head || doc.documentElement);
        const cssBase = String(base || win.__n3xnMonacoBase || "/monaco/min/").replace(/\/?$/, "/");
        // Match Sources' Shadow DOM stylesheet setup and host class exactly.
        if (styleRoot && styleRoot.nodeType === 11 && !styleRoot.querySelector('link[data-penguin-monaco-css]')) {
          const css = doc.createElement("link");
          css.rel = "stylesheet";
          css.href = cssBase + "vs/editor/editor.main.css";
          css.dataset.penguinMonacoCss = "true";
          styleRoot.appendChild(css);
          const shadowStyle = doc.createElement("style");
          shadowStyle.dataset.penguinMonacoCss = "true";
          shadowStyle.textContent = '.penguin-source-monaco,.penguin-source-monaco *{cursor:text!important;pointer-events:auto!important;user-select:text!important;-webkit-user-select:text!important}.penguin-source-monaco .monaco-editor,.penguin-source-monaco .monaco-editor *{box-sizing:content-box}.penguin-source-monaco .inputarea{cursor:text!important;opacity:0!important}.penguin-source-monaco .cursor{visibility:visible!important;opacity:1!important}.penguin-source-monaco .view-lines{cursor:text!important}.penguin-source-monaco .monaco-scrollable-element{overflow:hidden!important}';
          styleRoot.appendChild(shadowStyle);
        } else if (!styleRoot || styleRoot.nodeType !== 11) {
          if (!cssRoot.querySelector('link[data-dexx-edit-editor-css]')) {
            const css = doc.createElement("link"); css.rel = "stylesheet";
            css.href = cssBase + "vs/editor/editor.main.css"; css.dataset.dexxEditEditorCss = "true";
            cssRoot.appendChild(css);
          }
        }
        const editorHost = doc.createElement("div");
        editorHost.className = "ep-code penguin-source-monaco";
        editorHost.style.cssText = "position:relative;inset:auto;display:block;flex:1 1 auto;min-width:0;min-height:260px;height:100%;width:100%;padding:0;overflow:hidden;cursor:text;pointer-events:auto";
        fallbackHost.replaceWith(editorHost);
        this.codeHost = editorHost;
        editor = win.monaco.editor.create(editorHost, {
          value: currentValue, language: "html", theme: defineThemeForEditPage(win),
          automaticLayout: true, minimap: {enabled:false}, fontSize:13,
          wordWrap:"on", scrollBeyondLastLine:false, tabSize:2,
          lineNumbers:"on", renderLineHighlight:"all", readOnly:false, domReadOnly:false,
          cursorBlinking:"blink", cursorStyle:"line", contextmenu:true
        });
        editor.onDidChangeModelContent(() => { setStatus("Unsaved code changes."); });
        editor.onDidBlurEditorWidget(() => remember(editor.getValue()));
        const layoutEditor = () => { try { if (editor && editorHost.isConnected) editor.layout(); } catch (_) {} };
        this.layout = layoutEditor;
        if (win.ResizeObserver) { this.editorResizeObserver = new win.ResizeObserver(layoutEditor); this.editorResizeObserver.observe(work); this.editorResizeObserver.observe(editorHost); }
        win.requestAnimationFrame(() => win.requestAnimationFrame(() => { layoutEditor(); try { editor.focus(); } catch (_) {} }));
        setStatus("Monaco ready • HTML source editing enabled.");
      }).catch(error => setStatus("Monaco unavailable; native editor remains usable. " + (error.message || error)));
    };
    this.onThemeChanged=()=>{if(win.monaco?.editor){const theme=defineThemeForEditPage(win);try{win.monaco.editor.setTheme(theme)}catch(_){}}};
    win.addEventListener("N3XN_DEXX_THEME_CHANGED",this.onThemeChanged);
    this.dispose = () => { disposed = true; win.removeEventListener("N3XN_DEXX_THEME_CHANGED",this.onThemeChanged); visualEditor?.destroy?.(); this.onPageEditor?.destroy?.(); this.onPageEditor=null; blocksiObserver?.disconnect(); blocksiObserver = null; try { this.editorResizeObserver?.disconnect(); } catch (_) {} try { editor?.dispose(); } catch (_) {} };
  };
  try { eruda.add(tool); win.__n3xnEditPageInstalled = true; return true; }
  catch (error) { win.console?.warn?.("[DexX Edit Page] Tool registration failed:", error); return false; }
}
