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
    button.textContent = enabled ? "Disable Security Shuffling" : "Enable Security Shuffling";
    button.setAttribute("aria-pressed", String(enabled));
    button.title = enabled
      ? "Turn off reversible proxy URL shuffling"
      : "Turn on reversible proxy URL shuffling";
  }

  function init() {
    populateWispOptions(readSavedWisp());
    renderShuffleButton();

    const shuffleButton = $("security-shuffle-toggle");
    shuffleButton?.addEventListener("click", () => {
      const enabled = proxy.setUrlShuffleEnabled(!proxy.isUrlShuffleEnabled());
      renderShuffleButton();
      status(
        enabled ? "Security URL shuffling enabled" : "Security URL shuffling disabled",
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
        const selected = value === "auto"
          ? await proxy.selectWorkingWisp()
          : await proxy.selectWorkingWisp(value, { strict: true });
        localStorage.setItem(WISP_KEY, selected);
        localStorage.removeItem(LEGACY_WISP_KEY);
        $("settings")?.close();
        status("Verified tunnel: " + selected, "ready");
      } catch (error) {
        status(error.message || String(error), "failed");
        console.error("[Dexx settings] Wisp selection failed:", error);
      }
    });

    $("active-wisp")?.addEventListener("click", () => $("settings")?.showModal());
    $("settings-open")?.addEventListener("click", () => $("settings")?.showModal());
  }

  return { init, readSavedWisp, renderShuffleButton };
}
