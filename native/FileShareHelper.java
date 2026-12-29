package com.pictopaint.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

public final class FileShareHelper {
    private FileShareHelper() {}

    public static JSObject shareBase64File(
        Context ctx,
        String base64Data,
        String filename,
        String mimeType,
        String title
    ) throws Exception {
        if (base64Data == null || base64Data.trim().isEmpty()) {
            throw new IllegalArgumentException("Archivo vacío");
        }

        String raw = base64Data.trim();
        int comma = raw.indexOf(',');
        if (raw.startsWith("data:") && comma >= 0) {
            raw = raw.substring(comma + 1);
        }

        byte[] bytes = Base64.decode(raw, Base64.DEFAULT);
        if (bytes.length == 0) {
            throw new IOException("No se pudo decodificar el archivo");
        }

        String safeName = sanitizeFilename(filename);
        File shareDir = new File(ctx.getCacheDir(), "shared");
        if (!shareDir.exists() && !shareDir.mkdirs()) {
            throw new IOException("No se pudo crear carpeta temporal para compartir");
        }

        // Light cleanup of previous temporary shared files
        File[] oldFiles = shareDir.listFiles();
        if (oldFiles != null) {
            long cutoff = System.currentTimeMillis() - 15L * 60L * 1000L;
            for (File f : oldFiles) {
                if (f.lastModified() < cutoff) {
                    //noinspection ResultOfMethodCallIgnored
                    f.delete();
                }
            }
        }

        File outFile = new File(shareDir, safeName);
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(bytes);
            fos.flush();
        }

        String safeMime = (mimeType == null || mimeType.trim().isEmpty())
            ? "application/octet-stream"
            : mimeType.trim();
        String safeTitle = (title == null || title.trim().isEmpty())
            ? "Compartir desde Drawdle"
            : title.trim();

        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
        Intent sendIntent = new Intent(Intent.ACTION_SEND);
        sendIntent.setType(safeMime);
        sendIntent.putExtra(Intent.EXTRA_STREAM, uri);
        sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

        Intent chooser = Intent.createChooser(sendIntent, safeTitle);
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        ctx.startActivity(chooser);

        JSObject out = new JSObject();
        out.put("shared", true);
        out.put("filename", safeName);
        return out;
    }

    private static String sanitizeFilename(String input) {
        if (input == null || input.trim().isEmpty()) {
            return "drawdle-obra.png";
        }
        String cleaned = input.trim().replaceAll("[^a-zA-Z0-9._-]", "-");
        while (cleaned.startsWith(".")) {
            cleaned = cleaned.substring(1);
        }
        if (cleaned.isEmpty()) {
            return "drawdle-obra.png";
        }
        return cleaned.length() > 80 ? cleaned.substring(0, 80) : cleaned;
    }
}
