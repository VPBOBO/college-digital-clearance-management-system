# CDCMS Backend Guide

The backend (`backend/`) is a Node.js ES module API using Express 5 and PostgreSQL (`pg`).

## Source Modules (`backend/src/`)

| Path | Responsibility |
|---|---|
| `db/` | PostgreSQL pool, transaction helper, local safety checks, schema runner, and `schema.sql`. See [`DATABASE.md`](DATABASE.md). |
| `db.js`, `db-safety.js`, `schema-runner.js` | Re-exports pointing to `backend/src/db/` for existing imports. |
| `server.js` | Starts Express on `HOST:PORT` (default `127.0.0.1:3000`), requires `ALLOW_LAN=YES` for non-loopback hosts, purges expired sessions every 15 minutes, and runs the UDP discovery beacon on `DISCOVERY_PORT` (`41234`) when LAN mode is enabled. |
| `app.js` | JSON body limit (`32kb`), `Cache-Control: no-store` on `/api`, CORS, auth middleware, core routes, and error handler. |
| `auth.js` | Argon2id password verification, SHA-256 session cookie lookup, `purgeExpiredSessions`, and role checks. |
| `domain.js` | Clearance state rules (`Pending` -> `Approved`/`Rejected`, `Rejected` -> `Approved`) and mandatory completion checks. |
| `verification.js` | Signs/parses `CDCMS-<requestId>-<10 hex chars>` codes, builds SVG QR markup via `qrcode`, and picks the public web origin for QR URLs. |
| `assignment-service.js` | Creates clearance requests and snapshot records from templates and instructor assignments. |
| `admin/` | Modular admin services (`helpers.js`, `users.js`, `catalogs.js`, `templates.js`, `assignments.js`, `reports.js`, `imports.js`, `index.js`). |
| `admin-routes.js`, `admin-service.js` | Admin Express router and compatibility re-export for `admin/index.js`. |
| `instructor-routes.js` | Subject and class adviser queue, single decision, and bulk approval routes. |
| `csv-import.js` | CSV parsing (UTF-8 BOM, quoted values, header aliases) and formula-safe CSV export. |
| `errors.js`, `safe-diagnostics.js` | `AppError` class and database error sanitization so credentials and host details are never exposed. |
| `migrate.js`, `seed.js`, `seed-campus.js` | Schema migration and sample data scripts. |

## Routes Overview

- `GET /api/health` — returns `{ ok: true, service: 'cdcms-api' }`.
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/me` — session auth.
- `GET /api/verify/:code` — public HMAC verification against live rows; returns student info, period, completion status, and sign-offs.
- `GET /api/student/clearance-requests`, `GET /api/student/clearance-requests/:requestId` — student progress and QR pass payload.
- `GET /api/staff/review-items`, `GET /api/staff/review-items/:recordId`, `POST /api/staff/review-items/bulk-approve`, `POST /api/staff/review-items/:recordId/decision` — office queue.
- `/api/instructor/*` — subject and class adviser queue.
- `/api/admin/*` — admin management, CSV import/export, overview, and audit log.

## QR Origin & LAN Discovery

- When `ALLOW_LAN=YES` and `HOST` is non-loopback (`0.0.0.0`), `server.js` listens on UDP `DISCOVERY_PORT` (default `41234`) and replies with `{ "service": "cdcms", "port": <PORT> }` to `CDCMS_DISCOVER_V1`.
- `resolvePublicWebOrigin(req)` picks the base URL embedded inside student QR codes in this order: `PUBLIC_WEB_URL` env var -> non-loopback `Origin` header -> non-loopback `Host` header -> first private IPv4 address (`192.168.*`, `10.*`, `172.16-31.*`) when `ALLOW_LAN=YES` -> fallback `http://localhost:5173`.

## Tests

- `npm test` runs 52 unit tests across 10 files (no PostgreSQL needed).
- `npm run test:td-r09`, `npm run test:admin`, `npm run test:instructor`, and `npm run test:acceptance` run against `TEST_DATABASE_URL` (`*_test`).
