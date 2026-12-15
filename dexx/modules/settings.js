/**
 * Dexx browser settings module.
 * Keeps transport selection and route-shuffle controls out of the browser shell.
 */
const WISP_KEY = "n3xn_dexx_wisp";
const LEGACY_WISP_KEY = "n3xn_scramjet_wisp";

const $ = (id) => document.getElementById(id);

export function readSavedWisp() {
  try {
    const saved = localStorage.getItem(WISP_KEY) || localStorage.getItem(LEGACY_WISP_KEY) || "";
    if (saved && !localStorage.getItem(WISP_KEY)) localStorage.setItem(WISP_KEY, saved);
    return saved;
  } catch (_) {
    return "";
  }
}

export function createSettingsController(proxy, status) {
  function populateWispOptions(saved) {
    const select = $("wisp-select");
    if (!select) return;
    select.replaceChildren();
    const auto = document.createElement("option");
    auto.value = "auto";
    auto.textContent = "Auto — fastest working relay";
    select.append(auto);
    for (const url of proxy.getWispPool()) {
      const option = document.createElement("option");
      option.value = url;
      try {
        const parsed = new URL(url);
        option.textContent = parsed.hostname + (parsed.pathname !== "/" ? parsed.pathname : "");
      } catch (_) {
        option.textContent = url;
      }
      select.append(option);
    }
    const custom = document.createElement("option");
    custom.value = "custom";
    custom.textContent = "Custom…";
    select.append(custom);
    if (saved && proxy.getWispPool().includes(saved)) {
      select.value = saved;
    } else if (saved) {
      select.value = "custom";
      $("wisp-custom").value = saved;
      $("wisp-custom").hidden = false;
    } else {
      select.value = "auto";
    }
  }

  function renderShuffleButton() {
    const button = $("security-shuffle-toggle");
    if (!button) return;
    const enabled = proxy.isUrlShuffleEnabled();
    if ($("route-mode")) $("route-mode").value = proxy.getRouteMode();
    button.textContent = enabled ? "Disable Security Shuffling" : "Enable Security Shuffling";
    button.setAttribute("aria-pressed", String(enabled));
    button.title = enabled
      ? "Turn off reversible proxy URL shuffling"
      : "Turn on reversible proxy URL shuffling";
  }

  function setupMonacoWarm() {
    const button = $("monaco-warm-all");
    const output = $("monaco-warm-status");
    if (!button || !output || button.dataset.bound === "1") return;
    button.dataset.bound = "1";

    const render = (data) => {
      const phase = data.phase || "progress";
      const total = Number(data.total) || 0;
      const completed = Number(data.completed) || 0;
      const cached = Number(data.cached) || 0;
      const failed = Number(data.failed) || 0;
      if (phase === "start" || phase === "progress") {
        button.disabled = true;
        button.textContent = "Caching Monaco…";
        output.textContent = "Caching " + completed.toLocaleString() + "/" + total.toLocaleString() +
          " assets · " + cached.toLocaleString() + " ready · " + failed.toLocaleString() + " failed" +
          (data.current ? " · " + data.current : "");
      } else if (phase === "complete") {
        button.disabled = true;
        button.textContent = "Monaco assets cached";
        output.textContent = data.skipped
          ? "All " + total.toLocaleString() + " Monaco package assets were already cached; no repeat download was needed."
          : "Complete: " + cached.toLocaleString() + " Monaco package assets are cached for offline use.";
      } else if (phase === "quota") {
        button.disabled = false;
        button.textContent = "Retry Monaco asset cache";
        output.textContent = "Browser storage quota reached after " + cached.toLocaleString() +
          "/" + total.toLocaleString() + " assets. Free storage, then retry.";
      } else if (phase === "partial") {
        button.disabled = false;
        button.textContent = "Retry missing Monaco assets";
        output.textContent = "Partial cache: " + cached.toLocaleString() + "/" + total.toLocaleString() +
          " assets ready; " + failed.toLocaleString() + " failed. Retry to fetch missing assets.";
      } else if (phase === "error") {
        button.disabled = false;
        button.textContent = "Retry Monaco asset cache";
        output.textContent = "Monaco cache failed: " + (data.error || "unknown error");
      }
    };

    navigator.serviceWorker?.addEventListener("message", (event) => {
      const data = event.data || {};
      if (data.type === "N3XN_MONACO_PROGRESS") render(data);
    });

    button.addEventListener("click", () => {
      const worker = navigator.serviceWorker?.controller;
      if (!worker) {
        output.textContent = "The n3xn root service worker is not controlling this page yet.";
        return;
      }
      button.disabled = true;
      button.textContent = "Starting Monaco cache…";
      output.textContent = "Checking cached files and preparing the pinned 0.52.0 package…";
      worker.postMessage({ type: "N3XN_MONACO_WARM_ALL" });
    });
  }

  function init() {
    populateWispOptions(readSavedWisp());
    // Proxy URLs are always generated under /dexx/. The root SW
    // continues to accept legacy /scramjet/ proxy URLs without exposing
    // /scramjet/ as a browser or settings route.
    try {
      const savedPrefix = proxy.getRoutePrefix();
      if ($("route-prefix")) $("route-prefix").value = savedPrefix;
      proxy.setRoutePrefix(savedPrefix);
      if ($("route-mode")) $("route-mode").value = proxy.getRouteMode();
    } catch (_) {}
    renderShuffleButton();
    setupMonacoWarm();

    $("route-prefix")?.addEventListener("change", () => {
      try { proxy.setRoutePrefix($("route-prefix").value); status("Saved route prefix " + $("route-prefix").value + " · reload Dexx to apply to new proxy sessions.", "ready"); }
      catch (error) { status(error.message || String(error), "failed"); }
    });
    $("route-mode")?.addEventListener("change", () => {
      try {
        proxy.setRouteMode($("route-mode").value);
        renderShuffleButton();
        status("URL format applied to new navigations: " + $("route-mode").selectedOptions[0].textContent + ". Existing tabs keep their current URLs and remain readable.", "ready");
      } catch (error) { status(error.message || String(error), "failed"); }
    });
    const shuffleButton = $("security-shuffle-toggle");
    shuffleButton?.addEventListener("click", () => {
      const enabled = proxy.setRouteMode(proxy.isUrlShuffleEnabled() ? "percent" : "shuffle") === "shuffle";
      renderShuffleButton();
      status(
        enabled ? "Security URL shuffling enabled for new proxy navigations" : "Security URL shuffling disabled for new proxy navigations",
        "ready"
      );
    });

    $("wisp-select")?.addEventListener("change", () => {
      $("wisp-custom").hidden = $("wisp-select").value !== "custom";
    });

    $("apply-wisp")?.addEventListener("click", async (event) => {
      event.preventDefault();
      const value = $("wisp-select").value === "custom"
        ? $("wisp-custom").value.trim()
        : $("wisp-select").value;
      if (value !== "auto" && !/^wss?:\/\//i.test(value)) {
        status("Wisp must be a ws:// or wss:// URL", "failed");
        return;
      }
      try {
        status("Testing Wisp tunnel end-to-end…");
        let selected;
        if (!proxy.getStatus().ready) {
          await proxy.initialize(value === "auto" ? { autoWisp: true } : { wisp: value });
          selected = proxy.getStatus().wisp;
        } else {
          selected = await proxy.selectWorkingWisp(value === "auto" ? null : value, { strict: value !== "auto" });
        }
        if (!selected) throw new Error("Proxy initialized without a selected Wisp endpoint.");
        localStorage.setItem(WISP_KEY, selected);
        localStorage.removeItem(LEGACY_WISP_KEY);
        $("settings")?.close();
        status("Verified tunnel: " + selected, "ready");
      } catch (error) {
        status(error.message || String(error), "failed");
        console.error("[Dexx settings] Wisp selection failed:", error);
      }
    });

  }

  return { init, readSavedWisp, renderShuffleButton };
}
