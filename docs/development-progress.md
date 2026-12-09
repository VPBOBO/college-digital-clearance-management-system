# Project Progress

**Last updated:** 2026-12-10

Status labels follow **TD-019** (`Suggested`, `In Progress`, `Implemented`, `Verified`, `Blocked`). These describe project-work status and do not change Requirements Baseline 0.1 or open institutional decision statuses.

Latest build, test, and MAC-001–MAC-011 verification report: [`implementation/BUILD_AND_TEST_STATUS_2026-12-10.md`](implementation/BUILD_AND_TEST_STATUS_2026-12-10.md) (earlier archived reports: [`2026-11-09`](implementation/BUILD_AND_TEST_STATUS_2026-11-09.md), [`2026-11-08`](implementation/BUILD_AND_TEST_STATUS_2026-11-08.md)).

| Area | TD-019 Status | Recorded Evidence / Remaining Gap |
|---|---|---|
| Requirements Baseline 0.1 & MVP Spec v0.3 | Verified | Baseline 0.1 preserved; MVP Spec v0.3 adopted as working scope on 2026-11-07. Actual clearance form (`SRC-FORM`) and institutional policies (`SRC-INST`) remain unavailable. |
| Backend API & PostgreSQL schema (P2–P4) | Verified | Express + PostgreSQL API implementing auth/sessions (`TD-R01`), RBAC, office/instructor processing, admin setup, TD-R09 snapshots, append-only history/audit triggers, and DA-11 demo completion. |
| Backend automated test suite | Verified | **125/125 passed, 0 failed, 0 skipped** across unit (37), TD-R09 fresh/legacy & broken/matrix (42), core integration (37), P3 admin (2), P4 instructor (4), and P6 E2E acceptance (3) locally and in GitHub Actions CI. |
| Web portal (Admin, Office, Instructor, Student) | Implemented | Full P3 Admin, Office Reviewer, P4 Instructor (demo boundary), and Student views implemented; `npm run build` verified locally and in CI. Team live walkthrough pending for P7. |
| Android student app (P5 / P4 display) | Implemented | Displays Office and Instructor items, requirement codes, instructions, remarks, and backend completion; `./gradlew assembleDebug` verified locally and in CI. Physical-device/emulator re-test of P4 updates and session restart/expiry remains open (`MAC-008`). |
| P6 End-to-End acceptance verification | In Progress | Automated acceptance suite (`backend/test/acceptance-p6.test.js`, 3/3 passing) and `BUILD_AND_TEST_STATUS_2026-12-10.md` cover `MAC-002`–`MAC-007`, `MAC-009`–`MAC-010`, and automated portions of `MAC-011`. Windows setup (`MAC-001`), Android device re-test (`MAC-008`), and live team demo remain open. |
| CI pipeline (`.github/workflows/ci.yml`) | Verified | Three-job pipeline runs Backend Tests (125), Web Production Build, and Android Debug Build on every push/PR to `main`. |
| Windows setup (`SETUP-WINDOWS.md`) | In Progress | Guides updated for all 7 demo accounts; not yet verified on teammates' Windows machines (`MAC-001`). |
| Institutional instructor enrollment mapping (`IR-003`) | Blocked | Blocked on official institutional/SIS enrollment data; P4 uses admin-configured instructor-to-student assignments as an explicit demo boundary. |
| Final sign-off extension (`TS-12`, `TS-13`) | Blocked | Explicitly deferred outside v0.3 MVP scope pending `AW-I05` institutional confirmation and owner approval. |
| `TD-020` publication review & `TD-R17` school rules | In Progress | `TS-18` scan on 2026-12-10 ([`reviews/PUBLICATION_REVIEW_2026-12-10.md`](reviews/PUBLICATION_REVIEW_2026-12-10.md)) confirmed 0 tracked secrets/private paths and clean noreply Git history. Institutional publication, ownership succession (`TD-R15`), and licensing rules remain open; no license is included. |
| P7 Handover & demo documentation | Implemented | [`implementation/P7_DEMO_AND_HANDOVER_GUIDE.md`](implementation/P7_DEMO_AND_HANDOVER_GUIDE.md) and [`evidence/MANUAL_VERIFICATION_CHECKLISTS_MAC001_MAC008.md`](evidence/MANUAL_VERIFICATION_CHECKLISTS_MAC001_MAC008.md) prepared; teammate Windows/Android logs and live presentation remain. |

## Next Steps (Closing P6 & P7)

1. Have both Windows teammates follow `SETUP-WINDOWS.md` from a fresh clone and record actual setup, database, and sign-in outcomes (`MAC-001`).
2. Re-test the updated P4 Android debug APK on an emulator or physical Android phone and record sign-in, metadata display, and session expiry behavior (`MAC-008`).
3. Complete the P7 handover demo script, confirm team walkthrough readiness, and repeat the `TS-18` / `TD-020` safety check before final submission.
