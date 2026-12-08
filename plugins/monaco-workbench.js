export default async function init(api) {
  api.registerPlugin({
    id: "monaco-workbench",
    name: "Monaco Workbench Enhancements",
    version: "1.0.0",
    description: "Adds editor actions for minimap and word-wrap control."
  });
  api.registerEditorAction({
    id: "n3xn.workbench.toggleMinimap",
    label: "Toggle Minimap",
    contextMenuGroupId: "1_modification",
    run(editor) {
      const current = editor.getOption(window.monaco.editor.EditorOption.minimap).enabled;
      editor.updateOptions({ minimap: { enabled: !current } });
    }
  });
  api.registerEditorAction({
    id: "n3xn.workbench.toggleWordWrap",
    label: "Toggle Word Wrap",
    contextMenuGroupId: "1_modification",
    run(editor) {
      const current = editor.getOption(window.monaco.editor.EditorOption.wordWrap);
      editor.updateOptions({ wordWrap: current === "on" ? "off" : "on" });
    }
  });
}
