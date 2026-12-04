# Authentication and Session Verification

**Date:** 2026-11-09<br>
**Decision:** TD-R01 — opaque, server-managed sessions for the academic MVP<br>
**Verification scope:** Existing backend, web and Android session behavior<br>
**Result:** Core session tests passed; some acceptance checks remain partial or unverified.

## 1. Summary

The project owner approved opaque, server-managed sessions for the academic
MVP. The existing implementation was retained; no authentication framework,
JWT flow, token-refresh mechanism, or persistent Android cookie storage was
added.

Owner-run test results on 2026-11-09:

| Test suite | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Backend unit tests (`npm test`) | 28 | 0 | 0 |
| PostgreSQL integration tests (`npm run test:integration`) | 22 | 0 | 0 |
| **Total test executions** | **50** | **0** | **0** |

The integration suite used the dedicated `cdcms_test` database. Before
running, the database was verified as owned by `cdcms_app`, accessed as
`cdcms_app`, and listening on loopback `127.0.0.1`. The integration suite
resets only that test database's public schema. The development database
`cdcms_dev` was not the integration target.

Two `P0001` error messages appeared during intentional fault-injection
tests. Both corresponding history/status rollback tests passed.

## 2. Focused session test results

Three integration tests were added to `backend/test/integration.test.js`:

| Test | Result | Evidence |
|---|---|---|
| AUTH-04 — expired session | PASS | Expired the student's stored session and verified that `/api/me` returned HTTP 401. |
| AUTH-05 — logout and replay | PASS | Verified logout returned success, cleared the cookie with `Max-Age=0`, and rejected replay of the old cookie with HTTP 401. |
| AUTH-06 — inactive account | PASS | Deactivated the account while its session existed and verified that `/api/me` returned HTTP 401. |

These tests use the disposable PostgreSQL integration database. No
authentication implementation code was changed for these tests.

## 3. AUTH acceptance-check status

| ID | Status | Evidence and limitation |
|---|---|---|
| AUTH-01 — correct credentials | PARTIALLY VERIFIED | Existing FS-01 integration test confirms successful login and that the password hash is not returned. The full response/session contract is not independently asserted field by field. |
| AUTH-02 — unknown username vs wrong password | PARTIALLY VERIFIED | Existing unit test confirms an unknown username executes dummy Argon2 verification. The code uses a generic invalid-credentials error, but a dedicated comparison test for unknown and incorrect-password responses was not run. |
| AUTH-03 — session persistence and digest storage | IMPLEMENTATION REVIEWED; TEST GAP | Code inspection confirms a random 32-byte token is generated and its SHA-256 digest is stored. Unit tests verify digest use during session lookup. A dedicated integration assertion that the raw token is absent from the database was not run. |
| AUTH-04 — expiry | PASS | New integration test verifies an expired cookie cannot access `/api/me`. |
| AUTH-05 — logout | PASS | New integration test verifies server-side invalidation, cookie clearing, and rejection of the old cookie. |
| AUTH-06 — inactive account | PASS | New integration test verifies an inactive account cannot use an existing session. |
| AUTH-07 — role/assignment change | PARTIALLY VERIFIED | Existing FS-06 covers wrong role and FS-17 covers an inactive office assignment. A separate test of every possible role/assignment change was not run. |
| AUTH-08 — browser session | PARTIALLY VERIFIED | `web/src/api.js` uses `credentials: 'include'`. Earlier browser sign-in and staff workflow checks were reported on 2026-11-08. No new interactive browser test was performed on 2026-11-09. |
| AUTH-09 — Android restart/expiry | PARTIALLY VERIFIED | Earlier physical-phone sign-in and sample-record viewing were reported on 2026-11-08. Code inspection shows an in-memory `CookieManager` and a sign-in screen on startup. A full process restart returns the app to sign-in; device restart/expiry behavior was not manually tested. |
| AUTH-10 — expired-session cleanup | IMPLEMENTATION REVIEWED; NOT SEPARATELY TESTED | `loginUser` calls `purgeExpiredSessions` before login, and authenticated requests independently reject expired sessions. A dedicated test of cleanup counts/frequency was not run. |

## 4. Known MVP behavior and limitations

- Android stores its session cookie in the in-memory `CookieManager`.
- After a full app process restart, the student returns to the sign-in screen
  and signs in again.
- The existing server-side session may remain until its expiry; expired
  sessions are purged during a subsequent login.
- The current default session lifetime is eight hours. This remains a pilot
  setting, not an institutional policy.
- The current checks are functional verification for an academic
  demonstration. They are not a production security certification.

These limitations do not require new infrastructure for the current MVP.
Persistent Android sessions and additional authentication features remain
out of scope unless an approved MVP workflow demonstrates a real need.

## 5. Conclusion

TD-R01 is owner-established. The existing server-managed session approach
remains selected for the academic MVP.

The backend unit and PostgreSQL integration suites passed on 2026-11-09.
AUTH-04, AUTH-05 and AUTH-06 have dedicated passing integration tests.
Other acceptance checks retain the qualifications shown above.

No JWT migration, new authentication framework, token-refresh flow, or
persistent Android cookie storage was introduced. The Requirements
Baseline 0.1 and owner-approved MVP Specification v0.3 were not amended.

**Evidence source:** Owner-provided terminal output from the 2026-11-09
Ubuntu test runs and read-only inspection of the checked-in implementation.

## 6. TD-R09 Historical Clearance Snapshots Verification

**Decision:** TD-R09 — Assignment-time snapshots for clearance requests and requirement records
**Verification scope:** Database schema upgrade, backfill, assignment service, API read/decision queries, snapshot immutability, and 5 dedicated test databases
**Status:** Owner-run automated verification completed on 2026-12-04. The final aggregate run passed 116 tests in total, with zero failures and zero skips, across the five designated TD-R09 scratch/test databases. This verifies the tested implementation paths; it is not institutional acceptance, a production-readiness assessment, or a security certification.

### 6.1 Test Execution Summary

| Test suite / command | Target | Total | Passed | Failed | Skipped | Purpose |
|---|---|---:|---:|---:|---:|---|
| Backend unit tests (`npm test`) | No database | 37 | 37 | 0 | 0 | Domain, authentication, database safety, demo-password reset, safe diagnostics, and catalog-comparator tests |
| TD-R09 Fresh & Legacy (`npm run test:td-r09:fresh-legacy`) | `cdcms_td_r09_fresh_test`; `cdcms_td_r09_legacy_test` | 2 | 2 | 0 | 0 | Fresh schema creation, repeatable constraints, authentic legacy upgrade/backfill, history preservation, and fresh-versus-upgraded catalog comparison |
| TD-R09 Broken & Matrix (`npm run test:td-r09:broken-matrix`) | `cdcms_td_r09_broken_test`; `cdcms_td_r09_matrix_test` | 40 | 40 | 0 | 0 | Broken legacy fixture, controlled migration failures, partial/incomplete snapshot matrix, rollback, foreign-key definition validation, and CHECK constraint-validation cases |
| Integration & Regressions (`npm run test:integration`) | `cdcms_td_r09_integration_test` | 37 | 37 | 0 | 0 | API workflows, assignment behavior, historical reads, snapshot immutability, duplicate assignment, configuration changes, and diagnostic confidentiality |
| **Total** | **All five designated databases** | **116** | **116** | **0** | **0** | **Final aggregate execution: `ALLOW_TEST_DATABASE_RESET=YES npm run test:td-r09` ran all four suites in sequence.** |

The owner supplied terminal output for the final aggregate command on 2026-12-04. It executed the backend unit, fresh/legacy, broken/matrix, and integration suites in sequence. The final run completed without the earlier `pg` overlapping-query deprecation warning. The integration output contained two `P0001` log messages during the FS-15 fault-injection rollback tests, and both corresponding tests passed.

Before database tests, the owner audited and configured `backend/.env` so `DATABASE_URL` targeted `cdcms_td_r09_fresh_test`, `TEST_DATABASE_URL` targeted `cdcms_td_r09_integration_test`, `ALLOW_DEV_DATABASE=NO`, and `ALLOW_DEV_MIGRATIONS=NO`. `ALLOW_TEST_DATABASE_RESET=YES` was supplied only to the individual database-test commands. The test suites reported the expected remaining targets in their output. `cdcms_dev` was not configured as a test target.

### 6.2 Migration, Rollback, and Catalog Verification

- Fresh schema creation and repeated schema application passed against `cdcms_td_r09_fresh_test`.
- The authentic legacy fixture upgraded and backfilled successfully against `cdcms_td_r09_legacy_test`; the test reported history preservation and fresh-versus-upgraded catalog equivalence.
- The one-foreign-key-removed legacy fixture failed safely and its rollback test passed against `cdcms_td_r09_broken_test`.
- The broken/matrix suite passed all 40 tests across `cdcms_td_r09_broken_test` and `cdcms_td_r09_matrix_test`, including the combined partial record where applicability snapshot values are `(1,1,1)` while `requirement_code_snapshot` is NULL and the other required snapshot fields are populated. The migration aborted before backfill and the rollback assertions passed.
- The suite also passed cases for wrong same-named constraints, non-CHECK constraints, required CHECK constraints created `NOT VALID`, and same-named foreign keys with incorrect `ON UPDATE CASCADE` or `MATCH FULL` actions.

### 6.3 Pre-Upgrade Backfill Limitation

Pre-upgrade rows were backfilled from their currently linked configuration at the time of schema application. This process cannot reconstruct historical values that were renamed or modified prior to the TD-R09 backfill. Exact historical recovery for changes made before the backfill is not claimed.

### 6.4 Preserved Capabilities Supported by Test Output and Source Review

- Requirement identity, code, and display name captured and preserved.
- Mandatory status and rejection-remark policy preserved independently of template edits.
- Template name/code and academic-period label/code context preserved independently of subsequent renames.
- Student program and applicable-program display context preserved.
- Responsible office ID and display name preserved through historical reads even after office deactivation.
- Historical staff and student display reads remain functional after configuration deactivation.
- Schema reapplication is idempotent and preserves existing snapshot values.
- Duplicate assignment leaves all 17 snapshot fields and existing request/requirement records unchanged, including legitimate NULL applicability snapshots.
- A later assignment captures the updated requirement definition reference, code, and name while the historical assignment retains its original snapshots.
- Diagnostic confidentiality is exercised using a real constraint failure, connection failure, and Pool connection-acquisition failure; the sanitizer's allowlisted diagnostic behavior is also covered by unit tests.

### 6.5 Explicit Out-of-Scope Items and Boundaries

- **Instructor responsibility history:** Not implemented; IR-003 remains unresolved pending separate institutional policy decision.
- **Office staff membership valid-time history:** Not implemented; current active office-staff assignment governs reviewer authorization.
- **Retroactive correction/reassignment:** No retroactive correction or reassignment operations were introduced.
- **Database-level immutability:** Application-level immutability is implemented; direct privileged SQL updates are not prevented.
- **Broader history requirements:** RH-003 broader interpretation remains open. Acceptance of TD-R09 does not close broader historical requirements beyond office-level snapshots.
- **Pre-upgrade historical truth:** Values changed before backfill cannot be reconstructed from the current linked configuration.
- **Verification boundary:** Test success covers the automated paths listed above. It does not establish institutional policy approval, production security, Windows compatibility, or full MVP completion.

**Evidence source:** Owner-provided Ubuntu terminal output for `npm test`, `npm run test:td-r09:fresh-legacy`, `npm run test:td-r09:broken-matrix`, and `npm run test:integration`, dated 2026-12-04; review of the implementation and test changes. Database execution was performed by the project owner, not by this documentation reviewer.
