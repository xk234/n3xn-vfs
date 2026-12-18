const jobs = new Map();
let operationQueue = Promise.resolve();
const BIOME_VERSION = "2.6.11";
const BIOME_ROOT = "/__n3xn_intelligence__/biome/" + BIOME_VERSION + "/";
let biomePromise = null;
let biomeWorkspace = null;
let biomeProjectKey = null;

function reply(type, requestId, data = {}) {
  self.postMessage({ type, requestId: requestId || null, ...data });
}
function normalizePath(path) {
  let value = String(path || "untitled.js").replace(/\\/g, "/");
  if (!value.startsWith("/")) value = "/" + value;
  if (value.split("/").some(part => part === "..")) throw new Error("Analysis path cannot traverse outside the project root");
  return value;
}
async function ensureBiome(requestId = null) {
  if (biomeWorkspace) return { workspace: biomeWorkspace, projectKey: biomeProjectKey };
  if (biomePromise) return biomePromise;
  biomePromise = (async () => {
    const progress = (percent, stage, message) => {
      if (requestId) reply("tool-progress", requestId, { tool:"biome", version:BIOME_VERSION, percent, stage, message });
    };
    progress(14,"cache-check","Biome · verifying cached WASM assets");
    const jsUrl = new URL(BIOME_ROOT + "biome_wasm.js", self.location.origin).href;
    const wasmUrl = new URL(BIOME_ROOT + "biome_wasm_bg.wasm", self.location.origin).href;
    for (const url of [jsUrl, wasmUrl]) {
      const response = await fetch(url, { cache: "only-if-cached", mode: "same-origin", credentials: "same-origin" }).catch(() => null);
      if (!response?.ok ||
          response.headers.get("X-N3XN-Tool") !== "biome" ||
          response.headers.get("X-N3XN-Tool-Version") !== BIOME_VERSION ||
          !String(response.headers.get("X-N3XN-Tool-Integrity") || "").startsWith("sha512-")) {
        throw new Error("Biome WASM " + BIOME_VERSION + " is missing or failed local cache verification");
      }
      if (url.endsWith(".wasm") && !(response.headers.get("Content-Type") || "").includes("application/wasm")) {
        throw new Error("Biome WASM asset has an invalid MIME type");
      }
    }
    progress(42,"wasm-load","Biome · loading local WebAssembly runtime");
    const module = await import(jsUrl);
    progress(68,"wasm-init","Biome · initializing WebAssembly");
    if (typeof module.default === "function") await module.default({ module_or_path: wasmUrl });
    if (typeof module.main === "function") module.main();
    if (typeof module.Workspace !== "function") throw new Error("Biome WASM package does not export Workspace");
    progress(84,"workspace","Biome · preparing analysis workspace");
    biomeWorkspace = new module.Workspace();
    const project = biomeWorkspace.openProject({ path: "/", openUninitialized: true });
    biomeProjectKey = project.projectKey;
    progress(96,"ready","Biome · local engine ready");
    return { workspace: biomeWorkspace, projectKey: biomeProjectKey };
  })().catch(error => { biomePromise = null; throw error; });
  return biomePromise;
}
function byteOffsetToPosition(text, targetByteOffset) {
  const target = Math.max(0, Number(targetByteOffset) || 0);
  let bytes = 0, line = 1, column = 1, index = 0;
  while (index < text.length && bytes < target) {
    const cp = text.codePointAt(index);
    const units = cp > 0xffff ? 2 : 1;
    const size = cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
    if (bytes + size > target) break;
    bytes += size;
    index += units;
    if (cp === 10) { line++; column = 1; }
    else column += units;
  }
  return { line, column };
}
function diagnosticMessage(item) {
  for (const value of [item?.message, item?.description, item?.verboseMessage, item?.category]) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "Biome diagnostic";
}
function diagnosticSeverity(item) {
  const raw = String(item?.severity?.kind || item?.severity || "").toLowerCase();
  if (raw.includes("fatal") || raw.includes("error")) return "error";
  if (raw.includes("warn")) return "warning";
  if (raw.includes("info")) return "info";
  return "warning";
}
function mapDiagnostics(diagnostics, content) {
  return (diagnostics || []).map(item => {
    const span = item?.location?.span || item?.span || [0, 0];
    const start = Array.isArray(span) ? span[0] : (span.start ?? span[0] ?? 0);
    const end = Array.isArray(span) ? span[1] : (span.end ?? span[1] ?? start + 1);
    const from = byteOffsetToPosition(content, start);
    const to = byteOffsetToPosition(content, Math.max(start + 1, end));
    return {
      source: "biome",
      code: String(item?.category || item?.code || "biome"),
      message: diagnosticMessage(item),
      severity: diagnosticSeverity(item),
      line: from.line,
      column: from.column,
      endLine: to.line,
      endColumn: Math.max(from.column + 1, to.column)
    };
  });
}
const openDocuments = new Map();

function applyEditBatches(source, batches) {
  let text = String(source ?? "");
  for (const batch of batches || []) {
    const changes = Array.isArray(batch?.changes) ? [...batch.changes] : [];
    // Monaco offsets in one event refer to the same pre-event snapshot.
    // Rebuild each event in one pass instead of repeatedly copying a huge
    // source string once per keystroke/edit in the same transaction.
    changes.sort((a, b) => (Number(a.rangeOffset) || 0) - (Number(b.rangeOffset) || 0));
    const parts = [];
    let cursor = 0;
    for (const change of changes) {
      const start = Math.max(0, Math.min(text.length, Number(change.rangeOffset) || 0));
      const length = Math.max(0, Math.min(text.length - start, Number(change.rangeLength) || 0));
      if (start < cursor) throw new Error("Overlapping Monaco edit ranges; requesting a full source resync.");
      parts.push(text.slice(cursor, start), String(change.text ?? ""));
      cursor = start + length;
    }
    parts.push(text.slice(cursor));
    text = parts.join("");
  }
  return text;
}
function openSourceFile(workspace, projectKey, path, content, version) {
  const text = String(content ?? "");
  const nextVersion = Number(version) || 0;
  const previous = openDocuments.get(path);
  if (previous && previous.clientVersion === nextVersion) {
    return { unchanged: true, version: previous.biomeVersion, content: previous.content };
  }
  let appliedVersion = nextVersion;
  if (previous) {
    // Keep the document open so Biome can reuse its syntax-node cache and
    // incrementally reparse the changed version instead of starting from zero.
    appliedVersion = Math.max(nextVersion, previous.biomeVersion + 1);
    workspace.changeFile({
      projectKey,
      path,
      content: text,
      version: appliedVersion
    });
  } else {
    workspace.openFile({
      projectKey,
      path,
      persistNodeCache: true,
      content: { type: "fromClient", content: text, version: appliedVersion }
    });
  }
  // This is the worker's single source copy. Monaco sends small edit batches
  // after initial sync rather than cloning the entire document on each edit.
  openDocuments.set(path, { clientVersion: nextVersion, biomeVersion: appliedVersion, content: text });
  return { unchanged: false, version: appliedVersion, content: text };
}
async function analyze(message) {
  const { workspace, projectKey } = await ensureBiome(message.requestId);
  const path = normalizePath(message.path);
  const previous = openDocuments.get(path);
  const canApplyDeltas = previous && Number(message.baseVersion) === previous.clientVersion &&
    Array.isArray(message.edits) && message.edits.length > 0;
  const content = canApplyDeltas
    ? applyEditBatches(previous.content, message.edits)
    : String(message.content ?? "");
  const update = openSourceFile(workspace, projectKey, path, content, message.version);
  if (update.unchanged) {
    const cachedDocument = openDocuments.get(path);
    return cachedDocument?.analysis || { diagnostics: [], errorCount: 0, unchanged: true };
  }
  const result = workspace.pullDiagnostics({
    projectKey,
    path,
    categories: ["syntax", "lint", "action"],
    pullCodeActions: false
  });
  const analysis = { diagnostics: mapDiagnostics(result.diagnostics, content), errorCount: Number(result.errors) || 0 };
  const updatedDocument = openDocuments.get(path);
  if (updatedDocument) updatedDocument.analysis = analysis;
  return analysis;
}
async function format(message, safeFixes = false) {
  const { workspace, projectKey } = await ensureBiome(message.requestId);
  const path = normalizePath(message.path);
  const content = String(message.content ?? "");
  openSourceFile(workspace, projectKey, path, content, message.version);
  if (safeFixes) {
    const result = workspace.fixFile({
      projectKey,
      path,
      fixFileMode: "safeFixes",
      shouldFormat: false,
      ruleCategories: ["syntax", "lint", "action"]
    });
    return { content: result.code, diagnostics: [] };
  }
  const result = workspace.formatFile({ projectKey, path });
  return { content: result.code, diagnostics: mapDiagnostics(result.diagnostics, content) };
}
self.addEventListener("message", async event => {
  const message = event.data || {};
  if (message.type === "ping") {
    reply("pong", message.requestId, { runtime: "n3xn-intelligence-worker", wasmAvailable: typeof WebAssembly === "object", biomeVersion: BIOME_VERSION });
    return;
  }
  if (message.type === "cancel") {
    jobs.delete(message.requestId);
    return;
  }
  if (message.type === "initialize") {
    try {
      await ensureBiome(message.requestId);
      reply("ready", message.requestId, { tool: "biome", version: BIOME_VERSION });
    } catch (error) {
      reply("tool-missing", message.requestId, { tool: "biome", version: BIOME_VERSION, error: error.message || String(error) });
    }
    return;
  }
  if (!["analyze", "format", "fix"].includes(message.type)) return;
  try {
    const operation = () => message.type === "analyze"
      ? analyze(message)
      : format(message, message.type === "fix");
    // The WASM workspace is mutable. Serialize document updates so two edits
    // cannot race while applying deltas to the same cached source snapshot.
    const current = operationQueue.then(operation, operation);
    operationQueue = current.catch(() => {});
    const result = await current;
    reply(message.type === "analyze" ? "analysis-result" : "format-result", message.requestId, {
      tool: "biome", version: BIOME_VERSION, path: message.path, modelVersion: message.version, ...result
    });
  } catch (error) {
    reply("tool-error", message.requestId, { tool: "biome", version: BIOME_VERSION, error: error.message || String(error) });
  }
});
