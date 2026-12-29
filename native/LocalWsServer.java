package com.pictopaint.app;

import android.util.Log;

import org.java_websocket.WebSocket;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.server.WebSocketServer;
import org.json.JSONArray;
import org.json.JSONObject;

import java.net.InetSocketAddress;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

public class LocalWsServer extends WebSocketServer {
    private static final String TAG = "DrawdleWsServer";
    private static final int MAX_BOARD_HISTORY = 500;
    private static final int MAX_IMP_HISTORY = 200;

    private final CountDownLatch startLatch = new CountDownLatch(1);
    private volatile Exception startupError = null;

    private final Map<WebSocket, ClientMeta> connMeta = new ConcurrentHashMap<>();
    private final Map<String, Set<WebSocket>> rooms = new ConcurrentHashMap<>();
    private final Map<String, Map<String, WebSocket>> roomClientIndex = new ConcurrentHashMap<>();
    private final Map<String, String> lastState = new ConcurrentHashMap<>();
    private final Map<String, CopyOnWriteArrayList<StrokeRecord>> roomDrawHistory = new ConcurrentHashMap<>();
    private final Map<String, CopyOnWriteArrayList<StrokeRecord>> roomImpHistory = new ConcurrentHashMap<>();
    private final Map<String, String> activeDrawerByRoom = new ConcurrentHashMap<>();
    private final Map<String, Map<String, String>> lastSecretsByRoom = new ConcurrentHashMap<>();

    private static final class ClientMeta {
        final String room;
        final String clientId;
        final String name;
        final boolean isHost;
        final boolean isTv;

        ClientMeta(String room, String clientId, String name, boolean isHost, boolean isTv) {
            this.room = room;
            this.clientId = clientId;
            this.name = name;
            this.isHost = isHost;
            this.isTv = isTv;
        }
    }

    private static final class StrokeRecord {
        final String id;
        final JSONObject data;

        StrokeRecord(String id, JSONObject data) {
            this.id = id;
            this.data = data;
        }
    }

    public LocalWsServer(InetSocketAddress address) {
        super(address);
        setReuseAddr(true);
        setConnectionLostTimeout(10);
    }

    public void awaitStart(long timeoutMs) throws Exception {
        boolean started = startLatch.await(timeoutMs, TimeUnit.MILLISECONDS);
        if (startupError != null) {
            throw startupError;
        }
        if (!started) {
            throw new IllegalStateException("Timeout al iniciar servidor WebSocket");
        }
    }

    @Override
    public void onStart() {
        startLatch.countDown();
    }

    @Override
    public void onOpen(WebSocket conn, ClientHandshake handshake) {
        // Registration happens explicitly on the "join" message with clientId and metadata.
    }

    @Override
    public void onError(WebSocket conn, Exception ex) {
        if (conn == null && startLatch.getCount() > 0) {
            startupError = ex;
            startLatch.countDown();
        }
        if (ex != null) {
            Log.w(TAG, "WS error: " + ex.getMessage());
        }
    }

    @Override
    public void onClose(WebSocket conn, int code, String reason, boolean remote) {
        ClientMeta meta = connMeta.remove(conn);
        if (meta == null) {
            return;
        }

        Set<WebSocket> roomSet = rooms.get(meta.room);
        if (roomSet != null) {
            roomSet.remove(conn);
        }

        Map<String, WebSocket> idx = roomClientIndex.get(meta.room);
        if (idx != null) {
            idx.remove(meta.clientId, conn);
        }

        try {
            if (meta.isHost) {
                JSONObject evt = new JSONObject();
                evt.put("type", "presence");
                evt.put("room", meta.room);
                evt.put("event", "host_disconnected");
                broadcast(meta.room, evt.toString(), conn);
            } else {
                JSONObject evt = new JSONObject();
                evt.put("type", "presence");
                evt.put("room", meta.room);
                evt.put("event", "player_left");
                evt.put("clientId", meta.clientId);
                evt.put("name", meta.name);
                sendToHosts(meta.room, evt.toString());
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onMessage(WebSocket conn, String message) {
        try {
            JSONObject json = new JSONObject(message);
            String type = json.optString("type", "");

            if ("ping".equals(type)) {
                JSONObject pong = new JSONObject();
                pong.put("type", "pong");
                pong.put("ts", json.optLong("ts", System.currentTimeMillis()));
                safeSend(conn, pong.toString());
                return;
            }

            if ("join".equals(type)) {
                handleJoin(conn, json);
                return;
            }

            ClientMeta meta = connMeta.get(conn);
            if (meta == null) {
                return;
            }
            String room = meta.room;

            if ("state".equals(type)) {
                if (!meta.isHost) {
                    return;
                }
                lastState.put(room, message);
                if (json.has("activeDrawerId")) {
                    activeDrawerByRoom.put(room, json.optString("activeDrawerId", ""));
                }
                if (json.optBoolean("clearDrawHistory", false)) {
                    roomDrawHistory.computeIfAbsent(room, k -> new CopyOnWriteArrayList<>()).clear();
                }
                if (json.optBoolean("clearImpHistory", false)) {
                    roomImpHistory.computeIfAbsent(room, k -> new CopyOnWriteArrayList<>()).clear();
                }
                if (json.optBoolean("clearSecrets", false)) {
                    Map<String, String> secMap = lastSecretsByRoom.get(room);
                    if (secMap != null) secMap.clear();
                }
                broadcast(room, message, conn);
            } else if ("secret".equals(type)) {
                if (!meta.isHost) {
                    return;
                }
                if (json.optBoolean("clearSecrets", false)) {
                    Map<String, String> secMap = lastSecretsByRoom.get(room);
                    if (secMap != null) secMap.clear();
                    return;
                }
                String targetId = json.optString("targetClientId", "").trim();
                if (!targetId.isEmpty()) {
                    lastSecretsByRoom.computeIfAbsent(room, k -> new ConcurrentHashMap<>()).put(targetId, message);
                    Map<String, WebSocket> idx = roomClientIndex.get(room);
                    if (idx != null) {
                        safeSend(idx.get(targetId), message);
                    }
                }
            } else if ("tick".equals(type) || "museum_item".equals(type) || "chat".equals(type)) {
                if (!meta.isHost) {
                    return;
                }
                broadcast(room, message, conn);
            } else if ("action".equals(type)) {
                json.put("room", room);
                json.put("clientId", meta.clientId);
                sendToHosts(room, json.toString());
            } else if ("draw".equals(type)) {
                handleDraw(conn, meta, json, message);
            }
        } catch (Exception e) {
            Log.w(TAG, "WS message error: " + e.getMessage());
        }
    }

    private void handleJoin(WebSocket conn, JSONObject json) throws Exception {
        String room = json.optString("room", "SALA").trim().toUpperCase();
        if (room.isEmpty()) room = "SALA";

        String clientId = json.optString("clientId", "").trim();
        if (clientId.isEmpty()) {
            clientId = "anon_" + System.identityHashCode(conn);
        }
        String name = json.optString("name", "Jugador");
        boolean isHost = json.optBoolean("isHost", false);
        boolean isTv = json.optBoolean("isTv", false);

        // Detach any superseded socket for this (room, clientId) BEFORE closing it
        // so its onClose handler never emits a bogus player_left event.
        Map<String, WebSocket> idx = roomClientIndex.computeIfAbsent(room, k -> new ConcurrentHashMap<>());
        WebSocket previous = idx.put(clientId, conn);
        Set<WebSocket> roomSet = rooms.computeIfAbsent(room, k -> ConcurrentHashMap.newKeySet());

        if (previous != null && previous != conn) {
            connMeta.remove(previous);
            roomSet.remove(previous);
            try {
                previous.close(1000, "superseded");
            } catch (Exception ignored) {}
        }

        // Also clean up if the same socket somehow re-joined another room.
        ClientMeta oldMeta = connMeta.put(conn, new ClientMeta(room, clientId, name, isHost, isTv));
        if (oldMeta != null && !oldMeta.room.equals(room)) {
            Set<WebSocket> oldRoomSet = rooms.get(oldMeta.room);
            if (oldRoomSet != null) oldRoomSet.remove(conn);
            Map<String, WebSocket> oldIdx = roomClientIndex.get(oldMeta.room);
            if (oldIdx != null) oldIdx.remove(oldMeta.clientId, conn);
        }
        roomSet.add(conn);

        if (isHost) {
            JSONArray connectedIds = new JSONArray();
            for (WebSocket ws : roomSet) {
                ClientMeta m = connMeta.get(ws);
                if (m != null && !m.isHost && ws.isOpen()) {
                    connectedIds.put(m.clientId);
                }
            }
            JSONObject rosterSync = new JSONObject();
            rosterSync.put("type", "presence");
            rosterSync.put("room", room);
            rosterSync.put("event", "roster_sync");
            rosterSync.put("connectedIds", connectedIds);
            safeSend(conn, rosterSync.toString());

            if (connectedIds.length() > 0) {
                JSONObject reconnected = new JSONObject();
                reconnected.put("type", "presence");
                reconnected.put("room", room);
                reconnected.put("event", "host_reconnected");
                broadcast(room, reconnected.toString(), conn);
            }
        } else {
            String cachedState = lastState.get(room);
            if (cachedState != null) {
                safeSend(conn, cachedState);
            }
            sendDrawSync(conn, room);
            Map<String, String> secMap = lastSecretsByRoom.get(room);
            if (secMap != null) {
                String cachedSecret = secMap.get(clientId);
                if (cachedSecret != null) {
                    safeSend(conn, cachedSecret);
                }
            }

            JSONObject evt = new JSONObject();
            evt.put("type", "presence");
            evt.put("room", room);
            evt.put("event", "player_connected");
            evt.put("clientId", clientId);
            evt.put("name", name);
            evt.put("isTv", isTv);
            sendToHosts(room, evt.toString());
        }
    }

    private void handleDraw(WebSocket conn, ClientMeta meta, JSONObject json, String rawMessage) {
        String room = meta.room;
        String activeDrawer = activeDrawerByRoom.getOrDefault(room, "");
        if (!activeDrawer.isEmpty() && !meta.isHost && !activeDrawer.equals(meta.clientId)) {
            return;
        }

        String action = json.optString("action", "");
        if ("stroke".equals(action) || "stroke_end".equals(action)) {
            boolean invisible = json.optBoolean("invisible", false);
            JSONObject strokeObj = json.optJSONObject("stroke");
            if (!invisible && strokeObj != null) {
                CopyOnWriteArrayList<StrokeRecord> hist =
                    roomDrawHistory.computeIfAbsent(room, k -> new CopyOnWriteArrayList<>());
                String sid = strokeObj.optString("id", json.optString("id", ""));
                hist.add(new StrokeRecord(sid, strokeObj));
                while (hist.size() > MAX_BOARD_HISTORY) {
                    hist.remove(0);
                }
            }
        } else if ("invisible_prune".equals(action)) {
            String sid = json.optString("strokeId", "");
            CopyOnWriteArrayList<StrokeRecord> hist = roomDrawHistory.get(room);
            if (hist != null && !sid.isEmpty()) {
                hist.removeIf(r -> sid.equals(r.id));
            }
        } else if ("undo".equals(action)) {
            CopyOnWriteArrayList<StrokeRecord> hist = roomDrawHistory.get(room);
            if (hist != null && !hist.isEmpty()) {
                try {
                    hist.remove(hist.size() - 1);
                } catch (IndexOutOfBoundsException ignored) {}
            }
        } else if ("clear".equals(action)) {
            CopyOnWriteArrayList<StrokeRecord> hist = roomDrawHistory.get(room);
            if (hist != null) {
                hist.clear();
            }
        } else if ("imp_stroke".equals(action)) {
            JSONObject strokeObj = json.optJSONObject("stroke");
            if (strokeObj != null) {
                CopyOnWriteArrayList<StrokeRecord> hist =
                    roomImpHistory.computeIfAbsent(room, k -> new CopyOnWriteArrayList<>());
                String sid = strokeObj.optString("id", "");
                hist.add(new StrokeRecord(sid, strokeObj));
                while (hist.size() > MAX_IMP_HISTORY) {
                    hist.remove(0);
                }
            }
        }

        broadcast(room, rawMessage, conn);
    }

    private void sendDrawSync(WebSocket conn, String room) {
        try {
            JSONArray boardArr = new JSONArray();
            CopyOnWriteArrayList<StrokeRecord> boardHist = roomDrawHistory.get(room);
            if (boardHist != null) {
                for (StrokeRecord rec : boardHist) {
                    boardArr.put(rec.data);
                }
            }

            JSONArray impArr = new JSONArray();
            CopyOnWriteArrayList<StrokeRecord> impHist = roomImpHistory.get(room);
            if (impHist != null) {
                for (StrokeRecord rec : impHist) {
                    impArr.put(rec.data);
                }
            }

            if (boardArr.length() == 0 && impArr.length() == 0) {
                return;
            }

            JSONObject sync = new JSONObject();
            sync.put("type", "draw_sync");
            sync.put("room", room);
            sync.put("strokes", boardArr);
            sync.put("impStrokes", impArr);
            safeSend(conn, sync.toString());
        } catch (Exception ignored) {}
    }

    private void sendToHosts(String room, String msg) {
        Set<WebSocket> clients = rooms.get(room);
        if (clients == null) return;
        for (WebSocket ws : clients) {
            ClientMeta m = connMeta.get(ws);
            if (m != null && m.isHost) {
                safeSend(ws, msg);
            }
        }
    }

    private void broadcast(String room, String msg, WebSocket exclude) {
        Set<WebSocket> clients = rooms.get(room);
        if (clients == null) return;
        for (WebSocket ws : clients) {
            if (ws != exclude) {
                safeSend(ws, msg);
            }
        }
    }

    private void safeSend(WebSocket ws, String msg) {
        try {
            if (ws != null && ws.isOpen()) {
                ws.send(msg);
            }
        } catch (Exception e) {
            Log.w(TAG, "safeSend failed: " + e.getMessage());
        }
    }
}
