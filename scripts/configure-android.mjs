#!/usr/bin/env node
/**
 * Idempotently configures the Capacitor-generated Android project for BOTH:
 *   - `sideload` flavor (com.pictopaint.app, ALLOW_SELF_UPDATE=true, REQUEST_INSTALL_PACKAGES)
 *   - `play` flavor (com.tskt.drawdle, ALLOW_SELF_UPDATE=false, ZERO REQUEST_INSTALL_PACKAGES)
 *
 * Also configures:
 *   - API 35 (compileSdkVersion / targetSdkVersion) for Google Play readiness
 *   - All native Java classes (LAN server, updater, AI generator, file share, back handler)
 *   - ProGuard/R8 rules (`native/proguard-rules.pro`)
 *   - Scoped `network_security_config.xml` (cleartext LAN, strict HTTPS for GitHub/AI APIs)
 *   - Monotonic versionCode & versionName from package.json + GITHUB_RUN_NUMBER
 *   - Persistent signingConfigs (sideload keystore + optional playRelease secrets)
 *   - Drawdle adaptive, monochrome & legacy icons + branded splash screens
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ANDROID_DIR = path.join(ROOT, "android");
const ANDROID_APP = path.join(ANDROID_DIR, "app");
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
  const versionName = String(pkg.version || "1.2.0").trim();
  const match = versionName.match(/^(\d+)\.(\d+)\.(\d+)/);
  const major = match ? Number(match[1]) : 1;
  const minor = match ? Number(match[2]) : 2;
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

// 1. Bump android/variables.gradle to compileSdkVersion/targetSdkVersion = 35
const varsPath = path.join(ANDROID_DIR, "variables.gradle");
if (fs.existsSync(varsPath)) {
  let vars = fs.readFileSync(varsPath, "utf8");
  vars = vars.replace(/compileSdkVersion\s*=\s*\d+/, "compileSdkVersion = 35");
  vars = vars.replace(/targetSdkVersion\s*=\s*\d+/, "targetSdkVersion = 35");
  fs.writeFileSync(varsPath, vars, "utf8");
  console.log("Updated android/variables.gradle to compileSdkVersion=35, targetSdkVersion=35");
}

// 2. Suppress unsupported compileSdk 35 warning on AGP 8.2.x cleanly
const gradlePropsPath = path.join(ANDROID_DIR, "gradle.properties");
if (fs.existsSync(gradlePropsPath)) {
  let props = fs.readFileSync(gradlePropsPath, "utf8");
  if (!props.includes("android.suppressUnsupportedCompileSdk=")) {
    props += "\nandroid.suppressUnsupportedCompileSdk=35\n";
    fs.writeFileSync(gradlePropsPath, props, "utf8");
  }
}

// 3. Copy native/*.java and proguard-rules.pro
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

  const proguardSrc = path.join(NATIVE_DIR, "proguard-rules.pro");
  if (fs.existsSync(proguardSrc)) {
    fs.copyFileSync(proguardSrc, path.join(ANDROID_APP, "proguard-rules.pro"));
    console.log("Copied native/proguard-rules.pro -> android/app/proguard-rules.pro");
  }
}

// 4. Copy persistent signing keystores
const customKs = process.env.DRAW_KEYSTORE_PATH ? path.resolve(ROOT, process.env.DRAW_KEYSTORE_PATH) : null;
const defaultKs = path.join(NATIVE_DIR, "drawdle-debug.keystore");
const chosenKs = (customKs && fs.existsSync(customKs)) ? customKs : defaultKs;
const targetKsName = (customKs && fs.existsSync(customKs)) ? "drawdle-release.keystore" : "drawdle-debug.keystore";
let hasSideloadKs = false;
if (fs.existsSync(chosenKs)) {
  fs.copyFileSync(chosenKs, path.join(ANDROID_APP, targetKsName));
  hasSideloadKs = true;
  console.log(`Copied sideload keystore (${path.basename(chosenKs)}) -> android/app/${targetKsName}`);
}

const playKsPath = process.env.PLAY_KEYSTORE_PATH ? path.resolve(ROOT, process.env.PLAY_KEYSTORE_PATH) : null;
const hasPlayKs = !!(playKsPath && fs.existsSync(playKsPath));
if (hasPlayKs) {
  fs.copyFileSync(playKsPath, path.join(ANDROID_APP, "play-upload.keystore"));
  console.log("Copied Play upload keystore -> android/app/play-upload.keystore");
}

// 5. Create scoped network_security_config.xml
const xmlDir = path.join(ANDROID_APP, "src", "main", "res", "xml");
fs.mkdirSync(xmlDir, { recursive: true });
fs.writeFileSync(
  path.join(xmlDir, "network_security_config.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="true">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
    <domain-config cleartextTrafficPermitted="false">
        <domain includeSubdomains="true">github.com</domain>
        <domain includeSubdomains="true">githubusercontent.com</domain>
        <domain includeSubdomains="true">googleapis.com</domain>
        <domain includeSubdomains="true">openai.com</domain>
        <domain includeSubdomains="true">groq.com</domain>
        <domain includeSubdomains="true">tskt.online</domain>
    </domain-config>
</network-security-config>
`,
  "utf8"
);

// 6. Patch src/main/AndroidManifest.xml (ZERO REQUEST_INSTALL_PACKAGES in base/play!)
const manifestPath = path.join(ANDROID_APP, "src", "main", "AndroidManifest.xml");
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, "utf8");

  // Explicitly strip REQUEST_INSTALL_PACKAGES from main manifest (lives ONLY in src/sideload/)
  manifest = manifest.replace(
    /^\s*<uses-permission\s+android:name="android\.permission\.REQUEST_INSTALL_PACKAGES"\s*\/>\s*\r?\n?/gm,
    ""
  );

  const permissions = [
    "android.permission.ACCESS_WIFI_STATE",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
    "android.permission.POST_NOTIFICATIONS",
  ];
  const missingPerms = permissions
    .filter((p) => !manifest.includes(`android:name="${p}"`))
    .map((p) => `    <uses-permission android:name="${p}" />`);

  if (missingPerms.length > 0) {
    manifest = manifest.replace(/(\s*<application\b)/, `\n${missingPerms.join("\n")}\n$1`);
  }

  // Replace global usesCleartextTraffic with scoped networkSecurityConfig
  manifest = manifest.replace(/\s*android:usesCleartextTraffic="[^"]*"/g, "");
  if (!manifest.includes("android:networkSecurityConfig=")) {
    manifest = manifest.replace(
      /<application\b/,
      `<application\n        android:networkSecurityConfig="@xml/network_security_config"`
    );
  }

  if (!manifest.includes('android:name=".LanServerService"')) {
    const serviceTag =
      `        <service\n` +
      `            android:name=".LanServerService"\n` +
      `            android:foregroundServiceType="dataSync"\n` +
      `            android:exported="false" />\n`;
    manifest = manifest.replace(/(\s*<\/application>)/, `\n${serviceTag}$1`);
  }

  fs.writeFileSync(manifestPath, manifest, "utf8");
  console.log("Configured main AndroidManifest.xml (networkSecurityConfig, zero REQUEST_INSTALL_PACKAGES)");
}

// 7. Create sideload-only manifest overlay with REQUEST_INSTALL_PACKAGES
const sideloadDir = path.join(ANDROID_APP, "src", "sideload");
fs.mkdirSync(sideloadDir, { recursive: true });
fs.writeFileSync(
  path.join(sideloadDir, "AndroidManifest.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />
</manifest>
`,
  "utf8"
);
console.log("Configured src/sideload/AndroidManifest.xml with REQUEST_INSTALL_PACKAGES");

// 8. Patch android/app/build.gradle cleanly with flavors, signingConfigs, R8 & BuildConfig
const buildGradlePath = path.join(ANDROID_APP, "build.gradle");
if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, "utf8");

  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

  // Strip prior managed marker block so script stays strictly idempotent
  gradle = gradle.replace(/\n?[ \t]*\/\/ drawdle-config-start[\s\S]*?\/\/ drawdle-config-end\n?/g, "\n");
  // Also strip legacy v1.1 signing marker if upgrading existing workspace
  gradle = gradle.replace(/\n?[ \t]*\/\/ drawdle-signing-start[\s\S]*?\/\/ drawdle-signing-end\n?/g, "\n");

  const configBlock = [
    "    // drawdle-config-start",
    "    buildFeatures {",
    "        buildConfig true",
    "    }",
    '    flavorDimensions "distribution"',
    "    productFlavors {",
    "        sideload {",
    '            dimension "distribution"',
    '            applicationId "com.pictopaint.app"',
    '            buildConfigField "boolean", "ALLOW_SELF_UPDATE", "true"',
    "        }",
    "        play {",
    '            dimension "distribution"',
    '            applicationId(System.getenv("PLAY_APPLICATION_ID") ?: "com.tskt.drawdle")',
    '            buildConfigField "boolean", "ALLOW_SELF_UPDATE", "false"',
    "        }",
    "    }",
    "    signingConfigs {",
    "        drawdle {",
    ...(hasSideloadKs
      ? [
          `            storeFile file(System.getenv("DRAW_KEYSTORE_FILE") ?: "${targetKsName}")`,
          '            storePassword System.getenv("DRAW_KEYSTORE_PASSWORD") ?: "android"',
          '            keyAlias System.getenv("DRAW_KEY_ALIAS") ?: "androiddebugkey"',
          '            keyPassword System.getenv("DRAW_KEY_PASSWORD") ?: "android"',
        ]
      : []),
    "        }",
    ...(hasPlayKs
      ? [
          "        playRelease {",
          '            storeFile file("play-upload.keystore")',
          '            storePassword System.getenv("PLAY_KEYSTORE_PASSWORD") ?: ""',
          '            keyAlias System.getenv("PLAY_KEY_ALIAS") ?: ""',
          '            keyPassword System.getenv("PLAY_KEY_PASSWORD") ?: ""',
          "        }",
        ]
      : []),
    "    }",
    "    // drawdle-config-end",
  ].join("\n");

  gradle = gradle.replace(/(\s*buildTypes\s*\{)/, `\n${configBlock}\n$1`);

  // Replace entire buildTypes block inside android {} cleanly
  const releaseSigning = hasPlayKs ? "signingConfigs.playRelease" : "signingConfigs.drawdle";
  const newBuildTypes = [
    "buildTypes {",
    "        debug {",
    hasSideloadKs ? "            signingConfig signingConfigs.drawdle" : "",
    "        }",
    "        release {",
    "            minifyEnabled true",
    "            shrinkResources false",
    "            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'",
    hasSideloadKs || hasPlayKs ? `            signingConfig ${releaseSigning}` : "",
    "        }",
    "    }",
  ].filter(Boolean).join("\n");

  gradle = gradle.replace(/buildTypes\s*\{[\s\S]*?\n    \}/, newBuildTypes);

  const deps = [
    "implementation 'org.nanohttpd:nanohttpd:2.3.1'",
    "implementation 'org.java-websocket:Java-WebSocket:1.5.6'",
  ];
  const missing = deps.filter((d) => !gradle.includes(d.split(":")[1]));
  if (missing.length > 0) {
    const block = missing.map((d) => `    ${d}`).join("\n");
    gradle = gradle.replace(/dependencies\s*\{/, (m) => `${m}\n${block}`);
  }

  fs.writeFileSync(buildGradlePath, gradle, "utf8");
  console.log(`Configured build.gradle: flavors=(sideload, play), v${versionName} (code ${versionCode}), R8 enabled`);
}

// 9. Update app display name & splash theme background
const stringsPath = path.join(ANDROID_APP, "src", "main", "res", "values", "strings.xml");
if (fs.existsSync(stringsPath)) {
  let strings = fs.readFileSync(stringsPath, "utf8");
  strings = strings.replace(/<string name="app_name">[^<]*<\/string>/g, `<string name="app_name">Drawdle</string>`);
  strings = strings.replace(/<string name="title_activity_main">[^<]*<\/string>/g, `<string name="title_activity_main">Drawdle</string>`);
  fs.writeFileSync(stringsPath, strings, "utf8");
}

// 10. Generate adaptive, monochrome, legacy icons & branded splash screens
const iconSrc = path.join(NATIVE_DIR, "icon.png");
const iconScript = path.join(__dirname, "generate-android-icons.py");
if (fs.existsSync(iconSrc) && fs.existsSync(iconScript)) {
  execFileSync("python3", [iconScript], { stdio: "inherit" });
}

// 11. Optional update.json manifest for sideload GitHub Releases
if (writeUpdateJsonPath) {
  fs.mkdirSync(path.dirname(writeUpdateJsonPath), { recursive: true });
  const manifestObj = {
    versionName,
    versionCode,
    buildNumber: runNumber,
    apkName: "Drawdle.apk",
    notes: process.env.DRAW_RELEASE_NOTES || `Drawdle v${versionName} (build ${runNumber}) — Salas Online Privadas (drawdle.tskt.online), Chat Rápido con Auto-Acierto, modo LAN y Local 100% offline.`
  };
  fs.writeFileSync(writeUpdateJsonPath, JSON.stringify(manifestObj, null, 2) + "\n", "utf8");
  console.log(`Wrote update manifest to ${writeUpdateJsonPath}: v${versionName} (code ${versionCode})`);
}
