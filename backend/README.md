# CDCMS Backend API

Express + PostgreSQL API handling authentication, role- and ownership-based authorization, assignment-time requirement snapshots, append-only decision/audit history, and completion progress calculation.

## Setup & Local Server

    npm ci
    cp .env.example .env
    npm run db:setup
    npm start

The API listens on `http://127.0.0.1:3000` (`GET /api/health`).

## Demo Database Presets

    npm run db:reset-demo                   # Reset to fresh (0/18 Pending)
    npm run db:demo-state -- deficiency     # 2 Approved, 1 Rejected, 14 Pending
    npm run db:demo-state -- almost-done    # 17/18 Approved, 1 Pending

## Automated Tests

Unit tests:

    npm test

PostgreSQL integration and end-to-end acceptance suites (uses dedicated `cdcms_test*` scratch databases—never point `TEST_DATABASE_URL` at `cdcms_dev`):

    npm run test:td-r09
    npm run test:admin
    npm run test:instructor
    npm run test:p6
