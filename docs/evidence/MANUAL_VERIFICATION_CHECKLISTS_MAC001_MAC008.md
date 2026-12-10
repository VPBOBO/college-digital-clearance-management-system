# Manual Verification Recording Templates (`MAC-001` & `MAC-008`)

Use these templates to record actual per-machine and physical-device/emulator verification results. Do **not** paste `.env` contents, database passwords, session tokens, or private machine paths into this file.

---

## 1. Windows Setup Verification Log (`MAC-001` / `SETUP-WINDOWS.md`)

### Solo Maintainer Status (No Windows Host Available)
- **Date recorded:** `2026-12-10`
- **Tester / GitHub handle:** `@VPBOBO`
- **Host environment:** Linux solo development workstation (no Windows teammate or Windows host available)
- **Installed tool versions (Linux host):**
  - `node -v`: `v26.13.0`
  - `npm -v`: `11.20.0`
  - `psql --version`: `psql (PostgreSQL) 18.6 (Ubuntu 18.6-0ubuntu0.26.04.1)`
  - `java -version`: `openjdk version "25.0.5.1" 2026-11-17`
- **Checklist results (`PASS` / `FAIL` / `NOT RUN`):**
  1. Fresh clone of `VPBOBO/college-digital-clearance-management-system` (Windows): `NOT RUN` (solo Linux maintainer; verified on Linux)
  2. `cd backend && npm ci` (including native/prebuilt `argon2` load): `NOT RUN` on Windows (`PASS` on Linux)
  3. Local `.env` created from `.env.example` and `npm run db:setup` succeeded: `NOT RUN` on Windows (`PASS` on Linux)
  4. `cd backend && npm test` (37/37 unit tests passed): `NOT RUN` on Windows (`PASS` on Linux)
  5. `cd web && npm ci && npm run build` succeeded: `NOT RUN` on Windows (`PASS` on Linux)
  6. Web portal sign-in verified for `admin`, `reviewer-a`, `instructor-a`, and `student-a`: `NOT RUN` on Windows (`PASS` on Linux)
  7. Optional Android build (`cd android && .\gradlew.bat assembleDebug`): `NOT RUN` on Windows (`PASS` on Linux via `./gradlew assembleDebug`)
- **Errors encountered & resolution (sanitized):** Working solo on Linux without a Windows host; Windows-specific setup (`MAC-001`) remains `NOT RUN` until a Windows machine is available.

---

## 2. Multi-Role Android App Verification Log (`MAC-008` / `TS-09` / `TS-17`, v0.4.0)

- **Date tested:** `2026-12-10`
- **Tester / GitHub handle:** `@VPBOBO`
- **Target environment:** `Android Emulator (Android 13, API 33, emulator-5554, via ADB reverse)`
- **API URL configured in app:** `http://localhost:3000`
- **Checklist results (`PASS` / `FAIL`):**
  1. Debug APK (v0.4.0) built with JDK 17 and installed cleanly (`assembleDebug`): `PASS`
  2. Student sign-in (`student-a` / `test123`) loaded unified `OFFICE` and `INSTRUCTOR` requirements, codes, responsible parties, instructions, statuses, and backend-computed progress bar: `PASS`
  3. Office Reviewer sign-in (`reviewer-a` / `test123`) loaded scoped office queue, status filters (`Pending` / `Approved` / `Rejected` / `All`), search, and processed Approve/Reject with optional remark (blank or quick-remark chip): `PASS` (verified blank-remark Reject on `REQ-A` -> `Decision saved: Rejected.`)
  4. Instructor sign-in (`instructor-a` / `test123`) loaded scoped instructor queue via the shared review screen and processed Approve/Reject cleanly: `PASS` (verified Approve on `INST-A` -> `Decision saved: Approved.`)
  5. System Administrator sign-in (`admin` / `test123`) displayed live account/request counts, recent audit events, and the Web Portal browser handoff button: `PASS` (7 active accounts, 2 clearance requests, `Open Web Portal in Browser`)
  6. Signing back into `student-a` (or tapping **Refresh**) reflected staff/instructor decisions, optional remarks, and updated backend completion (`In Progress` / `Needs Attention` / `Requirements Complete`): `PASS` (updated from `In Progress` 0/2 to `Needs Attention` 1/2 with `REQ-A` Rejected and `INST-A` Approved)
  7. Force-closing and reopening the Android app cleared the in-memory session cookie (`ApiClient` / `CookieManager`, `TD-R01`) and returned cleanly to the sign-in screen: `PASS`
- **Notes / screenshots reference (no credentials):**
  - Live UI verification caught a progress bar layout bug in `StudentWorkspaceView.java` where `UiKit.spaced(...)` overrode the `8dp` height with `WRAP_CONTENT`, pushing requirement cards off-screen. Fixed to explicit `8dp` height `LayoutParams`, rebuilt APK, and re-verified both `OFFICE` (`REQ-A`) and `INSTRUCTOR` (`INST-A`) cards on `emulator-5554` with `0` fatal crashes in `logcat`.
