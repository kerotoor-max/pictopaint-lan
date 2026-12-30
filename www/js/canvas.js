/* ===================== HIGH-PERFORMANCE 2-LAYER BEZIER CANVAS ENGINE ===================== */

const drawCanvas = document.getElementById("drawCanvas");
const drawCtx = drawCanvas ? drawCanvas.getContext("2d") : null;
const drawCommitted = document.createElement("canvas");
const drawCommittedCtx = drawCommitted.getContext("2d");

const impCanvas = document.getElementById("impCanvas");
const impCtx = impCanvas ? impCanvas.getContext("2d") : null;
const impCommitted = document.createElement("canvas");
const impCommittedCtx = impCommitted.getContext("2d");

let strokes = [];
let undoneStrokes = [];
let currentStroke = null;
let drawColor = DRAW_COLORS[0];
let drawSize = 7;
let isEraser = false;

let remoteActiveStrokes = new Map(); // strokeId -> stroke object being drawn live
let drawPendingPts = [];
let drawFlushTimer = null;
let drawChunkStarted = false;
let drawRaf = null;
let invisibleTimers = new Map();
let drawLastW = 0;
let drawLastH = 0;
let drawLastDpr = 1;

let impStrokes = [];
let impCurrStroke = null;
let impRemoteActiveStrokes = new Map();
let impPendingPts = [];
let impFlushTimer = null;
let impChunkStarted = false;
let impRaf = null;
let impLastW = 0;
let impLastH = 0;
let impLastDpr = 1;

const CHUNK_MS = 35;
const MIN_DIST_SQ = 0.000004; // ~0.002 normalized distance squared

function quantize(v) {
  return Math.round(Math.max(0, Math.min(1, v)) * 10000) / 10000;
}

function getActiveDrawStyle() {
  const isFat = typeof game !== "undefined" && game && game.sabotage && game.sabotage.kind === "fatbrush";
  return {
    size: isFat ? 26 : drawSize,
    eraser: isFat ? false : isEraser
  };
}

function initPalette() {
  const box = document.getElementById("colorPalette");
  if (!box) return;
  box.innerHTML = DRAW_COLORS.map((c, i) => {
    const label = (typeof DRAW_COLOR_NAMES !== "undefined" && DRAW_COLOR_NAMES[c]) || c;
    return `<button type="button" class="color-dot ${i === 0 ? "active" : ""}" data-color="${c}" style="background:${c}" aria-label="${label}" title="${label}" onclick="pickColor('${c}', this)"></button>`;
  }).join("");
  syncToolActiveUI();
  if (typeof initDuelPalette === "function") initDuelPalette();
}

function syncToolActiveUI() {
  const isFat = typeof game !== "undefined" && game && game.sabotage && game.sabotage.kind === "fatbrush";
  document.querySelectorAll(".size-btn").forEach((btn) => {
    const s = parseInt(btn.dataset.size, 10);
    btn.classList.toggle("active", !isEraser && !isFat && drawSize === s);
    btn.disabled = !!isFat;
  });
  const eraserBtn = document.getElementById("btnEraser");
  if (eraserBtn) {
    eraserBtn.classList.toggle("active", isEraser && !isFat);
    eraserBtn.disabled = !!isFat;
  }
  document.querySelectorAll(".color-dot").forEach((dot) => {
    const dc = (dot.getAttribute("data-color") || "").toLowerCase();
    const bg = (dot.getAttribute("style") || "").toLowerCase();
    dot.classList.toggle("active", !isEraser && (dc === drawColor.toLowerCase() || bg.includes(drawColor.toLowerCase())));
  });
}

function pickColor(c, el) {
  drawColor = c;
  isEraser = false;
  document.querySelectorAll(".color-dot").forEach((d) => d.classList.remove("active"));
  if (el) {
    el.classList.add("active");
    if (typeof el.scrollIntoView === "function") {
      try { el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); } catch (_) {}
    }
  }
  syncToolActiveUI();
}

function setSize(s) {
  if (typeof game !== "undefined" && game && game.sabotage && game.sabotage.kind === "fatbrush") return;
  drawSize = s;
  isEraser = false;
  syncToolActiveUI();
}

function setEraser() {
  if (typeof game !== "undefined" && game && game.sabotage && game.sabotage.kind === "fatbrush") return;
  isEraser = !isEraser;
  syncToolActiveUI();
}

/* ===================== SHARED SMOOTH BEZIER RENDERER ===================== */
function drawSmoothStroke(targetCtx, s, w, h) {
  if (!targetCtx || !s || !s.pts || s.pts.length === 0 || w <= 0 || h <= 0) return;
  targetCtx.save();
  targetCtx.lineCap = "round";
  targetCtx.lineJoin = "round";
  targetCtx.strokeStyle = s.eraser ? "#FFFFFF" : (s.color || "#0F172A");
  const baseWidth = s.size || 6;
  targetCtx.lineWidth = s.eraser ? baseWidth * 2.2 : baseWidth;
  targetCtx.beginPath();

  const p0 = s.pts[0];
  targetCtx.moveTo(p0.x * w, p0.y * h);
  if (s.pts.length === 1) {
    targetCtx.lineTo(p0.x * w + 0.1, p0.y * h + 0.1);
  } else {
    for (let i = 1; i < s.pts.length - 1; i++) {
      const mx = ((s.pts[i].x + s.pts[i + 1].x) / 2) * w;
      const my = ((s.pts[i].y + s.pts[i + 1].y) / 2) * h;
      targetCtx.quadraticCurveTo(s.pts[i].x * w, s.pts[i].y * h, mx, my);
    }
    const last = s.pts[s.pts.length - 1];
    targetCtx.lineTo(last.x * w, last.y * h);
  }
  targetCtx.stroke();
  targetCtx.restore();
}

function renderStrokesToDataUrl(strokeList, width = 480, height = 360) {
  const off = document.createElement("canvas");
  off.width = width;
  off.height = height;
  const octx = off.getContext("2d");
  octx.fillStyle = "#FFFFFF";
  octx.fillRect(0, 0, width, height);
  (strokeList || []).forEach((s) => drawSmoothStroke(octx, s, width, height));
  return off.toDataURL("image/png");
}

function renderMuseumShareCard(item) {
  const W = 1080;
  const H = 1080;
  const off = document.createElement("canvas");
  off.width = W;
  off.height = H;
  const c = off.getContext("2d");

  // Acrylic dot-grid background
  c.fillStyle = "#F5F7FA";
  c.fillRect(0, 0, W, H);
  c.fillStyle = "#CBD5E1";
  for (let y = 24; y < H; y += 36) {
    for (let x = 24; x < W; x += 36) {
      c.beginPath();
      c.arc(x, y, 2.2, 0, Math.PI * 2);
      c.fill();
    }
  }

  // Main tactile white card shadow + frame
  const roundRect = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  c.fillStyle = "rgba(15, 23, 42, 0.08)";
  roundRect(c, 74, 86, W - 148, H - 156, 44);
  c.fill();

  c.fillStyle = "#FFFFFF";
  c.strokeStyle = "#E2E8F0";
  c.lineWidth = 4;
  roundRect(c, 74, 70, W - 148, H - 156, 44);
  c.fill();
  c.stroke();

  // Header brand
  c.font = "900 44px system-ui, -apple-system, sans-serif";
  c.fillStyle = "#0F172A";
  c.fillText("Drawdle", 122, 148);
  const dw = c.measureText("Drawdle").width;
  c.fillStyle = "#F43F5E";
  c.fillText(".", 122 + dw, 148);

  // Outcome or Award pill
  const ok = !!(item && item.guessed);
  const hasAward = Boolean(item && item.awardTitle);
  const pillText = hasAward
    ? `${item.awardEmoji ? item.awardEmoji + " " : ""}${String(item.awardTitle).toUpperCase().slice(0, 22)}`
    : (ok ? "ACERTADA" : "CASI...");
  const toneColors = {
    cyan: ["#E0F2FE", "#0284C7"],
    ok: ["#D1FAE5", "#059669"],
    err: ["#FFE4E6", "#E11D48"],
    warn: ["#FEF3C7", "#B45309"],
    purp: ["#EDE9FE", "#7C3AED"]
  };
  const [pillBg, pillFg] = hasAward
    ? (toneColors[item.awardTone] || toneColors.purp)
    : (ok ? toneColors.ok : toneColors.err);
  c.font = "800 22px system-ui, -apple-system, sans-serif";
  const measuredW = Math.ceil(c.measureText(pillText).width);
  const pillW = Math.min(520, Math.max(188, measuredW + 48));
  const pillX = W - 122 - pillW;
  c.fillStyle = pillBg;
  roundRect(c, pillX, 108, pillW, 52, 26);
  c.fill();
  c.fillStyle = pillFg;
  c.textAlign = "center";
  c.fillText(pillText, pillX + pillW / 2, 142);
  c.textAlign = "left";

  // Artwork canvas frame
  const artX = 122, artY = 186, artW = W - 244, artH = 627;
  c.fillStyle = "#FFFFFF";
  c.strokeStyle = "#0F172A";
  c.lineWidth = 5;
  roundRect(c, artX, artY, artW, artH, 28);
  c.fill();
  c.stroke();

  if (item && item.imgEl && item.imgEl.complete && item.imgEl.naturalWidth > 0) {
    c.save();
    roundRect(c, artX + 4, artY + 4, artW - 8, artH - 8, 24);
    c.clip();
    c.drawImage(item.imgEl, artX + 4, artY + 4, artW - 8, artH - 8);
    c.restore();
  }

  // Word title + author
  c.fillStyle = "#0F172A";
  c.font = "900 54px system-ui, -apple-system, sans-serif";
  const word = String((item && item.word) || "Obra Drawdle");
  c.fillText(word.length > 22 ? word.slice(0, 21) + "…" : word, 122, 882);

  c.fillStyle = (item && item.teamColor) || "#0EA5E9";
  c.beginPath();
  c.arc(136, 926, 11, 0, Math.PI * 2);
  c.fill();

  c.fillStyle = "#475569";
  c.font = "700 28px system-ui, -apple-system, sans-serif";
  c.fillText(`Dibujado por ${(item && item.author) || "Jugador"}`, 160, 936);

  // Subtle footer
  c.fillStyle = "#64748B";
  c.font = "700 22px system-ui, -apple-system, sans-serif";
  c.textAlign = "right";
  c.fillText("powered by tskt", W - 122, 936);
  c.textAlign = "left";

  return off.toDataURL("image/png");
}

/* ===================== BOARD DRAW CANVAS ===================== */
function resizeCanvas(force = false) {
  if (!drawCanvas || !drawCtx) return;
  const wrap = document.getElementById("canvasWrap");
  if (!wrap || wrap.clientWidth <= 0 || wrap.clientHeight <= 0) return;

  const w = wrap.clientWidth;
  const h = wrap.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (!force && w === drawLastW && h === drawLastH && dpr === drawLastDpr) return;

  drawLastW = w;
  drawLastH = h;
  drawLastDpr = dpr;

  drawCanvas.width = Math.round(w * dpr);
  drawCanvas.height = Math.round(h * dpr);
  drawCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  drawCommitted.width = Math.round(w * dpr);
  drawCommitted.height = Math.round(h * dpr);
  drawCommittedCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  rebuildCommittedCanvas();
}

function rebuildCommittedCanvas() {
  if (!drawCommittedCtx || drawLastW <= 0 || drawLastH <= 0) return;
  drawCommittedCtx.fillStyle = "#FFFFFF";
  drawCommittedCtx.fillRect(0, 0, drawLastW, drawLastH);
  for (let i = 0; i < strokes.length; i++) {
    drawSmoothStroke(drawCommittedCtx, strokes[i], drawLastW, drawLastH);
  }
  presentDrawFrame();
}

function scheduleDrawFrame() {
  if (drawRaf !== null) return;
  drawRaf = requestAnimationFrame(() => {
    drawRaf = null;
    presentDrawFrame();
  });
}

function presentDrawFrame() {
  if (!drawCtx || drawLastW <= 0 || drawLastH <= 0) return;
  drawCtx.save();
  drawCtx.setTransform(1, 0, 0, 1, 0, 0);
  drawCtx.drawImage(drawCommitted, 0, 0);
  drawCtx.restore();

  if (remoteActiveStrokes.size > 0) {
    remoteActiveStrokes.forEach((s) => drawSmoothStroke(drawCtx, s, drawLastW, drawLastH));
  }
  if (currentStroke) {
    drawSmoothStroke(drawCtx, currentStroke, drawLastW, drawLastH);
  }
}

function getBoardPt(e) {
  const r = drawCanvas.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return { x: 0, y: 0 };
  let nx = (e.clientX - r.left) / r.width;
  let ny = (e.clientY - r.top) / r.height;
  if (document.getElementById("canvasWrap").classList.contains("inverted")) {
    nx = 1 - nx;
    ny = 1 - ny;
  }
  return { x: quantize(nx), y: quantize(ny) };
}

function scheduleInvisibleRemoval(strokeId, notifyServer = false) {
  if (!strokeId) return;
  clearTimeout(invisibleTimers.get(strokeId));
  const tm = setTimeout(() => {
    invisibleTimers.delete(strokeId);
    const before = strokes.length;
    strokes = strokes.filter((s) => s.id !== strokeId);
    if (strokes.length !== before) {
      rebuildCommittedCanvas();
    }
    if (notifyServer && typeof sendDrawWs === "function") {
      sendDrawWs({ action: "invisible_prune", strokeId });
    }
  }, 2000);
  invisibleTimers.set(strokeId, tm);
}

function clearInvisibleTimers() {
  invisibleTimers.forEach((tm) => clearTimeout(tm));
  invisibleTimers.clear();
}

function flushDrawChunk() {
  if (!currentStroke || drawPendingPts.length === 0) return;
  const pts = drawPendingPts.splice(0, drawPendingPts.length);
  if (typeof sendDrawWs === "function") {
    const payload = {
      action: "stroke_chunk",
      id: currentStroke.id,
      pts
    };
    if (!drawChunkStarted) {
      payload.start = true;
      payload.color = currentStroke.color;
      payload.size = currentStroke.size;
      payload.eraser = currentStroke.eraser;
      drawChunkStarted = true;
    }
    sendDrawWs(payload);
  }
}

function canStartBoardStroke() {
  if (typeof game === "undefined" || !game || game.phase !== "draw") return false;
  if (typeof isMyTurnToDraw !== "function" || !isMyTurnToDraw()) return false;
  if (typeof canDrawWithLimits === "function" && !canDrawWithLimits()) return false;
  return true;
}

function finishLocalBoardStroke(shouldNotify = true) {
  if (!currentStroke) return;
  clearInterval(drawFlushTimer);
  drawFlushTimer = null;

  const doneStroke = currentStroke;
  const wasInvisible = !!(typeof game !== "undefined" && game && game.sabotage && game.sabotage.kind === "invisible");

  flushDrawChunk();
  currentStroke = null;
  drawPendingPts = [];
  drawChunkStarted = false;

  if (doneStroke.pts.length > 0) {
    strokes.push(doneStroke);
    rebuildCommittedCanvas();
    if (typeof sendDrawWs === "function") {
      sendDrawWs({
        action: "stroke_end",
        id: doneStroke.id,
        stroke: doneStroke,
        invisible: wasInvisible
      });
    }
    if (wasInvisible) {
      scheduleInvisibleRemoval(doneStroke.id, true);
    }
    if (shouldNotify && typeof onLocalStrokeCompleted === "function") {
      onLocalStrokeCompleted();
    }
  }
}

function forceFinishActiveStroke() {
  if (currentStroke) {
    finishLocalBoardStroke(false);
  }
  if (impCurrStroke) {
    finishLocalImpStroke(false);
  }
  if (typeof duelCurrStroke !== "undefined" && duelCurrStroke && typeof finishLocalDuelStroke === "function") {
    finishLocalDuelStroke();
  }
}

if (drawCanvas) {
  drawCanvas.addEventListener("pointerdown", (e) => {
    if (!canStartBoardStroke()) return;
    if (typeof game !== "undefined" && game) {
      if (game.sabotage && game.sabotage.kind === "onestroke" && game.sabotage.strokeDone) {
        toast("Sabotaje: ya usaste tu único trazo", "warn");
        return;
      }
      if (game.strokeLimit > 0 && game.strokesUsed >= game.strokeLimit) {
        toast("Límite de trazos alcanzado", "warn");
        return;
      }
    }
    if (typeof hideHoldWordPeek === "function") hideHoldWordPeek();
    try { drawCanvas.setPointerCapture(e.pointerId); } catch (_) {}
    if (typeof ensureAudio === "function") ensureAudio();

    const style = getActiveDrawStyle();
    const pt = getBoardPt(e);
    currentStroke = {
      id: "s_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      color: style.eraser ? "#FFFFFF" : drawColor,
      size: style.size,
      eraser: style.eraser,
      pts: [pt]
    };
    undoneStrokes = [];
    drawPendingPts = [pt];
    drawChunkStarted = false;
    clearInterval(drawFlushTimer);
    drawFlushTimer = setInterval(flushDrawChunk, CHUNK_MS);
    scheduleDrawFrame();
    if (typeof syncUndoRedoUI === "function") syncUndoRedoUI();
  });

  drawCanvas.addEventListener("pointermove", (e) => {
    if (!currentStroke) return;
    const pt = getBoardPt(e);
    const prev = currentStroke.pts[currentStroke.pts.length - 1];
    const dx = pt.x - prev.x;
    const dy = pt.y - prev.y;
    if (dx * dx + dy * dy < MIN_DIST_SQ) return;

    currentStroke.pts.push(pt);
    drawPendingPts.push(pt);
    scheduleDrawFrame();
  });

  drawCanvas.addEventListener("pointerup", () => finishLocalBoardStroke(true));
  drawCanvas.addEventListener("pointercancel", () => finishLocalBoardStroke(true));
  drawCanvas.addEventListener("lostpointercapture", () => {
    if (currentStroke) finishLocalBoardStroke(true);
  });
}

function syncUndoRedoUI() {
  const limitLock = typeof game !== "undefined" && game && (game.strokeLimit > 0 || (game.sabotage && game.sabotage.kind === "onestroke"));
  const uBtn = document.getElementById("btnUndo");
  const rBtn = document.getElementById("btnRedo");
  const cBtn = document.getElementById("btnClear");
  if (uBtn) uBtn.disabled = !!limitLock || strokes.length === 0;
  if (rBtn) rBtn.disabled = !!limitLock || undoneStrokes.length === 0;
  if (cBtn) cBtn.disabled = !!limitLock || strokes.length === 0;
}

function undoStroke() {
  if (typeof isMyTurnToDraw !== "function" || !isMyTurnToDraw()) return;
  if (typeof game !== "undefined" && game && (game.strokeLimit > 0 || (game.sabotage && game.sabotage.kind === "onestroke"))) {
    toast("No puedes deshacer con límite de trazos activo", "warn");
    return;
  }
  if (strokes.length === 0) return;
  const popped = strokes.pop();
  undoneStrokes.push(popped);
  rebuildCommittedCanvas();
  syncUndoRedoUI();
  if (typeof sendDrawWs === "function") {
    sendDrawWs({ action: "undo" });
  }
}

function redoStroke() {
  if (typeof isMyTurnToDraw !== "function" || !isMyTurnToDraw()) return;
  if (typeof game !== "undefined" && game && (game.strokeLimit > 0 || (game.sabotage && game.sabotage.kind === "onestroke"))) {
    return;
  }
  if (undoneStrokes.length === 0) return;
  const restored = undoneStrokes.pop();
  strokes.push(restored);
  rebuildCommittedCanvas();
  syncUndoRedoUI();
  if (typeof sendDrawWs === "function") {
    sendDrawWs({ action: "stroke_end", id: restored.id, stroke: restored, invisible: false });
  }
}

function clearCanvas(broadcast = true) {
  if (broadcast && typeof game !== "undefined" && game && (game.strokeLimit > 0 || (game.sabotage && game.sabotage.kind === "onestroke"))) {
    toast("No puedes limpiar con límite de trazos activo", "warn");
    return;
  }
  clearInvisibleTimers();
  clearInterval(drawFlushTimer);
  drawFlushTimer = null;
  currentStroke = null;
  drawPendingPts = [];
  drawChunkStarted = false;
  remoteActiveStrokes.clear();
  strokes = [];
  undoneStrokes = [];
  rebuildCommittedCanvas();
  syncUndoRedoUI();
  if (broadcast && typeof sendDrawWs === "function") {
    sendDrawWs({ action: "clear" });
  }
}

function applyDrawHistorySync(boardStrokes, impHistoryStrokes) {
  if (Array.isArray(boardStrokes)) {
    clearInvisibleTimers();
    remoteActiveStrokes.clear();
    strokes = boardStrokes.slice();
    rebuildCommittedCanvas();
  }
  if (Array.isArray(impHistoryStrokes)) {
    impRemoteActiveStrokes.clear();
    impStrokes = impHistoryStrokes.slice();
    rebuildImpCommitted();
  }
}

function handleRemoteBoardDraw(msg) {
  if (msg.action === "stroke_chunk" && msg.id && Array.isArray(msg.pts)) {
    let s = remoteActiveStrokes.get(msg.id);
    if (!s) {
      s = {
        id: msg.id,
        color: msg.color || "#0F172A",
        size: msg.size || 7,
        eraser: !!msg.eraser,
        pts: []
      };
      remoteActiveStrokes.set(msg.id, s);
    }
    for (let i = 0; i < msg.pts.length; i++) s.pts.push(msg.pts[i]);
    scheduleDrawFrame();
  } else if (msg.action === "stroke_end" && msg.stroke) {
    remoteActiveStrokes.delete(msg.id || msg.stroke.id);
    if (!strokes.some((x) => x.id === msg.stroke.id)) {
      strokes.push(msg.stroke);
    }
    rebuildCommittedCanvas();
    if (msg.invisible || (typeof game !== "undefined" && game && game.sabotage && game.sabotage.kind === "invisible")) {
      scheduleInvisibleRemoval(msg.stroke.id, false);
    }
  } else if (msg.action === "stroke" && msg.stroke) {
    if (!strokes.some((x) => x.id === msg.stroke.id)) {
      strokes.push(msg.stroke);
    }
    rebuildCommittedCanvas();
    if (msg.invisible || (typeof game !== "undefined" && game && game.sabotage && game.sabotage.kind === "invisible")) {
      scheduleInvisibleRemoval(msg.stroke.id, false);
    }
  } else if (msg.action === "invisible_prune" && msg.strokeId) {
    strokes = strokes.filter((s) => s.id !== msg.strokeId);
    rebuildCommittedCanvas();
  } else if (msg.action === "undo") {
    strokes.pop();
    rebuildCommittedCanvas();
  } else if (msg.action === "clear") {
    clearInvisibleTimers();
    remoteActiveStrokes.clear();
    strokes = [];
    rebuildCommittedCanvas();
  }
}

/* ===================== IMPOSTOR CANVAS ===================== */
function resizeImpCanvas(force = false) {
  if (!impCanvas || !impCtx) return;
  const wrap = impCanvas.parentElement;
  if (!wrap || wrap.clientWidth <= 0 || wrap.clientHeight <= 0) return;

  const w = wrap.clientWidth;
  const h = wrap.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (!force && w === impLastW && h === impLastH && dpr === impLastDpr) return;

  impLastW = w;
  impLastH = h;
  impLastDpr = dpr;

  impCanvas.width = Math.round(w * dpr);
  impCanvas.height = Math.round(h * dpr);
  impCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  impCommitted.width = Math.round(w * dpr);
  impCommitted.height = Math.round(h * dpr);
  impCommittedCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  rebuildImpCommitted();
}

function rebuildImpCommitted() {
  if (!impCommittedCtx || impLastW <= 0 || impLastH <= 0) return;
  impCommittedCtx.fillStyle = "#FFFFFF";
  impCommittedCtx.fillRect(0, 0, impLastW, impLastH);
  for (let i = 0; i < impStrokes.length; i++) {
    drawSmoothStroke(impCommittedCtx, impStrokes[i], impLastW, impLastH);
  }
  presentImpFrame();
}

function scheduleImpFrame() {
  if (impRaf !== null) return;
  impRaf = requestAnimationFrame(() => {
    impRaf = null;
    presentImpFrame();
  });
}

function presentImpFrame() {
  if (!impCtx || impLastW <= 0 || impLastH <= 0) return;
  impCtx.save();
  impCtx.setTransform(1, 0, 0, 1, 0, 0);
  impCtx.drawImage(impCommitted, 0, 0);
  impCtx.restore();

  if (impRemoteActiveStrokes.size > 0) {
    impRemoteActiveStrokes.forEach((s) => drawSmoothStroke(impCtx, s, impLastW, impLastH));
  }
  if (impCurrStroke) {
    drawSmoothStroke(impCtx, impCurrStroke, impLastW, impLastH);
  }
}

function getImpPt(e) {
  const r = impCanvas.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return { x: 0, y: 0 };
  return {
    x: quantize((e.clientX - r.left) / r.width),
    y: quantize((e.clientY - r.top) / r.height)
  };
}

function flushImpChunk() {
  if (!impCurrStroke || impPendingPts.length === 0) return;
  const pts = impPendingPts.splice(0, impPendingPts.length);
  if (typeof sendDrawWs === "function") {
    const payload = {
      action: "imp_chunk",
      id: impCurrStroke.id,
      pts
    };
    if (!impChunkStarted) {
      payload.start = true;
      payload.color = impCurrStroke.color;
      payload.size = impCurrStroke.size;
      impChunkStarted = true;
    }
    sendDrawWs(payload);
  }
}

function finishLocalImpStroke(shouldAdvance = true) {
  if (!impCurrStroke) return;
  clearInterval(impFlushTimer);
  impFlushTimer = null;

  const finished = impCurrStroke;
  flushImpChunk();
  impCurrStroke = null;
  impPendingPts = [];
  impChunkStarted = false;

  if (finished.pts.length > 0) {
    impStrokes.push(finished);
    rebuildImpCommitted();
    if (typeof sendDrawWs === "function") {
      sendDrawWs({ action: "imp_stroke", stroke: finished });
    }
    // Single authority: ONLY Host (or Local mode) advances the turn!
    if (shouldAdvance && typeof onLocalImpStrokeDone === "function") {
      onLocalImpStrokeDone(finished);
    }
  }
}

if (impCanvas) {
  impCanvas.addEventListener("pointerdown", (e) => {
    if (typeof imp === "undefined" || !imp || imp.phase !== "draw") return;
    const cur = imp.players[imp.turnIdx];
    if (!cur) return;
    if (imp.mode === "lan" && (isTvMode || cur.id !== myClientId)) return;

    try { impCanvas.setPointerCapture(e.pointerId); } catch (_) {}
    if (typeof ensureAudio === "function") ensureAudio();

    const pt = getImpPt(e);
    const col = cur.color || IMPOSTOR_COLORS[imp.turnIdx % IMPOSTOR_COLORS.length];
    impCurrStroke = {
      id: "is_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      color: col,
      size: 6,
      eraser: false,
      pts: [pt]
    };
    impPendingPts = [pt];
    impChunkStarted = false;
    clearInterval(impFlushTimer);
    impFlushTimer = setInterval(flushImpChunk, CHUNK_MS);
    scheduleImpFrame();
  });

  impCanvas.addEventListener("pointermove", (e) => {
    if (!impCurrStroke) return;
    const pt = getImpPt(e);
    const prev = impCurrStroke.pts[impCurrStroke.pts.length - 1];
    const dx = pt.x - prev.x;
    const dy = pt.y - prev.y;
    if (dx * dx + dy * dy < MIN_DIST_SQ) return;

    impCurrStroke.pts.push(pt);
    impPendingPts.push(pt);
    scheduleImpFrame();
  });

  impCanvas.addEventListener("pointerup", () => finishLocalImpStroke(true));
  impCanvas.addEventListener("pointercancel", () => finishLocalImpStroke(true));
  impCanvas.addEventListener("lostpointercapture", () => {
    if (impCurrStroke) finishLocalImpStroke(true);
  });
}

function handleImpRemoteDraw(msg) {
  if (msg.action === "imp_chunk" && msg.id && Array.isArray(msg.pts)) {
    let s = impRemoteActiveStrokes.get(msg.id);
    if (!s) {
      s = {
        id: msg.id,
        color: msg.color || IMPOSTOR_COLORS[0],
        size: msg.size || 6,
        eraser: false,
        pts: []
      };
      impRemoteActiveStrokes.set(msg.id, s);
    }
    for (let i = 0; i < msg.pts.length; i++) s.pts.push(msg.pts[i]);
    scheduleImpFrame();
  } else if (msg.action === "imp_stroke" && msg.stroke) {
    impRemoteActiveStrokes.delete(msg.stroke.id);
    if (!impStrokes.some((x) => x.id === msg.stroke.id)) {
      impStrokes.push(msg.stroke);
    }
    rebuildImpCommitted();
    if (typeof isLanHost !== "undefined" && isLanHost && typeof advanceImpTurn === "function") {
      advanceImpTurn();
    }
  }
}

function resetImpCanvasLocal() {
  clearInterval(impFlushTimer);
  impFlushTimer = null;
  impCurrStroke = null;
  impPendingPts = [];
  impChunkStarted = false;
  impRemoteActiveStrokes.clear();
  impStrokes = [];
  rebuildImpCommitted();
}

/* ===================== PRIVATE DUELO VS CANVAS ENGINE (NO LIVE BROADCAST) ===================== */
const duelCanvas = document.getElementById("duelCanvas");
const duelCtx = duelCanvas ? duelCanvas.getContext("2d") : null;
const duelCommitted = document.createElement("canvas");
const duelCommittedCtx = duelCommitted.getContext("2d");

let duelStrokes = [];
let duelUndoneStrokes = [];
let duelCurrStroke = null;
let duelColor = DRAW_COLORS[0];
let duelSize = 7;
let duelIsEraser = false;
let duelDrawLocked = false;
let duelLastW = 0;
let duelLastH = 0;
let duelLastDpr = 1;
let duelRaf = null;

function initDuelPalette() {
  const box = document.getElementById("duelColorPalette");
  if (!box) return;
  box.innerHTML = DRAW_COLORS.map((c, i) => {
    const label = (typeof DRAW_COLOR_NAMES !== "undefined" && DRAW_COLOR_NAMES[c]) || c;
    return `<button type="button" class="color-dot ${i === 0 ? "active" : ""}" data-color="${c}" style="background:${c}" aria-label="${label}" title="${label}" onclick="pickDuelColor('${c}', this)"></button>`;
  }).join("");
  syncDuelToolUI();
}

function syncDuelToolUI() {
  document.querySelectorAll(".duel-size-btn").forEach((btn) => {
    const s = parseInt(btn.dataset.size, 10);
    btn.classList.toggle("active", !duelIsEraser && duelSize === s);
  });
  const eraserBtn = document.getElementById("btnDuelEraser");
  if (eraserBtn) eraserBtn.classList.toggle("active", duelIsEraser);
  const redoBtn = document.getElementById("btnDuelRedo");
  if (redoBtn) redoBtn.disabled = duelUndoneStrokes.length === 0 || duelDrawLocked;
  const undoBtn = document.getElementById("btnDuelUndo");
  if (undoBtn) undoBtn.disabled = duelStrokes.length === 0 || duelDrawLocked;
  const clearBtn = document.getElementById("btnDuelClear");
  if (clearBtn) clearBtn.disabled = duelDrawLocked;
  document.querySelectorAll("#duelColorPalette .color-dot").forEach((dot) => {
    const dc = (dot.getAttribute("data-color") || "").toLowerCase();
    dot.classList.toggle("active", !duelIsEraser && dc === duelColor.toLowerCase());
  });
}

function pickDuelColor(c, el) {
  duelColor = c;
  duelIsEraser = false;
  if (el && typeof el.scrollIntoView === "function") {
    try { el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); } catch (_) {}
  }
  syncDuelToolUI();
}

function setDuelSize(s) {
  duelSize = s;
  duelIsEraser = false;
  syncDuelToolUI();
}

function setDuelEraser() {
  duelIsEraser = !duelIsEraser;
  syncDuelToolUI();
}

function setDuelCanvasLocked(locked) {
  duelDrawLocked = Boolean(locked);
  syncDuelToolUI();
}

function getDuelPt(e) {
  const rect = duelCanvas.getBoundingClientRect();
  return {
    x: quantize((e.clientX - rect.left) / Math.max(1, rect.width)),
    y: quantize((e.clientY - rect.top) / Math.max(1, rect.height))
  };
}

function resizeDuelCanvas(force = false) {
  if (!duelCanvas || !duelCtx) return;
  const wrap = duelCanvas.parentElement;
  if (!wrap) return;
  const w = Math.floor(wrap.clientWidth);
  const h = Math.floor(wrap.clientHeight);
  if (w < 10 || h < 10) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (!force && w === duelLastW && h === duelLastH && dpr === duelLastDpr) return;
  duelLastW = w;
  duelLastH = h;
  duelLastDpr = dpr;
  duelCanvas.width = Math.floor(w * dpr);
  duelCanvas.height = Math.floor(h * dpr);
  duelCommitted.width = duelCanvas.width;
  duelCommitted.height = duelCanvas.height;
  duelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  duelCommittedCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  redrawDuelCommitted();
  renderDuelLive();
}

function redrawDuelCommitted() {
  if (!duelCommittedCtx || duelLastW <= 0 || duelLastH <= 0) return;
  duelCommittedCtx.fillStyle = "#FFFFFF";
  duelCommittedCtx.fillRect(0, 0, duelLastW, duelLastH);
  for (const s of duelStrokes) {
    drawSmoothStroke(duelCommittedCtx, s, duelLastW, duelLastH);
  }
}

function renderDuelLive() {
  if (!duelCtx || duelLastW <= 0 || duelLastH <= 0) return;
  duelCtx.clearRect(0, 0, duelLastW, duelLastH);
  duelCtx.fillStyle = "#FFFFFF";
  duelCtx.fillRect(0, 0, duelLastW, duelLastH);
  duelCtx.drawImage(duelCommitted, 0, 0, duelLastW, duelLastH);
  if (duelCurrStroke) {
    drawSmoothStroke(duelCtx, duelCurrStroke, duelLastW, duelLastH);
  }
}

function scheduleDuelRender() {
  if (duelRaf) return;
  duelRaf = requestAnimationFrame(() => {
    duelRaf = null;
    renderDuelLive();
  });
}

function finishLocalDuelStroke() {
  if (!duelCurrStroke) return;
  const done = duelCurrStroke;
  duelCurrStroke = null;
  duelStrokes.push(done);
  duelUndoneStrokes = [];
  if (duelCommittedCtx && duelLastW > 0 && duelLastH > 0) {
    drawSmoothStroke(duelCommittedCtx, done, duelLastW, duelLastH);
  }
  scheduleDuelRender();
  syncDuelToolUI();
}

function undoDuelStroke() {
  if (duelDrawLocked || duelStrokes.length === 0) return;
  duelUndoneStrokes.push(duelStrokes.pop());
  redrawDuelCommitted();
  scheduleDuelRender();
  syncDuelToolUI();
}

function redoDuelStroke() {
  if (duelDrawLocked || duelUndoneStrokes.length === 0) return;
  duelStrokes.push(duelUndoneStrokes.pop());
  redrawDuelCommitted();
  scheduleDuelRender();
  syncDuelToolUI();
}

function clearDuelCanvas() {
  if (duelDrawLocked) return;
  resetDuelCanvasLocal();
}

function resetDuelCanvasLocal() {
  duelCurrStroke = null;
  duelStrokes = [];
  duelUndoneStrokes = [];
  if (duelCommittedCtx && duelLastW > 0 && duelLastH > 0) {
    duelCommittedCtx.fillStyle = "#FFFFFF";
    duelCommittedCtx.fillRect(0, 0, duelLastW, duelLastH);
  }
  if (duelCtx && duelLastW > 0 && duelLastH > 0) {
    duelCtx.fillStyle = "#FFFFFF";
    duelCtx.fillRect(0, 0, duelLastW, duelLastH);
  }
  syncDuelToolUI();
}

function exportDuelCanvasDataUrl(width = 480, height = 360) {
  if (duelCurrStroke) finishLocalDuelStroke();
  const off = document.createElement("canvas");
  off.width = width;
  off.height = height;
  const octx = off.getContext("2d");
  octx.fillStyle = "#FFFFFF";
  octx.fillRect(0, 0, width, height);
  const colorSet = new Set();
  for (const s of duelStrokes) {
    drawSmoothStroke(octx, s, width, height);
    if (!s.eraser && s.color) colorSet.add(String(s.color).toLowerCase());
  }
  return {
    img: off.toDataURL("image/jpeg", 0.78),
    strokeCount: duelStrokes.length,
    colorCount: Math.max(duelStrokes.length > 0 ? 1 : 0, colorSet.size)
  };
}

if (duelCanvas) {
  duelCanvas.addEventListener("pointerdown", (e) => {
    if (duelDrawLocked) return;
    if (typeof duel === "undefined" || !duel || duel.phase !== "draw") return;
    try { duelCanvas.setPointerCapture(e.pointerId); } catch (_) {}
    if (typeof ensureAudio === "function") ensureAudio();
    const pt = getDuelPt(e);
    duelCurrStroke = {
      id: "ds_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      color: duelIsEraser ? "#FFFFFF" : duelColor,
      size: duelSize,
      eraser: duelIsEraser,
      pts: [pt]
    };
    scheduleDuelRender();
  });

  duelCanvas.addEventListener("pointermove", (e) => {
    if (!duelCurrStroke) return;
    const pt = getDuelPt(e);
    const prev = duelCurrStroke.pts[duelCurrStroke.pts.length - 1];
    const dx = pt.x - prev.x;
    const dy = pt.y - prev.y;
    if (dx * dx + dy * dy < MIN_DIST_SQ) return;
    duelCurrStroke.pts.push(pt);
    scheduleDuelRender();
  });

  const endDuelStroke = () => {
    if (!duelCurrStroke) return;
    finishLocalDuelStroke();
  };
  duelCanvas.addEventListener("pointerup", endDuelStroke);
  duelCanvas.addEventListener("pointercancel", endDuelStroke);
}

/* ===================== RESIZE & FULLSCREEN OBSERVERS ===================== */
if (typeof ResizeObserver !== "undefined") {
  const ro = new ResizeObserver(() => {
    resizeCanvas(false);
    resizeImpCanvas(false);
    resizeDuelCanvas(false);
  });
  const boardWrap = document.getElementById("canvasWrap");
  if (boardWrap) ro.observe(boardWrap);
  const impWrap = impCanvas ? impCanvas.parentElement : null;
  if (impWrap) ro.observe(impWrap);
  const duelWrap = duelCanvas ? duelCanvas.parentElement : null;
  if (duelWrap) ro.observe(duelWrap);
}

window.addEventListener("resize", () => {
  resizeCanvas(false);
  resizeImpCanvas(false);
  resizeDuelCanvas(false);
});
window.addEventListener("orientationchange", () => {
  setTimeout(() => {
    resizeCanvas(true);
    resizeImpCanvas(true);
    resizeDuelCanvas(true);
  }, 180);
});
document.addEventListener("fullscreenchange", () => {
  if (typeof syncFsButtonLabel === "function") syncFsButtonLabel();
  setTimeout(() => {
    resizeCanvas(true);
    resizeImpCanvas(true);
    resizeDuelCanvas(true);
  }, 90);
});
