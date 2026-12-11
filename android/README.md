# CDCMS Android App

Android client for students and staff to sign in, inspect clearance progress and deficiency remarks, and export clearance slips via **Print / PDF** or **Share Slip**.

## Build Debug APK

Linux / macOS:

    ./gradlew assembleDebug

Windows:

    .\gradlew.bat assembleDebug

## Server Connection & Demo Accounts

- **USB / Emulator (`adb reverse tcp:3000 tcp:3000`):** Connects automatically to `http://127.0.0.1:3000`.
- **Wi-Fi (Physical Device):** Start the backend with `ALLOW_LAN=YES`, expand **Server Connection** on the login screen, and enter your host machine's LAN IP (for example, `192.168.1.10`).

Sign in with password **`test123`** using `juan.delacruz` (Student), `librarian` (Office Reviewer), or `inst-it301` (Course Instructor).
