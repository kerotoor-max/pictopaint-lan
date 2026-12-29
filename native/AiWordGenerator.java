package com.pictopaint.app;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

public final class AiWordGenerator {
    private static final int CONNECT_TIMEOUT_MS = 10000;
    private static final int READ_TIMEOUT_MS = 25000;

    private AiWordGenerator() {}

    public static JSObject generateCategory(
        String provider,
        String apiKey,
        String model,
        String customEndpoint,
        String topic,
        String difficulty,
        int count
    ) throws Exception {
        String cleanProvider = provider == null ? "gemini" : provider.trim().toLowerCase(Locale.ROOT);
        String cleanKey = apiKey == null ? "" : apiKey.trim();
        String cleanTopic = topic == null ? "" : topic.trim();
        if (cleanTopic.length() > 80) {
            cleanTopic = cleanTopic.substring(0, 80).trim();
        }
        String cleanDiff = difficulty == null ? "normal" : difficulty.trim().toLowerCase(Locale.ROOT);
        int safeCount = Math.max(8, Math.min(40, count));

        if (cleanKey.isEmpty()) {
            throw new IllegalArgumentException("Ingresa tu API Key para generar palabras con IA.");
        }
        if (cleanTopic.isEmpty()) {
            throw new IllegalArgumentException("Escribe un tema para la categoría.");
        }

        String diffLabel = "media (retadora pero divertida)";
        if ("facil".equals(cleanDiff) || "easy".equals(cleanDiff)) {
            diffLabel = "fácil (apta para niños y familia)";
        } else if ("dificil".equals(cleanDiff) || "hard".equals(cleanDiff)) {
            diffLabel = "difícil (conceptos ingeniosos pero dibujables)";
        }

        String prompt = "Genera exactamente " + safeCount + " palabras o frases cortas (1 a 3 palabras cada una) "
            + "en español para un juego de mesa de dibujo tipo Pictionary sobre el tema: \"" + cleanTopic + "\". "
            + "Dificultad: " + diffLabel + ". "
            + "Requisitos: que sean concretas, visuales, divertidas de dibujar, sin numeración, sin repeticiones y sin ofensas. "
            + "Responde ÚNICAMENTE con JSON válido con este formato exacto: "
            + "{\"category\":\"Nombre corto de la categoría\",\"words\":[\"palabra1\",\"palabra2\"]}";

        String chosenModel = model == null ? "" : model.trim();
        String rawText;

        if ("gemini".equals(cleanProvider)) {
            if (chosenModel.isEmpty()) chosenModel = "gemini-2.5-flash";
            rawText = callGemini(cleanKey, chosenModel, prompt);
        } else if ("openai".equals(cleanProvider)) {
            if (chosenModel.isEmpty()) chosenModel = "gpt-4o-mini";
            rawText = callOpenAiCompatible("https://api.openai.com/v1/chat/completions", cleanKey, chosenModel, prompt);
        } else if ("groq".equals(cleanProvider)) {
            if (chosenModel.isEmpty()) chosenModel = "llama-3.3-70b-versatile";
            rawText = callOpenAiCompatible("https://api.groq.com/openai/v1/chat/completions", cleanKey, chosenModel, prompt);
        } else if ("custom".equals(cleanProvider)) {
            String endpoint = customEndpoint == null ? "" : customEndpoint.trim();
            if (!endpoint.startsWith("https://")) {
                throw new IllegalArgumentException("El endpoint personalizado debe empezar con https://");
            }
            if (chosenModel.isEmpty()) chosenModel = "gpt-4o-mini";
            rawText = callOpenAiCompatible(endpoint, cleanKey, chosenModel, prompt);
        } else {
            throw new IllegalArgumentException("Proveedor de IA no soportado: " + cleanProvider);
        }

        ParsedPack parsed = parsePackJson(rawText, cleanTopic);
        if (parsed.words.isEmpty()) {
            throw new IOException("La IA no devolvió palabras válidas. Intenta con otro tema.");
        }

        JSArray arr = new JSArray();
        for (String w : parsed.words) {
            arr.put(w);
        }
        JSObject out = new JSObject();
        out.put("category", parsed.category);
        out.put("words", arr);
        out.put("provider", cleanProvider);
        out.put("model", chosenModel);
        return out;
    }

    private static String callGemini(String apiKey, String model, String prompt) throws Exception {
        String encodedModel = URLEncoder.encode(model, StandardCharsets.UTF_8.name());
        String encodedKey = URLEncoder.encode(apiKey, StandardCharsets.UTF_8.name());
        String endpoint = "https://generativelanguage.googleapis.com/v1beta/models/"
            + encodedModel + ":generateContent?key=" + encodedKey;

        JSONObject body = new JSONObject();
        JSONArray contents = new JSONArray();
        JSONObject contentObj = new JSONObject();
        JSONArray parts = new JSONArray();
        parts.put(new JSONObject().put("text", prompt));
        contentObj.put("parts", parts);
        contents.put(contentObj);
        body.put("contents", contents);

        JSONObject genCfg = new JSONObject();
        genCfg.put("temperature", 0.85);
        genCfg.put("responseMimeType", "application/json");
        body.put("generationConfig", genCfg);

        String resp = postHttpsJson(endpoint, null, body.toString());
        JSONObject root = new JSONObject(resp);
        JSONArray candidates = root.optJSONArray("candidates");
        if (candidates == null || candidates.length() == 0) {
            throw new IOException("Gemini no devolvió candidatos.");
        }
        JSONObject first = candidates.getJSONObject(0);
        JSONObject content = first.optJSONObject("content");
        JSONArray outParts = content != null ? content.optJSONArray("parts") : null;
        if (outParts == null || outParts.length() == 0) {
            throw new IOException("Respuesta vacía de Gemini.");
        }
        return outParts.getJSONObject(0).optString("text", "");
    }

    private static String callOpenAiCompatible(String endpoint, String apiKey, String model, String prompt)
            throws Exception {
        JSONObject body = new JSONObject();
        body.put("model", model);
        body.put("temperature", 0.85);
        JSONArray messages = new JSONArray();
        messages.put(new JSONObject().put("role", "system").put("content", "Responde únicamente con JSON válido."));
        messages.put(new JSONObject().put("role", "user").put("content", prompt));
        body.put("messages", messages);

        String resp = postHttpsJson(endpoint, "Bearer " + apiKey, body.toString());
        JSONObject root = new JSONObject(resp);
        JSONArray choices = root.optJSONArray("choices");
        if (choices == null || choices.length() == 0) {
            throw new IOException("El proveedor de IA no devolvió respuestas.");
        }
        JSONObject message = choices.getJSONObject(0).optJSONObject("message");
        return message != null ? message.optString("content", "") : "";
    }

    private static String postHttpsJson(String urlStr, String authHeader, String jsonBody) throws IOException {
        if (!urlStr.startsWith("https://")) {
            throw new IOException("Solo se permiten conexiones HTTPS.");
        }
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        try {
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("User-Agent", "Drawdle-Android/1.2.0");
            if (authHeader != null && !authHeader.isEmpty()) {
                conn.setRequestProperty("Authorization", authHeader);
            }

            byte[] outBytes = jsonBody.getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(outBytes);
                os.flush();
            }

            int code = conn.getResponseCode();
            InputStream raw = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
            String respText = "";
            if (raw != null) {
                try (InputStream in = raw; ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[4096];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        bos.write(buf, 0, n);
                    }
                    respText = bos.toString(StandardCharsets.UTF_8.name());
                }
            }

            if (code == 401 || code == 403) {
                throw new IOException("API Key inválida o sin permisos (HTTP " + code + ").");
            }
            if (code == 429) {
                throw new IOException("Límite de uso alcanzado en tu API Key (HTTP 429). Intenta más tarde.");
            }
            if (code < 200 || code >= 300) {
                throw new IOException("El servicio de IA respondió HTTP " + code + ".");
            }
            return respText;
        } finally {
            conn.disconnect();
        }
    }

    private static ParsedPack parsePackJson(String rawText, String fallbackTopic) throws Exception {
        String cleaned = stripCodeFences(rawText == null ? "" : rawText.trim());
        String category = fallbackTopic;
        Set<String> seenLower = new LinkedHashSet<>();
        Set<String> words = new LinkedHashSet<>();

        JSONArray arr = null;
        if (cleaned.startsWith("[")) {
            arr = new JSONArray(cleaned);
        } else {
            int firstBrace = cleaned.indexOf('{');
            int lastBrace = cleaned.lastIndexOf('}');
            if (firstBrace >= 0 && lastBrace > firstBrace) {
                cleaned = cleaned.substring(firstBrace, lastBrace + 1);
            }
            JSONObject obj = new JSONObject(cleaned);
            String cat = obj.optString("category", "").trim();
            if (!cat.isEmpty() && cat.length() <= 40) {
                category = cat;
            }
            arr = obj.optJSONArray("words");
            if (arr == null) {
                arr = obj.optJSONArray("palabras");
            }
        }

        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                String w = arr.optString(i, "").trim();
                w = w.replaceAll("^\\d+[.)\\-\\s]+", "").trim();
                if (w.isEmpty() || w.length() > 40) continue;
                String key = w.toLowerCase(Locale.ROOT);
                if (seenLower.add(key)) {
                    words.add(w);
                }
            }
        }

        return new ParsedPack(category, words);
    }

    private static String stripCodeFences(String text) {
        if (text.startsWith("```")) {
            int nl = text.indexOf('\n');
            if (nl >= 0) {
                text = text.substring(nl + 1);
            }
            if (text.endsWith("```")) {
                text = text.substring(0, text.length() - 3);
            }
        }
        return text.trim();
    }

    private static final class ParsedPack {
        final String category;
        final Set<String> words;

        ParsedPack(String category, Set<String> words) {
            this.category = category;
            this.words = words;
        }
    }
}
