/* Optional p5.js runtime. The library is loaded only when a p5 command is used. */
let loading = null;

function loadP5() {
  if (window.p5) return Promise.resolve(window.p5);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("../__cdn__/jsdelivr/npm/p5@1.11.1/lib/p5.min.js", import.meta.url).href;
    script.async = true;
    script.onload = () => window.p5 ? resolve(window.p5) : reject(new Error("p5.js loaded without exposing window.p5"));
    script.onerror = () => reject(new Error("Could not load the locally cached p5.js runtime"));
    document.head.appendChild(script);
  }).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

export default async function init(api) {
  api.registerPlugin({
    id: "p5-runtime",
    name: "p5.js Creative Runtime",
    version: "1.11.1",
    description: "Optional p5.js sketch runtime, loaded from the same-origin offline cache only when requested."
  });
  api.registerCommand("p5.load", loadP5, { label: "Load p5.js runtime" });
  api.registerCommand("p5.createSketch", async ({ mount, setup, draw } = {}) => {
    const P5 = await loadP5();
    const host = typeof mount === "string" ? document.querySelector(mount) : mount;
    if (!host) throw new Error("A sketch mount element is required");
    return new P5((p) => {
      if (typeof setup === "function") p.setup = () => setup(p);
      if (typeof draw === "function") p.draw = () => draw(p);
    }, host);
  }, { label: "Create p5.js sketch" });
}
