const EXTENSIONS = new Map([
  [".js", "javascript"], [".mjs", "javascript"], [".cjs", "javascript"],
  [".jsx", "javascriptreact"], [".ts", "typescript"], [".mts", "typescript"],
  [".cts", "typescript"], [".tsx", "typescriptreact"], [".json", "json"],
  [".jsonc", "jsonc"], [".css", "css"], [".scss", "scss"], [".less", "less"],
  [".html", "html"], [".htm", "html"], [".xml", "xml"], [".svg", "xml"],
  [".md", "markdown"], [".mdx", "mdx"], [".yaml", "yaml"], [".yml", "yaml"],
  [".graphql", "graphql"], [".gql", "graphql"], [".py", "python"],
  [".lua", "lua"], [".rs", "rust"], [".go", "go"], [".java", "java"],
  [".c", "c"], [".h", "c"], [".cpp", "cpp"], [".hpp", "cpp"],
  [".sh", "shell"], [".bash", "shell"], [".sql", "sql"]
]);
const FILENAMES = new Map([
  ["dockerfile", "dockerfile"], ["makefile", "makefile"],
  [".gitignore", "ignore"], [".prettierrc", "json"],
  [".eslintrc", "json"], [".babelrc", "json"],
  ["tsconfig.json", "json"], ["jsconfig.json", "json"],
  ["package.json", "json"], ["biome.json", "json"],
  ["biome.jsonc", "jsonc"], [".editorconfig", "ini"]
]);
const SHEBANGS = [
  [/^#!.*\b(node|deno|bun)\b/, "javascript"],
  [/^#!.*\bpython(?:\d+(?:\.\d+)*)?\b/, "python"],
  [/^#!.*\b(bash|sh|zsh)\b/, "shell"],
  [/^#!.*\blua\b/, "lua"]
];
function basename(path) { return String(path || "").replace(/\\/g, "/").split("/").pop() || ""; }
function extension(path) {
  const name = basename(path).toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot) : "";
}
export function detectLanguage(path, content = "", hints = {}) {
  const name = basename(path).toLowerCase();
  if (hints.language) return { language: String(hints.language), source: "explicit", confidence: 1 };
  if (FILENAMES.has(name)) return { language: FILENAMES.get(name), source: "filename", confidence: 1 };
  const ext = extension(name);
  if (EXTENSIONS.has(ext)) return { language: EXTENSIONS.get(ext), source: "extension", confidence: 0.98 };
  const sample = String(content || "").slice(0, 4096);
  for (const [pattern, language] of SHEBANGS) if (pattern.test(sample.split(/\r?\n/, 1)[0] || "")) return { language, source: "shebang", confidence: 0.95 };
  if (/^\s*<!doctype\s+html|^\s*<html\b/i.test(sample)) return { language: "html", source: "content", confidence: 0.82 };
  if (/^\s*\{[\s\S]*\}\s*$/.test(sample) && /"(?:name|version|scripts|dependencies)"\s*:/.test(sample)) return { language: "json", source: "content", confidence: 0.7 };
  if (hints.projectType === "typescript" && /\binterface\s+\w+|:\s*(?:string|number|boolean)\b/.test(sample)) return { language: "typescript", source: "project", confidence: 0.65 };
  return { language: "plaintext", source: "fallback", confidence: 0.2 };
}
export function listKnownLanguages() { return [...new Set(EXTENSIONS.values())].sort(); }
