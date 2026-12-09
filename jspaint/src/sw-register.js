/* Register a narrowly scoped JS Paint worker without touching the parent app cache. */
(() => {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  navigator.serviceWorker.register(new URL("../sw.js", import.meta.url), { scope: "./" })
    .then((registration) => console.info("[xkpaint] scoped offline worker ready", registration.scope))
    .catch((error) => console.warn("[xkpaint] offline worker registration failed", error));
})();
