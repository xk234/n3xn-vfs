/* N3XN beta CRT byte-rain.
 * Glyphs are sourced from actual byte samples returned by the SW cache pass;
 * when no sample exists, only the measured byte count and resource label render.
 */
export function createBootEffects(canvas, onBytes = () => {}) {
  const ctx = canvas.getContext("2d", { alpha: true });
  let width = 0, height = 0, dpr = 1, columns = [], raf = 0, last = 0;
  let active = true, stage = 0, byteTotal = 0, tick = 0;
  let byteTape = [], resource = "WAITING FOR LOCAL ASSETS";
  const palette = ["#32d982", "#286bff", "#ff334f", "#f2f4f8"];
  const labels = ["CORE SHELL", "MONACO CORE", "ERUDA / DEXX", "SYSTEM READY"];
  const makeColumn = (index) => ({
    x: index * 14, y: -((index * 37) % Math.max(1, height)),
    speed: 0.65 + (index % 7) * 0.13,
    offset: (index * 11) % Math.max(1, byteTape.length || 4),
    phase: index % 4, trail: 7 + (index % 8)
  });
  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 1.2);
    width = Math.max(1, rect.width); height = Math.max(1, rect.height);
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    columns = Array.from({ length: Math.ceil(width / 14) + 1 }, (_, index) => makeColumn(index));
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas); resize();
  function push(record) {
    const bytes = Math.max(0, Number(record?.bytes) || 0);
    if (!bytes) return;
    byteTotal += bytes;
    resource = String(record.resource || "LOCAL ASSET").split("/").slice(-2).join("/");
    const sample = String(record.byteSample || "").match(/[0-9a-f]{2}/gi) || [];
    const nibbles = sample.join("").toUpperCase().split("");
    if (!nibbles.length) nibbles.push(...Math.floor(bytes).toString(16).toUpperCase().split(""));
    byteTape = nibbles.slice(0, 64);
    if (!byteTape.length) byteTape = ["0"];
    for (const column of columns) {
      column.offset = (column.offset + bytes + column.phase) % byteTape.length;
      column.y = -((column.phase * 17 + byteTotal % Math.max(1, height)) % Math.max(1, height));
    }
    onBytes(byteTotal, record);
  }
  function setStage(value) { stage = Math.max(0, Math.min(3, Number(value) || 0)); }
  function draw(now) {
    if (!active) return;
    if (now - last >= 40) {
      last = now; tick++;
      ctx.fillStyle = "rgba(0,0,0,.24)"; ctx.fillRect(0, 0, width, height);
      ctx.font = "11px ui-monospace, SFMono-Regular, Consolas, monospace";
      ctx.textBaseline = "top";
      ctx.strokeStyle = "rgba(40,107,255,.10)"; ctx.lineWidth = 1;
      for (let x = 0; x < width; x += 56) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke(); }
      for (let y = (tick * 2) % 8; y < height; y += 8) {
        ctx.fillStyle = "rgba(255,255,255,.025)"; ctx.fillRect(0, y, width, 1);
      }
      if (byteTape.length) for (const column of columns) {
        const tapeLength = byteTape.length;
        for (let trail = 0; trail < column.trail; trail++) {
          const index = (column.offset + tick + trail * 3 + column.phase) % tapeLength;
          const glyph = byteTape[index] || "0";
          const y = column.y - trail * 15;
          if (y < -16 || y > height) continue;
          ctx.globalAlpha = Math.max(.08, 1 - trail / (column.trail + 1));
          ctx.fillStyle = trail === 0 ? "#ffffff" : palette[(column.phase + stage) % palette.length];
          ctx.shadowColor = trail === 0 ? "#f2f4f8" : palette[(column.phase + stage) % palette.length];
          ctx.shadowBlur = trail === 0 ? 12 : 5;
          ctx.fillText(glyph, column.x, y);
        }
        ctx.globalAlpha = 1; ctx.shadowBlur = 0;
        column.y += column.speed * 2.1;
        if (column.y - column.trail * 15 > height) {
          column.y = -((column.offset * 13 + column.phase * 19) % Math.max(1, height * .65));
          column.offset = (column.offset + 1) % tapeLength;
        }
      }
      const header = "N3XN // BETA  ·  " + (labels[stage] || "LOCAL STARTUP");
      ctx.globalAlpha = .9; ctx.font = "bold 10px ui-monospace, monospace";
      ctx.fillStyle = "#f2f4f8"; ctx.shadowColor = "#286bff"; ctx.shadowBlur = 9;
      ctx.fillText(header, 16, 16); ctx.shadowBlur = 0;
      ctx.font = "9px ui-monospace, monospace"; ctx.fillStyle = "#32d982";
      ctx.fillText("CACHE BYTES  " + byteTotal.toLocaleString(), 16, 32);
      ctx.fillStyle = "#6fa0ff"; ctx.fillText(String(resource).slice(0, 56), 16, 46);
      ctx.fillStyle = "#ff6478"; ctx.fillText("BYTE STREAM  //  CACHE RESPONSE TELEMETRY", 16, 60);
      ctx.globalAlpha = 1;
    }
    raf = requestAnimationFrame(draw);
  }
  raf = requestAnimationFrame(draw);
  return {
    push, setStage, get bytes() { return byteTotal; },
    destroy() { active = false; cancelAnimationFrame(raf); observer.disconnect(); ctx.clearRect(0, 0, width, height); }
  };
}
