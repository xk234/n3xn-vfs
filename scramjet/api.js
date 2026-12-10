/**
 * Public app-facing Dexx Proxy API.
 * Import this from n3xn apps instead of depending on browser-shell internals.
 */
import * as runtime from "../js/offline-proxy.js";

export const initialize = runtime.initialize;
export const setWisp = runtime.setWisp;
export const isUrlShuffleEnabled = runtime.isUrlShuffleEnabled;
export const setUrlShuffleEnabled = runtime.setUrlShuffleEnabled;
export const createFrame = runtime.createFrame;
export const openUrl = runtime.openUrl;
export const injectScript = runtime.injectScript;
export const injectStyle = runtime.injectStyle;
export const evaluate = runtime.evaluate;
export const registerInitScript = runtime.registerInitScript;
export const onFrameLoad = runtime.onFrameLoad;
export const getStatus = runtime.getStatus;
export const getController = runtime.getController;
export const getBareMuxConnection = runtime.getBareMuxConnection;

export const vfsUrl = runtime.vfsUrl;

/**
 * Create a proxied app frame and attach app-specific hooks before navigation.
 * CSP on the target site may still restrict inline script/style injection.
 */
export async function createApp({ container, url = "", title = "n3xn app", allow, script, style, onLoad } = {}) {
  if (!container) throw new TypeError("createApp requires a container");
  const frame = await runtime.createFrame(container, "", { title, allow });
  const iframe = frame.frame || frame.iframe || frame;
  const handleLoad = () => {
    try { if (style) runtime.injectStyle(frame, style, { id: "n3xn-app-style" }); } catch (error) { console.warn("[n3xn app] style injection failed", error); }
    try { if (script) runtime.injectScript(frame, script, { id: "n3xn-app-script" }); } catch (error) { console.warn("[n3xn app] script injection failed", error); }
    try { onLoad?.({ frame, iframe, url: iframe.src }); } catch (error) { console.warn("[n3xn app] load hook failed", error); }
  };
  iframe.addEventListener("load", handleLoad);
  if (url) {
    const value = String(url);
    if (/^(?:file|vfs|n3xn):\/\//i.test(value)) iframe.src = runtime.vfsUrl(value);
    else frame.go(value);
  }
  return frame;
}

export const N3xnProxy = Object.freeze({
  initialize, setWisp, isUrlShuffleEnabled, setUrlShuffleEnabled, createFrame, openUrl, injectScript, injectStyle, evaluate,
  registerInitScript, onFrameLoad, getStatus, getController, getBareMuxConnection,
  createApp, vfsUrl
});

if (typeof window !== "undefined") {
  window.n3xn = window.n3xn || {};
  window.n3xn.proxy = N3xnProxy;
  window["$n3xn-proxy"] = N3xnProxy;
  try { delete window.n3xn.scramjet; } catch (_) {}
}
