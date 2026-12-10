# Manual Verification Log (MAC-001 & MAC-008)

## 1. Windows Setup (MAC-001 / SETUP-WINDOWS.md)

- Date: 2026-12-10
- Tester: @VPBOBO
- Machine: Linux (no Windows PC available)
- Tool versions on Linux:
  - Node: v26.13.0
  - npm: 11.20.0
  - PostgreSQL: psql (PostgreSQL) 18.6 (Ubuntu 18.6-0ubuntu0.26.04.1)
  - Java: openjdk version "25.0.5.1" 2026-11-17
- Results:
  1. Fresh clone on Windows: NOT RUN (tested on Linux)
  2. Backend install (`npm ci` and `argon2`): NOT RUN on Windows (PASS on Linux)
  3. `.env` setup and `npm run db:setup`: NOT RUN on Windows (PASS on Linux)
  4. Backend unit tests (`npm test`, 37/37): NOT RUN on Windows (PASS on Linux)
  5. Web build (`npm ci && npm run build`): NOT RUN on Windows (PASS on Linux)
  6. Web sign-in (`admin`, `reviewer-a`, `instructor-a`, `student-a`): NOT RUN on Windows (PASS on Linux)
  7. Android build (`gradlew.bat assembleDebug`): NOT RUN on Windows (PASS on Linux)
- Notes: Windows steps are marked NOT RUN because no Windows machine was available.

## 2. Android App (MAC-008 / TS-09 / TS-17, v0.4.0)

- Date: 2026-12-10
- Tester: @VPBOBO
- Device: Android Emulator (Android 13, API 33, emulator-5554, ADB reverse)
- API URL: http://localhost:3000
- Results:
  1. Build and install v0.4.0 debug APK (JDK 17): PASS
  2. Student (`student-a`) view loads office and instructor items, instructions, statuses, and progress bar: PASS
  3. Office reviewer (`reviewer-a`) loads queue, filters, search, and rejects `REQ-A` with a blank remark: PASS
  4. Instructor (`instructor-a`) loads queue and approves `INST-A`: PASS
  5. Admin (`admin`) shows account/request counts (7 active accounts, 2 requests), audit list, and web portal button: PASS
  6. Student view updates after decisions (In Progress 0/2 -> Needs Attention 1/2): PASS
  7. Force-closing and reopening clears the session and returns to sign-in: PASS
- Notes: Fixed a progress bar height bug in `StudentWorkspaceView.java` that hid the requirement rows. Rebuilt the APK and retested with no crashes.
