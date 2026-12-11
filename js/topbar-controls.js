(() => {
  const init = () => {
    const bar = document.querySelector(".topbar");
    const scroller = document.querySelector(".topbar .user-area");
    const left = document.getElementById("btn-topbar-left");
    const right = document.getElementById("btn-topbar-right");
    const fit = document.getElementById("btn-topbar-fit");
    if (!bar || !scroller || !left || !right || !fit || bar.dataset.n3xnToolbarReady) return;
    bar.dataset.n3xnToolbarReady = "1";
    const key = "n3xn_topbar_fit";
    const setFit = (enabled) => {
      bar.classList.toggle("topbar-fit", enabled);
      fit.setAttribute("aria-pressed", enabled ? "true" : "false");
      fit.textContent = enabled ? "Fit ✓" : "Fit";
      try { localStorage.setItem(key, enabled ? "1" : "0"); } catch (_) {}
    };
    left.addEventListener("click", () => scroller.scrollBy({ left: -Math.max(180, scroller.clientWidth * 0.72), behavior: "smooth" }));
    right.addEventListener("click", () => scroller.scrollBy({ left: Math.max(180, scroller.clientWidth * 0.72), behavior: "smooth" }));
    fit.addEventListener("click", () => setFit(!bar.classList.contains("topbar-fit")));
    let saved = false;
    try { saved = localStorage.getItem(key) === "1"; } catch (_) {}
    setFit(saved);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
