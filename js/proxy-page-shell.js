/**
 * Top-level proxied HTML cloak bootstrap.
 * The imported shell checks window.top again and uses the same n3xn blob/iframe
 * architecture as the installed VFS shell. Nested documents are deliberately
 * left untouched to prevent recursive wrapping.
 */
if (typeof window !== "undefined" && typeof document !== "undefined" && window.top === window &&
    document.contentType === "text/html" && location.protocol === "https:" &&
    !document.documentElement?.hasAttribute("data-n3xn-cloak-shell")) {
  window.__N3XN_FORCE_PROXY_CLOAK = true;
  import("../n3xn-cloak-privacy-tools/cloak-shell.js").then(({ cloakShellResult }) => {
    window.__n3xnProxyCloakResult = cloakShellResult;
    if (!cloakShellResult?.activated) {
      console.debug("[n3xn proxy cloak] Shell not activated:", cloakShellResult?.reason || "unknown");
    }
  }).catch(error => console.warn("[n3xn proxy cloak] Bootstrap failed:", error));
}
