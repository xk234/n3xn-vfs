const WORKER_ROOT = new URL("../workers/", import.meta.url);
export function resolveWorkerUrl(relativePath) {
  const url = new URL(relativePath, WORKER_ROOT);
  if (url.origin !== location.origin || !url.pathname.startsWith(WORKER_ROOT.pathname) || !(url.pathname.endsWith(".js") || url.pathname.endsWith(".mjs"))) {
    throw new Error("Intelligence workers must be JavaScript assets inside the same-origin local worker directory");
  }
  return url;
}
async function waitForController(timeoutMs = 6000) {
  if (navigator.serviceWorker?.controller) return true;
  if (!("serviceWorker" in navigator)) return false;
  return new Promise(resolve => {
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener("controllerchange", onChange);
      resolve(!!(value && navigator.serviceWorker.controller));
    };
    const onChange = () => finish(true);
    const timer = setTimeout(() => finish(false), Math.max(250, timeoutMs));
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
  });
}
export async function verifyWorkerAsset(url) {
  const target = new URL(url);
  if (target.origin !== location.origin || !target.pathname.startsWith(WORKER_ROOT.pathname)) {
    throw new Error("Refusing to verify a non-local Intelligence worker asset");
  }
  const response = await fetch(target.href, { cache: "only-if-cached", mode: "same-origin", credentials: "same-origin" }).catch(() => null);
  if (!response?.ok) throw new Error("Offline worker asset is not cached locally: " + target.pathname);
  const type = (response.headers.get("content-type") || "").toLowerCase();
  if (type.includes("text/html") || type.includes("application/json")) throw new Error("Worker asset resolved to a non-executable response: " + target.pathname);
  return true;
}
export async function createIntelligenceWorker(relativePath = "analysis.worker.js", options = {}) {
  if (typeof Worker !== "function") throw new Error("Dedicated Workers are unavailable");
  const url = resolveWorkerUrl(relativePath);
  if (options.requireController !== false) {
    const controlled = await waitForController(options.controllerTimeout || 6000);
    if (!controlled) throw new Error("The VFS service worker is not controlling this page yet; reload after it activates");
  }
  if (options.verifyCached !== false) await verifyWorkerAsset(url);
  try {
    return new Worker(url, { type: "module", name: options.name || "n3xn-intelligence" });
  } catch (error) {
    throw new Error("Could not start local Intelligence worker " + url.pathname + ": " + (error?.message || error));
  }
}
