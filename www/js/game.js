/* ===================== DRAWDLE GAME ENGINE (5 MODES, SABOTAGES, BUZZER & MUSEUM) ===================== */

let setupMode = "local";
let selectedGameMode = "classic";
let game = null;
let museumGallery = [];
let timerInt = null;
let lastWinPayload = null;
let lastRenderedEventId = 0;
let lastTurnKey = "";
let lastImpTurnKey = "";
let imp = null;
let confettiRaf = null;
let blindPeek = false;

/* ===================== SETUP ===================== */
function selectGameMode(mode, el) {
  selectedGameMode = mode;
  document.querySelectorAll(".mode-opt").forEach((m) => m.classList.remove("selected"));
  if (el) el.classList.add("selected");
  document.getElementById("classicSetupBox").style.display = mode === "impostor" ? "none" : "flex";
  document.getElementById("impostorSetupBox").style.display = mode === "impostor" ? "flex" : "none";
}

function openSetup(mode) {
  setupMode = mode;
  document.getElementById("setupModeBadge").textContent = mode === "lan" ? "Sala LAN" : "Local";
  renderTeamInputs();
  showScreen("scrSetup");
}

function backFromSetup() {
  showScreen(setupMode === "lan" && lanMode ? "scrLobby" : "scrHome");
}

function renderTeamInputs() {
  const n = parseInt(document.getElementById("cfgTeams").value, 10);
  const box = document.getElementById("teamInputs");
  box.innerHTML = "";
  for (let i = 0; i < n; i++) {
    const members = setupMode === "lan"
      ? lobbyPlayers.filter((p) => p.team === i).map((p) => p.name)
      : [];
    const def = members.length === 1
      ? members[0]
      : (members.length > 1 ? `Equipo ${i + 1} (${members.join(", ")})` : `Equipo ${i + 1}`);

    const wrap = document.createElement("div");
    wrap.className = "row";
    wrap.style.gap = "8px";
    wrap.style.flexWrap = "nowrap";

    const dot = document.createElement("span");
    dot.className = "player-dot";
    dot.style.background = TEAM_COLORS[i % TEAM_COLORS.length];

    const inp = document.createElement("input");
    inp.type = "text";
    inp.id = "teamName_" + i;
    inp.value = def;
    inp.placeholder = `Equipo ${i + 1}`;

    wrap.appendChild(dot);
    wrap.appendChild(inp);
    box.appendChild(wrap);
  }
}

function startSelectedGame() {
  ensureAudio();
  museumGallery = [];
  lastWinPayload = null;
  lastRenderedEventId = 0;
  lastTurnKey = "";
  lastImpTurnKey = "";

  if (selectedGameMode === "impostor") startImpostorGame();
  else startBoardGame();
}

function stopAllGameTimers() {
  clearInterval(timerInt);
  timerInt = null;
}

/* ===================== HOST ACTION ROUTER ===================== */
function handleClientAction(msg) {
  if (!isLanHost) return;
  const action = msg.action;
  const clientId = msg.clientId;
  const p = msg.payload || {};

  if (action === "lobby_hello") {
    registerIncomingPlayer({ id: clientId, name: p.name, tv: !!p.tv });
    syncCurrentScreenToRoom();
    return;
  }

  if (action === "lobby_leave") {
    removeLobbyPlayerExplicit(clientId);
    return;
  }

  if (action === "imp_vote" && imp && imp.phase === "vote") {
    handleImpVoteHost(clientId, p.targetId);
    return;
  }

  if (!game) return;

  const team = game.teams[game.turnIdx];
  const drawer = getCurrentDrawer();
  const isActiveDrawer = drawer && drawer.id === clientId;
  const senderTeamIdx = getTeamIdxForClient(clientId);

  if (action === "dice_roll" && game.phase === "dice") {
    if (senderTeamIdx === game.turnIdx || isActiveDrawer) {
      rollVirtualDiceHost();
    }
  } else if (action === "dice_physical" && game.phase === "dice") {
    if (senderTeamIdx === game.turnIdx || isActiveDrawer) {
      const val = Math.max(1, Math.min(6, parseInt(p.val, 10) || 1));
      applyDiceHost(val);
    }
  } else if (action === "auction_bid" && game.phase === "auction") {
    const tIdx = parseInt(p.teamIdx, 10);
    if (senderTeamIdx === tIdx) {
      placeAuctionBidHost(tIdx);
    }
  } else if (action === "reveal_word" && game.phase === "spy" && isActiveDrawer) {
    revealWordCardHost();
  } else if (action === "use_wildcard" && isActiveDrawer) {
    useWildcardHost(p.type);
  } else if (action === "start_draw" && game.phase === "ready" && isActiveDrawer) {
    beginDrawingTurnHost();
  } else if (action === "stroke_done" && game.phase === "draw" && isActiveDrawer) {
    game.strokesUsed = (game.strokesUsed || 0) + 1;
    if (game.sabotage && game.sabotage.kind === "onestroke") {
      game.sabotage.strokeDone = true;
    }
    renderGame();
    syncGameState();
  } else if (action === "finish_turn" && game.phase === "draw" && isActiveDrawer) {
    finishTurnHost(!!p.guessed);
  } else if (action === "buzzer_press" && game.phase === "draw" && game.specialActive === "all") {
    if (senderTeamIdx >= 0 && !isActiveDrawer) {
      const member = lobbyPlayers.find((x) => x.id === clientId);
      handleBuzzerHost(senderTeamIdx, member ? member.name : "Jugador");
    }
  } else if (action === "buzzer_resolve" && game.phase === "draw" && isActiveDrawer) {
    resolveBuzzerHost(!!p.correct);
  } else if (action === "sabotage_trigger" && game.phase === "draw") {
    if (senderTeamIdx >= 0 && senderTeamIdx !== game.turnIdx) {
      applySabotageHost(p.kind, senderTeamIdx);
    }
  }
}

function getTeamIdxForClient(clientId) {
  if (game && Array.isArray(game.teams)) {
    for (let i = 0; i < game.teams.length; i++) {
      if ((game.teams[i].members || []).some((m) => m.id === clientId)) return i;
    }
  }
  const lp = lobbyPlayers.find((p) => p.id === clientId);
  return lp ? lp.team : -1;
}

function onMatchPlayerPresenceChanged(player) {
  if (game && document.getElementById("scrGame").classList.contains("active")) {
    renderGame();
    syncGameState();
  } else if (imp && document.getElementById("scrImpostor").classList.contains("active")) {
    renderImpostor();
    syncImpostorState();
  }
}

/* ===================== BOARD GAME (CLÁSICO / A CIEGAS / SUBASTA / RELEVOS 10s) ===================== */
function buildTiles(count) {
  const specials = ["all", "flash", "challenge", "steal"];
  const arr = [];
  for (let i = 1; i <= count; i++) {
    let sp = null;
    if (i === count) sp = "goal";
    else if (i % 5 === 0) sp = specials[(i / 5 - 1) % specials.length];
    arr.push({ num: i, special: sp });
  }
  return arr;
}

function getMyTeamIdx() {
  if (!lanMode) return game ? game.turnIdx : 0;
  return getTeamIdxForClient(myClientId);
}

function getCurrentDrawer() {
  if (!game) return null;
  const team = game.teams[game.turnIdx];
  if (!team || !team.members || team.members.length === 0) return null;
  return team.members[team.drawerIdx % team.members.length];
}

function isMyTurnToDraw() {
  if (!game || isTvMode) return false;
  if (!lanMode) return true;
  const drawer = getCurrentDrawer();
  if (!drawer) return isLanHost;
  return drawer.id === myClientId;
}

function isMyTurnToRoll() {
  if (!game || isTvMode) return false;
  if (!lanMode) return true;
  const drawer = getCurrentDrawer();
  if (drawer && drawer.id === myClientId) return true;
  if (isLanHost) return true;
  return getMyTeamIdx() === game.turnIdx;
}

function canDrawWithLimits() {
  if (!game) return false;
  if (game.sabotage && game.sabotage.kind === "onestroke" && game.sabotage.strokeDone) return false;
  if (game.strokeLimit > 0 && game.strokesUsed >= game.strokeLimit) return false;
  return true;
}

function startBoardGame() {
  const n = parseInt(document.getElementById("cfgTeams").value, 10);
  const teams = [];

  if (setupMode === "lan") {
    const emptyTeams = [];
    for (let i = 0; i < n; i++) {
      const m = lobbyPlayers.filter((p) => p.team === i);
      if (m.length === 0) emptyTeams.push(i + 1);
    }
    if (emptyTeams.length > 0) {
      toast(`Asigna al menos 1 jugador al Equipo ${emptyTeams.join(", ")}`, "warn");
      return;
    }
  }

  for (let i = 0; i < n; i++) {
    const members = setupMode === "lan"
      ? lobbyPlayers.filter((p) => p.team === i).map((p) => ({
          id: p.id,
          name: p.name,
          online: p.online !== false
        }))
      : [];
    teams.push({
      name: (document.getElementById("teamName_" + i)?.value || `Equipo ${i + 1}`).trim(),
      color: TEAM_COLORS[i % TEAM_COLORS.length],
      members,
      drawerIdx: 0,
      pos: 0,
      hits: 0,
      wildcards: { time: true, swap: true, sabotage: true }
    });
  }

  const tileCount = parseInt(document.getElementById("cfgTiles").value, 10);
  const baseTime = parseInt(document.getElementById("cfgTime").value, 10);

  game = {
    mode: setupMode,
    variant: selectedGameMode,
    teams,
    tiles: buildTiles(tileCount),
    diceType: document.getElementById("cfgDice").value,
    medium: document.getElementById("cfgMedium").value,
    baseTime,
    turnIdx: 0,
    phase: "dice",
    pendingSteps: 0,
    currentWord: null,
    timeLeft: baseTime,
    relayLeft: 10,
    specialActive: null,
    auctionBid: 8,
    auctionHasBid: false,
    auctionTeamIdx: 0,
    auctionOriginTurnIdx: 0,
    auctionRunnerUpIdx: 1 % teams.length,
    strokeLimit: 0,
    strokesUsed: 0,
    sabotage: null,
    buzzer: null,
    buzzerLockouts: {},
    diceRolling: false,
    diceDisplay: "?",
    lastEvent: null
  };

  clearCanvas(false);
  showScreen("scrGame");
  renderGame();
  syncGameState({ clearDrawHistory: true });
}

function syncGameState(opts = {}) {
  if (!lanMode || !isLanHost || !game) return;
  broadcastState(
    {
      screen: "game",
      game,
      lobbyPlayers,
      museumGallery
    },
    opts
  );
}

function applyRemoteGameState(nextGame) {
  const prevPhase = game ? game.phase : null;
  const prevDrawer = getCurrentDrawer();
  const prevDrawerId = prevDrawer ? prevDrawer.id : null;

  game = nextGame;
  const curDrawer = getCurrentDrawer();
  const curDrawerId = curDrawer ? curDrawer.id : null;

  // If relay or turn changed away from me while drawing, commit active stroke cleanly
  if (prevPhase === "draw" && prevDrawerId === myClientId && (game.phase !== "draw" || curDrawerId !== myClientId)) {
    forceFinishActiveStroke();
    exitDrawFs();
  }

  if (game.phase !== "draw" && prevPhase === "draw") {
    exitDrawFs();
    clearCanvas(false);
  }

  // Trigger audio/toast cues for new events
  if (game.lastEvent && game.lastEvent.id && game.lastEvent.id !== lastRenderedEventId) {
    lastRenderedEventId = game.lastEvent.id;
    if (game.lastEvent.type === "relay") {
      playRelayCue();
      vibrate(55);
      showEventBanner(game.lastEvent.text, "warn");
    } else if (game.lastEvent.type === "sabotage") {
      playSabotageCue();
      vibrate(70);
      showEventBanner(game.lastEvent.text, "err");
    } else if (game.lastEvent.type === "steal") {
      beep(820, 0.14);
      toast(game.lastEvent.text, "warn");
    } else if (game.lastEvent.type === "buzzer") {
      beep(980, 0.15);
      vibrate(50);
    } else if (game.lastEvent.text) {
      toast(game.lastEvent.text);
    }
  }

  if (!document.getElementById("scrGame").classList.contains("active")) {
    showScreen("scrGame");
  }
  renderGame();

  // Auto-enter fullscreen on mobile when becoming drawer
  const newTurnKey = `${game.turnIdx}_${curDrawerId}_${game.phase}`;
  if (newTurnKey !== lastTurnKey) {
    lastTurnKey = newTurnKey;
    if (game.phase === "draw" && isMyTurnToDraw()) {
      playTurnCue();
      vibrate(45);
      if (window.innerWidth <= 900 && (game.medium === "canvas" || game.medium === "mixed")) {
        enterDrawFs();
      }
    }
  }
}

function applyRemoteTick(msg) {
  if (!game || game.phase !== "draw") return;
  if (typeof msg.timeLeft === "number") {
    game.timeLeft = msg.timeLeft;
    if (game.timeLeft <= 5 && game.timeLeft > 0) beep(780, 0.05);
  }
  if (typeof msg.relayLeft === "number") {
    game.relayLeft = msg.relayLeft;
  }
  if (game.sabotage && typeof msg.sabotageRemaining === "number") {
    game.sabotage.remainingSec = msg.sabotageRemaining;
  }
  updateTimerBadges();
}

function updateTimerBadges() {
  if (!game) return;
  const t = Math.max(0, game.timeLeft);
  const timerBadge = document.getElementById("timerBadge");
  const fsTimer = document.getElementById("fsTimer");
  const isUrgent = t <= 10;

  if (timerBadge) {
    timerBadge.textContent = `${t}s`;
    timerBadge.className = isUrgent ? "badge err" : "badge warn";
  }
  if (fsTimer) {
    fsTimer.textContent = `${t}s`;
    fsTimer.className = isUrgent ? "badge err" : "badge warn";
  }

  const relayBadge = document.getElementById("relayBadge");
  if (relayBadge) {
    if (game.variant === "relay" && game.phase === "draw") {
      relayBadge.style.display = "inline-flex";
      const rl = Math.max(0, game.relayLeft || 0);
      relayBadge.textContent = `Relevo: ${rl}s`;
      relayBadge.className = rl <= 3 ? "badge err" : "badge cyan";
    } else {
      relayBadge.style.display = "none";
    }
  }

  if (game.sabotage) {
    const rem = Math.max(0, game.sabotage.remainingSec || 0);
    const total = Math.max(1, game.sabotage.totalSec || 15);
    const secEl = document.getElementById("sabotageTimer");
    const fillEl = document.getElementById("sabotageProgressFill");
    if (secEl) secEl.textContent = game.sabotage.kind === "onestroke" ? "1 trazo" : `${rem}s`;
    if (fillEl) {
      const pct = game.sabotage.kind === "onestroke" ? (game.sabotage.strokeDone ? 0 : 100) : Math.round((rem / total) * 100);
      fillEl.style.width = `${pct}%`;
    }
  }
}

function showEventBanner(text, tone = "warn") {
  const el = document.getElementById("eventBanner");
  if (!el) return;
  el.textContent = text;
  el.className = `event-banner active tone-${tone}`;
  clearTimeout(el._tm);
  el._tm = setTimeout(() => {
    el.classList.remove("active");
  }, 2600);
}

function renderGame() {
  if (!game) return;
  const team = game.teams[game.turnIdx];
  const drawer = getCurrentDrawer();
  const drawerName = drawer ? drawer.name : team.name;
  const drawerOffline = !!(drawer && drawer.online === false);
  const canDraw = isMyTurnToDraw();
  const canRoll = isMyTurnToRoll();

  document.getElementById("modeActiveBadge").textContent = MODE_NAMES[game.variant] || "Clásico";
  const turnBadge = document.getElementById("turnTeamBadge");
  turnBadge.textContent = (drawer && drawer.name !== team.name) ? `${team.name} · ${drawer.name}` : team.name;
  turnBadge.style.background = team.color + "1f";
  turnBadge.style.color = team.color;
  document.getElementById("drawerInfoBadge").textContent = canDraw ? "Tu turno" : `Dibuja ${drawerName}`;

  // Score strip
  document.getElementById("scoreStrip").innerHTML = game.teams.map((t, idx) =>
    `<div class="score-chip ${idx === game.turnIdx ? "active" : ""}" style="background:${t.color}16;color:${t.color};border-color:${idx === game.turnIdx ? t.color : "transparent"}">
      <span class="score-dot" style="background:${t.color}"></span>
      <span class="score-name">${escapeHtml(t.name)}</span>
      <span class="score-pos">${t.pos}/${game.tiles.length}</span>
    </div>`
  ).join("");

  // Start (0) staging bar
  const atStart = game.teams
    .map((t, idx) => ({ t, idx }))
    .filter((x) => x.t.pos === 0);
  const startStage = document.getElementById("startStage");
  if (startStage) {
    if (atStart.length > 0) {
      startStage.style.display = "flex";
      startStage.innerHTML = `<span class="start-stage-label">Salida (0)</span><div class="tokens">${
        atStart.map(({ t, idx }) =>
          `<span class="token ${idx === game.turnIdx ? "active-turn" : ""}" style="background:${t.color}" title="${escapeHtml(t.name)}">${escapeHtml(t.name.charAt(0).toUpperCase())}</span>`
        ).join("")
      }</div>`;
    } else {
      startStage.style.display = "none";
    }
  }

  // Serpentine board with flow arrows
  const totalTiles = game.tiles.length;
  const cols = 5;
  const rows = Math.ceil(totalTiles / cols);
  const ordered = [];
  for (let row = 0; row < rows; row++) {
    const slice = game.tiles.slice(row * cols, row * cols + cols);
    const reversed = row % 2 === 1;
    const visual = reversed ? [...slice].reverse() : slice;
    visual.forEach((tile, colIdx) => {
      let arrow = "";
      if (tile.num < totalTiles) {
        const isRowEnd = (!reversed && colIdx === slice.length - 1) || (reversed && colIdx === 0);
        if (isRowEnd) arrow = "↓";
        else arrow = reversed ? "←" : "→";
      }
      ordered.push({ tile, arrow });
    });
  }

  document.getElementById("boardGrid").innerHTML = ordered.map(({ tile: t, arrow }) => {
    const cls = t.special ? `tile special-${t.special}` : "tile";
    const toks = game.teams.map((tm, idx) => {
      if (tm.pos !== t.num) return "";
      return `<span class="token ${idx === game.turnIdx ? "active-turn" : ""}" style="background:${tm.color}" title="${escapeHtml(tm.name)}">${escapeHtml(tm.name.charAt(0).toUpperCase())}</span>`;
    }).join("");
    const meta = t.special ? SPECIAL_META[t.special] : null;
    return `<div class="${cls}">
      <div class="tile-head">
        <span class="tile-num">${t.num}</span>
        ${meta ? `<span class="tile-tag">${meta.label}</span>` : (arrow ? `<span class="tile-arrow">${arrow}</span>` : "")}
      </div>
      <div class="tokens">${toks}</div>
    </div>`;
  }).join("");

  // Offline drawer safety valve (Host only)
  const offlineBox = document.getElementById("offlineDrawerAlert");
  if (offlineBox) {
    if (lanMode && isLanHost && drawerOffline && drawer && drawer.id !== myClientId) {
      offlineBox.style.display = "flex";
      document.getElementById("offlineDrawerName").textContent = drawer.name;
    } else {
      offlineBox.style.display = "none";
    }
  }

  // Toggle panels
  const isDraw = game.phase === "draw";
  document.getElementById("turnPanel").style.display = isDraw ? "none" : "flex";
  document.getElementById("drawStage").style.display = isDraw ? "flex" : "none";
  document.getElementById("diceArea").style.display = game.phase === "dice" ? "flex" : "none";
  document.getElementById("auctionArea").style.display = game.phase === "auction" ? "flex" : "none";
  document.getElementById("spyArea").style.display = game.phase === "spy" ? "flex" : "none";
  document.getElementById("wordReadyArea").style.display = game.phase === "ready" ? "flex" : "none";

  // Dice box
  const diceBox = document.getElementById("diceBox");
  diceBox.textContent = game.diceDisplay || "?";
  diceBox.classList.toggle("rolling", !!game.diceRolling);

  if (game.phase === "dice") {
    document.getElementById("phaseTitle").textContent = (drawer && drawer.name !== team.name)
      ? `Turno de ${drawer.name} (${team.name})`
      : `Turno de ${team.name}`;
    document.getElementById("phaseDesc").textContent = canRoll
      ? "Lanza el dado para definir el avance de esta ronda."
      : `Esperando a que ${drawerName} lance el dado...`;
    const isPhys = game.diceType === "physical";
    document.getElementById("virtualDiceBtns").style.display = isPhys ? "none" : "flex";
    document.getElementById("physicalDiceBtns").style.display = isPhys ? "flex" : "none";
    document.querySelectorAll("#virtualDiceBtns button, #physicalDiceBtns button").forEach((b) => {
      b.disabled = !canRoll || !!game.diceRolling;
    });
  } else if (game.phase === "auction") {
    document.getElementById("phaseTitle").textContent = "Subasta de Trazos";
    document.getElementById("phaseDesc").textContent = `Gana +${game.pendingSteps * 2} casillas si adivinan dentro del límite.`;
    const bidTeam = game.teams[game.auctionTeamIdx];
    document.getElementById("auctionBidBadge").textContent = game.auctionHasBid
      ? `Mejor puja: ${game.auctionBid} trazos (${bidTeam.name})`
      : `Puja inicial: ${game.auctionBid} trazos`;
    const myTeam = getMyTeamIdx();
    document.getElementById("auctionTeamBtns").innerHTML = game.teams.map((t, idx) => {
      const isLastBidder = game.auctionHasBid && game.auctionTeamIdx === idx;
      const canBidThis = !isTvMode && (!lanMode || isLanHost || myTeam === idx);
      const disabled = game.auctionBid <= 1 || isLastBidder || !canBidThis;
      return `<button class="btn btn-sm" style="background:${t.color}16;color:${t.color};border-color:${t.color};box-shadow:0 2px 0 ${t.color}"
        onclick="placeAuctionBid(${idx})" ${disabled ? "disabled" : ""}>
        ${escapeHtml(t.name)}: En ${Math.max(1, game.auctionBid - 1)}
      </button>`;
    }).join("");
    document.getElementById("btnConfirmAuction").style.display = (!lanMode || isLanHost) ? "inline-flex" : "none";
  } else if (game.phase === "spy") {
    const spMeta = game.specialActive ? SPECIAL_META[game.specialActive] : null;
    document.getElementById("phaseTitle").textContent = `Dibuja: ${drawerName}`;
    document.getElementById("phaseDesc").textContent =
      `Avance en juego: +${game.pendingSteps}` +
      (game.strokeLimit ? ` · Límite: ${game.strokeLimit} trazos` : "") +
      (spMeta ? ` · ${spMeta.label}` : "");

    const spCallout = document.getElementById("specialCallout");
    if (spCallout) {
      if (spMeta) {
        spCallout.style.display = "block";
        spCallout.textContent = `${spMeta.label}: ${spMeta.desc}`;
      } else {
        spCallout.style.display = "none";
      }
    }

    document.getElementById("spyHint").textContent = canDraw
      ? "Es tu turno de dibujar. Toca el botón para ver tu palabra en secreto."
      : `Esperando a que ${drawerName} mire su palabra en su teléfono...`;
    document.getElementById("btnRevealWord").style.display = canDraw ? "inline-flex" : "none";
  } else if (game.phase === "ready") {
    document.getElementById("phaseTitle").textContent = canDraw ? "Tu palabra secreta" : `${drawerName} está memorizando...`;
    document.getElementById("phaseDesc").textContent = canDraw
      ? "Memorízala antes de iniciar el reloj."
      : "Prepárate para adivinar en cuanto empiece el dibujo.";
    document.getElementById("catBadge").textContent = game.currentWord ? game.currentWord.cat : "Categoría";
    document.getElementById("wordDisplay").textContent = canDraw && game.currentWord ? game.currentWord.word : "••••••";
    document.getElementById("btnWildSwap").style.display = canDraw ? "inline-flex" : "none";
    document.getElementById("btnWildSwap").disabled = !team.wildcards.swap || !canDraw;
    document.getElementById("btnStartDrawing").style.display = canDraw ? "inline-flex" : "none";
  } else if (game.phase === "draw") {
    const showCanvas = game.medium === "canvas" || game.medium === "mixed";
    document.getElementById("canvasWrap").style.display = showCanvas ? "block" : "none";
    document.getElementById("drawToolsRow").style.display = (showCanvas && canDraw) ? "flex" : "none";
    document.getElementById("holdWordBtn").style.display = canDraw ? "inline-flex" : "none";
    document.getElementById("holdWordBtn").textContent = "Ver palabra";
    document.getElementById("btnDrawFs").style.display = showCanvas ? "inline-flex" : "none";
    syncFsButtonLabel();

    document.getElementById("btnWildTime").style.display = canDraw ? "inline-flex" : "none";
    document.getElementById("btnWildTime").disabled = !team.wildcards.time || !canDraw;

    const canJudge = canDraw || isLanHost || !lanMode;
    document.getElementById("btnGuessed").style.display = canJudge ? "inline-flex" : "none";
    document.getElementById("btnMissed").style.display = canJudge ? "inline-flex" : "none";

    // Undo/Clear disabled during stroke limits (Subasta or Un Solo Trazo)
    const limitLock = game.strokeLimit > 0 || (game.sabotage && game.sabotage.kind === "onestroke");
    document.getElementById("btnUndo").disabled = !!limitLock;
    document.getElementById("btnClear").disabled = !!limitLock;

    // Blind mode mask only hides drawer's canvas!
    const wrap = document.getElementById("canvasWrap");
    if (game.variant === "blind" && canDraw && !blindPeek) {
      wrap.classList.add("blind-active");
    } else {
      wrap.classList.remove("blind-active");
    }
    document.getElementById("btnBlindReveal").style.display = (game.variant === "blind" && !lanMode) ? "inline-flex" : "none";

    // Stroke limit badge
    const limBadge = document.getElementById("strokeLimitBadge");
    if (game.sabotage && game.sabotage.kind === "onestroke") {
      limBadge.style.display = "inline-flex";
      limBadge.textContent = game.sabotage.strokeDone ? "Trazo: 1/1" : "Trazo: 0/1";
    } else if (game.strokeLimit > 0) {
      limBadge.style.display = "inline-flex";
      limBadge.textContent = `Trazos: ${game.strokesUsed}/${game.strokeLimit}`;
    } else {
      limBadge.style.display = "none";
    }

    applyLocalSabotageUI(canDraw);
    syncToolActiveUI();

    const myTeam = getMyTeamIdx();
    const canSabotage = !isTvMode && !game.sabotage && (
      !lanMode
        ? team.wildcards.sabotage
        : (myTeam >= 0 && myTeam !== game.turnIdx && game.teams[myTeam] && game.teams[myTeam].wildcards.sabotage)
    );
    document.getElementById("btnSabotageLive").style.display = canSabotage ? "inline-flex" : "none";

    // Buzzer (TODOS JUEGAN)
    const isAllPlay = game.specialActive === "all";
    document.getElementById("buzzerBox").style.display = isAllPlay ? "flex" : "none";
    if (isAllPlay) {
      const btnBuzz = document.getElementById("btnBuzzer");
      if (game.buzzer) {
        btnBuzz.style.display = "none";
        document.getElementById("buzzerResult").style.display = "flex";
        document.getElementById("buzzerWinnerText").textContent =
          `${game.buzzer.playerName} (${game.teams[game.buzzer.teamIdx]?.name || "Equipo"}) tocó primero`;
        document.getElementById("buzzerJudgeBtns").style.display = canJudge ? "flex" : "none";
      } else {
        const lockedUntil = (game.buzzerLockouts && game.buzzerLockouts[myTeam]) || 0;
        const locked = Date.now() < lockedUntil;
        const showBuzz = (!canDraw && !isTvMode) || !lanMode;
        btnBuzz.style.display = showBuzz ? "block" : "none";
        btnBuzz.disabled = locked;
        btnBuzz.textContent = locked ? "Bloqueado (espera...)" : "¡LO SÉ! (BUZZER)";
        document.getElementById("buzzerResult").style.display = "none";
      }
    }

    if (showCanvas) resizeCanvas(false);
  }

  updateTimerBadges();
}

/* ===================== TURN ACTIONS ===================== */
function rollVirtualDice() {
  if (!isMyTurnToRoll() || (game && game.diceRolling)) return;
  if (lanMode && !isLanHost) {
    sendAction("dice_roll");
    return;
  }
  rollVirtualDiceHost();
}

function rollVirtualDiceHost() {
  if (!game || game.phase !== "dice" || game.diceRolling) return;
  const max = game.diceType === "virtual4" ? 4 : 6;
  game.diceRolling = true;
  game.diceDisplay = "…";
  beep(420, 0.06);
  vibrate(20);
  renderGame();
  syncGameState();

  setTimeout(() => {
    if (!game || game.phase !== "dice") return;
    const val = Math.floor(Math.random() * max) + 1;
    game.diceRolling = false;
    game.diceDisplay = String(val);
    beep(680, 0.1);
    vibrate(35);
    applyDiceHost(val);
  }, 480);
}

function applyDice(val) {
  if (!isMyTurnToRoll()) return;
  if (lanMode && !isLanHost) {
    sendAction("dice_physical", { val });
    return;
  }
  applyDiceHost(val);
}

function applyDiceHost(val) {
  if (!game || game.phase !== "dice") return;
  game.pendingSteps = val;
  game.diceDisplay = String(val);
  const team = game.teams[game.turnIdx];
  const target = Math.min(game.tiles.length, team.pos + val);
  const tile = game.tiles[target - 1];
  game.specialActive = tile && tile.special ? tile.special : null;

  game.timeLeft = game.specialActive === "flash"
    ? Math.max(15, Math.floor(game.baseTime / 2))
    : game.baseTime;
  game.relayLeft = 10;
  game.currentWord = game.specialActive === "challenge"
    ? pickWord("Difícil")
    : pickWord();
  game.strokeLimit = 0;
  game.strokesUsed = 0;
  game.sabotage = null;
  game.buzzer = null;
  game.buzzerLockouts = {};

  if (game.variant === "auction") {
    game.auctionBid = 8;
    game.auctionHasBid = false;
    game.auctionOriginTurnIdx = game.turnIdx;
    game.auctionTeamIdx = game.turnIdx;
    game.auctionRunnerUpIdx = (game.turnIdx + 1) % game.teams.length;
    game.phase = "auction";
  } else {
    game.phase = "spy";
  }
  renderGame();
  syncGameState();
}

function placeAuctionBid(teamIdx) {
  if (lanMode && !isLanHost) {
    sendAction("auction_bid", { teamIdx });
    return;
  }
  placeAuctionBidHost(teamIdx);
}

function placeAuctionBidHost(teamIdx) {
  if (!game || game.phase !== "auction") return;
  if (game.auctionBid <= 1) return;
  if (game.auctionHasBid && game.auctionTeamIdx === teamIdx) return;

  if (game.auctionHasBid) {
    game.auctionRunnerUpIdx = game.auctionTeamIdx;
  } else {
    game.auctionRunnerUpIdx = (teamIdx + 1) % game.teams.length;
  }
  game.auctionBid--;
  game.auctionHasBid = true;
  game.auctionTeamIdx = teamIdx;
  beep(620, 0.06);
  renderGame();
  syncGameState();
}

function confirmAuctionWinner() {
  if (lanMode && !isLanHost) return;
  if (!game || game.phase !== "auction") return;
  game.turnIdx = game.auctionTeamIdx;
  game.strokeLimit = game.auctionBid;
  game.phase = "spy";
  beep(760, 0.1);
  renderGame();
  syncGameState();
}

function revealWordCard() {
  if (!isMyTurnToDraw()) return;
  if (lanMode && !isLanHost) {
    sendAction("reveal_word");
    return;
  }
  revealWordCardHost();
}

function revealWordCardHost() {
  if (!game || game.phase !== "spy") return;
  game.phase = "ready";
  beep(560, 0.08);
  renderGame();
  syncGameState();
}

function useWildcard(type) {
  if (!isMyTurnToDraw()) return;
  if (lanMode && !isLanHost) {
    sendAction("use_wildcard", { type });
    return;
  }
  useWildcardHost(type);
}

function useWildcardHost(type) {
  if (!game) return;
  const team = game.teams[game.turnIdx];
  if (!team || !team.wildcards[type]) return;
  team.wildcards[type] = false;
  vibrate(25);
  if (type === "swap") {
    game.currentWord = game.specialActive === "challenge" ? pickWord("Difícil") : pickWord();
    toast("Palabra cambiada", "ok");
  } else if (type === "time") {
    game.timeLeft += 15;
    toast("+15 segundos", "ok");
  }
  renderGame();
  syncGameState();
}

function toggleBlindPeek() {
  blindPeek = !blindPeek;
  renderGame();
}

function beginDrawingTurn() {
  if (!isMyTurnToDraw()) return;
  if (lanMode && !isLanHost) {
    sendAction("start_draw");
    return;
  }
  beginDrawingTurnHost();
}

function beginDrawingTurnHost() {
  if (!game || game.phase !== "ready") return;
  blindPeek = false;
  game.phase = "draw";
  game.strokesUsed = 0;
  game.relayLeft = 10;
  clearCanvas(true);
  renderGame();
  if (window.innerWidth <= 900 && isMyTurnToDraw() && (game.medium === "canvas" || game.medium === "mixed")) {
    enterDrawFs();
  }
  startTimer();
  syncGameState({ clearDrawHistory: true });
}

function onLocalStrokeCompleted() {
  if (!game || game.phase !== "draw") return;
  game.strokesUsed = (game.strokesUsed || 0) + 1;
  if (game.sabotage && game.sabotage.kind === "onestroke") {
    game.sabotage.strokeDone = true;
  }
  renderGame();
  if (lanMode && !isLanHost) {
    sendAction("stroke_done");
  } else if (isLanHost) {
    syncGameState();
  }
}

/* ===================== FULLSCREEN CONTROLS ===================== */
function enterDrawFs() {
  document.body.classList.add("mobile-draw-fs");
  if (document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  syncFsButtonLabel();
  setTimeout(() => resizeCanvas(true), 80);
}

function exitDrawFs() {
  document.body.classList.remove("mobile-draw-fs");
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
  syncFsButtonLabel();
  setTimeout(() => resizeCanvas(true), 80);
}

function toggleDrawFs() {
  if (document.body.classList.contains("mobile-draw-fs")) exitDrawFs();
  else enterDrawFs();
}

function syncFsButtonLabel() {
  const btn = document.getElementById("btnDrawFs");
  if (!btn) return;
  const isFs = document.body.classList.contains("mobile-draw-fs");
  btn.textContent = isFs ? "Minimizar" : "Pantalla completa";
}

function showHoldWord(show) {
  if (!game || !game.currentWord || !isMyTurnToDraw()) return;
  const btn = document.getElementById("holdWordBtn");
  if (btn) btn.textContent = show ? game.currentWord.word : "Ver palabra";
}

/* ===================== AUTHORITATIVE TIMER (HOST / LOCAL ONLY) ===================== */
function startTimer() {
  clearInterval(timerInt);
  timerInt = setInterval(() => {
    if (!game || game.phase !== "draw") {
      clearInterval(timerInt);
      timerInt = null;
      return;
    }
    if (lanMode && !isLanHost) {
      clearInterval(timerInt);
      timerInt = null;
      return;
    }
    if (game.buzzer) return;

    game.timeLeft = Math.max(0, game.timeLeft - 1);

    let needFullSync = false;

    if (game.sabotage && game.sabotage.kind !== "onestroke") {
      game.sabotage.remainingSec = Math.max(0, (game.sabotage.remainingSec || 0) - 1);
      if (game.sabotage.remainingSec <= 0) {
        game.sabotage = null;
        needFullSync = true;
        toast("Sabotaje finalizado");
      }
    }

    if (game.variant === "relay" && game.timeLeft > 0) {
      game.relayLeft = Math.max(0, (game.relayLeft ?? 10) - 1);
      if (game.relayLeft <= 0) {
        game.relayLeft = 10;
        const team = game.teams[game.turnIdx];
        if (team && team.members && team.members.length > 1) {
          forceFinishActiveStroke();
          rotateToNextOnlineDrawer(team);
          if (!isMyTurnToDraw()) {
            exitDrawFs();
          } else if (window.innerWidth <= 900 && (game.medium === "canvas" || game.medium === "mixed")) {
            enterDrawFs();
          }
          const nextDrawer = getCurrentDrawer();
          const msg = `¡RELEVO! Ahora dibuja ${nextDrawer ? nextDrawer.name : team.name}`;
          game.lastEvent = { id: Date.now(), type: "relay", text: msg };
          playRelayCue();
          vibrate(60);
          showEventBanner(msg, "warn");
          needFullSync = true;
        }
      }
    }

    updateTimerBadges();

    if (needFullSync) {
      renderGame();
      syncGameState();
    } else if (lanMode && isLanHost) {
      broadcastTick({
        timeLeft: game.timeLeft,
        relayLeft: game.relayLeft,
        sabotageRemaining: game.sabotage ? game.sabotage.remainingSec : null
      });
    }

    if (game.timeLeft <= 5 && game.timeLeft > 0) {
      beep(780, 0.06);
    }
    if (game.timeLeft <= 0) {
      clearInterval(timerInt);
      timerInt = null;
      beep(240, 0.35, "sawtooth");
      vibrate(120);
      toast("¡Se acabó el tiempo!", "err");
      finishTurnHost(false);
    }
  }, 1000);
}

function rotateToNextOnlineDrawer(team) {
  if (!team || !team.members || team.members.length <= 1) return;
  const len = team.members.length;
  for (let step = 1; step <= len; step++) {
    const candidateIdx = (team.drawerIdx + step) % len;
    if (team.members[candidateIdx].online !== false || step === len) {
      team.drawerIdx = candidateIdx;
      break;
    }
  }
}

function skipOfflineDrawer() {
  if (!isLanHost || !game) return;
  const team = game.teams[game.turnIdx];
  if (team && team.members && team.members.length > 1) {
    rotateToNextOnlineDrawer(team);
    const d = getCurrentDrawer();
    game.lastEvent = { id: Date.now(), type: "info", text: `Turno pasado a ${d ? d.name : team.name}` };
    renderGame();
    syncGameState();
  } else {
    finishTurnHost(false);
  }
}

/* ===================== LIVE SABOTAGES ===================== */
function openSabotageModal() {
  if (game && game.sabotage) {
    toast("Ya hay un sabotaje activo", "warn");
    return;
  }
  document.getElementById("sabotageModal").classList.add("open");
}

function closeSabotageModal() {
  document.getElementById("sabotageModal").classList.remove("open");
}

function triggerSabotage(kind) {
  closeSabotageModal();
  if (lanMode && !isLanHost) {
    sendAction("sabotage_trigger", { kind });
    toast("Sabotaje enviado", "warn");
  } else {
    applySabotageHost(kind, getMyTeamIdx());
  }
}

function applySabotageHost(kind, byTeam) {
  if (!game || game.phase !== "draw" || game.sabotage) return;
  const srcIdx = byTeam >= 0 ? byTeam : game.turnIdx;
  const srcTeam = game.teams[srcIdx];
  if (!srcTeam || !srcTeam.wildcards.sabotage) return;

  srcTeam.wildcards.sabotage = false;
  const totalSec = kind === "invisible" ? 12 : (kind === "onestroke" ? 999 : 15);
  game.sabotage = {
    kind,
    byTeam: srcIdx,
    byTeamName: srcTeam.name,
    remainingSec: totalSec,
    totalSec,
    strokeDone: false
  };

  const labelMap = {
    invisible: "Tinta Invisible",
    inverted: "Lienzo Invertido 180°",
    onestroke: "Un Solo Trazo",
    fatbrush: "Brocha Gorda"
  };
  const msg = `¡${srcTeam.name} activó ${labelMap[kind] || "Sabotaje"}!`;
  game.lastEvent = { id: Date.now(), type: "sabotage", text: msg };
  playSabotageCue();
  vibrate(80);
  showEventBanner(msg, "err");
  renderGame();
  syncGameState();
}

function applyLocalSabotageUI(canDraw) {
  const ban = document.getElementById("sabotageBanner");
  const txt = document.getElementById("sabotageText");
  const wrap = document.getElementById("canvasWrap");
  wrap.classList.remove("inverted");

  if (!game || !game.sabotage) {
    ban.classList.remove("active");
    return;
  }

  const labels = {
    invisible: "TINTA INVISIBLE: los trazos se borran en 2s",
    inverted: "LIENZO INVERTIDO 180°",
    onestroke: "UN SOLO TRAZO: no levantes el dedo",
    fatbrush: "BROCHA GORDA: tamaño máximo sin borrador"
  };
  txt.textContent = labels[game.sabotage.kind] || "Sabotaje activo";
  ban.classList.add("active");
  if (game.sabotage.kind === "inverted" && canDraw) {
    wrap.classList.add("inverted");
  }
}

/* ===================== BUZZER (TODOS JUEGAN) ===================== */
function pressBuzzer() {
  if (!game || game.phase !== "draw" || game.specialActive !== "all" || game.buzzer) return;
  const myTeam = Math.max(0, getMyTeamIdx());
  const lockedUntil = (game.buzzerLockouts && game.buzzerLockouts[myTeam]) || 0;
  if (Date.now() < lockedUntil) return;

  beep(980, 0.14);
  vibrate(50);
  if (lanMode && !isLanHost) {
    sendAction("buzzer_press");
  } else {
    handleBuzzerHost(myTeam, getMyName());
  }
}

function handleBuzzerHost(teamIdx, playerName) {
  if (!game || game.buzzer) return;
  const lockedUntil = (game.buzzerLockouts && game.buzzerLockouts[teamIdx]) || 0;
  if (Date.now() < lockedUntil) return;
  game.buzzer = { teamIdx, playerName };
  game.lastEvent = { id: Date.now(), type: "buzzer", text: `${playerName} tocó el buzzer` };
  renderGame();
  syncGameState();
}

function resolveBuzzer(correct) {
  if (lanMode && !isLanHost) {
    sendAction("buzzer_resolve", { correct });
    return;
  }
  resolveBuzzerHost(correct);
}

function resolveBuzzerHost(correct) {
  if (!game || !game.buzzer) return;
  if (correct) {
    clearInterval(timerInt);
    timerInt = null;
    exitDrawFs();
    const winnerTeam = game.teams[game.buzzer.teamIdx];
    winnerTeam.pos = Math.min(game.tiles.length, winnerTeam.pos + game.pendingSteps);
    winnerTeam.hits++;
    game.buzzer = null;
    captureToMuseum(true);
    if (winnerTeam.pos >= game.tiles.length) {
      triggerVictory(winnerTeam);
      return;
    }
    advanceToNextTurn();
  } else {
    const failedTeam = game.buzzer.teamIdx;
    if (!game.buzzerLockouts) game.buzzerLockouts = {};
    game.buzzerLockouts[failedTeam] = Date.now() + 4000;
    game.buzzer = null;
    toast("Falló: sigue el dibujo...", "warn");
    renderGame();
    syncGameState();
  }
}

/* ===================== MUSEUM CAPTURE & FINISH TURN ===================== */
function captureToMuseum(guessed) {
  try {
    if (!game || !game.currentWord || strokes.length === 0) return;
    const drawer = getCurrentDrawer();
    const team = game.teams[game.turnIdx];
    const dataUrl = renderStrokesToDataUrl(strokes, 480, 360);
    const item = {
      id: "m_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 5),
      word: game.currentWord.word,
      author: drawer ? drawer.name : team.name,
      teamColor: team.color,
      guessed: !!guessed,
      img: dataUrl
    };
    museumGallery.push(item);
    if (museumGallery.length > 12) museumGallery.shift();
    broadcastMuseumItem(item);
  } catch (e) {}
}

function mergeMuseumItem(item) {
  if (!item || !item.img) return;
  if (museumGallery.some((x) => x.id === item.id)) return;
  museumGallery.push(item);
  if (museumGallery.length > 12) museumGallery.shift();
  if (document.getElementById("scrWin").classList.contains("active")) {
    renderMuseum();
  }
}

function setMuseumGalleryFromSync(list) {
  if (!Array.isArray(list)) return;
  museumGallery = list.slice(-12);
}

function finishTurn(guessed) {
  if (lanMode && !isLanHost) {
    sendAction("finish_turn", { guessed });
    return;
  }
  finishTurnHost(guessed);
}

function finishTurnHost(guessed) {
  if (!game || game.phase !== "draw") return;
  clearInterval(timerInt);
  timerInt = null;
  forceFinishActiveStroke();
  exitDrawFs();
  captureToMuseum(guessed);

  const team = game.teams[game.turnIdx];
  if (guessed) {
    beep(880, 0.16);
    vibrate(40);
    const mult = game.variant === "auction" ? 2 : 1;
    let bonus = 0;
    if (game.specialActive === "flash") bonus = 1;
    else if (game.specialActive === "challenge") bonus = 2;

    team.pos = Math.min(game.tiles.length, team.pos + (game.pendingSteps * mult) + bonus);
    team.hits++;

    if (game.specialActive === "steal") {
      // Steal 1 tile from highest-positioned rival team > 0
      let victim = null;
      game.teams.forEach((other, idx) => {
        if (idx === game.turnIdx || other.pos <= 0) return;
        if (!victim || other.pos > victim.pos) victim = other;
      });
      if (victim) {
        victim.pos = Math.max(0, victim.pos - 1);
        const msg = `¡ROBO! ${team.name} le quitó 1 casilla a ${victim.name}`;
        game.lastEvent = { id: Date.now(), type: "steal", text: msg };
        toast(msg, "warn");
      }
    }

    if (team.pos >= game.tiles.length) {
      triggerVictory(team);
      return;
    }
  } else {
    beep(280, 0.2);
    if (game.variant === "auction") {
      const rivalIdx = typeof game.auctionRunnerUpIdx === "number" && game.auctionRunnerUpIdx !== game.turnIdx
        ? game.auctionRunnerUpIdx
        : (game.turnIdx + 1) % game.teams.length;
      const rival = game.teams[rivalIdx];
      rival.pos = Math.min(game.tiles.length, rival.pos + 2);
      const msg = `Subasta fallida: +2 para ${rival.name}`;
      game.lastEvent = { id: Date.now(), type: "info", text: msg };
      toast(msg, "warn");
      if (rival.pos >= game.tiles.length) {
        triggerVictory(rival);
        return;
      }
    }
  }

  advanceToNextTurn();
}

function advanceToNextTurn() {
  const team = game.teams[game.turnIdx];
  if (team && team.members && team.members.length > 0) {
    rotateToNextOnlineDrawer(team);
  }
  const baseIdx = game.variant === "auction" ? game.auctionOriginTurnIdx : game.turnIdx;
  game.turnIdx = (baseIdx + 1) % game.teams.length;
  game.phase = "dice";
  game.timeLeft = game.baseTime;
  game.relayLeft = 10;
  game.sabotage = null;
  game.buzzer = null;
  game.buzzerLockouts = {};
  game.strokeLimit = 0;
  game.strokesUsed = 0;
  game.diceRolling = false;
  game.diceDisplay = "?";
  clearCanvas(true);
  renderGame();
  syncGameState({ clearDrawHistory: true });
}

function triggerVictory(team) {
  const title = `¡${team.name} gana!`;
  const stats = `Aciertos totales: ${team.hits} · ${museumGallery.length} obras en el museo`;
  lastWinPayload = { title, stats };
  if (lanMode && isLanHost) {
    broadcastState({
      screen: "win",
      win: lastWinPayload,
      lobbyPlayers,
      museumGallery
    });
  }
  showWinScreen(title, stats);
}

function showWinScreen(title, stats) {
  clearInterval(timerInt);
  timerInt = null;
  exitDrawFs();
  document.getElementById("winTitle").textContent = title;
  document.getElementById("winStats").textContent = stats;
  renderMuseum();
  showScreen("scrWin");
  playWinFanfare();
  launchConfetti();
}

function renderMuseum() {
  const card = document.getElementById("museumCard");
  if (!museumGallery.length) {
    card.style.display = "none";
    return;
  }
  card.style.display = "flex";
  document.getElementById("museumCountBadge").textContent = `${museumGallery.length} ${museumGallery.length === 1 ? "obra" : "obras"}`;
  document.getElementById("museumGrid").innerHTML = museumGallery.map((m, idx) =>
    `<div class="museum-card">
      <img src="${m.img}" alt="${escapeHtml(m.word)}">
      <div class="museum-meta">
        <strong style="font-size:0.86rem">${escapeHtml(m.word)}</strong>
        <span class="subtitle" style="font-size:0.73rem">Por ${escapeHtml(m.author)} · ${m.guessed ? "Acertada" : "Sin acertar"}</span>
        <button class="btn btn-sm" style="margin-top:5px" onclick="downloadMuseumItem(${idx})">Guardar PNG</button>
      </div>
    </div>`
  ).join("");
}

function downloadMuseumItem(idx) {
  const m = museumGallery[idx];
  if (!m) return;
  const a = document.createElement("a");
  a.href = m.img;
  a.download = `drawdle-${m.word.toLowerCase().replace(/\s+/g, "-")}.png`;
  a.click();
}

function returnHomeFromWin() {
  stopConfetti();
  if (lanMode && isLanHost) {
    broadcastLobbyState();
    renderLobby();
    showScreen("scrLobby");
  } else if (lanMode) {
    showScreen("scrLobby");
  } else {
    showScreen("scrHome");
  }
}

function confirmExit() {
  stopAllGameTimers();
  exitDrawFs();
  stopConfetti();
  if (lanMode && isLanHost) {
    broadcastLobbyState();
    renderLobby();
    showScreen("scrLobby");
  } else if (lanMode) {
    leaveLobby();
  } else {
    showScreen("scrHome");
  }
}

/* ===================== EL IMPOSTOR (ARTISTA FALSO) ===================== */
function startImpostorGame() {
  let players = [];
  if (setupMode === "lan") {
    players = lobbyPlayers
      .filter((p) => p.team !== -1)
      .map((p, idx) => ({
        id: p.id,
        name: p.name,
        color: IMPOSTOR_COLORS[idx % IMPOSTOR_COLORS.length],
        online: p.online !== false
      }));
  } else {
    const raw = document.getElementById("impostorLocalNames").value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    players = raw.slice(0, 8).map((name, i) => ({
      id: "loc_" + i,
      name,
      color: IMPOSTOR_COLORS[i % IMPOSTOR_COLORS.length],
      online: true
    }));
  }

  if (players.length < 3) {
    toast("Se necesitan al menos 3 jugadores para El Impostor", "warn");
    return;
  }

  const wordObj = pickWord();
  const impostorIdx = Math.floor(Math.random() * players.length);
  resetImpCanvasLocal();

  imp = {
    mode: setupMode,
    players,
    impostorId: players[impostorIdx].id,
    word: wordObj.word,
    cat: wordObj.cat,
    phase: setupMode === "lan" ? "draw" : "reveal",
    revealIdx: 0,
    round: 1,
    turnIdx: 0,
    votes: {}
  };

  showScreen("scrImpostor");
  renderImpostor();
  syncImpostorState({ clearImpHistory: true });
}

function syncImpostorState(opts = {}) {
  if (!lanMode || !isLanHost || !imp) return;
  broadcastState(
    {
      screen: "impostor",
      imp,
      lobbyPlayers
    },
    opts
  );
}

function applyRemoteImpostorState(nextImp) {
  imp = nextImp;
  if (!document.getElementById("scrImpostor").classList.contains("active")) {
    showScreen("scrImpostor");
  }
  renderImpostor();

  const cur = imp.players[imp.turnIdx];
  const key = `${imp.phase}_${imp.round}_${imp.turnIdx}_${cur ? cur.id : ""}`;
  if (key !== lastImpTurnKey) {
    lastImpTurnKey = key;
    if (imp.phase === "draw" && cur && cur.id === myClientId && !isTvMode) {
      playTurnCue();
      vibrate(40);
    }
  }
}

function onLocalImpStrokeDone() {
  // Single authority: ONLY Host (or Local mode) advances the turn!
  if (!imp || imp.phase !== "draw") return;
  if (imp.mode === "local" || isLanHost) {
    advanceImpTurn();
  }
}

function advanceImpTurn() {
  if (!imp || imp.phase !== "draw") return;
  imp.turnIdx++;
  if (imp.turnIdx >= imp.players.length) {
    imp.turnIdx = 0;
    imp.round++;
    if (imp.round > 2) imp.phase = "vote";
  }
  beep(640, 0.08);
  renderImpostor();
  syncImpostorState();
}

function renderImpostor() {
  if (!imp) return;
  document.getElementById("impRoundBadge").textContent =
    imp.phase === "vote" ? "Votación" : (imp.phase === "result" ? "Resultado" : `Ronda ${imp.round}/2`);
  document.getElementById("impRevealCard").style.display = imp.phase === "reveal" ? "flex" : "none";
  document.getElementById("impDrawCard").style.display = imp.phase === "draw" ? "flex" : "none";
  document.getElementById("impVoteCard").style.display = imp.phase === "vote" ? "flex" : "none";
  document.getElementById("impResultCard").style.display = imp.phase === "result" ? "flex" : "none";

  // Player color legend
  const legend = document.getElementById("impLegend");
  if (legend) {
    legend.innerHTML = imp.players.map((p, idx) =>
      `<span class="imp-chip ${imp.phase === "draw" && idx === imp.turnIdx ? "active" : ""}" style="border-color:${p.color};color:${p.color}">
        <span class="player-dot" style="background:${p.color}"></span>${escapeHtml(p.name)}${p.online === false ? " (off)" : ""}
      </span>`
    ).join("");
  }

  if (imp.phase === "reveal") {
    const p = imp.players[imp.revealIdx];
    document.getElementById("impPlayerTitle").textContent = `Pasa el teléfono a ${p.name}`;
    document.getElementById("impSecretBox").style.display = "none";
    document.getElementById("btnImpShowRole").style.display = "inline-flex";
    document.getElementById("btnImpNextRole").style.display = "none";
  } else if (imp.phase === "draw") {
    const cur = imp.players[imp.turnIdx];
    const isMy = imp.mode === "local" || (!isTvMode && cur && cur.id === myClientId);
    const amImpostor = imp.mode === "lan" && !isTvMode && myClientId === imp.impostorId;

    const secretBadge = document.getElementById("impWordBanner");
    if (imp.mode === "lan") {
      if (isTvMode) {
        secretBadge.textContent = `Modo TV · Categoría: ${imp.cat}`;
        secretBadge.className = "badge neutral";
      } else if (amImpostor) {
        secretBadge.textContent = `ERES EL IMPOSTOR · Categoría: ${imp.cat}`;
        secretBadge.className = "badge err";
      } else {
        secretBadge.textContent = `Palabra: ${imp.word} (${imp.cat})`;
        secretBadge.className = "badge ok";
      }
    } else {
      secretBadge.textContent = `Categoría: ${imp.cat}`;
      secretBadge.className = "badge neutral";
    }

    document.getElementById("impTurnText").textContent = isMy
      ? "Tu turno de trazar"
      : `Turno de ${cur ? cur.name : "..."}`;
    document.getElementById("impDrawHint").textContent = isMy
      ? "Haz 1 solo trazo continuo. Al soltar pasa automáticamente al siguiente."
      : `Esperando el trazo de ${cur ? cur.name : "..."}...`;

    const skipBtn = document.getElementById("btnImpSkipOffline");
    if (skipBtn) {
      skipBtn.style.display = (lanMode && isLanHost && cur && cur.online === false) ? "inline-flex" : "none";
    }
    resizeImpCanvas(false);
  } else if (imp.phase === "vote") {
    const totalVoters = imp.players.length;
    const voteCount = Object.keys(imp.votes || {}).length;
    document.getElementById("impVoteProgress").textContent = `Votos: ${voteCount}/${totalVoters}`;
    const myVoted = imp.votes && imp.votes[myClientId];

    document.getElementById("impVoteList").innerHTML = imp.players.map((p) => {
      const count = Object.values(imp.votes || {}).filter((v) => v === p.id).length;
      const isSelf = imp.mode === "lan" && p.id === myClientId;
      const disabled = (imp.mode === "lan" && (isTvMode || !!myVoted || isSelf));
      return `<button class="btn btn-block imp-vote-btn" onclick="castImpVote('${escapeHtml(p.id)}')" ${disabled ? "disabled" : ""}>
        <span class="row" style="gap:8px"><span class="player-dot" style="background:${p.color}"></span>${escapeHtml(p.name)}${isSelf ? " (Tú)" : ""}</span>
        <span class="badge neutral">${count}</span>
      </button>`;
    }).join("");

    const canReveal = imp.mode === "local" || isLanHost;
    document.getElementById("btnImpRevealResult").style.display = canReveal ? "inline-flex" : "none";
    document.getElementById("impVoteWaitNote").style.display = (!canReveal && (myVoted || isTvMode)) ? "block" : "none";
  } else if (imp.phase === "result") {
    const impPlayer = imp.players.find((p) => p.id === imp.impostorId);
    const counts = {};
    Object.values(imp.votes || {}).forEach((v) => {
      counts[v] = (counts[v] || 0) + 1;
    });
    let maxVotes = 0;
    Object.values(counts).forEach((c) => {
      if (c > maxVotes) maxVotes = c;
    });
    const topIds = Object.keys(counts).filter((k) => counts[k] === maxVotes && maxVotes > 0);
    const isTie = topIds.length > 1 || maxVotes === 0;
    const caught = !isTie && topIds[0] === imp.impostorId;

    document.getElementById("impResultTitle").textContent = caught
      ? "¡Atraparon al Impostor!"
      : (isTie ? "¡Empate! El Impostor escapó" : "¡El Impostor escapó!");
    document.getElementById("impResultDesc").textContent =
      `El impostor era ${impPlayer ? impPlayer.name : "?"} · La palabra era "${imp.word}".`;

    document.getElementById("impVoteBreakdown").innerHTML = imp.players.map((p) => {
      const c = counts[p.id] || 0;
      const tag = p.id === imp.impostorId ? " · IMPOSTOR" : "";
      return `<div class="roster-row">
        <div class="row" style="gap:8px"><span class="player-dot" style="background:${p.color}"></span><strong>${escapeHtml(p.name)}${tag}</strong></div>
        <span class="badge ${p.id === imp.impostorId ? "err" : "neutral"}">${c} ${c === 1 ? "voto" : "votos"}</span>
      </div>`;
    }).join("");

    // Render crisp final artwork directly from impStrokes so it is NEVER blank after reload
    document.getElementById("impFinalImg").src = renderStrokesToDataUrl(impStrokes, 480, 360);

    const canRestart = imp.mode === "local" || isLanHost;
    document.getElementById("btnImpAgain").style.display = canRestart ? "inline-flex" : "none";
    document.getElementById("btnImpLobby").style.display = (lanMode && isLanHost) ? "inline-flex" : "none";
    document.getElementById("impResultWaitNote").style.display = !canRestart ? "block" : "none";

    if (caught) {
      playWinFanfare();
      launchConfetti();
    }
  }
}

function impShowRole() {
  const p = imp.players[imp.revealIdx];
  const isImp = p.id === imp.impostorId;
  document.getElementById("impCatText").textContent = `Categoría: ${imp.cat}`;
  document.getElementById("impWordText").textContent = isImp ? "ERES EL IMPOSTOR" : imp.word;
  document.getElementById("impWordText").style.color = isImp ? "var(--coral-dark)" : "var(--ink)";
  document.getElementById("impSecretBox").style.display = "block";
  document.getElementById("btnImpShowRole").style.display = "none";
  document.getElementById("btnImpNextRole").style.display = "inline-flex";
}

function impNextRole() {
  imp.revealIdx++;
  if (imp.revealIdx >= imp.players.length) imp.phase = "draw";
  renderImpostor();
  syncImpostorState();
}

function impSkipOfflineTurn() {
  if (!isLanHost || !imp || imp.phase !== "draw") return;
  advanceImpTurn();
}

function castImpVote(targetId) {
  if (!imp || imp.phase !== "vote") return;
  if (imp.mode === "lan" && !isLanHost) {
    sendAction("imp_vote", { targetId });
    toast("Voto enviado", "ok");
  } else {
    const voterId = imp.mode === "local" ? ("v_" + Object.keys(imp.votes).length) : myClientId;
    handleImpVoteHost(voterId, targetId);
  }
}

function handleImpVoteHost(voterId, targetId) {
  if (!imp || imp.phase !== "vote") return;
  if (imp.mode === "lan" && voterId === targetId) return;
  imp.votes[voterId] = targetId;
  renderImpostor();
  syncImpostorState();
}

function impFinishVoting() {
  if (!imp) return;
  imp.phase = "result";
  renderImpostor();
  syncImpostorState();
}

function impBackToLobby() {
  stopConfetti();
  if (lanMode && isLanHost) {
    broadcastLobbyState();
    renderLobby();
    showScreen("scrLobby");
  } else {
    showScreen("scrHome");
  }
}

function downloadImpDrawing() {
  if (!imp) return;
  const a = document.createElement("a");
  a.href = renderStrokesToDataUrl(impStrokes, 640, 480);
  a.download = `drawdle-impostor-${imp.word.toLowerCase().replace(/\s+/g, "-")}.png`;
  a.click();
}

/* ===================== CONFETTI ===================== */
function launchConfetti() {
  const c = document.getElementById("confettiCanvas");
  if (!c) return;
  c.style.display = "block";
  c.width = window.innerWidth;
  c.height = window.innerHeight;
  const x = c.getContext("2d");
  const pieces = Array.from({ length: 85 }, () => ({
    x: Math.random() * c.width,
    y: -20 - Math.random() * c.height * 0.6,
    w: 7 + Math.random() * 6,
    h: 5 + Math.random() * 5,
    vy: 2.5 + Math.random() * 3.5,
    vx: (Math.random() - 0.5) * 2.2,
    rot: Math.random() * 6,
    vr: (Math.random() - 0.5) * 0.2,
    col: TEAM_COLORS[Math.floor(Math.random() * TEAM_COLORS.length)]
  }));
  const tick = () => {
    x.clearRect(0, 0, c.width, c.height);
    pieces.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      if (p.y > c.height + 20) p.y = -20;
      x.save();
      x.translate(p.x, p.y);
      x.rotate(p.rot);
      x.fillStyle = p.col;
      x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      x.restore();
    });
    confettiRaf = requestAnimationFrame(tick);
  };
  cancelAnimationFrame(confettiRaf);
  tick();
}

function stopConfetti() {
  cancelAnimationFrame(confettiRaf);
  const c = document.getElementById("confettiCanvas");
  if (c) c.style.display = "none";
}

/* ===================== MODAL UX & BOOT ===================== */
document.querySelectorAll(".modal-backdrop").forEach((bd) => {
  bd.addEventListener("click", (e) => {
    if (e.target === bd) bd.classList.remove("open");
  });
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    document.querySelectorAll(".modal-backdrop.open").forEach((m) => m.classList.remove("open"));
  }
});

initPalette();
updateWordCount();
restoreLanSessionIfPresent();
