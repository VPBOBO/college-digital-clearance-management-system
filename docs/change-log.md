# Change Log (CHG)

Every change to a requirement, assumption or technical decision is recorded here. Nothing changes silently (SRC-02 §6). Newest entries go at the top.

## Entry template

```
### CHG-NNN · YYYY-MM-DD · <short title>
- Changed information: <IDs and what changed>
- Previous value: <exact previous text, or "none (new)">
- New value: <exact new text, or "removed">
- Reason: <why>
- Source: <SRC-xx, document, person, date>
- Affected components: <database / API / web / Android / workflow / documentation>
- Implementation consequences: <what must be redone or rechecked>
- Documents updated: <files>
- Checklist updated: <yes / no / not applicable>
```

Rules: IDs are never reused. When a requirement is removed, its row is deleted from the module and the previous text is copied into this log.

## Entries

### CHG-013 · 2026-12-10 · Upgrade Android client to multi-role v0.4.0 and make rejection remarks always optional
- Changed information: Replaced the Student-only Android app restriction with a modular 6-class multi-role Android client (`versionName 0.4.0`) supporting Student, Office Reviewer, Instructor, and System Administrator accounts, and changed rejection remark validation across backend, web, and Android so remarks are always optional (up to 1000 characters) with one-tap quick-remark chips.
- Previous value: `MainActivity.java` blocked all non-student logins on Android; `backend/src/domain.js` rejected blank remarks with `422 REMARK_REQUIRED` when `remarkFlag === 'REQUIRED'`; Web Admin forms required choosing `UNSPECIFIED` / `OPTIONAL` / `REQUIRED` remark policies on every requirement and instructor assignment.
- New value:
  - **Android (`android/` — `0.4.0`):** Modularized into `ApiClient.java` (in-memory `CookieManager`, `TD-R01`), `UiKit.java`, `StudentWorkspaceView.java`, shared `StaffReviewView.java` (parameterized for both `/api/staff/review-items` and `/api/instructor/review-items` with status filters, search, and optional quick-remark chips), `AdminOverviewView.java` (live metrics, recent audit events, and Web Portal browser handoff), and role-aware `MainActivity.java` (with multi-role switching).
  - **Always-optional remarks (`backend/` & `web/`):** `validateDecision()` permits omitted or blank remarks on both approvals and rejections while preserving `422 REMARK_TOO_LONG` (>1000 chars), `409 DECISION_CONFLICT`, and all `TD-R09` database snapshot columns/constraints. Added shared `web/src/QuickRemarkChips.jsx` for Office Reviewer and Instructor views and removed repetitive remark-policy selectors from Admin forms.
- Reason: Eliminate desktop/PC bottlenecks for mobile instructors and office reviewers, maximize UI reuse via one shared staff review screen, and remove repetitive remark-policy setup and filler typing on rejections.
- Source: Product direction update on branch `feat/android-multi-role`, 2026-12-10.
- Affected components: `backend/src/domain.js`, `backend/test/domain.test.js`, `backend/test/integration.test.js`, `backend/test/instructor-p4.test.js`, `backend/test/acceptance-p6.test.js`, `web/src/QuickRemarkChips.jsx`, `web/src/App.jsx`, `web/src/InstructorDashboard.jsx`, `web/src/AdminTemplatesTab.jsx`, `web/src/AdminInstructorAssignmentsCard.jsx`, `web/src/styles.css`, `android/app/build.gradle`, `android/app/src/main/java/com/samplecollege/cdcms/*.java`, `docs/implementation/P7_DEMO_AND_HANDOVER_GUIDE.md`, `docs/evidence/MANUAL_VERIFICATION_CHECKLISTS_MAC001_MAC008.md`, and `docs/change-log.md`.
- Implementation consequences: Verified with all 125/125 backend tests (unit, TD-R09 fresh/legacy/matrix, integration, admin, instructor, acceptance), Vite production build (`web/dist/`), and Android debug build (`JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64 ./gradlew assembleDebug`). Re-install `app-debug.apk` on test devices to verify all 4 roles live under updated `MAC-008`.
- Documents updated: `docs/implementation/P7_DEMO_AND_HANDOVER_GUIDE.md`; `docs/evidence/MANUAL_VERIFICATION_CHECKLISTS_MAC001_MAC008.md`; `docs/change-log.md`.
- Checklist updated: yes (`MAC-008` updated for multi-role Android verification).

### CHG-012 · 2026-12-10 · Add P7 handover/demo guide, manual verification templates, and 2026-12-10 TS-18 safety review
- Changed information: Added `docs/implementation/P7_DEMO_AND_HANDOVER_GUIDE.md`, `docs/evidence/MANUAL_VERIFICATION_CHECKLISTS_MAC001_MAC008.md`, and `docs/reviews/PUBLICATION_REVIEW_2026-12-10.md`, and linked them from `docs/README.md` and `docs/development-progress.md`.
- Previous value: P6 acceptance tests and the `2026-12-10` verification status report were merged, but no consolidated P7 live demonstration script, structured Windows/Android manual recording template, or post-P6 `TS-18` publication review existed.
- New value: Team members now have a single P7 handover and 10-minute demonstration guide (covering architecture, API contract, 7 demo accounts, reset steps, defense talking points, and open boundaries), fill-in templates for recording `MAC-001` Windows setup and `MAC-008` Android device results, and an updated `2026-12-10` `TS-18` repository safety review.
- Reason: Satisfy P7 handover and presentation documentation items while preserving honest boundaries on open institutional rules and pending teammate checks.
- Source: P7 handover preparation on branch `docs/p7-handover-and-demo-script`, 2026-12-10.
- Affected components: `docs/implementation/P7_DEMO_AND_HANDOVER_GUIDE.md`, `docs/evidence/MANUAL_VERIFICATION_CHECKLISTS_MAC001_MAC008.md`, `docs/reviews/PUBLICATION_REVIEW_2026-12-10.md`, `docs/README.md`, `docs/development-progress.md`, and `docs/change-log.md`.
- Implementation consequences: Documentation-only update; backend (125 tests), web, and Android builds remain unchanged and verified in CI.
- Documents updated: `docs/implementation/P7_DEMO_AND_HANDOVER_GUIDE.md`; `docs/evidence/MANUAL_VERIFICATION_CHECKLISTS_MAC001_MAC008.md`; `docs/reviews/PUBLICATION_REVIEW_2026-12-10.md`; `docs/README.md`; `docs/development-progress.md`; `docs/change-log.md`.
- Checklist updated: not applicable; Requirements Baseline 0.1 and MVP Specification v0.3 remain unchanged.

### CHG-011 · 2026-12-10 · Add P6 end-to-end acceptance suite and MAC-001–MAC-011 verification report
- Changed information: Added `backend/test/acceptance-p6.test.js` (`npm run test:acceptance`), wired it into GitHub Actions CI (raising automated backend coverage from 122 to 125 tests), and recorded the `2026-12-10` build, test, and `MAC-001`–`MAC-011` verification status report.
- Previous value: Automated suites verified unit, TD-R09, core integration, P3 admin, and P4 instructor slices separately (122 tests total); no consolidated P6 end-to-end acceptance test or updated MAC-001–MAC-011 verification report existed after P3/P4 completion.
- New value: `acceptance-p6.test.js` verifies the complete P3 → P4 → Student lifecycle (`P6-01`), `TS-10` seeded multi-event history preservation with 409 reopen blocking (`P6-02`), and the unified Web/Android student API contract (`P6-03`). `docs/implementation/BUILD_AND_TEST_STATUS_2026-12-10.md` and `docs/development-progress.md` map recorded evidence and remaining open gaps (`MAC-001` Windows check, `MAC-008` Android device re-test, `TD-020`/`TD-R17`) using `TD-019` status labels.
- Reason: Fulfill P6 end-to-end integration and acceptance evidence requirements without claiming unverified Windows or physical-device checks.
- Source: P6 acceptance verification on branch `feat/p6-e2e-acceptance-and-report`, 2026-12-10.
- Affected components: `backend/test/acceptance-p6.test.js`, `backend/package.json`, `.github/workflows/ci.yml`, `docs/implementation/BUILD_AND_TEST_STATUS_2026-12-10.md`, `docs/development-progress.md`, `docs/README.md`, `README.md`, `TESTING.md`, and `docs/change-log.md`.
- Implementation consequences: GitHub Actions CI runs 125 backend tests plus Web and Android builds on every PR to `main`.
- Documents updated: `docs/implementation/BUILD_AND_TEST_STATUS_2026-12-10.md`; `docs/development-progress.md`; `docs/README.md`; `README.md`; `TESTING.md`; `docs/change-log.md`.
- Checklist updated: not applicable; Requirements Baseline 0.1 and MVP Specification v0.3 remain unchanged.

### CHG-010 · 2026-12-09 · Add Android debug build to CI and align root guides with P3/P4
- Changed information: Added an `android-build` job (`./gradlew assembleDebug --no-daemon` on JDK 17) to `.github/workflows/ci.yml` and updated root project guides to match the merged P3/P4 feature set, seven demo accounts, and 122-test verification status.
- Previous value: GitHub Actions CI ran only backend tests and the web production build; root guides (`README.md`, `HOW-TO-USE.md`, `TESTING.md`, `SETUP-WINDOWS.md`, `TROUBLESHOOTING.md`) still described the first slice with five demo accounts, no admin/instructor screens, and earlier 28-unit / 19-integration test counts.
- New value: GitHub Actions CI now verifies backend tests (122), web production build, and Android debug APK build on every push/PR to `main`. Root guides accurately document all seven fictional demo accounts, Admin (P3), Office Reviewer, Instructor (P4 demo boundary), and Student (Web + Android) capabilities, current test commands/totals, and still-open boundaries (`IR-003`, Windows teammate verification, physical-device P4 Android re-test, and publication/licensing checks).
- Reason: Ensure automated CI catches Android compilation regressions and keep onboarding/testing documentation synchronized with the actual codebase (Definition of Done item 8).
- Source: Post-P4 CI hardening and documentation sync on branch `chore/ci-android-and-docs-sync`, 2026-12-09.
- Affected components: `.github/workflows/ci.yml`, `README.md`, `HOW-TO-USE.md`, `TESTING.md`, `SETUP-WINDOWS.md`, `TROUBLESHOOTING.md`, and `docs/change-log.md`.
- Implementation consequences: Every PR into `main` now runs three CI jobs (Backend Tests, Web Production Build, Android Debug Build). Historical first-slice status reports in `docs/implementation/` remain preserved unchanged as archival records.
- Documents updated: `README.md`; `HOW-TO-USE.md`; `TESTING.md`; `SETUP-WINDOWS.md`; `TROUBLESHOOTING.md`; `docs/change-log.md`.
- Checklist updated: not applicable; Requirements Baseline 0.1 and owner-approved MVP Specification v0.3 remain unchanged.

### CHG-009 · 2026-12-09 · Align Android student app and demo password reset with P4 accounts
- Changed information: Updated the Android student client (`MainActivity.java`) to render P3/P4 requirement metadata and expanded `DEMO_ACCOUNT_USERNAMES` in `backend/src/demo-password-reset.js` to include `instructor-a` and `instructor-b`.
- Previous value: `MainActivity.java` displayed only requirement name, mandatory/optional flag, status, and remark, and `db:reset-demo-passwords` supported only the original five demo accounts.
- New value: `MainActivity.java` displays `requirementCode`, Office vs. Instructor responsibility (`responsibilityType` and `responsibleParty`), `instructions`, and `remark`, and updates the non-student role error message to reference administrators, office reviewers, and instructors. `DEMO_ACCOUNT_USERNAMES` now includes all seven fictional demo accounts (`admin`, `instructor-a`, `instructor-b`, `reviewer-a`, `reviewer-b`, `student-a`, `student-b`). Verified with `npm test` (37/37 passed) and `./gradlew assembleDebug` (`BUILD SUCCESSFUL`).
- Reason: Ensure the Android student client accurately distinguishes office and instructor clearance items introduced in P3/P4 and allow `npm run db:reset-demo-passwords` to manage all seeded local demo accounts consistently.
- Source: Post-P4 client and local tooling alignment on branch `feat/p4-android-and-demo-reset`, 2026-12-09.
- Affected components: `android/app/src/main/java/com/samplecollege/cdcms/MainActivity.java`, `backend/src/demo-password-reset.js`, `backend/test/demo-password-reset.test.js`, `docs/development-progress.md`, and `docs/change-log.md`.
- Implementation consequences: Installing the updated debug APK on a physical Android device or emulator requires rebuilding/installing `android/app/build/outputs/apk/debug/app-debug.apk`. Running `npm run db:reset-demo-passwords` requires all seven demo accounts to exist in the local `_dev` database.
- Documents updated: `docs/development-progress.md`; `docs/change-log.md`.
- Checklist updated: not applicable; Requirements Baseline 0.1 and owner-approved MVP Specification v0.3 remain unchanged.

### CHG-008 · 2026-12-09 · Implement P4 Instructor Processing and record P3/P4 verification
- Changed information: Implemented the P4 Instructor Processing increment (schema, API, admin assignment configuration, combined student completion, seed fixtures, web portal, CI, and integration tests) while preserving all TD-R09 office snapshot invariants.
- Previous value: Instructor clearance processing was not implemented; only office-based clearance records were assigned, reviewed, and included in student completion.
- New value: Added parallel instructor persistence (`instructor_student_assignments`, `instructor_clearance_records` with assignment-time snapshots, and append-only `instructor_processing_history_events` with immutability triggers); distinct `/api/instructor/*` review and decision endpoints scoped to `Instructor / Faculty Member` and the assigned instructor; `/api/admin/instructor-assignments` audited CRUD; unified student completion across office and instructor items; fictional demo accounts `instructor-a` and `instructor-b` in `seed.js`; React/Vite `InstructorDashboard` and Admin `AdminInstructorAssignmentsCard`; and CI execution of `npm run test:instructor`. Local verification on 2026-12-09 passed 122/122 backend tests (37 unit, 2 fresh/legacy TD-R09, 40 broken/matrix TD-R09, 37 core integration, 2 P3 admin, 4 P4 instructor) plus a clean Vite production build.
- Reason: Satisfy MVP P4 instructor review and decision requirements (`IR-001`, `IR-002`, `IR-004`, `TS-07`, `TS-08`, `TS-11`, `AUTH-07`) without mutating `clearance_requirement_records` or introducing unapproved SIS/subject/enrollment tables.
- Source: MVP Specification v0.3; P4 instructor processing branch `feat/p4-instructor-processing`, 2026-12-09.
- Affected components: `backend/src/schema.sql`, `backend/src/instructor-routes.js`, `backend/src/assignment-service.js`, `backend/src/admin-service.js`, `backend/src/admin-routes.js`, `backend/src/app.js`, `backend/src/seed.js`, `backend/package.json`, `backend/test/instructor-p4.test.js`, `web/src/InstructorDashboard.jsx`, `web/src/AdminInstructorAssignmentsCard.jsx`, `web/src/AdminDashboard.jsx`, `web/src/App.jsx`, `.github/workflows/ci.yml`, and progress documentation.
- Implementation consequences: Instructor responsibility uses the lightweight admin-configured `instructor_student_assignments` demo boundary; formal institutional subject/enrollment/section ownership (`IR-003`) and retroactive reopen/revoke workflows remain out of scope. Local `_dev` reseeding is required to provision `instructor-a` and `instructor-b` for manual browser testing.
- Documents updated: `docs/development-progress.md`; `docs/change-log.md`.
- Checklist updated: not applicable; Requirements Baseline 0.1 and owner-approved MVP Specification v0.3 remain unchanged.

### CHG-006 · 2026-11-09 · Implement TD-R09 assignment-time snapshots
- Changed information: Implementation of TD-R09 assignment-time snapshots across the database schema, schema runner, assignment service, API read/decision queries, and automated test suites.
- Previous value: The schema did not contain the TD-R09 snapshot fields, legacy backfill, or snapshot-based historical reads; assignment records relied on mutable configuration joins.
- New value: Added 7 request-level snapshots and 10 requirement-level snapshots; transactional schema upgrade and backfill with controlled partial/incomplete/unresolved legacy diagnostics; catalog-verified foreign keys and CHECK constraints; single-query assignment context; snapshot-based historical reads; and application-level snapshot immutability. This entry records the implementation scope and does not assert a final verification total; the December 4 verification is recorded in CHG-007.
- Reason: Satisfy TD-R09 requirements to preserve effective assignment context and office responsibility independently of mutable configuration without introducing unapproved versioning frameworks.
- Source: TD-R09 approved decision, 2026-11-09; `docs/planning/P2_Technical_Design_Package_v0.2.md`; owner-provided implementation handoff used as an execution input but not included in this repository.
- Affected components: `backend/src/schema.sql`, `backend/src/schema-runner.js`, `backend/src/safe-diagnostics.js`, `backend/src/migrate.js`, `backend/scripts/reset-test-database.js`, `backend/src/assignment-service.js`, `backend/src/app.js`, `backend/package.json`, test suites, and implementation status documentation.
- Implementation consequences: Pre-upgrade rows are backfilled from currently linked configuration and cannot reconstruct values changed prior to TD-R09. Instructor responsibility history (IR-003), office-staff membership valid-time history, retroactive correction/reassignment, and database-level immutability against privileged direct SQL remain out of scope. RH-003 remains open.
- Documents updated: `docs/change-log.md`; `docs/implementation/BUILD_AND_TEST_STATUS_2026-11-09.md`.
- Checklist updated: not applicable; Requirements Baseline 0.1 and owner-approved MVP Specification v0.3 remain unchanged.

### CHG-007 · 2026-12-04 · Close TD-R09 review corrections and record automated verification
- Changed information: TD-R09 implementation review corrections, verification status, and owner-run test evidence.
- Previous value: The TD-R09 status record described verification as pending and retained an obsolete 103-test total. Review identified gaps in strict diagnostic validation, the combined partial-snapshot rollback case, source-row rollback comparisons, catalog metadata comparisons, serialized use of checked-out PostgreSQL clients, foreign-key update/match-action validation, and sanitization of Pool connection-acquisition failures.
- New value: Diagnostic messages are restricted to approved formats and classifications; the combined applicability `(1,1,1)` plus NULL requirement-code partial snapshot case is covered; rollback verification compares affected source configuration rows; catalog comparison checks generated-column expressions and trigger definitions; checked-out `pg` client catalog/source reads execute sequentially; required foreign keys validate `ON UPDATE` and `MATCH` actions; and Pool connection-acquisition failures are sanitized. Owner-run aggregate verification on 2026-12-04 passed 116/116 tests with zero failures and zero skips: 37 unit, 2 fresh/legacy, 40 broken/matrix, and 37 integration tests across the five designated scratch/test databases.
- Reason: Close the outstanding independent-review findings, prevent silent integration-test skips or unsafe database targeting, and replace the obsolete test count with results from the corrected test sources.
- Source: TD-R09 review corrections; project-owner-provided Ubuntu test output dated 2026-12-04.
- Affected components: backend environment example and test scripts; diagnostic sanitization; schema/catalog comparison; migration rollback tests; integration tests; and implementation verification documentation.
- Implementation consequences: The five designated test databases remain disposable test targets. `backend/.env` was configured with scratch database URLs and development-database/migration access disabled during testing; reset permission was supplied only to the test command. The final aggregate command `ALLOW_TEST_DATABASE_RESET=YES npm run test:td-r09` executed all four suites in sequence. The two `P0001` log messages in integration output arose during FS-15 fault-injection tests whose rollback assertions passed. No baseline or MVP requirement was amended, and TD-R09 does not imply completion of the full MVP.
- Documents updated: `docs/change-log.md`; `docs/implementation/BUILD_AND_TEST_STATUS_2026-11-09.md`.
- Checklist updated: not applicable; Requirements Baseline 0.1 and owner-approved MVP Specification v0.3 remain unchanged.

### CHG-005 · 2026-11-09 · Establish assignment-time snapshots for historical clearance context
- Changed information: TD-R09 in `docs/decisions.md`; the TD-R09 technical design, field groups, and acceptance tests in `docs/planning/P2_Technical_Design_Package_v0.2.md`.
- Previous value: `TD-R09 | How template-versus-record separation preserves history (copy the template into each record at assignment, version the templates, or another method). | OPEN | UNKNOWN | UNDECIDED | SRC-01 §8; SRC-04 rule 6 | 2026-11-04 | Chosen at database design. Must satisfy RH-001 to RH-003.` P2 recommended a hybrid of immutable/versioned configuration and assignment-time snapshots, with owner approval not yet recorded.
- New value: The project owner approved assignment-time snapshots of effective configuration and responsibility values on student-specific clearance records, while retaining stable source references. Processing history remains separate and append-only. Full configuration versioning and a separate assignment-history table are not selected. The current responsibility scope is office-based; instructor responsibility remains conditional under IR-003. No retroactive correction or reassignment feature is approved.
- Reason: Preserve the meaning and responsibility context of existing clearance records after mutable configuration changes, using the smallest approach that fits the existing assignment workflow and avoids an unnecessary version-lifecycle framework.
- Source: SRC-01 §8; SRC-04 rule 6; project owner approval, 2026-11-09.
- Affected components: technical decision records, request/requirement data model, assignment service, historical staff/student read queries, decision validation, schema setup and tests.
- Implementation consequences: Define and implement request-level snapshots for template, academic-period and student-program context; requirement-level snapshots for requirement identity/display, mandatory treatment, rejection-remark policy, applicable-program context and responsible office identity/display; retain the existing source references and processing-history events. Historical reads must use the snapshots rather than mutable active configuration joins. New assignments must capture current effective values in the assignment transaction. Existing records can only be backfilled from the configuration currently linked to them; prior values that were changed before the backfill cannot be reconstructed. The current schema has no requirement description/instructions field, so none is added by this decision. Do not add instructor snapshot fields until IR-003 is resolved. Keep configuration records referenced by historical records; deactivation excludes them from future assignment without hiding past records. Do not add a retroactive correction/reassignment operation. `backend/src/migrate.js` currently reapplies the guarded development `schema.sql`; this is not a versioned migration framework, and TD-R11 tool selection remains separate. Implementation and HIST test results are not yet verified by this documentation change.
- Documents updated: `docs/decisions.md`; `docs/planning/P2_Technical_Design_Package_v0.2.md`; `docs/change-log.md`.
- Checklist updated: not applicable; Requirements Baseline 0.1 and owner-approved MVP Specification v0.3 remain unchanged.

### CHG-004 · 2026-11-09 · Establish server-managed sessions for the academic MVP
- Changed information: TD-R01 in `docs/decisions.md`; P2 technical design package status and authentication section; documentation index.
- Previous value: TD-R01 was listed as OPEN / UNKNOWN / UNDECIDED, asking whether the web and Android clients should use sessions or tokens.
- New value: The project owner approved opaque, server-managed sessions for the academic MVP. The backend issues random session tokens, stores only their SHA-256 digests, validates session expiry and account activity, checks current authorization on protected requests, and invalidates sessions on logout. Argon2id remains governed separately by TD-006.
- Reason: Retain the approach already used by the working pilot, avoid unnecessary authentication migration, and prioritize a usable end-to-end MVP over additional infrastructure.
- Source: Project owner approval, 2026-11-09; SRC-01 §9.
- Affected components: backend authentication, web and Android session use, functional verification, and project documentation.
- Implementation consequences: Keep the existing session approach. Verify the essential sign-in, authenticated-request, logout, expiry, account-activity, authorization, browser and Android flows. Fix only demonstrated problems that prevent the approved MVP workflow from working. Do not introduce JWT migration, token-refresh infrastructure, another authentication framework, or optional hardening by default. The approval does not mark unrun tests as passed.
- Documents updated: `docs/decisions.md`; `docs/planning/P2_Technical_Design_Package_v0.2.md`; `docs/implementation/BUILD_AND_TEST_STATUS_2026-11-09.md`; `docs/development-progress.md`; `docs/README.md`; `docs/change-log.md`.
- Checklist updated: not applicable; Requirements Baseline 0.1 and owner-approved MVP v0.3 remain unchanged. Functional verification remains separate.

### CHG-003 · 2026-11-08 · Choose a simple password for fictional local demo accounts
- Changed information: local demo account credential convention and its supporting documentation; no baseline requirement or institutional policy changed.
- Previous value: the example configuration used the earlier documented demo password, and the reset utility required at least 12 characters.
- New value: the owner selected `test123` as the shared public password for the five fictional local demo accounts; the example configuration uses it, and the guarded reset utility accepts it with a seven-character minimum.
- Reason: make local classroom demonstrations and testing easier for classmates.
- Source: SRC-20.
- Affected components: demo seed configuration, guarded password-reset utility, setup guides, and decision records.
- Implementation consequences: fresh local demo accounts use `test123`; existing accounts keep their current passwords until the guarded local reset is deliberately run. Loopback, development-mode, `_dev` database, and LAN-disabled safeguards remain in place. This value is not for real accounts or hosted/production use.
- Documents updated: `backend/.env.example`; `backend/src/demo-password-reset.js`; `backend/test/demo-password-reset.test.js`; root and component READMEs; `SETUP-WINDOWS.md`; `HOW-TO-USE.md`; `TESTING.md`; `TROUBLESHOOTING.md`; `docs/decisions.md`; `docs/requirements/00-sources.md`; `docs/implementation/First-Slice_Technical_Contract_Draft_0.3.md`.
- Checklist updated: not applicable; Requirements Baseline 0.1 is not amended.


### CHG-002 · 2026-11-05 · Protect original clearance forms and interview records from public publication
- Changed information: Step 0 in `docs/requirements/form-integration-checklist.md`.
- Previous value: `Add the form to [00-sources.md](00-sources.md) (change SRC-FORM from "NOT YET AVAILABLE" to available, with date and who provided it). Keep a copy of the form with the project records, with any real student data removed.`
- New value: `Add the form to [00-sources.md](00-sources.md) (change SRC-FORM from "NOT YET AVAILABLE" to available, with date and who provided it). Keep the original form and raw interview records only in an institution-approved restricted location outside the public repository. Do not commit original forms, raw interview notes, or real student data to the repository, even temporarily. Record and publish only the minimum sanitized institutional facts needed for the requirements baseline, and only when their publication is authorized by the institution. If a redacted copy is needed for internal analysis, keep it in the approved restricted location unless the institution explicitly authorizes publication.`
- Reason: The final repository is intended to be public. Original institutional forms and raw interview records may contain confidential institutional or personal information and must not enter the public repository or its history. This change protects source materials while allowing only minimum, sanitized, authorized facts to be reflected in the requirements baseline.
- Source: SRC-06 (owner-reported public repository requirement); SRC-14 (owner approval to apply this change); SRC-FORM and SRC-INST when received; applicable institutional publication/privacy policy when supplied.
- Affected components: requirements documentation, institutional source handling, publication safety.
- Implementation consequences: store original forms and raw interview records only in an institution-approved restricted location; inform the team where approved restricted source materials are stored; publish only authorized sanitized facts. If no approved restricted location exists, do not receive/store source records in the project repository; resolve handling with the institution before processing them.
- Documents updated: `docs/requirements/form-integration-checklist.md`; `docs/change-log.md`.
- Checklist updated: yes — Step 0 wording changed; status remains `[ ]` because the actual form has not been received and processed.

### CHG-001 · 2026-11-05 · Approve repository foundation decisions and clarify source traceability
- Changed information:
  - `docs/decisions.md`: add owner-established decisions TD-012 through TD-021; remove superseded recommendation TD-R05; add provisional recommendations TD-R12 and TD-R16; add open decisions TD-R13, TD-R14, TD-R15, and TD-R17; add the TD/TD-R identifier-prefix convention; and update the decision-basis wording for `RECOMMENDED`.
  - `docs/requirements/README.md`: generalize the `RECOMMENDED` definition from Claude-only wording to AI-assistant advice, while preserving that recommendations are not decisions.
  - `docs/requirements/00-sources.md`: add SRC-06 through SRC-19 and clarify the location/status limitation for SRC-01 without changing its availability value.
  - `docs/change-log.md`: record this change and CHG-002.
- Previous value:
  - TD-R05: `Repository layout: a single repository holding backend, web, Android and docs folders.` Basis: `RECOMMENDED`; Info status: `PROVISIONAL`; Class: `UNDECIDED`; Source: `SRC-05`; Updated: `2026-11-04`; Notes: `Not created yet.`
  - `docs/decisions.md` decision-basis definition: `ESTABLISHED (owner specified) · SUGGESTED (brief proposed it as a starting point) · RECOMMENDED (Claude proposed it) · OPEN (not decided).`
  - `docs/requirements/README.md` §4 definition: `RECOMMENDED | Proposed by Claude. Not a decision.`
  - `docs/requirements/README.md` §2 note: `Anything proposed by Claude (SRC-05) is at most PROVISIONAL.`
  - SRC-01 source-register row: `| SRC-01 | Project brief: "College Digital Clearance Management System" | Project owner | 2026-11-03 | Authoritative for project goals, system requirements and technology choices. **Not** authoritative for institutional facts: the offices, programs, subjects and sections it names are examples. | Available |`
  - No TD-012 through TD-021, TD-R12, TD-R13, TD-R14, TD-R15, TD-R16, or TD-R17 rows existed in Requirements Baseline 0.1.
- New value:
  - TD-012 through TD-021 are added as owner-established decisions exactly as recorded in `docs/decisions.md`, with approval date `2026-11-05` and source SRC-14, except TD-015 which cites SRC-06 and SRC-14.
  - Exact owner-established decision texts:
    - TD-012: Use one Git repository for the backend, staff/admin web application, student Android application, and project documentation.
    - TD-013: Use top-level `android/`, `backend/`, `web/`, and `docs/` folders; preserve the baseline paths and relative links.
    - TD-014: Keep `backend/` and `web/` as independent npm projects without npm workspaces initially; Android remains a separate Gradle project.
    - TD-015: The GitHub repository must be public so the instructor can review progress, as reported by the owner; public release is subject to TD-020.
    - TD-016: Use feature branches and pull requests for changes to `main`; another team member reviews before merge.
    - TD-017: Include `.gitignore` and `.gitattributes` from the first repository commit; review their contents before creation.
    - TD-018: Declare the supported Node.js major range in each npm project's `engines.node`; record the exact tested development version in `.nvmrc` and change it through a logged maintenance decision.
    - TD-019: Track work in `docs/development-progress.md` with `Suggested`, `In Progress`, `Implemented`, `Verified`, and `Blocked`; `Verified` requires recorded evidence.
    - TD-020: Complete and record a publication-safety review of current repository contents and full reachable Git history before public release.
    - TD-021: Use `docs/README.md` as the overall documentation index while preserving `docs/requirements/README.md` as the modular-baseline index.
  - TD-R05 is removed; its identifier is never reused. The approved repository strategy and folder layout are represented separately by TD-012 and TD-013.
  - TD-R12 and TD-R16 are added as `RECOMMENDED / PROVISIONAL / UNDECIDED`, not as owner-approved decisions. Their exact decision texts are:
    - TD-R12: `Use Node.js 26.13.0 as the current working candidate for compatibility evaluation; do not treat it as the selected project standard until Argon2, Vite, Express, and cross-machine checks are complete.`
    - TD-R16: `After public release, configure a main branch ruleset requiring pull requests, one approval from a different team member with write permission (preferably also requiring approval from someone other than the last pusher), blocking force pushes and deletion, and limiting/documenting bypass permissions.`
  - TD-R13, TD-R14, TD-R15, and TD-R17 are added as `OPEN / UNKNOWN / UNDECIDED`. Their exact open questions are:
    - TD-R13: `Which Node.js version manager and operating mode do the two Windows developers use, and does each configuration resolve the agreed project version file correctly?`
    - TD-R14: `What Android applicationId should the student app use?`
    - TD-R15: `Who should own the GitHub repository: a personal account or a GitHub organization, and who will administer it and maintain access if a member leaves?`
    - TD-R17: `What school/college publication, intellectual-property, ownership, licensing, attribution, or submission rules affect the public repository?`
  - The decision-basis definition becomes `RECOMMENDED (an AI assistant proposed it as advice; not a decision)` in `docs/decisions.md` and `Proposed by an AI assistant as advice. Not a decision.` in `docs/requirements/README.md` §4. The assistant/source provenance remains recorded in source fields and the source register.
  - The §2 provisionality note becomes `Anything proposed by an AI assistant (including items documented in SRC-05 and SRC-07) is at most PROVISIONAL until the project owner or college accepts it.`
  - The following identifier convention is added: `The TD and TD-R prefixes preserve the identifiers originally assigned to technical decisions and recommendations; the prefix does not determine the row's current section or decision basis. Section placement and the Decision basis field determine its current status. IDs are never reused or renumbered.`
  - SRC-06 through SRC-19 are added with the exact source descriptions, authority limits, dates, and availability statements recorded in `docs/requirements/00-sources.md`. SRC-14 records only the approval scope stated in that row.
  - SRC-01 remains `Available`; the source-register note now states that the original file was not included in the supplied 18-file archive and its storage location was not supplied in the reviewed materials.
- Reason: establish a traceable repository and documentation foundation for the baseline and MVP planning without deciding institutional requirements or untested technical details; record the owner-reported public-repository requirement; require a publication-safety review; preserve unresolved compatibility, ownership, naming, and licensing questions; and distinguish owner decisions from AI recommendations.
- Source: SRC-06 (owner report of instructor direction); SRC-07 and SRC-08 (non-authoritative planning/review inputs); SRC-09 through SRC-12 and SRC-15 through SRC-19 (technical documentation sources); SRC-13 (owner-reported Ubuntu environment observations); SRC-14 (owner approval on 2026-11-05).
- Affected components: technical decisions, repository structure, team collaboration, development environment policy, requirements documentation, source traceability, and publication preparation.
- Implementation consequences: repository initialization, folder creation, `.gitignore`, `.gitattributes`, `docs/README.md`, `docs/development-progress.md`, GitHub rulesets, and the publication-safety checklist remain separate tasks. TD-R12 through TD-R17 remain unresolved or provisional as indicated. No database schema, API contract, or application code is created or finalized by this change.
- Documents updated: `docs/decisions.md`; `docs/requirements/README.md`; `docs/requirements/00-sources.md`; `docs/change-log.md`.
- Checklist updated: no — CHG-001 does not change the form-integration checklist; CHG-002 records that separate change.

### CHG-000 · 2026-11-04 · Initial requirements baseline created
- Changed information: all entries in `docs/requirements/*` and `docs/decisions.md` (new).
- Previous value: none (new).
- New value: baseline 0.1. Institutional information is UNKNOWN or PROVISIONAL. Project-owner requirements and technical decisions are CONFIRMED in the sense defined in `requirements/README.md` §2.
- Reason: establish an editable baseline before the actual clearance form is available.
- Source: SRC-01, SRC-02, SRC-03, SRC-04, SRC-05.
- Affected components: documentation only. No database schema and no application code exist or were changed.
- Implementation consequences: none yet.
- Documents updated: all files in this baseline.
- Checklist updated: not applicable (`docs/development-progress.md` does not exist yet).

## 2026-11-08 — First-slice owner-machine verification and documentation reconciliation

- Recorded owner-provided results: backend unit tests 17/17, PostgreSQL integration tests 19/19 against `cdcms_test`, and successful Vite production build.
- Recorded owner-reported production preview/reviewer flows and Android reviewer-to-student status refresh with evidence limitations.
- Updated root and component READMEs for current lockfiles, Gradle Wrapper, Vite preview CORS origin, and physical-phone ADB reverse workflow.
- Added middleware tests for quoted, unquoted, and malformed session cookies; retained the private cookie parser.
- Preserved the 2026-11-07 build-container status as historical and carried forward five open review findings.
- Added project package manifest/checksums; excluded generated Android `.cache` from the cleaned source package.

## 2026-11-08 — Package revision 2: publication-safety and contract reconciliation

- Removed Eclipse/Buildship/Java-language-server metadata from the Android tree after review identified a private local home-directory path in Buildship preferences.
- Added root `.gitignore` patterns for `.project`, `.classpath`, `.settings/`, and `bin/` across the repository.
- Removed the Android sign-in error diagnostic that displayed the saved-cookie count.
- Clarified that Android stores/attaches cookies explicitly per request through `CookieManager`; the cause of the earlier quoted-cookie observation and the source of successful sign-in remain unproven.
- Added the implemented staff review-item detail route to the first-slice technical contract, while preserving the 404/403 disclosure difference as an open policy decision.
- Added sanitized owner-supplied integration test output and regenerated SHA-256 inventory.
- Fresh `npm ci` attempts in the package-preparation environment timed out; clean installs remain outstanding on the owner's machine.
