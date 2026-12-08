/**
 * PenguinProxy-style nested shell, adapted for n3xn's installed-app window.
 *
 * The browser-visible top document is a Blob URL. The real HTTPS n3xn page
 * stays in the innermost same-origin frame, where its service worker, OPFS,
 * IndexedDB, and normal relative asset URLs continue to work.
 *
 * This ports the shell/frame/title/favicon mechanics, not page-monitoring,
 * webdriver-spoofing, anti-close, or content-removal scripts.
 */

const SHELL_FRAME_PARAM = "__n3xn_shell_frame";
const SANDBOX =
  "allow-downloads allow-forms allow-modals allow-orientation-lock " +
  "allow-pointer-lock allow-popups allow-popups-to-escape-sandbox " +
  "allow-presentation allow-same-origin allow-scripts";
const ALLOW =
  "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; " +
  "picture-in-picture; web-share; fullscreen; microphone; camera; display-capture";

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]);
}

function getIconHref(doc, fallback) {
  try {
    const node = doc?.querySelector(
      'link[rel~="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]'
    );
    if (!node) return fallback;
    const raw = node.getAttribute("href") || node.href;
    const resolved = new URL(raw, doc.baseURI).href;
    return /^(https?:|data:image\/|blob:)/i.test(resolved) ? resolved : fallback;
  } catch {
    return fallback;
  }
}

function shellDocument(appUrl, initialTitle, initialIcon) {
  const url = escapeHtml(appUrl);
  const title = escapeHtml(initialTitle);
  const icon = escapeHtml(initialIcon);

  // Keep the same three-stage frame structure as PenguinProxy:
  // blob top -> shell frame -> srcdoc wrapper -> real HTTPS app frame.
  const mainDocument =
    '<!doctype html><html><head><meta charset="utf-8"><title>' + title + '</title>' +
    '<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}' +
    '#main{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head>' +
    '<body style="margin:0;background:#000"><iframe id="main" title="n3xn workspace" src="' + url +
    '" sandbox="' + SANDBOX + '" allow="' + ALLOW +
    '" referrerpolicy="no-referrer" allowfullscreen loading="eager" ' +
    'style="position:fixed;inset:0;width:100%;height:100%;border:0;margin:0"></iframe></body></html>';

  const wrapperDocument =
    '<!doctype html><html><head><meta charset="utf-8"><style>' +
    'html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}' +
    '#wrapper{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head>' +
    '<body style="margin:0"><iframe id="wrapper" title="n3xn nested workspace" sandbox="' +
    SANDBOX + '" allow="' + ALLOW + '" srcdoc="' + escapeHtml(mainDocument) +
    '" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe></body></html>';

  const shellFrameDocument =
    '<!doctype html><html><head><meta charset="utf-8"><style>' +
    'html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}' +
    '#stage{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head>' +
    '<body style="margin:0"><iframe id="stage" title="n3xn shell stage" sandbox="' +
    SANDBOX + '" allow="' + ALLOW + '" srcdoc="' + escapeHtml(wrapperDocument) +
    '" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>' +
    '<script>(function(){' +
    'var stage=document.getElementById("stage");' +
    'function sync(){try{' +
    'var wrapper=stage.contentDocument&&stage.contentDocument.getElementById("wrapper");' +
    'var main=wrapper&&wrapper.contentDocument&&wrapper.contentDocument.getElementById("main");' +
    'var doc=main&&main.contentDocument;if(!doc)return;' +
    'var title=doc.title||"n3xn VFS";' +
    'var icon=doc.querySelector("link[rel~=icon],link[rel=shortcut\\ icon]");' +
    'var href=icon?new URL(icon.getAttribute("href")||icon.href,doc.baseURI).href:"";' +
    'parent.postMessage({type:"n3xn-shell-identity",title:title,icon:href},"*");' +
    '}catch(e){}}' +
    'function attach(){try{' +
    'var wrapper=stage.contentDocument&&stage.contentDocument.getElementById("wrapper");' +
    'var main=wrapper&&wrapper.contentDocument&&wrapper.contentDocument.getElementById("main");' +
    'if(!main)return;main.addEventListener("load",function(){sync();try{' +
    'var doc=main.contentDocument;if(doc&&doc.documentElement){' +
    'new MutationObserver(sync).observe(doc.documentElement,{subtree:true,childList:true,characterData:true,attributes:true});}}catch(e){}});sync();' +
    '}catch(e){}}' +
    'stage.addEventListener("load",function(){attach();try{' +
    'var wrapper=stage.contentDocument.getElementById("wrapper");wrapper.addEventListener("load",attach);}catch(e){}});' +
    'setTimeout(attach,0);setTimeout(attach,80);setTimeout(attach,250);' +
    '})();<\/script></body></html>';

  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<title>' + title + '</title>' +
    '<link id="n3xn-shell-icon" rel="icon" href="' + icon + '">' +
    '<link id="n3xn-shell-shortcut-icon" rel="shortcut icon" href="' + icon + '">' +
    '<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}' +
    '#shell{position:fixed;inset:0;width:100%;height:100%;border:0;background:#000}</style>' +
    '</head><body><iframe id="shell" title="n3xn shell" sandbox="' + SANDBOX +
    '" allow="' + ALLOW + '" srcdoc="' + escapeHtml(shellFrameDocument) +
    '" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>' +
    '<script>(function(){' +
    'function apply(title,icon){if(title)document.title=String(title).slice(0,180);' +
    'if(icon&&/^(https?:|data:image\\/|blob:)/i.test(icon)){' +
    'var a=document.getElementById("n3xn-shell-icon"),b=document.getElementById("n3xn-shell-shortcut-icon");' +
    'if(a)a.href=icon;if(b)b.href=icon;}}' +
    'addEventListener("message",function(e){if(e.source!==document.getElementById("shell").contentWindow)return;' +
    'if(e.data&&e.data.type==="n3xn-shell-identity")apply(e.data.title,e.data.icon);});' +
    '})();<\/script></body></html>';
}

/** True inside the real HTTPS app frame created by the blob shell. */
export function isBlobShellFrame() {
  try {
    return window.top !== window.self ||
      new URL(location.href).searchParams.get(SHELL_FRAME_PARAM) === "1";
  } catch {
    return window.top !== window.self;
  }
}

/**
 * Launch the blob-top shell only when the browser reports an installed-like
 * display mode. Call before booting the main application.
 *
 * Returns true when navigation to the blob shell has been initiated.
 */
export function launchBlobTopShell({ appMode, title, icon } = {}) {
  if (!appMode?.installedLike || isBlobShellFrame() || window.top !== window.self) {
    return false;
  }

  const appUrl = new URL(location.href);
  appUrl.searchParams.set(SHELL_FRAME_PARAM, "1");

  const initialTitle = String(title || document.title || "n3xn VFS");
  const initialIcon = getIconHref(document, new URL("icons/icon-192.png", location.href).href);
  const html = shellDocument(appUrl.href, initialTitle, icon || initialIcon);
  const blobUrl = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));

  window.__n3xnBlobShellLaunching = true;
  try {
    location.replace(blobUrl);
    return true;
  } catch (error) {
    window.__n3xnBlobShellLaunching = false;
    URL.revokeObjectURL(blobUrl);
    console.warn("[n3xn shell] Could not launch blob top shell:", error);
    return false;
  }
}

/** Update the real browser tab chrome from the n3xn application frame. */
export function setShellIdentity({ title, icon } = {}) {
  try {
    if (title) document.title = String(title).slice(0, 180);
    if (icon) {
      const safe = String(icon);
      if (!/^(https?:|data:image\/|blob:)/i.test(safe)) return false;
      for (const rel of ["icon", "shortcut icon"]) {
        let node = document.querySelector('link[rel="' + rel + '"]');
        if (!node) {
          node = document.createElement("link");
          node.rel = rel;
          document.head.appendChild(node);
        }
        node.href = safe;
      }
    }
    return true;
  } catch {
    return false;
  }
}
