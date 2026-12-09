/* N3XN Eruda controls: reliable toolbar activation + pointer-based floating-button drag. */
(function () {
  "use strict";
  if (window.__n3xnErudaControlsInstalled) return;
  window.__n3xnErudaControlsInstalled = true;

  const POS_KEY = "n3xn_eruda_entry_position";
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const getEntryButton = () => {
    try {
      const root = window.eruda && window.eruda._$el && window.eruda._$el.get
        ? window.eruda._$el.get(0) : null;
      const scope = root && (root.shadowRoot || root);
      return scope && scope.querySelector(".eruda-entry-btn");
    } catch (_) { return null; }
  };
  const readPosition = () => {
    try {
      const value = JSON.parse(localStorage.getItem(POS_KEY) || "null");
      return value && Number.isFinite(value.x) && Number.isFinite(value.y) ? value : null;
    } catch (_) { return null; }
  };
  const writePosition = (button, x, y, persist = true) => {
    const rect = button.getBoundingClientRect();
    const pos = {
      x: Math.round(clamp(x, 0, Math.max(0, innerWidth - rect.width))),
      y: Math.round(clamp(y, 0, Math.max(0, innerHeight - rect.height)))
    };
    button.style.setProperty("position", "fixed", "important");
    button.style.setProperty("left", pos.x + "px", "important");
    button.style.setProperty("top", pos.y + "px", "important");
    button.style.setProperty("right", "auto", "important");
    button.style.setProperty("bottom", "auto", "important");
    button.style.setProperty("margin", "0", "important");
    button.style.setProperty("transform", "none", "important");
    button.style.setProperty("touch-action", "none", "important");
    button.style.setProperty("z-index", "2147483647", "important");
    button.style.setProperty("pointer-events", "auto", "important");
    if (persist) { try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch (_) {} }
  };
  const applySavedPosition = (button) => {
    const saved = readPosition();
    if (saved) writePosition(button, saved.x, saved.y);
    else {
      button.style.setProperty("touch-action", "none", "important");
      button.style.setProperty("pointer-events", "auto", "important");
    }
  };

  // Eruda's bundled drag helper selects mouse OR touch at load time. That
  // breaks hybrid ChromeOS pointer input. Intercept its entry button before
  // the bundled handler and use one Pointer Events path for mouse, pen, and touch.
  let activeDrag = null;
  window.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const path = typeof event.composedPath === "function" ? event.composedPath() : [event.target];
    const button = path.find((node) => node && node.classList && node.classList.contains("eruda-entry-btn"));
    if (!button) return;

    applySavedPosition(button);
    const rect = button.getBoundingClientRect();
    activeDrag = {
      button,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left: rect.left,
      top: rect.top,
      moved: false
    };
    event.preventDefault();
    event.stopImmediatePropagation();
    try { button.setPointerCapture(event.pointerId); } catch (_) {}
  }, true);

  window.addEventListener("pointermove", (event) => {
    const drag = activeDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    event.preventDefault();
    event.stopImmediatePropagation();
    writePosition(drag.button, drag.left + dx, drag.top + dy, false);
  }, true);

  const finishDrag = (event, cancelled) => {
    const drag = activeDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    activeDrag = null;
    event.preventDefault();
    event.stopImmediatePropagation();
    try { drag.button.releasePointerCapture(event.pointerId); } catch (_) {}
    if (!drag.moved && !cancelled) {
      try {
        if (!window.eruda || window.eruda._isInit !== true) throw new Error("Eruda is not initialized yet.");
        // Eruda exposes show()/hide(); toggle() is not part of its public API.
        // Prefer its internal visibility flag when available, otherwise use
        // the state mirrored by this controller and the toolbar integration.
        const eruda = window.eruda;
        const visible = typeof eruda._isShow === "boolean"
          ? eruda._isShow
          : !!window.__n3xnErudaVisible;
        if (visible) {
          if (typeof eruda.hide !== "function") throw new Error("Eruda hide() is unavailable.");
          eruda.hide();
          window.__n3xnErudaVisible = false;
        } else {
          if (typeof eruda.show !== "function") throw new Error("Eruda show() is unavailable.");
          eruda.show();
          window.__n3xnErudaVisible = true;
        }
      } catch (error) {
        console.error("[n3xn Eruda] Entry button toggle failed:", {
          name: error && error.name,
          message: error && error.message,
          stack: error && error.stack,
          erudaPresent: !!window.eruda,
          initialized: !!(window.eruda && window.eruda._isInit === true),
          hasShow: !!(window.eruda && typeof window.eruda.show === "function"),
          hasHide: !!(window.eruda && typeof window.eruda.hide === "function"),
          isShow: window.eruda && window.eruda._isShow,
          mirroredVisible: window.__n3xnErudaVisible
        });
      }
    } else if (drag.moved) {
      const rect = drag.button.getBoundingClientRect();
      writePosition(drag.button, rect.left, rect.top);
    }
  };
  window.addEventListener("pointerup", (event) => finishDrag(event, false), true);
  window.addEventListener("pointercancel", (event) => finishDrag(event, true), true);

  // Restore the floating button position after Eruda creates its shadow UI.
  const installObserver = new MutationObserver(() => {
    const button = getEntryButton();
    if (button && !button.__n3xnPointerDragReady) {
      button.__n3xnPointerDragReady = true;
      applySavedPosition(button);
    }
  });
  if (document.documentElement) {
    installObserver.observe(document.documentElement, { childList: true, subtree: true });
  }
  const restore = () => {
    const button = getEntryButton();
    if (button) applySavedPosition(button);
  };
  document.addEventListener("DOMContentLoaded", restore, { once: true });
  window.addEventListener("resize", () => {
    const button = getEntryButton();
    const rect = button && button.getBoundingClientRect();
    if (button && rect) writePosition(button, rect.left, rect.top);
  });

  // Capture the toolbar click independently of app.js so a failed/rebound
  // app listener cannot leave the visible DevTools button inert.
  document.addEventListener("click", async (event) => {
    const button = event.target && event.target.closest && event.target.closest("#btn-eruda");
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    try {
      const moduleUrl = new URL("./js/eruda.js", document.baseURI).href;
      const integration = await import(moduleUrl);
      await integration.toggleEruda();
      const status = document.getElementById("status-msg");
      if (status) status.textContent = "Eruda DevTools";
    } catch (error) {
      console.error("[n3xn Eruda] Toolbar activation failed:", error);
      const status = document.getElementById("status-msg");
      if (status) status.textContent = "Eruda failed: " + (error && error.message || error);
    }
  }, true);
})();
