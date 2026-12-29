/* ===================== BYOK AI CATEGORY GENERATOR (ZERO EXTERNAL URLS IN JS) ===================== */
const AI_CFG_KEY = "drawdle_ai_cfg";
let aiCfg = Object.assign(
  { provider: "gemini", apiKey: "", model: "", customEndpoint: "" },
  safeReadJson(localStorage, AI_CFG_KEY, {})
);
let aiPreviewWords = [];
let aiSelectedSet = new Set();

function saveAiCfg() {
  safeWriteJson(localStorage, AI_CFG_KEY, aiCfg);
}

function openAiWordsModal() {
  const modal = document.getElementById("aiWordsModal");
  if (!modal) return;
  const provSel = document.getElementById("aiProvider");
  const keyInp = document.getElementById("aiApiKey");
  const modelInp = document.getElementById("aiModel");
  const customInp = document.getElementById("aiCustomEndpoint");
  if (provSel) provSel.value = aiCfg.provider || "gemini";
  if (keyInp) keyInp.value = aiCfg.apiKey || "";
  if (modelInp) modelInp.value = aiCfg.model || "";
  if (customInp) customInp.value = aiCfg.customEndpoint || "";
  onAiProviderChange();
  const cfgDetails = document.getElementById("aiKeyDetails");
  if (cfgDetails) cfgDetails.open = !aiCfg.apiKey;
  renderAiPreview();
  modal.classList.add("open");
}

function closeAiWordsModal() {
  const modal = document.getElementById("aiWordsModal");
  if (modal) modal.classList.remove("open");
}

function onAiProviderChange() {
  const prov = (document.getElementById("aiProvider")?.value || "gemini");
  const customWrap = document.getElementById("aiCustomWrap");
  const modelInp = document.getElementById("aiModel");
  if (customWrap) customWrap.style.display = prov === "custom" ? "flex" : "none";
  if (modelInp) {
    const hints = {
      gemini: "gemini-2.5-flash (predeterminado)",
      openai: "gpt-4o-mini (predeterminado)",
      groq: "llama-3.3-70b-versatile (predeterminado)",
      custom: "Nombre del modelo"
    };
    modelInp.placeholder = hints[prov] || "Modelo";
  }
}

function pickAiTopicChip(topic) {
  const inp = document.getElementById("aiTopicInput");
  if (inp) {
    inp.value = topic;
    inp.focus();
  }
  playTapCue();
}

function syncAiCfgFromInputs() {
  aiCfg.provider = document.getElementById("aiProvider")?.value || "gemini";
  aiCfg.apiKey = (document.getElementById("aiApiKey")?.value || "").trim();
  aiCfg.model = (document.getElementById("aiModel")?.value || "").trim();
  aiCfg.customEndpoint = (document.getElementById("aiCustomEndpoint")?.value || "").trim();
  saveAiCfg();
}

async function runAiWordGeneration() {
  syncAiCfgFromInputs();
  const topic = (document.getElementById("aiTopicInput")?.value || "").trim();
  const difficulty = document.getElementById("aiDifficulty")?.value || "normal";
  const count = parseInt(document.getElementById("aiCount")?.value || "25", 10);
  const statusEl = document.getElementById("aiStatusText");
  const btn = document.getElementById("btnGenerateAi");

  if (!topic) {
    toast("Escribe o elige un tema primero", "warn");
    return;
  }

  const pl = typeof getPlugin === "function" ? getPlugin() : null;
  if (!pl || typeof pl.generateAiWords !== "function") {
    if (statusEl) {
      statusEl.textContent = "La generación con IA está disponible en el APK instalado en Android (los invitados usan el banco del anfitrión).";
      statusEl.className = "badge warn";
      statusEl.style.display = "inline-flex";
    }
    return;
  }

  if (!aiCfg.apiKey) {
    const cfgDetails = document.getElementById("aiKeyDetails");
    if (cfgDetails) cfgDetails.open = true;
    toast("Configura tu API Key personal para usar la IA", "warn");
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = "Generando lista...";
  }
  if (statusEl) {
    statusEl.textContent = "Creando palabras dibujables con IA...";
    statusEl.className = "badge cyan";
    statusEl.style.display = "inline-flex";
  }

  try {
    const res = await pl.generateAiWords({
      provider: aiCfg.provider,
      apiKey: aiCfg.apiKey,
      model: aiCfg.model,
      customEndpoint: aiCfg.customEndpoint,
      topic,
      difficulty,
      count
    });
    const words = Array.isArray(res?.words) ? res.words : [];
    if (words.length === 0) throw new Error("No se obtuvieron palabras");
    aiPreviewWords = words;
    aiSelectedSet = new Set(words);
    const catInp = document.getElementById("aiCategoryName");
    if (catInp) catInp.value = res.category || topic;
    renderAiPreview();
    playTurnCue();
    if (statusEl) {
      statusEl.textContent = `¡Listo! ${words.length} palabras generadas. Toca para descartar las que no quieras.`;
      statusEl.className = "badge ok";
    }
  } catch (err) {
    const msg = (err && (err.message || err)) || "Error al conectar con la IA";
    if (statusEl) {
      statusEl.textContent = String(msg);
      statusEl.className = "badge err";
    }
    toast("No se pudo generar la categoría", "err");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "✨ Generar categoría con IA";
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

  aiPreviewWords = [];
  aiSelectedSet.clear();
  renderAiPreview();
  closeAiWordsModal();
  playWinFanfare();
  toast(`Categoría "${cat}" guardada offline (+${added})`, "ok");
}
