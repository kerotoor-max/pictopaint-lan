/* ===================== DRAWDLE WORD PACKS, SETTINGS, AUDIO & WORD MANAGER ===================== */

const DEFAULT_WORDS = {
  "Comida Internacional": [
    "Hamburguesa","Pizza","Pasta","Perro caliente","Ceviche","Sushi","Taco","Burrito","Ensalada","Sopa",
    "Panqueques","Waffles","Helado","Donas","Torta","Galleta","Chocolate","Palomitas","Papas fritas","Sándwich",
    "Aguacate","Plátano","Mango","Patilla","Piña","Naranja","Limón","Guayaba","Fresa","Uva"
  ],
  "Objetos y Casa": [
    "Hamaca","Licuadora","Nevera","Ventilador","Aire acondicionado","Televisor","Control remoto","Sofá","Mesa","Silla",
    "Cama","Almohada","Cobija","Espejo","Lámpara","Reloj de pared","Escoba","Cepillo de dientes","Toalla","Jabón",
    "Peine","Tijera","Martillo","Destornillador","Candado","Llave","Mochila","Bolso","Paraguas","Lentes de sol",
    "Gorra","Zapatos","Cargador","Teléfono","Audífonos","Computadora","Teclado","Mouse","Cuaderno","Lápiz",
    "Borrador","Botella de agua","Termo","Sartén","Maleta","Cámara","Brújula","Alcancía","Linterna","Guitarra"
  ],
  "Acciones": [
    "Bailar","Cantar","Cocinar","Nadar","Correr","Saltar","Dormir","Reír","Llorar","Aplaudir",
    "Dibujar","Pintar","Escribir","Leer","Estudiar","Trabajar","Manejar","Viajar","Pescar","Acampar",
    "Jugar fútbol","Batear","Lanzar","Patinar","Subir escaleras","Barrer","Fregar","Planchar","Lavar ropa","Regar plantas",
    "Tomar fotos","Chatear","Llamar","Escuchar música","Ver televisión","Comer helado","Soplar velas","Abrir regalos","Abrazar","Saludar",
    "Bostezar","Estornudar","Silbar","Guiñar un ojo","Hacer ejercicio","Meditar","Pesarse","Afeitarse","Maquillarse","Peinarse"
  ],
  "Animales": [
    "Perro","Gato","Loro","Tucán","Colibrí","Águila","Búho","Paloma","Gallina","Gallo",
    "Pato","Pavo","Vaca","Toro","Caballo","Burro","Cerdo","Chivo","Oveja","Conejo",
    "Ratón","Ardilla","Mono","Pereza","Jaguar","León","Tigre","Elefante","Jirafa","Cebra",
    "Hipopótamo","Caimán","Iguana","Tortuga","Rana","Sapo","Serpiente","Tiburón","Delfín","Ballena",
    "Pulpo","Cangrejo","Mariposa","Abeja","Pingüino","Koala","Canguro","Flamingo","Zorro","Oso panda"
  ],
  "Lugares": [
    "Playa","Montaña","Río","Cascada","Lago","Isla","Selva","Sabana","Desierto","Cueva",
    "Parque","Plaza","Escuela","Universidad","Hospital","Farmacia","Supermercado","Panadería","Restaurante","Cafetería",
    "Cine","Centro comercial","Aeropuerto","Terminal","Estación de servicio","Taller","Banco","Iglesia","Biblioteca","Gimnasio",
    "Piscina","Hotel","Finca","Puerto","Muelle","Carretera","Autopista","Puente","Túnel","Mirador",
    "Zoológico","Acuario","Circo","Feria","Estadio","Oficina","Museo","Faro","Campanario","Teatro"
  ],
  "Venezuela — Comida": [
    "Arepa","Empanada","Cachapa","Tequeño","Hallaca","Pabellón","Patacón","Tajada","Queso de mano","Caraotas",
    "Sancocho","Mondongo","Asado negro","Pollo a la brasa","Chicha","Papelón con limón","Malta","Café con leche","Cocada","Jugo de parchita",
    "Pan de jamón","Golfeado","Quesillo","Tres leches","Bienmesabe","Arroz con leche","Tostones","Bollito","Mandoca","Pastelito",
    "Guasacaca","Salsa de ajo","Cambur","Lechosa","Níspero","Tamarindo","Pizca andina","Cachito","Catalina","Pelúa"
  ],
  "Venezuela — Cultura y Expresiones": [
    "Cuatro","Arpa","Maracas","Tambor","Gaita","Joropo","Salsa","Merengue","Carnaval","Semana Santa",
    "Piñata","Parranda","Aguinaldo","Nacimiento","Bolas criollas","Dominó","Truco","Papagayo","Trompo","Metras",
    "Perinola","Gurrufío","Escondite","Chinchorro","Budare","Tostiarepa","Coleto","Tobo","Cholas","Comparsa",
    "Disfraz","Máscara","Serenata","Bodega","Caramelos","Chamo","Pana","Guáramo","Sifrino","Chevere"
  ],
  "Venezuela — Fauna y Lugares": [
    "Guacamaya","Turpial","Chigüire","Cachicamo","Cunaguaro","Oso frontino","Tonina","Araguaney","Salto Ángel","Roraima",
    "Los Roques","Médanos de Coro","Teleférico","Plaza Bolívar","Orinoco","Ávila","Margarita","Catatumbo","Gran Sabana","Lago de Maracaibo",
    "Puente sobre el Lago","Parque del Este","Morrocoy","Mochima","Colonia Tovar","Cuevas del Guácharo","La Orchila","El Hatillo","Yaracuy","Canaima"
  ],
  "Películas y Series": [
    "Titanic","Avatar","El Rey León","Toy Story","Shrek","Frozen","Coco","Encanto","Buscando a Nemo","Los Increíbles",
    "Spider-Man","Batman","Superman","Iron Man","Avengers","Harry Potter","El Señor de los Anillos","Star Wars","Jurassic Park","Volver al Futuro",
    "Rápidos y Furiosos","Misión Imposible","Piratas del Caribe","Mi Pobre Angelito","Matilda","Jumanji","E.T.","Rocky","Karate Kid","Matrix",
    "El Chavo del 8","Los Simpson","Dragon Ball","Naruto","Pokémon","Digimon","Bob Esponja","Tom y Jerry","Scooby-Doo","Looney Tunes",
    "Stranger Things","La Casa de Papel","El Juego del Calamar","Friends","Breaking Bad","Game of Thrones","The Walking Dead","Merlina","One Piece","Cobra Kai"
  ],
  "Niños y Familia": [
    "Sol","Luna","Estrella","Nube","Arcoíris","Flor","Árbol","Casa","Castillo","Barco",
    "Avión","Carro","Tren","Bicicleta","Globo","Cometa","Pastel","Regalo","Payaso","Princesa",
    "Pirata","Unicornio","Dinosaurio","Robot","Cohete","Estrella de mar","Nieve","Muñeco de nieve","Fantasmita","Corazón"
  ],
  "Difícil": [
    "Electricidad","Gravedad","Ecosistema","Fotosíntesis","Democracia","Inflación","Algoritmo","Inteligencia artificial","Realidad virtual","Satélite",
    "Telescopio","Microscopio","Termómetro","Estetoscopio","Paracaídas","Submarino","Helicóptero","Astronauta","Arqueólogo","Arquitecto",
    "Cirujano","Abogado","Periodista","Fotógrafo","Director de cine","Ilusionista","Malabarista","Equilibrista","Nostalgia","Paciencia",
    "Sarcasmo","Suspenso","Pesadilla","Espejismo","Laberinto","Camuflaje","Metamorfosis","Eclipse","Terremoto","Huracán",
    "Aurora boreal","Constelación","Agujero negro","Máquina del tiempo","Telepatía","Invisibilidad","Gravedad cero","Paradoja","Caleidoscopio","Fata morgana"
  ]
};

const WORD_PACK_GROUPS = {
  universal: ["Comida Internacional", "Objetos y Casa", "Acciones", "Animales", "Lugares"],
  venezuela: ["Venezuela — Comida", "Venezuela — Cultura y Expresiones", "Venezuela — Fauna y Lugares"],
  pop: ["Películas y Series"],
  kids: ["Niños y Familia"],
  hard: ["Difícil"]
};

const PACK_GROUP_LABELS = {
  universal: "Universal",
  venezuela: "Venezuela",
  pop: "Cine y Series",
  kids: "Niños",
  hard: "Difícil"
};

const TEAM_COLORS = ["#0EA5E9", "#F43F5E", "#10B981", "#F59E0B"];
const DRAW_COLORS = [
  "#0F172A", "#64748B", "#CBD5E1",
  "#E11D48", "#F472B6", "#EA580C",
  "#FACC15", "#FEF08A", "#84CC16",
  "#059669", "#14B8A6", "#38BDF8",
  "#0284C7", "#1D4ED8", "#7C3AED",
  "#FDBA74", "#A16207", "#78350F"
];
const DRAW_COLOR_NAMES = {
  "#0F172A": "Negro tinta", "#64748B": "Gris", "#CBD5E1": "Gris claro",
  "#E11D48": "Rojo", "#F472B6": "Rosa", "#EA580C": "Naranja",
  "#FACC15": "Amarillo", "#FEF08A": "Amarillo suave", "#84CC16": "Verde lima",
  "#059669": "Verde", "#14B8A6": "Turquesa", "#38BDF8": "Celeste",
  "#0284C7": "Azul", "#1D4ED8": "Azul rey", "#7C3AED": "Morado",
  "#FDBA74": "Piel", "#A16207": "Dorado", "#78350F": "Marrón"
};
const IMPOSTOR_COLORS = [
  "#0EA5E9", "#F43F5E", "#10B981", "#F59E0B",
  "#8B5CF6", "#EC4899", "#14B8A6", "#EA580C"
];

const MODE_NAMES = {
  classic: "Clásico",
  impostor: "El Impostor",
  blind: "A Ciegas",
  auction: "Subasta",
  relay: "Relevos 10s"
};

const SPECIAL_META = {
  all: { label: "TODOS", desc: "Todos Juegan: cualquier equipo puede tocar el buzzer." },
  flash: { label: "FLASH", desc: "Mitad de tiempo y +1 casilla extra al acertar." },
  challenge: { label: "RETO", desc: "Palabra de categoría Difícil y +2 casillas extra." },
  steal: { label: "ROBO", desc: "Al acertar avanzas y le quitas 1 casilla al líder rival." },
  goal: { label: "META", desc: "Casilla final: acierta para ganar la partida." }
};

/* ===================== SAFE STORAGE ===================== */
function safeReadJson(store, key, fallback) {
  try {
    const raw = store.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

function safeWriteJson(store, key, value) {
  try {
    store.setItem(key, JSON.stringify(value));
  } catch (e) {}
}

/* ===================== WORD BANK MIGRATION & PACKS ===================== */
function loadWordBank() {
  const saved = safeReadJson(localStorage, "pp_words", null);
  const fresh = JSON.parse(JSON.stringify(DEFAULT_WORDS));
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
    return fresh;
  }
  // Merge legacy or user-added custom words/categories cleanly without losing anything
  const legacyNames = new Set(["Comida y Bebida", "Cultura y Tradiciones"]);
  Object.keys(saved).forEach((cat) => {
    const arr = saved[cat];
    if (!Array.isArray(arr)) return;
    if (legacyNames.has(cat)) {
      // Only migrate words that aren't already in any new default category
      const allDefaultLower = new Set();
      Object.values(fresh).forEach((list) => list.forEach((w) => allDefaultLower.add(w.toLowerCase())));
      arr.forEach((raw) => {
        const w = String(raw || "").trim();
        if (w && !allDefaultLower.has(w.toLowerCase())) {
          if (!fresh["Mis Palabras"]) fresh["Mis Palabras"] = [];
          fresh["Mis Palabras"].push(w);
        }
      });
      return;
    }
    if (!fresh[cat]) {
      fresh[cat] = [];
    }
    const existingLower = new Set(fresh[cat].map((w) => w.toLowerCase()));
    arr.forEach((raw) => {
      const w = String(raw || "").trim();
      if (w && w.length <= 40 && !existingLower.has(w.toLowerCase())) {
        fresh[cat].push(w);
        existingLower.add(w.toLowerCase());
      }
    });
  });
  return fresh;
}

let wordBank = loadWordBank();
let usedWords = new Set(safeReadJson(localStorage, "pp_used", []));
let enabledCategories = new Set(
  safeReadJson(localStorage, "drawdle_enabled_cats", Object.keys(wordBank))
    .filter((c) => Array.isArray(wordBank[c]))
);
if (enabledCategories.size === 0) {
  Object.keys(wordBank).forEach((c) => enabledCategories.add(c));
}

function saveWords() {
  safeWriteJson(localStorage, "pp_words", wordBank);
  updateWordCount();
}

function saveUsed() {
  safeWriteJson(localStorage, "pp_used", [...usedWords]);
}

function saveEnabledCategories() {
  safeWriteJson(localStorage, "drawdle_enabled_cats", [...enabledCategories]);
}

function isCustomCategory(cat) {
  return !Object.prototype.hasOwnProperty.call(DEFAULT_WORDS, cat);
}

function countTotalWords() {
  let total = 0;
  Object.values(wordBank).forEach((arr) => {
    if (Array.isArray(arr)) total += arr.length;
  });
  return total;
}

function updateWordCount() {
  const total = countTotalWords();
  const badge = document.getElementById("wordCountBadge");
  if (badge) badge.textContent = total;
  const modalBadge = document.getElementById("modalWordCountBadge");
  if (modalBadge) modalBadge.textContent = `${total} palabras`;
}

function pickWord(preferredCategory = null) {
  const allCats = Object.keys(wordBank);
  const activeCats = allCats.filter((c) => enabledCategories.has(c) && (wordBank[c] || []).length > 0);
  const sourceCats = activeCats.length > 0 ? activeCats : allCats;
  let pool = [];

  if (preferredCategory && Array.isArray(wordBank[preferredCategory]) && wordBank[preferredCategory].length > 0) {
    wordBank[preferredCategory].forEach((w) => {
      if (!usedWords.has(w)) pool.push({ cat: preferredCategory, word: w });
    });
    if (pool.length === 0) {
      wordBank[preferredCategory].forEach((w) => usedWords.delete(w));
      saveUsed();
      wordBank[preferredCategory].forEach((w) => pool.push({ cat: preferredCategory, word: w }));
    }
  } else {
    sourceCats.forEach((c) => {
      (wordBank[c] || []).forEach((w) => {
        if (!usedWords.has(w)) pool.push({ cat: c, word: w });
      });
    });
    if (pool.length === 0) {
      sourceCats.forEach((c) => (wordBank[c] || []).forEach((w) => usedWords.delete(w)));
      saveUsed();
      sourceCats.forEach((c) => {
        (wordBank[c] || []).forEach((w) => pool.push({ cat: c, word: w }));
      });
    }
  }

  if (pool.length === 0) {
    return { cat: "General", word: "Arepa" };
  }

  const item = pool[Math.floor(Math.random() * pool.length)];
  usedWords.add(item.word);
  saveUsed();
  return item;
}

/* ===================== SETTINGS, AUDIO & HAPTICS ===================== */
const appSettings = Object.assign(
  { sound: true, vibration: true },
  safeReadJson(localStorage, "drawdle_settings", {})
);

function saveSettings() {
  safeWriteJson(localStorage, "drawdle_settings", appSettings);
  syncSettingsUI();
}

function toggleSound() {
  appSettings.sound = !appSettings.sound;
  saveSettings();
  if (appSettings.sound) {
    ensureAudio();
    playTapCue();
  }
  toast(appSettings.sound ? "Sonido activado" : "Sonido silenciado");
}

function toggleVibration() {
  appSettings.vibration = !appSettings.vibration;
  saveSettings();
  if (appSettings.vibration) vibrate(25);
  toast(appSettings.vibration ? "Vibración activada" : "Vibración desactivada");
}

function syncSettingsUI() {
  const sBtn = document.getElementById("btnToggleSound");
  if (sBtn) {
    sBtn.classList.toggle("is-muted", !appSettings.sound);
    sBtn.setAttribute("aria-label", appSettings.sound ? "Silenciar sonido" : "Activar sonido");
    sBtn.title = appSettings.sound ? "Sonido ON" : "Sonido OFF";
    sBtn.innerHTML = appSettings.sound
      ? `<svg class="ic ic-sm" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`
      : `<svg class="ic ic-sm" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
  }
  const vBtn = document.getElementById("btnToggleVib");
  if (vBtn) {
    vBtn.classList.toggle("is-muted", !appSettings.vibration);
    vBtn.setAttribute("aria-label", appSettings.vibration ? "Desactivar vibración" : "Activar vibración");
    vBtn.title = appSettings.vibration ? "Vibración ON" : "Vibración OFF";
  }
  const sSet = document.getElementById("btnSettingsSound");
  if (sSet) {
    sSet.textContent = appSettings.sound ? "Sonido: ON" : "Sonido: OFF";
    sSet.className = "btn btn-sm " + (appSettings.sound ? "btn-success" : "btn-ghost");
    sSet.setAttribute("aria-pressed", appSettings.sound ? "true" : "false");
  }
  const vSet = document.getElementById("btnSettingsVib");
  if (vSet) {
    vSet.textContent = appSettings.vibration ? "Vibración: ON" : "Vibración: OFF";
    vSet.className = "btn btn-sm " + (appSettings.vibration ? "btn-success" : "btn-ghost");
    vSet.setAttribute("aria-pressed", appSettings.vibration ? "true" : "false");
  }
}

let audioCtx = null;
let lastUiClickAt = 0;

function ensureAudio() {
  if (!appSettings.sound) return null;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  } catch (e) {}
  return audioCtx;
}

function beep(freq = 520, dur = 0.09, type = "triangle", vol = 0.085) {
  if (!appSettings.sound) return;
  try {
    const ctx = ensureAudio();
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur + 0.02);
  } catch (e) {}
}

function playUiClick(kind = "default") {
  if (!appSettings.sound) return;
  const now = Date.now();
  if (now - lastUiClickAt < 45) return;
  lastUiClickAt = now;
  if (kind === "primary") {
    beep(620, 0.045, "triangle", 0.055);
    setTimeout(() => beep(780, 0.05, "sine", 0.05), 32);
  } else if (kind === "back") {
    beep(480, 0.04, "sine", 0.045);
    setTimeout(() => beep(370, 0.05, "sine", 0.04), 28);
  } else if (kind === "danger") {
    beep(320, 0.065, "triangle", 0.06);
  } else if (kind === "color") {
    beep(820, 0.032, "sine", 0.045);
  } else {
    beep(660, 0.038, "sine", 0.045);
  }
}

if (!window.__drawdleUiSfxBound) {
  window.__drawdleUiSfxBound = true;
  document.addEventListener("click", (e) => {
    const el = e.target && e.target.closest ? e.target.closest("button, summary, label.btn") : null;
    if (!el) return;
    if (el.disabled || el.getAttribute("aria-disabled") === "true") return;
    if (el.getAttribute("data-sfx") === "none") return;

    const cls = el.classList;
    const txt = (el.textContent || "").trim().toLowerCase();
    let kind = "default";
    if (cls.contains("color-dot")) {
      kind = "color";
    } else if (cls.contains("btn-accent") || txt.includes("quitar") || txt.includes("cerrar sala") || txt.includes("eliminar")) {
      kind = "danger";
    } else if (cls.contains("btn-primary") || cls.contains("btn-success") || cls.contains("btn-ink") || cls.contains("btn-purple") || cls.contains("action-tile")) {
      kind = "primary";
    } else if (txt.startsWith("←") || txt === "✕" || txt === "salir" || txt === "cancelar" || txt === "cerrar") {
      kind = "back";
    }
    playUiClick(kind);
  }, true);
}

function playTapCue() {
  beep(660, 0.045, "sine", 0.055);
}

function playDiceCue() {
  [360, 440, 520, 620].forEach((f, idx) => {
    setTimeout(() => beep(f, 0.045, "triangle", 0.06), idx * 55);
  });
}

function playTickCue() {
  beep(880, 0.04, "sine", 0.055);
}

function playTurnCue() {
  beep(587, 0.08, "triangle", 0.085);
  setTimeout(() => beep(880, 0.13, "triangle", 0.085), 80);
}

function playRelayCue() {
  beep(740, 0.07, "sine", 0.095);
  setTimeout(() => beep(987, 0.12, "triangle", 0.095), 75);
}

function playSabotageCue() {
  beep(330, 0.12, "triangle", 0.1);
  setTimeout(() => beep(247, 0.16, "triangle", 0.1), 95);
  setTimeout(() => beep(196, 0.22, "sine", 0.1), 195);
}

function playWinFanfare() {
  [523.25, 659.25, 783.99, 1046.5].forEach((n, idx) => {
    setTimeout(() => beep(n, idx === 3 ? 0.32 : 0.11, "triangle", 0.095), idx * 95);
  });
}

function vibrate(ms = 25) {
  if (!appSettings.vibration) return;
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch (e) {}
}

/* ===================== UI HELPERS ===================== */
function showScreen(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  const el = document.getElementById(id);
  if (el) el.classList.add("active");
  document.body.classList.toggle("on-lobby", id === "scrLobby");
}

function toast(msg, tone = "default") {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.className = "toast" + (tone !== "default" ? ` toast-${tone}` : "");
  t.style.display = "block";
  clearTimeout(t._tm);
  t._tm = setTimeout(() => {
    t.style.display = "none";
  }, 2700);
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

function uint8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/* ===================== WORDS MODAL & MANAGEMENT ===================== */
function openWordsModal(keepSelected = false) {
  updateWordCount();
  const sel = document.getElementById("newWordCat");
  const prevCat = keepSelected && sel ? sel.value : "";
  const cats = Object.keys(wordBank);
  sel.innerHTML = cats
    .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)} (${wordBank[c].length})${isCustomCategory(c) ? " ★" : ""}</option>`)
    .join("");
  if (prevCat && wordBank[prevCat]) sel.value = prevCat;
  renderWordsPreviewList();
  document.getElementById("wordsModal").classList.add("open");
}

function closeWordsModal() {
  document.getElementById("wordsModal").classList.remove("open");
}

function renderWordsPreviewList() {
  const sel = document.getElementById("newWordCat");
  const filterInp = document.getElementById("wordsSearchInput");
  const listEl = document.getElementById("wordsPreviewList");
  const delCatBtn = document.getElementById("btnDeleteCustomCat");
  if (!sel || !listEl) return;

  const cat = sel.value;
  const q = (filterInp ? filterInp.value : "").trim().toLowerCase();
  const words = (wordBank[cat] || []).filter((w) => !q || w.toLowerCase().includes(q));

  if (delCatBtn) {
    delCatBtn.style.display = isCustomCategory(cat) ? "inline-flex" : "none";
  }

  if (words.length === 0) {
    listEl.innerHTML = `<div class="subtitle center" style="padding:10px">No hay palabras que coincidan.</div>`;
    return;
  }

  listEl.innerHTML = words.slice(0, 60).map((w) =>
    `<span class="word-chip-item">${escapeHtml(w)}<button type="button" aria-label="Eliminar ${escapeHtml(w)}" data-cat="${escapeHtml(cat)}" data-word="${escapeHtml(w)}" onclick="deleteWordFromCategory(this.dataset.cat, this.dataset.word)">✕</button></span>`
  ).join("") + (words.length > 60 ? `<span class="badge neutral">+${words.length - 60} más</span>` : "");
}

function addCustomWord() {
  const cat = document.getElementById("newWordCat").value;
  const inp = document.getElementById("newWordInput");
  const val = inp.value.trim();
  if (!val) {
    toast("Escribe una palabra primero", "warn");
    return;
  }
  if (val.length > 40) {
    toast("Máximo 40 caracteres por palabra", "warn");
    return;
  }
  if (!wordBank[cat]) wordBank[cat] = [];
  if (wordBank[cat].some((w) => w.toLowerCase() === val.toLowerCase())) {
    toast("Esa palabra ya existe en la categoría", "warn");
    return;
  }
  wordBank[cat].push(val);
  enabledCategories.add(cat);
  saveEnabledCategories();
  saveWords();
  inp.value = "";
  openWordsModal(true);
  if (typeof renderPackToggles === "function") renderPackToggles();
  toast("Palabra agregada", "ok");
}

function deleteWordFromCategory(cat, word) {
  if (!wordBank[cat]) return;
  wordBank[cat] = wordBank[cat].filter((w) => w !== word);
  saveWords();
  renderWordsPreviewList();
  if (typeof renderPackToggles === "function") renderPackToggles();
}

function deleteSelectedCustomCategory() {
  const cat = document.getElementById("newWordCat").value;
  if (!isCustomCategory(cat)) return;
  const count = Array.isArray(wordBank[cat]) ? wordBank[cat].length : 0;
  const doDelete = () => {
    const removed = Array.isArray(wordBank[cat]) ? wordBank[cat] : [];
    removed.forEach((w) => usedWords.delete(w));
    delete wordBank[cat];
    enabledCategories.delete(cat);
    if (enabledCategories.size === 0) Object.keys(wordBank).forEach((c) => enabledCategories.add(c));
    saveUsed();
    saveEnabledCategories();
    saveWords();
    openWordsModal(false);
    if (typeof renderPackToggles === "function") renderPackToggles();
    toast(`Categoría "${cat}" eliminada`);
  };
  if (typeof openConfirmModal === "function") {
    openConfirmModal(
      "¿Eliminar categoría?",
      `Se eliminará permanentemente "${cat}" y sus ${count} ${count === 1 ? "palabra" : "palabras"}.`,
      "Eliminar",
      doDelete
    );
  } else {
    doDelete();
  }
}

function restoreDefaultWordsPrompt() {
  if (typeof openConfirmModal === "function") {
    openConfirmModal(
      "Restaurar banco original",
      "Esto restablecerá todas las categorías integradas (las categorías propias/IA se borrarán). ¿Continuar?",
      "Restaurar",
      () => {
        wordBank = JSON.parse(JSON.stringify(DEFAULT_WORDS));
        usedWords.clear();
        enabledCategories = new Set(Object.keys(wordBank));
        saveWords();
        saveUsed();
        saveEnabledCategories();
        openWordsModal(false);
        if (typeof renderPackToggles === "function") renderPackToggles();
        toast("Banco original restaurado", "ok");
      }
    );
  }
}

async function exportWordsJson() {
  const jsonText = JSON.stringify(wordBank, null, 2);
  const pl = typeof getPlugin === "function" ? getPlugin() : null;
  if (pl && typeof pl.shareFile === "function") {
    try {
      await pl.shareFile({
        base64: uint8ToBase64(jsonText),
        filename: "drawdle-palabras.json",
        mimeType: "application/json",
        title: "Compartir banco de palabras Drawdle"
      });
      toast("Hoja para compartir abierta", "ok");
      return;
    } catch (_) {}
  }
  const blob = new Blob([jsonText], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "drawdle-palabras.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function importWordsJson(ev) {
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  if (f.size > 512 * 1024) {
    toast("Archivo demasiado grande (máx. 512 KB)", "err");
    ev.target.value = "";
    return;
  }
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Formato inválido");
      }
      let added = 0;
      let catsAdded = 0;
      Object.keys(data).forEach((rawCat) => {
        const k = String(rawCat || "").trim().slice(0, 40);
        if (!k || !Array.isArray(data[rawCat])) return;
        if (!wordBank[k]) {
          wordBank[k] = [];
          catsAdded++;
        }
        const seen = new Set(wordBank[k].map((w) => w.toLowerCase()));
        data[rawCat].forEach((raw) => {
          const w = String(raw || "").trim();
          if (w && w.length <= 40 && !seen.has(w.toLowerCase())) {
            wordBank[k].push(w);
            seen.add(w.toLowerCase());
            added++;
          }
        });
        enabledCategories.add(k);
      });
      saveEnabledCategories();
      saveWords();
      openWordsModal(false);
      if (typeof renderPackToggles === "function") renderPackToggles();
      toast(`Importado: +${added} palabras${catsAdded ? `, +${catsAdded} categorías` : ""}`, "ok");
    } catch (e) {
      toast("JSON inválido o formato incompatible", "err");
    } finally {
      ev.target.value = "";
    }
  };
  r.readAsText(f);
}

function resetUsedWords() {
  usedWords.clear();
  saveUsed();
  toast("Historial anti-repetición reiniciado", "ok");
}
