/**
 * Offline-friendly game / hub runners for n3xn.
 * Scripts prefer same-origin /__cdn__/ when SW is controlling the page.
 */

import * as fs from "./fs.js";
import { createBlobFromText } from "./runner.js";

function offlineCdnUrl(providerPath) {
  // Always emit an absolute same-origin URL. Relative /__cdn__/ paths break
  // when the rewritten HTML is opened as blob: or rendered through srcdoc.
  const origin = globalThis.location && globalThis.location.origin;
  if (!origin || origin === "null") return null;
  return origin.replace(/\/$/, "") + "/__cdn__/" + providerPath.replace(/^\/+/, "");
}

function cdn(path) {
  // path like npm/kaboom@3000.0.0/dist/kaboom.js
  const controlled = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  return (controlled && offlineCdnUrl("jsdelivr/" + path)) ||
    "https://cdn.jsdelivr.net/" + path;
}

function esm(path) {
  const controlled = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  return (controlled && offlineCdnUrl("esm/" + path)) ||
    "https://esm.sh/" + path;
}

/** Rewrite common CDN imports to absolute, current-origin offline proxy URLs. */
export function rewriteCdnImports(src, options = {}) {
  let s = String(src || "");
  if (options.saveResourcesOffline === false) return s;
  if (!(navigator.serviceWorker && navigator.serviceWorker.controller)) return s;

  // Keep the original base tag untouched when this file opts out of base
  // rewriting; generic CDN URL rewriting below would otherwise rewrite it.
  let preservedBaseTag = null;
  if (options.rewriteBaseUrls === false) {
    const match = s.match(/<base\b[^>]*>/i);
    if (match) {
      preservedBaseTag = match[0];
      s = s.replace(match[0], "__N3XN_PRESERVED_BASE_TAG__");
    }
  }

  const mappings = [
    ["https://cdn.jsdelivr.net/", "jsdelivr/"],
    ["https://esm.sh/", "esm/"],
    ["https://cdnjs.cloudflare.com/", "cdnjs/"],
    ["https://fonts.googleapis.com/", "gfonts/"],
    ["https://fonts.gstatic.com/", "gstatic/"],
  ];
  for (const [remote, provider] of mappings) {
    const localBase = offlineCdnUrl(provider);
    if (!localBase) continue;
    s = s.split(remote).join(localBase);
  }

  // A <base href> controls every relative URL in the document. Rewrite it
  // before the browser resolves offlineClient.js, images, audio, c2.js,
  // data files and other sibling assets.
  if (options.rewriteBaseUrls !== false) {
    s = s.replace(/(<base\b[^>]*?\bhref\s*=\s*)(["'])(https?:\/\/cdn\.jsdelivr\.net\/)([^"']*)(\2)/ig,
      (whole, prefix, quote, remote, rest) => {
        const local = offlineCdnUrl("jsdelivr/" + rest.replace(/^\/+/, ""));
        return local ? prefix + quote + local + quote : whole;
      });
  }

  // Normalize proxy URLs already present in source too. In particular, a
  // root-relative URL is not reliably resolvable from blob: and srcdoc bases.
  const absolutePrefix = offlineCdnUrl("");
  if (absolutePrefix) {
    s = s.replace(/(["'=(\s])\/__cdn__\//g, (match, lead) =>
      lead + absolutePrefix
    );
  }
  if (preservedBaseTag) s = s.replace("__N3XN_PRESERVED_BASE_TAG__", preservedBaseTag);
  return s;
}

const PACKS = {
  kaboom: {
    label: "Kaboom.js",
    scripts: [cdn("npm/kaboom@3000.1.17/dist/kaboom.js")],
    // also esm entry
    esm: esm("kaboom@3000.1.17"),
  },
  phaser: {
    label: "Phaser 3",
    scripts: [cdn("npm/phaser@3.80.1/dist/phaser.min.js")],
  },
  pixi: {
    label: "PixiJS",
    scripts: [cdn("npm/pixi.js@8.6.6/dist/pixi.min.js")],
  },
  three: {
    label: "Three.js",