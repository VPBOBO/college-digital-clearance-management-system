# Build, Test, and MAC-001–MAC-011 Verification Status — 2026-12-10

**Date:** 2026-12-10  
**Scope:** Post-P3, P4, Android P4 display alignment, 3-target CI, and P6 end-to-end acceptance verification against **MVP Specification v0.3** (working scope; Requirements Baseline 0.1 remains baseline authority).  
**Environment reported:** Project owner's Ubuntu workstation (`Node.js 26.13.0`, `PostgreSQL 18.6`, `Gradle 8.9`) and GitHub Actions CI (`ubuntu-latest`, `Node.js 24`, `PostgreSQL 18`, `JDK 17`).

> **Evidence boundary:** Results from Ubuntu and Linux CI do **not** prove Windows setup works. Fictional **Sample College** data and demo assumption **DA-11** (`Approved` satisfies applicable mandatory items for fictional demo data only) do **not** confirm official institutional policy. Final sign-off (`TS-12`, `TS-13`) remains deferred outside v0.3 MVP scope.

---

## 1. Automated Build & Test Inventory

| Suite / Build Target | Command | Result | Scope Covered |
|---|---|---|---|
| Backend unit tests | `npm test` | **37 passed, 0 failed, 0 skipped** | Domain completion/decision rules, Argon2id/cookie auth, DB safety guards, 7-account demo password reset, safe diagnostics, TD-R09 catalog comparator |
| TD-R09 fresh & legacy migration | `npm run test:td-r09:fresh-legacy` | **2 passed, 0 failed, 0 skipped** | Fresh install & legacy upgrade schema/backfill parity across scratch DBs |
| TD-R09 broken & matrix tests | `npm run test:td-r09:broken-matrix` | **40 passed, 0 failed, 0 skipped** | Broken-schema refusal, snapshot immutability, trigger protection |
| Core PostgreSQL integration | `npm run test:integration` | **37 passed, 0 failed, 0 skipped** | Auth/sessions (`AUTH-04`–`AUTH-06`), office reviewer workflows, history, student view |
| P3 Admin integration | `npm run test:admin` | **2 passed, 0 failed, 0 skipped** | Admin role boundary, catalog/user/template CRUD, assignment idempotency, snapshot preservation, session revocation, append-only audit log |
| P4 Instructor integration | `npm run test:instructor` | **4 passed, 0 failed, 0 skipped** | Admin instructor-student assignment, `IR-002` queue scoping, cross-role/cross-instructor isolation, `TS-08` remark policies, `AUTH-07` inactive assignment block, combined completion |
| P6 End-to-End acceptance | `npm run test:acceptance` | **3 passed, 0 failed, 0 skipped** | `P6-01` full admin-to-student lifecycle + `TS-14` mutation survival; `P6-02` `TS-10` seeded multi-event history (`RH-007`) + 409 reopen block; `P6-03` Web/Android student API contract (`TS-09`/`TS-17`) |
| **Total Automated Backend** | `test:td-r09` + `test:admin` + `test:instructor` + `test:acceptance` | **125 passed, 0 failed, 0 skipped** | Executed locally against designated local `_test` scratch DBs and in GitHub Actions CI |
| Web production build | `cd web && npm run build` | **Succeeded** | Vite production bundle covering Admin, Office Reviewer, Instructor, and Student portals |
| Android debug APK build | `cd android && ./gradlew assembleDebug` | **Succeeded** | Debug APK build verified locally and in GitHub Actions CI (`android-build` job) |

---

## 2. MAC-001 through MAC-011 Traceability & Status

| MAC ID | Acceptance Criterion | Current Status | Recorded Evidence | Open Gaps / Qualifications |
|---|---|---|---|---|
| **MAC-001** | All three developers can set up and run from Ubuntu/Windows docs | **In Progress** (Ubuntu + CI verified) | Ubuntu local setup, 125 backend tests, web build, Android debug build, and GitHub Actions CI verified. Root guides synced (`CHG-010`). | Both Windows teammates still need to execute `SETUP-WINDOWS.md` on clean clones and record per-machine results (including `argon2` installation). |
| **MAC-002** | Authorized users access appropriate functions | **Verified (Automated)** | `TS-01`, `TS-02`, `test:integration`, `test:admin`, `test:instructor`, `P6-01`: positive and negative server-side RBAC checks for Admin, Office Reviewer, Instructor, and Student; 401/403/404 enforcement. | Manual multi-role browser walkthrough with team pending for P7 demo rehearsal. |
| **MAC-003** | Argon2id password hashing and verification | **Verified (Automated)** | `auth.test.js`, `demo-password-reset.test.js`, `P6-01`: verifies `$argon2id$` storage in PostgreSQL, runtime verification, independent salts, and zero password/hash leakage in API or audit logs. | None for MVP scope (`TD-R01` session cookies established). |
| **MAC-004** | Administrator configures academic/clearance information | **Verified (Automated)** | `test:admin`, `P4-01`, `P6-01` (`TS-03`, `TS-04`, `TS-06`): departments, academic years, terms, periods, classifications, programs, offices, users, profiles, requirements, templates, and instructor assignments via `/api/admin/*`. | Optional applicability preview (`MSPEC-FR-016` / `TS-05`) intentionally omitted (Should, non-gate). |
| **MAC-005** | Student views assigned requirements | **Verified (Automated API)** | `test:integration`, `test:instructor`, `P6-01`, `P6-03` (`TS-06`, `TS-09`): students see only their own applicable office and instructor items; cross-student access returns 404. | Physical-device Android display re-check tracked under MAC-008. |
| **MAC-006** | Instructor and office representative process assigned items | **Verified (Automated)** | `test:integration`, `test:instructor`, `P6-01` (`TS-07`, `TS-08`): distinct `/api/staff/*` and `/api/instructor/*` queues, cross-role isolation, `REQUIRED`/`OPTIONAL`/`UNSPECIFIED` reject-remark enforcement, and 409 conflict on repeat decision. | P4 uses admin-configured instructor-to-student assignments as the demo boundary; institutional subject/section enrollment mapping (`IR-003`) remains open. |
| **MAC-007** | Backend successfully updates PostgreSQL | **Verified (Automated)** | 88 PostgreSQL-backed tests across `test:td-r09`, `test:admin`, `test:instructor`, and `test:acceptance` (`TS-06`, `TS-07`, `TS-17`) confirm transactional persistence, snapshots, and append-only triggers. | None on Linux/PostgreSQL 18; Windows driver probe pending teammate check. |
| **MAC-008** | Student sees updated status on Android | **In Progress** (API + APK build verified) | `P6-03` verifies exact `/api/student/clearance-requests` JSON contract consumed by `MainActivity.java` (`responsibilityType`, `responsibleParty`, `requirementCode`, `instructions`, `remark`, `completion`). `./gradlew assembleDebug` passes locally and in CI. Earlier first-slice phone sign-in worked. | Physical-phone/emulator re-test of updated P4 Android metadata display and in-memory session restart/expiry behavior remains open. |
| **MAC-009** | Overall completion calculated correctly | **Verified (Automated, DA-11 demo rule)** | `domain.test.js`, `P4-02`, `P6-01`, `P6-03` (`TS-11`, `TS-16`): backend computes completion from applicable mandatory office + instructor items using `DA-11` (`Approved`), leaving optional items non-blocking and derived labels (`In Progress`, `Needs Attention`, `Requirements Complete`) clearly non-canonical. | `DA-11` is a fictional demo assumption only; institutional satisfaction rules (`CR-I05`, `AW-I06`) and final sign-off (`AW-I05`, `TS-12`/`TS-13`) remain open/deferred. |
| **MAC-010** | Invalid inputs and unauthorized actions handled safely | **Verified (Automated)** | `domain.test.js`, `test:integration`, `test:admin`, `test:instructor`, `P6-01` (`TS-02`, `TS-08`): malformed IDs, blank `REQUIRED` remarks, invalid role targets, self-deactivation, and unauthorized actions return safe 400/401/403/404/409/422 responses without mutating DB state. | None for MVP scope. |
| **MAC-011** | Complete workflow demonstrated and tested | **In Progress** (Automated E2E verified; team demo & TD-020 open) | `P6-01` executes full Admin → Office + Instructor → Student lifecycle + `TS-14` config/deactivation history preservation; `P6-02` verifies `TS-10` seeded multi-event history (`RH-007`) and DB immutability; `TS-18` safety scan clean on 2026-12-09. | Live P7 end-to-end team demonstration, Windows setup check, Android P4 device check, and full `TD-020` / `TD-R17` school publication/licensing review remain open. |

---

## 3. Repository Safety Scan (`TS-18` / Partial `TD-020` Check — 2026-12-09)

- **Tracked `.env` / private key / keystore / credential files:** 0 matches (excluding intentional `backend/.env.example`).
- **Private machine home paths (`/home/`, `/Users/`, `C:\Users\`):** 0 matches outside documented Windows setup examples.
- **PostgreSQL URLs in tracked code:** Only `backend/.env.example` placeholder, test fixtures, and ephemeral `ci_local_test_password` loopback URLs in `.github/workflows/ci.yml`.
- **Git commit author emails:** GitHub `users.noreply.github.com` addresses only.
- **Still open under `TD-020` / `TD-R17`:** Formal confirmation of institutional publication, ownership (`TD-R15`), branding, and licensing rules; no license file is included.

---

## 4. Known Limitations & Remaining P6/P7 Work

1. **Windows teammate verification (`MAC-001`):** Run `SETUP-WINDOWS.md` on both Windows developer machines and log actual results.
2. **Android physical-device / emulator re-test (`MAC-008`):** Install the updated debug APK, verify Office + Instructor item cards, remarks, and session restart/expiry behavior against the running backend.
3. **Institutional unknowns:** Official clearance form (`SRC-FORM`), institutional policies (`SRC-INST`), subject/section enrollment mapping (`IR-003`), remark policy (`AW-007`), and final sign-off (`AW-I05`) remain intentionally open and fictionalized.
4. **P7 Handover & Presentation:** Prepare the concise live demonstration script, confirm each teammate can explain their component, and repeat the `TS-18` history/safety review prior to submission.
