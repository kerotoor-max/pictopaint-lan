package com.pictopaint.app;

import android.content.Context;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;

import fi.iki.elonen.NanoHTTPD;

public class LocalHttpServer extends NanoHTTPD {
    private static final String ASSET_ROOT = "public/";
    private final Context ctx;

    public LocalHttpServer(Context ctx, int port) {
        super(port);
        this.ctx = ctx.getApplicationContext();
    }

    @Override
    public Response serve(IHTTPSession session) {
        String uri = session.getUri();
        if (uri == null) {
            return newFixedLengthResponse(Response.Status.BAD_REQUEST, MIME_PLAINTEXT, "Bad request");
        }

        int qIdx = uri.indexOf('?');
        if (qIdx >= 0) {
            uri = uri.substring(0, qIdx);
        }

        String relPath = sanitizePath(uri);
        if (relPath == null) {
            return newFixedLengthResponse(Response.Status.FORBIDDEN, MIME_PLAINTEXT, "Forbidden");
        }

        if ("drawdle.apk".equals(relPath)) {
            if (!BuildConfig.ALLOW_SELF_UPDATE) {
                return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "Not found");
            }
            return serveSelfApk(session);
        }

        if ("favicon.ico".equals(relPath)) {
            byte[] icoBytes = readAsset(ASSET_ROOT + "favicon.ico");
            if (icoBytes != null) {
                return buildOkResponse("image/x-icon", icoBytes);
            }
            byte[] svgBytes = readAsset(ASSET_ROOT + "favicon.svg");
            if (svgBytes != null) {
                return buildOkResponse("image/svg+xml", svgBytes);
            }
            return newFixedLengthResponse(Response.Status.NO_CONTENT, MIME_PLAINTEXT, "");
        }

        if (relPath.isEmpty()) {
            relPath = "index.html";
        }

        byte[] data = readAsset(ASSET_ROOT + relPath);
        if (data == null) {
            return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "Not found: " + relPath);
        }

        return buildOkResponse(getMimeType(relPath), data);
    }

    private Response serveSelfApk(IHTTPSession session) {
        try {
            File apkFile = new File(ctx.getApplicationInfo().sourceDir);
            if (!apkFile.exists() || !apkFile.canRead()) {
                return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "APK unavailable");
            }
            long len = apkFile.length();
            String mime = "application/vnd.android.package-archive";
            if (Method.HEAD.equals(session.getMethod())) {
                Response res = newFixedLengthResponse(Response.Status.OK, mime, "");
                res.addHeader("Content-Length", String.valueOf(len));
                res.addHeader("Cache-Control", "no-store");
                return res;
            }
            FileInputStream fis = new FileInputStream(apkFile);
            Response res = newFixedLengthResponse(Response.Status.OK, mime, fis, len);
            res.addHeader("Content-Disposition", "attachment; filename=\"Drawdle.apk\"");
            res.addHeader("Cache-Control", "no-store");
            return res;
        } catch (Exception e) {
            return newFixedLengthResponse(Response.Status.INTERNAL_ERROR, MIME_PLAINTEXT, "Error serving APK");
        }
    }

    private Response buildOkResponse(String mime, byte[] data) {
        Response res = newFixedLengthResponse(
            Response.Status.OK,
            mime,
            new ByteArrayInputStream(data),
            data.length
        );
        res.addHeader("Cache-Control", "no-cache, must-revalidate");
        res.addHeader("X-Content-Type-Options", "nosniff");
        return res;
    }

    private String sanitizePath(String rawUri) {
        if (rawUri.indexOf('\0') >= 0 || rawUri.indexOf('\\') >= 0) {
            return null;
        }
        String clean = rawUri;
        while (clean.startsWith("/")) {
            clean = clean.substring(1);
        }
        if (clean.isEmpty()) {
            return "";
        }
        String[] parts = clean.split("/");
        StringBuilder sb = new StringBuilder();
        for (String part : parts) {
            if (part.isEmpty() || ".".equals(part)) {
                continue;
            }
            if ("..".equals(part)) {
                return null;
            }
            if (sb.length() > 0) {
                sb.append('/');
            }
            sb.append(part);
        }
        return sb.toString();
    }

    private byte[] readAsset(String assetPath) {
        try (InputStream is = ctx.getAssets().open(assetPath);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) != -1) {
                bos.write(buf, 0, n);
            }
            return bos.toByteArray();
        } catch (IOException ignored) {
            return null;
        }
    }

    private String getMimeType(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript; charset=utf-8";
        if (lower.endsWith(".json")) return "application/json; charset=utf-8";
        if (lower.endsWith(".webmanifest")) return "application/manifest+json; charset=utf-8";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }
}
