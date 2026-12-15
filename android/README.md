# CDCMS Android App

Android client written in Java (Gradle 8.14.3, JDK 17+) for students, office reviewers, instructors, and admins.

## Build debug APK

Linux / macOS:

```bash
./gradlew assembleDebug
```

Windows:

```bat
.\gradlew.bat assembleDebug
```

## Connecting to the local backend

- **USB or emulator:** Run `adb reverse tcp:3000 tcp:3000` (done automatically by `./scripts/dev-up.sh`). The app defaults to `http://127.0.0.1:3000`.
- **Wi-Fi phone:** Set `ALLOW_LAN=YES` in `backend/.env`, open **Server Connection** on the login screen, and enter your PC's LAN IP (e.g. `192.168.1.10`).

Sign in with password `test123` using `student1`, `librarian`, `instructor1`, or `admin`.
