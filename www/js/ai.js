/* ===================== BYOK GOOGLE GEMINI REST v1beta (ZERO SDKs, ZERO BACKEND, ZERO HARDCODED KEYS) ===================== */
const AI_CFG_KEY = "drawdle_ai_cfg";
const GEMINI_API_HOST = "generativelanguage.googleapis.com";
const GEMINI_STUDIO_URL = "https://aistudio.google.com/apikey";
const GEMINI_DEFAULT_MODEL = "gemini-flash-lite-latest";
const GEMINI_PRESET_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.0-flash"
];
const GEMINI_KEY_REGEX = /(?:AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_-]{20,}(?:\.[0-9A-Za-z_-]+)*)/;
const GEMINI_MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB

function loadAiCfg() {
  const saved = safeReadJson(localStorage, AI_CFG_KEY, {}) || {};
  const discovered = Array.isArray(saved.discoveredModels)
    ? saved.discoveredModels.filter((m) => typeof m === "string" && m.trim())
    : [];
  const rawModel = typeof saved.model === "string" ? saved.model.trim() : "";
  return {
    apiKey: extractGeminiApiKey(saved.apiKey || ""),
    model: rawModel || GEMINI_DEFAULT_MODEL,
    verified: Boolean(saved.verified && extractGeminiApiKey(saved.apiKey || "")),
    discoveredModels: discovered
  };
}

let aiCfg = loadAiCfg();
let aiPreviewWords = [];
let aiSelectedSet = new Set();
let aiAttachmentMeta = null; // { name, size, mimeType, base64 }
let aiRequestInFlight = false;
let aiKeyVisible = false;

function saveAiCfg() {
  safeWriteJson(localStorage, AI_CFG_KEY, aiCfg);
  syncAiStatusIndicators();
}

function extractGeminiApiKey(raw) {
  const m = String(raw || "").match(GEMINI_KEY_REGEX);
  return m ? m[0] : "";
}

function hasConfiguredGeminiKey() {
  return Boolean(extractGeminiApiKey(aiCfg.apiKey));
}

function parseTolerantJson(rawText) {
  let clean = String(rawText || "").trim();
  clean = clean.replace(/```(?:json)?\s*/gi, "").replace(/```/g, "").trim();
  const first = clean.indexOf("{");
  const last = clean.lastIndexOf("}");
  if (first >= 0 && last > first) {
    clean = clean.slice(first, last + 1);
  }
  return JSON.parse(clean);
}

function renderSafeMarkdown(rawText) {
  let html = escapeHtml(String(rawText || ""));
  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  const lines = html.split(/\r?\n/);
  const out = [];
  let inList = false;
  for (const line of lines) {
    const trimmed = line.trim();
    const bullet = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bullet) {
      if (!inList) {
        out.push('<ul class="md-list">');
        inList = true;
      }
      out.push(`<li>${bullet[1]}</li>`);
    } else {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      if (trimmed) out.push(`<p>${line}</p>`);
    }
  }
  if (inList) out.push("</ul>");
  return out.join("");
}

function pickBestGeminiModel(models) {
  const list = Array.isArray(models) ? models.filter(Boolean) : [];
  if (list.length === 0) return GEMINI_DEFAULT_MODEL;
  if (list.includes("gemini-flash-lite-latest")) return "gemini-flash-lite-latest";
  const stableFlashLite = list.find((m) => /flash-lite/.test(m) && !/(exp|preview|vision|audio|tts|image)/.test(m));
  if (stableFlashLite) return stableFlashLite;
  if (list.includes("gemini-2.5-flash")) return "gemini-2.5-flash";
  const stableFlash = list.find((m) => /flash/.test(m) && !/(exp|preview|vision|audio|tts|image)/.test(m));
  if (stableFlash) return stableFlash;
  return list[0];
}

function translateGeminiError(status, rawMessage = "", isTimeout = false) {
  const msg = String(rawMessage || "").toLowerCase();
  if (isTimeout) {
    return "La solicitud tardó demasiado. Revisa tu conexión e inténtalo nuevamente.";
  }
  if (status === 0 || /failed to fetch|networkerror|network request failed|load failed/.test(msg)) {
    return "Sin conexión con Google Gemini. Revisa tu internet o si existe restricción regional (VPN).";
  }
  if ((status === 400 || status === 401 || status === 403) && /(location|region|country|not supported)/.test(msg)) {
    return "Google Gemini no está disponible en tu región actual. Prueba activando una VPN y vuelve a intentar.";
  }
  if (status === 401 && /access_token_type_unsupported/.test(msg)) {
    return "Si acabas de crear esta clave (AQ...), espera 1 minuto a que Google la active y vuelve a pulsar «Guardar y probar». Si el error persiste, crea una clave nueva en Google AI Studio.";
  }
  if (status === 400 || status === 401 || status === 403) {
    return "Clave API inválida o incompleta. Verifica que empiece por AQ... o AIza... y cópiala completa desde Google AI Studio.";
  }
  if (status === 404) {
    return "El modelo seleccionado no está disponible para tu clave. Pulsa «Buscar modelos» para elegir uno compatible.";
  }
  if (status === 429) {
    return "Límite temporal gratuito de Gemini alcanzado. Espera 1 minuto y vuelve a intentarlo.";
  }
  if (status >= 500 && status <= 504) {
    return "Google Gemini está experimentando lentitud temporal. Intenta de nuevo en unos segundos.";
  }
  return rawMessage ? String(rawMessage) : "No se pudo completar la solicitud a Google Gemini.";
}

function getAllAvailableGeminiModels() {
  const seen = new Set();
  const out = [];
  for (const m of [...GEMINI_PRESET_MODELS, ...(aiCfg.discoveredModels || [])]) {
    const clean = String(m || "").trim().replace(/^models\//, "");
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function readBlobAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || "");
      const comma = res.indexOf(",");
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error("No se pudo leer el archivo seleccionado."));
    reader.readAsDataURL(file);
  });
}

async function fileToBase64Checked(file) {
  if (!file) throw new Error("No se seleccionó ningún archivo.");
  const mimeType = String(file.type || "").toLowerCase();
  const isImage = mimeType.startsWith("image/");
  const isPdf = mimeType === "application/pdf";
  if (!isImage && !isPdf) {
    throw new Error("Solo se admiten imágenes (JPG, PNG, WebP) o documentos PDF.");
  }
  if (file.size > GEMINI_MAX_ATTACHMENT_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(`El archivo pesa ${mb} MB y supera el límite máximo de 15 MB.`);
  }
  const base64 = await readBlobAsBase64(file);
  return {
    name: file.name || (isPdf ? "documento.pdf" : "imagen"),
    size: file.size,
    mimeType,
    base64
  };
}

async function geminiListModels(apiKey) {
  const cleanKey = extractGeminiApiKey(apiKey);
  if (!cleanKey) {
    const err = new Error(translateGeminiError(400, "invalid api key"));
    err.status = 400;
    throw err;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const url = `https://${GEMINI_API_HOST}/v1beta/models?key=${encodeURIComponent(cleanKey)}`;
    const res = await fetch(url, {
      method: "GET",
      headers: { "x-goog-api-key": cleanKey },
      signal: ctrl.signal
    });
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      const apiMsg = data?.error?.message || `HTTP ${res.status}`;
      const reason = data?.error?.details?.[0]?.reason || "";
      const err = new Error(translateGeminiError(res.status, `${apiMsg} ${reason}`.trim()));
      err.status = res.status;
      throw err;
    }
    const rawModels = Array.isArray(data?.models) ? data.models : [];
    const models = rawModels
      .filter((m) =>
        Array.isArray(m?.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes("generateContent") &&
        String(m?.name || "").toLowerCase().includes("gemini")
      )
      .map((m) => String(m.name).replace(/^models\//, ""))
      .filter(Boolean);
    return Array.from(new Set(models));
  } catch (e) {
    if (e && e.status) throw e;
    const isTimeout = e && e.name === "AbortError";
    const err = new Error(translateGeminiError(0, e?.message || "", isTimeout));
    err.status = 0;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function geminiGenerate({ prompt, parts, attachments, model, expectJson = false, timeoutMs = 45000 } = {}) {
  const cleanKey = extractGeminiApiKey(aiCfg.apiKey);
  if (!cleanKey) {
    const err = new Error(translateGeminiError(400, "missing api key"));
    err.status = 400;
    throw err;
  }
  const useModel = String(model || aiCfg.model || GEMINI_DEFAULT_MODEL).trim().replace(/^models\//, "") || GEMINI_DEFAULT_MODEL;
  const reqParts = Array.isArray(parts) ? [...parts] : [];
  if (typeof prompt === "string" && prompt.trim()) {
    reqParts.push({ text: prompt });
  }
  if (Array.isArray(attachments)) {
    for (const att of attachments) {
      if (att && att.mimeType && att.base64) {
        reqParts.push({ inline_data: { mime_type: att.mimeType, data: att.base64 } });
      }
    }
  }
  if (reqParts.length === 0) {
    throw new Error("No se envió texto ni archivo para Gemini.");
  }

  const generationConfig = { temperature: expectJson ? 0 : 0.35 };
  if (expectJson) generationConfig.responseMimeType = "application/json";

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const url = `https://${GEMINI_API_HOST}/v1beta/models/${encodeURIComponent(useModel)}:generateContent?key=${encodeURIComponent(cleanKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": cleanKey
      },
      body: JSON.stringify({
        contents: [{ parts: reqParts }],
        generationConfig
      }),
      signal: ctrl.signal
    });
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      const apiMsg = data?.error?.message || `HTTP ${res.status}`;
      const reason = data?.error?.details?.[0]?.reason || "";
      const err = new Error(translateGeminiError(res.status, `${apiMsg} ${reason}`.trim()));
      err.status = res.status;
      throw err;
    }

    const cand = Array.isArray(data?.candidates) ? data.candidates[0] : null;
    const text = (Array.isArray(cand?.content?.parts) ? cand.content.parts : [])
      .map((p) => (typeof p?.text === "string" ? p.text : ""))
      .join("")
      .trim();

    if (!text) {
      const blockReason = data?.promptFeedback?.blockReason;
      const finishReason = cand?.finishReason;
      if (blockReason) {
        throw new Error(`Gemini bloqueó la solicitud (${blockReason}). Intenta reformular el tema o archivo.`);
      }
      if (finishReason && finishReason !== "STOP") {
        throw new Error(`Gemini no devolvió texto completo (${finishReason}). Intenta de nuevo con otro tema.`);
      }
      throw new Error("Gemini devolvió una respuesta vacía. Intenta de nuevo.");
    }

    if (expectJson) {
      return { text, json: parseTolerantJson(text), model: useModel };
    }
    return { text, model: useModel };
  } catch (e) {
    if (e && e.status) throw e;
    if (e instanceof SyntaxError) {
      throw new Error("Gemini respondió con un formato inesperado. Pulsa generar nuevamente.");
    }
    const isTimeout = e && e.name === "AbortError";
    if (!isTimeout && e && typeof e.message === "string" && e.message.startsWith("Gemini ")) throw e;
    const err = new Error(translateGeminiError(0, e?.message || "", isTimeout));
    err.status = 0;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* ===================== SETTINGS & GUIDED GEMINI UI ===================== */
function setAiConfigStatus(tone, htmlContent) {
  const box = document.getElementById("aiConfigStatusBox");
  if (!box) return;
  if (!htmlContent) {
    box.style.display = "none";
    box.innerHTML = "";
    return;
  }
  box.className = `ai-status-box tone-${tone || "neutral"}`;
  box.innerHTML = htmlContent;
  box.style.display = "flex";
}

function syncAiStatusIndicators() {
  const active = hasConfiguredGeminiKey();
  const badge = document.getElementById("aiSettingsStatusBadge");
  if (badge) {
    badge.textContent = active ? "Activa (Gemini)" : "Inactiva";
    badge.className = active ? "badge ok" : "badge neutral";
  }
  const dot = document.getElementById("homeAiDot");
  if (dot) {
    dot.classList.toggle("active", active);
    dot.title = active ? "IA Gemini activa" : "IA Gemini sin configurar";
  }
  const modelBadge = document.getElementById("aiActiveModelBadge");
  if (modelBadge) {
    modelBadge.textContent = aiCfg.model || GEMINI_DEFAULT_MODEL;
  }
}

function renderAiModelChips() {
  const models = getAllAvailableGeminiModels();
  const dl = document.getElementById("aiModelDatalist");
  if (dl) {
    dl.innerHTML = models.map((m) => `<option value="${escapeHtml(m)}"></option>`).join("");
  }
  const chips = document.getElementById("aiModelChips");
  if (chips) {
    const activeModel = (document.getElementById("aiModel")?.value || aiCfg.model || GEMINI_DEFAULT_MODEL).trim();
    chips.innerHTML = models.slice(0, 10).map((m) => {
      const sel = m === activeModel;
      return `<button type="button" class="preset-btn ai-model-chip ${sel ? "active" : ""}" data-model="${escapeHtml(m)}" onclick="selectAiModelPreset(this.dataset.model)">${escapeHtml(m)}</button>`;
    }).join("");
  }
}

function selectAiModelPreset(model) {
  const clean = String(model || "").trim().replace(/^models\//, "");
  if (!clean) return;
  aiCfg.model = clean;
  saveAiCfg();
  const inp = document.getElementById("aiModel");
  if (inp) inp.value = clean;
  renderAiModelChips();
}

function syncAiSettingsUI() {
  syncAiStatusIndicators();
  const keyInp = document.getElementById("aiApiKey");
  if (keyInp) {
    keyInp.value = aiCfg.apiKey || "";
    keyInp.type = aiKeyVisible ? "text" : "password";
  }
  const eyeBtn = document.getElementById("btnToggleAiKeyVis");
  if (eyeBtn) {
    eyeBtn.textContent = aiKeyVisible ? "Ocultar" : "Mostrar";
    eyeBtn.setAttribute("aria-pressed", aiKeyVisible ? "true" : "false");
  }
  const modelInp = document.getElementById("aiModel");
  if (modelInp) modelInp.value = aiCfg.model || GEMINI_DEFAULT_MODEL;
  const removeBtn = document.getElementById("btnRemoveGeminiKey");
  if (removeBtn) removeBtn.style.display = hasConfiguredGeminiKey() ? "inline-flex" : "none";
  renderAiModelChips();
}

function openSettingsModal(opts = {}) {
  const modal = document.getElementById("settingsModal");
  if (!modal) return;
  if (typeof syncSettingsUI === "function") syncSettingsUI();
  syncAiSettingsUI();

  const acc = document.getElementById("aiSettingsAccordion");
  if (acc && (opts.openAi || !hasConfiguredGeminiKey())) acc.open = true;

  const guide = document.getElementById("aiGuideDetails");
  if (guide) {
    if (opts.expandGuide || !hasConfiguredGeminiKey()) guide.open = true;
    else if (aiCfg.verified) guide.open = false;
  }

  modal.classList.add("open");
}

function closeSettingsModal() {
  const modal = document.getElementById("settingsModal");
  if (modal) modal.classList.remove("open");
}

function openAiGuideFromGuard() {
  const guard = document.getElementById("aiGuardModal");
  if (guard) guard.classList.remove("open");
  openSettingsModal({ openAi: true, expandGuide: true });
  // Intentionally do NOT focus #aiApiKey so the mobile keyboard stays closed over the 4-step guide.
}

function closeAiGuardModal() {
  const guard = document.getElementById("aiGuardModal");
  if (guard) guard.classList.remove("open");
}

async function openAiStudioExternal() {
  const pl = typeof getPlugin === "function" ? getPlugin() : null;
  if (pl && typeof pl.openExternalUrl === "function") {
    try {
      await pl.openExternalUrl({ url: GEMINI_STUDIO_URL });
      return;
    } catch (_) {}
  }
  window.open(GEMINI_STUDIO_URL, "_blank", "noopener,noreferrer");
}

function toggleGeminiKeyVisibility() {
  aiKeyVisible = !aiKeyVisible;
  const keyInp = document.getElementById("aiApiKey");
  const eyeBtn = document.getElementById("btnToggleAiKeyVis");
  if (keyInp) keyInp.type = aiKeyVisible ? "text" : "password";
  if (eyeBtn) {
    eyeBtn.textContent = aiKeyVisible ? "Ocultar" : "Mostrar";
    eyeBtn.setAttribute("aria-pressed", aiKeyVisible ? "true" : "false");
  }
}

async function pasteGeminiApiKey() {
  const keyInp = document.getElementById("aiApiKey");
  try {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
      throw new Error("Clipboard unavailable");
    }
    const text = await navigator.clipboard.readText();
    const key = extractGeminiApiKey(text);
    if (key) {
      if (keyInp) keyInp.value = key;
      toast("Clave detectada. Verificando...", "ok");
      await saveAndTestGeminiKey();
    } else {
      if (keyInp) {
        keyInp.value = String(text || "").trim();
        keyInp.focus();
      }
      setAiConfigStatus("warn", `<span>El portapapeles no contiene una clave válida (<code>AQ...</code> o <code>AIza...</code>). Copia la clave completa en Google AI Studio.</span>`);
    }
  } catch (_) {
    if (keyInp) keyInp.focus();
    setAiConfigStatus("warn", `<span>No se pudo leer el portapapeles automáticamente. Mantén presionado el campo de arriba y toca <strong>Pegar</strong>.</span>`);
  }
}

function setAiActionButtonsDisabled(disabled) {
  ["btnSaveTestGemini", "btnDiscoverGeminiModels", "btnPasteGeminiKey"].forEach((id) => {
    const b = document.getElementById(id);
    if (b) b.disabled = disabled;
  });
}

async function saveAndTestGeminiKey() {
  if (aiRequestInFlight) return;
  const keyInp = document.getElementById("aiApiKey");
  const modelInp = document.getElementById("aiModel");
  const raw = keyInp ? keyInp.value : "";
  const key = extractGeminiApiKey(raw);
  if (!key) {
    setAiConfigStatus("err", `<span>La clave debe empezar por <code>AQ...</code> o <code>AIza...</code> y estar completa.</span>`);
    toast("Formato de clave inválido", "err");
    return;
  }

  // Save locally FIRST so the user never loses the key if the network fails.
  aiCfg.apiKey = key;
  aiCfg.model = (modelInp?.value || "").trim().replace(/^models\//, "") || GEMINI_DEFAULT_MODEL;
  aiCfg.verified = false;
  saveAiCfg();
  if (keyInp) keyInp.value = key;
  syncAiSettingsUI();

  aiRequestInFlight = true;
  setAiActionButtonsDisabled(true);
  setAiConfigStatus("warn", `<span>Clave guardada en local. Probando conexión con Google Gemini...</span>`);
  try {
    const models = await geminiListModels(key);
    aiCfg.discoveredModels = models;
    aiCfg.verified = true;
    if (!models.includes(aiCfg.model) && models.length > 0) {
      aiCfg.model = pickBestGeminiModel(models);
    }
    saveAiCfg();
    syncAiSettingsUI();
    const guide = document.getElementById("aiGuideDetails");
    if (guide) guide.open = false;
    setAiConfigStatus(
      "ok",
      `<span><strong>¡Conexión exitosa!</strong> ${models.length} modelos compatibles encontrados (activo: <code>${escapeHtml(aiCfg.model)}</code>).</span>
       <button type="button" class="btn btn-sm btn-success" onclick="closeSettingsModal(); openAiWordsModal();">Abrir Generador IA</button>`
    );
    playTurnCue();
    toast("Gemini conectado y listo", "ok");
  } catch (err) {
    setAiConfigStatus("err", `<span><strong>Guardada localmente, pero falló la prueba:</strong> ${escapeHtml(err?.message || "Error de red")}</span>`);
    toast("No se pudo verificar la clave", "err");
  } finally {
    aiRequestInFlight = false;
    setAiActionButtonsDisabled(false);
  }
}

async function discoverGeminiModels() {
  if (aiRequestInFlight) return;
  const key = extractGeminiApiKey(document.getElementById("aiApiKey")?.value || aiCfg.apiKey);
  if (!key) {
    const guide = document.getElementById("aiGuideDetails");
    if (guide) guide.open = true;
    setAiConfigStatus("warn", `<span>Primero pega tu clave <code>AQ...</code> o <code>AIza...</code> para buscar modelos compatibles.</span>`);
    return;
  }
  aiCfg.apiKey = key;
  saveAiCfg();
  aiRequestInFlight = true;
  setAiActionButtonsDisabled(true);
  setAiConfigStatus("warn", `<span>Buscando modelos compatibles en Google AI Studio...</span>`);
  try {
    const models = await geminiListModels(key);
    aiCfg.discoveredModels = models;
    aiCfg.verified = true;
    aiCfg.model = pickBestGeminiModel(models);
    saveAiCfg();
    syncAiSettingsUI();
    setAiConfigStatus("ok", `<span>Se encontraron <strong>${models.length}</strong> modelos. Seleccionado automáticamente: <code>${escapeHtml(aiCfg.model)}</code>.</span>`);
    toast(`${models.length} modelos actualizados`, "ok");
  } catch (err) {
    setAiConfigStatus("err", `<span>${escapeHtml(err?.message || "No se pudieron listar los modelos")}</span>`);
  } finally {
    aiRequestInFlight = false;
    setAiActionButtonsDisabled(false);
  }
}

function promptRemoveGeminiKey() {
  openConfirmModal(
    "¿Quitar clave de Gemini?",
    "Se eliminará tu API Key guardada en este dispositivo. Podrás volver a pegarla cuando quieras.",
    "Quitar clave",
    () => {
      aiCfg.apiKey = "";
      aiCfg.verified = false;
      aiCfg.discoveredModels = [];
      aiKeyVisible = false;
      saveAiCfg();
      syncAiSettingsUI();
      const guide = document.getElementById("aiGuideDetails");
      if (guide) guide.open = true;
      setAiConfigStatus("neutral", `<span>Clave eliminada. Sigue la guía para conectar una nueva cuando quieras.</span>`);
      toast("Clave de Gemini eliminada");
    }
  );
}

/* ===================== AI CATEGORY GENERATOR (WITH PROACTIVE GUARD + MULTIMODAL <= 15 MB) ===================== */
function openAiWordsModal() {
  if (!hasConfiguredGeminiKey()) {
    const guard = document.getElementById("aiGuardModal");
    if (guard) guard.classList.add("open");
    else openSettingsModal({ openAi: true, expandGuide: true });
    return;
  }
  const modal = document.getElementById("aiWordsModal");
  if (!modal) return;
  syncAiStatusIndicators();
  renderAiPreview();
  renderAiAttachmentBadge();
  modal.classList.add("open");
}

function closeAiWordsModal() {
  const modal = document.getElementById("aiWordsModal");
  if (modal) modal.classList.remove("open");
}

function pickAiTopicChip(topic) {
  const inp = document.getElementById("aiTopicInput");
  if (inp) {
    inp.value = topic;
    inp.focus();
  }
  playTapCue();
}

function renderAiAttachmentBadge() {
  const info = document.getElementById("aiAttachmentInfo");
  const clearBtn = document.getElementById("btnClearAiAttachment");
  if (!info) return;
  if (!aiAttachmentMeta) {
    info.textContent = "Opcional: foto o PDF (máx. 15 MB)";
    if (clearBtn) clearBtn.style.display = "none";
    return;
  }
  const kb = (aiAttachmentMeta.size / 1024).toFixed(0);
  const label = aiAttachmentMeta.size >= 1024 * 1024
    ? `${(aiAttachmentMeta.size / (1024 * 1024)).toFixed(1)} MB`
    : `${kb} KB`;
  info.textContent = `Adjunto: ${aiAttachmentMeta.name} (${label})`;
  if (clearBtn) clearBtn.style.display = "inline-flex";
}

async function onAiAttachmentSelected(event) {
  const file = event && event.target && event.target.files ? event.target.files[0] : null;
  if (!file) return;
  try {
    aiAttachmentMeta = await fileToBase64Checked(file);
    renderAiAttachmentBadge();
    toast("Archivo adjuntado listo para Gemini", "ok");
  } catch (err) {
    aiAttachmentMeta = null;
    if (event.target) event.target.value = "";
    renderAiAttachmentBadge();
    toast(err?.message || "No se pudo adjuntar el archivo", "err");
  }
}

function clearAiAttachment() {
  aiAttachmentMeta = null;
  const inp = document.getElementById("aiAttachmentInput");
  if (inp) inp.value = "";
  renderAiAttachmentBadge();
}

async function runAiWordGeneration() {
  if (aiRequestInFlight) return;
  if (!hasConfiguredGeminiKey()) {
    closeAiWordsModal();
    openAiGuideFromGuard();
    return;
  }

  const topic = (document.getElementById("aiTopicInput")?.value || "").trim();
  const difficulty = document.getElementById("aiDifficulty")?.value || "normal";
  const count = parseInt(document.getElementById("aiCount")?.value || "25", 10);
  const statusEl = document.getElementById("aiStatusText");
  const tipBox = document.getElementById("aiTipBox");
  const btn = document.getElementById("btnGenerateAi");

  if (!topic && !aiAttachmentMeta) {
    toast("Escribe un tema o adjunta una foto/PDF", "warn");
    return;
  }

  const diffDesc = {
    easy: "fáciles y cotidianas para niños",
    normal: "divertidas y variadas para familia y amigos",
    hard: "retadoras, divertidas o ingeniosas"
  }[difficulty] || "variadas y dibujables";

  const sourceDesc = aiAttachmentMeta
    ? (topic
        ? `Tema pedido: "${topic}". Además extrae ideas visuales dibujables del archivo adjunto.`
        : `Analiza la imagen o documento PDF adjunto y extrae conceptos dibujables.`)
    : `Tema: "${topic}".`;

  const prompt = [
    `Actúa como creador de categorías para Drawdle (juego de mesa de dibujo en español).`,
    sourceDesc,
    `Genera exactamente ${count} palabras o conceptos cortos (1 a 3 palabras) que sean MUY dibujables, ${diffDesc}, sin repetir.`,
    `Responde ÚNICAMENTE con un objeto JSON válido con esta estructura exacta:`,
    `{"category": "Nombre corto", "tip": "Una pista breve opcional para jugar en formato Markdown simple", "words": ["Palabra 1", "Palabra 2"]}`
  ].join("\n");

  aiRequestInFlight = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Generando lista...";
  }
  if (statusEl) {
    statusEl.textContent = "Consultando Google Gemini...";
    statusEl.className = "badge cyan";
    statusEl.style.display = "inline-flex";
  }
  if (tipBox) tipBox.style.display = "none";

  try {
    const res = await geminiGenerate({
      prompt,
      attachments: aiAttachmentMeta ? [aiAttachmentMeta] : [],
      model: aiCfg.model || GEMINI_DEFAULT_MODEL,
      expectJson: true,
      timeoutMs: 45000
    });
    const parsed = res.json || {};
    const words = Array.isArray(parsed.words)
      ? Array.from(new Set(parsed.words.map((w) => String(w || "").trim()).filter(Boolean)))
      : [];
    if (words.length === 0) throw new Error("Gemini no devolvió palabras dibujables. Prueba otro tema.");

    aiPreviewWords = words;
    aiSelectedSet = new Set(words);
    const catInp = document.getElementById("aiCategoryName");
    if (catInp) catInp.value = String(parsed.category || topic || "Lista Gemini").trim().slice(0, 40);
    if (tipBox && parsed.tip) {
      tipBox.innerHTML = renderSafeMarkdown(String(parsed.tip));
      tipBox.style.display = "block";
    }
    renderAiPreview();
    playTurnCue();
    if (statusEl) {
      statusEl.textContent = `¡Listo! ${words.length} palabras con ${res.model}. Toca para descartar las que no quieras.`;
      statusEl.className = "badge ok";
    }
  } catch (err) {
    const msg = (err && err.message) || "Error al conectar con Google Gemini";
    if (statusEl) {
      statusEl.textContent = String(msg);
      statusEl.className = "badge err";
    }
    toast("No se pudo generar la categoría", "err");
  } finally {
    aiRequestInFlight = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "✨ Generar categoría con Gemini";
    }
  }
}

function toggleAiWordChip(word) {
  if (aiSelectedSet.has(word)) aiSelectedSet.delete(word);
  else aiSelectedSet.add(word);
  renderAiPreview();
}

function renderAiPreview() {
  const box = document.getElementById("aiPreviewBox");
  const list = document.getElementById("aiPreviewChips");
  const saveBtn = document.getElementById("btnSaveAiCategory");
  if (!box || !list) return;

  if (aiPreviewWords.length === 0) {
    box.style.display = "none";
    return;
  }
  box.style.display = "flex";
  list.innerHTML = aiPreviewWords.map((w) => {
    const active = aiSelectedSet.has(w);
    return `<button type="button" class="ai-word-chip ${active ? "selected" : ""}" data-word="${escapeHtml(w)}" onclick="toggleAiWordChip(this.dataset.word)">${active ? "✓ " : ""}${escapeHtml(w)}</button>`;
  }).join("");
  if (saveBtn) {
    saveBtn.disabled = aiSelectedSet.size === 0;
    saveBtn.textContent = `Guardar en Banco Offline (${aiSelectedSet.size})`;
  }
}

function saveAiCategoryToBank() {
  const cat = (document.getElementById("aiCategoryName")?.value || "").trim().slice(0, 40);
  const words = aiPreviewWords.filter((w) => aiSelectedSet.has(w));
  if (!cat || words.length === 0) {
    toast("Asigna un nombre y selecciona al menos 1 palabra", "warn");
    return;
  }
  if (!wordBank[cat]) wordBank[cat] = [];
  const seen = new Set(wordBank[cat].map((w) => w.toLowerCase()));
  let added = 0;
  words.forEach((w) => {
    if (!seen.has(w.toLowerCase())) {
      wordBank[cat].push(w);
      seen.add(w.toLowerCase());
      added++;
    }
  });
  enabledCategories.add(cat);
  saveEnabledCategories();
  saveWords();
  if (typeof renderPackToggles === "function") renderPackToggles();

  const wordsModal = document.getElementById("wordsModal");
  if (wordsModal && wordsModal.classList.contains("open") && typeof openWordsModal === "function") {
    openWordsModal(false);
    const sel = document.getElementById("newWordCat");
    if (sel) sel.value = cat;
    if (typeof renderWordsPreviewList === "function") renderWordsPreviewList();
  }

  aiPreviewWords = [];
  aiSelectedSet.clear();
  clearAiAttachment();
  renderAiPreview();
  closeAiWordsModal();
  playWinFanfare();
  toast(`Categoría "${cat}" guardada offline (+${added})`, "ok");
}

async function generateAiMatchAwards(gallery) {
  if (!hasConfiguredGeminiKey()) {
    const err = new Error("Conecta tu clave de Google Gemini en Ajustes para usar el Jurado IA.");
    err.status = 400;
    throw err;
  }
  const list = Array.isArray(gallery) ? gallery : [];
  if (list.length === 0) {
    throw new Error("No hay dibujos suficientes para entregar premios.");
  }

  // Sample up to 8 drawings preserving original gallery indices.
  const sampled = [];
  const step = Math.max(1, list.length / 8);
  const seenIdx = new Set();
  for (let i = 0; i < list.length && sampled.length < 8; i++) {
    const origIdx = Math.min(list.length - 1, Math.floor(i * step));
    if (seenIdx.has(origIdx)) continue;
    seenIdx.add(origIdx);
    sampled.push({ origIdx, item: list[origIdx] });
  }
  if (sampled.length < Math.min(8, list.length)) {
    for (let origIdx = 0; origIdx < list.length && sampled.length < 8; origIdx++) {
      if (!seenIdx.has(origIdx)) {
        seenIdx.add(origIdx);
        sampled.push({ origIdx, item: list[origIdx] });
      }
    }
  }

  const minAwards = Math.min(list.length, 2);
  const maxAwards = Math.min(5, Math.max(2, list.length));
  const parts = [
    {
      text: [
        "Eres el jurado de arte más gracioso, ingenioso y carismático del party game de dibujo Drawdle.",
        `Observa con atención los ${sampled.length} dibujos reales adjuntos y entrega entre ${minAwards} y ${maxAwards} trofeos divertidos en español.`,
        "Incluye siempre cuando aplique:",
        '- "El más creativo" (emoji 🎨, tone "cyan")',
        '- "El más rápido" (emoji ⚡, tone "ok", respetando el menor tiempo elapsedSec entre los que tengan guessed=sí)',
        '- "El más feo" (emoji 🤡, tone "err", broma cariñosa basada en lo que realmente se ve dibujado)',
        '- Opcionales divertidos: "El minimalista" (✨, "purp"), "El más colorido" (🌈, "warn"), "Sobreviviente del caos" (😈, "err"), "Arte abstracto" (🖼️, "purp").',
        "Responde ÚNICAMENTE con un objeto JSON válido con esta estructura exacta:",
        '{"awards":[{"emoji":"🎨","title":"El más creativo","drawingIndex":0,"tone":"cyan","comment":"Comentario breve y gracioso (máx 120 caracteres)"}]}',
        "No inventes índices fuera de rango. Usa tonos solo entre: cyan, ok, err, warn, purp."
      ].join("\n")
    }
  ];

  sampled.forEach(({ item }, sampleIdx) => {
    const meta = [
      `Dibujo #${sampleIdx}:`,
      `palabra="${item.word || "---"}"`,
      `autor="${item.author || "Jugador"}"`,
      `guessed=${item.guessed ? "sí" : "no"}`,
      `elapsedSec=${Number(item.elapsedSec) || 0}`,
      `strokeCount=${Number(item.strokeCount) || 0}`,
      `colorCount=${Number(item.colorCount) || 1}`,
      `sabotaged=${item.sabotaged ? "sí" : "no"}`
    ].join(", ");
    parts.push({ text: meta });

    const imgStr = String(item.img || "");
    const comma = imgStr.indexOf(",");
    if (imgStr.startsWith("data:image/") && comma > 0) {
      const mimeMatch = imgStr.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
      const mimeType = mimeMatch ? mimeMatch[1] : "image/png";
      const base64 = imgStr.slice(comma + 1);
      if (base64) {
        parts.push({ inline_data: { mime_type: mimeType, data: base64 } });
      }
    }
  });

  const res = await geminiGenerate({ parts, expectJson: true, timeoutMs: 35000 });
  const rawAwards = Array.isArray(res.json?.awards) ? res.json.awards : [];
  const allowedTones = new Set(["cyan", "ok", "err", "warn", "purp"]);
  const awards = [];
  for (const raw of rawAwards) {
    if (!raw || typeof raw !== "object") continue;
    const idx = parseInt(raw.drawingIndex, 10);
    if (isNaN(idx) || idx < 0 || idx >= sampled.length) continue;
    const title = String(raw.title || "").trim().slice(0, 32);
    const comment = String(raw.comment || "").trim().slice(0, 140);
    if (!title) continue;
    const tone = allowedTones.has(String(raw.tone || "")) ? String(raw.tone) : "purp";
    const emoji = String(raw.emoji || "🏆").trim().slice(0, 4) || "🏆";
    awards.push({
      emoji,
      title,
      tone,
      comment: comment || "¡Una obra que quedará en la historia de Drawdle!",
      galleryIdx: sampled[idx].origIdx
    });
    if (awards.length >= 5) break;
  }

  if (awards.length === 0) {
    throw new Error("Gemini no devolvió premios válidos. Intenta nuevamente.");
  }
  return { awards, model: res.model };
}

async function judgeDuelRoundWithAi(word, cat, entries) {
  if (!hasConfiguredGeminiKey()) {
    const err = new Error("Conecta tu clave de Google Gemini en Ajustes para usar el Jurado IA.");
    err.status = 400;
    throw err;
  }
  const list = Array.isArray(entries) ? entries : [];
  if (list.length === 0) {
    throw new Error("No hay dibujos para evaluar.");
  }

  const parts = [
    {
      text: [
        "Eres el jurado de arte más divertido, observador y justo del duelo de dibujo Drawdle VS.",
        `Evalúa estos ${list.length} dibujos simultáneos de la palabra "${word || "---"}" (categoría: "${cat || "General"}").`,
        "Reglas estrictas:",
        "- Puntúa CADA dibujo del 1 al 10 (entero).",
        "- Si hay dibujo en blanco (strokeCount=0), dale puntaje 1 y una broma cariñosa.",
        "- En 1v1 evita empatar el primer lugar si uno está claramente mejor o es más ingenioso.",
        "- Escribe comment en español (máx 105 caracteres) describiendo algo real que se vea en el dibujo.",
        "- Asigna un badge corto en español (máx 24 caracteres, ej. 'Más fiel', 'Pura comedia', 'Arte abstracto', 'Gran detalle').",
        "- Incluye un summary gracioso de 1 frase sobre la batalla (máx 130 caracteres).",
        "Responde ÚNICAMENTE con un objeto JSON válido con esta estructura exacta:",
        '{"summary":"Frase corta divertida","scores":[{"index":0,"score":9,"badge":"Más fiel","comment":"Comentario breve basado en el dibujo"}]}',
        "No omitas ningún índice del 0 al " + (list.length - 1) + "."
      ].join("\n")
    }
  ];

  list.forEach((entry, idx) => {
    parts.push({
      text: `Dibujo #${idx}: autor="${entry.name || "Jugador"}", strokeCount=${Number(entry.strokeCount) || 0}, colorCount=${Number(entry.colorCount) || 1}`
    });
    const imgStr = String(entry.img || "");
    const comma = imgStr.indexOf(",");
    if (imgStr.startsWith("data:image/") && comma > 0) {
      const mimeMatch = imgStr.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
      const mimeType = mimeMatch ? mimeMatch[1] : "image/jpeg";
      const base64 = imgStr.slice(comma + 1);
      if (base64) {
        parts.push({ inline_data: { mime_type: mimeType, data: base64 } });
      }
    }
  });

  const res = await geminiGenerate({ parts, expectJson: true, timeoutMs: 35000 });
  const rawScores = Array.isArray(res.json?.scores) ? res.json.scores : [];
  const scoresById = {};

  for (const raw of rawScores) {
    if (!raw || typeof raw !== "object") continue;
    const idx = parseInt(raw.index, 10);
    if (isNaN(idx) || idx < 0 || idx >= list.length) continue;
    const entry = list[idx];
    const numScore = parseInt(raw.score, 10);
    const score = isNaN(numScore) ? 5 : Math.max(1, Math.min(10, numScore));
    const badge = String(raw.badge || "").trim().slice(0, 24) || (score >= 8 ? "Obra maestra" : (score >= 5 ? "Buen intento" : "Arte abstracto"));
    const comment = String(raw.comment || "").trim().slice(0, 110) || "¡Se notó la creatividad bajo presión!";
    scoresById[entry.id] = { score, badge, comment };
  }

  // Ensure every entry always has a valid sanitized score
  list.forEach((entry) => {
    if (!scoresById[entry.id]) {
      const isEmpty = (Number(entry.strokeCount) || 0) <= 0;
      scoresById[entry.id] = {
        score: isEmpty ? 1 : 5,
        badge: isEmpty ? "Lienzo zen" : "Buen intento",
        comment: isEmpty ? "¡Se congeló frente al lienzo en blanco!" : "¡Defendió el honor hasta el último segundo!"
      };
    }
  });

  const summary = String(res.json?.summary || "").trim().slice(0, 130) || "¡Gran duelo sobre la pizarra!";
  return { summary, scoresById, model: res.model };
}

syncAiSettingsUI();
