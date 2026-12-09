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

## 2. Android Student App Verification Log (`MAC-008` / `TS-09` / `TS-17`)

- **Date tested:** `YYYY-MM-DD`
- **Tester / GitHub handle:** `@username`
- **Target environment:** `Android Emulator (API __)` OR `Physical Android Device (Android __, via ADB reverse)`
- **API URL configured in app:** `http://10.0.2.2:3000` OR `http://localhost:3000`
- **Checklist results (`PASS` / `FAIL`):**
  1. Debug APK built and installed cleanly (`assembleDebug`):
  2. Non-student sign-in (`reviewer-a` or `instructor-a`) rejected with guidance to use the web portal:
  3. Student sign-in (`student-a` / `test123`) succeeded and loaded student profile + clearance period:
  4. Unified list displays both `OFFICE` and `INSTRUCTOR` requirement items with requirement codes, responsible office/instructor names, instructions, and current statuses:
  5. After approving/rejecting an item on the web portal (`reviewer-a` / `instructor-a`), tapping **Refresh** in Android updates item status, reviewer remark, and overall completion progress (`In Progress` / `Needs Attention` / `Requirements Complete`):
  6. Force-closing and reopening the Android app clears the in-memory session cookie (`SessionCookieJar`) and cleanly returns to the sign-in screen without crashing:
- **Notes / screenshots reference (no credentials):**
