import { DurableObject } from "cloudflare:workers";

const ROOM_CODE_RE = /^[A-Z0-9]{4,12}$/;
const MAX_DRAW_HISTORY = 500;
const MAX_IMP_HISTORY = 200;
const MAX_MESSAGE_BYTES = 256 * 1024;
const IDLE_CLEANUP_MS = 5 * 60 * 1000;
const MIN_APP_VERSION = "1.3.3";

function compareSemver(a, b) {
  const sA = String(a || "").replace(/^v/i, "").trim();
  const sB = String(b || "").replace(/^v/i, "").trim();
  if (!/^\d+(?:\.\d+){0,2}/.test(sA)) return -1;
  if (!/^\d+(?:\.\d+){0,2}/.test(sB)) return 1;
  const pa = sA.split(".").map((x) => parseInt(x, 10) || 0);
  const pb = sB.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

function normalizeRoomCode(raw) {
  return String(raw || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
}

function formatRoomCode(code) {
  const clean = normalizeRoomCode(code);
  if (clean.length === 6) return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  return clean;
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInvitePage(rawCode) {
  const code = normalizeRoomCode(rawCode);
  const valid = ROOM_CODE_RE.test(code);
  const formatted = valid ? formatRoomCode(code) : "";
  const safeCode = escapeHtml(formatted);
  const safeRaw = escapeHtml(code);

  const codeBlock = valid
    ? `
      <div class="code-box" id="roomCode">${safeCode}</div>
      <button type="button" class="btn-primary" id="copyBtn" data-code="${safeRaw}">Copiar código</button>
      <p class="hint">Abre <strong>Drawdle</strong> → <strong>Sala Online (Privada)</strong> y pega este código para unirte.</p>
    `
    : `
      <p class="hint">Este servidor gestiona salas privadas efímeras de <strong>Drawdle</strong>.</p>
      <p class="subhint">Crea o únete a una sala desde la app: <strong>Sala Online (Privada)</strong>.</p>
    `;

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Drawdle · Sala Online Privada</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0F172A;
      background-color: #F5F7FA;
      background-image: radial-gradient(#CBD5E1 1.2px, transparent 1.2px);
      background-size: 20px 20px;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: #FFFFFF;
      border: 2px solid #0F172A;
      border-radius: 20px;
      padding: 28px 24px;
      text-align: center;
      box-shadow: 0 8px 0 #CBD5E1;
    }
    .brand {
      display: inline-block;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #0EA5E9;
      background: #E0F2FE;
      border: 1.5px solid #7DD3FC;
      border-radius: 999px;
      padding: 4px 12px;
      margin-bottom: 12px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 28px;
      font-weight: 900;
      letter-spacing: -0.03em;
    }
    .code-box {
      margin: 20px 0 14px;
      padding: 16px 12px;
      border-radius: 16px;
      border: 2px dashed #0EA5E9;
      background: #F0F9FF;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 32px;
      font-weight: 900;
      letter-spacing: 0.14em;
      color: #0F172A;
      user-select: all;
    }
    .btn-primary {
      width: 100%;
      border: 2px solid #0F172A;
      border-radius: 14px;
      background: #10B981;
      color: #FFFFFF;
      font-size: 16px;
      font-weight: 800;
      padding: 12px 18px;
      cursor: pointer;
      box-shadow: 0 4px 0 #059669;
    }
    .btn-primary:active {
      transform: translateY(2px);
      box-shadow: 0 2px 0 #059669;
    }
    .btn-secondary {
      display: inline-block;
      width: 100%;
      margin-top: 10px;
      text-decoration: none;
      border: 2px solid #0F172A;
      border-radius: 14px;
      background: #FFFFFF;
      color: #0F172A;
      font-size: 14px;
      font-weight: 800;
      padding: 10px 16px;
      box-shadow: 0 3px 0 #CBD5E1;
    }
    .btn-secondary:active {
      transform: translateY(2px);
      box-shadow: 0 1px 0 #CBD5E1;
    }
    .hint {
      margin: 18px 0 0;
      font-size: 14px;
      line-height: 1.5;
      color: #334155;
    }
    .subhint {
      margin: 8px 0 0;
      font-size: 13px;
      color: #64748B;
    }
    .footer {
      margin-top: 22px;
      font-size: 11px;
      font-weight: 700;
      color: #94A3B8;
      letter-spacing: 0.04em;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="brand">Sala Privada Online</div>
    <h1>Drawdle</h1>
    ${codeBlock}
    <a class="btn-secondary" href="https://github.com/kerotoor-max/pictopaint-lan/releases/latest/download/Drawdle.apk" target="_blank" rel="noopener noreferrer">Instalar APK (Android)</a>
    <div class="footer">powered by tskt</div>
  </main>
  <script>
    (function () {
      var btn = document.getElementById("copyBtn");
      if (!btn) return;
      btn.addEventListener("click", function () {
        var code = btn.getAttribute("data-code") || "";
        if (!code) return;
        function done() {
          btn.textContent = "Código copiado";
          setTimeout(function () { btn.textContent = "Copiar código"; }, 1800);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).then(done).catch(fallback);
        } else {
          fallback();
        }
        function fallback() {
          var ta = document.createElement("textarea");
          ta.value = code;
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand("copy"); } catch (e) {}
          document.body.removeChild(ta);
          done();
        }
      });
    })();
  </script>
</body>
</html>`;
}

export class DrawdleRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.roomActive = false;
    this.locked = false;
    this.knownClientIds = new Set();
    this.lastState = null;
    this.drawHistory = [];
    this.impHistory = [];
    this.activeDrawerId = "";
    this.lastSecrets = new Map();
    this.roomCode = "";

    // Restore ephemeral live state across Cloudflare Durable Object WebSocket hibernation.
    for (const ws of this.getActiveSockets()) {
      const meta = this.getMeta(ws);
      if (meta.room && ROOM_CODE_RE.test(meta.room)) {
        this.roomCode = meta.room;
      }
      if (meta.clientId) {
        this.knownClientIds.add(meta.clientId);
      }
      if (meta.joined && meta.isHost) {
        this.roomActive = true;
        if (typeof meta.locked === "boolean") {
          this.locked = meta.locked;
        }
      }
    }
  }

  async fetch(request) {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const url = new URL(request.url);
    const code = normalizeRoomCode(url.searchParams.get("room"));
    if (ROOM_CODE_RE.test(code)) {
      this.roomCode = code;
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      joined: false,
      isHost: false,
      clientId: "",
      name: "",
      isTv: false,
      room: this.roomCode
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  getMeta(ws) {
    try {
      return ws.deserializeAttachment() || {};
    } catch {
      return {};
    }
  }

  setMeta(ws, meta) {
    try {
      ws.serializeAttachment(meta);
    } catch {
      // Ignore closed socket metadata errors.
    }
  }

  safeSend(ws, obj) {
    try {
      ws.send(typeof obj === "string" ? obj : JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  safeClose(ws, code = 1000, reason = "") {
    try {
      ws.close(code, reason);
    } catch {
      // Ignore already-closed sockets.
    }
  }

  getActiveSockets() {
    return this.ctx.getWebSockets();
  }

  findHostSocket(excludeWs = null) {
    for (const ws of this.getActiveSockets()) {
      if (ws === excludeWs) continue;
      const meta = this.getMeta(ws);
      if (meta.joined && meta.isHost) return ws;
    }
    return null;
  }

  hasOtherSocketForClient(clientId, excludeWs) {
    if (!clientId) return false;
    for (const ws of this.getActiveSockets()) {
      if (ws === excludeWs) continue;
      const meta = this.getMeta(ws);
      if (meta.joined && meta.clientId === clientId) return true;
    }
    return false;
  }

  broadcastAll(obj, excludeWs = null) {
    const raw = typeof obj === "string" ? obj : JSON.stringify(obj);
    for (const ws of this.getActiveSockets()) {
      if (ws === excludeWs) continue;
      const meta = this.getMeta(ws);
      if (!meta.joined) continue;
      this.safeSend(ws, raw);
    }
  }

  broadcastRoomMeta() {
    const msg = {
      type: "room_meta",
      room: this.roomCode,
      locked: this.locked,
      active: this.roomActive
    };
    this.broadcastAll(msg);
  }

  sendToHost(obj) {
    const hostWs = this.findHostSocket();
    if (hostWs) return this.safeSend(hostWs, obj);
    return false;
  }

  getConnectedRosterIds() {
    const seen = new Set();
    for (const ws of this.getActiveSockets()) {
      const meta = this.getMeta(ws);
      if (!meta.joined || meta.isHost || !meta.clientId) continue;
      seen.add(meta.clientId);
    }
    return Array.from(seen);
  }

  async scheduleIdleCleanupIfEmpty() {
    if (this.getActiveSockets().length === 0) {
      await this.ctx.storage.setAlarm(Date.now() + IDLE_CLEANUP_MS);
    }
  }

  async alarm() {
    if (this.getActiveSockets().length > 0) return;
    this.roomActive = false;
    this.locked = false;
    this.knownClientIds.clear();
    this.lastState = null;
    this.drawHistory = [];
    this.impHistory = [];
    this.activeDrawerId = "";
    this.lastSecrets.clear();
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string") return;
    if (message.length > MAX_MESSAGE_BYTES) return;

    let msg;
    try {
      msg = JSON.parse(message);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;

    const type = msg.type;
    if (type === "ping") {
      this.safeSend(ws, { type: "pong", ts: msg.ts || Date.now() });
      return;
    }

    if (type === "join") {
      await this.handleJoin(ws, msg);
      return;
    }

    const meta = this.getMeta(ws);
    if (!meta.joined) return;

    if (type === "room_control") {
      if (!meta.isHost) return;
      if (msg.close === true) {
        for (const peer of this.getActiveSockets()) {
          if (peer === ws) continue;
          const peerMeta = this.getMeta(peer);
          if (peerMeta.joined) {
            this.safeSend(peer, {
              type: "room_error",
              code: "room_closed",
              message: "El anfitrión cerró la sala."
            });
            this.safeClose(peer, 4002, "room_closed");
          }
        }
        this.roomActive = false;
        this.locked = false;
        this.knownClientIds.clear();
        this.lastState = null;
        this.drawHistory = [];
        this.impHistory = [];
        this.activeDrawerId = "";
        this.lastSecrets.clear();
        this.setMeta(ws, { ...meta, locked: false });
        return;
      }
      if (typeof msg.locked === "boolean") {
        this.locked = msg.locked;
        this.setMeta(ws, { ...meta, locked: this.locked });
      }
      this.broadcastRoomMeta();
      return;
    }

    if (type === "state") {
      if (!meta.isHost) return;
      this.lastState = msg.state !== undefined ? msg.state : null;
      if (typeof msg.activeDrawerId === "string") {
        this.activeDrawerId = msg.activeDrawerId;
      }
      if (msg.clearDrawHistory) {
        this.drawHistory = [];
      }
      if (msg.clearImpHistory) {
        this.impHistory = [];
      }
      if (msg.clearSecrets) {
        this.lastSecrets.clear();
      }
      this.broadcastAll(message, ws);
      return;
    }

    if (type === "secret") {
      if (!meta.isHost) return;
      if (msg.clearSecrets) {
        this.lastSecrets.clear();
        return;
      }
      const targetId = String(msg.targetClientId || msg.targetId || "").trim();
      if (!targetId) return;
      if (msg.payload === null || msg.payload === undefined) {
        this.lastSecrets.delete(targetId);
      } else {
        this.lastSecrets.set(targetId, message);
      }
      for (const peer of this.getActiveSockets()) {
        const peerMeta = this.getMeta(peer);
        if (peerMeta.joined && !peerMeta.isHost && peerMeta.clientId === targetId) {
          this.safeSend(peer, message);
        }
      }
      return;
    }

    if (type === "tick" || type === "museum_item" || type === "chat") {
      if (!meta.isHost) return;
      this.broadcastAll(message, ws);
      return;
    }

    if (type === "action") {
      const forwarded = {
        ...msg,
        room: this.roomCode,
        clientId: meta.clientId
      };
      this.sendToHost(forwarded);
      return;
    }

    if (type === "draw") {
      this.handleDraw(ws, meta, msg, message);
    }
  }

  async handleJoin(ws, msg) {
    const requestedRoom = normalizeRoomCode(msg.room || this.roomCode);
    if (requestedRoom && ROOM_CODE_RE.test(requestedRoom)) {
      this.roomCode = requestedRoom;
    }

    const isHost = Boolean(msg.isHost);
    const clientId = String(msg.clientId || "").trim().slice(0, 80);
    const name = String(msg.name || "Jugador").trim().slice(0, 32) || "Jugador";
    const isTv = Boolean(msg.isTv);

    if (!clientId) {
      this.safeSend(ws, {
        type: "room_error",
        code: "invalid_client",
        message: "Identificador de cliente inválido."
      });
      this.safeClose(ws, 4000, "invalid_client");
      return;
    }

    const clientVer = String(msg.appVersion || "").trim();
    if (!clientVer || compareSemver(clientVer, MIN_APP_VERSION) < 0) {
      this.safeSend(ws, {
        type: "room_error",
        code: "update_required",
        minVersion: MIN_APP_VERSION,
        message: `Actualización obligatoria (v${MIN_APP_VERSION}). Actualiza Drawdle para entrar a salas online.`
      });
      this.safeClose(ws, 4005, "update_required");
      return;
    }

    if (isHost) {
      this.roomActive = true;
      const oldHost = this.findHostSocket(ws);
      if (oldHost) {
        this.setMeta(oldHost, { ...this.getMeta(oldHost), replaced: true, joined: false });
        this.safeClose(oldHost, 4001, "replaced");
      }

      this.knownClientIds.add(clientId);
      this.setMeta(ws, {
        joined: true,
        isHost: true,
        clientId,
        name,
        isTv: false,
        room: this.roomCode,
        locked: this.locked
      });

      this.safeSend(ws, {
        type: "presence",
        room: this.roomCode,
        event: "roster_sync",
        connectedIds: this.getConnectedRosterIds()
      });
      this.safeSend(ws, {
        type: "room_meta",
        room: this.roomCode,
        locked: this.locked,
        active: this.roomActive
      });
      this.broadcastAll({
        type: "presence",
        room: this.roomCode,
        event: "host_reconnected"
      }, ws);
      return;
    }

    // Guest validation
    if (!this.roomActive) {
      this.safeSend(ws, {
        type: "room_error",
        code: "not_found",
        message: "Sala no encontrada o aún no abierta por el anfitrión."
      });
      this.safeClose(ws, 4004, "not_found");
      return;
    }

    if (this.locked && !this.knownClientIds.has(clientId)) {
      this.safeSend(ws, {
        type: "room_error",
        code: "room_locked",
        message: "La sala está bloqueada por el anfitrión."
      });
      this.safeClose(ws, 4003, "room_locked");
      return;
    }

    // Supersede duplicate socket for the same clientId silently.
    for (const peer of this.getActiveSockets()) {
      if (peer === ws) continue;
      const peerMeta = this.getMeta(peer);
      if (peerMeta.joined && !peerMeta.isHost && peerMeta.clientId === clientId) {
        this.setMeta(peer, { ...peerMeta, replaced: true, joined: false });
        this.safeClose(peer, 4001, "replaced");
      }
    }

    this.knownClientIds.add(clientId);
    this.setMeta(ws, {
      joined: true,
      isHost: false,
      clientId,
      name,
      isTv,
      room: this.roomCode
    });

    if (this.lastState !== null) {
      this.safeSend(ws, { type: "state", state: this.lastState });
    }
    if (this.drawHistory.length > 0 || this.impHistory.length > 0) {
      this.safeSend(ws, {
        type: "draw_sync",
        room: this.roomCode,
        strokes: this.drawHistory.map((r) => r.data),
        impStrokes: this.impHistory.map((r) => r.data)
      });
    }
    if (this.lastSecrets.has(clientId)) {
      this.safeSend(ws, this.lastSecrets.get(clientId));
    }
    this.safeSend(ws, {
      type: "room_meta",
      room: this.roomCode,
      locked: this.locked,
      active: this.roomActive
    });

    this.sendToHost({
      type: "presence",
      room: this.roomCode,
      event: "player_connected",
      clientId,
      name,
      isTv
    });
  }

  handleDraw(ws, meta, msg, rawMessage) {
    if (this.activeDrawerId && !meta.isHost && this.activeDrawerId !== meta.clientId) {
      return;
    }

    const action = String(msg.action || "");
    if (action === "stroke" || action === "stroke_end") {
      const invisible = Boolean(msg.invisible);
      const strokeObj = msg.stroke && typeof msg.stroke === "object" ? msg.stroke : null;
      if (!invisible && strokeObj) {
        const sid = String(strokeObj.id || msg.id || "");
        this.drawHistory.push({ id: sid, data: strokeObj });
        if (this.drawHistory.length > MAX_DRAW_HISTORY) {
          this.drawHistory.splice(0, this.drawHistory.length - MAX_DRAW_HISTORY);
        }
      }
    } else if (action === "invisible_prune") {
      const sid = String(msg.strokeId || "");
      if (sid) {
        this.drawHistory = this.drawHistory.filter((r) => r.id !== sid);
      }
    } else if (action === "undo") {
      if (this.drawHistory.length > 0) {
        this.drawHistory.pop();
      }
    } else if (action === "clear") {
      this.drawHistory = [];
    } else if (action === "imp_stroke") {
      const strokeObj = msg.stroke && typeof msg.stroke === "object" ? msg.stroke : null;
      if (strokeObj) {
        const sid = String(strokeObj.id || "");
        this.impHistory.push({ id: sid, data: strokeObj });
        if (this.impHistory.length > MAX_IMP_HISTORY) {
          this.impHistory.splice(0, this.impHistory.length - MAX_IMP_HISTORY);
        }
      }
    }

    this.broadcastAll(rawMessage, ws);
  }

  async handleSocketEnd(ws) {
    const meta = this.getMeta(ws);
    if (!meta || meta.replaced || !meta.joined) {
      await this.scheduleIdleCleanupIfEmpty();
      return;
    }

    if (meta.isHost) {
      if (!this.findHostSocket(ws)) {
        this.broadcastAll({
          type: "presence",
          room: this.roomCode,
          event: "host_disconnected"
        }, ws);
      }
    } else if (meta.clientId) {
      if (!this.hasOtherSocketForClient(meta.clientId, ws)) {
        this.sendToHost({
          type: "presence",
          room: this.roomCode,
          event: "player_left",
          clientId: meta.clientId,
          name: meta.name || "Jugador",
          isTv: Boolean(meta.isTv)
        });
      }
    }

    await this.scheduleIdleCleanupIfEmpty();
  }

  async webSocketClose(ws) {
    await this.handleSocketEnd(ws);
  }

  async webSocketError(ws) {
    await this.handleSocketEnd(ws);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === "/health") {
      return new Response(
        JSON.stringify({ ok: true, service: "drawdle-relay", version: MIN_APP_VERSION, minVersion: MIN_APP_VERSION }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            ...CORS_HEADERS
          }
        }
      );
    }

    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Upgrade Required", { status: 426, headers: CORS_HEADERS });
      }
      const room = normalizeRoomCode(url.searchParams.get("room"));
      if (!ROOM_CODE_RE.test(room)) {
        return new Response(
          JSON.stringify({ ok: false, error: "invalid_room_code" }),
          {
            status: 400,
            headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS }
          }
        );
      }
      const id = env.DRAWDLE_ROOM.idFromName(room);
      const stub = env.DRAWDLE_ROOM.get(id);
      return stub.fetch(request);
    }

    if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
      return env.ASSETS.fetch(request);
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      const code = url.searchParams.get("code") || "";
      return new Response(renderInvitePage(code), {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    }

    return new Response("Not Found", { status: 404, headers: CORS_HEADERS });
  }
};
