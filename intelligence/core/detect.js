const EXTENSIONS = new Map([
  [".js", "javascript"], [".mjs", "javascript"], [".cjs", "javascript"], [".jsx", "javascript"],
  [".ts", "typescript"], [".mts", "typescript"], [".cts", "typescript"], [".tsx", "typescript"],
  [".json", "json"], [".jsonc", "json"], [".ipynb", "json"],
  [".css", "css"], [".scss", "scss"], [".less", "less"],
  [".html", "html"], [".htm", "html"], [".xhtml", "html"], [".vue", "html"], [".svelte", "html"], [".astro", "html"], [".n3-site", "html"],
  [".xml", "xml"], [".svg", "xml"], [".xsl", "xml"], [".xslt", "xml"],
  [".md", "markdown"], [".markdown", "markdown"], [".mdx", "mdx"],
  [".yaml", "yaml"], [".yml", "yaml"], [".toml", "ini"], [".ini", "ini"], [".properties", "ini"], [".conf", "ini"], [".cfg", "ini"],
  [".graphql", "graphql"], [".gql", "graphql"],
  [".py", "python"], [".pyw", "python"], [".lua", "lua"], [".rs", "rust"], [".go", "go"], [".java", "java"],
  [".c", "c"], [".h", "c"], [".cpp", "cpp"], [".cc", "cpp"], [".cxx", "cpp"], [".hpp", "cpp"], [".hh", "cpp"], [".hxx", "cpp"],
  [".cs", "csharp"], [".csx", "csharp"], [".fs", "fsharp"], [".fsi", "fsharp"], [".fsx", "fsharp"], [".vb", "vb"],
  [".sh", "shell"], [".bash", "shell"], [".zsh", "shell"], [".ps1", "powershell"], [".psm1", "powershell"], [".psd1", "powershell"], [".bat", "bat"], [".cmd", "bat"],
  [".sql", "sql"], [".php", "php"], [".rb", "ruby"], [".r", "r"], [".pl", "perl"], [".pm", "perl"],
  [".swift", "swift"], [".kt", "kotlin"], [".kts", "kotlin"], [".dart", "dart"], [".jl", "julia"],
  [".ex", "elixir"], [".exs", "elixir"], [".scala", "scala"], [".sc", "scala"],
  [".clj", "clojure"], [".cljs", "clojure"], [".cljc", "clojure"], [".edn", "clojure"],
  [".scm", "scheme"], [".ss", "scheme"], [".rkt", "scheme"],
  [".tf", "hcl"], [".tfvars", "hcl"], [".hcl", "hcl"], [".proto", "proto"], [".sol", "sol"], [".wgsl", "wgsl"],
  [".diff", "plaintext"], [".patch", "plaintext"], [".log", "plaintext"], [".dockerfile", "dockerfile"], [".m", "objective-c"], [".s", "mips"], [".asm", "mips"]
]);
const FILENAMES = new Map([
  ["dockerfile", "dockerfile"], ["containerfile", "dockerfile"], ["makefile", "shell"],
  ["cmakelists.txt", "plaintext"], ["justfile", "shell"],
  [".env", "ini"], [".env.local", "ini"], [".env.development", "ini"], [".env.production", "ini"],
  [".gitignore", "plaintext"], [".dockerignore", "plaintext"], [".gitattributes", "plaintext"],
  [".prettierrc", "json"], [".eslintrc", "json"], [".babelrc", "json"],
  [".editorconfig", "ini"], ["tsconfig.json", "json"], ["jsconfig.json", "json"],
  ["package.json", "json"], ["biome.json", "json"], ["biome.jsonc", "jsonc"],
  ["readme", "markdown"], ["license", "plaintext"]
]);
const SHEBANGS = [
  [/^#!.*\b(node|deno|bun)\b/, "javascript"],
  [/^#!.*\bpython(?:\d+(?:\.\d+)*)?\b/, "python"],
  [/^#!.*\b(bash|sh|zsh)\b/, "shell"],
  [/^#!.*\blua\b/, "lua"],
  [/^#!.*\bphp\b/, "php"],
  [/^#!.*\bruby\b/, "ruby"],
  [/^#!.*\bperl\b/, "perl"]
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
  const firstLine = sample.split(/\r?\n/, 1)[0] || "";
  for (const [pattern, language] of SHEBANGS) if (pattern.test(firstLine)) return { language, source: "shebang", confidence: 0.95 };
  if (/^\s*<!doctype\s+html|^\s*<html\b/i.test(sample)) return { language: "html", source: "content", confidence: 0.82 };
  if (/^\s*\{[\s\S]*\}\s*$/.test(sample) && /"(?:name|version|scripts|dependencies)"\s*:/.test(sample)) return { language: "json", source: "content", confidence: 0.7 };
  if (hints.projectType === "typescript" && /\binterface\s+\w+|:\s*(?:string|number|boolean)\b/.test(sample)) return { language: "typescript", source: "project", confidence: 0.65 };
  return { language: "plaintext", source: "fallback", confidence: 0.2 };
}
export function listKnownLanguages() { return [...new Set(EXTENSIONS.values())].sort(); }
