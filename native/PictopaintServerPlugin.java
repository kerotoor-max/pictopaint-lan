package com.pictopaint.app;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.java_websocket.WebSocket;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.server.WebSocketServer;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.util.Collections;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import fi.iki.elonen.NanoHTTPD;

@CapacitorPlugin(name = "PictopaintServer")
public class PictopaintServerPlugin extends Plugin {
    private static final int HTTP_PORT = 8080;
    private static final int WS_PORT = 8081;

    private LocalHttpServer httpServer;
    private LocalWsServer wsServer;
    private boolean isRunning = false;

    @PluginMethod
    public void startServer(PluginCall call) {
        try {
            if (!isRunning) {
                httpServer = new LocalHttpServer(getContext(), HTTP_PORT);
                httpServer.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false);

                wsServer = new LocalWsServer(new InetSocketAddress(WS_PORT));
                wsServer.setReuseAddr(true);
                wsServer.start();

                isRunning = true;

                if (getActivity() != null) {
                    getActivity().runOnUiThread(() ->
                        getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    );
                }

                String url = "http://" + getLocalIpAddress() + ":" + HTTP_PORT;
                Intent serviceIntent = new Intent(getContext(), LanServerService.class);
                serviceIntent.putExtra("url", url);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    getContext().startForegroundService(serviceIntent);
                } else {
                    getContext().startService(serviceIntent);
                }
            }
            call.resolve(buildInfo());
        } catch (Exception e) {
            call.reject("Error iniciando servidor LAN: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopServer(PluginCall call) {
        try {
            if (httpServer != null) {
                httpServer.stop();
                httpServer = null;
            }
            if (wsServer != null) {
                wsServer.stop(500);
                wsServer = null;
            }
            isRunning = false;

            if (getActivity() != null) {
                getActivity().runOnUiThread(() ->
                    getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                );
            }

            getContext().stopService(new Intent(getContext(), LanServerService.class));
            call.resolve(buildInfo());
        } catch (Exception e) {
            call.reject("Error deteniendo servidor: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getServerInfo(PluginCall call) {
        call.resolve(buildInfo());
    }

    private JSObject buildInfo() {
        String ip = getLocalIpAddress();
        JSObject ret = new JSObject();
        ret.put("running", isRunning);
        ret.put("ip", ip);
        ret.put("httpPort", HTTP_PORT);
        ret.put("wsPort", WS_PORT);
        ret.put("url", "http://" + ip + ":" + HTTP_PORT);
        return ret;
    }

    private String getLocalIpAddress() {
        try {
            for (NetworkInterface intf : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!intf.isUp() || intf.isLoopback()) continue;
                for (InetAddress addr : Collections.list(intf.getInetAddresses())) {
                    if (!addr.isLoopbackAddress() && addr instanceof Inet4Address) {
                        String ip = addr.getHostAddress();
                        if (ip != null && (ip.startsWith("192.168.") || ip.startsWith("10.") || ip.startsWith("172."))) {
                            return ip;
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return "127.0.0.1";
    }

    private static class LocalHttpServer extends NanoHTTPD {
        private final Context ctx;

        public LocalHttpServer(Context ctx, int port) {
            super(port);
            this.ctx = ctx;
        }

        @Override
        public Response serve(IHTTPSession session) {
            String uri = session.getUri();
            if ("/favicon.ico".equals(uri)) {
                return newFixedLengthResponse(Response.Status.NO_CONTENT, MIME_PLAINTEXT, "");
            }
            try {
                InputStream is = ctx.getAssets().open("public/index.html");
                return newChunkedResponse(Response.Status.OK, "text/html; charset=utf-8", is);
            } catch (IOException e) {
                return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "index.html no encontrado");
            }
        }
    }

    private static class LocalWsServer extends WebSocketServer {
        private final Map<String, Set<WebSocket>> rooms = new ConcurrentHashMap<>();
        private final Map<String, String> lastState = new ConcurrentHashMap<>();
        private final Map<WebSocket, String> clientRoom = new ConcurrentHashMap<>();

        public LocalWsServer(InetSocketAddress address) {
            super(address);
        }

        @Override public void onOpen(WebSocket conn, ClientHandshake handshake) {}
        @Override public void onStart() {}
        @Override public void onError(WebSocket conn, Exception ex) {}

        @Override
        public void onClose(WebSocket conn, int code, String reason, boolean remote) {
            String room = clientRoom.remove(conn);
            if (room != null && rooms.containsKey(room)) {
                rooms.get(room).remove(conn);
            }
        }

        @Override
        public void onMessage(WebSocket conn, String message) {
            try {
                JSONObject json = new JSONObject(message);
                String type = json.optString("type", "");
                String room = json.optString("room", "DEFAULT").toUpperCase();

                if ("join".equals(type)) {
                    rooms.computeIfAbsent(room, k -> ConcurrentHashMap.newKeySet()).add(conn);
                    clientRoom.put(conn, room);
                    if (lastState.containsKey(room)) {
                        conn.send(lastState.get(room));
                    }
                } else if ("state".equals(type)) {
                    lastState.put(room, message);
                    broadcast(room, message, null);
                } else if ("draw".equals(type)) {
                    broadcast(room, message, conn);
                }
            } catch (Exception ignored) {}
        }

        private void broadcast(String room, String msg, WebSocket exclude) {
            Set<WebSocket> clients = rooms.get(room);
            if (clients == null) return;
            for (WebSocket ws : clients) {
                if (ws.isOpen() && ws != exclude) {
                    ws.send(msg);
                }
            }
        }
    }
}
