/* ===================== IN-APP APK UPDATER UI (100% OFFLINE-SAFE) ===================== */
const FALLBACK_APP_VERSION = "1.3.1";
const GITHUB_REPO_SLUG = "kerotoor-max/pictopaint-lan";
const GITHUB_LATEST_APK_URL = `https://github.com/${GITHUB_REPO_SLUG}/releases/latest/download/Drawdle.apk`;
let latestUpdateInfo = null;
let updateDownloading = false;
let updateListenerRegistered = false;

function formatMb(bytes) {
  const n = Number(bytes || 0);
  if (!n || n <= 0) return "";
  return (n / (1024 * 1024)).toFixed(1) + " MB";
}

function getUpdaterPlugin() {
  if (typeof getPlugin === "function") return getPlugin();
  return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PictopaintServer;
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

async function initUpdaterUI() {
  const badge = document.getElementById("appVersionBadge");
  const btn = document.getElementById("btnCheckUpdate");
  const webApkBtn = document.getElementById("btnInstallApkWeb");
  const plugin = getUpdaterPlugin();

  if (!plugin || typeof plugin.getAppVersion !== "function") {
    if (badge) badge.textContent = `v${FALLBACK_APP_VERSION} · Web LAN`;
    if (btn) btn.style.display = "none";
    if (webApkBtn) webApkBtn.style.display = "inline-flex";
    return;
  }

  if (webApkBtn) webApkBtn.style.display = "none";

  try {
    const info = await plugin.getAppVersion();
    const vName = (info && info.versionName) || FALLBACK_APP_VERSION;
    if (badge) badge.textContent = `v${vName}`;
    if (info && info.selfUpdateEnabled === false) {
      if (btn) btn.style.display = "none";
      return;
    }
  } catch (_) {
    if (badge) badge.textContent = `v${FALLBACK_APP_VERSION}`;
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
}

function setUpdateModalState({ badgeText, badgeCls, title, desc, notes, showInstall, installLabel, installDisabled, showRetry, showProgress }) {
  const badge = document.getElementById("updateStatusBadge");
  const titleEl = document.getElementById("updateTitle");
  const descEl = document.getElementById("updateDesc");
  const notesBox = document.getElementById("updateNotesBox");
  const btnInstall = document.getElementById("btnInstallUpdate");
  const btnRetry = document.getElementById("btnRetryUpdate");
  const progWrap = document.getElementById("updateProgressWrap");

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
    checkAppUpdate();
  }
}

function closeUpdateModal() {
  const modal = document.getElementById("updateModal");
  if (modal) modal.classList.remove("open");
}

async function checkAppUpdate() {
  const plugin = getUpdaterPlugin();
  if (!plugin || typeof plugin.checkUpdate !== "function") {
    setUpdateModalState({
      badgeText: "Web LAN",
      badgeCls: "neutral",
      title: "Solo disponible en el APK",
      desc: "Los invitados desde el navegador siempre cargan la versión del teléfono anfitrión automáticamente.",
      showInstall: false,
      showRetry: false,
      showProgress: false
    });
    return;
  }

  latestUpdateInfo = null;
  setUpdateModalState({
    badgeText: "Buscando...",
    badgeCls: "cyan",
    title: "Comprobando versión",
    desc: "Consultando la última publicación oficial de Drawdle...",
    showInstall: false,
    showRetry: false,
    showProgress: false
  });

  try {
    const res = await plugin.checkUpdate();
    const curVer = (res && res.currentVersionName) || FALLBACK_APP_VERSION;
    const badge = document.getElementById("appVersionBadge");
    if (badge) badge.textContent = `v${curVer}`;

    if (res && res.noReleaseYet) {
      setUpdateModalState({
        badgeText: `v${curVer}`,
        badgeCls: "neutral",
        title: "Sin publicaciones aún",
        desc: `Aún no hay una versión publicada en Releases. Estás en v${curVer}.`,
        showInstall: false,
        showRetry: true,
        showProgress: false
      });
      return;
    }

    if (res && res.updateAvailable && res.downloadUrl) {
      latestUpdateInfo = res;
      const sizeStr = formatMb(res.apkSize);
      const latestVer = res.latestVersionName || "nueva";
      setUpdateModalState({
        badgeText: "Disponible",
        badgeCls: "ok",
        title: `Nueva versión v${latestVer}`,
        desc: `Tienes instalada v${curVer}${sizeStr ? ` · Tamaño: ${sizeStr}` : ""}. Tus palabras guardadas se conservarán al actualizar.`,
        notes: res.releaseNotes || "",
        showInstall: true,
        installLabel: "Descargar e Instalar",
        installDisabled: false,
        showRetry: false,
        showProgress: false
      });
      return;
    }

    setUpdateModalState({
      badgeText: "Al día",
      badgeCls: "ok",
      title: `¡Drawdle está al día! (v${curVer})`,
      desc: "Ya tienes instalada la última versión disponible.",
      showInstall: false,
      showRetry: true,
      showProgress: false
    });
  } catch (err) {
    setUpdateModalState({
      badgeText: "Offline",
      badgeCls: "warn",
      title: "Sin conexión a internet",
      desc: "Drawdle funciona 100% offline. Si quieres comprobar actualizaciones, conéctate a Wi-Fi o datos y vuelve a intentarlo.",
      showInstall: false,
      showRetry: true,
      showProgress: false
    });
  }
}

async function startApkUpdate() {
  const plugin = getUpdaterPlugin();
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
    showProgress: true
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
        showProgress: false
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
      showProgress: false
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
      showProgress: false
    });
  }
}

initUpdaterUI();
