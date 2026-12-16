# CDCMS Android App

Android client written in Java (Gradle 8.14.3, JDK 17+) for students, office reviewers, instructors, and admins.

## Build Debug APK

Linux / macOS:

```bash
./gradlew assembleDebug
```

Windows:

```bat
.\gradlew.bat assembleDebug
```

## Connecting to the Local Backend

Over USB or emulator: run `adb reverse tcp:3000 tcp:3000` (done automatically by `./scripts/dev-up.sh` from the repo root when a device is attached). Tap `Change server` on the login screen and enter `127.0.0.1` (or tap `Local / USB`).

Over Wi-Fi: set `HOST=0.0.0.0` and `ALLOW_LAN=YES` in `backend/.env` and restart the backend. Tap `Change server` on the login screen and enter your PC's local IP address (for example `192.168.1.10`).

Sign in with password `test123` using `student1`, `librarian`, `instructor1`, `adviser1`, or `admin`.
