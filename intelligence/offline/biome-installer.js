import { idbGet, idbPut } from "./database.js";

export const BIOME_VERSION = "2.6.11";
export const BIOME_TOOL_CACHE = "n3xn-intelligence-tools-v1";
const PACKAGE_NAME = "@biomejs/wasm-web";
const LOCAL_ROOT = "/__n3xn_intelligence__/biome/" + BIOME_VERSION + "/";
const PACKAGE_FILES = [
  { name: "biome_wasm.js", type: "text/javascript; charset=utf-8" },
  { name: "biome_wasm_bg.wasm", type: "application/wasm" },
  { name: "biome_wasm.d.ts", type: "text/plain; charset=utf-8" }
];

function report(onProgress, phase, detail = {}) {
  try { onProgress?.({ tool: "biome", version: BIOME_VERSION, phase, ...detail }); } catch (_) {}
}
function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
function readTarString(bytes, start, length) {
  const slice = bytes.subarray(start, start + length);
  const end = slice.indexOf(0);
  return new TextDecoder().decode(end < 0 ? slice : slice.subarray(0, end)).trim();
}
function readTarOctal(bytes, start, length) {
  const value = readTarString(bytes, start, length).replace(/[^0-7].*$/, "");
  return value ? parseInt(value, 8) : 0;
}
function extractTarFiles(bytes) {
  const wanted = new Map(PACKAGE_FILES.map(file => ["package/" + file.name, file]));
  const found = new Map();
  for (let offset = 0; offset + 512 <= bytes.length;) {
    const header = bytes.subarray(offset, offset + 512);
    if (header.every(value => value === 0)) break;
    const name = readTarString(header, 0, 100);
    const prefix = readTarString(header, 345, 155);
    const path = prefix ? prefix + "/" + name : name;
    const size = readTarOctal(header, 124, 12);
    const start = offset + 512;
    const end = start + size;
    if (end > bytes.length) throw new Error("Biome package tarball is truncated");
    const file = wanted.get(path);
    if (file) found.set(file.name, bytes.slice(start, end));
    offset = start + Math.ceil(size / 512) * 512;
  }
  for (const file of PACKAGE_FILES) if (!found.has(file.name)) throw new Error("Biome package is missing " + file.name);
  return found;
}
async function fetchVerifiedPackage(onProgress) {
  const metadataUrl = "https://registry.npmjs.org/%40biomejs%2fwasm-web/" + BIOME_VERSION;
  const metadataResponse = await fetch(metadataUrl, { cache: "no-store", mode: "cors" });
  if (!metadataResponse.ok) throw new Error("npm registry metadata request failed: HTTP " + metadataResponse.status);
  const metadata = await metadataResponse.json();
  if (metadata.version !== BIOME_VERSION || metadata.name !== PACKAGE_NAME) throw new Error("npm returned an unexpected Biome package version");
  const integrity = String(metadata.dist?.integrity || "").split(/\s+/).find(value => value.startsWith("sha512-"));
  if (!integrity) throw new Error("Biome package metadata does not provide SHA-512 integrity");
  const tarballUrl = metadata.dist?.tarball;
  if (!tarballUrl) throw new Error("Biome package tarball URL is missing");
  report(onProgress, "download", { asset: "package", message: "Downloading the pinned npm package…" });
  const tarballResponse = await fetch(tarballUrl, { cache: "no-store", mode: "cors" });
  if (!tarballResponse.ok) throw new Error("Biome package download failed: HTTP " + tarballResponse.status);
  const tarball = await tarballResponse.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-512", tarball));
  const expected = integrity.slice("sha512-".length);
  if (bytesToBase64(digest) !== expected) throw new Error("Biome package integrity verification failed");
  if (typeof DecompressionStream !== "function") throw new Error("This browser cannot decompress the verified Biome package archive");
  const decompressedStream = new Blob([tarball]).stream().pipeThrough(new DecompressionStream("gzip"));
  const archive = new Uint8Array(await new Response(decompressedStream).arrayBuffer());
  return { files: extractTarFiles(archive), integrity, metadata };
}

export async function isBiomeInstalled() {
  try {
    const installed = await idbGet("tools", "biome");
    if (!installed || installed.status !== "installed" || installed.version !== BIOME_VERSION ||
        installed.package !== PACKAGE_NAME || !String(installed.integrity || "").startsWith("sha512-")) return false;
    const cache = await caches.open(BIOME_TOOL_CACHE);
    for (const file of PACKAGE_FILES) {
      const response = await cache.match(new URL(LOCAL_ROOT + file.name, location.origin).href);
      if (!response || !response.ok ||
          response.headers.get("X-N3XN-Tool") !== "biome" ||
          response.headers.get("X-N3XN-Tool-Version") !== BIOME_VERSION ||
          response.headers.get("X-N3XN-Tool-Integrity") !== installed.integrity) return false;
      if (file.name.endsWith(".wasm") && !(response.headers.get("Content-Type") || "").includes("application/wasm")) return false;
    }
    return true;
  } catch (_) { return false; }
}

export async function installBiomeWasm({ force = false, onProgress } = {}) {
  if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) {
    throw new Error("The n3xn service worker must control this page before installing offline tools. Reload the VFS and retry.");
  }
  if (!("caches" in globalThis) || !("indexedDB" in globalThis)) throw new Error("Cache Storage and IndexedDB are required for offline tool installation");
  if (!force && await isBiomeInstalled()) {
    const previous = await idbGet("tools", "biome") || {};
    const existing = {
      ...previous,
      id: "biome", version: BIOME_VERSION, package: PACKAGE_NAME,
      license: previous.license || "MIT OR Apache-2.0",
      lastVerifiedAt: Date.now(),
      assets: PACKAGE_FILES.map(file => LOCAL_ROOT + file.name),
      runtime: "wasm-worker", status: "installed", verifiedExisting: true
    };
    await idbPut("tools", existing);
    report(onProgress, "already-installed", { message: "Biome WASM " + BIOME_VERSION + " is already cached locally." });
    return { ...existing, alreadyInstalled: true };
  }
  report(onProgress, "start", { message: "Verifying the pinned Biome package…" });
  const { files, integrity, metadata } = await fetchVerifiedPackage(onProgress);
  const cache = await caches.open(BIOME_TOOL_CACHE);
  const written = [];
  try {
    for (const file of PACKAGE_FILES) {
      const bytes = files.get(file.name);
      const url = new URL(LOCAL_ROOT + file.name, location.origin);
      await cache.put(url.href, new Response(bytes, {
        status: 200,
        headers: {
          "Content-Type": file.type,
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-N3XN-Tool": "biome",
          "X-N3XN-Tool-Version": BIOME_VERSION,
          "X-N3XN-Tool-Integrity": integrity
        }
      }));
      written.push(url.href);
      report(onProgress, "asset-cached", { asset: file.name, bytes: bytes.byteLength });
    }
    for (const file of PACKAGE_FILES) {
      const url = new URL(LOCAL_ROOT + file.name, location.origin);
      const response = await fetch(url.href, { cache: "no-store", mode: "same-origin" });
      if (!response.ok || response.headers.get("X-N3XN-Tool-Version") !== BIOME_VERSION || response.headers.get("X-N3XN-Tool-Integrity") !== integrity) throw new Error("Service worker could not verify installed Biome asset " + file.name + " (HTTP " + response.status + ")");
    }
    const record = {
      id: "biome",
      version: BIOME_VERSION,
      package: PACKAGE_NAME,
      license: metadata.license || "MIT OR Apache-2.0",
      integrity,
      installedAt: Date.now(),
      assets: PACKAGE_FILES.map(file => LOCAL_ROOT + file.name),
      runtime: "wasm-worker",
      status: "installed"
    };
    await idbPut("tools", record);
    report(onProgress, "complete", { message: "Biome WASM " + BIOME_VERSION + " installed and verified for offline use." });
    return record;
  } catch (error) {
    for (const url of written) { try { await cache.delete(url); } catch (_) {} }
    report(onProgress, "error", { message: error.message || String(error) });
    throw error;
  }
}
