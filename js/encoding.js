/**
 * Per-file text encoding helpers.
 * Binary payloads stay byte-for-byte intact; text files carry their encoding
 * in VFS metadata. TextEncoder is UTF-8 only, so UTF-16 and legacy single-byte
 * output are handled explicitly instead of silently mis-encoding a save.
 */
const CP1252 = [0x20AC,0x81,0x201A,0x192,0x201E,0x2026,0x2020,0x2021,0x2C6,0x2030,0x160,0x2039,0x152,0x8D,0x17D,0x8F,0x90,0x2018,0x2019,0x201C,0x201D,0x2022,0x2013,0x2014,0x2DC,0x2122,0x161,0x203A,0x153,0x9D,0x17E,0x178];
const CP1252_REVERSE = new Map(CP1252.map((code, i) => [code, i + 0x80]));

export const TEXT_ENCODINGS = [
  { id: "utf-8", label: "UTF-8" },
  { id: "utf-16le", label: "UTF-16 LE" },
  { id: "utf-16be", label: "UTF-16 BE" },
  { id: "windows-1252", label: "Windows-1252" },
  { id: "iso-8859-1", label: "ISO-8859-1" },
];

export function detectTextEncoding(input, declared) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
  if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) return { encoding: "utf-8", bom: true };
  if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) return { encoding: "utf-16le", bom: true };
  if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) return { encoding: "utf-16be", bom: true };
  if (declared && TEXT_ENCODINGS.some((item) => item.id === String(declared).toLowerCase())) return { encoding: String(declared).toLowerCase(), bom: false };
  const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
  let evenZero = 0, oddZero = 0;
  for (let i = 0; i < sample.length; i++) if (sample[i] === 0) (i % 2 ? oddZero++ : evenZero++);
  if (sample.length > 8 && oddZero / sample.length > 0.25 && evenZero / sample.length < 0.05) return { encoding: "utf-16le", bom: false };
  if (sample.length > 8 && evenZero / sample.length > 0.25 && oddZero / sample.length < 0.05) return { encoding: "utf-16be", bom: false };
  return { encoding: "utf-8", bom: false };
}

export function decodeText(input, encoding = "utf-8") {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
  const label = String(encoding || "utf-8").toLowerCase();
  if (label === "iso-8859-1") {
    let out = "";
    for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return out.charCodeAt(0) === 0xFEFF ? out.slice(1) : out;
  }
  const normalized = label === "windows-1252" ? "windows-1252" : label;
  try { return new TextDecoder(normalized, { fatal: false }).decode(bytes); }
  catch (error) { throw new Error("Unsupported text encoding '" + label + "': " + error.message); }
}

export function encodeText(value, encoding = "utf-8", bom = false) {
  const text = String(value);
  const label = String(encoding || "utf-8").toLowerCase();
  let bytes;
  if (label === "utf-8") {
    bytes = new TextEncoder().encode(text);
    if (bom) { const out = new Uint8Array(bytes.length + 3); out.set([0xEF,0xBB,0xBF]); out.set(bytes, 3); return out; }
    return bytes;
  }
  if (label === "utf-16le" || label === "utf-16be") {
    const little = label === "utf-16le";
    const out = new Uint8Array(text.length * 2 + (bom ? 2 : 0));
    let offset = 0;
    if (bom) { out[0] = little ? 0xFF : 0xFE; out[1] = little ? 0xFE : 0xFF; offset = 2; }
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      out[offset++] = little ? code & 255 : code >>> 8;
      out[offset++] = little ? code >>> 8 : code & 255;
    }
    return out;
  }
  if (label === "windows-1252" || label === "iso-8859-1") {
    bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (label === "iso-8859-1") {
        if (code > 255) throw new Error("Character U+" + code.toString(16).toUpperCase() + " cannot be represented in ISO-8859-1.");
        bytes[i] = code;
      } else if (code <= 0x7F || (code >= 0xA0 && code <= 0xFF)) {
        bytes[i] = code;
      } else if (CP1252_REVERSE.has(code)) {
        bytes[i] = CP1252_REVERSE.get(code);
      } else {
        throw new Error("Character U+" + code.toString(16).toUpperCase() + " cannot be represented in Windows-1252.");
      }
    }
    return bytes;
  }
  throw new Error("Saving as '" + label + "' is not supported by the built-in encoder. Choose UTF-8, UTF-16, Windows-1252, or ISO-8859-1.");
}

export function isProbablyText(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
  const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
  if (!sample.length) return true;
  if (sample.length >= 2 && ((sample[0] === 0xFF && sample[1] === 0xFE) || (sample[0] === 0xFE && sample[1] === 0xFF))) return true;
  if (sample.length >= 3 && sample[0] === 0xEF && sample[1] === 0xBB && sample[2] === 0xBF) return true;
  let evenZero = 0, oddZero = 0;
  for (let i = 0; i < sample.length; i++) if (sample[i] === 0) (i % 2 ? oddZero++ : evenZero++);
  if (sample.length > 8 && ((oddZero / sample.length > 0.2 && evenZero / sample.length < 0.05) || (evenZero / sample.length > 0.2 && oddZero / sample.length < 0.05))) return true;
  let controls = 0;
  for (const byte of sample) {
    if (byte === 0) return false;
    if ((byte < 7 || (byte > 13 && byte < 32)) && byte !== 9 && byte !== 10 && byte !== 13) controls++;
  }
  return controls / sample.length < 0.02;
}
