const STANDARD = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const DEXX_ALPHABET = "qZ7mL0xV2aN9pR5tW1bK8cD3eF6gH4jUoYisXvGzJkQdTnMhCwPufBrAElO+I!@#";
const HEADER = "DEXX1:";
function checksum(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromBase64Url(value) {
  let base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  base64 += "=".repeat((4 - base64.length % 4) % 4);
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
export function encodeDexxFile(value) {
  if (STANDARD.length !== DEXX_ALPHABET.length || new Set(DEXX_ALPHABET).size !== 64) throw new Error("Invalid Dexx alphabet configuration");
  const json = JSON.stringify(value);
  const encoded = toBase64Url(json);
  let mapped = "";
  for (const char of encoded) mapped += DEXX_ALPHABET[STANDARD.indexOf(char)];
  return HEADER + checksum(json) + ":" + mapped;
}
export function decodeDexxFile(source) {
  const raw = String(source || "").trim();
  if (!raw.startsWith(HEADER)) throw new Error("Not a supported Dexx .dexX file");
  const split = raw.indexOf(":", HEADER.length);
  if (split < 0) throw new Error("Malformed Dexx file header");
  const expected = raw.slice(HEADER.length, split);
  const encoded = raw.slice(split + 1).replace(/\s+/g, "");
  if (!/^[0-9a-f]{8}$/i.test(expected) || encoded.length > 32 * 1024 * 1024) throw new Error("Invalid or oversized Dexx file");
  let base64 = "";
  for (const char of encoded) {
    const index = DEXX_ALPHABET.indexOf(char);
    if (index < 0) throw new Error("Dexx file contains an unknown alphabet character");
    base64 += STANDARD[index];
  }
  const json = fromBase64Url(base64);
  if (checksum(json) !== expected.toLowerCase()) throw new Error("Dexx file integrity check failed");
  const value = JSON.parse(json);
  if (!value || value.format !== "dexx" || value.version !== 1) throw new Error("Unsupported Dexx file version");
  return value;
}
export function downloadDexxFile(value, filename = "Dexx-export.dexX") {
  const blob = new Blob([encodeDexxFile(value)], { type: "application/x-dexx" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".dexX") ? filename : filename + ".dexX";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
