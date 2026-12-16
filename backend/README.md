# CDCMS Backend

Node.js, Express, and PostgreSQL API for the web portal and Android app. See [docs/DATABASE.md](../docs/DATABASE.md) for the database schema, ER diagram, and table reference.

## Setup

```bash
npm ci
cp .env.example .env
# Edit .env with your local PostgreSQL credentials (DATABASE_URL)
npm run db:migrate
npm run db:seed:campus
npm start
```

Check that the API is up at `GET http://127.0.0.1:3000/api/health`. For auto-reload during development, run `npm run dev` instead of `npm start`.

## Demo Presets

Switch `student1`'s clearance state in your local `_dev` database without restarting the server:

```bash
npm run db:reset-demo                 # reset student1 to 0/18 (all Pending)
npm run db:demo-state -- deficiency   # 1 Rejected (librarian), 2 Approved
npm run db:demo-state -- almost-done  # 17/18 Approved, 1 Pending left
```

## Tests

Unit tests:

```bash
npm test
```

PostgreSQL integration and acceptance tests (point `TEST_DATABASE_URL` in `.env` at a `*_test` scratch database and set `ALLOW_TEST_DATABASE_RESET=YES`, never `cdcms_dev`):

```bash
npm run test:td-r09
npm run test:admin
npm run test:instructor
npm run test:acceptance
```
