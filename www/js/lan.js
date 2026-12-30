/* ===================== LAN SESSION, HEARTBEAT, PRESENCE, SECRETS & RELOAD RECOVERY ===================== */

const SESSION_ID_KEY = "drawdle_client_id";
const SESSION_LAN_KEY = "drawdle_lan_session";
const LAST_IP_KEY = "pp_last_host_ip";
const ONLINE_RELAY_HOST = "drawdle.tskt.online";
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function getOrCreateClientId() {
  try {
    let id = sessionStorage.getItem(SESSION_ID_KEY);
    if (!id) {
      id = "p_" + Math.random().toString(36).slice(2, 10);
      sessionStorage.setItem(SESSION_ID_KEY, id);
    }
    return id;
  } catch (e) {
    return "p_" + Math.random().toString(36).slice(2, 10);
  }
}

const myClientId = getOrCreateClientId();
let ws = null;
let lanMode = false;
let netTransport = "lan"; // "lan" | "online"
let isLanHost = false;
let isTvMode = false;
let lanRoom = "SALA";
let onlineRoomLocked = false;
let lanHostIp = "";
let lanWsPort = 8081;
let lanStatus = "idle"; // "idle" | "connecting" | "connected" | "reconnecting" | "disconnected"
let intentionalDisconnect = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let initialConnectTimer = null;
let heartbeatTimer = null;
let lastRxAt = 0;
let lobbyPlayers = [];
let lobbyFormat = "teams"; // "teams" | "individual"
let lobbyGuessFlex = "flexible"; // "flexible" | "strict"
let lobbyBuzzerSec = 8; // 5 | 8 | 12
let lobbyDisconnectTimers = new Map();
let myLanSecret = null; // Delivered strictly to target client via WS "secret" channel

// Keeps atomic compatibility with native PictopaintServerPlugin.java
const getPlugin = () =>
  window.Capacitor &&
  window.Capacitor.Plugins &&
  window.Capacitor.Plugins.PictopaintServer;

function normalizeRoomCode(raw) {
  return String(raw || "").replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 12);
}

function formatRoomCode(code) {
  const clean = normalizeRoomCode(code);
  if (clean.length === 6) return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  return clean;
}

function generatePrivateRoomCode() {
  let code = "";
  if (window.crypto && typeof window.crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(6);
    window.crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
  }
  return code;
}

function sanitizeHostIp(raw) {
  let s = String(raw || "").trim();
  if (!s) return "";
  s = s.replace(/^[a-zA-Z]+:\/\//, "");
  s = s.split("/")[0].split("?")[0].split("#")[0];
  if (s.includes(":")) {
    const parts = s.split(":");
    if (parts.length === 2) s = parts[0];
  }
  return s.trim();
}

function getMyName() {
  const onlineScr = document.getElementById("scrOnline");
  const useOnlineInput = netTransport === "online" || (onlineScr && onlineScr.classList.contains("active"));
  const primary = document.getElementById(useOnlineInput ? "onlinePlayerName" : "myPlayerName");
  const secondary = document.getElementById(useOnlineInput ? "myPlayerName" : "onlinePlayerName");
  const typed = primary && primary.value.trim();
  if (typed) {
    const clean = typed.slice(0, 22);
    if (secondary) secondary.value = clean;
    try { localStorage.setItem("pp_name", clean); } catch (_) {}
    return clean;
  }
  try {
    const saved = localStorage.getItem("pp_name");
    if (saved && saved.trim()) return saved.trim().slice(0, 22);
  } catch (_) {}
  return isLanHost ? "Anfitrión" : ("Jugador " + myClientId.slice(-3).toUpperCase());
}

function saveGuestSession() {
  if (isLanHost) return;
  try {
    sessionStorage.setItem(
      SESSION_LAN_KEY,
      JSON.stringify({
        transport: netTransport,
        hostIp: lanHostIp,
        wsPort: lanWsPort,
        room: lanRoom,
        isTv: isTvMode,
        name: getMyName()
      })
    );
  } catch (_) {}
}

function clearGuestSession() {
  try { sessionStorage.removeItem(SESSION_LAN_KEY); } catch (_) {}
}

function syncTvBodyClass() {
  document.body.classList.toggle("tv-mode", lanMode && isTvMode);
}

function setConnStatus(status, label) {
  lanStatus = status;
  const textMap = {
    connected: "Conectado",
    connecting: "Conectando...",
    reconnecting: "Reconectando...",
    disconnected: "Desconectado"
  };
  const clsMap = {
    connected: "badge ok",
    connecting: "badge warn",
    reconnecting: "badge warn",
    disconnected: "badge err"
  };
  const finalLabel = label || textMap[status] || "";
  const finalCls = clsMap[status] || "badge neutral";

  const lobbyBadge = document.getElementById("lobbyConnBadge");
  if (lobbyBadge) {
    lobbyBadge.textContent = finalLabel || "Conectado";
    lobbyBadge.className = finalCls;
  }

  const pill = document.getElementById("globalConnPill");
  document.body.classList.toggle("lan-active", lanMode);
  syncTvBodyClass();
  if (pill) {
    if (!lanMode) {
      pill.style.display = "none";
    } else {
      pill.style.display = "inline-flex";
      pill.className = "global-conn-pill status-" + status;
      const dot = pill.querySelector(".conn-label");
      if (dot) dot.textContent = finalLabel;
    }
  }
}

function openLanMenu() {
  if (typeof isUpdateModalLocked === "function" && isUpdateModalLocked()) {
    if (typeof toast === "function") toast("Actualiza Drawdle para continuar", "warn");
    return;
  }
  showScreen("scrLan");
  try {
    const saved = localStorage.getItem("pp_name");
    if (saved) document.getElementById("myPlayerName").value = saved;
  } catch (_) {}

  const hostInput = document.getElementById("joinHostIp");
  if (hostInput && !hostInput.value) {
    const hn = location.hostname;
    if (hn && hn !== "localhost" && hn !== "127.0.0.1") {
      hostInput.value = hn;
    } else {
      try {
        const lastIp = localStorage.getItem(LAST_IP_KEY);
        if (lastIp) hostInput.value = lastIp;
      } catch (_) {}
    }
  }
}

function openOnlineMenu() {
  if (typeof isUpdateModalLocked === "function" && isUpdateModalLocked()) {
    if (typeof toast === "function") toast("Actualiza Drawdle para continuar", "warn");
    return;
  }
  showScreen("scrOnline");
  try {
    const saved = localStorage.getItem("pp_name");
    const inp = document.getElementById("onlinePlayerName");
    if (saved && inp) inp.value = saved;
  } catch (_) {}
  if (typeof checkAppUpdate === "function" && typeof lastUpdateCheckOk !== "undefined" && !lastUpdateCheckOk) {
    checkAppUpdate({ silent: true });
  }
}

function consumeOnlineInviteFromUrl() {
  let rawCode = "";
  try {
    const params = new URLSearchParams(location.search || "");
    rawCode = params.get("code") || "";
  } catch (_) {}
  const code = normalizeRoomCode(rawCode);
  if (code.length < 4) return false;

  const formatted = formatRoomCode(code);
  openOnlineMenu();
  const codeInp = document.getElementById("joinOnlineCode");
  if (codeInp) codeInp.value = formatted;
  const nameInp = document.getElementById("onlinePlayerName");
  if (nameInp && !nameInp.value.trim()) {
    setTimeout(() => { try { nameInp.focus(); } catch (_) {} }, 120);
  }
  toast(`Sala ${formatted} lista · escribe tu nombre y entra`, "ok");
  return true;
}

function updateOnlineCodeCard() {
  const card = document.getElementById("lobbyOnlineCodeCard");
  if (!card) return;
  const show = lanMode && netTransport === "online";
  card.style.display = show ? "flex" : "none";
  if (!show) return;

  const codeEl = document.getElementById("onlineRoomCodeText");
  if (codeEl) codeEl.textContent = formatRoomCode(lanRoom);

  const lockBadge = document.getElementById("onlineLockBadge");
  if (lockBadge) {
    lockBadge.textContent = onlineRoomLocked ? "Bloqueada" : "Abierta";
    lockBadge.className = onlineRoomLocked ? "badge warn" : "badge ok";
  }

  const lockBtn = document.getElementById("btnToggleRoomLock");
  if (lockBtn) {
    lockBtn.style.display = isLanHost ? "inline-flex" : "none";
    lockBtn.textContent = onlineRoomLocked ? "Desbloquear" : "Bloquear sala";
  }
}

function toggleOnlineRoomLock() {
  if (!lanMode || netTransport !== "online" || !isLanHost) return;
  onlineRoomLocked = !onlineRoomLocked;
  sendWs({ type: "room_control", room: lanRoom, locked: onlineRoomLocked });
  updateOnlineCodeCard();
  toast(onlineRoomLocked ? "Sala bloqueada para nuevos invitados" : "Sala abierta nuevamente", onlineRoomLocked ? "warn" : "ok");
}

function copyTextFallback(text, doneMsg) {
  const onDone = () => toast(doneMsg, "ok");
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    navigator.clipboard.writeText(text).then(onDone).catch(() => legacyCopy());
  } else {
    legacyCopy();
  }
  function legacyCopy() {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      onDone();
    } catch (_) {
      toast("No se pudo copiar el código", "warn");
    }
  }
}

function copyOnlineRoomCode() {
  if (!lanRoom) return;
  copyTextFallback(formatRoomCode(lanRoom), `Código copiado: ${formatRoomCode(lanRoom)}`);
}

async function shareOnlineInvite() {
  if (!lanRoom) return;
  const formatted = formatRoomCode(lanRoom);
  const inviteUrl = `https://${ONLINE_RELAY_HOST}/?code=${encodeURIComponent(lanRoom)}`;
  const shareText = `¡Únete a mi sala privada de Drawdle! Código: ${formatted}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: "Drawdle · Sala Privada", text: shareText, url: inviteUrl });
      return;
    } catch (_) {}
  }
  copyTextFallback(`${shareText}\n${inviteUrl}`, "Enlace e invitación copiados");
}

function setGuestHelpCopy(isOnline) {
  const titleEl = document.getElementById("guestHelpTitle");
  const descEl = document.getElementById("guestHelpDesc");
  const btnEl = document.getElementById("guestHelpBtn");
  if (titleEl) {
    titleEl.innerHTML = isOnline
      ? `Tardando en conectar a la sala <span id="guestHelpIp">${escapeHtml(formatRoomCode(lanRoom))}</span>`
      : `Tardando en conectar a <span id="guestHelpIp">${escapeHtml(lanHostIp || "---")}</span>`;
  }
  if (descEl) {
    descEl.textContent = isOnline
      ? "Verifica tu conexión a internet y confirma que el anfitrión tenga la sala abierta."
      : "Verifica que estés en el mismo Wi-Fi o Hotspot del anfitrión y desactiva datos móviles si bloquean la red local.";
  }
  if (btnEl) {
    btnEl.textContent = isOnline ? "Cambiar código" : "Corregir IP";
  }
}

function normalizeBuzzerSec(val) {
  const n = parseInt(val, 10);
  return (n === 5 || n === 8 || n === 12) ? n : 8;
}

function setOnlineRoomOption(targetId, val) {
  const inp = document.getElementById(targetId);
  if (!inp) return;
  inp.value = String(val);
  document.querySelectorAll(`.seg-group[data-target="${targetId}"] .seg-btn`).forEach((btn) => {
    const active = btn.getAttribute("data-val") === String(val);
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  if (typeof playTapCue === "function") playTapCue();
}

async function startOnlineHost() {
  clearGuestSession();
  intentionalDisconnect = false;
  netTransport = "online";
  isLanHost = true;
  isTvMode = false;
  lanMode = true;
  lanRoom = generatePrivateRoomCode();
  onlineRoomLocked = false;
  lobbyFormat = "teams";
  const flexInp = document.getElementById("onlineGuessFlex");
  const secInp = document.getElementById("onlineBuzzerSec");
  lobbyGuessFlex = (flexInp && flexInp.value === "strict") ? "strict" : "flexible";
  lobbyBuzzerSec = normalizeBuzzerSec(secInp ? secInp.value : 8);
  lanHostIp = "";
  myLanSecret = null;

  lobbyPlayers = [{
    id: myClientId,
    name: getMyName(),
    team: 0,
    host: true,
    online: true
  }];

  document.getElementById("lobbyQrCard").style.display = "none";
  document.getElementById("hostLobbyControls").style.display = "flex";
  document.getElementById("guestLobbyWait").style.display = "none";
  document.getElementById("guestConnHelp").style.display = "none";
  updateOnlineCodeCard();

  connectWs("", 0);
  renderLobby();
  showScreen("scrLobby");
  toast(`Sala privada creada: ${formatRoomCode(lanRoom)}`, "ok");
}

function joinOnlineRoom(tv) {
  const inp = document.getElementById("joinOnlineCode");
  const code = normalizeRoomCode(inp ? inp.value : "");
  if (code.length < 4) {
    toast("Escribe un código de sala válido (ej. K7M-4P2)", "warn");
    return;
  }
  if (inp) inp.value = formatRoomCode(code);
  try {
    if (location.search && location.search.includes("code=")) {
      const cleanUrl = new URL(location.href);
      cleanUrl.searchParams.delete("code");
      history.replaceState(null, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }
  } catch (_) {}

  intentionalDisconnect = false;
  netTransport = "online";
  isLanHost = false;
  isTvMode = !!tv;
  lanMode = true;
  lanRoom = code;
  onlineRoomLocked = false;
  lobbyFormat = "teams";
  lanHostIp = "";
  myLanSecret = null;

  const myName = getMyName();
  saveGuestSession();

  document.getElementById("lobbyQrCard").style.display = "none";
  document.getElementById("hostLobbyControls").style.display = "none";
  document.getElementById("guestConnHelp").style.display = "none";
  document.getElementById("guestLobbyWait").style.display = "block";
  document.getElementById("guestLobbyWait").textContent = tv
    ? "Modo TV conectado. Esperando a que el anfitrión inicie la partida..."
    : "Esperando a que el anfitrión elija el modo e inicie la partida...";
  updateOnlineCodeCard();

  clearTimeout(initialConnectTimer);
  initialConnectTimer = setTimeout(() => {
    if (lanMode && !isLanHost && lanStatus !== "connected") {
      setGuestHelpCopy(true);
      const help = document.getElementById("guestConnHelp");
      if (help) help.style.display = "flex";
    }
  }, 7000);

  connectWs("", 0);
  showScreen("scrLobby");
  toast(tv ? `Modo TV entrando a ${formatRoomCode(code)}...` : `Entrando como ${myName}...`);
}

function updateHostQrCard(info) {
  const noWifi = document.getElementById("noWifiWarning");
  const isLoopback = !info || !info.ip || info.ip === "127.0.0.1";
  if (noWifi) noWifi.style.display = isLoopback ? "flex" : "none";
  const urlEl = document.getElementById("lanUrlText");
  if (urlEl) urlEl.textContent = info.url;
  MiniQR.render(document.getElementById("qrCanvas"), info.url);
}

async function refreshHostNetwork() {
  const pl = getPlugin();
  if (!pl || typeof pl.getServerInfo !== "function") return;
  try {
    const info = await pl.getServerInfo();
    if (info && info.ip) {
      lanHostIp = info.ip;
      updateHostQrCard(info);
      if (info.ip === "127.0.0.1") {
        toast("Aún sin Wi-Fi o Zona Wi-Fi detectada", "warn");
      } else {
        toast(`IP actualizada: ${info.ip}`, "ok");
      }
    }
  } catch (_) {
    toast("No se pudo actualizar la IP", "err");
  }
}

async function startLanHost() {
  const plugin = getPlugin();
  if (!plugin) {
    toast("El servidor LAN se enciende desde el APK instalado en Android.", "warn");
    return;
  }
  try {
    const info = await plugin.startServer();
    clearGuestSession();
    intentionalDisconnect = false;
    netTransport = "lan";
    lanRoom = "SALA";
    onlineRoomLocked = false;
    lobbyFormat = "teams";
    lobbyGuessFlex = "flexible";
    lobbyBuzzerSec = 8;
    isLanHost = true;
    isTvMode = false;
    lanMode = true;
    lanHostIp = info.ip;
    lanWsPort = info.wsPort || 8081;
    myLanSecret = null;

    lobbyPlayers = [{
      id: myClientId,
      name: getMyName(),
      team: 0,
      host: true,
      online: true
    }];

    document.getElementById("lobbyQrCard").style.display = "flex";
    document.getElementById("hostLobbyControls").style.display = "flex";
    document.getElementById("guestLobbyWait").style.display = "none";
    document.getElementById("guestConnHelp").style.display = "none";
    updateOnlineCodeCard();
    updateHostQrCard(info);

    connectWs(lanHostIp, lanWsPort);
    renderLobby();
    showScreen("scrLobby");
    toast(info.ip === "127.0.0.1" ? "Enciende Wi-Fi o Zona Wi-Fi y pulsa Refrescar IP" : "Servidor LAN activo", info.ip === "127.0.0.1" ? "warn" : "ok");
  } catch (e) {
    toast("Error al iniciar servidor: " + e, "err");
  }
}

function joinLanRoom(tv) {
  if (!getPlugin() && location.protocol === "https:") {
    toast("Desde la web usa Sala Online (Privada). Para Sala LAN sin internet escanea el QR local del anfitrión.", "warn");
    return;
  }
  const rawIp = document.getElementById("joinHostIp").value || location.hostname;
  const ip = sanitizeHostIp(rawIp);
  if (!ip) {
    toast("Escribe la IP válida del anfitrión (ej. 192.168.1.15)", "warn");
    return;
  }
  document.getElementById("joinHostIp").value = ip;
  try { localStorage.setItem(LAST_IP_KEY, ip); } catch (_) {}

  intentionalDisconnect = false;
  netTransport = "lan";
  lanRoom = "SALA";
  onlineRoomLocked = false;
  lobbyFormat = "teams";
  isLanHost = false;
  isTvMode = !!tv;
  lanMode = true;
  lanHostIp = ip;
  lanWsPort = 8081;
  myLanSecret = null;

  const myName = getMyName();
  saveGuestSession();

  document.getElementById("lobbyQrCard").style.display = "none";
  document.getElementById("hostLobbyControls").style.display = "none";
  document.getElementById("guestConnHelp").style.display = "none";
  document.getElementById("guestLobbyWait").style.display = "block";
  document.getElementById("guestLobbyWait").textContent = tv
    ? "Modo TV conectado. Esperando a que el anfitrión inicie la partida..."
    : "Esperando a que el anfitrión elija el modo e inicie la partida...";
  updateOnlineCodeCard();

  clearTimeout(initialConnectTimer);
  initialConnectTimer = setTimeout(() => {
    if (lanMode && !isLanHost && lanStatus !== "connected") {
      setGuestHelpCopy(false);
      const help = document.getElementById("guestConnHelp");
      if (help) help.style.display = "flex";
    }
  }, 7000);

  connectWs(lanHostIp, lanWsPort);
  showScreen("scrLobby");
  toast(tv ? `Modo TV conectando como ${myName}...` : "Entrando a la sala...");
}

async function editHostIpFromLobby() {
  const wasOnline = netTransport === "online";
  await teardownLan();
  if (wasOnline) openOnlineMenu();
  else openLanMenu();
}

function restoreLanSessionIfPresent() {
  let saved = null;
  try {
    const raw = sessionStorage.getItem(SESSION_LAN_KEY);
    if (raw) saved = JSON.parse(raw);
  } catch (_) {}
  if (!saved) return false;

  const isOnline = saved.transport === "online" && Boolean(saved.room);
  if (!isOnline && !saved.hostIp) return false;

  intentionalDisconnect = false;
  netTransport = isOnline ? "online" : "lan";
  isLanHost = false;
  isTvMode = !!saved.isTv;
  lanMode = true;
  lanHostIp = isOnline ? "" : (sanitizeHostIp(saved.hostIp) || saved.hostIp);
  lanWsPort = saved.wsPort || 8081;
  lanRoom = isOnline ? normalizeRoomCode(saved.room) : (saved.room || "SALA");
  onlineRoomLocked = false;
  myLanSecret = null;
  if (saved.name) {
    const inp = document.getElementById("myPlayerName");
    const onlineInp = document.getElementById("onlinePlayerName");
    if (inp) inp.value = saved.name;
    if (onlineInp) onlineInp.value = saved.name;
    try { localStorage.setItem("pp_name", saved.name); } catch (_) {}
  }

  document.getElementById("lobbyQrCard").style.display = "none";
  document.getElementById("hostLobbyControls").style.display = "none";
  document.getElementById("guestLobbyWait").style.display = "block";
  updateOnlineCodeCard();
  setConnStatus("reconnecting", "Reconectando...");
  showScreen("scrLobby");
  connectWs(lanHostIp, lanWsPort);
  toast("Reconectando a tu partida...", "warn");
  return true;
}

/* ===================== WEBSOCKET TRANSPORT ===================== */
function sendWs(obj) {
  if (!lanMode || !ws || ws.readyState !== 1) return false;
  try {
    ws.send(JSON.stringify(obj));
    return true;
  } catch (e) {
    return false;
  }
}

function sendDrawWs(payload) {
  if (!lanMode) return false;
  return sendWs({ type: "draw", room: lanRoom, ...payload });
}

function sendAction(action, payload = {}) {
  if (!lanMode) return false;
  return sendWs({
    type: "action",
    room: lanRoom,
    clientId: myClientId,
    action,
    payload
  });
}

function sendSecretToClient(targetClientId, payload) {
  if (!lanMode || !isLanHost || !targetClientId) return;
  if (targetClientId === myClientId) {
    myLanSecret = payload;
    return;
  }
  sendWs({
    type: "secret",
    room: lanRoom,
    targetClientId,
    payload
  });
}

function clearRoomSecrets() {
  myLanSecret = null;
  if (!lanMode || !isLanHost) return;
  sendWs({ type: "secret", room: lanRoom, clearSecrets: true });
}

function broadcastState(stateObj, opts = {}) {
  if (!lanMode || !isLanHost) return;
  const appVersion = typeof FALLBACK_APP_VERSION === "string" ? FALLBACK_APP_VERSION : "1.4.0";
  const nextState = (stateObj && typeof stateObj === "object") ? { ...stateObj, appVersion } : stateObj;
  sendWs({
    type: "state",
    room: lanRoom,
    activeDrawerId: opts.activeDrawerId !== undefined ? opts.activeDrawerId : getCurrentActiveDrawerId(),
    clearDrawHistory: !!opts.clearDrawHistory,
    clearImpHistory: !!opts.clearImpHistory,
    clearSecrets: !!opts.clearSecrets,
    state: nextState
  });
}

function broadcastTick(payload) {
  if (!lanMode || !isLanHost) return;
  sendWs({ type: "tick", room: lanRoom, ...payload });
}

function broadcastMuseumItem(item) {
  if (!lanMode || !isLanHost) return;
  sendWs({ type: "museum_item", room: lanRoom, item });
}

function broadcastChat(item) {
  if (!lanMode || !isLanHost || !item) return;
  sendWs({ type: "chat", room: lanRoom, item });
}

function getCurrentActiveDrawerId() {
  if (typeof imp !== "undefined" && imp && imp.phase === "draw") {
    const cur = imp.players[imp.turnIdx];
    return cur ? cur.id : "";
  }
  if (typeof game !== "undefined" && game && game.phase === "draw") {
    const d = typeof getCurrentDrawer === "function" ? getCurrentDrawer() : null;
    return d ? d.id : "";
  }
  return "";
}

function startHeartbeat() {
  stopHeartbeat();
  lastRxAt = Date.now();
  heartbeatTimer = setInterval(() => {
    if (!lanMode || !ws || ws.readyState !== 1) return;
    if (Date.now() - lastRxAt > 11000) {
      try { ws.close(); } catch (_) {}
      return;
    }
    sendWs({ type: "ping", ts: Date.now() });
  }, 5000);
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function scheduleReconnect() {
  if (!lanMode || intentionalDisconnect || reconnectTimer) return;
  const delays = [1000, 2000, 3500, 4000];
  const delay = delays[Math.min(reconnectAttempts, delays.length - 1)];
  reconnectAttempts++;
  setConnStatus("reconnecting", "Reconectando...");
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (lanMode && !intentionalDisconnect) {
      connectWs(lanHostIp, lanWsPort);
    }
  }, delay);
}

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function connectWs(ip, port) {
  clearReconnectTimer();
  stopHeartbeat();
  if (ws) {
    const old = ws;
    ws = null;
    old.onclose = null;
    old.onmessage = null;
    old.onerror = null;
    try { old.close(); } catch (_) {}
  }

  setConnStatus(reconnectAttempts > 0 ? "reconnecting" : "connecting");

  try {
    const wsUrl = netTransport === "online"
      ? ((typeof window.__DRAW_ONLINE_WS_URL === "function" && window.__DRAW_ONLINE_WS_URL(lanRoom))
          || `wss://${ONLINE_RELAY_HOST}/ws?room=${encodeURIComponent(lanRoom)}`)
      : `ws://${ip}:${port}`;
    const socket = new WebSocket(wsUrl);
    ws = socket;

    socket.onopen = () => {
      if (ws !== socket) return;
      clearTimeout(initialConnectTimer);
      const help = document.getElementById("guestConnHelp");
      if (help) help.style.display = "none";
      reconnectAttempts = 0;
      lastRxAt = Date.now();
      setConnStatus("connected");
      startHeartbeat();

      sendWs({
        type: "join",
        room: lanRoom,
        clientId: myClientId,
        name: getMyName(),
        isHost: isLanHost,
        isTv: isTvMode,
        appVersion: typeof FALLBACK_APP_VERSION === "string" ? FALLBACK_APP_VERSION : "1.4.0"
      });

      if (isLanHost) {
        syncCurrentScreenToRoom();
      } else {
        sendAction("lobby_hello", {
          id: myClientId,
          name: getMyName(),
          tv: isTvMode
        });
      }
    };

    socket.onmessage = (ev) => {
      if (ws !== socket) return;
      lastRxAt = Date.now();
      try {
        const msg = JSON.parse(ev.data);
        handleWsMessage(msg);
      } catch (e) {}
    };

    socket.onerror = () => {};

    socket.onclose = () => {
      if (ws !== socket) return;
      stopHeartbeat();
      ws = null;
      if (intentionalDisconnect || !lanMode) {
        setConnStatus("idle");
        return;
      }
      setConnStatus("disconnected");
      scheduleReconnect();
    };
  } catch (e) {
    setConnStatus("disconnected");
    scheduleReconnect();
  }
}

function handleWsMessage(msg) {
  if (!msg || !msg.type) return;

  if (msg.type === "pong") return;

  if (msg.type === "room_error") {
    const errText = msg.message || "No se pudo entrar a la sala";
    const wasOnline = netTransport === "online";
    const needsUpdate = msg.code === "update_required";
    toast(errText, "err");
    teardownLan().then(() => {
      if (needsUpdate && typeof enforceMandatoryUpdateFromPeer === "function") {
        enforceMandatoryUpdateFromPeer(msg.minVersion || "");
        return;
      }
      if (wasOnline) openOnlineMenu();
      else openLanMenu();
    });
    return;
  }

  if (msg.type === "room_meta") {
    if (typeof msg.locked === "boolean") {
      onlineRoomLocked = msg.locked;
      updateOnlineCodeCard();
    }
    return;
  }

  if (msg.type === "chat") {
    if (!isLanHost && msg.item && typeof onGuessChatMessage === "function") {
      onGuessChatMessage(msg.item);
    }
    return;
  }

  if (msg.type === "secret" && msg.payload) {
    if (!isLanHost) {
      myLanSecret = msg.payload;
      if (typeof onSecretReceived === "function") onSecretReceived(msg.payload);
    }
    return;
  }

  if (msg.type === "presence") {
    handlePresenceMessage(msg);
    return;
  }

  if (msg.type === "draw_sync") {
    if (typeof applyDrawHistorySync === "function") {
      applyDrawHistorySync(msg.strokes || [], msg.impStrokes || []);
    }
    return;
  }

  if (msg.type === "tick") {
    if (!isLanHost && typeof applyRemoteTick === "function") {
      applyRemoteTick(msg);
    }
    return;
  }

  if (msg.type === "museum_item") {
    if (msg.item && msg.item.kind === "duel_entry") {
      if (typeof mergeDuelArtItem === "function") {
        mergeDuelArtItem(msg.item);
      }
      return;
    }
    if (!isLanHost && msg.item && typeof mergeMuseumItem === "function") {
      mergeMuseumItem(msg.item);
    }
    return;
  }

  if (msg.type === "state" && msg.state) {
    if (isLanHost) return;
    if (msg.clearSecrets) myLanSecret = null;
    if (msg.clearDrawHistory) {
      if (typeof forceFinishActiveStroke === "function") forceFinishActiveStroke();
      if (typeof clearCanvas === "function") clearCanvas(false);
    }
    if (msg.clearImpHistory) {
      if (typeof forceFinishActiveStroke === "function") forceFinishActiveStroke();
      if (typeof resetImpCanvasLocal === "function") resetImpCanvasLocal();
    }
    applyRemoteState(msg.state);
    return;
  }

  if (msg.type === "action" && isLanHost) {
    if (typeof handleClientAction === "function") {
      handleClientAction(msg);
    }
    return;
  }

  if (msg.type === "draw") {
    if (msg.action === "imp_chunk" || msg.action === "imp_stroke") {
      if (typeof handleImpRemoteDraw === "function") handleImpRemoteDraw(msg);
    } else {
      if (typeof handleRemoteBoardDraw === "function") handleRemoteBoardDraw(msg);
    }
  }
}

function applyRemoteState(st) {
  if (!st) return;
  if (
    st.appVersion &&
    typeof compareSemver === "function" &&
    typeof FALLBACK_APP_VERSION === "string" &&
    compareSemver(st.appVersion, FALLBACK_APP_VERSION) > 0 &&
    typeof enforceMandatoryUpdateFromPeer === "function"
  ) {
    enforceMandatoryUpdateFromPeer(st.appVersion);
    return;
  }
  if (!st.screen) return;

  if (typeof st.lobbyFormat === "string") {
    lobbyFormat = st.lobbyFormat === "individual" ? "individual" : "teams";
  }
  if (typeof st.lobbyGuessFlex === "string") {
    lobbyGuessFlex = st.lobbyGuessFlex === "strict" ? "strict" : "flexible";
  }
  if (st.lobbyBuzzerSec !== undefined) {
    lobbyBuzzerSec = normalizeBuzzerSec(st.lobbyBuzzerSec);
  }

  if (Array.isArray(st.lobbyPlayers)) {
    lobbyPlayers = st.lobbyPlayers;
    const me = lobbyPlayers.find((p) => p.id === myClientId);
    if (me) isTvMode = me.team === -1;
    syncTvBodyClass();
  }

  if (Array.isArray(st.museumGallery) && typeof setMuseumGalleryFromSync === "function") {
    setMuseumGalleryFromSync(st.museumGallery);
  }

  if (st.screen === "lobby") {
    myLanSecret = null;
    if (typeof stopAllGameTimers === "function") stopAllGameTimers();
    if (typeof stopConfetti === "function") stopConfetti();
    if (typeof forceFinishActiveStroke === "function") forceFinishActiveStroke();
    if (typeof exitDrawFs === "function") exitDrawFs();
    if (typeof clearCanvas === "function") clearCanvas(false);
    if (typeof resetImpCanvasLocal === "function") resetImpCanvasLocal();
    if (typeof resetDuelLocalState === "function") resetDuelLocalState();
    if (typeof closeWhoGuessedModal === "function") closeWhoGuessedModal();
    const sumOv = document.getElementById("turnSummaryOverlay");
    if (sumOv) sumOv.classList.remove("open");
    document.body.classList.remove("game-drawing");
    if (typeof game !== "undefined") game = null;
    if (typeof imp !== "undefined") imp = null;
    if (typeof duel !== "undefined") duel = null;
    renderLobby();
    showScreen("scrLobby");
  } else if (st.screen === "game" && st.game) {
    if (typeof applyRemoteGameState === "function") {
      applyRemoteGameState(st.game);
    }
  } else if (st.screen === "impostor" && st.imp) {
    if (typeof applyRemoteImpostorState === "function") {
      applyRemoteImpostorState(st.imp);
    }
  } else if (st.screen === "duel" && st.duel) {
    if (typeof applyRemoteDuelState === "function") {
      applyRemoteDuelState(st.duel);
    }
  } else if (st.screen === "win" && st.win) {
    if (st.winAwards && typeof setWinAwardsFromSync === "function") {
      setWinAwardsFromSync(st.winAwards);
    }
    if (typeof showWinScreen === "function") {
      showWinScreen(st.win.title, st.win.stats);
    }
  }
}

/* ===================== PRESENCE & ANTI-GHOST LOBBY ===================== */
function handlePresenceMessage(msg) {
  if (!msg.event) return;

  if (msg.event === "host_disconnected") {
    if (!isLanHost) {
      setConnStatus("reconnecting", "Anfitrión reconectando...");
      toast("El anfitrión perdió conexión momentáneamente...", "warn");
    }
    return;
  }
  if (msg.event === "host_reconnected") {
    if (!isLanHost) {
      setConnStatus("connected");
      toast("Anfitrión reconectado", "ok");
      sendAction("lobby_hello", { id: myClientId, name: getMyName(), tv: isTvMode });
    }
    return;
  }

  if (!isLanHost) return;

  if (msg.event === "roster_sync" && Array.isArray(msg.connectedIds)) {
    const onlineSet = new Set(msg.connectedIds);
    lobbyPlayers.forEach((p) => {
      if (!p.host) p.online = onlineSet.has(p.id);
    });
    renderLobby();
    return;
  }

  if (msg.event === "player_connected" && msg.clientId) {
    cancelDisconnectTimer(msg.clientId);
    const existing = lobbyPlayers.find((p) => p.id === msg.clientId);
    if (existing) {
      existing.online = true;
      if (msg.name) existing.name = deduplicateName(msg.name, msg.clientId);
      syncMemberOnlineStatus(msg.clientId, true);
      if (!isMatchActive()) renderLobby();
      toast(`${existing.name} se reconectó`, "ok");
    } else {
      registerIncomingPlayer({
        id: msg.clientId,
        name: msg.name || "Jugador",
        tv: !!msg.isTv
      });
    }
    syncCurrentScreenToRoom({ includeMuseum: true, reSendSecretsFor: msg.clientId });
    return;
  }

  if (msg.event === "player_left" && msg.clientId) {
    const p = lobbyPlayers.find((x) => x.id === msg.clientId);
    if (!p || p.host) return;
    p.online = false;
    syncMemberOnlineStatus(msg.clientId, false);

    if (isMatchActive()) {
      if (typeof onMatchPlayerPresenceChanged === "function") {
        onMatchPlayerPresenceChanged(p);
      }
    } else {
      renderLobby();
      broadcastLobbyState();
      cancelDisconnectTimer(msg.clientId);
      const tm = setTimeout(() => {
        lobbyDisconnectTimers.delete(msg.clientId);
        const cur = lobbyPlayers.find((x) => x.id === msg.clientId);
        if (cur && !cur.online && !isMatchActive()) {
          lobbyPlayers = lobbyPlayers.filter((x) => x.id !== msg.clientId);
          renderLobby();
          broadcastLobbyState();
          toast(`${cur.name} salió de la sala`);
        }
      }, 8000);
      lobbyDisconnectTimers.set(msg.clientId, tm);
    }
  }
}

function deduplicateName(rawName, selfId) {
  const base = String(rawName || "Jugador").trim().slice(0, 20) || "Jugador";
  const taken = new Set(
    lobbyPlayers.filter((p) => p.id !== selfId).map((p) => p.name.toLowerCase())
  );
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} (${n})`.toLowerCase())) n++;
  return `${base} (${n})`;
}

function cancelDisconnectTimer(clientId) {
  const tm = lobbyDisconnectTimers.get(clientId);
  if (tm) {
    clearTimeout(tm);
    lobbyDisconnectTimers.delete(clientId);
  }
}

function clearAllDisconnectTimers() {
  lobbyDisconnectTimers.forEach((tm) => clearTimeout(tm));
  lobbyDisconnectTimers.clear();
}

function syncMemberOnlineStatus(clientId, online) {
  if (typeof game !== "undefined" && game && Array.isArray(game.teams)) {
    game.teams.forEach((t) => {
      (t.members || []).forEach((m) => {
        if (m.id === clientId) m.online = online;
      });
    });
  }
  if (typeof imp !== "undefined" && imp && Array.isArray(imp.players)) {
    imp.players.forEach((p) => {
      if (p.id === clientId) p.online = online;
    });
  }
  if (typeof duel !== "undefined" && duel && Array.isArray(duel.players)) {
    duel.players.forEach((p) => {
      if (p.id === clientId) p.online = online;
    });
  }
}

function isMatchActive() {
  const scrGame = document.getElementById("scrGame");
  const scrImp = document.getElementById("scrImpostor");
  const scrDuel = document.getElementById("scrDuel");
  const scrWin = document.getElementById("scrWin");
  return (
    (scrGame && scrGame.classList.contains("active")) ||
    (scrImp && scrImp.classList.contains("active")) ||
    (scrDuel && scrDuel.classList.contains("active")) ||
    (scrWin && scrWin.classList.contains("active"))
  );
}

function syncCurrentScreenToRoom(opts = {}) {
  if (!isLanHost) return;
  const scrGame = document.getElementById("scrGame");
  const scrImp = document.getElementById("scrImpostor");
  const scrDuel = document.getElementById("scrDuel");
  const scrWin = document.getElementById("scrWin");

  if (scrGame && scrGame.classList.contains("active") && typeof game !== "undefined" && game) {
    syncGameState({ includeMuseum: !!opts.includeMuseum });
    if (opts.reSendSecretsFor && typeof sendActiveBoardSecretIfMatch === "function") {
      sendActiveBoardSecretIfMatch(opts.reSendSecretsFor);
    }
  } else if (scrImp && scrImp.classList.contains("active") && typeof imp !== "undefined" && imp) {
    syncImpostorState();
    if (opts.reSendSecretsFor && typeof sendImpostorSecretTo === "function") {
      sendImpostorSecretTo(opts.reSendSecretsFor);
    }
  } else if (scrDuel && scrDuel.classList.contains("active") && typeof duel !== "undefined" && duel) {
    if (typeof syncDuelState === "function") syncDuelState();
    if (duel.phase === "reveal" && typeof broadcastDuelArtForCurrentRound === "function") {
      broadcastDuelArtForCurrentRound();
    }
  } else if (scrWin && scrWin.classList.contains("active") && typeof lastWinPayload !== "undefined" && lastWinPayload) {
    broadcastState({
      screen: "win",
      win: lastWinPayload,
      lobbyPlayers,
      museumGallery: typeof museumGallery !== "undefined" ? museumGallery : [],
      winAwards: typeof winAwards !== "undefined" ? winAwards : null
    });
  } else {
    broadcastLobbyState();
  }
}

/* ===================== LOBBY MANAGEMENT ===================== */
function registerIncomingPlayer(player) {
  if (!player || !player.id) return;
  cancelDisconnectTimer(player.id);

  const ex = lobbyPlayers.find((p) => p.id === player.id);
  if (ex) {
    ex.name = deduplicateName(player.name || ex.name, player.id);
    ex.online = true;
    if (typeof player.tv === "boolean" && !isMatchActive()) {
      if (player.tv) ex.team = -1;
      else if (ex.team === -1) ex.team = pickSmallestTeam();
    }
    syncMemberOnlineStatus(player.id, true);
  } else {
    const assigned = player.tv ? -1 : pickSmallestTeam();
    const safeName = deduplicateName(player.name || "Jugador", player.id);
    lobbyPlayers.push({
      id: player.id,
      name: safeName,
      team: assigned,
      host: false,
      online: true
    });
    beep(640, 0.08);
    toast(`${safeName} entró a la sala`, "ok");
  }

  if (!isMatchActive()) {
    renderLobby();
    broadcastLobbyState();
  }
}

function removeLobbyPlayerExplicit(clientId) {
  cancelDisconnectTimer(clientId);
  const target = lobbyPlayers.find((p) => p.id === clientId);
  if (!target || target.host) return;
  lobbyPlayers = lobbyPlayers.filter((p) => p.id !== clientId);
  if (!isMatchActive()) {
    renderLobby();
    broadcastLobbyState();
    toast(`${target.name} abandonó la sala`);
  }
}

function pickSmallestTeam() {
  const sel = document.getElementById("lobbyTeamCount");
  const tc = sel ? parseInt(sel.value, 10) || 2 : 2;
  const counts = new Array(tc).fill(0);
  lobbyPlayers.forEach((p) => {
    if (p.team >= 0 && p.team < tc) counts[p.team]++;
  });
  return counts.indexOf(Math.min(...counts));
}

function autoAssignLobbyTeams() {
  const tc = parseInt(document.getElementById("lobbyTeamCount").value, 10) || 2;
  const active = lobbyPlayers.filter((p) => p.team !== -1).sort(() => Math.random() - 0.5);
  active.forEach((p, idx) => {
    p.team = idx % tc;
  });
  renderLobby();
  broadcastLobbyState();
  toast("Equipos repartidos", "ok");
}

function setPlayerTeamManual(id, val) {
  const p = lobbyPlayers.find((x) => x.id === id);
  if (!p) return;
  p.team = parseInt(val, 10);
  renderLobby();
  broadcastLobbyState();
}

function normalizeActiveLobbyTeams() {
  const usedSorted = [...new Set(lobbyPlayers.filter((p) => p.team >= 0).map((p) => p.team))].sort((a, b) => a - b);
  if (usedSorted.length === 0) return 2;
  let changed = false;
  const map = {};
  usedSorted.forEach((oldIdx, newIdx) => {
    map[oldIdx] = newIdx;
    if (oldIdx !== newIdx) changed = true;
  });
  if (changed) {
    lobbyPlayers.forEach((p) => {
      if (p.team >= 0 && map[p.team] !== undefined) p.team = map[p.team];
    });
    renderLobby();
    broadcastLobbyState();
  }
  return usedSorted.length;
}

function setLobbyFormat(fmt) {
  if (!isLanHost) return;
  lobbyFormat = fmt === "individual" ? "individual" : "teams";
  if (typeof playTapCue === "function") playTapCue();
  renderLobby();
  broadcastLobbyState();
}

function setLobbyGuessFlex(val) {
  if (!isLanHost) return;
  lobbyGuessFlex = val === "strict" ? "strict" : "flexible";
  if (typeof playTapCue === "function") playTapCue();
  renderLobby();
  broadcastLobbyState();
}

function setLobbyBuzzerSec(val) {
  if (!isLanHost) return;
  lobbyBuzzerSec = normalizeBuzzerSec(val);
  if (typeof playTapCue === "function") playTapCue();
  renderLobby();
  broadcastLobbyState();
}

function renderLobby() {
  const activePlayers = lobbyPlayers.filter((p) => p.team !== -1);
  const isInd = lobbyFormat === "individual";
  const countEl = document.getElementById("lobbyCount");
  if (countEl) countEl.textContent = lobbyPlayers.length;

  document.querySelectorAll("#lobbyFormatSeg .seg-btn").forEach((btn) => {
    const active = btn.getAttribute("data-val") === lobbyFormat;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  document.querySelectorAll("#lobbyGuessFlexSeg .seg-btn").forEach((btn) => {
    const active = btn.getAttribute("data-val") === lobbyGuessFlex;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  document.querySelectorAll("#lobbyBuzzerSecSeg .seg-btn").forEach((btn) => {
    const active = btn.getAttribute("data-val") === String(lobbyBuzzerSec);
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  const tcRow = document.getElementById("lobbyTeamCountRow");
  if (tcRow) tcRow.style.display = isInd ? "none" : "flex";
  const autoBtn = document.getElementById("btnAutoAssignTeams");
  if (autoBtn) autoBtn.style.display = isInd ? "none" : "inline-flex";

  const chip = document.getElementById("lobbyModeChip");
  if (chip) {
    if (isInd && activePlayers.length >= 2) {
      chip.textContent = activePlayers.length === 2 ? "Individual · 1v1" : `Individual · ${activePlayers.length} listos`;
      chip.className = "badge purp";
    } else if (activePlayers.length === 2) {
      chip.textContent = "Duelo 1v1";
      chip.className = "badge ok";
    } else if (activePlayers.length >= 3) {
      chip.textContent = `${activePlayers.length} listos`;
      chip.className = "badge ok";
    } else {
      chip.textContent = "Esperando...";
      chip.className = "badge neutral";
    }
  }

  const summaryEl = document.getElementById("lobbyTeamSummary");
  if (summaryEl) {
    const parts = [];
    let tvCount = 0;
    if (isInd) {
      lobbyPlayers.forEach((p) => { if (p.team === -1) tvCount++; });
      parts.push(`<span class="badge purp">Todos contra todos (${activePlayers.length})</span>`);
    } else {
      const counts = [0, 0, 0, 0];
      lobbyPlayers.forEach((p) => {
        if (p.team >= 0 && p.team < 4) counts[p.team]++;
        else if (p.team === -1) tvCount++;
      });
      counts.forEach((c, idx) => {
        if (c > 0) {
          parts.push(`<span class="badge" style="background:${TEAM_COLORS[idx]}1f;color:${TEAM_COLORS[idx]}">Eq ${idx + 1}: ${c}</span>`);
        }
      });
    }
    if (tvCount > 0) parts.push(`<span class="badge neutral">TV: ${tvCount}</span>`);
    parts.push(`<span class="badge cyan">${lobbyGuessFlex === "strict" ? "Ortografía exacta" : "Ortografía flexible"}</span>`);
    parts.push(`<span class="badge warn">¡Yo la sé! ${lobbyBuzzerSec}s</span>`);
    summaryEl.innerHTML = parts.join("");
  }

  const roster = document.getElementById("lobbyRoster");
  if (roster) {
    let activeIdx = 0;
    roster.innerHTML = lobbyPlayers.map((p) => {
      const online = p.online !== false;
      const isTv = p.team === -1;
      const myActiveNum = isTv ? -1 : ++activeIdx;
      const col = isTv
        ? "#64748B"
        : (isInd ? IMPOSTOR_COLORS[(myActiveNum - 1) % IMPOSTOR_COLORS.length] : TEAM_COLORS[p.team % 4]);
      const lbl = isTv ? "Modo TV" : (isInd ? `#${myActiveNum}` : `Equipo ${p.team + 1}`);
      const ctrl = isLanHost
        ? (isInd
            ? `<select aria-label="Rol de ${escapeHtml(p.name)}" onchange="setPlayerTeamManual('${escapeHtml(p.id)}', this.value)">
                <option value="0" ${!isTv ? "selected" : ""}>Jugador</option>
                <option value="-1" ${isTv ? "selected" : ""}>Modo TV</option>
              </select>`
            : `<select aria-label="Equipo de ${escapeHtml(p.name)}" onchange="setPlayerTeamManual('${escapeHtml(p.id)}', this.value)">
                <option value="0" ${p.team === 0 ? "selected" : ""}>Equipo 1</option>
                <option value="1" ${p.team === 1 ? "selected" : ""}>Equipo 2</option>
                <option value="2" ${p.team === 2 ? "selected" : ""}>Equipo 3</option>
                <option value="3" ${p.team === 3 ? "selected" : ""}>Equipo 4</option>
                <option value="-1" ${p.team === -1 ? "selected" : ""}>Modo TV</option>
              </select>`)
        : `<span class="badge" style="background:${col}1f;color:${col}">${lbl}</span>`;
      return `<div class="roster-row ${online ? "" : "is-offline"}">
        <div class="row" style="gap:8px;min-width:0;flex:1">
          <span class="player-dot" style="background:${online ? col : "#94A3B8"}"></span>
          <div style="min-width:0">
            <strong class="roster-name">${escapeHtml(p.name)}${p.host ? " · Host" : ""}${p.id === myClientId ? " (Tú)" : ""}</strong>
            ${online ? "" : `<div class="roster-offline-tag">Reconectando...</div>`}
          </div>
        </div>
        ${ctrl}
      </div>`;
    }).join("");
  }
}

function broadcastLobbyState() {
  if (!isLanHost) return;
  broadcastState({ screen: "lobby", lobbyPlayers, lobbyFormat, lobbyGuessFlex, lobbyBuzzerSec }, { activeDrawerId: "", clearSecrets: true });
}

function goSetupFromLobby() {
  const activeCount = lobbyPlayers.filter((p) => p.team >= 0).length;
  if (activeCount < 2) {
    toast("Se necesitan al menos 2 jugadores activos para iniciar", "warn");
    return;
  }
  const fmtEl = document.getElementById("cfgPlayFormat");
  if (fmtEl) fmtEl.value = lobbyFormat;
  const flexEl = document.getElementById("cfgGuessFlex");
  if (flexEl) flexEl.value = lobbyGuessFlex;
  const secEl = document.getElementById("cfgBuzzerSec");
  if (secEl) secEl.value = String(lobbyBuzzerSec);
  if (typeof syncSetupSegments === "function") syncSetupSegments();

  if (lobbyFormat === "teams") {
    let usedCount = normalizeActiveLobbyTeams();
    if (usedCount < 2) {
      autoAssignLobbyTeams();
      usedCount = normalizeActiveLobbyTeams();
    }
    document.getElementById("cfgTeams").value = String(Math.max(2, Math.min(4, usedCount)));
  }
  openSetup("lan");
}

async function leaveLobby() {
  if (lanMode && !isLanHost) {
    sendAction("lobby_leave", { id: myClientId });
  }
  await teardownLan();
  showScreen("scrHome");
}

async function teardownLan() {
  clearTimeout(initialConnectTimer);
  intentionalDisconnect = true;
  clearReconnectTimer();
  stopHeartbeat();
  clearAllDisconnectTimers();
  clearGuestSession();
  myLanSecret = null;
  if (typeof stopAllGameTimers === "function") stopAllGameTimers();
  if (typeof clearGuessChat === "function") clearGuessChat();
  if (typeof lastAutoFsKey !== "undefined") lastAutoFsKey = "";

  if (isLanHost && netTransport === "lan") {
    const pl = getPlugin();
    if (pl) await pl.stopServer().catch(() => {});
  }
  if (isLanHost && netTransport === "online") {
    sendWs({ type: "room_control", room: lanRoom, close: true });
  }
  if (ws) {
    const old = ws;
    ws = null;
    old.onclose = null;
    try { old.close(1000, "leave"); } catch (_) {}
  }
  lanMode = false;
  netTransport = "lan";
  lanRoom = "SALA";
  onlineRoomLocked = false;
  lobbyFormat = "teams";
  lobbyGuessFlex = "flexible";
  lobbyBuzzerSec = 8;
  isLanHost = false;
  isTvMode = false;
  lobbyPlayers = [];
  updateOnlineCodeCard();
  syncTvBodyClass();
  setConnStatus("idle");
}
