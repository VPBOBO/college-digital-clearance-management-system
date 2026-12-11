# College Digital Clearance Management System

CDCMS is a school project that shows how a college clearance process could work online instead of passing around a paper form.

It is an active MVP prototype for a class project. It uses fictional **Sample College** data only.

## What you can try

- **Web portal (Admin, Office Reviewer, Instructor, Student):**
  - **System Administrators (P3):** manage user accounts, roles, offices, programs, academic periods, student profiles, requirement definitions, clearance templates, instructor-to-student assignments, clearance generation, and immutable audit logs.
  - **Office Reviewers:** view items assigned to their office, filter by status, flag deficiencies (`Pending` -> `Rejected`), resolve deficiencies (`Rejected` -> `Approved`) with post-approval locks, and inspect decision history.
  - **Instructors (P4 demo boundary):** view student items assigned directly to them, approve or flag deficiencies with configured remark rules, and inspect append-only decision history.
  - **Students:** view their own office and instructor clearance items, stamp badges, instructions, reviewer remarks, backend-calculated completion progress, and printable clearance slip.
- **Student Android app:** sign in with automatic local server detection (`127.0.0.1:3000` over ADB reverse or bare LAN IP normalization over Wi-Fi), inspect office/instructor clearance items and deficiency remarks, refresh live status, and use **Print / PDF** or **Share Slip**.
- **Backend and database:** Express + PostgreSQL API enforcing authentication, role/ownership authorization, TD-R09 assignment-time snapshots, immutable history/audit trails, and unified backend completion calculation.

The full project is not finished yet. Formal institutional policies, SIS/subject-enrollment instructor mapping (`IR-003`), Windows teammate verification, and final publication/licensing checks remain open. Final sign-off is explicitly outside the v0.3 MVP scope.

## Quick start (Linux / macOS local stack)

From the repository root, start the Backend (`:3000`) and Web UI (`:5173`), enable `adb reverse` for attached Android devices, and display your LAN IP for Wi-Fi phones:

    ./scripts/dev-up.sh

Verify all 4 role APIs, Web UI reachability, and attached Android devices in one command:

    ./scripts/smoke-test.sh

Switch or reset the local `cdcms_dev` demo database at any time (no server restart needed):

    cd backend && npm run db:reset-demo                   # Reset to fresh (0/17 Pending)
    cd backend && npm run db:demo-state -- deficiency     # 2 Approved, 1 Rejected, 14 Pending
    cd backend && npm run db:demo-state -- almost-done    # 16/17 Approved, 1 Pending

## Try the project

Most team members use Windows. Start with the [Windows setup guide](SETUP-WINDOWS.md).

Other useful guides:

- [How to use the demo](HOW-TO-USE.md)
- [Testing the project](TESTING.md)
- [Fixing common problems](TROUBLESHOOTING.md)
- [Project documentation](docs/README.md)

## Demo accounts

All fictional local demo accounts use the same password on a fresh seed:

**Password: `test123`**

| Username | Demo role |
|---|---|
| `admin` | System Administrator (Admin Portal) |
| `librarian` | Office Signatory / Reviewer (Library) |
| `inst-it301` | Course Instructor Signatory (IT 301) |
| `juan.delacruz` | Student (`2024-00123`, Web & Android) |

This password is public because these are practice accounts. It is only for a local demo on your own computer. Do not use it for personal accounts, real student accounts, a hosted server, or a production system. The backend is set to listen on your own computer by default; keep `ALLOW_LAN=NO` unless temporarily testing a phone on a trusted local Wi-Fi network.

When a new local database is seeded from the included `.env.example`, new demo accounts use `test123`. Running setup again does not change passwords for accounts that already exist. See [TROUBLESHOOTING.md](TROUBLESHOOTING.md) if existing demo accounts need to be reset.

## Project folders

    android/    Student Android app (Kotlin / Gradle)
    backend/    Express API, PostgreSQL migrations/seeds, demo state seeder, and backend tests
    scripts/    Local stack launcher (dev-up.sh) and 4-role health check (smoke-test.sh)
    web/        Web portal (Admin, Office Reviewer, Instructor, Student)
    docs/       Project requirements, plans, notes, and test records

## Tools and versions

The project owner's Ubuntu setup has been tested with Node.js 26.13.0, PostgreSQL 18.6, Gradle 8.9, and JDK 17/25 (GitHub Actions CI runs Node.js 24, PostgreSQL 18, and JDK 17). These are reported verification environments, not proof that Windows setup has been tested. The npm projects declare support for Node.js `>=22 <27`; the team has not yet completed the Windows checks or selected a final team-wide Node version.

## What has been tested

As of 2026-12-11, automated verification passes across **125/125 backend tests** (37 unit, 2 fresh/legacy TD-R09, 40 broken/matrix TD-R09, 37 core integration, 2 P3 admin, 4 P4 instructor, and 3 P6 end-to-end acceptance tests), the **Vite web production build**, and the **Android debug APK build** (`./gradlew assembleDebug`), with continuous verification running in GitHub Actions CI. End-to-end verification across Web, API, and the Android emulator (`Small_Phone`) passed for authentication, deficiency flag/recovery, Print/PDF and Share Slip, admin profile updates, and live Web-to-Android completion sync (`17/17`). Teammate verification of `SETUP-WINDOWS.md` remains open. See [TESTING.md](TESTING.md), [docs/implementation/BUILD_AND_TEST_STATUS_2026-12-10.md](docs/implementation/BUILD_AND_TEST_STATUS_2026-12-10.md), and [docs/development-progress.md](docs/development-progress.md) for details.

## GitHub repository

The project is public so the instructor can view progress:

[VPBOBO/college-digital-clearance-management-system](https://github.com/VPBOBO/college-digital-clearance-management-system)

The repository is owned by the project owner's personal GitHub account at present. The school publication, ownership, and licensing rules still need to be checked. No open-source license is included. The publication review so far is partial; see [the publication review note](docs/reviews/PUBLICATION_REVIEW_2026-11-08.md).

Please use fictional data only. Do not add real student records, original clearance forms, interview notes, passwords, database credentials, or private machine details to the public repository.
