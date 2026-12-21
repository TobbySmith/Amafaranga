# Building the Standalone Android APK & Windows `.exe`

This repository includes both native target projects alongside the web app:

- **`android-kotlin/`** — Native Android app built with Kotlin, Jetpack Compose, Material 3, AndroidX Biometric lock, encrypted configuration storage, live Bank of Rwanda (BNR) macro polling, and real-time Supabase (`supabase-kt` Auth, Postgrest, and WebSocket Realtime).
- **`windows-desktop/`** — Standalone Windows desktop app packaged with Electron (`electron-builder`) producing both an NSIS installer (`Amafaranga Setup 1.0.0.exe`) and a portable executable (`Amafaranga-Portable-1.0.0.exe`), running the production UI together with the embedded live Rwanda CPI/BNR server on `127.0.0.1`.
- **`.github/workflows/build-native-apps.yml`** — Automated CI workflow that compiles both binaries in the cloud and uploads downloadable `.apk` and `.exe` artifacts.

> **Why no prebuilt `.apk` / `.exe` is checked in:** AI Studio's Linux build container does not include the Android SDK/JDK/Gradle or Windows packaging tools (NSIS/Wine). Use either GitHub Actions below (no local SDK required) or your own workstation.

---

## 1. Supabase Database Setup (Shared by Web, Android & Windows)

1. Open your Supabase project → **SQL Editor**.
2. Paste and run the full contents of **`supabase/schema.sql`**.
3. Enable **Email/Password** authentication in **Authentication → Providers**.
4. In **Database → Replication**, confirm Realtime is enabled for your Amafaranga tables (`incomes`, `expenses`, `savings`, `saving_allocations`, `budgets`, `creditors`, `creditor_transactions`, `settings`).
5. Copy your **Project URL** and **Anon / Publishable Key** from **Project Settings → API**.

---

## 2. Easiest Option: One-Click Cloud Build via GitHub Actions

1. Push this repository to GitHub (private or public).
2. Open **Settings → Secrets and variables → Actions** and optionally add these repository secrets so your apps are preconfigured at build time (you can also enter or update them in the app Settings at any time):
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Open the **Actions** tab → select **Build Native Apps (Android APK & Windows EXE)** → click **Run workflow**.
4. When the run finishes, download:
   - **`amafaranga-android-apk`** → `app-debug.apk`
   - **`amafaranga-windows-exe`** → `Amafaranga Setup 1.0.0.exe` and `Amafaranga-Portable-1.0.0.exe`

---

## 3. Build the Android APK Locally (Android Studio or Gradle)

### Prerequisites
- **Android Studio** (Ladybug or newer) with **JDK 17** and **Android SDK Platform 35**.
- Or standalone **Gradle 8.11.1** + **JDK 17** + **Android SDK 35**.

### Steps
1. Copy `android-kotlin/local.properties.example` to `android-kotlin/local.properties`.
2. Fill in your local Android SDK path and (optionally) your Supabase credentials:
   ```properties
   sdk.dir=/path/to/Android/Sdk
   SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   SUPABASE_ANON_KEY=YOUR-ANON-KEY
   ```
   *(If omitted at build time, you can configure them securely inside the Android app — they are stored using `EncryptedSharedPreferences`.)*
3. **Android Studio:** Open `android-kotlin/` → wait for Gradle Sync → **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. **Command line:**
   ```bash
   cd android-kotlin
   gradle assembleDebug
   ```
   Output APK: `android-kotlin/app/build/outputs/apk/debug/app-debug.apk`
5. Transfer the `.apk` to your Android device and install it. (For Play Store / signed release distribution, generate a keystore in Android Studio via **Build → Generate Signed Bundle / APK** and build `assembleRelease`.)

---

## 4. Build the Windows `.exe` Locally

### Prerequisites
- **Windows 10/11 (x64)**
- **Node.js 20 or 22 LTS**

### Steps
1. At the repository root, install dependencies:
   ```bash
   npm install
   ```
   *(Optional: create `.env` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` if you want them baked into the bundle; users can also configure Supabase directly in Settings.)*
2. Build the Windows desktop executables:
   ```bash
   cd windows-desktop
   npm install
   npm run dist:win
   ```
3. Outputs appear in `windows-desktop/release/`:
   - `Amafaranga Setup 1.0.0.exe` (NSIS installer with Start Menu & Desktop shortcuts)
   - `Amafaranga-Portable-1.0.0.exe` (no-install portable executable)

---

## Security & Sync Notes
- No API keys or Supabase credentials are hardcoded in source control.
- On Android, cleartext HTTP traffic and OS cloud backup are disabled (`usesCleartextTraffic="false"`, `allowBackup="false"`), Supabase settings live in `EncryptedSharedPreferences`, and optional biometric lock uses AndroidX `BiometricPrompt`.
- On Windows, the Electron shell runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, binds the embedded server strictly to `127.0.0.1` on an ephemeral port, and restricts external links to official HTTPS sources (`statistics.gov.rw`, `www.bnr.rw`, `www.imf.org`).
- Real-time changes to income, expenses, unified 3-split savings (Personal / Emergency Fund / Entertainment), budgets, and creditors sync automatically across Web, Android, and Windows when signed into the same Supabase account.
