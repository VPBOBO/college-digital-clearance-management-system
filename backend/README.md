# CDCMS Backend

Node.js, Express, and PostgreSQL API. See [`docs/DATABASE.md`](../docs/DATABASE.md) for `src/db/` and the schema, and [`docs/BACKEND.md`](../docs/BACKEND.md) for routes and LAN discovery.

## Setup
```bash
npm ci && cp .env.example .env
# Edit DATABASE_URL in .env
npm run db:migrate && npm run db:seed:campus && npm start
```
Health check: `GET http://127.0.0.1:3000/api/health`. Set `HOST=0.0.0.0` and `ALLOW_LAN=YES` for Wi-Fi access and UDP discovery (`DISCOVERY_PORT=41234`).

## Demo Presets & Tests
```bash
npm run db:reset-demo
npm run db:demo-state -- deficiency
npm run db:demo-state -- almost-done
npm test
```
