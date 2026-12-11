# College Digital Clearance Management System (CDCMS)

CDCMS replaces paper-based college clearance forms with a centralized digital workflow across web and mobile. Students track their clearance progress in real time, office reviewers and course instructors sign off or flag deficiencies with remarks, and administrators manage templates, assignments, and audit trails.

Uses fictional **Sample College** demo data out of the box.

## Features

- **Web Portal (Admin, Office Reviewer, Instructor, Student):**
  - **System Administrators:** Manage user accounts, roles, offices, programs, academic periods, student profiles, requirement definitions, clearance templates, instructor-to-student assignments, clearance generation, and immutable audit logs.
  - **Office Reviewers:** Filter assigned office items by status, approve and stamp requirements, flag deficiencies (`Pending` -> `Rejected`) with remarks, resolve deficiencies (`Rejected` -> `Approved`) with post-approval locks, and view decision history.
  - **Instructors:** Review student clearance items assigned to their courses, approve or flag deficiencies under configured remark rules, and inspect append-only decision history.
  - **Students:** Track office and instructor clearance items, stamp indicators, instructions, reviewer remarks, overall completion progress, and printable clearance slips.
- **Student Android App:** Sign in with automatic local server detection (`127.0.0.1:3000` over ADB reverse or bare LAN IP normalization over Wi-Fi), view office and instructor items with deficiency remarks, refresh live status, and export via **Print / PDF** or **Share Slip**.
- **Backend & Database:** Express + PostgreSQL API enforcing role- and ownership-based authorization, assignment-time requirement snapshots, append-only decision/audit history, and unified completion calculation.

## Quick Start (Linux / macOS)

Start the Backend (`:3000`) and Web UI (`:5173`), configure `adb reverse` for attached Android devices, and display your LAN IP for Wi-Fi testing:

    ./scripts/dev-up.sh

Verify all 4 role APIs, Web UI reachability, and attached Android devices:

    ./scripts/smoke-test.sh

Switch or reset the local `cdcms_dev` demo database at any time without restarting the server:

    cd backend && npm run db:reset-demo                   # Reset to fresh (0/17 Pending)
    cd backend && npm run db:demo-state -- deficiency     # 2 Approved, 1 Rejected, 14 Pending
    cd backend && npm run db:demo-state -- almost-done    # 16/17 Approved, 1 Pending

## Guides

- [Windows Setup Guide](SETUP-WINDOWS.md)
- [How to Use the Demo](HOW-TO-USE.md)
- [Testing Guide](TESTING.md)
- [Troubleshooting](TROUBLESHOOTING.md)
- [Documentation Index](docs/README.md)

## Demo Accounts

All seeded demo accounts use the password **`test123`**:

| Username | Role |
|---|---|
| `admin` | System Administrator (Admin Portal) |
| `librarian` | Office Signatory / Reviewer (Library) |
| `inst-it301` | Course Instructor Signatory (IT 301) |
| `juan.delacruz` | Student (`2024-00123`, Web & Android) |

The backend binds to localhost by default (`ALLOW_LAN=NO`). Enable `ALLOW_LAN=YES` only when testing a physical mobile device on a trusted local network.

## Project Structure

    android/    Student Android app (Kotlin / Gradle)
    backend/    Express API, PostgreSQL migrations/seeds, demo state seeder, and tests
    scripts/    Local stack launcher (dev-up.sh) and 4-role health check (smoke-test.sh)
    web/        Web portal (Admin, Office Reviewer, Instructor, Student)
    docs/       Architecture notes, specifications, and test records

## Environment & Testing

- **Supported Runtime:** Node.js `>=22 <27`, PostgreSQL 18, Gradle 8.9, JDK 17+
- **Automated Checks:** 125/125 backend unit, integration, and acceptance tests, Vite production web build, and Android debug APK build (`./gradlew assembleDebug`), verified via GitHub Actions CI.
