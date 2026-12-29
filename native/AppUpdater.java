package com.pictopaint.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;

import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

public final class AppUpdater {
    public static final String REPO_OWNER = "kerotoor-max";
    public static final String REPO_NAME = "pictopaint-lan";
    private static final String LATEST_RELEASE_API =
        "https://api.github.com/repos/" + REPO_OWNER + "/" + REPO_NAME + "/releases/latest";

    private static final int CONNECT_TIMEOUT_MS = 8000;
    private static final int READ_TIMEOUT_MS = 10000;
    private static final int DOWNLOAD_READ_TIMEOUT_MS = 30000;
    private static final int MAX_REDIRECTS = 5;

    private static final String APK_FILE_NAME = "drawdle-update.apk";
    private static final String PART_FILE_NAME = "drawdle-update.apk.part";

    public interface ProgressListener {
        void onProgress(int percent, long downloadedBytes, long totalBytes);
    }

    private AppUpdater() {}

    public static JSObject getInstalledVersion(Context ctx) {
        JSObject out = new JSObject();
        String pkgName = ctx.getPackageName();
        String versionName = "1.1.0";
        long versionCode = 0L;

        try {
            PackageInfo pi = getPackageInfoCompat(ctx, pkgName);
            if (pi.versionName != null && !pi.versionName.isEmpty()) {
                versionName = pi.versionName;
            }
            versionCode = PackageInfoCompat.getLongVersionCode(pi);
        } catch (Exception ignored) {}

        out.put("versionName", versionName);
        out.put("versionCode", versionCode);
        out.put("packageName", pkgName);
        out.put("repo", REPO_OWNER + "/" + REPO_NAME);
        return out;
    }

    @SuppressWarnings("deprecation")
    private static PackageInfo getPackageInfoCompat(Context ctx, String pkgName)
            throws PackageManager.NameNotFoundException {
        PackageManager pm = ctx.getPackageManager();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageInfo(pkgName, PackageManager.PackageInfoFlags.of(0));
        }
        return pm.getPackageInfo(pkgName, 0);
    }

    public static JSObject checkForUpdate(Context ctx) throws Exception {
        cleanupStaleTempFiles(ctx);

        JSObject installed = getInstalledVersion(ctx);
        String currentName = installed.getString("versionName", "1.1.0");
        long currentCode = installed.optLong("versionCode", 0L);

        JSObject result = new JSObject();
        result.put("currentVersionName", currentName);
        result.put("currentVersionCode", currentCode);
        result.put("updateAvailable", false);
        result.put("noReleaseYet", false);

        HttpResult apiRes = fetchHttpsString(
            LATEST_RELEASE_API,
            "application/vnd.github+json",
            "Drawdle-Android/" + currentName
        );

        if (apiRes.code == HttpURLConnection.HTTP_NOT_FOUND) {
            result.put("noReleaseYet", true);
            return result;
        }
        if (apiRes.code < 200 || apiRes.code >= 300) {
            throw new IOException("GitHub respondió HTTP " + apiRes.code);
        }

        JSONObject release = new JSONObject(apiRes.body);
        String tagName = release.optString("tag_name", "");
        String releaseName = release.optString("name", tagName);
        String releaseNotes = release.optString("body", "");
        String releaseUrl = release.optString("html_url", "");

        JSONArray assets = release.optJSONArray("assets");
        String apkUrl = "";
        long apkSize = 0L;
        String metaUrl = "";

        if (assets != null) {
            for (int i = 0; i < assets.length(); i++) {
                JSONObject asset = assets.optJSONObject(i);
                if (asset == null) continue;
                String name = asset.optString("name", "");
                String lower = name.toLowerCase(Locale.ROOT);
                String dlUrl = asset.optString("browser_download_url", "");
                if (apkUrl.isEmpty() && lower.endsWith(".apk")) {
                    apkUrl = dlUrl;
                    apkSize = asset.optLong("size", 0L);
                } else if (metaUrl.isEmpty() && "update.json".equals(lower)) {
                    metaUrl = dlUrl;
                }
            }
        }

        String latestName = normalizeVersionLabel(tagName);
        long latestCode = 0L;

        if (!metaUrl.isEmpty() && isAllowedDownloadUrl(metaUrl)) {
            try {
                HttpResult metaRes = fetchHttpsString(
                    metaUrl,
                    "application/json",
                    "Drawdle-Android/" + currentName
                );
                if (metaRes.code >= 200 && metaRes.code < 300) {
                    JSONObject meta = new JSONObject(metaRes.body);
                    String metaVersion = meta.optString("versionName", "").trim();
                    if (!metaVersion.isEmpty()) {
                        latestName = metaVersion;
                    }
                    latestCode = meta.optLong("versionCode", 0L);
                    if (releaseNotes.trim().isEmpty()) {
                        releaseNotes = meta.optString("notes", "");
                    }
                }
            } catch (Exception ignored) {
                // Fall back to tag_name semver comparison if update.json cannot be read
            }
        }

        if (apkUrl.isEmpty()) {
            result.put("noReleaseYet", true);
            return result;
        }

        boolean updateAvailable;
        if (latestCode > 0L && currentCode > 0L) {
            updateAvailable = latestCode > currentCode;
        } else {
            updateAvailable = compareSemver(latestName, currentName) > 0;
        }

        result.put("updateAvailable", updateAvailable);
        result.put("latestVersionName", latestName.isEmpty() ? currentName : latestName);
        result.put("latestVersionCode", latestCode);
        result.put("releaseName", releaseName);
        result.put("releaseNotes", releaseNotes);
        result.put("downloadUrl", apkUrl);
        result.put("releaseUrl", releaseUrl);
        result.put("apkSize", apkSize);
        return result;
    }

    public static JSObject downloadAndInstall(Context ctx, String downloadUrl, ProgressListener listener)
            throws Exception {
        if (downloadUrl == null || !isAllowedDownloadUrl(downloadUrl)) {
            throw new IllegalArgumentException("URL de descarga no permitida");
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (!ctx.getPackageManager().canRequestPackageInstalls()) {
                Intent permIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + ctx.getPackageName())
                );
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(permIntent);

                JSObject out = new JSObject();
                out.put("status", "permission_required");
                return out;
            }
        }

        File cacheDir = ctx.getCacheDir();
        File partFile = new File(cacheDir, PART_FILE_NAME);
        File apkFile = new File(cacheDir, APK_FILE_NAME);
        if (partFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            partFile.delete();
        }

        HttpURLConnection conn = openWithRedirects(downloadUrl, "application/octet-stream", "Drawdle-Android/Updater", DOWNLOAD_READ_TIMEOUT_MS);
        try {
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new IOException("No se pudo descargar el APK (HTTP " + code + ")");
            }

            long total = conn.getContentLengthLong();
            long downloaded = 0L;
            int lastPercent = -1;
            long lastNotifyAt = 0L;

            try (InputStream in = new BufferedInputStream(conn.getInputStream());
                 FileOutputStream fos = new FileOutputStream(partFile)) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (Thread.currentThread().isInterrupted()) {
                        throw new IOException("Descarga cancelada");
                    }
                    fos.write(buf, 0, n);
                    downloaded += n;

                    int percent = total > 0 ? (int) Math.min(100, (downloaded * 100L) / total) : -1;
                    long now = System.currentTimeMillis();
                    if (listener != null && (percent != lastPercent && (percent >= 100 || percent - lastPercent >= 2 || now - lastNotifyAt >= 150))) {
                        lastPercent = percent;
                        lastNotifyAt = now;
                        listener.onProgress(percent, downloaded, total);
                    }
                }
                fos.flush();
            }

            if (apkFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                apkFile.delete();
            }
            if (!partFile.renameTo(apkFile)) {
                throw new IOException("No se pudo preparar el archivo APK descargado");
            }
            if (listener != null) {
                listener.onProgress(100, downloaded, total > 0 ? total : downloaded);
            }
        } catch (Exception e) {
            if (partFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                partFile.delete();
            }
            throw e;
        } finally {
            conn.disconnect();
        }

        Uri apkUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apkFile);
        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(installIntent);

        JSObject out = new JSObject();
        out.put("status", "installing");
        return out;
    }

    private static void cleanupStaleTempFiles(Context ctx) {
        try {
            File cacheDir = ctx.getCacheDir();
            File partFile = new File(cacheDir, PART_FILE_NAME);
            if (partFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                partFile.delete();
            }
            File apkFile = new File(cacheDir, APK_FILE_NAME);
            if (apkFile.exists() && System.currentTimeMillis() - apkFile.lastModified() > 30L * 60L * 1000L) {
                //noinspection ResultOfMethodCallIgnored
                apkFile.delete();
            }
        } catch (Exception ignored) {}
    }

    private static boolean isAllowedDownloadUrl(String url) {
        if (url == null) return false;
        return url.startsWith("https://github.com/")
            || url.startsWith("https://objects.githubusercontent.com/")
            || url.startsWith("https://release-assets.githubusercontent.com/");
    }

    private static HttpResult fetchHttpsString(String urlStr, String accept, String userAgent) throws IOException {
        HttpURLConnection conn = openWithRedirects(urlStr, accept, userAgent, READ_TIMEOUT_MS);
        try {
            int code = conn.getResponseCode();
            InputStream raw = (code >= 200 && code < 400) ? conn.getInputStream() : conn.getErrorStream();
            String body = "";
            if (raw != null) {
                try (InputStream in = raw; ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[4096];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        bos.write(buf, 0, n);
                    }
                    body = bos.toString(StandardCharsets.UTF_8.name());
                }
            }
            return new HttpResult(code, body);
        } finally {
            conn.disconnect();
        }
    }

    private static HttpURLConnection openWithRedirects(String initialUrl, String accept, String userAgent, int readTimeoutMs)
            throws IOException {
        String current = initialUrl;
        for (int i = 0; i <= MAX_REDIRECTS; i++) {
            if (!current.startsWith("https://")) {
                throw new IOException("Solo se permiten conexiones HTTPS para actualizaciones");
            }
            URL url = new URL(current);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(readTimeoutMs);
            conn.setRequestProperty("Accept", accept);
            conn.setRequestProperty("User-Agent", userAgent);

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == HttpURLConnection.HTTP_SEE_OTHER
                || code == 307
                || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IOException("Redirección HTTP sin destino");
                }
                current = new URL(url, location).toString();
                continue;
            }
            return conn;
        }
        throw new IOException("Demasiadas redirecciones al descargar la actualización");
    }

    private static String normalizeVersionLabel(String tag) {
        if (tag == null) return "";
        String clean = tag.trim();
        if (clean.startsWith("v") || clean.startsWith("V")) {
            clean = clean.substring(1);
        }
        int dash = clean.indexOf('-');
        if (dash > 0) {
            clean = clean.substring(0, dash);
        }
        return clean.trim();
    }

    private static int compareSemver(String a, String b) {
        int[] pa = parseVersionParts(a);
        int[] pb = parseVersionParts(b);
        int len = Math.max(pa.length, pb.length);
        for (int i = 0; i < len; i++) {
            int va = i < pa.length ? pa[i] : 0;
            int vb = i < pb.length ? pb[i] : 0;
            if (va != vb) return Integer.compare(va, vb);
        }
        return 0;
    }

    private static int[] parseVersionParts(String raw) {
        String clean = normalizeVersionLabel(raw);
        if (clean.isEmpty()) return new int[]{0};
        String[] segs = clean.split("\\.");
        int[] nums = new int[segs.length];
        for (int i = 0; i < segs.length; i++) {
            try {
                nums[i] = Integer.parseInt(segs[i].replaceAll("[^0-9]", ""));
            } catch (NumberFormatException ignored) {
                nums[i] = 0;
            }
        }
        return nums;
    }

    private static final class HttpResult {
        final int code;
        final String body;

        HttpResult(int code, String body) {
            this.code = code;
            this.body = body;
        }
    }
}
