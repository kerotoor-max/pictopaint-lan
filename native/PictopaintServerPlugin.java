package com.pictopaint.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.util.Log;
import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import fi.iki.elonen.NanoHTTPD;

@CapacitorPlugin(name = "PictopaintServer")
public class PictopaintServerPlugin extends Plugin {
    private static final String TAG = "PictopaintServerPlugin";
    private static final int HTTP_PORT = 8080;
    private static final int WS_PORT = 8081;

    private final Object serverLock = new Object();
    private final ExecutorService bgExecutor = Executors.newFixedThreadPool(2);
    private LocalHttpServer httpServer;
    private LocalWsServer wsServer;
    private volatile boolean isRunning = false;

    @PluginMethod
    public void startServer(PluginCall call) {
        synchronized (serverLock) {
            if (isRunning) {
                call.resolve(buildInfo());
                return;
            }
            LocalHttpServer newHttp = null;
            LocalWsServer newWs = null;
            try {
                newHttp = new LocalHttpServer(getContext(), HTTP_PORT);
                newHttp.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false);

                newWs = new LocalWsServer(new InetSocketAddress(WS_PORT));
                newWs.start();
                newWs.awaitStart(3000);

                httpServer = newHttp;
                wsServer = newWs;
                isRunning = true;

                setKeepScreenOn(true);
                startForegroundServiceSafe("http://" + getLocalIpAddress() + ":" + HTTP_PORT);

                call.resolve(buildInfo());
            } catch (Exception e) {
                safeStopHttp(newHttp);
                safeStopWs(newWs);
                httpServer = null;
                wsServer = null;
                isRunning = false;
                call.reject("Error iniciando servidor LAN: " + e.getMessage());
            }
        }
    }

    @PluginMethod
    public void stopServer(PluginCall call) {
        synchronized (serverLock) {
            try {
                shutdownInternal();
                call.resolve(buildInfo());
            } catch (Exception e) {
                call.reject("Error deteniendo servidor: " + e.getMessage());
            }
        }
    }

    @PluginMethod
    public void getServerInfo(PluginCall call) {
        call.resolve(buildInfo());
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            JSObject info = AppUpdater.getInstalledVersion(getContext());
            info.put("selfUpdateEnabled", BuildConfig.ALLOW_SELF_UPDATE);
            call.resolve(info);
        } catch (Exception e) {
            call.reject("No se pudo leer la versión instalada: " + e.getMessage());
        }
    }

    @PluginMethod
    public void checkUpdate(PluginCall call) {
        if (!BuildConfig.ALLOW_SELF_UPDATE) {
            call.reject("Actualizaciones administradas por Google Play");
            return;
        }
        bgExecutor.execute(() -> {
            try {
                JSObject result = AppUpdater.checkForUpdate(getContext());
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Sin conexión o error al buscar actualizaciones: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void installUpdate(PluginCall call) {
        if (!BuildConfig.ALLOW_SELF_UPDATE) {
            call.reject("Actualizaciones administradas por Google Play");
            return;
        }
        String downloadUrl = call.getString("downloadUrl", "");
        if (downloadUrl == null || downloadUrl.isEmpty()) {
            call.reject("URL de actualización inválida");
            return;
        }
        bgExecutor.execute(() -> {
            try {
                JSObject result = AppUpdater.downloadAndInstall(
                    getContext(),
                    downloadUrl,
                    (percent, downloaded, total) -> {
                        JSObject prog = new JSObject();
                        prog.put("percent", percent);
                        prog.put("downloaded", downloaded);
                        prog.put("total", total);
                        notifyListeners("updateProgress", prog);
                    }
                );
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Error al descargar o instalar actualización: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void generateAiWords(PluginCall call) {
        String provider = call.getString("provider", "gemini");
        String apiKey = call.getString("apiKey", "");
        String model = call.getString("model", "");
        String customEndpoint = call.getString("customEndpoint", "");
        String topic = call.getString("topic", "");
        String difficulty = call.getString("difficulty", "normal");
        int count = call.getInt("count", 25);

        bgExecutor.execute(() -> {
            try {
                JSObject result = AiWordGenerator.generateCategory(
                    provider, apiKey, model, customEndpoint, topic, difficulty, count
                );
                call.resolve(result);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "No se pudo generar la categoría");
            }
        });
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String base64Data = call.getString("base64", "");
        String filename = call.getString("filename", "drawdle-obra.png");
        String mimeType = call.getString("mimeType", "image/png");
        String title = call.getString("title", "Compartir desde Drawdle");
        bgExecutor.execute(() -> {
            try {
                JSObject result = FileShareHelper.shareBase64File(
                    getContext(), base64Data, filename, mimeType, title
                );
                call.resolve(result);
            } catch (Exception e) {
                call.reject("No se pudo compartir el archivo: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void minimizeApp(PluginCall call) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        }
        call.resolve();
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Solo se permiten enlaces HTTPS seguros");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("No se pudo abrir el navegador: " + e.getMessage());
        }
    }

    @Override
    protected void handleOnDestroy() {
        bgExecutor.shutdownNow();
        synchronized (serverLock) {
            shutdownInternal();
        }
        super.handleOnDestroy();
    }

    private void shutdownInternal() {
        safeStopHttp(httpServer);
        httpServer = null;
        safeStopWs(wsServer);
        wsServer = null;
        isRunning = false;

        setKeepScreenOn(false);
        try {
            getContext().stopService(new Intent(getContext(), LanServerService.class));
        } catch (Exception e) {
            Log.w(TAG, "Error stopping LanServerService: " + e.getMessage());
        }
    }

    private void safeStopHttp(LocalHttpServer server) {
        if (server != null) {
            try {
                server.stop();
            } catch (Exception e) {
                Log.w(TAG, "Error stopping HTTP server: " + e.getMessage());
            }
        }
    }

    private void safeStopWs(LocalWsServer server) {
        if (server != null) {
            try {
                server.stop(500);
            } catch (Exception e) {
                Log.w(TAG, "Error stopping WS server: " + e.getMessage());
            }
        }
    }

    private void setKeepScreenOn(boolean keepOn) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                if (keepOn) {
                    getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
    }

    private void startForegroundServiceSafe(String url) {
        try {
            Intent serviceIntent = new Intent(getContext(), LanServerService.class);
            serviceIntent.putExtra("url", url);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                getContext().startForegroundService(serviceIntent);
            } else {
                getContext().startService(serviceIntent);
            }
        } catch (SecurityException | IllegalStateException e) {
            Log.w(TAG, "Foreground service unavailable, continuing without persistent notification: " + e.getMessage());
        }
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
        String bestIp = null;
        int bestScore = -1;
        try {
            for (NetworkInterface intf : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!intf.isUp() || intf.isLoopback() || intf.isVirtual()) {
                    continue;
                }
                String name = intf.getName() == null ? "" : intf.getName().toLowerCase(Locale.ROOT);
                if (isExcludedInterface(name)) {
                    continue;
                }

                int ifaceScore = scoreInterface(name);
                for (InetAddress addr : Collections.list(intf.getInetAddresses())) {
                    if (addr.isLoopbackAddress() || !(addr instanceof Inet4Address)) {
                        continue;
                    }
                    String ip = addr.getHostAddress();
                    if (ip == null) {
                        continue;
                    }
                    int ipBonus = scorePrivateIpv4(ip);
                    if (ipBonus < 0) {
                        continue;
                    }
                    int total = ifaceScore + ipBonus;
                    if (total > bestScore) {
                        bestScore = total;
                        bestIp = ip;
                    }
                }
            }
        } catch (Exception ignored) {}
        return bestIp != null ? bestIp : "127.0.0.1";
    }

    private boolean isExcludedInterface(String name) {
        return name.startsWith("rmnet")
            || name.startsWith("ccmni")
            || name.startsWith("pdp")
            || name.startsWith("tun")
            || name.startsWith("tap")
            || name.startsWith("ppp")
            || name.startsWith("dummy")
            || name.startsWith("v4-");
    }

    private int scoreInterface(String name) {
        if (name.startsWith("wlan")
            || name.startsWith("ap")
            || name.startsWith("swlan")
            || name.startsWith("softap")
            || name.startsWith("wifi")) {
            return 100;
        }
        if (name.startsWith("eth")
            || name.startsWith("rndis")
            || name.startsWith("usb")
            || name.startsWith("bt-pan")) {
            return 60;
        }
        return 20;
    }

    private int scorePrivateIpv4(String ip) {
        if (ip.startsWith("192.168.")) {
            return 20;
        }
        if (ip.startsWith("10.")) {
            return 10;
        }
        if (ip.startsWith("172.")) {
            String[] octets = ip.split("\\.");
            if (octets.length == 4) {
                try {
                    int second = Integer.parseInt(octets[1]);
                    if (second >= 16 && second <= 31) {
                        return 10;
                    }
                } catch (NumberFormatException ignored) {}
            }
        }
        return -1;
    }
}
