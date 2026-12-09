/* JS Paint scoped offline cache. Isolated from the parent n3xn shell. */
const CACHE = "xkpaint-shell-v3";
const BASE = new URL("./", self.registration.scope).pathname;
const PRECACHE = ["./","./index.html","./manifest.webmanifest","./favicon.ico","./styles/normalize.css","./styles/layout.css","./styles/void-neon.css","./styles/void-tool-icons.css","./styles/upgrade-overrides.css","./styles/void-tabs.css","./styles/themes/modern-dark.css","./src/theme.js","./src/void-quality.js","./src/void-extras.js","./src/void-vfs.js","./src/void-tabs.js","./src/interaction-fix.js","./src/sw-register.js","./src/n3xn-eruda.js","./lib/jquery-3.4.1.min.js","./lib/os-gui/MenuBar.js"];
self.addEventListener("install", (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE).catch((error) => console.warn("[xkpaint sw] partial precache", error))).then(() => self.skipWaiting())));
self.addEventListener("activate", (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("xkpaint-shell-") && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).then((res) => { if (res.ok) caches.open(CACHE).then((cache) => cache.put(req, res.clone())); return res; })
      .catch(async () => (await caches.match(req)) || (await caches.match("./index.html")) || (await caches.match("./")) || new Response("JS Paint is not available offline yet.", { status: 503 })));
    return;
  }
  event.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(req);
    if (cached) return cached;
    try {
      const response = await fetch(req);
      if (response.ok && response.type !== "opaque") await cache.put(req, response.clone());
      return response;
    } catch (_) {
      return new Response("JS Paint asset unavailable offline: " + url.pathname, { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  }));
});
