/**
 * n3xn device capability detection.
 *
 * Reports browser capabilities, not security guarantees. Platform names are
 * best-effort hints because browsers may reduce or spoof user-agent details.
 */
const has = (value) => typeof value !== "undefined" && value !== null;

function safeMatchMedia(query) {
  try { return !!globalThis.matchMedia?.(query).matches; } catch { return false; }
}

function detectPlatform() {
  const ua = navigator.userAgent || "";
  const raw = navigator.userAgentData?.platform || navigator.platform || "";
  const p = String(raw).toLowerCase();
  const isChromeOS = /cros/.test(ua) || /chrome.?os/.test(p);
  const isWindows = /win/.test(p) || /windows/.test(ua);
  const isMacOS = /mac/.test(p) || /macintosh|mac os/.test(ua);
  const isAndroid = /android/.test(ua) || /android/.test(p);
  const isIOS = /iphone|ipad|ipod/.test(ua) || (/mac/.test(p) && navigator.maxTouchPoints > 1);
  const isLinux = !isChromeOS && !isAndroid && !isIOS && (/linux/.test(p) || /linux/.test(ua));
  return {
    name: isChromeOS ? "ChromeOS" : isWindows ? "Windows" : isMacOS ? "macOS" :
      isIOS ? "iOS" : isAndroid ? "Android" : isLinux ? "Linux" : "Unknown",
    isChromeOS, isWindows, isMacOS, isAndroid, isIOS, isLinux,
    isMobile: /mobile|android|iphone|ipod/i.test(ua) || (isIOS && !/ipad/i.test(ua)),
    isTablet: /ipad|tablet/i.test(ua) || (isAndroid && !/mobile/i.test(ua)),
  };
}

export function getDeviceSupportSync() {
  const ua = navigator.userAgent || "";
  const platform = detectPlatform();
  const isChromium = /chrome|chromium|crios|edg\//i.test(ua) && !/firefox|fxios|opr\//i.test(ua);
  const isFirefox = /firefox|fxios/i.test(ua);
  const isSafari = /safari/i.test(ua) && !isChromium && !isFirefox;
  const displayModes = ["fullscreen", "window-controls-overlay", "standalone", "minimal-ui", "browser"];
  const displayModeSupport = Object.fromEntries(displayModes.map((mode) => [
    mode, safeMatchMedia("(display-mode: " + mode + ")")
  ]));

  return {
    platform,
    browser: { isChromium, isFirefox, isSafari },
    input: {
      pointerEvents: has(globalThis.PointerEvent),
      touch: (navigator.maxTouchPoints || 0) > 0,
      coarsePointer: safeMatchMedia("(pointer: coarse)"),
      finePointer: safeMatchMedia("(pointer: fine)"),
      hover: safeMatchMedia("(hover: hover)"),
      maxTouchPoints: navigator.maxTouchPoints || 0,
    },
    display: {
      ...displayModeSupport,
      standalone: displayModeSupport.standalone || navigator.standalone === true,
      fullscreenElement: !!document.fullscreenElement,
      windowControlsOverlayAPI: !!navigator.windowControlsOverlay?.getTitlebarAreaRect,
      windowControlsOverlayVisible: !!navigator.windowControlsOverlay?.visible,
      fullscreenAPI: !!document.documentElement?.requestFullscreen,
      visualViewport: has(globalThis.visualViewport),
    },
    apis: {
      serviceWorker: "serviceWorker" in navigator,
      indexedDB: has(globalThis.indexedDB),
      opfs: !!navigator.storage?.getDirectory,
      storageEstimate: !!navigator.storage?.estimate,
      storagePersist: !!navigator.storage?.persist,
      fileSystemAccess: !!globalThis.showOpenFilePicker && !!globalThis.showSaveFilePicker,
      broadcastChannel: has(globalThis.BroadcastChannel),
      webCrypto: !!globalThis.crypto?.subtle,
      webGL2: (() => {
        try { return !!document.createElement("canvas").getContext("webgl2"); }
        catch { return false; }
      })(),
      resizeObserver: has(globalThis.ResizeObserver),
      intersectionObserver: has(globalThis.IntersectionObserver),
      webLocks: !!navigator.locks?.request,
    },
    environment: {
      secureContext: !!globalThis.isSecureContext,
      cookiesEnabled: navigator.cookieEnabled !== false,
      onlineHint: navigator.onLine !== false,
      userAgentReduced: !!navigator.userAgentData,
    },
  };
}

export async function getDeviceSupport() {
  const result = getDeviceSupportSync();
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (estimate) result.storage = {
      quota: Number.isFinite(estimate.quota) ? estimate.quota : null,
      usage: Number.isFinite(estimate.usage) ? estimate.usage : null,
    };
  } catch { result.storage = null; }
  try { result.storage = { ...(result.storage || {}), persisted: await navigator.storage.persisted() }; }
  catch { result.storage = { ...(result.storage || {}), persisted: null }; }
  return result;
}

export function watchDeviceSupport(callback) {
  if (typeof callback !== "function") throw new TypeError("callback must be a function");
  const queries = ["(display-mode: standalone)", "(display-mode: minimal-ui)",
    "(display-mode: fullscreen)", "(pointer: coarse)", "(hover: hover)"];
  const listeners = [];
  const notify = () => callback(getDeviceSupportSync());
  for (const query of queries) {
    try {
      const mql = matchMedia(query);
      const handler = notify;
      mql.addEventListener?.("change", handler);
      if (!mql.addEventListener) mql.addListener?.(handler);
      listeners.push(() => {
        mql.removeEventListener?.("change", handler);
        if (!mql.removeEventListener) mql.removeListener?.(handler);
      });
    } catch {}
  }
  globalThis.addEventListener?.("resize", notify, { passive: true });
  return () => {
    listeners.forEach((off) => off());
    globalThis.removeEventListener?.("resize", notify);
  };
}
