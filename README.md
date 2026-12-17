# College Digital Clearance Management System (CDCMS)

CDCMS is a local web and Android prototype for college student clearance using sample campus data. Students track their clearance progress and show a signed QR pass, office staff and instructors approve items or flag deficiencies, and admins manage rosters, templates, and reports. It runs on Node.js, Express, PostgreSQL, React with Vite, and an Android app written in Java.

## Download (Android APK)

You do **not** need Android Studio or `adb` to test the mobile app. Download the prebuilt `app-debug.apk` from the `v0.8.1` GitHub Release straight to your phone:

- [v0.8.1 Release page](https://github.com/VPBOBO/college-digital-clearance-management-system/releases/tag/v0.8.1)
- [Direct download: `app-debug.apk`](https://github.com/VPBOBO/college-digital-clearance-management-system/releases/download/v0.8.1/app-debug.apk)

## Quick Start (Windows & Linux — Recommended)

### 1. One-Time Installs
- **Node.js 22 LTS** ([nodejs.org](https://nodejs.org/)) — Node 22 LTS is recommended on Windows so `argon2` installs without C++ build tools.
- **PostgreSQL** ([postgresql.org/download](https://www.postgresql.org/download/)) — remember the password you set for the `postgres` user during installation.
- **Get the project:** Click **Code -> Download ZIP** on GitHub and extract it (or run `git clone https://github.com/VPBOBO/college-digital-clearance-management-system.git`).

### 2. Run the One-Click Starter

**Windows:**
- Open the extracted folder in File Explorer and **double-click `start-windows.bat`**.

**Linux:**
```bash
./start-linux.sh
```

On the first run, the starter automatically:
1. Asks for your local PostgreSQL username/password (default user: `postgres`) and whether you want to test from an Android phone on the same Wi-Fi.
2. Creates `backend/.env` and creates the `cdcms_dev` database if it does not exist yet.
3. Installs dependencies (`npm ci`), runs migrations, and loads the sample campus demo data.
4. Prints your **Web URL** (`http://127.0.0.1:5173`) and **PC Wi-Fi IP**, then starts both the backend and web portal.

On future runs, it skips setup prompts and starts immediately. After the first install finishes, everything runs offline on your machine, including local SVG QR code generation.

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

## Testing with the Android App (Phone on Wi-Fi or USB)

1. Install [`app-debug.apk`](https://github.com/VPBOBO/college-digital-clearance-management-system/releases/download/v0.8.1/app-debug.apk) on your Android phone.
2. **Over Wi-Fi (easiest, no cable or `adb`):**
   - Answer **`y`** when the starter asks *"Allow Android phone on the same Wi-Fi to connect?"* (or set `HOST=0.0.0.0` and `ALLOW_LAN=YES` in `backend/.env` and restart).
   - Connect your phone and PC to the same Wi-Fi network.
   - Open the CDCMS app, tap **`Change server`**, and enter the **Wi-Fi IP** printed by `start-windows.bat` / `start-linux.sh` (for example `192.168.1.10`) — or let auto-discovery find it.
   - **If your phone cannot connect (Firewall):**
     - **Windows:** When Windows Security pops up, tick **Private networks** and click **Allow**. If you missed the prompt, right-click `scripts\allow-lan-windows.bat` and choose **Run as administrator**.
     - **Ubuntu / Debian Linux (UFW):** Run `sudo ufw allow 3000/tcp && sudo ufw allow 5173/tcp && sudo ufw allow 41234/udp`.
3. **Over USB (no Wi-Fi needed):**
   - Plug in your phone with USB Debugging enabled and run `adb reverse tcp:3000 tcp:3000` (`./start-linux.sh` runs this automatically if `adb` detects your device).
   - In the app, tap **`Change server`**, choose **`Local / USB`** (or enter `127.0.0.1`), and sign in.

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

## Manual Setup (Optional / Advanced)

If you prefer setting up manually instead of using `start-windows.bat` or `./start-linux.sh`:

1. Create a local PostgreSQL database named `cdcms_dev` via pgAdmin 4 or `psql`.
2. Copy `backend/.env.example` to `backend/.env` and update `DATABASE_URL` with your PostgreSQL username and password.
3. Install dependencies, migrate, and seed:
```bash
(cd backend && npm ci && npm run db:migrate && npm run db:seed:campus)
(cd web && npm ci)
```
4. Start the backend (`cd backend && npm start`) and web portal (`cd web && npm run dev`) in separate terminals.
5. You can also run `./scripts/smoke-test.sh` on Linux/macOS to verify the API and web portal across all roles.

## Useful Demo Commands

Run these from the repo root to switch `student1`'s demo state without restarting the server, or to run tests:

```bash
cd backend && npm run db:reset-demo                 # reset student1 to 0/18 (all Pending)
cd backend && npm run db:demo-state -- deficiency   # jump to 1 Rejected (librarian), 2 Approved
cd backend && npm run db:demo-state -- almost-done  # jump to 17/18 Approved, 1 Pending (librarian)
cd backend && npm test                              # run backend unit tests
```

## Project Folders

- [`start-windows.bat`](start-windows.bat) / [`start-linux.sh`](start-linux.sh): One-click/one-command setup and launchers for Windows and Linux.
- [`docs/DATABASE.md`](docs/DATABASE.md): `backend/src/db/` module layout, PostgreSQL schema, ER diagram, indexes, and inspection queries.
- [`docs/BACKEND.md`](docs/BACKEND.md): Backend modules, routes, QR origin logic, and UDP discovery.
- [`docs/WEB.md`](docs/WEB.md): React portal files and QR pass/lookup flow.
- [`docs/ANDROID.md`](docs/ANDROID.md): Android classes, offline QR scanner setup, and Wi-Fi/USB notes.
- [`backend/README.md`](backend/README.md): Node.js and Express API, PostgreSQL migrations, seeds, and tests.
- [`web/README.md`](web/README.md): React and Vite web portal.
- [`android/README.md`](android/README.md): Android Java app and Gradle build instructions.
- [`scripts/`](scripts/): `bootstrap.mjs`, `dev-up.sh`, `smoke-test.sh`, and `allow-lan-windows.bat`.
