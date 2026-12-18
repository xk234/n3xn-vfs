import { idbGet } from "../offline/database.js";
const languages = new Map();
const tools = new Map();
export function registerLanguage(id, descriptor = {}) {
  const key = String(id || "").trim().toLowerCase();
  if (!key) throw new TypeError("Language id is required");
  const current = languages.get(key) || {};
  languages.set(key, Object.freeze({ ...current, ...descriptor, id: key }));
  return languages.get(key);
}
export function getLanguage(id) { return languages.get(String(id || "").toLowerCase()) || null; }
export function listLanguages() { return [...languages.values()]; }
export function registerTool(descriptor) {
  if (!descriptor?.id) throw new TypeError("Tool id is required");
  const id = String(descriptor.id);
  if (tools.has(id)) throw new Error("Tool already registered: " + id);
  const record = Object.freeze({ capabilities: [], status: "unavailable", ...descriptor });
  tools.set(id, record);
  return record;
}
export function updateTool(id, patch) {
  const current = tools.get(String(id));
  if (!current) throw new Error("Unknown tool: " + id);
  const next = Object.freeze({ ...current, ...patch, id: current.id });
  tools.set(current.id, next);
  return next;
}
export function getTool(id) { return tools.get(String(id)) || null; }
export function listTools() { return [...tools.values()]; }
export function findToolsFor(language, capability) {
  return listTools().filter(tool =>
    tool.status === "ready" &&
    (!tool.languages?.length || tool.languages.includes(language)) &&
    (!capability || tool.capabilities?.includes(capability))
  );
}
export async function loadManifest(url = "/intelligence/manifest.json") {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error("Intelligence manifest unavailable: HTTP " + response.status);
  const manifest = await response.json();
  if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.tools)) throw new Error("Unsupported intelligence manifest schema");
  for (const item of manifest.tools) {
    const installed = await idbGet("tools", item.id).catch(() => null);
    const expectedVersion = item.targetVersion || item.version;
    const ready = installed?.status === "installed" && installed.version === expectedVersion &&
      (item.id !== "biome" || String(installed.integrity || "").startsWith("sha512-"));
    const hydrated = { ...item, status: ready ? "ready" : item.status };
    const existing = getTool(item.id);
    if (existing) updateTool(item.id, hydrated);
    else registerTool(hydrated);
  }
  return manifest;
}
