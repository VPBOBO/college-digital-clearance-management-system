# CDCMS Android App

Java Android client (Gradle 8.14.3, JDK 17+) with offline portrait QR scanning (`zxing-android-embedded` + `androidx.core:core:1.13.1`). See [`docs/ANDROID.md`](../docs/ANDROID.md).

```bash
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
Over Wi-Fi: set `HOST=0.0.0.0` and `ALLOW_LAN=YES` in `backend/.env`, tap `Change server`, and enter your PC's LAN IP. Over USB: run `adb reverse tcp:3000 tcp:3000` and pick `Local / USB`.
