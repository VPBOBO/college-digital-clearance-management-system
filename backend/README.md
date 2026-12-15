# CDCMS Backend

Node.js, Express, and PostgreSQL API for the web portal and Android app.

## Setup

```bash
npm ci
cp .env.example .env
npm run db:migrate
npm run db:seed:campus
npm start
```

Health check: `GET http://127.0.0.1:3000/api/health`.

## Demo presets

```bash
npm run db:reset-demo                 # reset student1 clearance to Pending
npm run db:demo-state -- deficiency   # 2 Approved, 1 Rejected
npm run db:demo-state -- almost-done  # leave 1 Pending item
```

## Tests

Unit tests:

```bash
npm test
```

PostgreSQL integration and acceptance tests (point `TEST_DATABASE_URL` at a `*_test` scratch database, never `cdcms_dev`):

```bash
npm run test:td-r09
npm run test:admin
npm run test:instructor
npm run test:acceptance
```
