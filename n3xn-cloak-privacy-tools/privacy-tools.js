/**
 * Privacy helpers for n3xn.
 *
 * These helpers report browser privacy signals and redact diagnostics. They do
 * not disguise the app, suppress management software, or claim anonymity.
 */
export function getPrivacyStatus() {
  let globalPrivacyControl = null;
  try { globalPrivacyControl = navigator.globalPrivacyControl === true; } catch {}
  let doNotTrack = null;
  try { doNotTrack = navigator.doNotTrack ?? globalThis.doNotTrack ?? null; } catch {}
  return Object.freeze({
    secureContext: !!globalThis.isSecureContext,
    globalPrivacyControl,
    doNotTrack: doNotTrack == null ? null : String(doNotTrack),
    cookiesEnabled: navigator.cookieEnabled !== false,
    referrerPolicy: document.querySelector('meta[name="referrer"]')?.content ||
      document.referrerPolicy || "browser-default",
    storageAvailable: !!navigator.storage,
    serviceWorkerAvailable: "serviceWorker" in navigator,
    note: "Browser signals only; these do not indicate whether a device or network is monitored."
  });
}

/** Remove URL query strings and fragments before adding URLs to diagnostic logs. */
export function redactUrl(input) {
  try {
    const url = new URL(String(input), location.href);
    url.search = "";
    url.hash = "";
    return url.href;
  } catch {
    return "[invalid URL]";
  }
}

/** Return a safe, compact diagnostic snapshot without cookies or stored file data. */
export function createPrivacyDiagnosticSnapshot() {
  const status = getPrivacyStatus();
  return {
    timestamp: new Date().toISOString(),
    origin: location.origin,
    page: location.pathname,
    privacy: status,
    userAgent: navigator.userAgent || "unavailable",
  };
}
