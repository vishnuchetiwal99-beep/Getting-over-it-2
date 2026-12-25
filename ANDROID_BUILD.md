# Getting over it 2 — Android APK Build Guide

This project uses a root-level Android Gradle configuration built with **AGP 9.1.1**, **Gradle 9.3.1**, **Java 17**, **Capacitor 7**, and **Google AdMob** (`ca-app-pub-7281786492717514~2778604248`).

All Capacitor native modules (`capacitor-android`, `capacitor-app`, `capacitor-community-admob`, `capacitor-cordova-android-plugins`) are vendored under `android-plugins/` and the built web bundle is tracked inside `app/src/main/assets/public/`, so Android builds work directly from the repository root without `npm install`.

## Build Debug APK (Local or CI)
Prerequisites: **Java JDK 17+**, **Gradle 9.3.1**, and **Android SDK** (`ANDROID_HOME` set).

1. (If web game source changed) rebuild and sync web assets into `app/src/main/assets/public/`:
   ```bash
   npm run android:sync
   ```
2. Generate a debug keystore if needed and build the APK from repository root:
   ```bash
   gradle :app:assembleDebug --stacktrace --no-daemon
   ```
   Output APK path:
   `app/build/outputs/apk/debug/app-debug.apk`
