/**
 * N3XN Seti file icon theme.
 * Uses Microsoft's VS Code Seti icon theme manifest and glyph font, bundled locally.
 * Theme license: MIT (VS Code repository).
 */
const THEME_URL = new URL("../icons/vs-seti-icon-theme.json", import.meta.url);
const FONT_URL = new URL("../icons/seti.woff.b64", import.meta.url);
let theme = null;
let themePromise = null;
let fontPromise = null;
let fontReady = false;

async function fetchLocal(url, attempts = 3) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url, { cache: attempt ? "reload" : "default", credentials: "same-origin" });
      if (!response.ok) throw new Error("HTTP " + response.status + " for " + url.pathname);
      return response;
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) await new Promise(resolve => setTimeout(resolve, 180 * (attempt + 1)));
    }
  }
  throw lastError || new Error("Local icon asset unavailable");
}

async function loadFont() {
  if (fontReady) return true;
  if (fontPromise) return fontPromise;
  fontPromise = (async () => {
    const response = await fetchLocal(FONT_URL);
    const encoded = (await response.text()).replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length < 1000) throw new Error("Seti font cache is invalid");
    const face = new FontFace("N3XN Seti", "url(data:font/woff;base64," + encoded + ")");
    await face.load();
    document.fonts.add(face);
    fontReady = true;
    return true;
  })().catch(error => {
    fontPromise = null;
    throw error;
  });
  return fontPromise;
}

export async function loadFileIconTheme() {
  if (theme && fontReady) return theme;
  if (themePromise) return themePromise;
  themePromise = (async () => {
    if (!theme) {
      const response = await fetchLocal(THEME_URL);
      const parsed = await response.json();
      if (!parsed?.iconDefinitions || !parsed?.file || !parsed?.folder) throw new Error("Seti icon manifest is incomplete");
      theme = parsed;
    }
    // Keep the parsed manifest on transient font failures so a later retry only
    // needs to recover the font asset, not re-download/re-parse the JSON.
    await loadFont();
    return theme;
  })().catch(error => {
    themePromise = null;
    console.warn("[n3xn icons] Local Seti theme unavailable; using built-in fallback icons.", error);
    throw error;
  });
  return themePromise;
}

function normalizeName(value) { return String(value || "").toLowerCase(); }
function pickAssociation(map, name, parent) {
  if (!map) return null;
  const parentSegment = parent ? normalizeName(parent).replace(/\\/+$/, "").split("/").pop() : "";
  const directParent = parentSegment ? parentSegment + "/" + normalizeName(name) : "";
  if (directParent && Object.prototype.hasOwnProperty.call(map, directParent)) return map[directParent];
  const key = Object.keys(map).find(candidate => !candidate.includes("/") && normalizeName(candidate) === normalizeName(name));
  return key ? map[key] : null;
}
function extensionAssociation(map, name, parent) {
  if (!map) return null;
  const lower = normalizeName(name);
  const parentName = parent ? normalizeName(parent).replace(/\\/+$/, "").split("/").pop() + "/" : "";
  const keys = Object.keys(map).sort((a,b) => b.length-a.length);
  for (const key of keys) {
    const normalized = normalizeName(key);
    if (normalized.includes("/")) {
      if (parentName && normalized.startsWith(parentName) && lower.endsWith("." + normalized.slice(normalized.indexOf("/") + 1))) return map[key];
    } else if (lower.endsWith("." + normalized)) return map[key];
  }
  return null;
}
const LANGUAGE_BY_EXTENSION = {
  js:"javascript",mjs:"javascript",cjs:"javascript",jsx:"javascript",
  ts:"typescript",tsx:"typescript",py:"python",pyi:"python",rs:"rust",go:"go",
  html:"html",htm:"html",css:"css",scss:"scss",less:"less",json:"json",jsonc:"jsonc",
  md:"markdown",mdx:"markdown",yml:"yaml",yaml:"yaml",toml:"toml",xml:"xml",
  sh:"shellscript",bash:"shellscript",sql:"sql",lua:"lua",php:"php",rb:"ruby",
  java:"java",kt:"kotlin",c:"c",h:"cpp",cc:"cpp",cpp:"cpp",cs:"csharp",
  swift:"swift",dart:"dart",r:"r",ex:"elixir",exs:"elixir",vue:"vue",svelte:"svelte"
};

function definitionFor(id) {
  if (!id || !theme) return null;
  const definition = theme.iconDefinitions?.[id];
  if (!definition) return null;
  if (definition.fontCharacter) {
    const raw = String(definition.fontCharacter).replace(/^\\/, "");
    const code = parseInt(raw, 16);
    if (Number.isFinite(code)) return { glyph: String.fromCodePoint(code), color: definition.fontColor || "#9da5b4", font: true, id };
  }
  if (definition.iconPath) return { src: new URL("../icons/" + definition.iconPath.replace(/^\.\//, ""), import.meta.url).href, id };
  return null;
}

export function resolveSetiIcon(name, options = {}) {
  if (!theme || !fontReady) return null;
  const isDir = !!options.isDir;
  const expanded = !!options.expanded;
  const parent = options.parent || "";
  const root = !!options.root;
  let id = null;
  if (isDir) {
    const folderMap = expanded ? theme.folderNamesExpanded : theme.folderNames;
    id = pickAssociation(folderMap, name, parent);
    if (!id && root) id = expanded ? theme.rootFolderExpanded || theme.rootFolder : theme.rootFolder;
    if (!id) id = expanded ? theme.folderExpanded || theme.folder : theme.folder;
  } else {
    id = pickAssociation(theme.fileNames, name, parent);
    if (!id) id = extensionAssociation(theme.fileExtensions, name, parent);
    if (!id) {
      const ext = normalizeName(name).split(".").pop();
      const language = LANGUAGE_BY_EXTENSION[ext];
      if (language) id = theme.languageIds?.[language] || null;
    }
    if (!id) id = theme.file;
  }
  return definitionFor(id) || definitionFor(isDir ? theme.folder : theme.file);
}

export function applySetiIcon(element, name, options = {}) {
  const icon = resolveSetiIcon(name, options);
  if (!icon) return false;
  element.classList.add("seti-file-icon");
  if (icon.glyph) {
    element.textContent = icon.glyph;
    element.style.fontFamily = '"N3XN Seti", sans-serif';
    element.style.color = icon.color;
  } else if (icon.src) {
    element.textContent = "";
    element.style.backgroundImage = 'url("' + icon.src + '")';
    element.style.backgroundSize = "contain";
    element.style.backgroundRepeat = "no-repeat";
    element.style.backgroundPosition = "center";
  }
  element.setAttribute("aria-hidden", "true");
  element.dataset.iconId = icon.id || "";
  return true;
}

export function isSetiReady() { return !!(theme && fontReady); }
