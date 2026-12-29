/* ===================== DRAWDLE WORD BANK, CONSTANTS & AUDIO ===================== */
const DEFAULT_WORDS = {
  "Comida y Bebida": [
    "Arepa","Empanada","Cachapa","Tequeño","Hallaca","Pabellón","Patacón","Tajada","Queso de mano","Caraotas",
    "Sancocho","Mondongo","Asado negro","Pollo a la brasa","Chicha","Papelón con limón","Malta","Café con leche","Cocada","Jugo de parchita",
    "Pan de jamón","Golfeado","Quesillo","Tres leches","Bienmesabe","Arroz con leche","Tostones","Bollito","Mandoca","Pastelito",
    "Perro caliente","Hamburguesa","Pizza","Pasta","Arroz con pollo","Pescado frito","Ceviche","Ensalada rallada","Guasacaca","Salsa de ajo",
    "Aguacate","Cambur","Plátano","Mango","Lechosa","Patilla","Piña","Naranja","Limón","Guayaba"
  ],
  "Objetos y Casa": [
    "Chinchorro","Hamaca","Budare","Tostiarepa","Licuadora","Nevera","Ventilador","Aire acondicionado","Televisor","Control remoto",
    "Sofá","Mesa","Silla","Cama","Almohada","Cobija","Espejo","Lámpara","Reloj de pared","Escoba",
    "Coleto","Tobo","Cepillo de dientes","Toalla","Jabón","Peine","Tijera","Martillo","Destornillador","Candado",
    "Llave","Mochila","Bolso","Paraguas","Lentes de sol","Gorra","Zapatos","Cholas","Cargador","Teléfono",
    "Audífonos","Computadora","Teclado","Mouse","Cuaderno","Lápiz","Borrador","Botella de agua","Termo","Sartén"
  ],
  "Acciones": [
    "Bailar","Cantar","Cocinar","Nadar","Correr","Saltar","Dormir","Reír","Llorar","Aplaudir",
    "Dibujar","Pintar","Escribir","Leer","Estudiar","Trabajar","Manejar","Viajar","Pescar","Acampar",
    "Jugar fútbol","Batear","Lanzar","Patinar","Subir escaleras","Barrer","Fregar","Planchar","Lavar ropa","Regar plantas",
    "Tomar fotos","Chatear","Llamar","Escuchar música","Ver televisión","Comer helado","Soplar velas","Abrir regalos","Abrazar","Saludar",
    "Bostezar","Estornudar","Silbar","Guiñar un ojo","Hacer ejercicio","Meditar","Pesarse","Afeitarse","Maquillarse","Peinarse"
  ],
  "Cultura y Tradiciones": [
    "Cuatro","Arpa","Maracas","Tambor","Gaita","Joropo","Salsa","Merengue","Carnaval","Semana Santa",
    "Navidad","Año Nuevo","Piñata","Parranda","Aguinaldo","Nacimiento","Arbolito","Fuegos artificiales","Bolas criollas","Dominó",
    "Truco","Papagayo","Trompo","Metras","Perinola","Gurrufío","Escondite","La ere","Saltar la cuerda","Carreras de sacos",
    "Desfile","Comparsa","Disfraz","Máscara","Feria","Procesión","Serenata","Festival","Concierto","Teatro",
    "Museo","Plaza Bolívar","Campanario","Faro","Puente","Teleférico","Estadio","Cancha","Mercado","Bodega"
  ],
  "Animales": [
    "Perro","Gato","Loro","Guacamaya","Tucán","Turpial","Colibrí","Águila","Búho","Paloma",
    "Gallina","Gallo","Pato","Pavo","Vaca","Toro","Caballo","Burro","Cerdo","Chivo",
    "Oveja","Conejo","Ratón","Ardilla","Mono","Pereza","Chigüire","Cachicamo","Cunaguaro","Oso frontino",
    "Jaguar","León","Tigre","Elefante","Jirafa","Cebra","Hipopótamo","Caimán","Iguana","Tortuga",
    "Rana","Sapo","Serpiente","Tiburón","Delfín","Ballena","Pulpo","Cangrejo","Mariposa","Abeja"
  ],
  "Lugares": [
    "Playa","Montaña","Río","Cascada","Lago","Isla","Selva","Sabana","Desierto","Cueva",
    "Parque","Plaza","Escuela","Universidad","Hospital","Farmacia","Supermercado","Panadería","Restaurante","Cafetería",
    "Cine","Centro comercial","Aeropuerto","Terminal","Estación de servicio","Taller","Banco","Correo","Iglesia","Biblioteca",
    "Gimnasio","Piscina","Hotel","Posada","Finca","Hacienda","Puerto","Muelle","Carretera","Autopista",
    "Puente","Túnel","Mirador","Zoológico","Acuario","Circo","Feria","Estadio","Oficina","Taller mecánico"
  ],
  "Películas y Series": [
    "Titanic","Avatar","El Rey León","Toy Story","Shrek","Frozen","Coco","Encanto","Buscando a Nemo","Los Increíbles",
    "Spider-Man","Batman","Superman","Iron Man","Avengers","Harry Potter","El Señor de los Anillos","Star Wars","Jurassic Park","Volver al Futuro",
    "Rápidos y Furiosos","Misión Imposible","Piratas del Caribe","Mi Pobre Angelito","Matilda","Jumanji","E.T.","Rocky","Karate Kid","Matrix",
    "El Chavo del 8","Los Simpson","Dragon Ball","Naruto","Pokémon","Digimon","Bob Esponja","Tom y Jerry","Scooby-Doo","Looney Tunes",
    "Stranger Things","La Casa de Papel","El Juego del Calamar","Friends","Breaking Bad","Game of Thrones","The Walking Dead","Merlina","One Piece","Cobra Kai"
  ],
  "Difícil": [
    "Electricidad","Gravedad","Ecosistema","Fotosíntesis","Democracia","Inflación","Algoritmo","Inteligencia artificial","Realidad virtual","Satélite",
    "Telescopio","Microscopio","Brújula","Termómetro","Estetoscopio","Paracaídas","Submarino","Helicóptero","Cohete","Astronauta",
    "Arqueólogo","Arquitecto","Cirujano","Abogado","Periodista","Fotógrafo","Director de cine","Ilusionista","Malabarista","Equilibrista",
    "Nostalgia","Paciencia","Sarcasmo","Suspenso","Pesadilla","Espejismo","Laberinto","Camuflaje","Metamorfosis","Eclipse",
    "Terremoto","Huracán","Arcoíris","Aurora boreal","Constelación","Agujero negro","Máquina del tiempo","Telepatía","Invisibilidad","Gravedad cero"
  ]
};

const TEAM_COLORS = ["#0EA5E9", "#F43F5E", "#10B981", "#F59E0B"];
const DRAW_COLORS = ["#0F172A", "#E11D48", "#0284C7", "#059669", "#D97706", "#7C3AED"];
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

let wordBank = safeReadJson(localStorage, "pp_words", null);
if (!wordBank || typeof wordBank !== "object" || Object.keys(wordBank).length === 0) {
  wordBank = JSON.parse(JSON.stringify(DEFAULT_WORDS));
}
let usedWords = new Set(safeReadJson(localStorage, "pp_used", []));

function saveWords() {
  safeWriteJson(localStorage, "pp_words", wordBank);
  updateWordCount();
}

function saveUsed() {
  safeWriteJson(localStorage, "pp_used", [...usedWords]);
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
  const cats = Object.keys(wordBank);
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
    cats.forEach((c) => {
      (wordBank[c] || []).forEach((w) => {
        if (!usedWords.has(w)) pool.push({ cat: c, word: w });
      });
    });
    if (pool.length === 0) {
      usedWords.clear();
      saveUsed();
      cats.forEach((c) => {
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

/* ===================== AUDIO & HAPTICS ===================== */
let audioCtx = null;

function ensureAudio() {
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

function beep(freq = 520, dur = 0.09, type = "sine", vol = 0.1) {
  try {
    const ctx = ensureAudio();
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur);
  } catch (e) {}
}

function playTurnCue() {
  beep(587, 0.08, "triangle", 0.09);
  setTimeout(() => beep(880, 0.11, "triangle", 0.09), 85);
}

function playRelayCue() {
  beep(740, 0.07, "sine", 0.11);
  setTimeout(() => beep(987, 0.12, "sine", 0.11), 75);
}

function playSabotageCue() {
  beep(320, 0.16, "sawtooth", 0.09);
  setTimeout(() => beep(220, 0.2, "sawtooth", 0.09), 110);
}

function playWinFanfare() {
  const notes = [523, 659, 784, 1046];
  notes.forEach((n, idx) => {
    setTimeout(() => beep(n, idx === 3 ? 0.28 : 0.1, "triangle", 0.1), idx * 95);
  });
}

function vibrate(ms = 25) {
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

/* ===================== WORDS MODAL ===================== */
function openWordsModal() {
  updateWordCount();
  const sel = document.getElementById("newWordCat");
  sel.innerHTML = Object.keys(wordBank)
    .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)} (${wordBank[c].length})</option>`)
    .join("");
  document.getElementById("wordsModal").classList.add("open");
}

function closeWordsModal() {
  document.getElementById("wordsModal").classList.remove("open");
}

function addCustomWord() {
  const cat = document.getElementById("newWordCat").value;
  const inp = document.getElementById("newWordInput");
  const val = inp.value.trim();
  if (!val) {
    toast("Escribe una palabra primero", "warn");
    return;
  }
  if (!wordBank[cat]) wordBank[cat] = [];
  if (wordBank[cat].some((w) => w.toLowerCase() === val.toLowerCase())) {
    toast("Esa palabra ya existe en la categoría", "warn");
    return;
  }
  wordBank[cat].push(val);
  saveWords();
  inp.value = "";
  openWordsModal();
  toast("Palabra agregada", "ok");
}

function exportWordsJson() {
  const blob = new Blob([JSON.stringify(wordBank, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "drawdle-palabras.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function importWordsJson(ev) {
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      let added = 0;
      Object.keys(data).forEach((k) => {
        if (!Array.isArray(data[k])) return;
        if (!wordBank[k]) wordBank[k] = [];
        data[k].forEach((raw) => {
          const w = String(raw || "").trim();
          if (w && !wordBank[k].includes(w)) {
            wordBank[k].push(w);
            added++;
          }
        });
      });
      saveWords();
      openWordsModal();
      toast(`Paquete importado (+${added})`, "ok");
    } catch (e) {
      toast("JSON inválido", "err");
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
