const WORKER_ROOT = new URL("../workers/", import.meta.url);
export function resolveWorkerUrl(relativePath) {
  const url = new URL(relativePath, WORKER_ROOT);
  if (url.origin !== location.origin || !url.pathname.startsWith(WORKER_ROOT.pathname)) throw new Error("Intelligence workers must be same-origin local assets");
  return url;
}
export async function verifyWorkerAsset(url) {
  const response = await fetch(url, { cache: "only-if-cached", mode: "same-origin" }).catch(() => null);
  if (!response?.ok) throw new Error("Offline worker asset is not cached locally: " + new URL(url).pathname);
  return true;
}
export async function createIntelligenceWorker(relativePath = "analysis.worker.js", options = {}) {
  if (typeof Worker !== "function") throw new Error("Dedicated Workers are unavailable");
  const url = resolveWorkerUrl(relativePath);
  if (options.requireController !== false && "serviceWorker" in navigator && !navigator.serviceWorker.controller) {
    throw new Error("The VFS service worker is not controlling this page yet; reload after it activates");
  }
  if (options.verifyCached !== false) await verifyWorkerAsset(url);
  return new Worker(url, { type: "module", name: options.name || "n3xn-intelligence" });
}
