# College Digital Clearance Management System (CDCMS)

CDCMS is a local web and Android prototype for college student clearance using sample campus data. Students track their clearance progress and show a signed QR pass, office staff and instructors approve items or flag deficiencies, and admins manage rosters, templates, and reports. It runs on Node.js, Express, PostgreSQL, React with Vite, and an Android app written in Java.

## Download (Android APK)

You can download the prebuilt `app-debug.apk` from the `v0.7.1` GitHub Release:

- [v0.7.1 Release page](https://github.com/VPBOBO/college-digital-clearance-management-system/releases/tag/v0.7.1)
- [Direct download: `app-debug.apk`](https://github.com/VPBOBO/college-digital-clearance-management-system/releases/download/v0.7.1/app-debug.apk)

Note: The `v0.7.1` APK predates the Student QR Pass and in-app QR scanner on `main`. Build from `android/` (`./gradlew assembleDebug`) to test those on a phone.

## Requirements

- Node.js 22 to 26 (Node.js 22 LTS is recommended on Windows so `argon2` installs prebuilt binaries without needing C++ build tools)
- PostgreSQL running locally
- Android Studio or `adb` (optional, only needed if you want to connect or build the Android app; building from source requires JDK 17+)

## First-Time Setup

First, create the local PostgreSQL database `cdcms_dev` (the default `_dev` database name in `backend/.env.example`) via pgAdmin 4 or SQL Shell (`psql`).

Copy the example env file and edit `DATABASE_URL` in `backend/.env` with your local PostgreSQL username and password:

Linux / macOS:

```bash
cp backend/.env.example backend/.env
```

Windows (PowerShell):

```powershell
Copy-Item backend\.env.example backend\.env
```

Then install dependencies, run the database migrations, and load the sample campus data:

Linux / macOS:

```bash
(cd backend && npm ci)
(cd web && npm ci)
cd backend && npm run db:migrate && npm run db:seed:campus
```

Windows (PowerShell):

```powershell
cd backend
npm ci
npm run db:migrate
npm run db:seed:campus
cd ..\web
npm ci
```

`npm run db:seed:campus` populates your local `_dev` database with sample accounts, offices, subjects, and student clearance requests. All seeded demo accounts use the password `test123` (`SEED_PASSWORD` in `backend/.env`).

## Running the App

Linux / macOS (starts both the backend and the web frontend from the repo root):

```bash
./scripts/dev-up.sh
```

**Windows (PowerShell):** `./scripts/dev-up.sh` is a bash script (works in Git Bash or WSL, not PowerShell). In PowerShell, start the backend and web frontend in two separate terminals from the repo root:

Terminal 1 (backend):

```powershell
cd backend
npm start
```

Terminal 2 (web):

```powershell
cd web
npm run dev
```

Once running, open:

- Web portal: `http://127.0.0.1:5173`
- Backend API: `http://127.0.0.1:3000`

After `npm ci` finishes, everything runs offline on your machine, including local SVG QR code generation. You can also run `./scripts/smoke-test.sh` in another terminal to verify that the API and web portal respond for all roles.

## Demo Accounts

All seeded accounts use the password `test123`:

| Username | Role | What they see |
|---|---|---|
| `student1` | Student | 18 clearance items (`2024-0001`, BSIT) |
| `librarian` | Office staff | Library clearance queue (`LIB`) |
| `instructor1` | Instructor | Course queues for `IT 301` and `CS 203` |
| `adviser1` | Class adviser | Subject / Class Adviser queue (`ADV-CLASS`) |
| `admin` | System administrator | Users, catalogs, templates, assignments, CSV tools, audit log |

The seed also creates `student2`, `student3`, and additional office and instructor accounts if you want to test larger queues.

## How to Use It (Walkthrough by Role)

### Student

1. Open `http://127.0.0.1:5173` (or the Android app) and sign in as `student1`.
2. View your 18 clearance requirements grouped under `Subjects & Adviser` and `Offices & Organizations`.
3. Use the filter chips (`All`, `Pending`, `Action Required`, `Cleared`) to check what's left, or click `Show QR Pass` at a counter so staff can scan your pass directly.
4. If a reviewer flags an item, it moves to `Action Required` with a `What to settle:` note explaining what you need to do.
5. Once all 18 items are approved, click `Print form` on the web (or `Print / PDF` on Android) to print or save your clearance slip with its QR code.

### Office Staff and Instructors

1. Sign in as `librarian`, `instructor1`, or `adviser1`.
2. Tap `Scan Student QR Pass` on Android (works offline over Wi-Fi) or scan/paste the code into the web toolbar to jump to one student. Otherwise, `Show` starts on `Pending Review`. Use the search box or dropdown filters to narrow by student name, ID, program, or requirement code.
3. Click `Approve` (or `Approve & Stamp`) on a card, or check multiple rows and click `Approve Selected` (or `Approve (N)` on Android).
4. To hold a student's clearance, click `Flag Deficiency`, pick a quick remark or write a note, and click `Mark Action Required`.
5. After the student settles the issue, switch `Show` to `Action Required (Deficiencies)` and click `Resolve & Approve` (or `Resolve & Stamp`).

### Admin

1. Sign in as `admin` to access five tabs: `Users & Profiles`, `Academic & Office Catalogs`, `Requirements & Templates`, `Clearance Assignment`, and `Audit Log`.
2. Under `Users & Profiles`, add or edit accounts, or batch-import students using `Batch CSV Student Roster Import` (`Load sample CSV`, `Validate & Preview CSV`, then import).
3. Under `Clearance Assignment`, assign templates to individual students or filtered cohorts, and click `Export CSV Report` in `Clearance Requests Overview` to download a registrar CSV.
4. Under `Audit Log`, filter and inspect recorded admin configuration changes (`CREATE`, `UPDATE`, `DEACTIVATE`, `ASSIGN_CLEARANCE`).

### QR Verification

Each clearance card includes a verification code (such as `CDCMS-1-...`) and a QR code. You can verify a slip without logging in by scanning the QR code, clicking `Open verification page` on the slip, or clicking `Verify a Clearance Slip` on the login screen.

Opening `http://127.0.0.1:5173/?verify=<code>` calls `GET /api/verify/<code>`, checks the HMAC signature against the live database record, and displays the student's current completion status and sign-offs. When `ALLOW_LAN=YES`, the backend embeds your PC's private LAN IP (or `PUBLIC_WEB_URL`) in QR URLs so phones on the same Wi-Fi can open them.

## Using the Android App

1. Install `app-debug.apk` on your phone (or build it from `android/`).
2. Over USB with no Wi-Fi: plug in your phone with USB debugging enabled and run `adb reverse tcp:3000 tcp:3000` (`./scripts/dev-up.sh` runs this automatically if `adb` detects your device). On the login screen, tap `Change server`, enter `127.0.0.1` (or tap `Local / USB`), and sign in.
3. Over Wi-Fi: set `HOST=0.0.0.0` and `ALLOW_LAN=YES` in `backend/.env` and restart the backend. On the login screen, tap `Change server` and enter your PC's local IP address (for example `192.168.1.10`, which `dev-up.sh` prints on startup). On Windows over Wi-Fi, allow Node.js through Windows Defender Firewall if prompted.

## Useful Demo Commands

Run these from the repo root to switch `student1`'s demo state without restarting the server, or to run tests:

```bash
cd backend && npm run db:reset-demo                 # reset student1 to 0/18 (all Pending)
cd backend && npm run db:demo-state -- deficiency   # jump to 1 Rejected (librarian), 2 Approved
cd backend && npm run db:demo-state -- almost-done  # jump to 17/18 Approved, 1 Pending (librarian)
cd backend && npm test                              # run backend unit tests
```

## Project Folders

- [`docs/DATABASE.md`](docs/DATABASE.md): `backend/src/db/` module layout, PostgreSQL schema, ER diagram, indexes, and inspection queries.
- [`docs/BACKEND.md`](docs/BACKEND.md): Backend modules, routes, QR origin logic, and UDP discovery.
- [`docs/WEB.md`](docs/WEB.md): React portal files and QR pass/lookup flow.
- [`docs/ANDROID.md`](docs/ANDROID.md): Android classes, offline QR scanner setup, and Wi-Fi/USB notes.
- [`backend/README.md`](backend/README.md): Node.js and Express API, PostgreSQL migrations, seeds, and tests.
- [`web/README.md`](web/README.md): React and Vite web portal.
- [`android/README.md`](android/README.md): Android Java app and Gradle build instructions.
- [`scripts/`](scripts/): `dev-up.sh` and `smoke-test.sh` helper scripts.
