# Testing the project

This page separates automated checks already verified locally and in GitHub Actions CI from checks that still need to be run by the team. A result from Ubuntu or Linux CI does not prove that Windows setup works.

## Latest recorded results

| Check | Result | Where the evidence comes from |
|---|---|---|
| Backend unit tests (`npm test`) | 37 passed, 0 failed, 0 skipped | Verified locally on Ubuntu (2026-12-09) and in GitHub Actions CI. |
| TD-R09 fresh/legacy & broken/matrix suites | 42 passed, 0 failed, 0 skipped (2 fresh/legacy + 40 broken/matrix) | Verified locally via `npm run test:td-r09` and in GitHub Actions CI across dedicated scratch databases. |
| Core PostgreSQL integration tests (`npm run test:integration`) | 37 passed, 0 failed, 0 skipped | Verified locally and in GitHub Actions CI against `cdcms_td_r09_integration_test`. |
| P3 admin integration tests (`npm run test:admin`) | 2 passed, 0 failed, 0 skipped | Verified locally (2026-12-09) and in GitHub Actions CI. |
| P4 instructor integration tests (`npm run test:instructor`) | 4 passed, 0 failed, 0 skipped | Verified locally (2026-12-09) and in GitHub Actions CI. |
| P6 end-to-end acceptance tests (`npm run test:acceptance`) | 3 passed, 0 failed, 0 skipped | Verified locally (2026-12-10) and in GitHub Actions CI covering full lifecycle, `TS-10` seeded history, and Web/Android API contract. |
| Total automated backend tests | **125 passed, 0 failed, 0 skipped** | Combined total across `test:td-r09` (116) + `test:admin` (2) + `test:instructor` (4) + `test:acceptance` (3). |
| Web production build (`npm run build`) | Completed successfully | Verified locally (Vite 8) and in GitHub Actions CI. |
| Android debug build (`./gradlew assembleDebug`) | Completed successfully | Verified locally (Gradle 8.9, 2026-12-09) and configured in GitHub Actions CI. |
| Web sign-in (reviewer demo) | Working — owner-reported (earlier slice) | Both reviewer accounts signed in and displayed office-specific sample records; full P3/P4 manual walkthrough pending team recording. |
| Android student sign-in (physical phone) | Earlier first-slice sign-in working — P4 display re-test pending | Physical-phone sign-in was verified on the first slice; updated P4 Android metadata display and session restart/expiry behavior need device re-verification. |
| Windows setup | Not tested yet | A teammate still needs to follow [SETUP-WINDOWS.md](SETUP-WINDOWS.md) on a Windows machine. |

The latest MAC-001–MAC-011 verification report is in `docs/implementation/BUILD_AND_TEST_STATUS_2026-12-10.md`. Earlier archived status reports remain in `docs/implementation/BUILD_AND_TEST_STATUS_2026-11-08.md` and `docs/implementation/BUILD_AND_TEST_STATUS_2026-11-09.md`, and an earlier integration log is saved in `docs/evidence/POSTGRES_INTEGRATION_TEST_OUTPUT_2026-11-08_AFTER_PASSWORD_CHANGES.txt`.

## Run the backend unit tests

Open PowerShell (or a shell) in the `backend` folder and run:

```powershell
npm test
```

This runs the 37 unit tests covering domain completion/decision rules, authentication/cookie handling, database safety guards, demo password reset rules (7 demo accounts), error/diagnostic sanitization, and TD-R09 catalog comparison.

## Build the web portal

Open PowerShell in the `web` folder and run:

```powershell
npm run build
```

This checks that the Vite production bundle builds cleanly. It does not replace browser end-to-end testing.

## Build the Android debug APK

Open PowerShell in the `android` folder and run:

```powershell
.\gradlew.bat assembleDebug
```

On Linux/macOS, run `./gradlew assembleDebug`.

## PostgreSQL integration & TD-R09 test suites — read first

The integration and TD-R09 test suites drop and recreate the `public` schema in their designated scratch/test databases. **Never** point `TEST_DATABASE_URL` at `cdcms_dev` or any database containing real or valuable information.

### Prepare the disposable test databases (one time)

In pgAdmin, connect to your local PostgreSQL server and open the Query Tool for the `postgres` database. To run the core, P3 admin, and P4 instructor integration suites, create `cdcms_td_r09_integration_test`:

```sql
CREATE DATABASE cdcms_td_r09_integration_test OWNER cdcms_app;
```

To also run the full TD-R09 fresh/legacy/broken/matrix suite (`npm run test:td-r09`), create the four additional scratch databases:

```sql
CREATE DATABASE cdcms_td_r09_fresh_test OWNER cdcms_app;
CREATE DATABASE cdcms_td_r09_legacy_test OWNER cdcms_app;
CREATE DATABASE cdcms_td_r09_broken_test OWNER cdcms_app;
CREATE DATABASE cdcms_td_r09_matrix_test OWNER cdcms_app;
```

### Run the integration suites on Windows

Open PowerShell in the `backend` folder. The commands below read your existing local `DATABASE_URL` from `.env`, derive the loopback `cdcms_td_r09_integration_test` URL without printing your password, and run all automated backend suites:

```powershell
$databaseUrlLine = Get-Content .env |
    Where-Object { $_ -match '^DATABASE_URL=' } |
    Select-Object -First 1

if (-not $databaseUrlLine) {
    throw "DATABASE_URL was not found in backend/.env."
}

$sourceUrl = $databaseUrlLine.Substring('DATABASE_URL='.Length)
if ($sourceUrl -notmatch '^postgres(?:ql)?://cdcms_app:[^@]+@127\.0\.0\.1:\d+/cdcms_dev$') {
    throw "Expected DATABASE_URL to use cdcms_app on 127.0.0.1 with database cdcms_dev. Check backend/.env locally."
}

$env:TEST_DATABASE_URL = $sourceUrl -replace '/cdcms_dev$', '/cdcms_td_r09_integration_test'
$env:ALLOW_TEST_DATABASE_RESET = 'YES'

try {
    npm run test:td-r09
    npm run test:admin
    npm run test:instructor
    npm run test:acceptance
}
finally {
    Remove-Item Env:TEST_DATABASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:ALLOW_TEST_DATABASE_RESET -ErrorAction SilentlyContinue
    Remove-Variable databaseUrlLine, sourceUrl -ErrorAction SilentlyContinue
}
```

Each integration test validates that `TEST_DATABASE_URL` points to a loopback `_test` database and that `ALLOW_TEST_DATABASE_RESET=YES` is explicitly set. Do not paste your database URL or password into chat, GitHub, or a source file.

## Windows team check

The next useful check is for one teammate to:

1. Clone the public repository on a Windows computer.
2. Follow [SETUP-WINDOWS.md](SETUP-WINDOWS.md) from top to bottom.
3. Record whether `npm ci`, `npm run db:setup`, web portal sign-in (`admin`, `reviewer-a`, `instructor-a`, `student-a`), and (if applicable) Android build work.
4. Share error messages without passwords, tokens, `.env` contents, or personal machine details.

Do not mark Windows setup as passed until someone has actually completed and recorded it.
