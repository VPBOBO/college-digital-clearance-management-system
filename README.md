# College Digital Clearance Management System (CDCMS)

A web and Android clearance system for colleges. Students check their clearance status, office staff and instructors approve or flag missing requirements, and admins set up terms, templates, and student rosters.

The seeded demo database uses generic placeholder accounts (`Student 1`, `Instructor 1`, `Office Staff 1`, etc.).

## What is included

- **Admin portal (web & Android overview):** Manage users, roles, departments, programs, academic periods, offices, clearance templates, instructor assignments, CSV roster imports, bulk cohort assignment, registrar CSV reports, and audit logs.
- **Office reviewer & instructor queues (web & Android):** Filter by status, program, or requirement, search by student name or ID, approve one item or approve in bulk, flag deficiencies with optional notes, and resolve flagged items later.
- **Student view (web & Android):** Track office and instructor requirements, read reviewer notes, print or share a clearance slip, and check slip authenticity through the QR verification page.

## Latest Release (`v0.7.1`)

- **GitHub Release:** [v0.7.1 Release Notes](https://github.com/VPBOBO/college-digital-clearance-management-system/releases/tag/v0.7.1)
- **Prebuilt Android APK:** [Download `app-debug.apk` (v0.7.1)](https://github.com/VPBOBO/college-digital-clearance-management-system/releases/download/v0.7.1/app-debug.apk)

## Running locally

Requirements: Node.js 22–26, PostgreSQL, and JDK 17+ (if building the Android app).

### First-Time Setup

```bash
cp backend/.env.example backend/.env
# Edit backend/.env with your local PostgreSQL credentials (DATABASE_URL)
(cd backend && npm ci)
(cd web && npm ci)
cd backend && npm run db:migrate && npm run db:seed:campus
```

> `npm run db:seed:campus` populates the local `_dev` database and creates the demo accounts `student1`, `librarian`, `instructor1`, and `admin` with default password `test123` (`SEED_PASSWORD` in `backend/.env`).

Start the backend (`:3000`) and web app (`:5173`), and forward port `3000` to any connected Android device over `adb`:

```bash
./scripts/dev-up.sh
```

Check that all four roles and the web UI respond:

```bash
./scripts/smoke-test.sh
```

Reset or switch the local `cdcms_dev` demo state without restarting the server:

```bash
cd backend && npm run db:reset-demo                 # all Pending
cd backend && npm run db:demo-state -- deficiency   # 1 Rejected, 2 Approved
cd backend && npm run db:demo-state -- almost-done  # 1 Pending left
```

## Demo logins

Default local password is `test123` (set in `backend/.env`):

| Username | Display Name | Role |
|---|---|---|
| `admin` | Admin 1 | System Administrator |
| `librarian` | Office Staff 1 (Librarian) | Office Reviewer |
| `instructor1` | Instructor 1 | Course Instructor (IT 301, CS 203) |
| `student1` | Student 1 | Student (`2024-0001`, BSIT) |
| `student2` | Student 2 | Student (`2024-0002`, BSCS) |
| `student3` | Student 3 | Student (`2024-0003`, BSIT) |

By default the backend binds to `127.0.0.1` (`ALLOW_LAN=NO`). Set `ALLOW_LAN=YES` in `backend/.env` only when testing a phone on your local Wi-Fi.

## Folders

```text
android/   Android app (Java, Gradle 8.14.3)
backend/   Node.js + Express API, PostgreSQL migrations, seeds, and tests
scripts/   dev-up.sh and smoke-test.sh
web/       React + Vite web portal
```

## Tests & builds

Backend tests run against scratch `cdcms_test*` databases:

```bash
cd backend
npm test
npm run test:td-r09
npm run test:admin
npm run test:instructor
npm run test:acceptance
```

Web and Android builds:

```bash
cd web && npm run build
cd android && ./gradlew assembleDebug
```
