/**
 * n3xn VFS v4 — OPFS encrypted file payloads + IndexedDB metadata + localStorage account index
 */

import { encrypt, decrypt, deriveKey, toBase64, fromBase64, hashPassword, verifyPassword } from "./crypto.js";
import { compressForStorage, decompressFromStorage, getCompressionLevel } from "./compress.js";
import { decodeText, detectTextEncoding } from "./encoding.js";

const DB_NAME = "n3xn_vfs_v2";
const DB_VERSION = 1;
const STORE_FILES = "files";
const STORE_META = "meta";

let db = null;
let currentUser = null;
let currentPassword = null;

function encodeOpfsSegment(value) {
  return encodeURIComponent(String(value)).replace(/\./g, "%2E");
}

async function opfsFileHandle(path, create = false) {
  if (!navigator.storage || typeof navigator.storage.getDirectory !== "function") {
    throw new Error("OPFS is not supported in this browser");
  }
  const parts = String(path).split("/").filter(Boolean);
  if (!parts.length || parts.some((part) => part === "." || part === "..")) {
    throw new Error("Invalid OPFS file path");
  }
  const root = await navigator.storage.getDirectory();
  let dir = await root.getDirectoryHandle("n3xn-vfs", { create: true });
  dir = await dir.getDirectoryHandle("accounts", { create: true });
  dir = await dir.getDirectoryHandle(encodeOpfsSegment(currentUser), { create: true });
  for (const part of parts.slice(0, -1)) {
    dir = await dir.getDirectoryHandle(encodeOpfsSegment(part), { create });
  }
  return dir.getFileHandle(encodeOpfsSegment(parts[parts.length - 1]), { create });
}

async function writeEncryptedToOPFS(path, bytes) {
  const handle = await opfsFileHandle(path, true);
  const writable = await handle.createWritable({ keepExistingData: false });
  try {
    await writable.write(bytes);
    await writable.close();
  } catch (error) {
    try { await writable.abort(); } catch (_) {}
    throw error;
  }
}

async function writeBase64ToOPFS(path, base64) {
  const handle = await opfsFileHandle(path, true);
  const writable = await handle.createWritable({ keepExistingData: false });
  const sliceSize = 4 * 1024 * 1024; // divisible by four for base64 boundaries
  try {
    for (let offset = 0; offset < base64.length; offset += sliceSize) {
      const binary = atob(base64.slice(offset, offset + sliceSize));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      await writable.write(bytes);
    }
    await writable.close();
  } catch (error) {
    try { await writable.abort(); } catch (_) {}
    throw error;
  }
}

async function readEncryptedFromOPFS(path) {
  const handle = await opfsFileHandle(path, false);
  const file = await handle.getFile();
  return new Uint8Array(await file.arrayBuffer());
}

const OPFS_CHUNK_MAGIC_V1 = new TextEncoder().encode("N3XNCH01");
const OPFS_CHUNK_MAGIC_V2 = new TextEncoder().encode("N3XNCH02");
const OPFS_CHUNK_SIZE = 4 * 1024 * 1024;

function concatBytes(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function getChunkFormat(bytes) {
  if (!bytes || bytes.length < 8) return 0;
  const matches = (magic) => magic.every((value, index) => bytes[index] === value);
  if (matches(OPFS_CHUNK_MAGIC_V2)) return 2;
  if (matches(OPFS_CHUNK_MAGIC_V1)) return 1;
  return 0;
}
function hasChunkMagic(bytes) { return getChunkFormat(bytes) !== 0; }

function reportStorageProgress(path, completed, total, phase = "encrypting") {
  if (typeof window === "undefined") return;
  const detail = { path, phase, completed, total, percent: total ? Math.min(100, Math.round(completed / total * 100)) : 0, updated: Date.now() };
  window.__n3xnStorageProgress = detail;
  try { window.dispatchEvent(new CustomEvent("n3xn-storage-progress", { detail })); } catch (_) {}
}

async function encryptBlobToOPFS(path, blob, password) {
  if (!blob.stream) throw new Error("Streaming Blob support is unavailable");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt);
  const handle = await opfsFileHandle(path, true);
  const writable = await handle.createWritable({ keepExistingData: false });
  let chunkIndex = 0;
  let completed = 0;
  const writeChunk = async (plain) => {
    // Compress each bounded plaintext chunk independently; the compressor
    // keeps its envelope only when it actually shrinks the chunk.
    const packed = await compressForStorage(plain, getCompressionLevel());
    const payload = packed.data;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aad = new Uint8Array(9);
    const aadView = new DataView(aad.buffer);
    aadView.setUint32(0, chunkIndex++, false);
    aadView.setUint32(4, payload.length, false);
    aad[8] = 2;
    const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, payload));
    const size = new Uint8Array(4);
    new DataView(size.buffer).setUint32(0, payload.length, false);
    await writable.write(size);
    await writable.write(iv);
    await writable.write(cipher);
    completed += plain.length;
    reportStorageProgress(path, completed, blob.size, "compressing/encrypting");
  };
  try {
    await writable.write(OPFS_CHUNK_MAGIC_V2);
    await writable.write(salt);
    reportStorageProgress(path, 0, blob.size, "compressing/encrypting");
    const reader = blob.stream().getReader();
    const parts = [];
    let buffered = 0;
    let firstOffset = 0;
    const take = (length) => {
      const out = new Uint8Array(length);
      let written = 0;
      while (written < length) {
        const first = parts[0];
        const count = Math.min(length - written, first.length - firstOffset);
        out.set(first.subarray(firstOffset, firstOffset + count), written);
        written += count;
        firstOffset += count;
        buffered -= count;
        if (firstOffset >= first.length) { parts.shift(); firstOffset = 0; }
      }
      return out;
    };
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      if (chunk.length) { parts.push(chunk); buffered += chunk.length; }
      while (buffered >= OPFS_CHUNK_SIZE) await writeChunk(take(OPFS_CHUNK_SIZE));
    }
    if (buffered) await writeChunk(take(buffered));
    await writable.write(new Uint8Array([0, 0, 0, 0]));
    await writable.close();
    reportStorageProgress(path, blob.size, blob.size, "written");
  } catch (error) {
    try { await writable.abort(); } catch (_) {}
    reportStorageProgress(path, completed, blob.size, "error");
    throw error;
  }
}

async function decryptEncryptedPayload(encrypted, password) {
  const format = getChunkFormat(encrypted);
  if (!format) return decompressFromStorage(await decrypt(encrypted, password));
  if (encrypted.length < 28) throw new Error("Truncated OPFS encrypted header");
  const salt = encrypted.slice(8, 24);
  const key = await deriveKey(password, salt);
  const chunks = [];
  let total = 0;
  let chunkIndex = 0;
  let offset = 24;
  let terminated = false;
  while (offset + 4 <= encrypted.length) {
    const size = new DataView(encrypted.buffer, encrypted.byteOffset + offset, 4).getUint32(0, false);
    offset += 4;
    if (size === 0) { terminated = true; break; }
    if (size > OPFS_CHUNK_SIZE) throw new Error("OPFS encrypted chunk exceeds the supported size limit");
    if (offset + 12 + size + 16 > encrypted.length) throw new Error("Truncated OPFS encrypted chunk");
    const iv = encrypted.slice(offset, offset + 12);
    offset += 12;
    const cipher = encrypted.slice(offset, offset + size + 16);
    offset += size + 16;
    const aad = new Uint8Array(format === 2 ? 9 : 4);
    const aadView = new DataView(aad.buffer);
    aadView.setUint32(0, chunkIndex++, false);
    if (format === 2) {
      aadView.setUint32(4, size, false);
      aad[8] = 2;
    }
    let plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, key, cipher));
    if (format === 2) plain = await decompressFromStorage(plain);
    chunks.push(plain);
    total += plain.length;
  }
  if (!terminated) throw new Error("OPFS encrypted file is missing its final marker");
  if (offset !== encrypted.length) throw new Error("Unexpected data after OPFS encrypted file terminator");
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) { out.set(chunk, cursor); cursor += chunk.length; }
  return out;
}

async function* decryptChunkedStream(stream, password) {
  const reader = stream.getReader();
  const parts = [];
  let buffered = 0;
  let firstOffset = 0;
  async function readExact(length) {
    if (!Number.isSafeInteger(length) || length < 0 || length > OPFS_CHUNK_SIZE + 16) {
      throw new Error("Invalid encrypted OPFS chunk length");
    }
    while (buffered < length) {
      const { value, done } = await reader.read();
      if (done) throw new Error("Unexpected end of encrypted OPFS stream");
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      if (chunk.length) { parts.push(chunk); buffered += chunk.length; }
    }
    const out = new Uint8Array(length);
    let written = 0;
    while (written < length) {
      const first = parts[0];
      const count = Math.min(length - written, first.length - firstOffset);
      out.set(first.subarray(firstOffset, firstOffset + count), written);
      written += count;
      firstOffset += count;
      buffered -= count;
      if (firstOffset >= first.length) { parts.shift(); firstOffset = 0; }
    }
    return out;
  }
  try {
    const magic = await readExact(8);
    const format = getChunkFormat(magic);
    if (!format) throw new Error("Unsupported OPFS stream format");
    const salt = await readExact(16);
    const key = await deriveKey(password, salt);
    let chunkIndex = 0;
    while (true) {
      const sizeBytes = await readExact(4);
      const size = new DataView(sizeBytes.buffer, sizeBytes.byteOffset, 4).getUint32(0, false);
      if (size === 0) break;
      if (size > OPFS_CHUNK_SIZE) throw new Error("OPFS encrypted chunk exceeds the supported size limit");
      const iv = await readExact(12);
      const cipher = await readExact(size + 16);
      const aad = new Uint8Array(format === 2 ? 9 : 4);
      const aadView = new DataView(aad.buffer);
      aadView.setUint32(0, chunkIndex++, false);
      if (format === 2) {
        aadView.setUint32(4, size, false);
        aad[8] = 2;
      }
      let plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, key, cipher));
      if (format === 2) plain = await decompressFromStorage(plain);
      yield plain;
    }
    if (buffered !== 0) throw new Error("Unexpected data after OPFS encrypted file terminator");
    while (true) {
      const tail = await reader.read();
      if (tail.done) break;
      if (tail.value && tail.value.byteLength) throw new Error("Unexpected data after OPFS encrypted file terminator");
    }
  } finally {
    try { reader.releaseLock(); } catch (_) {}
  }
}
async function removeFromOPFS(path) {
  const parts = String(path).split("/").filter(Boolean);
  if (!parts.length) return;
  const root = await navigator.storage.getDirectory();
  let dir = await root.getDirectoryHandle("n3xn-vfs");
  dir = await dir.getDirectoryHandle("accounts");
  dir = await dir.getDirectoryHandle(encodeOpfsSegment(currentUser));
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(encodeOpfsSegment(part));
  await dir.removeEntry(encodeOpfsSegment(parts[parts.length - 1]));
}

function getNextFileRecord(afterPath = null) {
  if (!db) return Promise.reject(new Error("Not logged in"));
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, "readonly");
    const store = tx.objectStore(STORE_FILES);
    const req = afterPath
      ? store.openCursor(IDBKeyRange.lowerBound(afterPath, true))
      : store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      resolve(cursor ? cursor.value : null);
      // Do not continue: close this short transaction before OPFS I/O.
    };
    req.onerror = () => reject(req.error);
    tx.onerror = () => reject(tx.error);
  });
}

function putFileRecord(record) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, "readwrite");
    tx.objectStore(STORE_FILES).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

function getFileRecord(path) {
  if (!db) return Promise.reject(new Error("Not logged in"));
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, "readonly");
    const req = tx.objectStore(STORE_FILES).get(path);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

/** Stable file identity lets encrypted run preferences survive a path/name change. */
export async function getFileIdentity(path) {
  const record = await getFileRecord(path);
  if (!record) throw new Error("File not found: " + path);
  if (record.fileId) return record.fileId;
  const fileId = crypto.randomUUID ? crypto.randomUUID() : "n3xn-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  await putFileRecord({ ...record, fileId });
  return fileId;
}

const RUN_SETTINGS_DEFAULTS = Object.freeze({ saveResourcesOffline: true, rewriteBaseUrls: true });

export async function getFileRunSettings(path) {
  if (!currentPassword) throw new Error("Not logged in");
  const fileId = await getFileIdentity(path);
  const encrypted = await getMeta("run-settings:" + fileId);
  if (!encrypted) return { ...RUN_SETTINGS_DEFAULTS };
  try {
    const plain = await decrypt(fromBase64(encrypted), currentPassword);
    return { ...RUN_SETTINGS_DEFAULTS, ...JSON.parse(new TextDecoder().decode(plain)) };
  } catch (error) {
    throw new Error("Could not decrypt this file's run settings: " + (error.message || error));
  }
}

export async function setFileRunSettings(path, settings = {}) {
  if (!currentPassword) throw new Error("Not logged in");
  const fileId = await getFileIdentity(path);
  const safe = {
    saveResourcesOffline: settings.saveResourcesOffline !== false,
    rewriteBaseUrls: settings.rewriteBaseUrls !== false
  };
  const encrypted = await encrypt(JSON.stringify(safe), currentPassword);
  await setMeta("run-settings:" + fileId, toBase64(encrypted));
  return safe;
}

/* Move legacy encrypted IndexedDB payloads to OPFS without decrypting or
   changing their AES-GCM format. The IDB record remains as a small index. */
async function migrateLegacyFilesToOPFS() {
  if (!navigator.storage?.getDirectory) return { migrated: 0, skipped: true };
  let migrated = 0;
  let scanned = 0;
  let lastPath = null;
  while (true) {
    // Pull one IDB record at a time. Never getAll() huge base64 payloads into
    // memory together on low-RAM devices.
    const record = await getNextFileRecord(lastPath);
    if (!record) break;
    lastPath = record.path;
    scanned++;
    if (!record.data) continue;
    await writeBase64ToOPFS(record.path, record.data);
    const next = { ...record, storage: "opfs" };
    delete next.data;
    await putFileRecord(next);
    migrated++;
    if (typeof window !== "undefined") {
      window.__n3xnStorageMigration = { migrated, scanned, skipped: false, running: true };
    }
  }
  return { migrated, scanned, skipped: false, running: false };
}

export function getCurrentUser() {
  return currentUser;
}

export function isUnlocked() {
  return !!currentPassword;
}

function openDB(username) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(`${DB_NAME}_${username}`, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains(STORE_FILES)) {
        database.createObjectStore(STORE_FILES, { keyPath: "path" });
      }
      if (!database.objectStoreNames.contains(STORE_META)) {
        database.createObjectStore(STORE_META, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/* ========== ACCOUNTS (localStorage, encrypted metadata) ========== */

export function listAccounts() {
  try {
    const raw = localStorage.getItem("n3xn_accounts");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveAccounts(list) {
  localStorage.setItem("n3xn_accounts", JSON.stringify(list));
}

export async function createAccount(username, password) {
  const accounts = listAccounts();
  if (accounts.find((a) => a.username === username)) {
    throw new Error("Account already exists");
  }
  const creds = await hashPassword(password);
  accounts.push({
    username,
    ...creds,
    created: Date.now(),
  });
  saveAccounts(accounts);

  // Initialize empty FS
  const database = await openDB(username);
  const rootCipher = await encrypt(JSON.stringify({ type: "dir", children: {} }), password);
  const tx = database.transaction(STORE_META, "readwrite");
  tx.objectStore(STORE_META).put({ key: "root", value: { __n3xnEncryptedMeta: 1, data: toBase64(rootCipher) } });
  await new Promise((res, rej) => {
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
  database.close();
  return true;
}

export async function login(username, password) {
  const accounts = listAccounts();
  const acc = accounts.find((a) => a.username === username);
  if (!acc) throw new Error("Account not found");
  const ok = await verifyPassword(password, acc);
  if (!ok) throw new Error("Invalid password");

  db = await openDB(username);
  currentUser = username;
  currentPassword = password;
  // Request persistent origin storage where the browser allows it. This is a
  // best-effort durability hint, not a guarantee against user/site-data deletion.
  try { await navigator.storage?.persist?.(); } catch (_) {}
  // OPFS is the primary encrypted file payload store. Migrate old IDB records
  // in place after authentication; retain the old record if migration fails.
  try {
    const migration = await migrateLegacyFilesToOPFS();
    if (typeof window !== "undefined") window.__n3xnStorageMigration = migration;
  } catch (error) {
    console.warn("[n3xn] OPFS migration deferred; legacy encrypted records remain safe", error);
    if (typeof window !== "undefined") window.__n3xnStorageMigration = { migrated: 0, error: String(error) };
  }
  return true;
}

export function logout() {
  if (db) {
    db.close();
    db = null;
  }
  currentUser = null;
  currentPassword = null;
}

/* ========== ENCRYPTED FILE STORAGE ========== */

export async function putFile(path, content, meta = {}) {
  if (!db || !currentPassword) throw new Error("Not logged in");
  const previousRecord = await getFileRecord(path);
  const fileId = meta.fileId || previousRecord?.fileId || (crypto.randomUUID ? crypto.randomUUID() : "n3xn-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2));
  meta = { ...meta, fileId };

  // Large Blob/File payloads are encrypted in bounded 4 MiB chunks directly
  // into OPFS. This avoids a second full-size plaintext/ciphertext allocation.
  let streamBlob = typeof Blob !== "undefined" && content instanceof Blob ? content : null;
  if (!streamBlob && content instanceof Uint8Array && content.byteLength > OPFS_CHUNK_SIZE * 2) streamBlob = new Blob([content]);
  if (!streamBlob && content instanceof ArrayBuffer && content.byteLength > OPFS_CHUNK_SIZE * 2) streamBlob = new Blob([content]);
  if (!streamBlob && typeof content === "string") {
    const encoded = new TextEncoder().encode(content);
    if (encoded.byteLength > OPFS_CHUNK_SIZE * 2) streamBlob = new Blob([encoded], { type: "text/plain;charset=utf-8" });
  }
  if (streamBlob && streamBlob.size > OPFS_CHUNK_SIZE * 2 && !navigator.storage?.getDirectory) {
    throw new Error("This file is too large for the safe IndexedDB fallback. Enable OPFS or use a browser with OPFS support.");
  }

  if (streamBlob && streamBlob.size > OPFS_CHUNK_SIZE * 2 && navigator.storage?.getDirectory) {
    const record = {
      path, size: streamBlob.size, mime: meta.mime || streamBlob.type || guessMime(path),
      modified: Date.now(), ...meta, storage: "opfs-chunked", encryption: "aes-gcm-chunked-v2",
      compression: "adaptive-per-4MiB-chunk"
    };
    // Do not silently fall back to a full-memory encryption/IDB write for a
    // large payload if OPFS fails; report the failure instead of freezing.
    await encryptBlobToOPFS(path, streamBlob, currentPassword);
    try {
      await putFileRecord(record);
    } catch (error) {
      try { await removeFromOPFS(path); } catch (_) {}
      reportStorageProgress(path, streamBlob.size, streamBlob.size, "error");
      throw error;
    }
    reportStorageProgress(path, streamBlob.size, streamBlob.size, "saved");
    return record;
  }

  let data;
  if (typeof content === "string") {
    data = new TextEncoder().encode(content);
  } else if (typeof Blob !== "undefined" && content instanceof Blob) {
    data = new Uint8Array(await content.arrayBuffer());
    if (!meta.mime && content.type) meta = { ...meta, mime: content.type };
  } else if (content instanceof ArrayBuffer) {
    data = new Uint8Array(content);
  } else if (content instanceof Uint8Array) {
    data = content;
  } else {
    data = new TextEncoder().encode(JSON.stringify(content));
  }

  const packed = await compressForStorage(data, getCompressionLevel());
  const encrypted = await encrypt(packed.data, currentPassword);
  const record = {
    path,
    size: data.length,
    mime: meta.mime || guessMime(path),
    modified: Date.now(),
    ...meta,
    storage: "opfs",
    compression: packed.compressed ? "adaptive-" + packed.algorithm : "adaptive-none"
  };

  if (navigator.storage?.getDirectory) {
    try {
      await writeEncryptedToOPFS(path, encrypted);
      await putFileRecord(record);
      return record;
    } catch (error) {
      console.warn("[n3xn] OPFS write failed; preserving file in IndexedDB fallback", error);
    }
  }
  // Compatibility fallback for browsers without OPFS or when quota is exhausted.
  const legacyRecord = { ...record, storage: "idb-fallback", data: toBase64(encrypted) };
  await putFileRecord(legacyRecord);
  return legacyRecord;
}

export async function getFile(path) {
  if (!db || !currentPassword) throw new Error("Not logged in");

  const records = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, "readonly");
    const req = tx.objectStore(STORE_FILES).get(path);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  if (!records) return null;
  try {
    const encrypted = records.data
      ? fromBase64(records.data)
      : await readEncryptedFromOPFS(path);
    const plain = await decryptEncryptedPayload(encrypted, currentPassword);
    const detected = detectTextEncoding(plain, records.encoding);
    return {
      ...records,
      encoding: records.encoding || detected.encoding,
      bom: records.bom ?? detected.bom,
      content: plain,
      text: (encoding) => decodeText(plain, encoding || records.encoding || detected.encoding),
    };
  } catch (error) {
    throw new Error("Decryption/read failed — file is missing, corrupted, or the password is invalid: " + (error.message || error));
  }
}

export async function getFileStream(path) {
  if (!db || !currentPassword) throw new Error("Not logged in");
  const record = await new Promise((resolve, reject) => {
    const req = db.transaction(STORE_FILES, "readonly").objectStore(STORE_FILES).get(path);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  if (!record) return null;
  if (record.data) {
    const full = await getFile(path);
    return { stream: new Blob([full.content], { type: record.mime }).stream(), size: record.size, mime: record.mime, modified: record.modified };
  }
  const handle = await opfsFileHandle(path, false);
  const file = await handle.getFile();
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (!hasChunkMagic(head)) {
    const full = await getFile(path);
    return { stream: new Blob([full.content], { type: record.mime }).stream(), size: record.size, mime: record.mime, modified: record.modified };
  }
  const iterator = decryptChunkedStream(file.stream(), currentPassword);
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const next = await iterator.next();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      } catch (error) { controller.error(error); }
    },
    async cancel() { try { await iterator.return(); } catch (_) {} }
  });
  return { stream, size: record.size, mime: record.mime, modified: record.modified };
}

export async function deleteFile(path) {
  if (!db) throw new Error("Not logged in");
  const existingRecord = await getFileRecord(path);
  if (navigator.storage?.getDirectory) {
    try { await removeFromOPFS(path); } catch (error) {
      if (error && error.name !== "NotFoundError") throw error;
    }
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, "readwrite");
    tx.objectStore(STORE_FILES).delete(path);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  }).then(async () => {
    if (existingRecord?.fileId) {
      // A rename is implemented as copy-to-new-path then delete-old-path.
      // Keep the encrypted settings while any record still references this ID.
      const stillAttached = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_FILES, "readonly");
        const req = tx.objectStore(STORE_FILES).getAll();
        req.onsuccess = () => resolve(req.result.some((record) => record.fileId === existingRecord.fileId));
        req.onerror = () => reject(req.error);
      });
      if (!stillAttached) {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_META, "readwrite");
          tx.objectStore(STORE_META).delete("run-settings:" + existingRecord.fileId);
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
      }
    }
  });
}

export async function listAllFiles() {
  if (!db) throw new Error("Not logged in");
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, "readonly");
    const req = tx.objectStore(STORE_FILES).getAll();
    req.onsuccess = () => {
      // Return metadata only (no decryption of content)
      resolve(
        req.result.map((r) => ({
          path: r.path,
          size: r.size,
          mime: r.mime,
          modified: r.modified,
        }))
      );
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getStorageStatus() {
  let estimate = null;
  let persisted = false;
  try { estimate = await navigator.storage?.estimate?.(); } catch (_) {}
  try { persisted = !!(await navigator.storage?.persisted?.()); } catch (_) {}
  return {
    primary: "OPFS",
    supported: !!navigator.storage?.getDirectory,
    persisted,
    account: currentUser,
    estimate,
    migration: typeof window !== "undefined" ? window.__n3xnStorageMigration || null : null,
    compression: getCompressionLevel(),
    activeWrite: typeof window !== "undefined" ? window.__n3xnStorageProgress || null : null
  };
}

export async function getMeta(key) {
  if (!db || !currentPassword) throw new Error("Not logged in");
  const record = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, "readonly");
    const req = tx.objectStore(STORE_META).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  if (!record) return null;
  const stored = record.value;
  if (stored && stored.__n3xnEncryptedMeta === 1 && typeof stored.data === "string") {
    const plain = await decrypt(fromBase64(stored.data), currentPassword);
    return JSON.parse(new TextDecoder().decode(plain));
  }
  // Transparent one-time migration for legacy plaintext metadata.
  const encrypted = await encrypt(JSON.stringify(stored), currentPassword);
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, "readwrite");
    tx.objectStore(STORE_META).put({ key, value: { __n3xnEncryptedMeta: 1, data: toBase64(encrypted) } });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  return stored;
}

export async function setMeta(key, value) {
  if (!db || !currentPassword) throw new Error("Not logged in");
  const encrypted = await encrypt(JSON.stringify(value), currentPassword);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, "readwrite");
    tx.objectStore(STORE_META).put({ key, value: { __n3xnEncryptedMeta: 1, data: toBase64(encrypted) } });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ========== FULL ENCRYPTED EXPORT / IMPORT ========== */

export async function exportEverything(includeAccounts = true) {
  if (!currentPassword) throw new Error("Not logged in");

  const files = await listAllFiles();
  const fileData = {};
  for (const f of files) {
    const full = await getFile(f.path);
    if (full) {
      fileData[f.path] = {
        size: full.size,
        mime: full.mime,
        modified: full.modified,
        fileId: full.fileId || await getFileIdentity(f.path),
        runSettings: await getFileRunSettings(f.path),
        content: toBase64(full.content), // already decrypted, re-encrypt outer
      };
    }
  }

  const payload = {
    version: 2,
    username: currentUser,
    exported: Date.now(),
    files: fileData,
    meta: {
      root: await getMeta("root"),
    },
  };

  if (includeAccounts) {
    payload.accounts = listAccounts();
  }

  // Outer encryption of the whole export
  const encrypted = await encrypt(JSON.stringify(payload), currentPassword);
  return {
    n3xn: true,
    version: 2,
    encrypted: toBase64(encrypted),
  };
}

/**
 * Import encrypted or plain n3xn export.
 * @param {object} json - parsed export
 * @param {string} password - export encryption password AND/OR account password
 * @param {{ mergeIntoCurrent?: boolean, username?: string }} opts
 */
export async function importEverything(json, password, opts = {}) {
  let data;
  try {
    if (json && json.encrypted) {
      const plain = await decrypt(fromBase64(json.encrypted), password);
      data = JSON.parse(new TextDecoder().decode(plain));
    } else if (json && (json.files || json.n3xn || json.version)) {
      data = json;
    } else {
      throw new Error("Not a valid n3xn export (missing encrypted payload or files)");
    }
  } catch (e) {
    throw new Error("Decrypt/parse failed — wrong password or corrupt file: " + (e.message || e));
  }

  const targetUser =
    opts.username ||
    (opts.mergeIntoCurrent && currentUser) ||
    data.username ||
    currentUser;

  if (!targetUser) {
    throw new Error("No username in export and not logged in — create/sign in first");
  }

  // Ensure account row exists
  const accounts = listAccounts();
  const existing = accounts.find((a) => a.username === targetUser);
  if (!existing) {
    try {
      await createAccount(targetUser, password);
    } catch (e) {
      // race / already exists
      if (!String(e.message || e).includes("already")) throw e;
    }
  }

  // Login as target (may fail if account password differs from export password)
  if (!currentUser || currentUser !== targetUser) {
    try {
      await login(targetUser, password);
    } catch (e) {
      if (currentUser && opts.mergeIntoCurrent) {
        // stay on current session — export password only unlocked the blob
      } else {
        throw new Error(
          "Could not sign in as " +
            targetUser +
            " with that password. Sign in first, then Import FS to merge into current account. (" +
            (e.message || e) +
            ")"
        );
      }
    }
  }

  if (!currentUser) throw new Error("Not logged in after import");

  const files = data.files || {};
  let count = 0;
  for (const [path, info] of Object.entries(files)) {
    try {
      const content = fromBase64(info.content);
      await putFile(path, content, {
        mime: info.mime,
        modified: info.modified,
        fileId: info.fileId,
      });
      if (info.runSettings) await setFileRunSettings(path, info.runSettings);
      count++;
    } catch (e) {
      console.warn("import file failed", path, e);
    }
  }

  // Prefer rebuilding tree from files; optional meta.root if present
  if (data.meta?.root && !opts.mergeIntoCurrent) {
    try {
      await setMeta("root", data.meta.root);
    } catch (e) {
      console.warn("meta root restore failed", e);
    }
  }

  return { username: currentUser, files: count };
}

function guessMime(path) {
  const ext = path.split(".").pop()?.toLowerCase();
  const map = {
    txt: "text/plain",
    md: "text/markdown",
    js: "application/javascript",
    mjs: "text/javascript",
    ts: "application/typescript",
    json: "application/json",
    html: "text/html",
    htm: "text/html",
    css: "text/css",
    py: "text/x-python",
    sh: "application/x-sh",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    bmp: "image/bmp",
    ico: "image/x-icon",
    svg: "image/svg+xml",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    aac: "audio/aac",
    flac: "audio/flac",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    mkv: "video/x-matroska",
    avi: "video/x-msvideo",
    pdf: "application/pdf",
    zip: "application/zip",
    wasm: "application/wasm",
  };
  return map[ext] || "application/octet-stream";
}
