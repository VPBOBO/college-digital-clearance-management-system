# P7 Handover, Architecture, and Live Demonstration Guide

**Date:** 2026-12-10  
**Scope:** College Digital Clearance Management System (CDCMS) MVP Prototype (`MVP Specification v0.3` working scope; `Requirements Baseline 0.1` remains baseline authority).  
**Data notice:** All institution names, offices, courses, and user accounts in this prototype represent fictional **Sample College** records only.

---

## 1. System Architecture & Component Responsibilities

CDCMS enforces a **backend-authoritative** architecture across three independent projects (`TD-013`, `TD-014`):

- **Web Portal (`web/` — React 19 + Vite 8):** Role-routed interface for System Administrator (`P3`), Administrative Office Personnel, Instructor (`P4`), and Student views. Communicates via HTTP JSON + `HttpOnly` session cookies.
- **Multi-Role Android App (`android/` — Java 17 + Android SDK, zero external deps, v0.4.0):** Role-aware mobile client with in-memory `CookieManager` (`TD-R01`) supporting Student clearance tracking, one shared Office Reviewer / Instructor review queue (with status filters, search, and optional quick-remark chips), and an Admin system overview with Web Portal handoff.
- **Backend API (`backend/` — Node.js + Express 5 + Argon2id):** Owns authentication, session cookies (`TD-R01`), server-side RBAC, TD-R09 assignment-time snapshots, optional remark validation (≤1000 chars), and unified completion calculation (`DA-11`).
- **PostgreSQL 18 Database:** Stores configurable catalogs, templates, snapshotted student clearance records, and trigger-protected append-only history and admin audit tables via parameterized SQL (`pg`).

### Key Architectural Guarantees (Defense Talking Points)
- **No client-side policy duplication (`MSPEC-BR-07`, `MSPEC-NFR-012`):** Neither React nor Android computes overall clearance completion or enforces role permissions. Both clients render the exact JSON returned by `GET /api/student/clearance-requests`.
- **TD-R09 Assignment-Time Snapshots (`MSPEC-FR-020`, `MSPEC-BR-12`):** When an administrator generates a clearance request, requirement names, codes, instructions, mandatory flags, rejection remark policies, office names, and instructor display names are copied onto the student's records. Later catalog edits or staff/instructor deactivation never alter existing student records.
- **Append-Only History & Admin Audit Triggers (`MSPEC-FR-027`, `MSPEC-FR-037`):** PostgreSQL triggers reject `UPDATE` and `DELETE` statements on `processing_history_events`, `instructor_processing_history_events`, and `admin_audit_events`. Repeated decisions on already-processed items fail with `409 DECISION_CONFLICT` (`MSPEC-BR-15`).
- **Separate Office vs. Instructor Processing (`IR-001`, `IR-002`):** Office personnel (`/api/staff/*`) and instructors (`/api/instructor/*`) have distinct queues, database tables, and ownership checks.

---

## 2. Core API Contract Summary

| Method & Endpoint | Allowed Role(s) | Purpose |
|---|---|---|
| `POST /api/auth/login` / `POST /api/auth/logout` | Public / Authenticated | Authenticates username + Argon2id password, sets `HttpOnly` `SameSite=Lax` session cookie, or revokes active session. |
| `GET /api/me` | Authenticated | Returns active user profile, role array, and office assignments (used by Web and Android on launch). |
| `GET/POST/PATCH /api/admin/*` | `System Administrator` | Manages users, roles, office memberships, academic catalogs, offices, student profiles, requirements, templates, instructor-student assignments, clearance generation, and `GET /api/admin/audit-events`. |
| `GET /api/staff/review-items` & `POST /api/staff/review-items/:id/decision` | `Administrative Office Personnel` | Lists clearance items scoped to the reviewer's assigned office(s) and records `Approved` or `Rejected` decisions with optional remarks. |
| `GET /api/instructor/review-items` & `POST /api/instructor/review-items/:id/decision` | `Instructor / Faculty Member` | Lists clearance items scoped strictly to the signed-in instructor (`IR-002`) and records `Approved` or `Rejected` decisions. |
| `GET /api/student/clearance-requests` & `GET /api/student/clearance-requests/:id` | `Student` | Returns the student's own clearance requests, unified `OFFICE` + `INSTRUCTOR` requirement list, instructions, remarks, and backend-computed `completion` object. |

---

## 3. Fictional Demo Accounts & Pre-Demo Reset Procedure

### Demo Accounts (Password: `test123`)

| Username | Role | Seeded Sample Scope |
|---|---|---|
| `admin` | System Administrator | Full Admin Portal configuration, clearance generation, and audit log |
| `reviewer-a` | Administrative Office Personnel | Sample Office A (`LIB` — Sample Library) |
| `reviewer-b` | Administrative Office Personnel | Sample Office B (`REG` — Sample Registrar) |
| `instructor-a` | Instructor / Faculty Member | Sample Instructor A (assigned sample student items) |
| `instructor-b` | Instructor / Faculty Member | Sample Instructor B (assigned sample student items) |
| `student-a` | Student | Sample Student A (Web & Android student clearance view) |
| `student-b` | Student | Sample Student B (Web & Android student clearance view) |

### Resetting to a Clean Seeded State Before a Demo

Run from `backend/` on your local machine (never on a production database). Password reset uses `SEED_PASSWORD` from `backend/.env` and preserves existing clearance decisions:

- **Linux / macOS:**

      npm run db:setup
      ALLOW_DEMO_PASSWORD_RESET=YES npm run db:reset-demo-passwords

- **Windows PowerShell:**

      npm run db:setup
      $env:ALLOW_DEMO_PASSWORD_RESET="YES"; npm run db:reset-demo-passwords

1. Start the backend API (`cd backend && npm run dev` on `http://127.0.0.1:3000`).
2. Start the web portal (`cd web && npm run dev` on `http://localhost:5173`).
3. Optional Android check: start an emulator (`http://10.0.2.2:3000`) or connect a physical phone over USB (`adb reverse tcp:3000 tcp:3000` and set URL to `http://localhost:3000`).

---

## 4. 10-Minute Live Demonstration Script

1. **Introduction & Honest Scope Framing (1 min):**
   - State that CDCMS is a working MVP prototype built against **Requirements Baseline 0.1** and **MVP Specification v0.3** using fictional **Sample College** data.
   - Note upfront that institutional clearance forms (`SRC-FORM`), official policies (`SRC-INST`), SIS subject-enrollment mapping (`IR-003`), and final institutional sign-off (`AW-I05`) are open boundaries outside the v0.3 demo.
2. **Student Baseline View — Web & Android (2 min):**
   - Sign in as `student-a` (`test123`) on the web portal (and Android app if connected).
   - Point out the unified checklist showing both `OFFICE` and `INSTRUCTOR` requirements, instructions, current statuses, and the backend-derived progress badge (`In Progress`).
3. **Administrator Configuration & TD-R09 Snapshot Generation (2 min):**
   - Sign out and sign in as `admin` (`test123`).
   - Show the catalogs, clearance templates, instructor-to-student assignments (P4 demo boundary), and clearance generation.
   - Show the **Audit Log** tab, highlighting redacted secret handling and append-only event records.
4. **Office Reviewer & Instructor Processing (3 min):**
   - Sign in as `reviewer-a` (`test123`) on Web or Android, filter by `Pending`, show optional rejection remarks (blank or one-tap quick-remark chip), and approve `student-a`'s office item. Show that `reviewer-a` cannot see Office B or instructor items.
   - Sign in as `instructor-a` (`test123`), show `IR-002` student scoping, and approve `student-a`'s instructor item. Show that re-submitting a decision on an already-processed item is blocked (`409`).
5. **Live Student Completion Update & Verification Summary (2 min):**
   - Sign back in as `student-a` on Web (and tap **Refresh** on Android).
   - Show that once all mandatory office and instructor items are `Approved` (`DA-11`), the backend updates completion to `Requirements Complete` (without claiming final institutional sign-off).
   - Summarize automated verification: **125/125 backend tests**, Web production build, and Android debug APK build running in GitHub Actions CI.

---

## 5. Teammate Role Breakdown & Open Boundaries Reference

- **Backend & Database Presenter:** Explains Express 5 session cookies (`TD-R01`), Argon2id password hashing (`MAC-003`), server-side RBAC (`MAC-002`/`MAC-010`), TD-R09 assignment snapshots, PostgreSQL append-only triggers, and the 125-test suite.
- **Web Portal Presenter:** Explains the single-codebase role routing across Admin (`P3`), Office Reviewer, Instructor (`P4`), and Student views, plus how UI labels remain derived display conveniences (`TS-16`).
- **Android App Presenter:** Explains the modular 6-class v0.4.0 architecture (`ApiClient`, `UiKit`, `StudentWorkspaceView`, shared `StaffReviewView`, `AdminOverviewView`, `MainActivity`), in-memory `CookieManager` (`TD-R01`), role-aware routing across all four roles (`MAC-008`), and why completion logic stays on the backend.

### Open Institutional & Technical Boundaries (Do Not Overclaim)
- **`SRC-FORM` / `SRC-INST`:** Official college clearance form and written policies not yet obtained; all Sample College records are fictional.
- **`IR-003`:** Instructor ownership uses admin-configured instructor-to-student assignments as the P4 demo boundary rather than SIS subject/section enrollment sync.
- **`DA-11` / `CR-I05` / `AW-I06`:** `Approved` satisfies mandatory requirements for fictional demo calculation only.
- **`AW-007`:** Rejection remark requirement (`REQUIRED` / `OPTIONAL` / `UNSPECIFIED`) is configurable per template requirement; institutional policy remains open.
- **`AW-I05` / `TS-12`–`TS-13`:** Final sign-off workflow is excluded from v0.3 MVP scope.
- **`TD-R15` / `TD-R17`:** Repository ownership succession and institutional publication/licensing rules remain open; no open-source license file is included.
