#!/usr/bin/env node
/**
 * Idempotently configures the Capacitor-generated Android project with:
 * - Native Java plugin, LAN server & in-app updater classes from native/*.java
 * - NanoHTTPD & Java-WebSocket Gradle dependencies
 * - Monotonic versionCode & versionName from package.json + GITHUB_RUN_NUMBER
 * - Persistent signing keystore (native/drawdle-debug.keystore or env override)
 * - Required LAN/foreground-service/install permissions, cleartext flag & LanServerService entry
 * - Drawdle display name in strings.xml
 * - Adaptive & legacy launcher icons from native/icon.png
 * - Optional `--write-update-json <path>` metadata manifest for GitHub Releases
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ANDROID_APP = path.join(ROOT, "android", "app");
const NATIVE_DIR = path.join(ROOT, "native");

function parseArgs(argv) {
  let writeUpdateJsonPath = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--write-update-json" && argv[i + 1]) {
      writeUpdateJsonPath = path.resolve(argv[i + 1]);
      i++;
    }
  }
  return { writeUpdateJsonPath };
}

function computeVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const versionName = String(pkg.version || "1.1.0").trim();
  const match = versionName.match(/^(\d+)\.(\d+)\.(\d+)/);
  const major = match ? Number(match[1]) : 1;
  const minor = match ? Number(match[2]) : 1;
  const patch = match ? Number(match[3]) : 0;
  const rawRun = Number(process.env.GITHUB_RUN_NUMBER || process.env.ANDROID_BUILD_NUMBER || 0);
  const runNumber = Number.isFinite(rawRun) && rawRun >= 0 ? Math.floor(rawRun) : 0;
  const explicitCode = Number(process.env.ANDROID_VERSION_CODE || 0);
  const versionCode = explicitCode > 0
    ? Math.floor(explicitCode)
    : (major * 10000000 + minor * 100000 + patch * 1000 + runNumber);
  return { versionName, versionCode, runNumber };
}

const { writeUpdateJsonPath } = parseArgs(process.argv.slice(2));
const { versionName, versionCode, runNumber } = computeVersion();

if (!fs.existsSync(ANDROID_APP)) {
  console.error("android/app not found. Run `npx cap add android && npx cap sync android` first.");
  process.exit(1);
}

// 1. Copy native/*.java into the app's Java package directory
function findMainActivityDir(baseDir) {
  const stack = [baseDir];
  while (stack.length) {
    const dir = stack.pop();
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) stack.push(full);
      else if (ent.name === "MainActivity.java") return dir;
    }
  }
  return null;
}

const javaRoot = path.join(ANDROID_APP, "src", "main", "java");
const pkgDir = findMainActivityDir(javaRoot) || path.join(javaRoot, "com", "pictopaint", "app");
fs.mkdirSync(pkgDir, { recursive: true });

if (fs.existsSync(NATIVE_DIR)) {
  const javaFiles = fs.readdirSync(NATIVE_DIR).filter((f) => f.endsWith(".java")).sort();
  for (const file of javaFiles) {
    fs.copyFileSync(path.join(NATIVE_DIR, file), path.join(pkgDir, file));
  }
  console.log(`Copied ${javaFiles.length} native Java files to ${path.relative(ROOT, pkgDir)}`);
}

// 2. Copy persistent signing keystore into android/app/
const customKs = process.env.DRAW_KEYSTORE_PATH
  ? path.resolve(ROOT, process.env.DRAW_KEYSTORE_PATH)
  : null;
const defaultKs = path.join(NATIVE_DIR, "drawdle-debug.keystore");
const chosenKs = (customKs && fs.existsSync(customKs)) ? customKs : defaultKs;
const targetKsName = customKs && fs.existsSync(customKs) ? "drawdle-release.keystore" : "drawdle-debug.keystore";
let hasKeystore = false;
if (fs.existsSync(chosenKs)) {
  fs.copyFileSync(chosenKs, path.join(ANDROID_APP, targetKsName));
  hasKeystore = true;
  console.log(`Copied signing keystore (${path.basename(chosenKs)}) -> android/app/${targetKsName}`);
} else {
  console.warn(`Signing keystore not found at ${chosenKs}; Gradle will use default debug signing.`);
}

// 3. Patch android/app/build.gradle idempotently (deps, versionCode/versionName, signingConfigs)
const buildGradlePath = path.join(ANDROID_APP, "build.gradle");
if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, "utf8");

  // Version code & version name
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

  // Persistent signingConfig block
  if (hasKeystore) {
    const signingBlock = [
      "    // drawdle-signing-start",
      "    signingConfigs {",
      "        drawdle {",
      `            storeFile file(System.getenv("DRAW_KEYSTORE_FILE") ?: "${targetKsName}")`,
      `            storePassword System.getenv("DRAW_KEYSTORE_PASSWORD") ?: "android"`,
      `            keyAlias System.getenv("DRAW_KEY_ALIAS") ?: "androiddebugkey"`,
      `            keyPassword System.getenv("DRAW_KEY_PASSWORD") ?: "android"`,
      "        }",
      "    }",
      "    // drawdle-signing-end"
    ].join("\n");

    const existingSigningRe = /[ \t]*\/\/ drawdle-signing-start[\s\S]*?\/\/ drawdle-signing-end/;
    if (existingSigningRe.test(gradle)) {
      gradle = gradle.replace(existingSigningRe, signingBlock);
    } else if (/buildTypes\s*\{/.test(gradle)) {
      gradle = gradle.replace(/(\s*buildTypes\s*\{)/, `\n${signingBlock}\n$1`);
    }

    // Ensure debug and release buildTypes use signingConfigs.drawdle idempotently
    if (!/debug\s*\{[^}]*signingConfig\s+signingConfigs\.drawdle/.test(gradle)) {
      if (/buildTypes\s*\{\s*\n\s*debug\s*\{/.test(gradle)) {
        gradle = gradle.replace(
          /(buildTypes\s*\{\s*\n\s*debug\s*\{)/,
          `$1\n            signingConfig signingConfigs.drawdle`
        );
      } else {
        gradle = gradle.replace(
          /(buildTypes\s*\{)/,
          `$1\n        debug {\n            signingConfig signingConfigs.drawdle\n        }`
        );
      }
    }
    if (!/release\s*\{[^}]*signingConfig\s+signingConfigs\.drawdle/.test(gradle)) {
      gradle = gradle.replace(
        /(release\s*\{)/,
        `$1\n            signingConfig signingConfigs.drawdle`
      );
    }
  }

  // LAN server dependencies
  const deps = [
    "implementation 'org.nanohttpd:nanohttpd:2.3.1'",
    "implementation 'org.java-websocket:Java-WebSocket:1.5.6'",
  ];
  const missing = deps.filter((d) => !gradle.includes(d.split(":")[1]));
  if (missing.length > 0) {
    const block = missing.map((d) => `    ${d}`).join("\n");
    const updated = gradle.replace(/dependencies\s*\{/, (m) => `${m}\n${block}`);
    if (updated === gradle) {
      throw new Error("Could not locate dependencies { block in android/app/build.gradle");
    }
    gradle = updated;
    console.log("Injected LAN server dependencies into android/app/build.gradle");
  } else {
    console.log("LAN server dependencies already present in android/app/build.gradle");
  }

  fs.writeFileSync(buildGradlePath, gradle, "utf8");
  console.log(`Configured android/app/build.gradle versionName=${versionName} versionCode=${versionCode}`);
}

// 4. Patch AndroidManifest.xml idempotently
const manifestPath = path.join(ANDROID_APP, "src", "main", "AndroidManifest.xml");
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, "utf8");

  const permissions = [
    "android.permission.ACCESS_WIFI_STATE",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.REQUEST_INSTALL_PACKAGES",
  ];
  const missingPerms = permissions
    .filter((p) => !manifest.includes(`android:name="${p}"`))
    .map((p) => `    <uses-permission android:name="${p}" />`);

  if (missingPerms.length > 0) {
    const permBlock = `${missingPerms.join("\n")}\n`;
    if (manifest.includes("<application")) {
      manifest = manifest.replace(/(\s*<application\b)/, `\n${permBlock}$1`);
    } else {
      throw new Error("Could not find <application tag in AndroidManifest.xml");
    }
  }

  // Ensure cleartext traffic allowed on <application>
  if (!manifest.includes("android:usesCleartextTraffic=")) {
    manifest = manifest.replace(
      /<application\b/,
      `<application\n        android:usesCleartextTraffic="true"`
    );
  } else {
    manifest = manifest.replace(
      /android:usesCleartextTraffic="[^"]*"/,
      `android:usesCleartextTraffic="true"`
    );
  }

  // Ensure LanServerService declared inside <application>
  if (!manifest.includes('android:name=".LanServerService"')) {
    const serviceTag =
      `        <service\n` +
      `            android:name=".LanServerService"\n` +
      `            android:foregroundServiceType="dataSync"\n` +
      `            android:exported="false" />\n`;
    manifest = manifest.replace(/(\s*<\/application>)/, `\n${serviceTag}$1`);
  }

  fs.writeFileSync(manifestPath, manifest, "utf8");
  console.log("Configured AndroidManifest.xml permissions (incl. REQUEST_INSTALL_PACKAGES), cleartext flag, and LanServerService");
}

// 5. Ensure app_name & title_activity_main are "Drawdle"
const stringsPath = path.join(ANDROID_APP, "src", "main", "res", "values", "strings.xml");
if (fs.existsSync(stringsPath)) {
  let strings = fs.readFileSync(stringsPath, "utf8");
  strings = strings.replace(
    /<string name="app_name">[^<]*<\/string>/g,
    `<string name="app_name">Drawdle</string>`
  );
  strings = strings.replace(
    /<string name="title_activity_main">[^<]*<\/string>/g,
    `<string name="title_activity_main">Drawdle</string>`
  );
  fs.writeFileSync(stringsPath, strings, "utf8");
  console.log("Updated Android app display name to Drawdle");
}

// 6. Generate adaptive & legacy launcher icons from native/icon.png
const iconSrc = path.join(NATIVE_DIR, "icon.png");
const iconScript = path.join(__dirname, "generate-android-icons.py");
if (fs.existsSync(iconSrc) && fs.existsSync(iconScript)) {
  execFileSync("python3", [iconScript], { stdio: "inherit" });
} else {
  console.warn("Skipping icon generation (missing native/icon.png or script).");
}

// 7. Optional update.json manifest for GitHub Releases self-updater
if (writeUpdateJsonPath) {
  fs.mkdirSync(path.dirname(writeUpdateJsonPath), { recursive: true });
  const manifestObj = {
    versionName,
    versionCode,
    buildNumber: runNumber,
    apkName: "Drawdle.apk",
    notes: process.env.DRAW_RELEASE_NOTES || `Drawdle v${versionName} (build ${runNumber}) — actualizable in-place manteniendo tu banco de palabras.`
  };
  fs.writeFileSync(writeUpdateJsonPath, JSON.stringify(manifestObj, null, 2) + "\n", "utf8");
  console.log(`Wrote update manifest to ${writeUpdateJsonPath}: v${versionName} (code ${versionCode})`);
}
