import { applyAppTheme } from "../js/themes-catalog.js";

export default async function init(api) {
  api.registerPlugin({
    id: "crt-visual",
    name: "CRT Phosphor Visual System",
    version: "1.0.0",
    description: "Unified black, red, blue, grey and white shell theme with lightweight CSS motion."
  });
  api.registerCommand("theme.crt", () => applyAppTheme("crt-phosphor"), {
    label: "Switch to CRT Phosphor"
  });
  api.on("app:plugins-ready", () => {
    document.documentElement.classList.add("n3xn-crt-active");
  });
}
