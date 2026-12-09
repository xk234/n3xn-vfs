import { state, readFile, saveFile } from "./project.js";
let editor = null;
let models = new Map();
let loading = null;
function languageFor(path) {
  const ext = String(path).split(".").pop().toLowerCase();
  return ({ html:"html",htm:"html",css:"css",js:"javascript",mjs:"javascript",ts:"typescript",json:"json",md:"markdown",svg:"xml",xml:"xml",scss:"scss",less:"less",yaml:"yaml",yml:"yaml" })[ext] || "plaintext";
}
export async function initCodeEditor(container) {
  if (editor) return editor;
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    if (!window.require) return reject(new Error("Monaco loader is unavailable. Check the service-worker cache."));
    window.require(["vs/editor/editor.main"], () => {
      editor = window.monaco.editor.create(container, { value:"", language:"html", theme:"vs-dark", automaticLayout:true, minimap:{enabled:false}, fontSize:13, tabSize:2, wordWrap:"on", scrollBeyondLastLine:false, formatOnPaste:true, formatOnType:true });
      window.monaco.editor.defineTheme("n3xn-html", { base:"vs-dark", inherit:true, rules:[{token:"tag",foreground:"70e7d0"},{token:"attribute.name",foreground:"76a9ff"}], colors:{"editor.background":"#080b12","editorLineNumber.foreground":"#526176","editorCursor.foreground":"#70e7d0","editor.selectionBackground":"#254e55"} });
      editor.updateOptions({theme:"n3xn-html"});
      resolve(editor);
    }, reject);
  }).catch((error) => { loading = null; throw error; });
  return loading;
}
export async function openInEditor(path) {
  const p = String(path);
  if (!models.has(p)) {
    const record = await readFile(p);
    const text = record.text || (typeof record.content === "string" ? record.content : new TextDecoder().decode(record.content || new Uint8Array()));
    const model = window.monaco.editor.createModel(text, languageFor(p), window.monaco.Uri.parse("file://" + encodeURI(p)));
    models.set(p, model);
    model.onDidChangeContent(() => state.dirty.add(p));
  }
  state.activePath = p;
  editor.setModel(models.get(p));
  return p;
}
export function activeEditor() { return editor; }
export function modelFor(path) { return models.get(path); }
export function openPaths() { return [...models.keys()]; }
export async function saveOpenFiles() {
  const results = [];
  for (const [path, model] of models) if (state.dirty.has(path)) { await saveFile(path, model.getValue()); results.push(path); }
  return results;
}
export function insertAtCursor(text) {
  if (!editor) return;
  const selection = editor.getSelection();
  editor.executeEdits("html-plus-insert", [{ range: selection, text, forceMoveMarkers:true }]);
  editor.focus();
}
export function getValue(path = state.activePath) { return models.get(path)?.getValue() || ""; }
export function disposeModels() { for (const model of models.values()) model.dispose(); models.clear(); editor?.setModel(null); }
