# Manual Verification Recording Templates (`MAC-001` & `MAC-008`)

Use these templates to record actual per-machine and physical-device/emulator verification results. Do **not** paste `.env` contents, database passwords, session tokens, or private machine paths into this file.

---

## 1. Windows Setup Verification Log (`MAC-001` / `SETUP-WINDOWS.md`)

Record one completed section for **each** Windows team member.

### Windows Teammate #1
- **Date tested:** `YYYY-MM-DD`
- **Tester / GitHub handle:** `@username`
- **Windows version & architecture:** (e.g., Windows 11 24H2 x64)
- **Installed tool versions:**
  - `node -v`:
  - `npm -v`:
  - `psql --version`:
  - `java -version` (if Android tested):
- **Checklist results (`PASS` / `FAIL` / `NOT RUN`):**
  1. Fresh clone of `VPBOBO/college-digital-clearance-management-system`:
  2. `cd backend && npm ci` (including native/prebuilt `argon2` load):
  3. Local `.env` created from `.env.example` and `npm run db:setup` succeeded:
  4. `cd backend && npm test` (37/37 unit tests passed):
  5. `cd web && npm ci && npm run build` succeeded:
  6. Web portal sign-in verified for `admin`, `reviewer-a`, `instructor-a`, and `student-a`:
  7. Optional Android build (`cd android && .\gradlew.bat assembleDebug`):
- **Errors encountered & resolution (sanitized):**

### Windows Teammate #2
- **Date tested:** `YYYY-MM-DD`
- **Tester / GitHub handle:** `@username`
- **Windows version & architecture:**
- **Installed tool versions:**
  - `node -v`:
  - `npm -v`:
  - `psql --version`:
  - `java -version` (if Android tested):
- **Checklist results (`PASS` / `FAIL` / `NOT RUN`):**
  1. Fresh clone of `VPBOBO/college-digital-clearance-management-system`:
  2. `cd backend && npm ci` (including native/prebuilt `argon2` load):
  3. Local `.env` created from `.env.example` and `npm run db:setup` succeeded:
  4. `cd backend && npm test` (37/37 unit tests passed):
  5. `cd web && npm ci && npm run build` succeeded:
  6. Web portal sign-in verified for `admin`, `reviewer-a`, `instructor-a`, and `student-a`:
  7. Optional Android build (`cd android && .\gradlew.bat assembleDebug`):
- **Errors encountered & resolution (sanitized):**

---

## 2. Multi-Role Android App Verification Log (`MAC-008` / `TS-09` / `TS-17`, v0.4.0)

- **Date tested:** `YYYY-MM-DD`
- **Tester / GitHub handle:** `@username`
- **Target environment:** `Android Emulator (API __)` OR `Physical Android Device (Android __, via ADB reverse)`
- **API URL configured in app:** `http://10.0.2.2:3000` OR `http://localhost:3000`
- **Checklist results (`PASS` / `FAIL`):**
  1. Debug APK (v0.4.0) built with JDK 17 and installed cleanly (`assembleDebug`):
  2. Student sign-in (`student-a` / `test123`) loaded unified `OFFICE` and `INSTRUCTOR` requirements, codes, responsible parties, instructions, statuses, and backend-computed progress bar:
  3. Office Reviewer sign-in (`reviewer-a` / `test123`) loaded scoped office queue, status filters (`Pending` / `Approved` / `Rejected` / `All`), search, and processed Approve/Reject with optional remark (blank or quick-remark chip):
  4. Instructor sign-in (`instructor-a` / `test123`) loaded scoped instructor queue via the shared review screen and processed Approve/Reject cleanly:
  5. System Administrator sign-in (`admin` / `test123`) displayed live account/request counts, recent audit events, and the Web Portal browser handoff button:
  6. Signing back into `student-a` (or tapping **Refresh**) reflected staff/instructor decisions, optional remarks, and updated backend completion (`In Progress` / `Needs Attention` / `Requirements Complete`):
  7. Force-closing and reopening the Android app cleared the in-memory session cookie (`ApiClient` / `CookieManager`, `TD-R01`) and returned cleanly to the sign-in screen:
- **Notes / screenshots reference (no credentials):**
