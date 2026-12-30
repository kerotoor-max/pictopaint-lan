/* ===================== IN-APP APK, PLAY STORE & iOS/WEB PWA UPDATER (MANDATORY, ANTI-BYPASS) ===================== */
const FALLBACK_APP_VERSION = "1.4.0";
const GITHUB_REPO_SLUG = "kerotoor-max/pictopaint-lan";
const GITHUB_LATEST_APK_URL = `https://github.com/${GITHUB_REPO_SLUG}/releases/latest/download/Drawdle.apk`;
const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.tskt.drawdle";
const REMOTE_HEALTH_URL = "https://drawdle.tskt.online/health";
const REQUIRED_UPDATE_STORAGE_KEY = "drawdle_required_update";
const UPDATE_RECHECK_INTERVAL_MS = 5 * 60 * 1000;

let latestUpdateInfo = null;
let updateDownloading = false;
let updateMandatory = false;
let webUpdatePending = false;
let storeUpdatePending = false;
let installedVersionName = FALLBACK_APP_VERSION;
let installedVersionCode = 0;
let selfUpdateAllowed = true;
let updateCheckInFlight = false;
let lastUpdateCheckAt = 0;
let lastUpdateCheckOk = false;
let deferredPwaPrompt = null;
let updateListenerRegistered = false;
let visibilityListenerRegistered = false;
let beforeInstallRegistered = false;

function formatMb(bytes) {
  const n = Number(bytes || 0);
  if (!n || n <= 0) return "";
  return (n / (1024 * 1024)).toFixed(1) + " MB";
}

function getUpdaterPlugin() {
  if (typeof getPlugin === "function") return getPlugin();
  return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PictopaintServer;
}

function isUpdateModalLocked() {
  return updateMandatory || updateDownloading;
}

function compareSemver(a, b) {
  const pa = String(a || "").replace(/^v/i, "").split(".").map((x) => parseInt(x, 10) || 0);
  const pb = String(b || "").replace(/^v/i, "").split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function saveRequiredUpdate(rec) {
  if (!rec || typeof rec !== "object") return;
  try {
    localStorage.setItem(REQUIRED_UPDATE_STORAGE_KEY, JSON.stringify({
      versionName: String(rec.versionName || ""),
      versionCode: Number(rec.versionCode || 0),
      downloadUrl: String(rec.downloadUrl || ""),
      releaseNotes: String(rec.releaseNotes || ""),
      apkSize: Number(rec.apkSize || 0),
      mode: rec.mode === "web" || rec.mode === "store" ? rec.mode : "apk",
      savedAt: Date.now()
    }));
  } catch (_) {}
}

function loadRequiredUpdate() {
  try {
    const raw = localStorage.getItem(REQUIRED_UPDATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (_) {
    return null;
  }
}

function clearRequiredUpdate() {
  try {
    localStorage.removeItem(REQUIRED_UPDATE_STORAGE_KEY);
  } catch (_) {}
}

function isRequiredUpdateStillPending(req, curName, curCode) {
  if (!req || typeof req !== "object") return false;
  const rCode = Number(req.versionCode || 0);
  const cCode = Number(curCode || 0);
  if (rCode > 0 && cCode > 0) return rCode > cCode;
  if (req.versionName) return compareSemver(req.versionName, curName) > 0;
  return false;
}

function detectWebPlatform() {
  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";
  const touchPoints = Number(navigator.maxTouchPoints || 0);
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (platform === "MacIntel" && touchPoints > 1);
  const isNonSafariIOS = /(CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|Instagram|FBAN|FBAV|WhatsApp|Line\/|Twitter|GSA\/)/i.test(ua);
  const isSafariIOS = isIOS && /Safari/i.test(ua) && !isNonSafariIOS;
  const isAndroid = /Android/i.test(ua);
  let isStandalone = false;
  try {
    isStandalone = navigator.standalone === true ||
      (typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches);
  } catch (_) {}
  const host = (location.hostname || "").toLowerCase();
  const isHostedWeb = host === "drawdle.tskt.online" || location.protocol === "https:";
  return { isIOS, isSafariIOS, isAndroid, isStandalone, isHostedWeb };
}

function refreshWebInstallButtonUI() {
  const badge = document.getElementById("appVersionBadge");
  const webApkBtn = document.getElementById("btnInstallApkWeb");
  const plat = detectWebPlatform();
  const webSuffix = plat.isHostedWeb ? "Web" : "Web LAN";

  if (plat.isIOS) {
    if (plat.isStandalone) {
      if (badge) badge.textContent = `v${FALLBACK_APP_VERSION} · iOS App`;
      if (webApkBtn) webApkBtn.style.display = "none";
    } else {
      if (badge) badge.textContent = `v${FALLBACK_APP_VERSION} · ${webSuffix}`;
      if (webApkBtn) {
        webApkBtn.textContent = "Instalar en iPhone";
        webApkBtn.style.display = "inline-flex";
      }
    }
    return;
  }

  if (plat.isAndroid) {
    if (badge) badge.textContent = `v${FALLBACK_APP_VERSION} · ${webSuffix}`;
    if (webApkBtn) {
      webApkBtn.textContent = "Instalar APK";
      webApkBtn.style.display = "inline-flex";
    }
    return;
  }

  if (plat.isStandalone) {
    if (badge) badge.textContent = `v${FALLBACK_APP_VERSION} · App Web`;
    if (webApkBtn) webApkBtn.style.display = "none";
  } else {
    if (badge) badge.textContent = `v${FALLBACK_APP_VERSION} · ${webSuffix}`;
    if (webApkBtn) {
      webApkBtn.textContent = deferredPwaPrompt ? "Instalar App" : "Instalar APK";
      webApkBtn.style.display = "inline-flex";
    }
  }
}

function openIosInstallModal() {
  const modal = document.getElementById("iosInstallModal");
  if (!modal) return;
  const plat = detectWebPlatform();
  const warnEl = document.getElementById("iosNotSafariWarn");
  const lanNoteEl = document.getElementById("iosLanOriginNote");
  if (warnEl) warnEl.style.display = plat.isIOS && !plat.isSafariIOS ? "flex" : "none";
  if (lanNoteEl) lanNoteEl.style.display = location.protocol === "http:" ? "flex" : "none";
  modal.classList.add("open");
}

function closeIosInstallModal() {
  const modal = document.getElementById("iosInstallModal");
  if (modal) modal.classList.remove("open");
}

function copyCurrentUrlForSafari() {
  const url = location.href;
  if (typeof copyTextFallback === "function") {
    copyTextFallback(url, "Enlace copiado · pégalo en Safari");
    return;
  }
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    navigator.clipboard.writeText(url).then(() => {
      if (typeof toast === "function") toast("Enlace copiado · pégalo en Safari", "ok");
    }).catch(() => {});
  }
}

async function handleWebInstallClick() {
  const plat = detectWebPlatform();
  if (plat.isIOS) {
    openIosInstallModal();
    return;
  }
  if (!plat.isAndroid && deferredPwaPrompt) {
    const promptEvt = deferredPwaPrompt;
    deferredPwaPrompt = null;
    try {
      await promptEvt.prompt();
      await promptEvt.userChoice.catch(() => {});
    } catch (_) {}
    refreshWebInstallButtonUI();
    return;
  }
  await downloadApkFromWeb();
}

async function downloadApkFromWeb() {
  let targetUrl = GITHUB_LATEST_APK_URL;
  const host = (location.hostname || "").toLowerCase();
  if (location.protocol === "http:" && host && host !== "drawdle.tskt.online") {
    try {
      const ctrl = new AbortController();
      const tm = setTimeout(() => ctrl.abort(), 1500);
      const res = await fetch("/drawdle.apk", { method: "HEAD", cache: "no-store", signal: ctrl.signal });
      clearTimeout(tm);
      if (res && res.ok) targetUrl = "/drawdle.apk";
    } catch (_) {}
  }

  const a = document.createElement("a");
  a.href = targetUrl;
  a.download = "Drawdle.apk";
  if (targetUrl.startsWith("https://")) {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (typeof toast === "function") {
    toast(targetUrl === "/drawdle.apk" ? "Descargando Drawdle.apk desde el anfitrión..." : "Abriendo descarga de Drawdle.apk...", "ok");
  }
}

function registerUpdateLifecycleListeners() {
  if (!visibilityListenerRegistered) {
    visibilityListenerRegistered = true;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden || updateMandatory || updateDownloading) return;
      if (!lastUpdateCheckOk || Date.now() - lastUpdateCheckAt > UPDATE_RECHECK_INTERVAL_MS) {
        checkAppUpdate({ silent: true });
      }
    });
  }
  if (!beforeInstallRegistered) {
    beforeInstallRegistered = true;
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPwaPrompt = e;
      const plugin = getUpdaterPlugin();
      if (!plugin || typeof plugin.getAppVersion !== "function") {
        refreshWebInstallButtonUI();
      }
    });
  }
}

function applyPersistedOrPeerMandatoryLock(req) {
  if (!req || typeof req !== "object") return;
  const mode = req.mode === "web" || req.mode === "store" ? req.mode : "apk";
  const targetVer = req.versionName || "nueva";
  updateMandatory = true;
  webUpdatePending = mode === "web";
  storeUpdatePending = mode === "store";

  if (mode === "apk" && req.downloadUrl) {
    latestUpdateInfo = {
      currentVersionName: installedVersionName,
      latestVersionName: targetVer,
      latestVersionCode: Number(req.versionCode || 0),
      downloadUrl: req.downloadUrl,
      releaseNotes: req.releaseNotes || "",
      apkSize: Number(req.apkSize || 0)
    };
  } else {
    latestUpdateInfo = null;
  }

  revealMandatoryUpdateModal();
  if (mode === "web") {
    setUpdateModalState({
      badgeText: "Obligatoria",
      badgeCls: "err",
      title: `Actualización obligatoria v${targetVer}`,
      desc: "Hay una nueva versión disponible en línea. Actualiza ahora para continuar usando Drawdle (tus palabras y clave IA se conservan).",
      showInstall: true,
      installLabel: "Actualizar ahora",
      installDisabled: false,
      showRetry: false,
      showProgress: false,
      mandatory: true
    });
  } else if (mode === "store") {
    setUpdateModalState({
      badgeText: "Obligatoria",
      badgeCls: "err",
      title: `Actualización obligatoria v${targetVer}`,
      desc: `Tienes instalada v${installedVersionName}. Actualiza Drawdle desde Google Play para continuar jugando.`,
      showInstall: true,
      installLabel: "Actualizar en Google Play",
      installDisabled: false,
      showRetry: false,
      showProgress: false,
      mandatory: true
    });
  } else {
    const sizeStr = formatMb(req.apkSize);
    setUpdateModalState({
      badgeText: "Obligatoria",
      badgeCls: "err",
      title: `Actualización obligatoria v${targetVer}`,
      desc: `Tienes instalada v${installedVersionName}${sizeStr ? ` · Tamaño: ${sizeStr}` : ""}. Debes actualizar para continuar usando Drawdle (tus palabras, clave IA y jugadores locales se conservarán).`,
      notes: req.releaseNotes || "",
      showInstall: true,
      installLabel: "Actualizar ahora",
      installDisabled: false,
      showRetry: false,
      showProgress: false,
      mandatory: true
    });
  }
}

function enforceMandatoryUpdateFromPeer(minVersion) {
  const cleanMin = String(minVersion || "").trim();
  if (cleanMin && compareSemver(cleanMin, installedVersionName) <= 0) return false;

  const plugin = getUpdaterPlugin();
  const hasPlugin = Boolean(plugin && typeof plugin.getAppVersion === "function");
  const mode = hasPlugin ? (selfUpdateAllowed ? "apk" : "store") : "web";
  const req = {
    versionName: cleanMin || "nueva",
    versionCode: 0,
    downloadUrl: "",
    releaseNotes: "",
    apkSize: 0,
    mode
  };
  saveRequiredUpdate(req);
  applyPersistedOrPeerMandatoryLock(req);
  if (mode === "apk" && !updateCheckInFlight) {
    checkAppUpdate({ silent: false });
  }
  return true;
}

async function checkPlayStoreVersionViaHealth() {
  const hasOverride = typeof window.__DRAW_WEB_HEALTH_URL === "string" && Boolean(window.__DRAW_WEB_HEALTH_URL);
  const host = (location.hostname || "").toLowerCase();
  if (!hasOverride && (!host || host === "127.0.0.1")) return false;
  const healthUrl = hasOverride ? window.__DRAW_WEB_HEALTH_URL : REMOTE_HEALTH_URL;
  try {
    const ctrl = new AbortController();
    const tm = setTimeout(() => ctrl.abort(), 6000);
    let res;
    try {
      res = await fetch(healthUrl, { cache: "no-store", signal: ctrl.signal });
    } finally {
      clearTimeout(tm);
    }
    if (!res || !res.ok) return false;
    const data = await res.json();
    lastUpdateCheckAt = Date.now();
    lastUpdateCheckOk = true;
    const latestVer = data && (data.version || data.minVersion);
    if (latestVer && compareSemver(latestVer, installedVersionName) > 0) {
      const req = {
        versionName: String(latestVer),
        versionCode: 0,
        downloadUrl: "",
        releaseNotes: "",
        apkSize: 0,
        mode: "store"
      };
      saveRequiredUpdate(req);
      applyPersistedOrPeerMandatoryLock(req);
      return true;
    }
    clearRequiredUpdate();
    return false;
  } catch (_) {
    lastUpdateCheckOk = false;
    return false;
  }
}

async function initUpdaterUI() {
  const badge = document.getElementById("appVersionBadge");
  const btn = document.getElementById("btnCheckUpdate");
  const webApkBtn = document.getElementById("btnInstallApkWeb");
  const plugin = getUpdaterPlugin();

  registerUpdateLifecycleListeners();

  if (!plugin || typeof plugin.getAppVersion !== "function") {
    installedVersionName = FALLBACK_APP_VERSION;
    installedVersionCode = 0;
    selfUpdateAllowed = false;
    if (btn) btn.style.display = "none";
    refreshWebInstallButtonUI();

    const savedWeb = loadRequiredUpdate();
    if (isRequiredUpdateStillPending(savedWeb, FALLBACK_APP_VERSION, 0)) {
      applyPersistedOrPeerMandatoryLock({ ...savedWeb, mode: "web" });
    } else if (savedWeb) {
      clearRequiredUpdate();
    }

    if (location.protocol === "https:" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

    const plat = detectWebPlatform();
    if (plat.isHostedWeb || (typeof window.__DRAW_WEB_HEALTH_URL === "string" && window.__DRAW_WEB_HEALTH_URL)) {
      checkAppUpdate({ silent: true });
    }
    return;
  }

  if (webApkBtn) webApkBtn.style.display = "none";

  try {
    const info = await plugin.getAppVersion();
    installedVersionName = (info && info.versionName) || FALLBACK_APP_VERSION;
    installedVersionCode = Number((info && info.versionCode) || 0);
    selfUpdateAllowed = !(info && info.selfUpdateEnabled === false);
    if (badge) badge.textContent = `v${installedVersionName}`;
  } catch (_) {
    installedVersionName = FALLBACK_APP_VERSION;
    installedVersionCode = 0;
    selfUpdateAllowed = true;
    if (badge) badge.textContent = `v${FALLBACK_APP_VERSION}`;
  }

  const saved = loadRequiredUpdate();
  if (isRequiredUpdateStillPending(saved, installedVersionName, installedVersionCode)) {
    applyPersistedOrPeerMandatoryLock({ ...saved, mode: selfUpdateAllowed ? "apk" : "store" });
  } else if (saved) {
    clearRequiredUpdate();
  }

  if (!selfUpdateAllowed) {
    if (btn) btn.style.display = "none";
    checkPlayStoreVersionViaHealth();
    return;
  }

  if (btn) btn.style.display = "inline-flex";

  if (!updateListenerRegistered && typeof plugin.addListener === "function") {
    updateListenerRegistered = true;
    try {
      await plugin.addListener("updateProgress", (prog) => {
        if (!prog) return;
        const pct = typeof prog.percent === "number" ? prog.percent : -1;
        const fill = document.getElementById("updateProgressFill");
        const txt = document.getElementById("updateProgressText");
        if (pct >= 0) {
          if (fill) fill.style.width = `${Math.max(2, Math.min(100, pct))}%`;
          if (txt) {
            const dl = formatMb(prog.downloaded);
            const tot = formatMb(prog.total);
            txt.textContent = dl && tot ? `Descargando: ${pct}% (${dl} / ${tot})` : `Descargando: ${pct}%`;
          }
        } else {
          if (txt) txt.textContent = `Descargando... ${formatMb(prog.downloaded)}`;
        }
      });
    } catch (_) {}
  }

  checkAppUpdate({ silent: true });
}

function setUpdateModalState({
  badgeText,
  badgeCls,
  title,
  desc,
  notes,
  showInstall,
  installLabel,
  installDisabled,
  showRetry,
  showProgress,
  mandatory
}) {
  const modal = document.getElementById("updateModal");
  const badge = document.getElementById("updateStatusBadge");
  const titleEl = document.getElementById("updateTitle");
  const descEl = document.getElementById("updateDesc");
  const notesBox = document.getElementById("updateNotesBox");
  const btnInstall = document.getElementById("btnInstallUpdate");
  const btnRetry = document.getElementById("btnRetryUpdate");
  const progWrap = document.getElementById("updateProgressWrap");
  const btnCloseX = document.getElementById("btnCloseUpdateX");
  const btnCloseFooter = document.getElementById("btnCloseUpdateFooter");

  const locked = (mandatory !== undefined ? !!mandatory : updateMandatory) || updateDownloading;
  if (modal) modal.classList.toggle("is-mandatory", locked);
  if (btnCloseX) btnCloseX.style.display = locked ? "none" : "inline-flex";
  if (btnCloseFooter) btnCloseFooter.style.display = locked ? "none" : "inline-flex";

  if (badge) {
    badge.textContent = badgeText || "Actualizador";
    badge.className = "badge " + (badgeCls || "neutral");
  }
  if (titleEl) titleEl.textContent = title || "Actualizaciones";
  if (descEl) descEl.textContent = desc || "";
  if (notesBox) {
    if (notes && notes.trim()) {
      notesBox.textContent = notes.trim();
      notesBox.style.display = "block";
    } else {
      notesBox.style.display = "none";
    }
  }
  if (btnInstall) {
    btnInstall.style.display = showInstall ? "inline-flex" : "none";
    btnInstall.disabled = !!installDisabled;
    if (installLabel) btnInstall.textContent = installLabel;
  }
  if (btnRetry) {
    btnRetry.style.display = showRetry ? "inline-flex" : "none";
  }
  if (progWrap) {
    progWrap.style.display = showProgress ? "flex" : "none";
  }
}

function openUpdateModal() {
  const modal = document.getElementById("updateModal");
  if (!modal) return;
  modal.classList.add("open");
  if (!updateDownloading) {
    checkAppUpdate({ silent: false });
  }
}

function closeUpdateModal() {
  if (isUpdateModalLocked()) return;
  const modal = document.getElementById("updateModal");
  if (modal) modal.classList.remove("open");
}

function revealMandatoryUpdateModal() {
  window.__DRAW_FORCE_DISMISS_SPLASH = true;
  if (typeof dismissIntroSplash === "function") {
    dismissIntroSplash();
  }
  const sp = document.getElementById("splashOverlay");
  if (sp) {
    sp.classList.add("is-leaving");
    sp.style.display = "none";
  }
  const modal = document.getElementById("updateModal");
  if (modal) modal.classList.add("open");
}

async function checkAppUpdate(opts = {}) {
  const silent = !!(opts && opts.silent);
  if (updateCheckInFlight) return false;
  updateCheckInFlight = true;

  const plugin = getUpdaterPlugin();
  try {
    if (plugin && !selfUpdateAllowed) {
      return await checkPlayStoreVersionViaHealth();
    }

    if (!plugin || typeof plugin.checkUpdate !== "function") {
      const plat = detectWebPlatform();
      const healthUrl = (typeof window.__DRAW_WEB_HEALTH_URL === "string" && window.__DRAW_WEB_HEALTH_URL)
        || (plat.isHostedWeb ? "/health" : "");

      if (!healthUrl) {
        if (!silent) {
          setUpdateModalState({
            badgeText: "Web LAN",
            badgeCls: "neutral",
            title: "Solo disponible en el APK",
            desc: "Los invitados desde el navegador siempre cargan la versión del teléfono anfitrión automáticamente.",
            showInstall: false,
            showRetry: false,
            showProgress: false,
            mandatory: updateMandatory
          });
        }
        return false;
      }

      if (!silent) {
        setUpdateModalState({
          badgeText: "Buscando...",
          badgeCls: "cyan",
          title: "Comprobando versión",
          desc: "Verificando la versión más reciente de Drawdle en línea...",
          showInstall: false,
          showRetry: false,
          showProgress: false,
          mandatory: updateMandatory
        });
      }

      const ctrl = new AbortController();
      const tm = setTimeout(() => ctrl.abort(), 6000);
      let res;
      try {
        res = await fetch(healthUrl, { cache: "no-store", signal: ctrl.signal });
      } finally {
        clearTimeout(tm);
      }
      if (!res || !res.ok) {
        lastUpdateCheckOk = false;
        if (!silent) {
          setUpdateModalState({
            badgeText: updateMandatory ? "Obligatoria" : "Offline",
            badgeCls: updateMandatory ? "err" : "warn",
            title: updateMandatory ? "Sin conexión · Actualización pendiente" : "No se pudo verificar",
            desc: updateMandatory
              ? "Conéctate a internet para completar la actualización obligatoria de Drawdle."
              : "Sin conexión por ahora. Puedes seguir jugando en local o intentarlo más tarde.",
            showInstall: false,
            showRetry: true,
            showProgress: false,
            mandatory: updateMandatory
          });
        }
        return false;
      }
      const data = await res.json();
      lastUpdateCheckAt = Date.now();
      lastUpdateCheckOk = true;

      if (data && data.version && compareSemver(data.version, FALLBACK_APP_VERSION) > 0) {
        const req = {
          versionName: String(data.version),
          versionCode: 0,
          downloadUrl: "",
          releaseNotes: "",
          apkSize: 0,
          mode: "web"
        };
        saveRequiredUpdate(req);
        applyPersistedOrPeerMandatoryLock(req);
        return true;
      }

      clearRequiredUpdate();
      updateMandatory = false;
      webUpdatePending = false;
      storeUpdatePending = false;
      if (!silent) {
        setUpdateModalState({
          badgeText: "Al día",
          badgeCls: "ok",
          title: `¡Drawdle está al día! (v${FALLBACK_APP_VERSION})`,
          desc: "Ya tienes la última versión disponible.",
          showInstall: false,
          showRetry: true,
          showProgress: false,
          mandatory: false
        });
      }
      return false;
    }

    if (!silent) {
      setUpdateModalState({
        badgeText: "Buscando...",
        badgeCls: "cyan",
        title: "Comprobando versión",
        desc: "Consultando la última publicación oficial de Drawdle...",
        showInstall: false,
        showRetry: false,
        showProgress: false,
        mandatory: updateMandatory
      });
    }

    const res = await plugin.checkUpdate();
    lastUpdateCheckAt = Date.now();
    lastUpdateCheckOk = true;

    const curVer = (res && res.currentVersionName) || installedVersionName || FALLBACK_APP_VERSION;
    installedVersionName = curVer;
    if (res && res.currentVersionCode) installedVersionCode = Number(res.currentVersionCode);
    const badge = document.getElementById("appVersionBadge");
    if (badge) badge.textContent = `v${curVer}`;

    if (res && res.noReleaseYet) {
      if (!updateMandatory) {
        clearRequiredUpdate();
        if (!silent) {
          setUpdateModalState({
            badgeText: `v${curVer}`,
            badgeCls: "neutral",
            title: "Sin publicaciones aún",
            desc: `Aún no hay una versión publicada en Releases. Estás en v${curVer}.`,
            showInstall: false,
            showRetry: true,
            showProgress: false,
            mandatory: false
          });
        }
      }
      return false;
    }

    if (res && res.updateAvailable && res.downloadUrl) {
      const req = {
        versionName: res.latestVersionName || "nueva",
        versionCode: Number(res.latestVersionCode || 0),
        downloadUrl: res.downloadUrl,
        releaseNotes: res.releaseNotes || "",
        apkSize: Number(res.apkSize || 0),
        mode: "apk"
      };
      saveRequiredUpdate(req);
      applyPersistedOrPeerMandatoryLock(req);
      return true;
    }

    clearRequiredUpdate();
    updateMandatory = false;
    webUpdatePending = false;
    storeUpdatePending = false;
    latestUpdateInfo = null;
    if (!silent) {
      setUpdateModalState({
        badgeText: "Al día",
        badgeCls: "ok",
        title: `¡Drawdle está al día! (v${curVer})`,
        desc: "Ya tienes instalada la última versión disponible.",
        showInstall: false,
        showRetry: true,
        showProgress: false,
        mandatory: false
      });
    }
    return false;
  } catch (err) {
    lastUpdateCheckOk = false;
    if (!silent) {
      if (updateMandatory) {
        setUpdateModalState({
          badgeText: "Obligatoria",
          badgeCls: "err",
          title: "Sin conexión · Actualización pendiente",
          desc: "Se detectó una actualización obligatoria. Conéctate a Wi-Fi o datos y pulsa reintentar para continuar usando Drawdle.",
          showInstall: Boolean(latestUpdateInfo && latestUpdateInfo.downloadUrl),
          installLabel: "Reintentar descarga",
          installDisabled: false,
          showRetry: true,
          showProgress: false,
          mandatory: true
        });
      } else {
        setUpdateModalState({
          badgeText: "Offline",
          badgeCls: "warn",
          title: "Sin conexión a internet",
          desc: "Drawdle funciona 100% offline. Si quieres comprobar actualizaciones, conéctate a Wi-Fi o datos y vuelve a intentarlo.",
          showInstall: false,
          showRetry: true,
          showProgress: false,
          mandatory: false
        });
      }
    }
    return false;
  } finally {
    updateCheckInFlight = false;
  }
}

async function startApkUpdate() {
  if (webUpdatePending) {
    const btnInstall = document.getElementById("btnInstallUpdate");
    if (btnInstall) {
      btnInstall.disabled = true;
      btnInstall.textContent = "Actualizando...";
    }
    try {
      if ("caches" in window && typeof caches.keys === "function") {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})));
      }
    } catch (_) {}
    try {
      if ("serviceWorker" in navigator && typeof navigator.serviceWorker.getRegistrations === "function") {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
    } catch (_) {}
    if (typeof window.__DRAW_TEST_RELOAD === "function") {
      window.__DRAW_TEST_RELOAD();
    } else {
      location.reload();
    }
    return;
  }

  const plugin = getUpdaterPlugin();
  if (storeUpdatePending) {
    try {
      if (plugin && typeof plugin.openExternalUrl === "function") {
        await plugin.openExternalUrl({ url: PLAY_STORE_URL });
      } else {
        window.open(PLAY_STORE_URL, "_blank", "noopener,noreferrer");
      }
    } catch (_) {}
    return;
  }

  if (updateMandatory && (!latestUpdateInfo || !latestUpdateInfo.downloadUrl)) {
    const found = await checkAppUpdate({ silent: false });
    if (!found || !latestUpdateInfo || !latestUpdateInfo.downloadUrl) {
      return;
    }
  }

  if (!plugin || typeof plugin.installUpdate !== "function" || !latestUpdateInfo || !latestUpdateInfo.downloadUrl) {
    return;
  }

  updateDownloading = true;
  const fill = document.getElementById("updateProgressFill");
  const txt = document.getElementById("updateProgressText");
  if (fill) fill.style.width = "2%";
  if (txt) txt.textContent = "Iniciando descarga...";

  setUpdateModalState({
    badgeText: "Descargando",
    badgeCls: "cyan",
    title: `Descargando v${latestUpdateInfo.latestVersionName || ""}`,
    desc: "Mantén la pantalla abierta mientras se descarga el APK oficial.",
    notes: latestUpdateInfo.releaseNotes || "",
    showInstall: true,
    installLabel: "Descargando...",
    installDisabled: true,
    showRetry: false,
    showProgress: true,
    mandatory: updateMandatory
  });

  try {
    const res = await plugin.installUpdate({ downloadUrl: latestUpdateInfo.downloadUrl });
    updateDownloading = false;

    if (res && res.status === "permission_required") {
      setUpdateModalState({
        badgeText: "Permiso",
        badgeCls: "warn",
        title: "Permite instalar desde Drawdle",
        desc: "Activa 'Permitir desde esta fuente' para Drawdle en los Ajustes de Android que se acaban de abrir y vuelve a pulsar Instalar.",
        showInstall: true,
        installLabel: "Ya lo activé, instalar",
        installDisabled: false,
        showRetry: false,
        showProgress: false,
        mandatory: updateMandatory
      });
      return;
    }

    setUpdateModalState({
      badgeText: "Instalando",
      badgeCls: "ok",
      title: "Instalador abierto",
      desc: "Confirma 'Actualizar' en la ventana de Android. Tus palabras guardadas se conservarán.",
      showInstall: true,
      installLabel: "Reabrir instalador",
      installDisabled: false,
      showRetry: false,
      showProgress: false,
      mandatory: updateMandatory
    });
  } catch (err) {
    updateDownloading = false;
    setUpdateModalState({
      badgeText: "Error",
      badgeCls: "err",
      title: "No se pudo actualizar",
      desc: "Verifica tu conexión y vuelve a intentarlo.",
      showInstall: true,
      installLabel: "Reintentar descarga",
      installDisabled: false,
      showRetry: false,
      showProgress: false,
      mandatory: updateMandatory
    });
  }
}

initUpdaterUI();
