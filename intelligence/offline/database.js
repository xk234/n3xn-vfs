const DB_NAME = "n3xn-intelligence";
const DB_VERSION = 1;
const STORES = ["tools", "settings", "results", "projects"];
let dbPromise;
function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in globalThis)) return reject(new Error("IndexedDB is unavailable"));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of STORES) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open intelligence database"));
    request.onblocked = () => reject(new Error("Intelligence database upgrade is blocked by another tab"));
  }).catch(error => { dbPromise = null; throw error; });
  return dbPromise;
}
export async function idbGet(store, id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, "readonly").objectStore(store).get(String(id));
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}
export async function idbPut(store, record) {
  if (!record || record.id == null) throw new TypeError("Stored records require an id");
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("IndexedDB write aborted"));
  });
}
export async function idbDelete(store, id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(String(id));
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}
export async function idbList(store) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, "readonly").objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}
export async function getIntelligenceDirectory(create = true) {
  if (!navigator.storage?.getDirectory) throw new Error("OPFS is unavailable in this browser context");
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle("n3xn-intelligence", { create });
}
export async function writeOpfsFile(relativePath, data) {
  const parts = String(relativePath).split("/").filter(Boolean);
  if (!parts.length || parts.some(part => part === "." || part === "..")) throw new Error("Invalid OPFS path");
  let dir = await getIntelligenceDirectory(true);
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
  const handle = await dir.getFileHandle(parts.at(-1), { create: true });
  const writable = await handle.createWritable();
  try { await writable.write(data); await writable.close(); }
  catch (error) { try { await writable.abort(); } catch (_) {} throw error; }
  return { path: parts.join("/"), bytes: data?.byteLength ?? data?.size ?? null };
}
export async function readOpfsFile(relativePath) {
  const parts = String(relativePath).split("/").filter(Boolean);
  if (!parts.length || parts.some(part => part === "." || part === "..")) throw new Error("Invalid OPFS path");
  let dir = await getIntelligenceDirectory(false);
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
  return (await dir.getFileHandle(parts.at(-1))).getFile();
}
export async function removeOpfsFile(relativePath) {
  const parts = String(relativePath).split("/").filter(Boolean);
  if (!parts.length || parts.some(part => part === "." || part === "..")) throw new Error("Invalid OPFS path");
  let dir = await getIntelligenceDirectory(false);
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
  await dir.removeEntry(parts.at(-1));
  return true;
}
