/* ===================== DRAWDLE v1.4.0 GAME ENGINE (6 MODES, LOCAL BUILDER, SECRETS, SUMMARY & TV) ===================== */

const LOCAL_PLAYERS_KEY = "drawdle_local_players";
let setupMode = "local";
let selectedGameMode = "classic";
let game = null;
let museumGallery = [];
let timerInt = null;
let summaryTimer = null;
let lastWinPayload = null;
let lastRenderedEventId = 0;
let lastTurnKey = "";
let lastImpTurnKey = "";
let imp = null;
let duel = null;
let duelArtMap = new Map();
let duelTimerInt = null;
let duelCollectTimer = null;
let duelLocalSubmittedKey = "";
let duelAiInFlight = false;
let lastDuelRoundKey = "";
let confettiRaf = null;
let blindPeek = false;
let hostBoardWord = "";
let hostImpWord = "";
let hostImpImpostorId = "";
let confirmCallback = null;
let lastBackPressAt = 0;
let lastAutoFsKey = "";
let lastAnnouncedBoardSecret = "";
let holdWordFlashTimer = null;
let winAwards = null;
let aiAwardsInFlight = false;

/* ===================== LOCAL PLAYER BUILDER (ZERO COMMAS, ALL 6 MODES) ===================== */
function loadLocalPlayers() {
  const saved = safeReadJson(localStorage, LOCAL_PLAYERS_KEY, null);
  if (Array.isArray(saved) && saved.length > 0) {
    return saved
      .map((p, i) => ({
        id: String(p.id || ("lp_" + i + "_" + Math.random().toString(36).slice(2, 5))),
        name: String(p.name || "").trim().slice(0, 20),
        team: Number.isInteger(p.team) ? Math.max(0, Math.min(3, p.team)) : (i % 2)
      }))
      .filter((p) => p.name);
  }
  return [
    { id: "lp_1", name: "Ana", team: 0 },
    { id: "lp_2", name: "Luis", team: 1 },
    { id: "lp_3", name: "Carlos", team: 0 },
    { id: "lp_4", name: "Sofía", team: 1 }
  ];
}

let localPlayers = loadLocalPlayers();

function saveLocalPlayers() {
  safeWriteJson(localStorage, LOCAL_PLAYERS_KEY, localPlayers);
}

function addLocalPlayer() {
  const inp = document.getElementById("newLocalPlayerName");
  const raw = (inp ? inp.value : "").trim().slice(0, 20);
  if (!raw) {
    toast("Escribe el nombre del jugador", "warn");
    return;
  }
  const isImp = selectedGameMode === "impostor";
  const isDuel = selectedGameMode === "duel";
  const isInd = !isImp && !isDuel && (document.getElementById("cfgPlayFormat")?.value === "individual");
  const maxAllowed = (isImp || isDuel || isInd) ? 8 : 16;
  if (localPlayers.length >= maxAllowed) {
    toast(`Máximo ${maxAllowed} jugadores en este modo`, "warn");
    return;
  }
  if (localPlayers.some((p) => p.name.toLowerCase() === raw.toLowerCase())) {
    toast("Ya existe un jugador con ese nombre", "warn");
    return;
  }
  const tc = parseInt(document.getElementById("cfgTeams")?.value || "2", 10) || 2;
  const counts = new Array(tc).fill(0);
  localPlayers.forEach((p) => { if (p.team >= 0 && p.team < tc) counts[p.team]++; });
  const assignedTeam = counts.indexOf(Math.min(...counts));

  localPlayers.push({
    id: "lp_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 5),
    name: raw,
    team: assignedTeam
  });
  saveLocalPlayers();
  if (inp) { inp.value = ""; inp.focus(); }
  playTapCue();
  renderLocalPlayerBuilder();
}

function removeLocalPlayer(id) {
  localPlayers = localPlayers.filter((p) => p.id !== id);
  saveLocalPlayers();
  renderLocalPlayerBuilder();
}

function setLocalPlayerTeam(id, teamVal) {
  const p = localPlayers.find((x) => x.id === id);
  if (!p) return;
  p.team = Math.max(0, Math.min(3, parseInt(teamVal, 10) || 0));
  saveLocalPlayers();
  renderLocalPlayerBuilder();
}

function shuffleLocalPlayers() {
  const tc = parseInt(document.getElementById("cfgTeams")?.value || "2", 10) || 2;
  const shuffled = [...localPlayers].sort(() => Math.random() - 0.5);
  shuffled.forEach((p, idx) => { p.team = idx % tc; });
  localPlayers = shuffled;
  saveLocalPlayers();
  playTapCue();
  renderLocalPlayerBuilder();
  toast("Jugadores repartidos al azar", "ok");
}

function onLocalTeamCountChange() {
  const tc = parseInt(document.getElementById("cfgTeams")?.value || "2", 10) || 2;
  localPlayers.forEach((p, idx) => {
    if (p.team >= tc) p.team = idx % tc;
  });
  saveLocalPlayers();
  renderTeamInputs();
  renderLocalPlayerBuilder();
}

function renderLocalPlayerBuilder() {
  const box = document.getElementById("localPlayerBuilderBox");
  const list = document.getElementById("localPlayerList");
  const countBadge = document.getElementById("localPlayerCountBadge");
  const shuffleBtn = document.getElementById("btnShuffleLocal");
  const hintEl = document.getElementById("localPlayerHint");
  if (!box || !list) return;

  if (setupMode !== "local") {
    box.style.display = "none";
    return;
  }
  box.style.display = "flex";
  const isImp = selectedGameMode === "impostor";
  const isDuel = selectedGameMode === "duel";
  const isInd = !isImp && !isDuel && (document.getElementById("cfgPlayFormat")?.value === "individual");
  const isFreeForAll = isImp || isDuel || isInd;
  const tc = parseInt(document.getElementById("cfgTeams")?.value || "2", 10) || 2;

  if (countBadge) countBadge.textContent = `${localPlayers.length} ${localPlayers.length === 1 ? "jugador" : "jugadores"}`;
  if (shuffleBtn) shuffleBtn.style.display = isFreeForAll ? "none" : "inline-flex";
  if (hintEl) {
    hintEl.textContent = isImp
      ? "Añade de 3 a 8 jugadores para pasar el teléfono y descubrir al impostor."
      : (isDuel
          ? "Añade de 2 a 8 jugadores (ideal 1v1). En un solo teléfono cada uno dibuja la misma palabra en secreto y luego se comparan lado a lado."
          : (isInd
              ? "Agrega de 2 a 8 jugadores. Cada uno juega por su cuenta y suma al adivinar y al dibujar."
              : (selectedGameMode === "relay"
                  ? "Agrega los jugadores de cada equipo. Cada 10s sonará el relevo para pasar el teléfono."
                  : "Agrega jugadores y elige su equipo para rotar dibujantes automáticamente.")));
  }

  if (localPlayers.length === 0) {
    list.innerHTML = `<div class="subtitle center" style="padding:10px">Agrega al menos ${isImp ? 3 : 2} jugadores para empezar.</div>`;
    return;
  }

  list.innerHTML = localPlayers.map((p, idx) => {
    const col = isFreeForAll ? IMPOSTOR_COLORS[idx % IMPOSTOR_COLORS.length] : TEAM_COLORS[p.team % TEAM_COLORS.length];
    const teamCtrl = isFreeForAll
      ? `<span class="badge" style="background:${col}1f;color:${col}">#${idx + 1}</span>`
      : `<select class="local-team-select" aria-label="Equipo de ${escapeHtml(p.name)}" onchange="setLocalPlayerTeam('${escapeHtml(p.id)}', this.value)">
          ${Array.from({ length: tc }, (_, ti) => `<option value="${ti}" ${p.team === ti ? "selected" : ""}>Eq ${ti + 1}</option>`).join("")}
        </select>`;
    return `<div class="roster-row local-player-row">
      <div class="row" style="gap:8px;min-width:0;flex:1;flex-wrap:nowrap">
        <span class="avatar-chip" style="background:${col}">${escapeHtml(p.name.charAt(0).toUpperCase())}</span>
        <strong class="roster-name">${escapeHtml(p.name)}</strong>
      </div>
      <div class="row" style="gap:6px;flex-wrap:nowrap">
        ${teamCtrl}
        <button type="button" class="btn btn-sm btn-ghost btn-icon" aria-label="Quitar ${escapeHtml(p.name)}" onclick="removeLocalPlayer('${escapeHtml(p.id)}')">✕</button>
      </div>
    </div>`;
  }).join("");
}

/* ===================== PACK / CATEGORY TOGGLES ===================== */
function applyPackPreset(preset) {
  const allCats = Object.keys(wordBank);
  enabledCategories.clear();
  if (preset === "all") {
    allCats.forEach((c) => enabledCategories.add(c));
  } else if (WORD_PACK_GROUPS[preset]) {
    WORD_PACK_GROUPS[preset].forEach((c) => {
      if (wordBank[c]) enabledCategories.add(c);
    });
  }
  if (enabledCategories.size === 0) allCats.forEach((c) => enabledCategories.add(c));
  saveEnabledCategories();
  playTapCue();
  renderPackToggles();
}

function toggleCategoryPack(cat) {
  if (enabledCategories.has(cat)) {
    if (enabledCategories.size <= 1) {
      toast("Mantén al menos 1 categoría activa", "warn");
      return;
    }
    enabledCategories.delete(cat);
  } else {
    enabledCategories.add(cat);
  }
  saveEnabledCategories();
  playTapCue();
  renderPackToggles();
}

function renderPackToggles() {
  const grid = document.getElementById("packToggleGrid");
  const badge = document.getElementById("activePackCountBadge");
  if (!grid) return;

  const cats = Object.keys(wordBank);
  let activeWords = 0;
  cats.forEach((c) => {
    if (enabledCategories.has(c)) activeWords += (wordBank[c] || []).length;
  });
  if (badge) badge.textContent = `${activeWords} palabras`;

  grid.innerHTML = cats.map((c) => {
    const active = enabledCategories.has(c);
    const count = (wordBank[c] || []).length;
    const star = isCustomCategory(c) ? "★ " : "";
    return `<button type="button" class="pack-chip ${active ? "active" : ""}" data-cat="${escapeHtml(c)}" onclick="toggleCategoryPack(this.dataset.cat)">
      <span>${star}${escapeHtml(c)}</span>
      <span class="pack-chip-count">${count}</span>
    </button>`;
  }).join("");
}

/* ===================== SETUP ===================== */
function syncPlayFormatUI() {
  const fmtEl = document.getElementById("cfgPlayFormat");
  const indBtn = document.querySelector(".seg-group[data-target='cfgPlayFormat'] .seg-btn[data-val='individual']");
  const isRelay = selectedGameMode === "relay";
  if (indBtn) indBtn.disabled = isRelay;
  if (fmtEl && isRelay && fmtEl.value === "individual") {
    fmtEl.value = "teams";
  }
  const format = fmtEl ? fmtEl.value : "teams";
  const isInd = format === "individual" && !isRelay;
  const teamWrap = document.getElementById("setupTeamConfigWrap");
  if (teamWrap) teamWrap.style.display = isInd ? "none" : "flex";
  const indHint = document.getElementById("setupIndividualHint");
  if (indHint) indHint.style.display = isInd ? "block" : "none";
  syncSetupSegments();
  renderTeamInputs();
  renderLocalPlayerBuilder();
}

function selectGameMode(mode, el) {
  selectedGameMode = mode;
  document.querySelectorAll(".mode-opt").forEach((m) => m.classList.remove("selected"));
  if (el) el.classList.add("selected");
  document.getElementById("classicSetupBox").style.display = (mode === "impostor" || mode === "duel") ? "none" : "flex";
  const duelBox = document.getElementById("duelSetupBox");
  if (duelBox) duelBox.style.display = mode === "duel" ? "flex" : "none";
  const lanImpNote = document.getElementById("lanImpostorNote");
  if (lanImpNote) lanImpNote.style.display = setupMode === "lan" && mode === "impostor" ? "block" : "none";
  const lanDuelNote = document.getElementById("lanDuelNote");
  if (lanDuelNote) lanDuelNote.style.display = setupMode === "lan" && mode === "duel" ? "block" : "none";
  playTapCue();
  syncPlayFormatUI();
}

function setSetupSegment(inputId, val) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  if (inputId === "cfgPlayFormat") {
    if (String(val) === "individual" && selectedGameMode === "relay") {
      toast("Relevos 10s requiere juego por equipos (≥2 por equipo)", "warn");
      inp.value = "teams";
      syncSetupSegments();
      return;
    }
    inp.value = String(val);
    if (setupMode === "lan" && typeof lobbyFormat !== "undefined") {
      lobbyFormat = String(val) === "individual" ? "individual" : "teams";
    }
    playTapCue();
    syncPlayFormatUI();
    return;
  }
  inp.value = String(val);
  syncSetupSegments();
  playTapCue();
  if (inputId === "cfgTeams") onLocalTeamCountChange();
}

function syncSetupSegments() {
  document.querySelectorAll(".seg-group[data-target]").forEach((group) => {
    const targetId = group.getAttribute("data-target");
    const inp = document.getElementById(targetId);
    if (!inp) return;
    const current = String(inp.value);
    group.querySelectorAll(".seg-btn").forEach((btn) => {
      const isActive = String(btn.getAttribute("data-val")) === current;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
    });
  });
}

function openSetup(mode) {
  if (typeof isUpdateModalLocked === "function" && isUpdateModalLocked()) {
    if (typeof toast === "function") toast("Actualiza Drawdle para continuar", "warn");
    return;
  }
  setupMode = mode;
  const badgeEl = document.getElementById("setupModeBadge");
  if (badgeEl) {
    badgeEl.textContent = mode === "lan"
      ? (typeof netTransport !== "undefined" && netTransport === "online" ? "Online" : "Sala LAN")
      : "Local";
  }
  if (mode === "lan") {
    const fmtEl = document.getElementById("cfgPlayFormat");
    if (fmtEl && typeof lobbyFormat !== "undefined") {
      fmtEl.value = selectedGameMode === "relay" ? "teams" : lobbyFormat;
    }
  }
  const classicBox = document.getElementById("classicSetupBox");
  if (classicBox) classicBox.style.display = (selectedGameMode === "impostor" || selectedGameMode === "duel") ? "none" : "flex";
  const duelBox = document.getElementById("duelSetupBox");
  if (duelBox) duelBox.style.display = selectedGameMode === "duel" ? "flex" : "none";
  const lanImpNote = document.getElementById("lanImpostorNote");
  if (lanImpNote) lanImpNote.style.display = mode === "lan" && selectedGameMode === "impostor" ? "block" : "none";
  const lanDuelNote = document.getElementById("lanDuelNote");
  if (lanDuelNote) lanDuelNote.style.display = mode === "lan" && selectedGameMode === "duel" ? "block" : "none";
  syncPlayFormatUI();
  renderPackToggles();
  showScreen("scrSetup");
}

function backFromSetup() {
  showScreen(setupMode === "lan" && lanMode ? "scrLobby" : "scrHome");
}

function renderTeamInputs() {
  const n = parseInt(document.getElementById("cfgTeams").value, 10);
  const box = document.getElementById("teamInputs");
  if (!box) return;
  box.innerHTML = "";
  for (let i = 0; i < n; i++) {
    const members = setupMode === "lan"
      ? lobbyPlayers.filter((p) => p.team === i).map((p) => p.name)
      : localPlayers.filter((p) => p.team === i).map((p) => p.name);
    const def = members.length === 1
      ? members[0]
      : (members.length > 1 ? `Equipo ${i + 1}` : `Equipo ${i + 1}`);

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
    inp.maxLength = 24;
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
  winAwards = null;
  aiAwardsInFlight = false;
  lastWinPayload = null;
  lastRenderedEventId = 0;
  lastTurnKey = "";
  lastImpTurnKey = "";
  hostBoardWord = "";
  hostImpWord = "";
  hostImpImpostorId = "";
  myLanSecret = null;
  lastAutoFsKey = "";
  lastAnnouncedBoardSecret = "";
  resetDuelLocalState();
  duel = null;
  if (typeof closeWhoGuessedModal === "function") closeWhoGuessedModal();
  clearGuessChat();

  if (selectedGameMode === "impostor") startImpostorGame();
  else if (selectedGameMode === "duel") startDuelGame();
  else startBoardGame();
}

function stopAllGameTimers() {
  clearInterval(timerInt);
  timerInt = null;
  clearTimeout(summaryTimer);
  summaryTimer = null;
  clearInterval(duelTimerInt);
  duelTimerInt = null;
  clearTimeout(duelCollectTimer);
  duelCollectTimer = null;
}

/* ===================== WORD HINT HELPERS (CATEGORY + LETTER COUNT, ZERO LEAK) ===================== */
function buildWordHintMeta(word) {
  const clean = String(word || "").trim();
  if (!clean) return { letterCount: 0, wordLengths: [], pattern: [] };
  const tokens = clean.split(/\s+/);
  const wordLengths = [];
  const pattern = [];
  let letterCount = 0;
  tokens.forEach((tok) => {
    let tokLetters = 0;
    let tokPattern = "";
    for (const ch of tok) {
      if (/[\p{L}\p{N}]/u.test(ch)) {
        tokLetters++;
        tokPattern += "_";
      } else if (ch === "-" || ch === "–" || ch === "—") {
        tokPattern += "-";
      } else if (ch === ".") {
        tokPattern += ".";
      }
    }
    if (tokLetters > 0) {
      wordLengths.push(tokLetters);
      letterCount += tokLetters;
    }
    if (tokPattern) pattern.push(tokPattern);
  });
  return { letterCount, wordLengths, pattern };
}

function getPublicWordHintMeta(cw) {
  if (!cw) return { letterCount: 0, wordLengths: [], pattern: [] };
  if (typeof cw.word === "string" && cw.word.trim()) {
    return buildWordHintMeta(cw.word);
  }
  if (Array.isArray(cw.pattern) && cw.pattern.length) {
    return {
      letterCount: Number(cw.letterCount) || 0,
      wordLengths: Array.isArray(cw.wordLengths) ? cw.wordLengths : [],
      pattern: cw.pattern
    };
  }
  const count = Number(cw.letterCount) || 0;
  return {
    letterCount: count,
    wordLengths: Array.isArray(cw.wordLengths) ? cw.wordLengths : (count ? [count] : []),
    pattern: count ? ["_".repeat(count)] : []
  };
}

function formatLetterCountLabel(meta) {
  if (!meta || !meta.letterCount) return "";
  if (Array.isArray(meta.wordLengths) && meta.wordLengths.length > 1) {
    return `${meta.letterCount} letras (${meta.wordLengths.join("+")})`;
  }
  return `${meta.letterCount} ${meta.letterCount === 1 ? "letra" : "letras"}`;
}

function renderWordMaskHtml(meta) {
  if (!meta || !Array.isArray(meta.pattern) || !meta.pattern.length) return "";
  return meta.pattern.map((grp) => {
    const slots = [];
    for (const ch of String(grp)) {
      if (ch === "_") slots.push(`<span class="word-mask-slot"></span>`);
      else if (ch === "-") slots.push(`<span class="word-mask-dash"></span>`);
      else if (ch === ".") slots.push(`<span class="word-mask-dot"></span>`);
    }
    return `<span class="word-mask-group">${slots.join("")}</span>`;
  }).join("");
}

function flashHoldWordHint() {
  const btn = document.getElementById("holdWordBtn");
  if (!btn) return;
  btn.classList.add("is-updated");
  clearTimeout(holdWordFlashTimer);
  holdWordFlashTimer = setTimeout(() => {
    btn.classList.remove("is-updated");
  }, 1800);
}

/* ===================== SECRET HELPERS (PRIVACY ON RAW WS FRAMES) ===================== */
function getBoardSecretWord() {
  if (!game) return "";
  if (!lanMode || isLanHost) {
    return hostBoardWord || (game.currentWord && game.currentWord.word) || "";
  }
  if (myLanSecret && myLanSecret.kind === "board_word") {
    return myLanSecret.word || "";
  }
  return "";
}

function getImpRoleSecret() {
  if (!imp) return null;
  if (imp.mode === "local") return null;
  if (isLanHost) {
    return {
      isImpostor: myClientId === hostImpImpostorId,
      word: myClientId === hostImpImpostorId ? null : hostImpWord,
      cat: imp.cat
    };
  }
  if (myLanSecret && myLanSecret.kind === "imp_role") {
    return myLanSecret;
  }
  return null;
}

function sendActiveBoardSecretIfMatch(targetId) {
  if (!lanMode || !isLanHost || !game || !hostBoardWord) return;
  const drawer = getCurrentDrawer();
  if (drawer && (!targetId || drawer.id === targetId)) {
    sendSecretToClient(drawer.id, { kind: "board_word", word: hostBoardWord, cat: game.currentWord?.cat || "" });
  }
}

function sendImpostorSecretTo(targetId) {
  if (!lanMode || !isLanHost || !imp || !targetId) return;
  const p = imp.players.find((x) => x.id === targetId);
  if (!p) return;
  const isImp = p.id === hostImpImpostorId;
  sendSecretToClient(p.id, {
    kind: "imp_role",
    isImpostor: isImp,
    word: isImp ? null : hostImpWord,
    cat: imp.cat
  });
}

function onSecretReceived(secret) {
  if (!secret) return;
  if (secret.kind === "board_word" && game) {
    if (game.phase === "draw" && isMyTurnToDraw() && secret.word && secret.word !== lastAnnouncedBoardSecret) {
      lastAnnouncedBoardSecret = secret.word;
      if ((game.wordRevision || 0) > 0) {
        toast(`Nueva palabra: ${secret.word}`, "ok");
        flashHoldWordHint();
      }
    }
    renderGame();
  } else if (secret.kind === "imp_role" && imp) {
    renderImpostor();
  }
}

function buildPublicGameSnapshot() {
  if (!game) return null;
  const pub = JSON.parse(JSON.stringify(game));
  // Never leak secret word in public broadcast state while round is active
  if (pub.currentWord && pub.phase !== "summary") {
    const rawWord = hostBoardWord || pub.currentWord.word;
    const meta = rawWord ? buildWordHintMeta(rawWord) : getPublicWordHintMeta(pub.currentWord);
    pub.currentWord = {
      cat: pub.currentWord.cat,
      letterCount: meta.letterCount,
      wordLengths: meta.wordLengths,
      pattern: meta.pattern,
      word: null
    };
  }
  return pub;
}

function buildPublicImpSnapshot() {
  if (!imp) return null;
  const pub = JSON.parse(JSON.stringify(imp));
  if (pub.mode === "lan" && pub.phase !== "result") {
    delete pub.word;
    delete pub.impostorId;
  }
  return pub;
}

/* ===================== HOST ACTION ROUTER ===================== */
function handleClientAction(msg) {
  if (!isLanHost) return;
  const action = msg.action;
  const clientId = msg.clientId;
  const p = msg.payload || {};

  if (action === "lobby_hello") {
    registerIncomingPlayer({ id: clientId, name: p.name, tv: !!p.tv });
    syncCurrentScreenToRoom({ includeMuseum: true, reSendSecretsFor: clientId });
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
  if (action === "duel_submit" && duel && duel.phase === "draw") {
    handleDuelSubmitHost(clientId, p);
    return;
  }
  if (action === "duel_vote" && duel && duel.phase === "reveal" && duel.effectiveJudge === "vote" && !duel.roundResolved) {
    handleDuelVoteHost(clientId, p.targetId);
    return;
  }

  if (!game) return;
  const drawer = getCurrentDrawer();
  const isActiveDrawer = drawer && drawer.id === clientId;
  const senderTeamIdx = getTeamIdxForClient(clientId);

  if (action === "dice_roll" && game.phase === "dice") {
    if (isActiveDrawer) rollVirtualDiceHost();
  } else if (action === "dice_physical" && game.phase === "dice") {
    if (isActiveDrawer) {
      const val = Math.max(1, Math.min(6, parseInt(p.val, 10) || 1));
      applyDiceHost(val);
    }
  } else if (action === "auction_bid" && game.phase === "auction") {
    const tIdx = parseInt(p.teamIdx, 10);
    if (senderTeamIdx === tIdx) placeAuctionBidHost(tIdx);
  } else if (action === "reveal_word" && game.phase === "spy" && isActiveDrawer) {
    revealWordCardHost();
  } else if (action === "use_wildcard" && isActiveDrawer) {
    useWildcardHost(p.type);
  } else if (action === "start_draw" && game.phase === "ready" && isActiveDrawer) {
    beginDrawingTurnHost();
  } else if (action === "stroke_done" && game.phase === "draw" && isActiveDrawer) {
    game.strokesUsed = (game.strokesUsed || 0) + 1;
    if (game.sabotage && game.sabotage.kind === "onestroke") game.sabotage.strokeDone = true;
    renderGame();
    syncGameState();
  } else if (action === "finish_turn" && game.phase === "draw" && isActiveDrawer) {
    const rawIdx = parseInt(p.guesserTeamIdx, 10);
    const validIdx = (!isNaN(rawIdx) && rawIdx >= 0 && rawIdx < game.teams.length && rawIdx !== game.turnIdx) ? rawIdx : -1;
    const gName = validIdx >= 0 && game.teams[validIdx] ? game.teams[validIdx].name : "";
    finishTurnHost(!!p.guessed, gName, validIdx);
  } else if (action === "summary_next" && game.phase === "summary") {
    proceedAfterTurnSummary();
  } else if (action === "buzzer_press" && game.phase === "draw") {
    if (senderTeamIdx >= 0 && !isActiveDrawer && isTeamEligibleToGuess(senderTeamIdx)) {
      const member = lobbyPlayers.find((x) => x.id === clientId);
      handleBuzzerHost(senderTeamIdx, member ? member.name : "Jugador", clientId);
    }
  } else if (action === "buzzer_resolve" && game.phase === "draw" && isActiveDrawer) {
    resolveBuzzerHost(!!p.correct);
  } else if (action === "sabotage_trigger" && game.phase === "draw") {
    if (senderTeamIdx >= 0 && senderTeamIdx !== game.turnIdx) {
      applySabotageHost(p.kind, senderTeamIdx);
    }
  } else if (action === "guess_chat" && game.phase === "draw") {
    if (!isActiveDrawer && typeof p.text === "string") {
      handleGuessChatHost(clientId, p.text);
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

function onMatchPlayerPresenceChanged() {
  if (game && document.getElementById("scrGame").classList.contains("active")) {
    renderGame();
    syncGameState();
  } else if (imp && document.getElementById("scrImpostor").classList.contains("active")) {
    renderImpostor();
    syncImpostorState();
  } else if (duel && document.getElementById("scrDuel")?.classList.contains("active")) {
    renderDuel();
    syncDuelState();
  }
}

/* ===================== BOARD GAME (CLÁSICO / A CIEGAS / SUBASTA / RELEVOS 10s) ===================== */
function buildTiles(count) {
  const specials = ["all", "flash", "challenge", "steal"];
  const arr = [];
  for (let i = 1; i <= count; i++) {
    let sp = null;
    if (i === count) sp = "goal";
    else if (i % 4 === 0) sp = specials[(i / 4 - 1) % specials.length];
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
  if (!drawer) return isLanHost;
  return drawer.id === myClientId;
}

function canMyClientBuzzNow() {
  if (!game || game.phase !== "draw" || game.buzzer) return false;
  if (!lanMode) return game.specialActive === "all";
  if (isTvMode || isMyTurnToDraw()) return false;
  return isTeamEligibleToGuess(getMyTeamIdx());
}

function canDrawWithLimits() {
  if (!game) return false;
  if (game.sabotage && game.sabotage.kind === "onestroke" && game.sabotage.strokeDone) return false;
  if (game.strokeLimit > 0 && game.strokesUsed >= game.strokeLimit) return false;
  return true;
}

function startBoardGame() {
  // Mode isolation: clear Impostor state completely so LocalWsServer never keeps stale activeDrawerId!
  stopAllGameTimers();
  stopConfetti();
  forceFinishActiveStroke();
  winAwards = null;
  aiAwardsInFlight = false;
  if (typeof closeWhoGuessedModal === "function") closeWhoGuessedModal();
  imp = null;
  if (typeof resetImpCanvasLocal === "function") resetImpCanvasLocal();

  const reqFormat = document.getElementById("cfgPlayFormat")?.value || "teams";
  const explicitIndividual = reqFormat === "individual" && selectedGameMode !== "relay";
  const teams = [];

  if (explicitIndividual) {
    const activePlayers = setupMode === "lan"
      ? lobbyPlayers.filter((p) => p.team !== -1).slice(0, 8)
      : localPlayers.slice(0, 8);
    if (activePlayers.length < 2) {
      toast("Se necesitan al menos 2 jugadores para modo Individual", "warn");
      return;
    }
    activePlayers.forEach((p, i) => {
      teams.push({
        name: String(p.name || `Jugador ${i + 1}`).trim().slice(0, 24),
        color: IMPOSTOR_COLORS[i % IMPOSTOR_COLORS.length],
        members: [{ id: p.id, name: p.name, online: setupMode === "lan" ? p.online !== false : true }],
        drawerIdx: 0,
        pos: 0,
        hits: 0,
        wildcards: { time: true, swap: true, sabotage: true }
      });
    });
  } else {
    const n = parseInt(document.getElementById("cfgTeams").value, 10);

    if (setupMode === "lan") {
      const emptyTeams = [];
      for (let i = 0; i < n; i++) {
        if (lobbyPlayers.filter((p) => p.team === i).length === 0) emptyTeams.push(i + 1);
      }
      if (emptyTeams.length > 0) {
        toast(`Asigna al menos 1 jugador al Equipo ${emptyTeams.join(", ")}`, "warn");
        return;
      }
      if (selectedGameMode === "relay") {
        const hasMulti = Array.from({ length: n }, (_, i) => lobbyPlayers.filter((p) => p.team === i).length).some((c) => c >= 2);
        if (!hasMulti) {
          toast("Consejo: Relevos 10s se disfruta mejor con ≥2 jugadores por equipo", "warn");
        }
      }
    } else {
      const emptyLocal = [];
      for (let i = 0; i < n; i++) {
        if (localPlayers.filter((p) => p.team === i).length === 0) emptyLocal.push(i + 1);
      }
      if (emptyLocal.length > 0) {
        toast(`Agrega al menos 1 jugador al Equipo ${emptyLocal.join(", ")}`, "warn");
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
        : localPlayers.filter((p) => p.team === i).map((p) => ({
            id: p.id,
            name: p.name,
            online: true
          }));
      teams.push({
        name: (document.getElementById("teamName_" + i)?.value || `Equipo ${i + 1}`).trim().slice(0, 24),
        color: TEAM_COLORS[i % TEAM_COLORS.length],
        members,
        drawerIdx: 0,
        pos: 0,
        hits: 0,
        wildcards: { time: true, swap: true, sabotage: true }
      });
    }
  }

  const isIndividual = explicitIndividual || (selectedGameMode !== "relay" && teams.length >= 2 && teams.every((t) => t.members.length === 1));
  const tileCount = parseInt(document.getElementById("cfgTiles").value, 10);
  const baseTime = parseInt(document.getElementById("cfgTime").value, 10);
  const flexEl = document.getElementById("cfgGuessFlex");
  const guessFlex = (flexEl && flexEl.value === "strict") ? "strict" : "flexible";
  const buzEl = document.getElementById("cfgBuzzerSec");
  const rawBuz = parseInt(buzEl ? buzEl.value : "8", 10);
  const buzzerAnswerSec = (rawBuz === 5 || rawBuz === 8 || rawBuz === 12) ? rawBuz : 8;

  game = {
    matchId: "brd_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
    mode: setupMode,
    variant: selectedGameMode,
    isIndividual,
    guessFlex,
    buzzerAnswerSec,
    teams,
    tiles: buildTiles(tileCount),
    diceType: document.getElementById("cfgDice").value,
    medium: document.getElementById("cfgMedium").value,
    baseTime,
    turnIdx: 0,
    phase: "dice",
    pendingSteps: 0,
    currentWord: null,
    wordRevision: 0,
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
    buzzerLockoutSec: {},
    turnSummary: null,
    diceRolling: false,
    diceLocked: false,
    diceDisplay: "?",
    lastEvent: null
  };

  clearCanvas(false);
  showScreen("scrGame");
  renderGame();
  syncGameState({ clearDrawHistory: true, clearImpHistory: true, clearSecrets: true });
}

function syncGameState(opts = {}) {
  if (!lanMode || !isLanHost || !game) return;
  const payload = {
    screen: "game",
    game: buildPublicGameSnapshot(),
    lobbyPlayers
  };
  if (opts.includeMuseum) {
    payload.museumGallery = museumGallery;
  }
  broadcastState(payload, opts);
}

function applyRemoteGameState(nextGame) {
  const prevGame = game;
  const prevMatchId = prevGame ? prevGame.matchId : null;
  const prevPhase = prevGame ? prevGame.phase : null;
  const prevWordRev = prevGame ? (prevGame.wordRevision || 0) : 0;
  const prevDrawer = getCurrentDrawer();
  const prevDrawerId = prevDrawer ? prevDrawer.id : null;
  const prevSabotage = prevGame && prevGame.sabotage ? prevGame.sabotage.kind : null;

  const isNewMatch = !prevGame || (nextGame.matchId && prevMatchId !== nextGame.matchId);
  if (isNewMatch) {
    stopConfetti();
    forceFinishActiveStroke();
    imp = null;
    duel = null;
    resetDuelLocalState();
    if (typeof resetImpCanvasLocal === "function") resetImpCanvasLocal();
    clearCanvas(false);
    clearGuessChat();
    lastAutoFsKey = "";
    lastAnnouncedBoardSecret = "";
    if (typeof closeWhoGuessedModal === "function") closeWhoGuessedModal();
  }

  game = nextGame;
  const curDrawer = getCurrentDrawer();
  const curDrawerId = curDrawer ? curDrawer.id : null;

  if (prevPhase === "draw" && prevDrawerId === myClientId && (game.phase !== "draw" || curDrawerId !== myClientId)) {
    forceFinishActiveStroke();
    if (game.phase !== "draw") exitDrawFs();
  }
  if (game.phase !== "draw" && prevPhase === "draw") {
    exitDrawFs();
    if (typeof closeWhoGuessedModal === "function") closeWhoGuessedModal();
    if (game.phase !== "summary") clearCanvas(false);
  }
  if (!isNewMatch && prevPhase === "draw" && game.phase === "draw" && (game.wordRevision || 0) !== prevWordRev) {
    forceFinishActiveStroke();
    clearCanvas(false);
    clearGuessChat();
    if (typeof closeWhoGuessedModal === "function") closeWhoGuessedModal();
  }
  if (game.phase === "draw" && prevPhase !== "draw") {
    clearGuessChat();
  }
  if (game.phase === "dice") {
    myLanSecret = null;
    lastAnnouncedBoardSecret = "";
    clearGuessChat();
  }

  // Trigger sabotage shake animation
  if (game.sabotage && game.sabotage.kind !== prevSabotage) {
    triggerStageShake();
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
      vibrate(75);
      showEventBanner(game.lastEvent.text, "err");
      triggerStageShake();
    } else if (game.lastEvent.type === "swap") {
      playTapCue();
      showEventBanner(game.lastEvent.text, "warn");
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

  const newTurnKey = `${game.turnIdx}_${curDrawerId}_${game.phase}`;
  if (newTurnKey !== lastTurnKey) {
    lastTurnKey = newTurnKey;
    if (game.phase === "draw" && isMyTurnToDraw()) {
      playTurnCue();
      vibrate(45);
    }
  }
  if (game.phase === "draw") {
    maybeAutoEnterDrawFs();
  }
}

function maybeAutoEnterDrawFs() {
  if (!game || game.phase !== "draw") return;
  if (game.medium !== "canvas" && game.medium !== "mixed") return;
  if (window.innerWidth > 900) return;
  const drawer = getCurrentDrawer();
  const key = `${game.turnIdx}_${drawer ? drawer.id : ""}_${game.pendingSteps || 0}`;
  if (key === lastAutoFsKey) return;
  lastAutoFsKey = key;
  enterDrawFs();
}

function triggerStageShake() {
  const stage = document.getElementById("drawStage");
  if (!stage) return;
  stage.classList.remove("sabotage-hit");
  void stage.offsetWidth;
  stage.classList.add("sabotage-hit");
  setTimeout(() => stage.classList.remove("sabotage-hit"), 450);
}

function applyRemoteTick(msg) {
  if (typeof msg.duelTimeLeft === "number" && duel && duel.phase === "draw") {
    duel.timeLeft = Math.max(0, msg.duelTimeLeft);
    if (duel.timeLeft <= 5 && duel.timeLeft > 0) playTickCue();
    if (typeof updateDuelTimerBadge === "function") updateDuelTimerBadge();
    if (msg.duelCollect) {
      const amPlayer = Array.isArray(duel.players) && duel.players.some((p) => p.id === myClientId);
      if (amPlayer && !isTvMode && !duel.submittedIds.includes(myClientId) && typeof submitMyDuelDrawing === "function") {
        submitMyDuelDrawing(true);
      }
    }
    return;
  }
  if (!game || game.phase !== "draw") return;
  if (typeof msg.timeLeft === "number") {
    game.timeLeft = msg.timeLeft;
    if (game.timeLeft <= 5 && game.timeLeft > 0) playTickCue();
  }
  if (typeof msg.relayLeft === "number") game.relayLeft = msg.relayLeft;
  if (game.sabotage && typeof msg.sabotageRemaining === "number") {
    game.sabotage.remainingSec = msg.sabotageRemaining;
  }
  if (msg.buzzerLockoutSec && typeof msg.buzzerLockoutSec === "object") {
    game.buzzerLockoutSec = msg.buzzerLockoutSec;
  }
  if (typeof msg.buzzerTimeLeft === "number" && game.buzzer) {
    game.buzzer.timeLeft = Math.max(0, msg.buzzerTimeLeft);
    if (game.buzzer.timeLeft <= 3 && game.buzzer.timeLeft > 0) playTickCue();
  }
  updateTimerBadges();
}

function updateTimerBadges() {
  if (!game) return;
  const t = Math.max(0, game.timeLeft);
  const timerBadge = document.getElementById("timerBadge");
  const fsTimer = document.getElementById("fsTimer");
  const offlineTimer = document.getElementById("offlineMediumTimer");
  const isUrgent = t <= 10;

  if (timerBadge) {
    timerBadge.textContent = `${t}s`;
    timerBadge.className = isUrgent ? "badge err" : "badge warn";
  }
  if (fsTimer) {
    fsTimer.textContent = `${t}s`;
    fsTimer.className = isUrgent ? "badge err" : "badge warn";
  }
  if (offlineTimer) {
    offlineTimer.textContent = `${t}s`;
    offlineTimer.classList.toggle("urgent", isUrgent);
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

  if (game.phase === "draw" && game.buzzer) {
    const maxSec = Math.max(1, Number(game.buzzer.maxSec) || Number(game.buzzerAnswerSec) || 8);
    const left = Math.max(0, Number(game.buzzer.timeLeft ?? maxSec));
    const badgeEl = document.getElementById("buzzerCountdownBadge");
    if (badgeEl) {
      badgeEl.textContent = `${left}s`;
      badgeEl.className = left <= 3 ? "badge err" : "badge warn";
    }
    const fillEl = document.getElementById("buzzerProgressFill");
    if (fillEl) {
      fillEl.style.width = `${Math.max(0, Math.min(100, Math.round((left / maxSec) * 100)))}%`;
      fillEl.classList.toggle("is-urgent", left <= 3);
    }
  }

  // Dynamic ¡Yo la sé! lockout button countdown (zero clock skew!)
  if (game.phase === "draw" && !game.buzzer && canMyClientBuzzNow()) {
    const btnBuzz = document.getElementById("btnBuzzer");
    const myTeam = Math.max(0, getMyTeamIdx());
    const lockSec = (game.buzzerLockoutSec && game.buzzerLockoutSec[myTeam]) || 0;
    if (btnBuzz) {
      btnBuzz.disabled = lockSec > 0;
      btnBuzz.textContent = lockSec > 0 ? `Bloqueado (${lockSec}s)` : "¡Yo la sé!";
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
  const secretWord = getBoardSecretWord();

  document.body.classList.toggle("game-drawing", game.phase === "draw");

  document.getElementById("modeActiveBadge").textContent =
    (MODE_NAMES[game.variant] || "Clásico") + (game.isIndividual ? " · Individual" : "");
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
  const atStart = game.teams.map((t, idx) => ({ t, idx })).filter((x) => x.t.pos === 0);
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
        arrow = isRowEnd ? "↓" : (reversed ? "←" : "→");
      }
      ordered.push({ tile, arrow });
    });
  }

  const SPECIAL_ICONS = {
    all: `<svg class="tile-ic" viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
    flash: `<svg class="tile-ic" viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2"/><path d="M9 2h6"/></svg>`,
    challenge: `<svg class="tile-ic" viewBox="0 0 24 24"><path d="M12 2l2.9 6.3 6.9.8-5.1 4.8 1.4 6.8L12 17.3 5.9 20.7l1.4-6.8-5.1-4.8 6.9-.8z"/></svg>`,
    steal: `<svg class="tile-ic" viewBox="0 0 24 24"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`,
    goal: `<svg class="tile-ic" viewBox="0 0 24 24"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`
  };

  document.getElementById("boardGrid").innerHTML = ordered.map(({ tile: t, arrow }) => {
    const cls = t.special ? `tile special-${t.special}` : "tile";
    const toks = game.teams.map((tm, idx) => {
      if (tm.pos !== t.num) return "";
      return `<span class="token token-pop ${idx === game.turnIdx ? "active-turn" : ""}" style="background:${tm.color}" title="${escapeHtml(tm.name)}">${escapeHtml(tm.name.charAt(0).toUpperCase())}</span>`;
    }).join("");
    const meta = t.special ? SPECIAL_META[t.special] : null;
    const spIc = t.special ? (SPECIAL_ICONS[t.special] || "") : "";
    return `<div class="${cls}">
      <div class="tile-head">
        <span class="tile-num">${t.num}</span>
        ${meta ? `<span class="tile-tag">${spIc}${meta.label}</span>` : (arrow ? `<span class="tile-arrow">${arrow}</span>` : "")}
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

  // Turn summary overlay
  const sumCard = document.getElementById("turnSummaryOverlay");
  if (sumCard) {
    if (game.phase === "summary" && game.turnSummary) {
      const s = game.turnSummary;
      sumCard.classList.add("open");
      document.getElementById("sumBadge").textContent = s.guessed ? "¡Acertada!" : "Turno terminado";
      document.getElementById("sumBadge").className = "badge " + (s.guessed ? "ok" : "warn");
      document.getElementById("sumWord").textContent = s.word || "---";
      document.getElementById("sumDelta").textContent = s.detail || "";
      const sumImg = document.getElementById("sumImg");
      if (sumImg) {
        if (s.img) {
          sumImg.src = s.img;
          sumImg.style.display = "block";
        } else {
          sumImg.style.display = "none";
        }
      }
      const nextBtn = document.getElementById("btnSummaryNext");
      if (nextBtn) nextBtn.style.display = (!lanMode || isLanHost) ? "inline-flex" : "none";
    } else {
      sumCard.classList.remove("open");
    }
  }

  // Toggle panels
  const isDraw = game.phase === "draw";
  if (!isDraw || !canDraw || holdWordLastRev !== (game.wordRevision || 0)) {
    hideHoldWordPeek();
  }
  document.getElementById("turnPanel").style.display = (isDraw || game.phase === "summary") ? "none" : "flex";
  document.getElementById("drawStage").style.display = isDraw ? "flex" : "none";
  document.getElementById("diceArea").style.display = game.phase === "dice" ? "flex" : "none";
  document.getElementById("auctionArea").style.display = game.phase === "auction" ? "flex" : "none";
  document.getElementById("spyArea").style.display = game.phase === "spy" ? "flex" : "none";
  document.getElementById("wordReadyArea").style.display = game.phase === "ready" ? "flex" : "none";

  renderDiceVisual(game.diceDisplay, !!game.diceRolling);

  if (game.phase === "dice") {
    document.getElementById("phaseTitle").textContent = (drawer && drawer.name !== team.name)
      ? `Turno de ${drawer.name} (${team.name})`
      : `Turno de ${team.name}`;
    document.getElementById("phaseDesc").textContent = canRoll
      ? "Lanza el dado para definir el avance de esta ronda."
      : `Esperando a que ${drawerName} lance el dado...`;
    const isPhys = game.diceType === "physical";
    document.getElementById("virtualDiceBtns").style.display = (canRoll && !isPhys) ? "flex" : "none";
    document.getElementById("physicalDiceBtns").style.display = (canRoll && isPhys) ? "flex" : "none";
    document.querySelectorAll("#virtualDiceBtns button, #physicalDiceBtns button").forEach((b) => {
      b.disabled = !canRoll || !!game.diceRolling || !!game.diceLocked;
    });
  } else if (game.phase === "auction") {
    document.getElementById("phaseTitle").textContent = "Subasta de Trazos";
    document.getElementById("phaseDesc").textContent = game.isIndividual
      ? `Quien adivine gana +${game.pendingSteps * 2} y el dibujante +${game.pendingSteps} si aciertan dentro del límite.`
      : `Gana +${game.pendingSteps * 2} casillas si adivinan dentro del límite.`;
    const bidTeam = game.teams[game.auctionTeamIdx];
    document.getElementById("auctionBidBadge").textContent = game.auctionHasBid
      ? `Mejor puja: ${game.auctionBid} trazos (${bidTeam.name})`
      : `Puja inicial: ${game.auctionBid} trazos`;
    const myTeam = getMyTeamIdx();
    document.getElementById("auctionTeamBtns").innerHTML = game.teams.map((t, idx) => {
      const isLastBidder = game.auctionHasBid && game.auctionTeamIdx === idx;
      const canBidThis = !isTvMode && (!lanMode || isLanHost || myTeam === idx);
      const disabled = game.auctionBid <= 1 || isLastBidder || !canBidThis;
      return `<button type="button" class="btn btn-sm" style="background:${t.color}16;color:${t.color};border-color:${t.color};box-shadow:0 2px 0 ${t.color}"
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
        if (game.isIndividual && game.specialActive === "all") {
          spCallout.textContent = "TODOS: ¡Todos compiten! +1 casilla extra al primero que adivine.";
        } else if (game.isIndividual && game.specialActive === "steal") {
          spCallout.textContent = "ROBO: Quien adivine avanza y le quita 1 casilla al líder rival.";
        } else {
          spCallout.textContent = `${spMeta.label}: ${spMeta.desc}`;
        }
      } else {
        spCallout.style.display = "none";
      }
    }
    document.getElementById("spyHint").textContent = canDraw
      ? "Es tu turno de dibujar. Toca el botón para ver tu palabra en secreto."
      : `Esperando a que ${drawerName} mire su palabra en su teléfono...`;
    document.getElementById("btnRevealWord").style.display = canDraw ? "inline-flex" : "none";
  } else if (game.phase === "ready") {
    const hintMeta = getPublicWordHintMeta(game.currentWord);
    const lettersLbl = formatLetterCountLabel(hintMeta);
    document.getElementById("phaseTitle").textContent = canDraw ? "Tu palabra secreta" : `${drawerName} está memorizando...`;
    document.getElementById("phaseDesc").textContent = canDraw
      ? "Memorízala antes de iniciar el reloj."
      : "Prepárate para adivinar en cuanto empiece el dibujo.";
    document.getElementById("catBadge").textContent = game.currentWord ? game.currentWord.cat : "Categoría";
    const readyLettersEl = document.getElementById("readyLettersBadge");
    if (readyLettersEl) {
      readyLettersEl.textContent = lettersLbl;
      readyLettersEl.style.display = lettersLbl ? "inline-flex" : "none";
    }
    const wordDisplayEl = document.getElementById("wordDisplay");
    if (canDraw && secretWord) {
      wordDisplayEl.textContent = secretWord;
      wordDisplayEl.removeAttribute("aria-label");
    } else {
      wordDisplayEl.innerHTML = hintMeta.letterCount ? renderWordMaskHtml(hintMeta) : "";
      wordDisplayEl.setAttribute("aria-label", lettersLbl || "Palabra oculta");
    }
    document.getElementById("btnWildSwap").style.display = canDraw ? "inline-flex" : "none";
    document.getElementById("btnWildSwap").disabled = !team.wildcards.swap || !canDraw;
    document.getElementById("btnStartDrawing").style.display = canDraw ? "inline-flex" : "none";
  } else if (game.phase === "draw") {
    const hintMeta = getPublicWordHintMeta(game.currentWord);
    const lettersLbl = formatLetterCountLabel(hintMeta);
    const hintBar = document.getElementById("drawHintBar");
    if (hintBar) {
      if (game.currentWord) {
        hintBar.style.display = "flex";
        hintBar.setAttribute("data-letter-count", String(hintMeta.letterCount || 0));
        const dCat = document.getElementById("drawCatBadge");
        if (dCat) dCat.textContent = game.currentWord.cat || "Categoría";
        const dMask = document.getElementById("drawWordMask");
        if (dMask) dMask.innerHTML = renderWordMaskHtml(hintMeta);
        const dLen = document.getElementById("drawLettersBadge");
        if (dLen) {
          dLen.textContent = lettersLbl || "";
          dLen.style.display = lettersLbl ? "inline-flex" : "none";
        }
      } else {
        hintBar.style.display = "none";
      }
    }

    const showCanvas = game.medium === "canvas" || game.medium === "mixed";
    document.getElementById("canvasWrap").style.display = showCanvas ? "block" : "none";
    const offCard = document.getElementById("offlineMediumCard");
    if (offCard) {
      offCard.style.display = showCanvas ? "none" : "flex";
      if (!showCanvas) {
        document.getElementById("offlineMediumTitle").textContent =
          game.medium === "paper" ? "Dibuja en papel y lápiz" : "Dibuja en tu pizarra física";
        document.getElementById("offlineMediumCat").textContent = game.currentWord ? game.currentWord.cat : "Categoría";
      }
    }

    const showTools = showCanvas && canDraw;
    document.getElementById("drawToolsRow").style.display = showTools ? "flex" : "none";
    const holdBtn = document.getElementById("holdWordBtn");
    if (holdBtn) {
      holdBtn.style.display = canDraw ? "inline-flex" : "none";
      holdBtn.textContent = holdWordVisible
        ? (holdWordPinnedByTap ? "Ocultar" : "Viendo...")
        : "Ver palabra";
    }
    document.getElementById("btnDrawFs").style.display = showCanvas ? "inline-flex" : "none";
    syncFsButtonLabel();

    document.getElementById("btnWildTime").style.display = canDraw ? "inline-flex" : "none";
    document.getElementById("btnWildTime").disabled = !team.wildcards.time || !canDraw;

    const btnSwapDraw = document.getElementById("btnWildSwapDraw");
    if (btnSwapDraw) {
      const canSwapNow = canDraw && !!(team.wildcards && team.wildcards.swap);
      btnSwapDraw.style.display = canSwapNow ? "inline-flex" : "none";
      btnSwapDraw.disabled = !canSwapNow || !!game.buzzer;
    }

    const canJudge = canDraw;
    const btnGuessed = document.getElementById("btnGuessed");
    const btnMissed = document.getElementById("btnMissed");
    btnGuessed.style.display = canJudge ? "inline-flex" : "none";
    btnMissed.style.display = canJudge ? "inline-flex" : "none";
    btnGuessed.textContent = game.isIndividual ? (game.teams.length > 2 ? "¿Quién adivinó?" : "Adivinó") : "Adivinaron";
    btnMissed.textContent = game.isIndividual ? "Nadie adivinó" : "Fallaron";

    if (typeof syncUndoRedoUI === "function") syncUndoRedoUI();

    const wrap = document.getElementById("canvasWrap");
    if (game.variant === "blind" && canDraw && !blindPeek) wrap.classList.add("blind-active");
    else wrap.classList.remove("blind-active");
    document.getElementById("btnBlindReveal").style.display = (game.variant === "blind" && !lanMode) ? "inline-flex" : "none";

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
    const canSabotage = showCanvas && !isTvMode && !game.sabotage && (
      !lanMode
        ? team.wildcards.sabotage
        : (myTeam >= 0 && myTeam !== game.turnIdx && game.teams[myTeam] && game.teams[myTeam].wildcards.sabotage)
    );
    document.getElementById("btnSabotageLive").style.display = canSabotage ? "inline-flex" : "none";

    const dock = document.getElementById("drawDock") || document.querySelector(".draw-dock");
    if (dock) {
      const anyActionVisible = Array.from(document.querySelectorAll("#drawActionRow button")).some(
        (b) => b.style.display !== "none"
      );
      dock.classList.toggle("is-empty", !showTools && !anyActionVisible);
    }

    const isAllPlay = game.specialActive === "all";
    const canBuzzNow = canMyClientBuzzNow();
    const showBuzzWait = isAllPlay && !game.buzzer && canDraw;
    document.getElementById("buzzerBox").style.display = (isAllPlay || !!game.buzzer || canBuzzNow) ? "flex" : "none";
    const waitBadge = document.getElementById("buzzerWaitBadge");
    if (waitBadge) waitBadge.style.display = showBuzzWait ? "inline-flex" : "none";
    const btnBuzz = document.getElementById("btnBuzzer");
    if (game.buzzer) {
      btnBuzz.style.display = "none";
      document.getElementById("buzzerResult").style.display = "flex";
      const tmName = game.teams[game.buzzer.teamIdx]?.name || "";
      const labelTeam = (!game.isIndividual && tmName && tmName !== game.buzzer.playerName) ? ` (${tmName})` : "";
      document.getElementById("buzzerWinnerText").textContent =
        `${game.buzzer.playerName}${labelTeam} tocó ¡Yo la sé!`;
      document.getElementById("buzzerJudgeBtns").style.display = canJudge ? "flex" : "none";

      const isMyClaim = lanMode && !isTvMode && Boolean(game.buzzer.clientId) && game.buzzer.clientId === myClientId;
      const ansRow = document.getElementById("buzzerAnswerRow");
      const otherWait = document.getElementById("buzzerOtherWait");
      if (ansRow) {
        ansRow.style.display = isMyClaim ? "flex" : "none";
        if (isMyClaim) {
          const buzzKey = `${game.buzzer.clientId}_${game.buzzer.claimId || game.buzzer.maxSec || 8}`;
          if (lastFocusedBuzzerKey !== buzzKey) {
            lastFocusedBuzzerKey = buzzKey;
            const inp = document.getElementById("buzzerAnswerInput");
            if (inp) {
              inp.value = "";
              setTimeout(() => { try { inp.focus(); } catch (_) {} }, 60);
            }
          }
        }
      }
      if (otherWait) {
        const showWait = !isMyClaim && !canJudge;
        otherWait.style.display = showWait ? "block" : "none";
        if (showWait) {
          otherWait.textContent = `Esperando respuesta de ${game.buzzer.playerName}...`;
        }
      }
    } else {
      lastFocusedBuzzerKey = "";
      btnBuzz.style.display = canBuzzNow ? "block" : "none";
      document.getElementById("buzzerResult").style.display = "none";
      const ansRow = document.getElementById("buzzerAnswerRow");
      if (ansRow) ansRow.style.display = "none";
      const otherWait = document.getElementById("buzzerOtherWait");
      if (otherWait) otherWait.style.display = "none";
    }

    const guessBox = document.getElementById("guessChatBox");
    if (guessBox) {
      guessBox.style.display = lanMode ? "flex" : "none";
      const inputRow = document.getElementById("guessInputRow");
      if (inputRow) inputRow.style.display = (!game.buzzer && canMyClientGuessNow()) ? "flex" : "none";
      if (lanMode) renderGuessChat();
    }

    if (showCanvas) resizeCanvas(false);
  }

  updateTimerBadges();
}

function renderDiceVisual(val, rolling) {
  const diceBox = document.getElementById("diceBox");
  const scene = document.getElementById("diceScene");
  if (!diceBox) return;
  const s = String(val ?? "?");
  const validFace = /^[1-6]$/.test(s) ? s : "?";
  diceBox.setAttribute("data-face", validFace);
  diceBox.setAttribute("aria-label", rolling ? "Lanzando dado..." : (validFace === "?" ? "Dado listo" : `Dado: ${validFace}`));
  diceBox.classList.toggle("rolling", Boolean(rolling));
  if (scene) scene.classList.toggle("is-rolling", Boolean(rolling));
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
  playDiceCue();
  vibrate(20);
  renderGame();
  syncGameState();

  setTimeout(() => {
    if (!game || game.phase !== "dice") return;
    const val = Math.floor(Math.random() * max) + 1;
    game.diceRolling = false;
    game.diceDisplay = String(val);
    const box = document.getElementById("diceBox");
    if (box) {
      box.classList.remove("landed");
      void box.offsetWidth;
      box.classList.add("landed");
    }
    beep(680, 0.1);
    vibrate(35);
    game.diceLocked = true;
    renderGame();
    document.querySelectorAll("#virtualDiceBtns button, #physicalDiceBtns button").forEach((b) => { b.disabled = true; });
    syncGameState();

    setTimeout(() => {
      if (!game || game.phase !== "dice") return;
      game.diceLocked = false;
      applyDiceHost(val);
    }, 550);
  }, 650);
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

  const picked = game.specialActive === "challenge" ? pickWord("Difícil") : pickWord();
  hostBoardWord = picked.word;
  game.currentWord = { cat: picked.cat, word: picked.word, ...buildWordHintMeta(picked.word) };
  game.wordRevision = 0;
  game.strokeLimit = 0;
  game.strokesUsed = 0;
  game.sabotage = null;
  game.buzzer = null;
  game.buzzerLockoutSec = {};
  game.turnSummary = null;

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
  syncGameState({ clearSecrets: true });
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

  game.auctionRunnerUpIdx = game.auctionHasBid ? game.auctionTeamIdx : ((teamIdx + 1) % game.teams.length);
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
  sendActiveBoardSecretIfMatch();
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
  if (type === "swap") {
    if (game.phase !== "ready" && game.phase !== "draw") return;
    if (game.phase === "draw" && game.buzzer) {
      toast("Espera a que respondan antes de saltar la palabra", "warn");
      return;
    }
    team.wildcards.swap = false;
    vibrate(25);
    let picked = game.specialActive === "challenge" ? pickWord("Difícil") : pickWord();
    for (let i = 0; i < 3 && picked.word === hostBoardWord; i++) {
      picked = game.specialActive === "challenge" ? pickWord("Difícil") : pickWord();
    }
    hostBoardWord = picked.word;
    game.currentWord = { cat: picked.cat, word: picked.word, ...buildWordHintMeta(picked.word) };
    game.wordRevision = (game.wordRevision || 0) + 1;

    if (game.phase === "draw") {
      forceFinishActiveStroke();
      clearCanvas(false);
      clearGuessChat();
      hideHoldWordPeek();
      if (typeof closeWhoGuessedModal === "function") closeWhoGuessedModal();
      game.strokesUsed = 0;
      game.turnStartTime = game.timeLeft;
      if (game.sabotage && game.sabotage.kind === "onestroke") {
        game.sabotage.strokeDone = false;
      }
      const drawer = getCurrentDrawer();
      const evText = `${drawer ? drawer.name : team.name} saltó la palabra (comodín)`;
      game.lastEvent = { id: Date.now(), type: "swap", text: evText };
      showEventBanner(evText, "warn");
      // Sync state clearing server secrets BEFORE sending the new drawer-only secret!
      syncGameState({ clearDrawHistory: true, clearSecrets: true });
      sendActiveBoardSecretIfMatch();
      renderGame();
      if (isMyTurnToDraw()) {
        lastAnnouncedBoardSecret = hostBoardWord;
        toast(lanMode ? `Nueva palabra: ${hostBoardWord}` : "Palabra cambiada · Toca 'Ver palabra'", "ok");
        flashHoldWordHint();
      }
      return;
    }

    toast("Palabra cambiada", "ok");
    syncGameState({ clearSecrets: true });
    sendActiveBoardSecretIfMatch();
    renderGame();
    return;
  }

  if (type === "time") {
    if (game.phase !== "draw") return;
    team.wildcards.time = false;
    vibrate(25);
    game.timeLeft += 15;
    game.turnStartTime = (game.turnStartTime || game.baseTime || 60) + 15;
    toast("+15 segundos", "ok");
    renderGame();
    syncGameState();
  }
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
  game.turnStartTime = game.timeLeft;
  clearGuessChat();
  clearCanvas(false);
  sendActiveBoardSecretIfMatch();
  renderGame();
  maybeAutoEnterDrawFs();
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
  if (lanMode && !isLanHost) sendAction("stroke_done");
  else if (isLanHost) syncGameState();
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
  btn.textContent = document.body.classList.contains("mobile-draw-fs") ? "Minimizar" : "Pantalla completa";
}

let holdWordDownAt = 0;
let holdWordTimer = null;
let holdWordVisible = false;
let holdWordPinnedByTap = false;
let holdWordLastRev = 0;

function hideHoldWordPeek() {
  if (holdWordTimer) {
    clearTimeout(holdWordTimer);
    holdWordTimer = null;
  }
  holdWordVisible = false;
  holdWordPinnedByTap = false;
  holdWordDownAt = 0;
  const peek = document.getElementById("holdWordPeek");
  if (peek) {
    peek.classList.remove("visible");
    peek.setAttribute("aria-hidden", "true");
  }
  const peekText = document.getElementById("holdWordPeekText");
  if (peekText) peekText.textContent = "";
  const peekCat = document.getElementById("holdWordPeekCat");
  if (peekCat) peekCat.textContent = "";
  const btn = document.getElementById("holdWordBtn");
  if (btn) {
    btn.classList.remove("is-peeking");
    btn.textContent = "Ver palabra";
  }
}

function showHoldWord(show, ev) {
  if (!show) {
    if (ev && ev.type === "pointerleave" && holdWordPinnedByTap) return;
    if (
      ev &&
      ev.type === "pointerup" &&
      holdWordVisible &&
      holdWordDownAt > 0 &&
      (Date.now() - holdWordDownAt) < 300
    ) {
      holdWordPinnedByTap = true;
      holdWordDownAt = 0;
      const btn = document.getElementById("holdWordBtn");
      if (btn) btn.textContent = "Ocultar";
      if (holdWordTimer) clearTimeout(holdWordTimer);
      holdWordTimer = setTimeout(hideHoldWordPeek, 2600);
      return;
    }
    hideHoldWordPeek();
    return;
  }

  if (!game || !isMyTurnToDraw()) {
    hideHoldWordPeek();
    return;
  }
  if (holdWordPinnedByTap) {
    hideHoldWordPeek();
    return;
  }
  const w = getBoardSecretWord();
  if (!w) return;
  if (holdWordTimer) {
    clearTimeout(holdWordTimer);
    holdWordTimer = null;
  }
  holdWordDownAt = Date.now();
  holdWordVisible = true;
  holdWordPinnedByTap = false;
  holdWordLastRev = game.wordRevision || 0;

  const peekText = document.getElementById("holdWordPeekText");
  if (peekText) peekText.textContent = w;
  const peekCat = document.getElementById("holdWordPeekCat");
  if (peekCat) peekCat.textContent = (game.currentWord && game.currentWord.cat) ? game.currentWord.cat : "";
  const peek = document.getElementById("holdWordPeek");
  if (peek) {
    peek.classList.add("visible");
    peek.setAttribute("aria-hidden", "false");
  }
  const btn = document.getElementById("holdWordBtn");
  if (btn) {
    btn.classList.add("is-peeking");
    btn.textContent = "Viendo...";
  }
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
    if (game.buzzer) {
      const maxSec = Math.max(1, Number(game.buzzer.maxSec) || Number(game.buzzerAnswerSec) || 8);
      game.buzzer.timeLeft = Math.max(0, Number(game.buzzer.timeLeft ?? maxSec) - 1);
      if (game.buzzer.timeLeft <= 3 && game.buzzer.timeLeft > 0) playTickCue();
      if (game.buzzer.timeLeft <= 0) {
        const who = game.buzzer.playerName || "Jugador";
        failBuzzerAndResumeHost(game.buzzer.teamIdx, `${who} no respondió a tiempo · ¡Sigue el dibujo!`);
        return;
      }
      updateTimerBadges();
      if (lanMode && isLanHost) {
        broadcastTick({
          timeLeft: game.timeLeft,
          relayLeft: game.relayLeft,
          sabotageRemaining: game.sabotage ? game.sabotage.remainingSec : null,
          buzzerLockoutSec: game.buzzerLockoutSec || {},
          buzzerTimeLeft: game.buzzer.timeLeft
        });
      }
      return;
    }

    game.timeLeft = Math.max(0, game.timeLeft - 1);
    let needFullSync = false;

    // Decrement buzzer lockouts (zero clock skew!)
    if (game.buzzerLockoutSec) {
      Object.keys(game.buzzerLockoutSec).forEach((k) => {
        if (game.buzzerLockoutSec[k] > 0) {
          game.buzzerLockoutSec[k] = Math.max(0, game.buzzerLockoutSec[k] - 1);
          if (game.buzzerLockoutSec[k] === 0) delete game.buzzerLockoutSec[k];
        }
      });
    }

    if (game.sabotage && game.sabotage.kind !== "onestroke") {
      game.sabotage.remainingSec = Math.max(0, (game.sabotage.remainingSec || 0) - 1);
      if (game.sabotage.remainingSec <= 0) {
        game.sabotage = null;
        needFullSync = true;
        toast("Sabotaje finalizado");
      }
    }

    // Relevos 10s works cleanly in BOTH LAN AND Local single-phone mode!
    if (game.variant === "relay" && game.timeLeft > 0) {
      game.relayLeft = Math.max(0, (game.relayLeft ?? 10) - 1);
      if (game.relayLeft <= 0) {
        game.relayLeft = 10;
        const team = game.teams[game.turnIdx];
        let msg = "¡RELEVO! Pasa el teléfono";
        if (team && team.members && team.members.length > 1) {
          forceFinishActiveStroke();
          rotateToNextOnlineDrawer(team);
          maybeAutoEnterDrawFs();
          const nextDrawer = getCurrentDrawer();
          msg = `¡RELEVO! Ahora dibuja ${nextDrawer ? nextDrawer.name : team.name}`;
          sendActiveBoardSecretIfMatch();
        }
        game.lastEvent = { id: Date.now(), type: "relay", text: msg };
        playRelayCue();
        vibrate(65);
        showEventBanner(msg, "warn");
        needFullSync = true;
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
        sabotageRemaining: game.sabotage ? game.sabotage.remainingSec : null,
        buzzerLockoutSec: game.buzzerLockoutSec || {}
      });
    }

    if (game.timeLeft <= 5 && game.timeLeft > 0) playTickCue();
    if (game.timeLeft <= 0) {
      clearInterval(timerInt);
      timerInt = null;
      beep(240, 0.3, "triangle", 0.11);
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
    sendActiveBoardSecretIfMatch();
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
  if (game && game.medium !== "canvas" && game.medium !== "mixed") {
    toast("Los sabotajes de lienzo aplican solo al modo virtual", "warn");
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
  triggerStageShake();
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
  if (game.sabotage.kind === "inverted" && canDraw) wrap.classList.add("inverted");
}

/* ===================== ¡YO LA SÉ! (TIMED CLAIM + 1v1 / GUESSERS) ===================== */
let lastFocusedBuzzerKey = "";

function pressBuzzer() {
  if (!canMyClientBuzzNow()) return;
  const myTeam = Math.max(0, getMyTeamIdx());
  if ((game.buzzerLockoutSec && game.buzzerLockoutSec[myTeam]) > 0) return;

  beep(980, 0.14);
  vibrate(50);
  if (lanMode && !isLanHost) sendAction("buzzer_press");
  else handleBuzzerHost(myTeam, getMyName(), myClientId);
}

function handleBuzzerHost(teamIdx, playerName, clientId = "") {
  if (!game || game.buzzer) return;
  if ((game.buzzerLockoutSec && game.buzzerLockoutSec[teamIdx]) > 0) return;
  const maxSec = Math.max(4, Math.min(15, Number(game.buzzerAnswerSec) || 8));
  game.buzzer = {
    teamIdx,
    playerName,
    clientId: clientId || "",
    claimId: Date.now(),
    timeLeft: maxSec,
    maxSec
  };
  game.lastEvent = { id: Date.now(), type: "buzzer", text: `${playerName} tocó ¡Yo la sé! (${maxSec}s)` };
  renderGame();
  syncGameState();
}

function failBuzzerAndResumeHost(failedTeam, reasonText) {
  if (!game) return;
  if (!game.buzzerLockoutSec) game.buzzerLockoutSec = {};
  if (typeof failedTeam === "number" && failedTeam >= 0) {
    game.buzzerLockoutSec[failedTeam] = 4;
  }
  game.buzzer = null;
  game.lastEvent = { id: Date.now(), type: "buzzer", text: reasonText };
  beep(300, 0.14, "sawtooth", 0.08);
  showEventBanner(reasonText, "warn");
  toast(reasonText, "warn");
  renderGame();
  syncGameState();
}

function resolveBuzzer(correct) {
  if (lanMode && !isMyTurnToDraw()) return;
  if (lanMode && !isLanHost) {
    sendAction("buzzer_resolve", { correct });
    return;
  }
  resolveBuzzerHost(correct);
}

function resolveBuzzerHost(correct) {
  if (!game || !game.buzzer) return;
  if (correct) {
    const playerName = game.buzzer.playerName;
    const buzzerTeamIdx = game.buzzer.teamIdx;
    game.buzzer = null;
    finishTurnHost(true, playerName, buzzerTeamIdx);
  } else {
    const failedTeam = game.buzzer.teamIdx;
    const who = game.buzzer.playerName || "Jugador";
    failBuzzerAndResumeHost(failedTeam, `${who} falló · ¡Sigue el dibujo! (bloqueo 4s)`);
  }
}

function submitBuzzerAnswer() {
  if (!game || game.phase !== "draw" || !game.buzzer) return;
  const inp = document.getElementById("buzzerAnswerInput");
  const raw = (inp ? inp.value : "").trim().slice(0, 40);
  if (!raw) return;
  if (inp) inp.value = "";
  if (isLanHost) {
    handleGuessChatHost(myClientId, raw);
  } else {
    sendAction("guess_chat", { text: raw });
  }
}

/* ===================== QUICK-GUESS AUTO-MATCH CHAT & SPANISH FUZZY MATCHER ===================== */
let guessChatLog = [];

function clearGuessChat() {
  guessChatLog = [];
  renderGuessChat();
}

function normalizeGuessText(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshteinDist(a, b) {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (Math.abs(al - bl) > 3) return 99;
  if (!al) return bl;
  if (!bl) return al;
  let prev = Array.from({ length: bl + 1 }, (_, j) => j);
  for (let i = 1; i <= al; i++) {
    const cur = [i];
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[bl];
}

function stripLeadingSpanishArticle(normStr) {
  const s = String(normStr || "").trim();
  const stripped = s.replace(/^(?:el|la|los|las|un|una|unos|unas)\s+/, "");
  return stripped.length >= 2 ? stripped : s;
}

function spanishPhoneticKey(normStr) {
  return String(normStr || "")
    .replace(/ch/g, "\u0001")
    .replace(/h/g, "")
    .replace(/\u0001/g, "ch")
    .replace(/v/g, "b")
    .replace(/z/g, "s")
    .replace(/c(?=[ei])/g, "s")
    .replace(/ll/g, "y")
    .replace(/g(?=[ei])/g, "j")
    .replace(/gu(?=[ei])/g, "g")
    .replace(/qu(?=[ei])/g, "k")
    .replace(/c/g, "k")
    .replace(/w/g, "u")
    .replace(/n(?=[bp])/g, "m")
    .replace(/([a-z0-9])\1+/g, "$1");
}

function spanishStemWord(word) {
  const p = spanishPhoneticKey(word);
  const forms = new Set([p]);
  if (p.length >= 5 && p.endsWith("ses")) {
    forms.add(p.slice(0, -2));
  } else if (p.length >= 5 && p.endsWith("es")) {
    forms.add(p.slice(0, -2));
    forms.add(p.slice(0, -1));
  }
  if (p.length >= 4 && p.endsWith("s")) {
    forms.add(p.slice(0, -1));
  }
  if (p.length >= 5 && p.endsWith("ora")) {
    forms.add(p.slice(0, -1));
  }
  if (p.length >= 5 && (p.endsWith("a") || p.endsWith("o"))) {
    forms.add(p.slice(0, -1) + "o");
  }
  return Array.from(forms);
}

function wordsShareSpanishStem(wA, wB) {
  const stemsA = spanishStemWord(wA);
  const stemsB = new Set(spanishStemWord(wB));
  return stemsA.some((s) => stemsB.has(s));
}

function evaluateGuessMatch(rawGuess, rawTarget, mode = "flexible") {
  const normGuess = normalizeGuessText(rawGuess);
  const normTarget = normalizeGuessText(rawTarget);
  if (!normGuess || !normTarget) return "miss";
  if (normGuess === normTarget) return "exact";

  if (mode === "strict") {
    if (normTarget.length >= 5 && levenshteinDist(normGuess, normTarget) === 1) return "close";
    return "miss";
  }

  const gCore = stripLeadingSpanishArticle(normGuess);
  const tCore = stripLeadingSpanishArticle(normTarget);
  if (gCore && gCore === tCore) return "flexible";

  const gJoin = gCore.replace(/\s+/g, "");
  const tJoin = tCore.replace(/\s+/g, "");
  if (gJoin && gJoin === tJoin) return "flexible";

  const pG = spanishPhoneticKey(gJoin);
  const pT = spanishPhoneticKey(tJoin);
  if (tJoin.length >= 4 && pG === pT) return "flexible";

  const gWords = gCore.split(" ").filter(Boolean);
  const tWords = tCore.split(" ").filter(Boolean);
  if (gWords.length === tWords.length && tWords.length > 0) {
    const allMatch = tWords.every((tw, i) => {
      const gw = gWords[i];
      if (gw === tw) return true;
      if (Math.max(gw.length, tw.length) < 4) return false;
      return wordsShareSpanishStem(gw, tw);
    });
    if (allMatch) return "flexible";
  }

  const d = Math.min(levenshteinDist(gJoin, tJoin), levenshteinDist(pG, pT));
  if (tJoin.length >= 5 && tJoin.length <= 7 && d <= 1) return "flexible";
  if (tJoin.length >= 8 && d <= 2) return "flexible";

  if (tJoin.length === 4 && d === 1) return "close";
  if (tJoin.length >= 5 && tJoin.length <= 7 && d === 2) return "close";
  if (tJoin.length >= 8 && d === 3) return "close";

  if (tWords.length >= 2) {
    const hasPart = tWords.some(
      (tw) => tw.length >= 4 && gWords.some((gw) => gw.length >= 4 && wordsShareSpanishStem(gw, tw))
    );
    if (hasPart) return "close";
  }
  return "miss";
}

function isTeamEligibleToGuess(teamIdx) {
  if (!game) return false;
  if (game.isIndividual) return teamIdx >= 0 && teamIdx < game.teams.length && teamIdx !== game.turnIdx;
  if (game.specialActive === "all") return true;
  const activeTeam = game.teams && game.teams[game.turnIdx];
  if (activeTeam && Array.isArray(activeTeam.members) && activeTeam.members.length <= 1) return true;
  return teamIdx === game.turnIdx;
}

function canMyClientGuessNow() {
  if (!lanMode || isTvMode || !game || game.phase !== "draw" || isMyTurnToDraw()) return false;
  return isTeamEligibleToGuess(getMyTeamIdx());
}

function submitGuessChat() {
  if (!canMyClientGuessNow()) return;
  const inp = document.getElementById("guessInput");
  const raw = (inp ? inp.value : "").trim().slice(0, 40);
  if (!raw) return;
  if (inp) inp.value = "";
  if (isLanHost) {
    handleGuessChatHost(myClientId, raw);
  } else {
    sendAction("guess_chat", { text: raw });
  }
}

function handleGuessChatHost(clientId, rawText) {
  if (!isLanHost || !game || game.phase !== "draw") return;
  const drawer = getCurrentDrawer();
  if (drawer && drawer.id === clientId) return;

  const isBuzzerClaim = Boolean(game.buzzer);
  if (isBuzzerClaim && game.buzzer.clientId && game.buzzer.clientId !== clientId) {
    return;
  }

  const clean = String(rawText || "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!clean) return;

  const member = lobbyPlayers.find((x) => x.id === clientId);
  const senderName = member ? member.name : (clientId === myClientId ? getMyName() : "Jugador");
  const senderTeamIdx = getTeamIdxForClient(clientId);
  if (!isTeamEligibleToGuess(senderTeamIdx)) return;

  const match = evaluateGuessMatch(clean, hostBoardWord, game.guessFlex || "flexible");
  const baseId = "g_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 5);

  if (match === "exact" || match === "flexible") {
    const hitItem = {
      id: baseId,
      sender: senderName,
      teamIdx: senderTeamIdx,
      text: match === "flexible" ? `"${clean}" → ¡Era "${hostBoardWord}"!` : `¡Acertó "${hostBoardWord}"!`,
      tag: match === "flexible" ? "¡Acertó (similar)!" : "¡Acertó!",
      kind: "hit",
      ts: Date.now()
    };
    onGuessChatMessage(hitItem);
    broadcastChat(hitItem);
    game.buzzer = null;
    finishTurnHost(true, senderName, senderTeamIdx);
    return;
  }

  if (isBuzzerClaim) {
    const failItem = {
      id: baseId,
      sender: senderName,
      teamIdx: senderTeamIdx,
      text: clean,
      tag: match === "close" ? "¡Casi! · Falló" : "Falló",
      kind: match === "close" ? "close" : "guess",
      ts: Date.now()
    };
    onGuessChatMessage(failItem);
    broadcastChat(failItem);
    failBuzzerAndResumeHost(game.buzzer.teamIdx, `${senderName} dijo "${clean}" · ¡Sigue el dibujo!`);
    return;
  }

  const isClose = match === "close";
  const item = {
    id: baseId,
    sender: senderName,
    teamIdx: senderTeamIdx,
    text: clean,
    tag: isClose ? "¡Casi!" : "",
    kind: isClose ? "close" : "guess",
    ts: Date.now()
  };
  if (isClose) beep(720, 0.08);
  onGuessChatMessage(item);
  broadcastChat(item);
}

function onGuessChatMessage(item) {
  if (!item || !item.text) return;
  if (item.id && guessChatLog.some((x) => x.id === item.id)) return;
  guessChatLog.push(item);
  if (guessChatLog.length > 24) guessChatLog = guessChatLog.slice(-24);
  if (item.kind === "hit") {
    beep(880, 0.14);
    toast(`${item.sender}: ${item.text}`, "ok");
  } else if (item.kind === "close") {
    beep(720, 0.07);
  }
  renderGuessChat();
}

function renderGuessChat() {
  const feed = document.getElementById("guessFeed");
  if (!feed) return;
  if (!guessChatLog.length) {
    feed.innerHTML = `<div class="guess-feed-empty">Sin respuestas aún · ¡Escribe tu intento!</div>`;
    return;
  }
  feed.innerHTML = guessChatLog.map((m) => {
    const cls = m.kind === "hit" ? "is-hit" : (m.kind === "close" ? "is-close" : "");
    const tag = m.tag ? `<span class="guess-pill-tag">${escapeHtml(m.tag)}</span>` : "";
    return `<div class="guess-pill ${cls}">
      <span class="guess-pill-body"><strong>${escapeHtml(m.sender)}:</strong> ${escapeHtml(m.text)}</span>
      ${tag}
    </div>`;
  }).join("");
  feed.scrollTop = feed.scrollHeight;
}

/* ===================== MUSEUM CAPTURE, SUMMARY & FINISH TURN ===================== */
function captureToMuseum(guessed, winnerNote = "") {
  try {
    if (!game || !hostBoardWord || strokes.length === 0) return null;
    const drawer = getCurrentDrawer();
    const team = game.teams[game.turnIdx];
    const dataUrl = renderStrokesToDataUrl(strokes, 480, 360);
    const startSec = Number(game.turnStartTime || game.baseTime || 60);
    const leftSec = Number(game.timeLeft || 0);
    const elapsedSec = Math.max(1, startSec - leftSec);
    const colorCount = Math.max(1, new Set(strokes.filter((s) => !s.eraser).map((s) => s.color)).size);
    const item = {
      id: "m_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 5),
      word: hostBoardWord,
      author: drawer ? drawer.name : team.name,
      teamColor: team.color,
      guessed: !!guessed,
      img: dataUrl,
      elapsedSec,
      strokeCount: strokes.length,
      colorCount,
      cat: game.currentWord ? (game.currentWord.cat || "") : "",
      sabotaged: Boolean(game.sabotage),
      guesser: winnerNote || ""
    };
    museumGallery.push(item);
    if (museumGallery.length > 12) museumGallery.shift();
    broadcastMuseumItem(item);
    return dataUrl;
  } catch (e) {
    return null;
  }
}

function mergeMuseumItem(item) {
  if (!item || !item.img) return;
  if (museumGallery.some((x) => x.id === item.id)) return;
  museumGallery.push(item);
  if (museumGallery.length > 12) museumGallery.shift();
  if (document.getElementById("scrWin").classList.contains("active")) renderMuseum();
}

function setMuseumGalleryFromSync(list) {
  if (!Array.isArray(list)) return;
  museumGallery = list.slice(-12);
}

function openWhoGuessedModal() {
  if (!game || !game.isIndividual || game.phase !== "draw") return;
  const list = document.getElementById("whoGuessedList");
  const modal = document.getElementById("whoGuessedModal");
  if (!list || !modal) return;
  list.innerHTML = game.teams.map((t, idx) => {
    if (idx === game.turnIdx) return "";
    return `<button type="button" class="btn btn-block who-guessed-btn" style="border-color:${t.color};box-shadow:0 3px 0 ${t.color}" onclick="pickIndividualGuesser(${idx})">
      <span class="avatar-chip" style="background:${t.color}">${escapeHtml(t.name.charAt(0).toUpperCase())}</span>
      <span>${escapeHtml(t.name)}</span>
    </button>`;
  }).join("");
  modal.classList.add("open");
}

function closeWhoGuessedModal() {
  const modal = document.getElementById("whoGuessedModal");
  if (modal) modal.classList.remove("open");
}

function pickIndividualGuesser(idx) {
  closeWhoGuessedModal();
  finishTurn(true, idx);
}

function finishTurn(guessed, guesserTeamIdx) {
  if (lanMode && !isMyTurnToDraw()) return;
  if (guessed && game && game.isIndividual && typeof guesserTeamIdx !== "number") {
    if (game.teams.length === 2) {
      guesserTeamIdx = 1 - game.turnIdx;
    } else {
      openWhoGuessedModal();
      return;
    }
  }
  const safeIdx = typeof guesserTeamIdx === "number" ? guesserTeamIdx : -1;
  if (lanMode && !isLanHost) {
    sendAction("finish_turn", { guessed: !!guessed, guesserTeamIdx: safeIdx });
    return;
  }
  const gName = (safeIdx >= 0 && game && game.teams[safeIdx]) ? game.teams[safeIdx].name : "";
  finishTurnHost(!!guessed, gName, safeIdx);
}

function finishTurnHost(guessed, winnerNote, guesserTeamIdx = -1) {
  if (!game || game.phase !== "draw") return;
  clearInterval(timerInt);
  timerInt = null;
  forceFinishActiveStroke();
  hideHoldWordPeek();
  exitDrawFs();
  game.buzzer = null;
  closeWhoGuessedModal();
  const art = captureToMuseum(guessed, winnerNote);

  const team = game.teams[game.turnIdx];
  let detail = game.isIndividual ? "Nadie adivinó este turno" : `${team.name} no avanzó este turno`;

  if (guessed) {
    beep(880, 0.16);
    vibrate(40);

    if (game.isIndividual) {
      const gIdx = (guesserTeamIdx >= 0 && guesserTeamIdx < game.teams.length && guesserTeamIdx !== game.turnIdx)
        ? guesserTeamIdx
        : (game.teams.length === 2 ? 1 - game.turnIdx : -1);
      if (gIdx >= 0) {
        const steps = game.pendingSteps || 1;
        let bonus = 0;
        if (game.specialActive === "flash") bonus = 1;
        else if (game.specialActive === "challenge") bonus = 2;
        else if (game.specialActive === "all") bonus = 1;
        const guesserGain = game.variant === "auction" ? (steps * 2) + bonus : (steps + bonus);
        const drawerGain = game.variant === "auction" ? steps : Math.max(1, Math.floor(guesserGain / 2));

        const guesserTeam = game.teams[gIdx];
        const drawerTeam = game.teams[game.turnIdx];
        guesserTeam.pos = Math.min(game.tiles.length, guesserTeam.pos + guesserGain);
        guesserTeam.hits++;
        drawerTeam.pos = Math.min(game.tiles.length, drawerTeam.pos + drawerGain);
        drawerTeam.hits++;
        detail = `${winnerNote || guesserTeam.name} +${guesserGain} · ${drawerTeam.name} (dibujo) +${drawerGain} casillas`;

        if (game.specialActive === "steal") {
          let victim = null;
          game.teams.forEach((other, idx) => {
            if (idx === gIdx || other.pos <= 0) return;
            if (!victim || other.pos > victim.pos) victim = other;
          });
          if (victim) {
            victim.pos = Math.max(0, victim.pos - 1);
            detail += ` · ¡ROBO -1 a ${victim.name}!`;
            game.lastEvent = { id: Date.now(), type: "steal", text: `¡ROBO! ${guesserTeam.name} le quitó 1 casilla a ${victim.name}` };
          }
        }

        if (guesserTeam.pos >= game.tiles.length) {
          triggerVictory(guesserTeam);
          return;
        }
        if (drawerTeam.pos >= game.tiles.length) {
          triggerVictory(drawerTeam);
          return;
        }
      } else {
        const mult = game.variant === "auction" ? 2 : 1;
        let bonus = 0;
        if (game.specialActive === "flash") bonus = 1;
        else if (game.specialActive === "challenge") bonus = 2;
        const totalGain = (game.pendingSteps * mult) + bonus;
        team.pos = Math.min(game.tiles.length, team.pos + totalGain);
        team.hits++;
        detail = `${team.name} +${totalGain} ${totalGain === 1 ? "casilla" : "casillas"}`;
        if (team.pos >= game.tiles.length) {
          triggerVictory(team);
          return;
        }
      }
    } else if (game.specialActive === "all" && guesserTeamIdx >= 0 && game.teams[guesserTeamIdx]) {
      const winnerTeam = game.teams[guesserTeamIdx];
      winnerTeam.pos = Math.min(game.tiles.length, winnerTeam.pos + game.pendingSteps);
      winnerTeam.hits++;
      detail = `${winnerNote || winnerTeam.name} (${winnerTeam.name}) +${game.pendingSteps} ${game.pendingSteps === 1 ? "casilla" : "casillas"}`;
      if (winnerTeam.pos >= game.tiles.length) {
        triggerVictory(winnerTeam);
        return;
      }
    } else {
      const mult = game.variant === "auction" ? 2 : 1;
      let bonus = 0;
      if (game.specialActive === "flash") bonus = 1;
      else if (game.specialActive === "challenge") bonus = 2;
      const totalGain = (game.pendingSteps * mult) + bonus;

      team.pos = Math.min(game.tiles.length, team.pos + totalGain);
      team.hits++;
      detail = `${team.name} +${totalGain} ${totalGain === 1 ? "casilla" : "casillas"}` + (winnerNote ? ` · Adivinó ${winnerNote}` : "");

      if (game.specialActive === "steal") {
        let victim = null;
        game.teams.forEach((other, idx) => {
          if (idx === game.turnIdx || other.pos <= 0) return;
          if (!victim || other.pos > victim.pos) victim = other;
        });
        if (victim) {
          victim.pos = Math.max(0, victim.pos - 1);
          detail += ` · ¡ROBO -1 a ${victim.name}!`;
          game.lastEvent = { id: Date.now(), type: "steal", text: `¡ROBO! ${team.name} le quitó 1 casilla a ${victim.name}` };
        }
      }

      if (team.pos >= game.tiles.length) {
        triggerVictory(team);
        return;
      }
    }
  } else {
    beep(280, 0.2);
    if (game.variant === "auction") {
      const rivalIdx = typeof game.auctionRunnerUpIdx === "number" && game.auctionRunnerUpIdx !== game.turnIdx
        ? game.auctionRunnerUpIdx
        : (game.turnIdx + 1) % game.teams.length;
      const rival = game.teams[rivalIdx];
      rival.pos = Math.min(game.tiles.length, rival.pos + 2);
      detail = `Subasta fallida: +2 para ${rival.name}`;
      if (rival.pos >= game.tiles.length) {
        triggerVictory(rival);
        return;
      }
    }
  }

  showTurnSummaryHost(guessed, detail, art);
}

function showTurnSummaryHost(guessed, detail, art) {
  game.phase = "summary";
  game.turnSummary = {
    guessed: !!guessed,
    word: hostBoardWord || "---",
    detail,
    img: art || null
  };
  clearTimeout(summaryTimer);
  summaryTimer = setTimeout(() => {
    proceedAfterTurnSummary();
  }, 2900);
  renderGame();
  syncGameState();
}

function proceedAfterTurnSummary() {
  if (lanMode && !isLanHost) {
    sendAction("summary_next");
    return;
  }
  if (!game || game.phase !== "summary") return;
  clearTimeout(summaryTimer);
  summaryTimer = null;
  game.turnSummary = null;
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
  game.buzzerLockoutSec = {};
  game.strokeLimit = 0;
  game.strokesUsed = 0;
  game.wordRevision = 0;
  game.diceRolling = false;
  game.diceLocked = false;
  game.diceDisplay = "?";
  game.turnSummary = null;
  hostBoardWord = "";
  myLanSecret = null;
  lastAutoFsKey = "";
  lastAnnouncedBoardSecret = "";
  closeWhoGuessedModal();
  clearGuessChat();
  clearCanvas(false);
  renderGame();
  syncGameState({ clearDrawHistory: true, clearSecrets: true });
}

function buildOfflineAwards(gallery) {
  const list = Array.isArray(gallery) ? gallery : [];
  if (list.length === 0) return { source: "offline", items: [] };

  const used = new Set();
  const pickIdx = (candidates, scorer, preferHigher = true) => {
    const unused = candidates.filter((idx) => !used.has(idx));
    const pool = unused.length > 0 ? unused : candidates;
    if (pool.length === 0) return 0;
    let bestIdx = pool[0];
    let bestVal = scorer(list[bestIdx]);
    for (let i = 1; i < pool.length; i++) {
      const idx = pool[i];
      const val = scorer(list[idx]);
      if (preferHigher ? val > bestVal : val < bestVal) {
        bestIdx = idx;
        bestVal = val;
      }
    }
    return bestIdx;
  };

  const allIdx = list.map((_, i) => i);
  const guessedIdx = allIdx.filter((i) => list[i].guessed);
  const missedIdx = allIdx.filter((i) => !list[i].guessed);
  const items = [];

  // 1. El más rápido
  const fastPool = guessedIdx.length > 0 ? guessedIdx : allIdx;
  const fastIdx = pickIdx(fastPool, (m) => Number(m.elapsedSec) || 999, false);
  used.add(fastIdx);
  const fastSec = Number(list[fastIdx].elapsedSec) || 0;
  items.push({
    emoji: "⚡",
    title: "El más rápido",
    tone: "ok",
    comment: list[fastIdx].guessed && fastSec > 0
      ? `¡Adivinado en solo ${fastSec}s! Velocidad supersónica.`
      : "¡Directo al grano sin dudar ni un segundo!",
    galleryIdx: fastIdx
  });

  // 2. El más creativo
  if (list.length >= 2) {
    const creativeIdx = pickIdx(allIdx, (m) => (Number(m.colorCount) || 1) * 3 + (Number(m.strokeCount) || 1), true);
    used.add(creativeIdx);
    const cm = list[creativeIdx];
    items.push({
      emoji: "🎨",
      title: "El más creativo",
      tone: "cyan",
      comment: `${Number(cm.colorCount) || 1} ${Number(cm.colorCount) === 1 ? "color" : "colores"} y ${Number(cm.strokeCount) || 1} trazos para dar vida a "${cm.word}".`,
      galleryIdx: creativeIdx
    });
  }

  // 3. El más feo (con cariño)
  if (list.length >= 3) {
    const uglyPool = missedIdx.length > 0 ? missedIdx : allIdx;
    const uglyIdx = pickIdx(uglyPool, (m) => (m.guessed ? 0 : 20) + (m.sabotaged ? 5 : 0) - Math.min(10, Number(m.colorCount) || 1), true);
    used.add(uglyIdx);
    const um = list[uglyIdx];
    items.push({
      emoji: "🤡",
      title: "El más feo (con cariño)",
      tone: "err",
      comment: um.guessed
        ? "Nadie sabe cómo lo adivinaron… ¡pero funcionó!"
        : `Ni Picasso habría descifrado este "${um.word}".`,
      galleryIdx: uglyIdx
    });
  }

  // 4. Dynamic bonus trophy
  if (list.length >= 4) {
    const sabotagedIdx = allIdx.filter((i) => list[i].sabotaged && !used.has(i));
    if (sabotagedIdx.length > 0) {
      const idx = sabotagedIdx[0];
      used.add(idx);
      items.push({
        emoji: "😈",
        title: "Sobreviviente del caos",
        tone: "err",
        comment: "¡Dibujó bajo sabotaje enemigo y dejó su marca!",
        galleryIdx: idx
      });
    } else {
      const maxColorsIdx = pickIdx(allIdx, (m) => Number(m.colorCount) || 1, true);
      if ((Number(list[maxColorsIdx].colorCount) || 1) >= 3) {
        used.add(maxColorsIdx);
        items.push({
          emoji: "🌈",
          title: "El más colorido",
          tone: "warn",
          comment: `Usó ${list[maxColorsIdx].colorCount} colores distintos como un verdadero arcoíris.`,
          galleryIdx: maxColorsIdx
        });
      } else {
        const minIdx = pickIdx(allIdx, (m) => Number(m.strokeCount) || 999, false);
        used.add(minIdx);
        items.push({
          emoji: "✨",
          title: "El minimalista",
          tone: "purp",
          comment: `Menos es más: apenas ${Number(list[minIdx].strokeCount) || 1} trazos para contar la historia.`,
          galleryIdx: minIdx
        });
      }
    }
  }

  return { source: "offline", items };
}

function setWinAwardsFromSync(payload) {
  if (!payload || !Array.isArray(payload.items)) return;
  winAwards = payload;
  if (document.getElementById("scrWin").classList.contains("active")) {
    renderMuseum();
  }
}

async function triggerAiMatchAwards(manual = false) {
  if (lanMode && !isLanHost) return;
  if (!museumGallery.length || aiAwardsInFlight) return;
  if (typeof hasConfiguredGeminiKey !== "function" || !hasConfiguredGeminiKey()) {
    if (manual) {
      const guard = document.getElementById("aiGuardModal");
      if (guard) guard.classList.add("open");
      else if (typeof openSettingsModal === "function") openSettingsModal({ openAi: true, expandGuide: true });
    }
    return;
  }

  aiAwardsInFlight = true;
  renderMuseum();
  try {
    const res = await generateAiMatchAwards(museumGallery);
    if (!document.getElementById("scrWin").classList.contains("active")) return;
    winAwards = { source: "gemini", model: res.model, items: res.awards };
    renderMuseum();
    if (lanMode && isLanHost && lastWinPayload) {
      broadcastState({
        screen: "win",
        win: lastWinPayload,
        lobbyPlayers,
        museumGallery,
        winAwards
      });
    }
    if (manual) toast("¡Premios actualizados por Gemini!", "ok");
  } catch (err) {
    if (manual) {
      toast((err && err.message) || "No se pudo consultar al Jurado IA", "err");
    }
  } finally {
    aiAwardsInFlight = false;
    if (document.getElementById("scrWin").classList.contains("active")) renderMuseum();
  }
}

function triggerVictory(team) {
  stopAllGameTimers();
  const title = `¡${team.name} gana!`;
  const stats = `Aciertos totales: ${team.hits} · ${museumGallery.length} ${museumGallery.length === 1 ? "obra" : "obras"} en el museo`;
  lastWinPayload = { title, stats };
  winAwards = buildOfflineAwards(museumGallery);
  aiAwardsInFlight = false;
  if (lanMode && isLanHost) {
    broadcastState({
      screen: "win",
      win: lastWinPayload,
      lobbyPlayers,
      museumGallery,
      winAwards
    }, { clearSecrets: true });
  }
  showWinScreen(title, stats);
  if (museumGallery.length > 0 && typeof hasConfiguredGeminiKey === "function" && hasConfiguredGeminiKey()) {
    triggerAiMatchAwards(false);
  }
}

function showWinScreen(title, stats) {
  stopAllGameTimers();
  exitDrawFs();
  const winScr = document.getElementById("scrWin");
  const alreadyOnWin = winScr && winScr.classList.contains("active");
  document.body.classList.remove("game-drawing");
  document.getElementById("winTitle").textContent = title;
  document.getElementById("winStats").textContent = stats;
  renderMuseum();
  if (!alreadyOnWin) {
    showScreen("scrWin");
    playWinFanfare();
    launchConfetti();
  }
}

function renderMuseum() {
  const card = document.getElementById("museumCard");
  if (!card) return;
  if (!museumGallery.length) {
    card.style.display = "none";
    return;
  }
  card.style.display = "flex";

  if (!winAwards || !Array.isArray(winAwards.items) || !winAwards.items.length) {
    winAwards = buildOfflineAwards(museumGallery);
  }

  const badge = document.getElementById("awardsSourceBadge");
  if (badge) {
    if (aiAwardsInFlight) {
      badge.textContent = "Analizando...";
      badge.className = "badge cyan";
    } else if (winAwards.source === "gemini") {
      badge.textContent = "✨ Gemini IA";
      badge.className = "badge ok";
    } else {
      badge.textContent = "Jurado Local";
      badge.className = "badge purp";
    }
  }

  const statusEl = document.getElementById("awardsAiStatus");
  const runBtn = document.getElementById("btnRunAiAwards");
  const isAuthority = !lanMode || isLanHost;
  const hasKey = typeof hasConfiguredGeminiKey === "function" && hasConfiguredGeminiKey();
  if (statusEl) {
    if (aiAwardsInFlight) statusEl.textContent = "Gemini está observando los dibujos para elegir los trofeos...";
    else if (winAwards.source === "gemini") statusEl.textContent = `Juzgado con IA real (${winAwards.model || "Gemini"}).`;
    else statusEl.textContent = "Los momentos más memorables de la partida:";
  }
  if (runBtn) {
    runBtn.style.display = isAuthority ? "inline-flex" : "none";
    runBtn.disabled = aiAwardsInFlight;
    runBtn.textContent = aiAwardsInFlight
      ? "Juzgando..."
      : (hasKey ? "✨ Re-juzgar con IA" : "✨ Activar Jurado IA");
  }

  const awardsGrid = document.getElementById("awardsGrid");
  if (awardsGrid) {
    awardsGrid.innerHTML = winAwards.items.map((aw, idx) => {
      const m = museumGallery[aw.galleryIdx];
      if (!m || !m.img) return "";
      const metaBits = [];
      if (Number(m.elapsedSec) > 0) metaBits.push(`${m.elapsedSec}s`);
      if (Number(m.strokeCount) > 0) metaBits.push(`${m.strokeCount} trazos`);
      const metaLine = [`Por ${escapeHtml(m.author)}`, ...metaBits].join(" · ");
      const tone = ["cyan", "ok", "err", "warn", "purp"].includes(aw.tone) ? aw.tone : "purp";
      return `<div class="award-card">
        <div class="award-card-head">
          <span class="award-title-pill tone-${tone}">${escapeHtml(aw.emoji || "🏆")} ${escapeHtml(aw.title)}</span>
          <span class="score-dot" style="background:${m.teamColor || "#0EA5E9"}"></span>
        </div>
        <img src="${m.img}" alt="${escapeHtml(m.word)}">
        <div class="award-meta">
          <strong style="font-size:0.95rem">${escapeHtml(m.word)}</strong>
          <span class="subtitle" style="font-size:0.74rem">${metaLine}</span>
          <p class="award-comment">“${escapeHtml(aw.comment || "")}”</p>
          <button type="button" class="btn btn-sm" style="margin-top:4px" onclick="downloadAwardItem(${idx})">Compartir PNG</button>
        </div>
      </div>`;
    }).join("");
  }

  const countBadge = document.getElementById("museumCountBadge");
  if (countBadge) countBadge.textContent = `${museumGallery.length} ${museumGallery.length === 1 ? "obra" : "obras"}`;
  const allDetails = document.getElementById("allMuseumDetails");
  const allCount = document.getElementById("allMuseumCount");
  if (allDetails) allDetails.style.display = "block";
  if (allCount) allCount.textContent = String(museumGallery.length);

  document.getElementById("museumGrid").innerHTML = museumGallery.map((m, idx) =>
    `<div class="museum-card">
      <img src="${m.img}" alt="${escapeHtml(m.word)}">
      <div class="museum-meta">
        <strong style="font-size:0.86rem">${escapeHtml(m.word)}</strong>
        <span class="subtitle" style="font-size:0.73rem">Por ${escapeHtml(m.author)} · ${m.guessed ? "Acertada" : "Casi"}</span>
        <button type="button" class="btn btn-sm" style="margin-top:5px" onclick="downloadMuseumItem(${idx})">Compartir PNG</button>
      </div>
    </div>`
  ).join("");
}

function loadImageAsync(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function downloadAwardItem(awardIdx) {
  const aw = winAwards && Array.isArray(winAwards.items) ? winAwards.items[awardIdx] : null;
  if (!aw) return;
  const m = museumGallery[aw.galleryIdx];
  if (!m) return;
  const imgEl = await loadImageAsync(m.img);
  const cardDataUrl = renderMuseumShareCard({
    ...m,
    imgEl,
    awardEmoji: aw.emoji,
    awardTitle: aw.title
  });
  const filename = `drawdle-premio-${m.word.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}.png`;

  const pl = typeof getPlugin === "function" ? getPlugin() : null;
  if (pl && typeof pl.shareFile === "function") {
    try {
      await pl.shareFile({
        base64: cardDataUrl,
        filename,
        mimeType: "image/png",
        title: `Drawdle · ${aw.title}`
      });
      return;
    } catch (_) {}
  }

  const a = document.createElement("a");
  a.href = cardDataUrl;
  a.download = filename;
  a.click();
}

async function downloadMuseumItem(idx) {
  const m = museumGallery[idx];
  if (!m) return;
  const imgEl = await loadImageAsync(m.img);
  const cardDataUrl = renderMuseumShareCard({ ...m, imgEl });
  const filename = `drawdle-${m.word.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}.png`;

  const pl = typeof getPlugin === "function" ? getPlugin() : null;
  if (pl && typeof pl.shareFile === "function") {
    try {
      await pl.shareFile({
        base64: cardDataUrl,
        filename,
        mimeType: "image/png",
        title: `Drawdle · ${m.word}`
      });
      return;
    } catch (_) {}
  }

  const a = document.createElement("a");
  a.href = cardDataUrl;
  a.download = filename;
  a.click();
}

function returnHomeFromWin() {
  stopConfetti();
  stopAllGameTimers();
  hideHoldWordPeek();
  game = null;
  imp = null;
  duel = null;
  resetDuelLocalState();
  winAwards = null;
  aiAwardsInFlight = false;
  myLanSecret = null;
  document.body.classList.remove("game-drawing");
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

/* ===================== CONFIRMATION MODAL & HARDWARE BACK ===================== */
function openConfirmModal(title, desc, okLabel, onConfirm) {
  confirmCallback = onConfirm;
  document.getElementById("confirmTitle").textContent = title;
  document.getElementById("confirmDesc").textContent = desc;
  document.getElementById("btnConfirmOk").textContent = okLabel || "Confirmar";
  document.getElementById("confirmModal").classList.add("open");
}

function closeConfirmModal() {
  confirmCallback = null;
  document.getElementById("confirmModal").classList.remove("open");
}

function acceptConfirmModal() {
  const cb = confirmCallback;
  closeConfirmModal();
  if (typeof cb === "function") cb();
}

function confirmExit() {
  const msg = (lanMode && isLanHost)
    ? "Volverás a la sala de espera y terminará la partida actual para todos."
    : (lanMode ? "Saldrás de la partida y de la sala LAN." : "Se perderá el progreso de la partida actual.");
  openConfirmModal("¿Salir de la partida?", msg, "Sí, salir", () => {
    confirmExitImmediate();
  });
}

function confirmExitImmediate() {
  stopAllGameTimers();
  hideHoldWordPeek();
  exitDrawFs();
  stopConfetti();
  game = null;
  imp = null;
  duel = null;
  resetDuelLocalState();
  winAwards = null;
  aiAwardsInFlight = false;
  hostBoardWord = "";
  hostImpWord = "";
  hostImpImpostorId = "";
  myLanSecret = null;
  document.body.classList.remove("game-drawing");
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

function handleHardwareBack() {
  // 1. Close topmost open modal (unless locked by a mandatory update)
  const openModals = document.querySelectorAll(".modal-backdrop.open");
  if (openModals.length > 0) {
    const topModal = openModals[openModals.length - 1];
    if (
      topModal.classList.contains("is-mandatory") ||
      (topModal.id === "updateModal" && typeof isUpdateModalLocked === "function" && isUpdateModalLocked())
    ) {
      toast("Actualiza Drawdle para continuar", "warn");
      return;
    }
    topModal.classList.remove("open");
    return;
  }
  // 2. Exit fullscreen draw mode
  if (document.body.classList.contains("mobile-draw-fs")) {
    exitDrawFs();
    return;
  }
  // 3. Screen-specific back navigation
  const active = document.querySelector(".screen.active");
  const id = active ? active.id : "scrHome";
  if (id === "scrGame" || id === "scrImpostor" || id === "scrDuel") {
    confirmExit();
  } else if (id === "scrWin") {
    returnHomeFromWin();
  } else if (id === "scrSetup") {
    backFromSetup();
  } else if (id === "scrLobby") {
    if (lanMode && isLanHost) {
      const isOnline = typeof netTransport !== "undefined" && netTransport === "online";
      openConfirmModal(
        isOnline ? "¿Cerrar sala privada?" : "¿Cerrar servidor LAN?",
        "Todos los invitados serán desconectados de la sala.",
        "Cerrar sala",
        () => leaveLobby()
      );
    } else {
      leaveLobby();
    }
  } else if (id === "scrLan" || id === "scrOnline") {
    showScreen("scrHome");
  } else {
    // Home: double-back to minimize cleanly
    const now = Date.now();
    if (now - lastBackPressAt < 2000) {
      const pl = typeof getPlugin === "function" ? getPlugin() : null;
      if (pl && typeof pl.minimizeApp === "function") pl.minimizeApp().catch(() => {});
    } else {
      lastBackPressAt = now;
      toast("Pulsa Atrás otra vez para minimizar Drawdle");
    }
  }
}

window.addEventListener("drawdle:back", handleHardwareBack);

/* ===================== EL IMPOSTOR (ARTISTA FALSO) ===================== */
function startImpostorGame() {
  stopAllGameTimers();
  stopConfetti();
  forceFinishActiveStroke();
  exitDrawFs();
  closeWhoGuessedModal();
  const sumOv = document.getElementById("turnSummaryOverlay");
  if (sumOv) sumOv.classList.remove("open");
  document.body.classList.remove("game-drawing");
  game = null; // Mode isolation!
  duel = null;
  resetDuelLocalState();
  clearCanvas(false);

  const impMode = (lanMode && isLanHost) ? "lan" : "local";
  setupMode = impMode;
  lastImpTurnKey = "";
  myLanSecret = null;

  let players = [];
  if (impMode === "lan") {
    players = lobbyPlayers
      .filter((p) => p.team !== -1)
      .map((p, idx) => ({
        id: p.id,
        name: p.name,
        color: IMPOSTOR_COLORS[idx % IMPOSTOR_COLORS.length],
        online: p.online !== false
      }));
  } else {
    players = localPlayers.slice(0, 8).map((p, idx) => ({
      id: p.id,
      name: p.name,
      color: IMPOSTOR_COLORS[idx % IMPOSTOR_COLORS.length],
      online: true
    }));
  }

  if (players.length < 3) {
    toast("Se necesitan al menos 3 jugadores para El Impostor", "warn");
    return;
  }

  const wordObj = pickWord();
  const impostorIdx = Math.floor(Math.random() * players.length);
  hostImpWord = wordObj.word;
  hostImpImpostorId = players[impostorIdx].id;
  const impImgEl = document.getElementById("impFinalImg");
  if (impImgEl) {
    impImgEl.removeAttribute("src");
    impImgEl.style.display = "none";
  }
  resetImpCanvasLocal();

  imp = {
    matchId: "imp_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
    mode: impMode,
    players,
    impostorId: impMode === "local" ? hostImpImpostorId : null,
    word: impMode === "local" ? hostImpWord : null,
    cat: wordObj.cat,
    phase: impMode === "lan" ? "draw" : "reveal",
    revealIdx: 0,
    localVoteIdx: 0,
    round: 1,
    turnIdx: 0,
    votes: {}
  };

  showScreen("scrImpostor");
  syncImpostorState({ clearDrawHistory: true, clearImpHistory: true, clearSecrets: true });
  if (impMode === "lan") {
    players.forEach((p) => sendImpostorSecretTo(p.id));
  }
  renderImpostor();
  if (imp.phase === "draw") resizeImpCanvas(true);
}

function syncImpostorState(opts = {}) {
  if (!lanMode || !isLanHost || !imp) return;
  broadcastState({ screen: "impostor", imp: buildPublicImpSnapshot(), lobbyPlayers }, opts);
}

function applyRemoteImpostorState(nextImp) {
  const prevImp = imp;
  const isNewMatch = !prevImp
    || (nextImp.matchId && nextImp.matchId !== prevImp.matchId)
    || (prevImp.phase === "result" && nextImp.phase === "draw");

  if (isNewMatch) {
    stopConfetti();
    forceFinishActiveStroke();
    exitDrawFs();
    closeWhoGuessedModal();
    const sumOv = document.getElementById("turnSummaryOverlay");
    if (sumOv) sumOv.classList.remove("open");
    document.body.classList.remove("game-drawing");
    game = null;
    duel = null;
    resetDuelLocalState();
    lastImpTurnKey = "";
    resetImpCanvasLocal();
    const impImgEl = document.getElementById("impFinalImg");
    if (impImgEl) {
      impImgEl.removeAttribute("src");
      impImgEl.style.display = "none";
    }
  }

  imp = nextImp;
  if (!document.getElementById("scrImpostor").classList.contains("active")) {
    showScreen("scrImpostor");
  }
  renderImpostor();
  if (isNewMatch && imp.phase === "draw") {
    resizeImpCanvas(true);
  }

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
  if (!imp || imp.phase !== "draw") return;
  if (imp.mode === "local" || isLanHost) advanceImpTurn();
}

function advanceImpTurn() {
  if (!imp || imp.phase !== "draw") return;
  imp.turnIdx++;
  if (imp.turnIdx >= imp.players.length) {
    imp.turnIdx = 0;
    imp.round++;
    if (imp.round > 2) {
      imp.phase = "vote";
      imp.localVoteIdx = 0;
    }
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
    const roleSecret = getImpRoleSecret();
    const secretBadge = document.getElementById("impWordBanner");

    if (imp.mode === "lan") {
      if (isTvMode) {
        secretBadge.textContent = `Modo TV · Categoría: ${imp.cat}`;
        secretBadge.className = "badge neutral";
      } else if (roleSecret && roleSecret.isImpostor) {
        secretBadge.textContent = `ERES EL IMPOSTOR · Categoría: ${imp.cat}`;
        secretBadge.className = "badge err";
      } else if (roleSecret && roleSecret.word) {
        secretBadge.textContent = `Palabra: ${roleSecret.word} (${imp.cat})`;
        secretBadge.className = "badge ok";
      } else {
        secretBadge.textContent = `Categoría: ${imp.cat}`;
        secretBadge.className = "badge neutral";
      }
    } else {
      secretBadge.textContent = `Categoría: ${imp.cat}`;
      secretBadge.className = "badge neutral";
    }

    document.getElementById("impTurnText").textContent = isMy
      ? (imp.mode === "local" ? `Turno de ${cur.name}` : "Tu turno de trazar")
      : `Turno de ${cur ? cur.name : "..."}`;
    document.getElementById("impDrawHint").textContent = isMy
      ? "Haz 1 solo trazo continuo. Al soltar pasa automáticamente al siguiente."
      : `Esperando el trazo de ${cur ? cur.name : "..."}...`;

    const skipBtn = document.getElementById("btnImpSkipOffline");
    if (skipBtn) skipBtn.style.display = (lanMode && isLanHost && cur && cur.online === false) ? "inline-flex" : "none";
    resizeImpCanvas(false);
  } else if (imp.phase === "vote") {
    const totalVoters = imp.players.length;
    const voteCount = Object.keys(imp.votes || {}).length;
    const allLocalVoted = imp.mode === "local" && voteCount >= totalVoters;
    document.getElementById("impVoteProgress").textContent = `Votos: ${voteCount}/${totalVoters}`;

    const voterBanner = document.getElementById("impVoterBanner");
    if (voterBanner) {
      if (imp.mode === "local") {
        voterBanner.style.display = "block";
        voterBanner.textContent = allLocalVoted
          ? "¡Todos votaron! Listo para revelar al impostor."
          : `Voto de ${imp.players[imp.localVoteIdx]?.name || "Jugador"} (${voteCount + 1}/${totalVoters})`;
      } else {
        voterBanner.style.display = "none";
      }
    }

    const myVoted = imp.votes && imp.votes[myClientId];
    const currentLocalVoterId = imp.mode === "local" && !allLocalVoted ? imp.players[imp.localVoteIdx]?.id : null;

    document.getElementById("impVoteList").innerHTML = imp.players.map((p) => {
      const count = Object.values(imp.votes || {}).filter((v) => v === p.id).length;
      const isSelf = imp.mode === "lan" ? (p.id === myClientId) : (p.id === currentLocalVoterId);
      const disabled = imp.mode === "lan" ? (isTvMode || !!myVoted || isSelf) : (allLocalVoted || isSelf);
      return `<button type="button" class="btn btn-block imp-vote-btn" onclick="castImpVote('${escapeHtml(p.id)}')" ${disabled ? "disabled" : ""}>
        <span class="row" style="gap:8px"><span class="player-dot" style="background:${p.color}"></span>${escapeHtml(p.name)}${isSelf ? " (Tú)" : ""}</span>
        <span class="badge neutral">${count}</span>
      </button>`;
    }).join("");

    const canReveal = imp.mode === "local" || isLanHost;
    document.getElementById("btnImpRevealResult").style.display = canReveal ? "inline-flex" : "none";
    document.getElementById("impVoteWaitNote").style.display = (!canReveal && (myVoted || isTvMode)) ? "block" : "none";
  } else if (imp.phase === "result") {
    const finalImpId = imp.impostorId || hostImpImpostorId;
    const finalWord = imp.word || hostImpWord || "---";
    const impPlayer = imp.players.find((p) => p.id === finalImpId);
    const counts = {};
    Object.values(imp.votes || {}).forEach((v) => { counts[v] = (counts[v] || 0) + 1; });
    let maxVotes = 0;
    Object.values(counts).forEach((c) => { if (c > maxVotes) maxVotes = c; });
    const topIds = Object.keys(counts).filter((k) => counts[k] === maxVotes && maxVotes > 0);
    const isTie = topIds.length > 1 || maxVotes === 0;
    const caught = !isTie && topIds[0] === finalImpId;

    document.getElementById("impResultTitle").textContent = caught
      ? "¡Atraparon al Impostor!"
      : (isTie ? "¡Empate! El Impostor escapó" : "¡El Impostor escapó!");
    document.getElementById("impResultDesc").textContent =
      `El impostor era ${impPlayer ? impPlayer.name : "?"} · La palabra era "${finalWord}".`;

    document.getElementById("impVoteBreakdown").innerHTML = imp.players.map((p) => {
      const c = counts[p.id] || 0;
      const tag = p.id === finalImpId ? " · IMPOSTOR" : "";
      return `<div class="roster-row">
        <div class="row" style="gap:8px"><span class="player-dot" style="background:${p.color}"></span><strong>${escapeHtml(p.name)}${tag}</strong></div>
        <span class="badge ${p.id === finalImpId ? "err" : "neutral"}">${c} ${c === 1 ? "voto" : "votos"}</span>
      </div>`;
    }).join("");

    const impImgEl = document.getElementById("impFinalImg");
    const impDataUrl = renderStrokesToDataUrl(impStrokes, 480, 360);
    if (impImgEl) {
      if (impDataUrl) {
        impImgEl.src = impDataUrl;
        impImgEl.style.display = "block";
      } else {
        impImgEl.removeAttribute("src");
        impImgEl.style.display = "none";
      }
    }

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
  } else if (imp.mode === "local") {
    if (Object.keys(imp.votes).length >= imp.players.length) return;
    const voter = imp.players[imp.localVoteIdx];
    if (!voter || voter.id === targetId) return;
    imp.votes[voter.id] = targetId;
    imp.localVoteIdx = Math.min(imp.players.length, imp.localVoteIdx + 1);
    playTapCue();
    renderImpostor();
  } else {
    handleImpVoteHost(myClientId, targetId);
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
  if (imp.mode === "lan") {
    imp.impostorId = hostImpImpostorId;
    imp.word = hostImpWord;
  }
  renderImpostor();
  syncImpostorState();
}

function impBackToLobby() {
  stopConfetti();
  imp = null;
  hostImpWord = "";
  hostImpImpostorId = "";
  myLanSecret = null;
  if (lanMode && isLanHost) {
    broadcastLobbyState();
    renderLobby();
    showScreen("scrLobby");
  } else {
    showScreen("scrHome");
  }
}

async function downloadImpDrawing() {
  if (!imp) return;
  const word = imp.word || hostImpWord || "impostor";
  const artUrl = renderStrokesToDataUrl(impStrokes, 480, 360);
  const imgEl = await loadImageAsync(artUrl);
  const cardDataUrl = renderMuseumShareCard({
    word,
    author: "Obra grupal · El Impostor",
    teamColor: "#8B5CF6",
    guessed: true,
    imgEl
  });
  const filename = `drawdle-impostor-${word.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}.png`;

  const pl = typeof getPlugin === "function" ? getPlugin() : null;
  if (pl && typeof pl.shareFile === "function") {
    try {
      await pl.shareFile({ base64: cardDataUrl, filename, mimeType: "image/png", title: `Drawdle · ${word}` });
      return;
    } catch (_) {}
  }

  const a = document.createElement("a");
  a.href = cardDataUrl;
  a.download = filename;
  a.click();
}

/* ===================== DUELO DE DIBUJO SIMULTÁNEO (DUELO VS) ===================== */
function duelArtKey(matchId, round, playerId) {
  return `${matchId || "m"}:${round || 1}:${playerId || ""}`;
}

function sanitizeDuelImage(img) {
  if (typeof img !== "string") return "";
  if (img.length > 220000) return "";
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img)) return "";
  return img;
}

function mergeDuelArtItem(item) {
  if (!item || !item.playerId || !item.matchId || !item.round) return;
  const img = sanitizeDuelImage(item.img);
  const entry = {
    matchId: String(item.matchId),
    round: parseInt(item.round, 10) || 1,
    playerId: String(item.playerId),
    img,
    strokeCount: Math.max(0, Math.min(500, parseInt(item.strokeCount, 10) || 0)),
    colorCount: Math.max(0, Math.min(20, parseInt(item.colorCount, 10) || 0)),
    submittedAt: Number(item.submittedAt) || Date.now()
  };
  duelArtMap.set(duelArtKey(entry.matchId, entry.round, entry.playerId), entry);
  const scrDuel = document.getElementById("scrDuel");
  if (
    duel &&
    duel.matchId === entry.matchId &&
    duel.round === entry.round &&
    duel.phase === "reveal" &&
    scrDuel &&
    scrDuel.classList.contains("active")
  ) {
    renderDuel();
  }
}

function resetDuelLocalState() {
  clearInterval(duelTimerInt);
  duelTimerInt = null;
  clearTimeout(duelCollectTimer);
  duelCollectTimer = null;
  duelArtMap.clear();
  duelLocalSubmittedKey = "";
  duelAiInFlight = false;
  lastDuelRoundKey = "";
  if (typeof resetDuelCanvasLocal === "function") resetDuelCanvasLocal();
  if (typeof setDuelCanvasLocked === "function") setDuelCanvasLocked(false);
}

function broadcastDuelArtItem(entry) {
  if (!lanMode || !isLanHost || !entry) return;
  broadcastMuseumItem({ kind: "duel_entry", ...entry });
}

function broadcastDuelArtForCurrentRound() {
  if (!lanMode || !isLanHost || !duel) return;
  (duel.players || []).forEach((p) => {
    const entry = duelArtMap.get(duelArtKey(duel.matchId, duel.round, p.id));
    if (entry) broadcastDuelArtItem(entry);
  });
}

function syncDuelState(opts = {}) {
  if (!lanMode || !isLanHost || !duel) return;
  broadcastState({ screen: "duel", duel, lobbyPlayers }, opts);
}

function startDuelGame() {
  stopAllGameTimers();
  stopConfetti();
  forceFinishActiveStroke();
  exitDrawFs();
  closeWhoGuessedModal();
  const sumOv = document.getElementById("turnSummaryOverlay");
  if (sumOv) sumOv.classList.remove("open");
  document.body.classList.remove("game-drawing");

  game = null;
  imp = null;
  clearCanvas(false);
  if (typeof resetImpCanvasLocal === "function") resetImpCanvasLocal();
  resetDuelLocalState();

  const duelMode = (lanMode && isLanHost) ? "lan" : "local";
  setupMode = duelMode;
  myLanSecret = null;

  let rawPlayers = [];
  if (duelMode === "lan") {
    rawPlayers = lobbyPlayers.filter((p) => p.team !== -1).slice(0, 8);
  } else {
    rawPlayers = localPlayers.slice(0, 8);
  }

  if (rawPlayers.length < 2) {
    toast("Se necesitan al menos 2 jugadores para Duelo VS", "warn");
    return;
  }

  const players = rawPlayers.map((p, idx) => ({
    id: p.id,
    name: p.name,
    color: IMPOSTOR_COLORS[idx % IMPOSTOR_COLORS.length],
    score: 0,
    online: p.online !== false
  }));

  const roundsRaw = parseInt(document.getElementById("cfgDuelRounds")?.value || "3", 10);
  const totalRounds = [1, 3, 5].includes(roundsRaw) ? roundsRaw : 3;
  const timeRaw = parseInt(document.getElementById("cfgDuelTime")?.value || "40", 10);
  const drawTime = [30, 40, 50].includes(timeRaw) ? timeRaw : 40;
  const judgeRaw = String(document.getElementById("cfgDuelJudge")?.value || "auto");
  const judgeMode = ["auto", "ai", "vote"].includes(judgeRaw) ? judgeRaw : "auto";

  duel = {
    matchId: "duel_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
    mode: duelMode,
    players,
    totalRounds,
    drawTime,
    judgeMode,
    round: 1,
    phase: "draw",
    word: "",
    cat: "",
    timeLeft: drawTime,
    localTurnIdx: 0,
    submittedIds: [],
    effectiveJudge: "vote",
    votes: {},
    aiStatus: "idle",
    aiSummary: "",
    aiModel: "",
    aiScores: {},
    aiError: "",
    roundWinnerIds: [],
    roundResolved: false
  };

  showScreen("scrDuel");
  startDuelRoundHost();
}

function startDuelRoundHost() {
  if (!duel) return;
  clearInterval(duelTimerInt);
  duelTimerInt = null;
  clearTimeout(duelCollectTimer);
  duelCollectTimer = null;
  duelAiInFlight = false;
  duelLocalSubmittedKey = "";
  if (typeof resetDuelCanvasLocal === "function") resetDuelCanvasLocal();
  if (typeof setDuelCanvasLocked === "function") setDuelCanvasLocked(false);

  const wordObj = pickWord();
  duel.word = wordObj.word;
  duel.cat = wordObj.cat;
  duel.timeLeft = duel.drawTime;
  duel.localTurnIdx = 0;
  duel.submittedIds = [];
  duel.votes = {};
  duel.aiStatus = "idle";
  duel.aiSummary = "";
  duel.aiModel = "";
  duel.aiScores = {};
  duel.aiError = "";
  duel.roundWinnerIds = [];
  duel.roundResolved = false;

  if (duel.mode === "local") {
    duel.phase = "handoff";
    renderDuel();
  } else {
    duel.phase = "draw";
    renderDuel();
    requestAnimationFrame(() => {
      if (typeof resizeDuelCanvas === "function") resizeDuelCanvas(true);
    });
    syncDuelState({ clearDrawHistory: true, clearImpHistory: true, clearSecrets: true });
    startDuelTimerHost();
    playTurnCue();
  }
}

function beginLocalDuelPlayerDraw() {
  if (!duel || duel.mode !== "local" || duel.phase !== "handoff") return;
  if (typeof resetDuelCanvasLocal === "function") resetDuelCanvasLocal();
  if (typeof setDuelCanvasLocked === "function") setDuelCanvasLocked(false);
  duel.phase = "draw";
  duel.timeLeft = duel.drawTime;
  duelLocalSubmittedKey = "";
  renderDuel();
  requestAnimationFrame(() => {
    if (typeof resizeDuelCanvas === "function") resizeDuelCanvas(true);
  });
  startDuelTimerHost();
  playTurnCue();
}

function updateDuelTimerBadge() {
  const el = document.getElementById("duelTimerBadge");
  if (!el || !duel) return;
  const t = Math.max(0, Number(duel.timeLeft) || 0);
  el.textContent = `${t}s`;
  el.className = t <= 10 ? "badge err" : "badge warn";
}

function startDuelTimerHost() {
  clearInterval(duelTimerInt);
  duelTimerInt = null;
  clearTimeout(duelCollectTimer);
  duelCollectTimer = null;
  if (!duel || duel.phase !== "draw") return;
  updateDuelTimerBadge();

  duelTimerInt = setInterval(() => {
    if (!duel || duel.phase !== "draw") {
      clearInterval(duelTimerInt);
      duelTimerInt = null;
      return;
    }
    duel.timeLeft = Math.max(0, (Number(duel.timeLeft) || 0) - 1);
    updateDuelTimerBadge();
    if (duel.timeLeft <= 5 && duel.timeLeft > 0) playTickCue();

    if (duel.mode === "lan") {
      broadcastTick({ duelTimeLeft: duel.timeLeft });
    }

    if (duel.timeLeft <= 0) {
      clearInterval(duelTimerInt);
      duelTimerInt = null;
      if (duel.mode === "local") {
        submitMyDuelDrawing(true);
      } else {
        const hostIsPlayer = duel.players.some((p) => p.id === myClientId);
        if (hostIsPlayer && !isTvMode && !duel.submittedIds.includes(myClientId)) {
          submitMyDuelDrawing(true);
        }
        if (!duel || duel.phase !== "draw") return;
        broadcastTick({ duelTimeLeft: 0, duelCollect: true });
        duelCollectTimer = setTimeout(() => {
          duelCollectTimer = null;
          if (duel && duel.phase === "draw") enterDuelRevealHost();
        }, 2200);
      }
    }
  }, 1000);
}

function submitMyDuelDrawing(isAuto = false) {
  if (!duel || duel.phase !== "draw") return;
  const key = duel.mode === "local"
    ? `${duel.matchId}:${duel.round}:${duel.localTurnIdx}`
    : `${duel.matchId}:${duel.round}`;
  if (duelLocalSubmittedKey === key) return;

  if (duel.mode === "lan") {
    if (isTvMode) return;
    if (!duel.players.some((p) => p.id === myClientId)) return;
    if (duel.submittedIds.includes(myClientId)) return;
  }

  duelLocalSubmittedKey = key;
  if (typeof setDuelCanvasLocked === "function") setDuelCanvasLocked(true);
  const exp = typeof exportDuelCanvasDataUrl === "function"
    ? exportDuelCanvasDataUrl(480, 360)
    : { img: "", strokeCount: 0, colorCount: 0 };

  const payload = {
    matchId: duel.matchId,
    round: duel.round,
    img: exp.img,
    strokeCount: exp.strokeCount,
    colorCount: exp.colorCount
  };

  if (duel.mode === "local") {
    clearInterval(duelTimerInt);
    duelTimerInt = null;
    const p = duel.players[duel.localTurnIdx];
    if (p) {
      const entry = {
        matchId: duel.matchId,
        round: duel.round,
        playerId: p.id,
        img: sanitizeDuelImage(payload.img),
        strokeCount: payload.strokeCount,
        colorCount: payload.colorCount,
        submittedAt: Date.now()
      };
      duelArtMap.set(duelArtKey(entry.matchId, entry.round, entry.playerId), entry);
      if (!duel.submittedIds.includes(p.id)) duel.submittedIds.push(p.id);
    }
    if (!isAuto) beep(680, 0.08);
    duel.localTurnIdx++;
    if (duel.localTurnIdx < duel.players.length) {
      duel.phase = "handoff";
      duel.timeLeft = duel.drawTime;
      if (typeof resetDuelCanvasLocal === "function") resetDuelCanvasLocal();
      if (typeof setDuelCanvasLocked === "function") setDuelCanvasLocked(false);
      renderDuel();
    } else {
      enterDuelRevealHost();
    }
    return;
  }

  if (lanMode && !isLanHost) {
    sendAction("duel_submit", payload);
    if (!duel.submittedIds.includes(myClientId)) duel.submittedIds.push(myClientId);
    renderDuel();
    if (!isAuto) beep(680, 0.08);
    return;
  }

  handleDuelSubmitHost(myClientId, payload);
}

function handleDuelSubmitHost(clientId, payload) {
  if (!duel || duel.phase !== "draw") return;
  const p = payload || {};
  if (p.matchId && p.matchId !== duel.matchId) return;
  if (p.round && parseInt(p.round, 10) !== duel.round) return;
  if (!duel.players.some((pl) => pl.id === clientId)) return;
  if (duel.submittedIds.includes(clientId)) return;

  const entry = {
    matchId: duel.matchId,
    round: duel.round,
    playerId: clientId,
    img: sanitizeDuelImage(p.img),
    strokeCount: Math.max(0, Math.min(500, parseInt(p.strokeCount, 10) || 0)),
    colorCount: Math.max(0, Math.min(20, parseInt(p.colorCount, 10) || 0)),
    submittedAt: Date.now()
  };
  // Keep private in host map while drawing; broadcast only on reveal.
  duelArtMap.set(duelArtKey(entry.matchId, entry.round, entry.playerId), entry);
  duel.submittedIds.push(clientId);
  beep(660, 0.06);

  const onlinePlayers = duel.players.filter((pl) => pl.online !== false);
  const allSubmitted =
    duel.submittedIds.length >= duel.players.length ||
    (onlinePlayers.length > 0 && onlinePlayers.every((pl) => duel.submittedIds.includes(pl.id)));

  if (allSubmitted) {
    enterDuelRevealHost();
  } else {
    renderDuel();
    syncDuelState();
  }
}

function enterDuelRevealHost() {
  if (!duel || duel.phase === "reveal") return;
  clearInterval(duelTimerInt);
  duelTimerInt = null;
  clearTimeout(duelCollectTimer);
  duelCollectTimer = null;

  const elapsedSec = Math.max(1, (Number(duel.drawTime) || 40) - (Number(duel.timeLeft) || 0));
  duel.phase = "reveal";
  duel.timeLeft = 0;

  duel.players.forEach((p) => {
    const art = duelArtMap.get(duelArtKey(duel.matchId, duel.round, p.id));
    if (art && art.img) {
      const mItem = {
        id: `m_duel_${duel.matchId}_r${duel.round}_${p.id}`,
        word: duel.word,
        author: p.name,
        teamColor: p.color,
        guessed: true,
        img: art.img,
        elapsedSec,
        strokeCount: art.strokeCount,
        colorCount: Math.max(1, art.colorCount || 1),
        cat: duel.cat,
        sabotaged: false,
        guesser: "Duelo VS"
      };
      if (!museumGallery.some((x) => x.id === mItem.id)) {
        museumGallery.push(mItem);
        if (museumGallery.length > 12) museumGallery.shift();
        broadcastMuseumItem(mItem);
      }
    }
  });

  const hasKey = typeof hasConfiguredGeminiKey === "function" && hasConfiguredGeminiKey();
  if (duel.judgeMode === "vote") {
    duel.effectiveJudge = "vote";
  } else if (hasKey) {
    duel.effectiveJudge = "ai";
  } else {
    duel.effectiveJudge = "vote";
    if (duel.judgeMode === "ai") {
      toast("Sin clave Gemini conectada: se activó votación offline", "warn");
    }
  }
  duel.aiStatus = duel.effectiveJudge === "ai" ? "loading" : "idle";

  renderDuel();
  syncDuelState();
  broadcastDuelArtForCurrentRound();
  playTurnCue();

  if (duel.effectiveJudge === "ai") {
    runDuelAiJudgeHost(false);
  }
}

async function runDuelAiJudgeHost(manual = false) {
  if (lanMode && !isLanHost) return;
  if (!duel || duel.phase !== "reveal" || duelAiInFlight || duel.roundResolved) return;

  const hasKey = typeof hasConfiguredGeminiKey === "function" && hasConfiguredGeminiKey();
  if (!hasKey) {
    if (manual) {
      if (typeof openAiGuideFromGuard === "function") {
        openAiGuideFromGuard();
      } else {
        const guard = document.getElementById("aiGuardModal");
        if (guard) guard.classList.add("open");
      }
      return;
    }
    duel.effectiveJudge = "vote";
    duel.aiStatus = "idle";
    renderDuel();
    syncDuelState();
    return;
  }

  duelAiInFlight = true;
  duel.effectiveJudge = "ai";
  duel.aiStatus = "loading";
  duel.aiError = "";
  renderDuel();
  syncDuelState();

  const matchId = duel.matchId;
  const round = duel.round;
  const entries = duel.players.map((p) => {
    const art = duelArtMap.get(duelArtKey(matchId, round, p.id)) || {};
    return {
      id: p.id,
      name: p.name,
      img: art.img || "",
      strokeCount: Number(art.strokeCount) || 0,
      colorCount: Number(art.colorCount) || 0
    };
  });

  try {
    const res = await judgeDuelRoundWithAi(duel.word, duel.cat, entries);
    if (!duel || duel.matchId !== matchId || duel.round !== round || duel.phase !== "reveal") return;

    duel.aiSummary = res.summary || "¡Gran duelo sobre la pizarra!";
    duel.aiModel = res.model || "";
    duel.aiScores = res.scoresById || {};
    duel.aiStatus = "done";

    let maxScore = -1;
    duel.players.forEach((p) => {
      const sc = Number(duel.aiScores[p.id]?.score) || 1;
      if (sc > maxScore) maxScore = sc;
    });
    const winners = duel.players.filter((p) => (Number(duel.aiScores[p.id]?.score) || 1) === maxScore);
    duel.roundWinnerIds = winners.map((p) => p.id);
    duel.players.forEach((p) => {
      const sc = Number(duel.aiScores[p.id]?.score) || 1;
      const bonus = duel.roundWinnerIds.includes(p.id) ? 2 : 0;
      p.score = (Number(p.score) || 0) + sc + bonus;
    });
    duel.roundResolved = true;
    playWinFanfare();
    vibrate(35);
  } catch (err) {
    if (!duel || duel.matchId !== matchId || duel.round !== round || duel.phase !== "reveal") return;
    duel.effectiveJudge = "vote";
    duel.aiStatus = "error";
    duel.aiError = (err && err.message) || "No se pudo consultar al Jurado IA";
    toast("Error en Jurado IA: cambia a votación o reintenta", "warn");
  } finally {
    duelAiInFlight = false;
    if (duel && duel.matchId === matchId && duel.round === round) {
      renderDuel();
      syncDuelState();
    }
  }
}

function castDuelVote(targetPlayerId) {
  if (!duel || duel.phase !== "reveal" || duel.effectiveJudge !== "vote" || duel.roundResolved) return;
  if (!targetPlayerId) return;
  if (lanMode && !isLanHost) {
    sendAction("duel_vote", { targetId: targetPlayerId });
    return;
  }
  handleDuelVoteHost(myClientId, targetPlayerId);
}

function handleDuelVoteHost(voterId, targetId) {
  if (!duel || duel.phase !== "reveal" || duel.effectiveJudge !== "vote" || duel.roundResolved) return;
  if (!duel.players.some((p) => p.id === targetId)) return;
  if (voterId === targetId) return;

  duel.votes[voterId] = targetId;
  playTapCue();

  const eligible = duel.players.filter((p) => p.online !== false);
  if (duel.players.length >= 3 && eligible.length > 0 && eligible.every((p) => duel.votes[p.id])) {
    finalizeDuelVoteHost();
  } else {
    renderDuel();
    syncDuelState();
  }
}

function finalizeDuelVoteHost() {
  if ((lanMode && !isLanHost) || !duel || duel.phase !== "reveal" || duel.roundResolved) return;
  const counts = {};
  let totalVotes = 0;
  Object.values(duel.votes || {}).forEach((tid) => {
    if (duel.players.some((p) => p.id === tid)) {
      counts[tid] = (counts[tid] || 0) + 1;
      totalVotes++;
    }
  });

  if (totalVotes > 0) {
    let maxVotes = 0;
    duel.players.forEach((p) => {
      const c = counts[p.id] || 0;
      if (c > maxVotes) maxVotes = c;
    });
    const winners = duel.players.filter((p) => (counts[p.id] || 0) === maxVotes);
    duel.roundWinnerIds = winners.map((p) => p.id);
    duel.players.forEach((p) => {
      const c = counts[p.id] || 0;
      const bonus = duel.roundWinnerIds.includes(p.id) ? 3 : 0;
      p.score = (Number(p.score) || 0) + c * 2 + bonus;
    });
  } else {
    duel.roundWinnerIds = [];
    duel.players.forEach((p) => {
      p.score = (Number(p.score) || 0) + 1;
    });
  }

  duel.roundResolved = true;
  playWinFanfare();
  renderDuel();
  syncDuelState();
}

function resolveDuelManual1v1(winnerId) {
  if ((lanMode && !isLanHost) || !duel || duel.phase !== "reveal" || duel.roundResolved) return;
  const target = winnerId && winnerId !== "tie" ? duel.players.find((p) => p.id === winnerId) : null;
  if (!target) {
    duel.roundWinnerIds = [];
    duel.players.forEach((p) => {
      p.score = (Number(p.score) || 0) + 1;
    });
  } else {
    duel.roundWinnerIds = [target.id];
    target.score = (Number(target.score) || 0) + 3;
  }
  duel.roundResolved = true;
  playWinFanfare();
  renderDuel();
  syncDuelState();
}

function nextDuelRound() {
  if ((lanMode && !isLanHost) || !duel || duel.phase !== "reveal") return;
  if (duel.round < duel.totalRounds) {
    duel.round++;
    startDuelRoundHost();
  } else {
    finishDuelMatchHost();
  }
}

function finishDuelMatchHost() {
  if (!duel) return;
  stopAllGameTimers();
  const sorted = [...duel.players].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
  const topScore = Number(sorted[0]?.score) || 0;
  const tops = sorted.filter((p) => (Number(p.score) || 0) === topScore);
  const title = tops.length > 1
    ? `¡Empate: ${tops.map((p) => p.name).join(" y ")}!`
    : `¡${tops[0].name} gana el Duelo!`;
  const stats = sorted.map((p) => `${p.name}: ${Number(p.score) || 0} pts`).join(" · ")
    + ` · ${museumGallery.length} ${museumGallery.length === 1 ? "obra" : "obras"}`;

  lastWinPayload = { title, stats };
  winAwards = buildOfflineAwards(museumGallery);
  aiAwardsInFlight = false;
  duel = null;
  resetDuelLocalState();

  if (lanMode && isLanHost) {
    broadcastState({
      screen: "win",
      win: lastWinPayload,
      lobbyPlayers,
      museumGallery,
      winAwards
    }, { clearSecrets: true });
  }
  showWinScreen(title, stats);
  if (museumGallery.length > 0 && typeof hasConfiguredGeminiKey === "function" && hasConfiguredGeminiKey()) {
    triggerAiMatchAwards(false);
  }
}

function applyRemoteDuelState(nextDuel) {
  if (!nextDuel) return;
  const prevMatchId = duel ? duel.matchId : null;
  const isNewMatch = !duel || (nextDuel.matchId && nextDuel.matchId !== prevMatchId);
  const prevKey = lastDuelRoundKey;
  const nextKey = `${nextDuel.matchId}:${nextDuel.round}`;
  const isNewRound = prevKey !== nextKey;

  if (isNewMatch) {
    game = null;
    imp = null;
    stopConfetti();
    exitDrawFs();
    closeWhoGuessedModal();
    document.body.classList.remove("game-drawing");
    duelArtMap.clear();
  }
  if (isNewRound) {
    lastDuelRoundKey = nextKey;
    duelLocalSubmittedKey = "";
    if (typeof resetDuelCanvasLocal === "function") resetDuelCanvasLocal();
    if (typeof setDuelCanvasLocked === "function") setDuelCanvasLocked(false);
  }

  duel = nextDuel;
  const scrDuel = document.getElementById("scrDuel");
  if (scrDuel && !scrDuel.classList.contains("active")) {
    showScreen("scrDuel");
  }
  renderDuel();

  if (isNewRound && duel.phase === "draw" && !isTvMode) {
    requestAnimationFrame(() => {
      if (typeof resizeDuelCanvas === "function") resizeDuelCanvas(true);
    });
    playTurnCue();
    vibrate(40);
  }
}

function renderDuel() {
  if (!duel) return;
  const roundBadge = document.getElementById("duelRoundBadge");
  if (roundBadge) roundBadge.textContent = `Ronda ${duel.round}/${duel.totalRounds}`;
  updateDuelTimerBadge();

  const scoreStrip = document.getElementById("duelScoreStrip");
  if (scoreStrip) {
    scoreStrip.innerHTML = duel.players.map((p) => {
      const offCls = p.online === false ? " is-offline" : "";
      const isWin = duel.phase === "reveal" && duel.roundResolved && (duel.roundWinnerIds || []).includes(p.id);
      return `<div class="score-chip${offCls}" style="border-color:${escapeHtml(p.color)}">
        <span class="score-dot" style="background:${escapeHtml(p.color)}"></span>
        <span>${escapeHtml(p.name)}</span>
        <strong>${Number(p.score) || 0} pts${isWin ? " 🏆" : ""}</strong>
      </div>`;
    }).join("");
  }

  const handoffCard = document.getElementById("duelHandoffCard");
  const drawCard = document.getElementById("duelDrawCard");
  const revealCard = document.getElementById("duelRevealCard");
  if (handoffCard) handoffCard.style.display = duel.phase === "handoff" ? "flex" : "none";
  if (drawCard) drawCard.style.display = duel.phase === "draw" ? "flex" : "none";
  if (revealCard) revealCard.style.display = duel.phase === "reveal" ? "flex" : "none";

  const isAuthority = !lanMode || isLanHost;

  if (duel.phase === "handoff") {
    const p = duel.players[duel.localTurnIdx] || duel.players[0];
    const hCat = document.getElementById("duelHandoffCat");
    const hTitle = document.getElementById("duelHandoffTitle");
    if (hCat) hCat.textContent = duel.cat || "Categoría";
    if (hTitle) hTitle.textContent = `Turno de ${p ? p.name : "Jugador"}`;
    return;
  }

  if (duel.phase === "draw") {
    const catEl = document.getElementById("duelCatBadge");
    const wordEl = document.getElementById("duelWordText");
    const subBadge = document.getElementById("duelSubmittedBadge");
    const canvasWrap = document.getElementById("duelCanvasWrap");
    const dock = document.getElementById("duelDrawDock");
    const waitBox = document.getElementById("duelWaitBox");
    const waitTitle = document.getElementById("duelWaitTitle");
    const waitDesc = document.getElementById("duelWaitDesc");
    const chipsEl = document.getElementById("duelProgressChips");

    const submittedSet = new Set(duel.submittedIds || []);
    if (catEl) catEl.textContent = duel.cat || "Categoría";
    if (wordEl) wordEl.textContent = duel.word || "---";
    if (subBadge) subBadge.textContent = `${submittedSet.size}/${duel.players.length} listos`;

    const isLocalMode = duel.mode === "local";
    const amPlayer = isLocalMode || (!isTvMode && duel.players.some((p) => p.id === myClientId));
    const localKey = `${duel.matchId}:${duel.round}`;
    const alreadySubmitted = !isLocalMode && (submittedSet.has(myClientId) || duelLocalSubmittedKey === localKey);
    const showCanvas = isLocalMode || (amPlayer && !alreadySubmitted);

    if (canvasWrap) canvasWrap.style.display = showCanvas ? "block" : "none";
    if (dock) dock.style.display = showCanvas ? "flex" : "none";
    if (waitBox) waitBox.style.display = showCanvas ? "none" : "flex";
    if (typeof setDuelCanvasLocked === "function") setDuelCanvasLocked(!showCanvas);

    if (showCanvas) {
      requestAnimationFrame(() => {
        if (typeof resizeDuelCanvas === "function") resizeDuelCanvas(false);
      });
    } else {
      if (waitTitle) waitTitle.textContent = isTvMode ? "Espectador · Modo TV" : "¡Dibujo enviado!";
      if (waitDesc) {
        waitDesc.textContent = isTvMode
          ? "Los jugadores están dibujando en secreto..."
          : `Esperando a los demás (${submittedSet.size}/${duel.players.length} listos)...`;
      }
      if (chipsEl) {
        chipsEl.innerHTML = duel.players.map((p) => {
          const done = submittedSet.has(p.id);
          return `<span class="duel-chip ${done ? "is-done" : ""}">${done ? "✓ " : "⏳ "}${escapeHtml(p.name)}</span>`;
        }).join("");
      }
    }
    return;
  }

  // Reveal / Judge / Result phase
  const revWord = document.getElementById("duelRevealWord");
  const modeBadge = document.getElementById("duelJudgeModeBadge");
  const banner = document.getElementById("duelJudgeBanner");
  const grid = document.getElementById("duelGalleryGrid");
  const manualBox = document.getElementById("duelManualWinnerBox");
  const manualBtns = document.getElementById("duelManualWinnerBtns");
  const hostActions = document.getElementById("duelRevealHostActions");
  const btnRunAi = document.getElementById("btnDuelRunAi");
  const btnFinishVote = document.getElementById("btnDuelFinishVote");
  const btnNextRound = document.getElementById("btnDuelNextRound");
  const waitNote = document.getElementById("duelRevealWaitNote");

  if (revWord) revWord.textContent = `${duel.cat || ""} · ${duel.word || "---"}`;

  if (modeBadge) {
    if (duel.effectiveJudge === "ai") {
      modeBadge.textContent = "✨ Jurado IA";
      modeBadge.className = "badge purp";
    } else if (duel.mode === "local" || duel.players.length === 2) {
      modeBadge.textContent = "⚔️ Duelo 1v1";
      modeBadge.className = "badge cyan";
    } else {
      modeBadge.textContent = "🗳️ Votación";
      modeBadge.className = "badge warn";
    }
  }

  if (banner) {
    let text = "Comparando dibujos...";
    let cls = "duel-judge-banner";
    if (duel.aiStatus === "loading") {
      text = "✨ Gemini Vision IA está analizando los dibujos...";
      cls += " tone-purp";
    } else if (duel.roundResolved && duel.effectiveJudge === "ai") {
      text = duel.aiSummary || "¡Veredicto listo!";
      cls += " tone-ok";
    } else if (duel.roundResolved) {
      const winners = duel.players.filter((p) => (duel.roundWinnerIds || []).includes(p.id));
      text = winners.length > 1
        ? `🤝 Empate: ${winners.map((p) => p.name).join(" y ")}`
        : (winners.length === 1 ? `🏆 ¡Ganó ${winners[0].name}!` : "🤝 ¡Empate en la ronda!");
      cls += " tone-ok";
    } else if (duel.aiStatus === "error") {
      text = `⚠️ ${duel.aiError || "Error en Jurado IA"}. Puedes votar o elegir ganador.`;
      cls += " tone-warn";
    } else if (duel.players.length >= 3 && duel.mode === "lan") {
      const voteCount = Object.keys(duel.votes || {}).length;
      text = `🗳️ Vota por tu dibujo favorito (${voteCount} votos registrados)`;
      cls += " tone-warn";
    } else {
      text = "⚔️ ¡Comparen sus trazos lado a lado!";
    }
    banner.textContent = text;
    banner.className = cls;
  }

  const voteCounts = {};
  Object.values(duel.votes || {}).forEach((tid) => {
    voteCounts[tid] = (voteCounts[tid] || 0) + 1;
  });

  if (grid) {
    grid.className = duel.players.length >= 3 ? "duel-gallery-grid has-many" : "duel-gallery-grid";
    grid.innerHTML = duel.players.map((p) => {
      const art = duelArtMap.get(duelArtKey(duel.matchId, duel.round, p.id));
      const isWin = duel.roundResolved && (duel.roundWinnerIds || []).includes(p.id);
      const sc = duel.aiScores ? duel.aiScores[p.id] : null;
      const vCount = voteCounts[p.id] || 0;
      const myVoteTarget = duel.votes ? duel.votes[myClientId] : "";
      const canVoteBtn =
        !duel.roundResolved &&
        duel.effectiveJudge === "vote" &&
        duel.mode === "lan" &&
        (duel.players.length >= 3 || isTvMode) &&
        p.id !== myClientId;

      const mediaHtml = art && art.img
        ? `<img class="duel-entry-img" src="${art.img}" alt="Dibujo de ${escapeHtml(p.name)}">`
        : `<div class="duel-entry-empty">Sin dibujo</div>`;

      let footHtml = "";
      if (sc && duel.aiStatus === "done") {
        const sVal = Math.max(1, Math.min(10, parseInt(sc.score, 10) || 1));
        const sCls = sVal >= 8 ? "high" : (sVal >= 5 ? "mid" : "low");
        footHtml = `<div class="duel-score-row">
            <span class="duel-score-pill ${sCls}">${sVal}/10</span>
            <span class="duel-ai-badge-tag">${escapeHtml(sc.badge || "")}</span>
          </div>
          <p class="duel-ai-comment">${escapeHtml(sc.comment || "")}</p>`;
      } else {
        const pillHtml = (vCount > 0 || duel.roundResolved)
          ? `<span class="badge ${isWin ? "ok" : "neutral"}">${vCount} ${vCount === 1 ? "voto" : "votos"}</span>`
          : "";
        const btnHtml = canVoteBtn
          ? `<button type="button" class="btn btn-sm btn-block duel-vote-btn ${myVoteTarget === p.id ? "is-voted" : ""}" data-pid="${escapeHtml(p.id)}" onclick="castDuelVote(this.dataset.pid)">${myVoteTarget === p.id ? "✓ Tu voto" : "Votar"}</button>`
          : "";
        footHtml = `${pillHtml}${btnHtml}`;
      }

      return `<article class="duel-entry-card${isWin ? " is-winner" : ""}">
        <div class="duel-entry-head">
          <div class="duel-entry-author">
            <span class="score-dot" style="background:${escapeHtml(p.color)}"></span>
            <span class="name">${escapeHtml(p.name)}</span>
          </div>
          ${isWin ? `<span aria-label="Ganador">🏆</span>` : ""}
        </div>
        ${mediaHtml}
        <div class="duel-entry-foot">${footHtml}</div>
      </article>`;
    }).join("");
  }

  const showManual =
    isAuthority &&
    duel.effectiveJudge === "vote" &&
    !duel.roundResolved &&
    (duel.mode === "local" || duel.players.length === 2);
  if (manualBox) manualBox.style.display = showManual ? "flex" : "none";
  if (manualBtns && showManual) {
    manualBtns.innerHTML =
      duel.players.map((p) =>
        `<button type="button" class="btn btn-sm btn-primary" data-pid="${escapeHtml(p.id)}" onclick="resolveDuelManual1v1(this.dataset.pid)">${escapeHtml(p.name)} (+3)</button>`
      ).join("") +
      `<button type="button" class="btn btn-sm btn-ghost" onclick="resolveDuelManual1v1('tie')">🤝 Empate</button>`;
  }

  if (hostActions) hostActions.style.display = isAuthority ? "flex" : "none";
  if (btnRunAi) {
    btnRunAi.style.display =
      isAuthority && !duel.roundResolved && !duelAiInFlight && (duel.effectiveJudge === "vote" || duel.aiStatus === "error")
        ? "inline-flex"
        : "none";
  }
  if (btnFinishVote) {
    btnFinishVote.style.display =
      isAuthority && duel.mode === "lan" && duel.effectiveJudge === "vote" && !duel.roundResolved && duel.players.length >= 3
        ? "inline-flex"
        : "none";
  }
  if (btnNextRound) {
    btnNextRound.style.display = isAuthority && duel.roundResolved ? "inline-flex" : "none";
    btnNextRound.textContent = duel.round >= duel.totalRounds ? "🏆 Ver podio final" : "Siguiente ronda →";
  }
  if (waitNote) {
    waitNote.style.display = !isAuthority && (duel.roundResolved || duel.aiStatus === "loading" || duel.players.length === 2)
      ? "block"
      : "none";
  }
}

/* ===================== RULES / ONBOARDING MODAL ===================== */
function openRulesModal() {
  const modal = document.getElementById("rulesModal");
  if (modal) modal.classList.add("open");
}

function closeRulesModal() {
  const modal = document.getElementById("rulesModal");
  if (modal) modal.classList.remove("open");
}

/* ===================== CONFETTI ===================== */
function launchConfetti() {
  const c = document.getElementById("confettiCanvas");
  if (!c) return;
  c.style.display = "block";
  c.width = window.innerWidth;
  c.height = window.innerHeight;
  const x = c.getContext("2d");
  const pieces = Array.from({ length: 90 }, () => ({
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

/* ===================== INTRO LOGO SPLASH ===================== */
let splashDismissed = false;
function dismissIntroSplash() {
  if (splashDismissed) return;
  splashDismissed = true;
  const sp = document.getElementById("splashOverlay");
  if (!sp) return;
  sp.classList.add("is-leaving");
  setTimeout(() => {
    sp.style.display = "none";
  }, 380);
}

/* ===================== MODAL UX & BOOT ===================== */
document.querySelectorAll(".modal-backdrop").forEach((bd) => {
  bd.addEventListener("click", (e) => {
    if (e.target === bd && !bd.classList.contains("is-mandatory")) bd.classList.remove("open");
  });
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    document.querySelectorAll(".modal-backdrop.open:not(.is-mandatory)").forEach((m) => m.classList.remove("open"));
  }
});

initPalette();
updateWordCount();
syncSettingsUI();
const didRestore = restoreLanSessionIfPresent();
const didInvite = !didRestore && typeof consumeOnlineInviteFromUrl === "function" && consumeOnlineInviteFromUrl();
if (didRestore || didInvite || window.__DRAW_FORCE_DISMISS_SPLASH) {
  dismissIntroSplash();
} else {
  setTimeout(dismissIntroSplash, 1450);
}
