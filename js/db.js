/**
 * n3xn VFS v4 — OPFS encrypted file payloads + IndexedDB metadata + localStorage account index
 */

import { encrypt, decrypt, toBase64, fromBase64, hashPassword, verifyPassword } from "./crypto.js";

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

async function readEncryptedFromOPFS(path) {
  const handle = await opfsFileHandle(path, false);
  const file = await handle.getFile();
  return new Uint8Array(await file.arrayBuffer());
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

function getAllFileRecords() {
  if (!db) return Promise.reject(new Error("Not logged in"));
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE_FILES, "readonly").objectStore(STORE_FILES).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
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

/* Move legacy encrypted IndexedDB payloads to OPFS without decrypting or
   changing their AES-GCM format. The IDB record remains as a small index. */
async function migrateLegacyFilesToOPFS() {
  if (!navigator.storage?.getDirectory) return { migrated: 0, skipped: true };
  const records = await getAllFileRecords();
  let migrated = 0;
  for (const record of records) {
    if (!record || !record.data) continue;
    const encrypted = fromBase64(record.data);
    await writeEncryptedToOPFS(record.path, encrypted);
    const next = { ...record, storage: "opfs" };
    delete next.data;
    await putFileRecord(next);
    migrated++;
  }
  return { migrated, skipped: false };
}

export function getCurrentUser() {
  return currentUser;
}

export function getPassword() {
  return currentPassword;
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
  const tx = database.transaction(STORE_META, "readwrite");
  tx.objectStore(STORE_META).put({ key: "root", value: { type: "dir", children: {} } });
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

  const encrypted = await encrypt(data, currentPassword);
  const record = {
    path,
    size: data.length,
    mime: meta.mime || guessMime(path),
    modified: Date.now(),
    ...meta,
    storage: "opfs"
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
    const plain = await decrypt(encrypted, currentPassword);
    return {
      ...records,
      content: plain,
      text: () => new TextDecoder().decode(plain),
    };
  } catch (error) {
    throw new Error("Decryption/read failed — file is missing, corrupted, or the password is invalid: " + (error.message || error));
  }
}

export async function deleteFile(path) {
  if (!db) throw new Error("Not logged in");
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
    migration: typeof window !== "undefined" ? window.__n3xnStorageMigration || null : null
  };
}

export async function getMeta(key) {
  if (!db) throw new Error("Not logged in");
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, "readonly");
    const req = tx.objectStore(STORE_META).get(key);
    req.onsuccess = () => resolve(req.result?.value ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function setMeta(key, value) {
  if (!db) throw new Error("Not logged in");
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, "readwrite");
    tx.objectStore(STORE_META).put({ key, value });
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
      });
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
