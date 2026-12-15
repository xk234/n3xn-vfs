import { detectLanguage } from "./detect.js";
import { findToolsFor } from "./registry.js";
const attached = new WeakMap();
const listeners = new Set();
function emit(event) { for (const listener of listeners) { try { listener(event); } catch (error) { console.error("[n3xn intelligence] listener failed", error); } } }
export function onDiagnostics(listener) { listeners.add(listener); return () => listeners.delete(listener); }
export function normalizeDiagnostic(item, model) {
  const line = Math.max(1, Number(item.line || item.startLineNumber || 1));
  const column = Math.max(1, Number(item.column || item.startColumn || 1));
  return {
    source: String(item.source || "n3xn-intelligence"),
    code: item.code == null ? undefined : String(item.code),
    message: String(item.message || "Diagnostic"),
    severity: item.severity || "warning",
    range: item.range || { startLineNumber: line, startColumn: column, endLineNumber: Number(item.endLine || line), endColumn: Number(item.endColumn || column + 1) },
    path: item.path || model?.uri?.path || null
  };
}
export function attachModel(model, options = {}) {
  if (!model || typeof model.getValue !== "function") throw new TypeError("A Monaco text model is required");
  if (attached.has(model)) return attached.get(model);
  const initial = detectLanguage(options.path || model.uri?.path || "", model.getValue(), { language: options.language });
  const record = { model, path: options.path || model.uri?.path || "", language: initial.language, disposables: [], diagnostics: [], version: model.getVersionId?.() || 0, disposed: false };
  record.disposables.push(model.onDidChangeContent?.(() => {
    record.version = model.getVersionId?.() || record.version + 1;
    emit({ type: "model-change", model, path: record.path, language: record.language, version: record.version });
  }));
  record.disposables = record.disposables.filter(Boolean);
  attached.set(model, record);
  emit({ type: "model-attached", model, path: record.path, language: record.language });
  return record;
}
export function detachModel(model) {
  const record = attached.get(model);
  if (!record) return false;
  record.disposed = true;
  for (const disposable of record.disposables) { try { disposable.dispose(); } catch (_) {} }
  attached.delete(model);
  emit({ type: "model-detached", model, path: record.path, language: record.language });
  return true;
}
export function getModelRecord(model) { return attached.get(model) || null; }
export function setModelLanguage(model, language) {
  const record = attached.get(model) || attachModel(model, { language });
  record.language = String(language || "plaintext");
  emit({ type: "language-change", model, path: record.path, language: record.language });
  return record;
}
export function publishDiagnostics(model, source, diagnostics) {
  const record = attached.get(model) || attachModel(model);
  const normalized = (diagnostics || []).map(item => normalizeDiagnostic({ ...item, source: item.source || source }, model));
  record.diagnostics = record.diagnostics.filter(item => item.source !== source).concat(normalized);
  emit({ type: "diagnostics", model, path: record.path, diagnostics: normalized, all: record.diagnostics.slice() });
  return normalized;
}
export function clearDiagnostics(model, source) {
  const record = attached.get(model);
  if (!record) return;
  record.diagnostics = source ? record.diagnostics.filter(item => item.source !== source) : [];
  emit({ type: "diagnostics-cleared", model, path: record.path, source: source || null, all: record.diagnostics.slice() });
}
export function getDiagnostics(model) { return attached.get(model)?.diagnostics.slice() || []; }
export function getAvailableTools(language, capability) { return findToolsFor(language, capability); }
