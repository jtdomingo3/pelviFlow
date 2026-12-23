# PelviFlow

A private, 100% offline-first Android application for guided male pelvic floor recovery, hip mobility, and daily symptom tracking. Built with **Expo (SDK 53)**, **React Native (TypeScript)**, **`react-native-svg`**, **`react-native-reanimated`**, and **`expo-sqlite`**.

No cloud accounts, no analytics trackers, no ads, and no remote URLs — all exercise animations, audio chimes, workout logs, and doctor reports run and stay strictly on your device.

---

## Clinical Safety & Progression Design

PelviFlow follows a progressive, **down-training-first** 24-week curriculum:

1. **Zero Kegels in Month 1 (Phase 1, Weeks 1–4):** Tight/hypertonic pelvic floor muscles are lengthened and softened first (diaphragmatic breathing, reverse Kegels, wide-knee child's pose, happy baby, figure-4, supported butterfly, supported deep squat).
2. **Mobility & Circulation (Phase 2, Weeks 5–12):** Adds cat-cow, pelvic tilts, half-kneeling hip flexor stretch, adductor rock-backs, optional brisk walking logs, and relaxed glute bridges starting Week 7.
3. **Symptom-Gated Phase 3 (Weeks 13–24):** Functional coordination drills (`1:3 Contract-to-Relax Elevators` and `Quick Pulses with Full Reset`) stay **locked** until either:
   - Weeks 1–12 are completed **and** your 14-day average peak pain is **≤ 2/10** (with at least 7 check-ins), **or**
   - You explicitly confirm clinician clearance in **Settings**.
4. **Flare-Up Auto-Adjust:** Logging pain **≥ 5/10** or a post-ejaculatory flare automatically surfaces a 1-tap **Flare-Up Relief Session** on the Home screen and temporarily hides strengthening drills.

---

## Features

- **Moving Vector Exercise Animations (`<ExerciseAnimator />`):** Smooth 60 FPS `react-native-svg` + `react-native-reanimated` illustrations for all 17 exercises with yoga mat/pillow/bolster/chair/towel props, directional motion arrows, breathing pacer halo, elevator release meter, and **Left/Right mirroring** for unilateral stretches.
- **Guided Workout Player:** Circular countdown timer, live breath pacer (`4s/6s`, `4s/4s`, or `5s/7s`), automatic rest screen with live next-exercise preview (`+15s` / `Skip Rest`), 5-second unilateral side-switch chime, optional voice cues (`expo-speech`), bundled offline WAV chimes (`expo-av`), haptics (`expo-haptics`), wake lock (`expo-keep-awake`), Form Tips bottom sheet, and an instant **Too Tight / Pain? Switch to Gentle Mode** fallback.
- **Quick-Access Bonus Routines:** *Post-Ejaculation 5-Minute Reset* and *Flare-Up Relief Session (8 min)*.
- **Tracking & Doctor Reports:** 30-second Daily Check-In modal, 12-week consistency heatmap, 30/90/180-day multi-line SVG trend charts (pelvic pain, buttock pain, libido, ejaculatory comfort), and offline **PDF / CSV Doctor Visit Summary** export (`expo-print` + `expo-sharing`).
- **Privacy & Security:** Optional biometric/PIN lock (`expo-local-authentication`), discreet app title (*Mobility Journal*), discreet daily local reminder notifications (`expo-notifications`), dark mode, and atomic JSON backup/restore.

---

## Project Structure

```text
pelviFlow/
├── assets/                  # Offline WAV chimes, SVG/PNG icons & splash
├── scripts/
│   ├── generate-assets.js   # Pure-Node generator for WAV chimes & PNG/SVG icons
│   └── build-release-apk.ps1# Builds, zipaligns, signs (v1/v2/v3), and verifies APK
├── src/
│   ├── components/          # ExerciseAnimator, exercisePoses, timers, charts, modals
│   ├── context/             # AppContext (SQLite state & progression evaluation)
│   ├── data/                # Complete 17-exercise library & 24-week curriculum
│   ├── db/                  # SQLite schema & atomic backup/restore service
│   ├── logic/               # Pure progression/gate/flare-up & timer engine + unit tests
│   ├── navigation/          # Bottom tabs + full-screen Workout Player stack
│   ├── screens/             # Home, Program, Library, Progress, Settings, WorkoutPlayer
│   ├── services/            # Audio/haptics/speech, biometrics, notifications, PDF/CSV export
│   ├── theme/               # Light & dark design tokens
│   └── types/               # Strict TypeScript domain models
├── app.json                 # Expo config & least-privilege Android permissions
├── eas.json                 # EAS Build profiles (preview builds standalone APK)
└── package.json
```

---

## Prerequisites

- **Node.js** 18+ (tested with v24)
- **JDK 17** (required by Gradle 8 / Expo SDK 53)
- **Android Studio / Android SDK** with `platforms;android-35` and `build-tools;35.0.0` (for local APK builds)

---

## Development & Verification

```powershell
# Install dependencies (SDK-compatible versions)
npx @expo/agent-cli install <package>

# Run on Android emulator or connected USB device
npx expo start --android

# TypeScript check
npm run typecheck

# Unit tests (progression safety rules + timer state machine)
npm test

# Regenerate bundled offline audio chimes & icons (optional)
npm run generate:assets
```

---

## Building a Signed Release APK (Local Windows)

PelviFlow uses Expo Continuous Native Generation (CNG), so `android/` is generated cleanly from `app.json` and signed with a dedicated release keystore (`keystore/pelviflow-release.keystore`, **never committed to git**).

### 1. One-time release keystore (already generated if `keystore/` exists)

```powershell
New-Item -ItemType Directory -Force -Path keystore | Out-Null
keytool -genkeypair -v -storetype PKCS12 `
  -keystore keystore\pelviflow-release.keystore `
  -alias pelviflow `
  -keyalg RSA -keysize 4096 -validity 10000 `
  -dname "CN=PelviFlow, O=PelviFlow Personal Recovery, C=US"
```

Then create `keystore/keystore.properties` (gitignored):

```properties
storeFile=pelviflow-release.keystore
storePassword=YOUR_STRONG_PASSWORD
keyAlias=pelviflow
keyPassword=YOUR_STRONG_PASSWORD
```

> **Important:** Back up `keystore/pelviflow-release.keystore` and `keystore/keystore.properties` safely outside this repo. Android requires the **same signing key** to install future updates over an existing PelviFlow installation without uninstalling.

### 2. Build, zipalign, sign (v1/v2/v3), and verify the APK

```powershell
npm run build:apk
```

The script automatically:
1. Selects JDK 17 and your Android SDK.
2. Runs `npx expo prebuild --platform android --no-install`.
3. Builds the optimized release APK for real Android devices (`arm64-v8a`, `armeabi-v7a`).
4. Zipaligns and signs it with **APK Signature Scheme v1, v2, and v3** using `apksigner`.
5. Prints the verified certificate fingerprint, exact APK permissions, file size, and SHA-256 checksum.

Output installer:
```text
dist-apk/PelviFlow-v1.0.0-release-signed.apk
```

*(Pass `-SkipPrebuild` to rebuild faster after JS-only edits: `powershell -ExecutionPolicy Bypass -File scripts/build-release-apk.ps1 -SkipPrebuild`.)*

### Alternative: Cloud APK Build via EAS

```powershell
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
```

---

## Sharing & Installing on Android (About Google Play Protect)

### Installing via file share or USB

- **Direct share:** Send `dist-apk/PelviFlow-v1.0.0-release-signed.apk` to your phone (Google Drive, Telegram/WhatsApp document, LocalSend, or USB copy), tap it, and enable *"Allow from this source"* for your browser/file manager if prompted.
- **Via USB `adb`:**
  ```powershell
  adb install -r dist-apk\PelviFlow-v1.0.0-release-signed.apk
  ```

### Why Google Play Protect may still warn — and what we did to stay clean

No developer can force Google Play Protect to skip scanning an APK shared outside Google Play. Even a 100% safe app signed with a **new personal release key** can show *"Unrecognized app"* or *"Play Protect doesn't recognize this app's developer"* until Google has seen it distributed on Google Play or widely installed.

To minimize false positives and follow Android security best practices, PelviFlow is configured to be maximally clean:

- **Dedicated RSA-4096 release certificate** with APK Signature Schemes **v1, v2, and v3** (not a debug keystore).
- **Least-privilege permissions:** Unnecessary sensitive permissions are explicitly blocked in `app.json` (`SCHEDULE_EXACT_ALARM`, `USE_EXACT_ALARM`, `SYSTEM_ALERT_WINDOW`, `RECORD_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`). Only `USE_BIOMETRIC`, `VIBRATE`, `RECEIVE_BOOT_COMPLETED`, and `POST_NOTIFICATIONS` are requested.
- **100% offline & auditable:** Zero dynamic code loading, zero remote downloads, zero third-party ad/analytics SDKs.
- **Integrity check:** Compare the SHA-256 checksum printed by `npm run build:apk` against the file on your device to verify it hasn't been tampered with.

**If Play Protect displays an "Unrecognized app" prompt on your device:**
1. Tap **More details** → **Install anyway** (only for your own verified APK).
2. If you want **zero Play Protect prompts** when sharing with testers or devices, publish the `.aab` built via `npx eas-cli@latest build --platform android --profile production` to a private **Google Play Internal Testing** track (up to 100 testers).

---

## Disclaimer

PelviFlow provides home mobility, relaxation, and symptom-tracking tools for educational and wellness purposes only. It is not a medical device and does not replace evaluation by a urologist or pelvic floor physical therapist. Stop any exercise that causes sharp or worsening pain and consult a clinician.
