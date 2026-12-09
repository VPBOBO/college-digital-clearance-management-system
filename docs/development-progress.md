# Project Progress

**Last updated:** 2026-12-09

This page is a quick view of the project. Latest authentication/session verification is recorded in [`implementation/BUILD_AND_TEST_STATUS_2026-11-09.md`](implementation/BUILD_AND_TEST_STATUS_2026-11-09.md); earlier build and test results are in [`implementation/BUILD_AND_TEST_STATUS_2026-11-08.md`](implementation/BUILD_AND_TEST_STATUS_2026-11-08.md).

| Area | Current status | Notes / next step |
|---|---|---|
| Requirements Baseline 0.1 | In use | The original baseline and its change history are preserved. The actual clearance form and institutional policies are still unavailable. |
| MVP specification v0.3 | Working project scope | Adopted by the owner as the working MVP foundation on 2026-11-07. It does not replace the baseline. |
| Backend | First working slice implemented | API, sign-in, office review, decisions, history, assignment, and derived completion are present. |
| Backend unit tests | Passed — 37/37 | Owner ran the updated `npm test` suite on 2026-12-04; 37 passed, 0 failed, 0 skipped. See the TD-R09 verification section in the 2026-11-09 build/test status report. |
| PostgreSQL integration tests | Passed — 37/37 | Owner ran the updated integration suite on 2026-12-04 against `cdcms_td_r09_integration_test`; 37 passed, 0 failed, 0 skipped. See the TD-R09 verification section in the 2026-11-09 build/test status report. |
| TD-R09 historical snapshots | Implemented; automated verification passed — 116/116 | Final aggregate `ALLOW_TEST_DATABASE_RESET=YES npm run test:td-r09` passed 116 tests, 0 failed, 0 skipped across five designated scratch/test databases on 2026-12-04. This does not complete the full MVP or resolve the documented historical-policy limitations. |
| Authentication/session verification | Partially verified | TD-R01 is owner-established. AUTH-04, AUTH-05 and AUTH-06 passed dedicated integration tests. Other checks and Android restart behavior are qualified in the 2026-11-09 build/test status report. |
| Staff website | First-slice demo working | The owner reports both reviewer accounts signed in after the password reset and saw their expected office-specific sample records. The production build was also reported successful. |
| Android student app | Updated for P4 (debug APK build verified) | Displays requirement codes, Office vs. Instructor responsibility (`responsibilityType` / `responsibleParty`), requirement instructions, and reviewer remarks; `./gradlew assembleDebug` succeeded on 2026-12-09. In-memory session restart/expiry on physical device remains untested. |
| Admin screens | Implemented (P3); automated verification passed — 2/2 | Web Admin Portal (`/api/admin/*`) covers users, catalogs, templates, clearance assignment, instructor assignments, and immutable audit logs (`npm run test:admin`). |
| Instructor workflow | Implemented (P4 demo boundary); automated verification passed — 4/4 | Scoped `/api/instructor/*` API, `InstructorDashboard`, parallel TD-R09-safe persistence, append-only history, and combined student completion (`npm run test:instructor`). Institutional subject/enrollment mapping (`IR-003`) remains open. |
| Windows setup | Not verified | A teammate needs to complete the Windows setup guide and record the outcome. |
| Node.js team version | Open | Node.js 26.13.0 is the owner's working version; the final team standard has not been selected. |
| Repository | Public on GitHub | `main` is on the project owner's personal GitHub account. |
| TD-020 publication review | Partially completed; still in progress | The machine-specific hardware details found in the initial history were removed and the initial commit was rewritten. Other repository, GitHub, and institutional-policy checks remain. See the publication review note. |
| TD-R15 repository ownership | Current account selected in practice | The repository is currently under the owner's personal account. Long-term administrator succession/transfer arrangements are not yet recorded. |
| TD-R17 school publication and licensing rules | Open | Check school rules. No license is included or implied. |
| Full MVP | In progress (122/122 backend tests + web build passing) | Core office, admin (P3), and demo instructor (P4) workflows are implemented and verified in automated tests. Institutional policies, SIS/enrollment instructor mapping (`IR-003`), Windows verification, and publication checks remain open. |

## What to work on next

1. Have a Windows teammate follow `SETUP-WINDOWS.md` from a fresh clone and record the actual setup, database, and sign-in results.
2. Continue the public-repository review and check applicable school publication and licensing rules.
3. Continue building the admin and instructor parts of the MVP.

A feature is not complete just because its code or a guide exists. Record what was actually run and what still needs checking.
