# CDCMS Database Guide

## Overview

CDCMS uses PostgreSQL as its primary data store. Database code lives under `backend/src/db/`, with re-exports kept at `backend/src/db.js`, `backend/src/db/safety.js`, and `backend/src/schema-runner.js` for existing imports. The backend connects using `DATABASE_URL` in `backend/.env` and requires `ALLOW_DEV_DATABASE=YES` with a loopback `*_dev` database name. Running `npm run db:migrate` executes `backend/src/db/schema.sql` inside a single transaction after checking `ALLOW_DEV_MIGRATIONS=YES`.

Unit tests run via `npm test` do not connect to PostgreSQL. Integration and acceptance test suites (`npm run test:td-r09`, `npm run test:admin`, `npm run test:instructor`, `npm run test:acceptance`) use `TEST_DATABASE_URL` in `backend/.env` pointing at a separate loopback `*_test` database with `ALLOW_TEST_DATABASE_RESET=YES`, and `npm run db:reset:test` drops and recreates the `public` schema in that test database.

## Module Layout (`backend/src/db/`)

| File | Responsibility |
|---|---|
| `index.js` | Barrel export (`pool`, `withTransaction`, `checkDatabaseConnection`, `parseDatabaseTarget`, `assertLocalDatabaseTarget`, `applySchemaTransactional`, `DEFAULT_SCHEMA_PATH`). |
| `pool.js` | Shared `pg.Pool` configured from `DATABASE_URL` (`DB_POOL_MAX` defaults to `10`, idle timeout `30s`, connect timeout `5s`). |
| `transaction.js` | `withTransaction(poolOrClient, fn)` commit/rollback helper and `checkDatabaseConnection(poolOrClient)`. |
| `safety.js` | `parseDatabaseTarget` and `assertLocalDatabaseTarget` checks for loopback hosts, `_dev`/`_test` suffixes, and env flags. |
| `schema-runner.js` | `applySchemaTransactional` runs `backend/src/db/schema.sql` in one transaction and sanitizes errors. |
| `schema.sql` | Full PostgreSQL schema: 23 tables, indexes, snapshot validation, and append-only triggers. |

## Entity-Relationship Diagram

```mermaid
erDiagram
    role_catalog {
        bigint id PK
        text name UK
    }
    user_accounts {
        bigint id PK
        text username UK
        text display_name
        boolean is_active
    }
    user_role_assignments {
        bigint id PK
        bigint user_id FK
        bigint role_id FK
        boolean is_active
    }
    departments {
        bigint id PK
        text code UK
        text name
        boolean is_active
    }
    academic_years {
        bigint id PK
        text code UK
        text label
        boolean is_active
    }
    terms {
        bigint id PK
        text code UK
        text label
        bigint academic_year_id FK
        boolean is_active
    }
    student_classifications {
        bigint id PK
        text code UK
        text label
        boolean is_active
    }
    academic_periods {
        bigint id PK
        text code UK
        text label
        boolean is_active
    }
    programs {
        bigint id PK
        text code UK
        text name
        bigint department_id FK
        boolean is_active
    }
    offices {
        bigint id PK
        text code UK
        text name
        boolean is_active
    }
    office_staff_assignments {
        bigint id PK
        bigint user_id FK
        bigint office_id FK
        boolean is_active
    }
    student_profiles {
        bigint id PK
        bigint user_id FK
        text student_number UK
        bigint program_id FK
        bigint classification_id FK
    }
    requirement_definitions {
        bigint id PK
        text code UK
        text name
        bigint office_id FK
        boolean is_active
    }
    clearance_templates {
        bigint id PK
        text code UK
        text name
        bigint academic_period_id FK
        boolean is_active
    }
    template_requirements {
        bigint id PK
        bigint template_id FK
        bigint requirement_definition_id FK
        bigint applicable_program_id FK
        boolean is_mandatory
    }
    clearance_requests {
        bigint id PK
        bigint student_profile_id FK
        bigint template_id FK
        bigint academic_period_id FK
        bigint student_program_id_snapshot FK
    }
    clearance_requirement_records {
        bigint id PK
        bigint clearance_request_id FK
        bigint template_requirement_id FK
        bigint office_id FK
        bigint requirement_definition_id FK
        bigint applicable_program_id_snapshot FK
        text status
    }
    processing_history_events {
        bigint id PK
        bigint requirement_record_id FK
        bigint actor_user_id FK
        text previous_status
        text new_status
    }
    instructor_student_assignments {
        bigint id PK
        bigint instructor_user_id FK
        bigint student_profile_id FK
        bigint academic_period_id FK
        text assignment_code
    }
    instructor_clearance_records {
        bigint id PK
        bigint clearance_request_id FK
        bigint instructor_assignment_id FK
        bigint instructor_user_id FK
        text status
    }
    instructor_processing_history_events {
        bigint id PK
        bigint instructor_record_id FK
        bigint actor_user_id FK
        text previous_status
        text new_status
    }
    admin_audit_events {
        bigint id PK
        bigint actor_user_id FK
        text action
        text entity_type
        text entity_id
    }
    app_sessions {
        text token_hash PK
        bigint user_id FK
        timestamptz expires_at
    }

    user_accounts ||--o{ user_role_assignments : "assigned"
    role_catalog ||--o{ user_role_assignments : "granted via"
    user_accounts ||--o| student_profiles : "owns"
    user_accounts ||--o{ office_staff_assignments : "staffs"
    offices ||--o{ office_staff_assignments : "has staff"
    user_accounts ||--o{ app_sessions : "opens"
    user_accounts ||--o{ admin_audit_events : "performs"
    user_accounts ||--o{ processing_history_events : "decides"
    user_accounts ||--o{ instructor_processing_history_events : "decides"
    user_accounts ||--o{ instructor_student_assignments : "teaches"
    user_accounts ||--o{ instructor_clearance_records : "reviews"

    departments |o--o{ programs : "groups"
    academic_years |o--o{ terms : "contains"
    programs ||--o{ student_profiles : "enrolls"
    student_classifications |o--o{ student_profiles : "classifies"

    offices ||--o{ requirement_definitions : "owns"
    academic_periods ||--o{ clearance_templates : "scopes"
    clearance_templates ||--o{ template_requirements : "includes"
    requirement_definitions ||--o{ template_requirements : "defines"
    programs |o--o{ template_requirements : "filters"

    student_profiles ||--o{ clearance_requests : "submits"
    clearance_templates ||--o{ clearance_requests : "instantiates"
    academic_periods ||--o{ clearance_requests : "covers"
    programs ||--o{ clearance_requests : "snapshots"

    clearance_requests ||--o{ clearance_requirement_records : "tracks office items"
    template_requirements ||--o{ clearance_requirement_records : "source item"
    offices ||--o{ clearance_requirement_records : "reviews"
    requirement_definitions ||--o{ clearance_requirement_records : "snapshots"
    programs |o--o{ clearance_requirement_records : "snapshots filter"
    clearance_requirement_records ||--o{ processing_history_events : "logs"

    student_profiles ||--o{ instructor_student_assignments : "enrolled in"
    academic_periods ||--o{ instructor_student_assignments : "scheduled for"
    clearance_requests ||--o{ instructor_clearance_records : "tracks subject items"
    instructor_student_assignments ||--o{ instructor_clearance_records : "instantiates"
    instructor_clearance_records ||--o{ instructor_processing_history_events : "logs"
```

## Tables Summary

| Table | Purpose | Keys and Foreign Keys |
|---|---|---|
| `role_catalog` | Stores the fixed list of system roles (`Student`, `Instructor / Faculty Member`, `Administrative Office Personnel`, `Department Personnel`, `Department Head`, `System Administrator`). | PK: `id`; Unique: `name` |
| `user_accounts` | Stores user login accounts, display names, active flags, and Argon2id password hashes. | PK: `id`; Unique: `username` |
| `user_role_assignments` | Assigns one or more roles from `role_catalog` to a user account. | PK: `id`; FK: `user_id` -> `user_accounts(id)`, `role_id` -> `role_catalog(id)`; Unique: `(user_id, role_id)` |
| `departments` | Academic departments such as `CCS`. | PK: `id`; Unique: `code` |
| `academic_years` | School year records such as `SY-2026-2027`. | PK: `id`; Unique: `code` |
| `terms` | Semesters or terms attached to an academic year. | PK: `id`; FK: `academic_year_id` -> `academic_years(id)`; Unique: `code` |
| `student_classifications` | Student standing classifications (`REGULAR`, `IRREGULAR`). | PK: `id`; Unique: `code` |
| `academic_periods` | Academic period labels linked to templates, clearance requests, and instructor assignments. | PK: `id`; Unique: `code` |
| `programs` | Degree programs (`BSIT`, `BSCS`) optionally linked to a department. | PK: `id`; FK: `department_id` -> `departments(id)`; Unique: `code` |
| `offices` | Campus offices and student organizations that sign off on clearance items (`LIB`, `REG`, `CASH`, etc.). | PK: `id`; Unique: `code` |
| `office_staff_assignments` | Maps staff user accounts to the offices whose queues they can process. | PK: `id`; FK: `user_id` -> `user_accounts(id)`, `office_id` -> `offices(id)`; Unique: `(user_id, office_id)` |
| `student_profiles` | Student academic metadata linked 1-to-1 with a login account (includes optional `year_level` and `contact_number`). | PK: `id`; FK: `user_id` -> `user_accounts(id)`, `program_id` -> `programs(id)`, `classification_id` -> `student_classifications(id)`; Unique: `user_id`, `student_number` |
| `requirement_definitions` | Reusable office clearance items with instructions and an owning office. | PK: `id`; FK: `office_id` -> `offices(id)`; Unique: `code` |
| `clearance_templates` | Named clearance form templates scoped to one academic period. | PK: `id`; FK: `academic_period_id` -> `academic_periods(id)`; Unique: `code` |
| `template_requirements` | Links requirement definitions to a template with mandatory flag, reject-remark policy, and optional program filter. | PK: `id`; FK: `template_id` -> `clearance_templates(id)`, `requirement_definition_id` -> `requirement_definitions(id)`, `applicable_program_id` -> `programs(id)`; Unique: `(template_id, requirement_definition_id)` |
| `clearance_requests` | Top-level clearance header for one student, template, and period, storing frozen template/period/program snapshots. | PK: `id`; FK: `student_profile_id` -> `student_profiles(id)`, `template_id` -> `clearance_templates(id)`, `academic_period_id` -> `academic_periods(id)`, `student_program_id_snapshot` -> `programs(id)`; Unique: `(student_profile_id, template_id, academic_period_id)` |
| `clearance_requirement_records` | Individual office/organization sign-off items for a request, holding current status (`Pending`, `Approved`, `Rejected`) and snapshot metadata. | PK: `id`; FK: `clearance_request_id` -> `clearance_requests(id)`, `template_requirement_id` -> `template_requirements(id)`, `office_id` -> `offices(id)`, `requirement_definition_id` -> `requirement_definitions(id)`, `applicable_program_id_snapshot` -> `programs(id)`; Unique: `(clearance_request_id, template_requirement_id)` |
| `processing_history_events` | Append-only decision trail for office requirement status changes and remarks. | PK: `id`; FK: `requirement_record_id` -> `clearance_requirement_records(id)`, `actor_user_id` -> `user_accounts(id)` |
| `instructor_student_assignments` | Assigns subject or class adviser clearance obligations between an instructor, student, and academic period. | PK: `id`; FK: `instructor_user_id` -> `user_accounts(id)`, `student_profile_id` -> `student_profiles(id)`, `academic_period_id` -> `academic_periods(id)`; Unique: `(instructor_user_id, student_profile_id, academic_period_id, assignment_code)` |
| `instructor_clearance_records` | Individual subject/adviser sign-off items for a request, holding current status and assignment snapshots. | PK: `id`; FK: `clearance_request_id` -> `clearance_requests(id)`, `instructor_assignment_id` -> `instructor_student_assignments(id)`, `instructor_user_id` -> `user_accounts(id)`; Unique: `(clearance_request_id, instructor_assignment_id)` |
| `instructor_processing_history_events` | Append-only decision trail for instructor/adviser requirement status changes and remarks. | PK: `id`; FK: `instructor_record_id` -> `instructor_clearance_records(id)`, `actor_user_id` -> `user_accounts(id)` |
| `admin_audit_events` | Append-only log of admin configuration and clearance assignment actions (`CREATE`, `UPDATE`, `DEACTIVATE`, `ASSIGN_CLEARANCE`). | PK: `id`; FK: `actor_user_id` -> `user_accounts(id)` |
| `app_sessions` | Active cookie session store holding SHA-256 token hashes and expiration timestamps. | PK: `token_hash`; FK: `user_id` -> `user_accounts(id)` (`ON DELETE CASCADE`) |

## Indexes

All indexes in `backend/src/db/schema.sql` use `CREATE INDEX IF NOT EXISTS`:

- `idx_user_role_assignments_user_active` on `user_role_assignments(user_id, is_active)`
- `idx_office_staff_user_active` on `office_staff_assignments(user_id, is_active)`
- `idx_clearance_requests_period` on `clearance_requests(academic_period_id)`
- `idx_clearance_records_office_status` on `clearance_requirement_records(office_id, status)`
- `idx_processing_history_record_created` on `processing_history_events(requirement_record_id, created_at DESC)`
- `idx_instructor_assignments_student_period` and `idx_instructor_assignments_instructor` on `instructor_student_assignments`
- `idx_instructor_records_instructor_status` and `idx_instructor_records_request` on `instructor_clearance_records`
- `idx_instructor_history_record_created` on `instructor_processing_history_events`
- `idx_admin_audit_events_created` on `admin_audit_events(created_at DESC, id DESC)`
- `idx_app_sessions_expiry` on `app_sessions(expires_at)`

## How Clearance Tracking Works in the Schema

- **Account and student identity:** A student logs in through `user_accounts` (with the `Student` role in `user_role_assignments` -> `role_catalog`) and maps 1-to-1 to a row in `student_profiles` tied to `programs` and `student_classifications`.
- **Templates and instructor rosters:** Admins configure office items in `requirement_definitions` (owned by `offices`) and attach them to a `clearance_templates` row via `template_requirements` for an `academic_periods` row. Subject and class adviser items are defined per student, instructor, and period in `instructor_student_assignments`.
- **Assigning a clearance request:** Calling `assignClearanceForStudent` (`backend/src/assignment-service.js`) inserts one row into `clearance_requests` with snapshots of the template, period, and student's program, then generates `'Pending'` rows in `clearance_requirement_records` (for matching active template requirements) and `instructor_clearance_records` (for active instructor assignments).
- **Approvals and deficiencies:** Office staff (`office_staff_assignments`) update `clearance_requirement_records.status`, and instructors (`instructor_clearance_records.instructor_user_id`) update `instructor_clearance_records.status`. Items can move from `'Pending'` to `'Approved'` or `'Rejected'` (`Action Required` in the UI), and `'Rejected'` items can move to `'Approved'` after settlement; `'Approved'` is final (`backend/src/domain.js`).
- **History and completion calculation:** Every decision writes an immutable row to `processing_history_events` or `instructor_processing_history_events` with `actor_user_id`, `previous_status`, `new_status`, and optional `remark`. Overall request completion is computed at query time from all mandatory items (`is_mandatory_snapshot = TRUE`) across both record tables.

## Data Integrity & Security Notes

- **Foreign keys with `ON DELETE RESTRICT`:** Parent-child references across `clearance_requests`, `clearance_requirement_records`, `processing_history_events`, `instructor_student_assignments`, `instructor_clearance_records`, `instructor_processing_history_events`, `admin_audit_events`, and academic catalog tables restrict deletes so decision history and assigned records cannot be wiped by a cascade.
- **Unique and `CHECK` constraints:** Unique constraints prevent duplicate accounts, student numbers, role/office assignments, template links, and duplicate `clearance_requests` per `(student_profile_id, template_id, academic_period_id)`. `CHECK` constraints enforce valid statuses (`'Pending'`, `'Approved'`, `'Rejected'`), remark length (`<= 1000` characters), `remark_required_on_reject` values (`'UNSPECIFIED'`, `'OPTIONAL'`, `'REQUIRED'`), admin audit actions (`'CREATE'`, `'UPDATE'`, `'DEACTIVATE'`, `'ASSIGN_CLEARANCE'`), and all-null or all-non-null applicability snapshot triples on `clearance_requirement_records`.
- **Append-only triggers:** `BEFORE UPDATE OR DELETE` and `BEFORE TRUNCATE` triggers reject mutations (`ERRCODE '55000'`) on `processing_history_events`, `instructor_processing_history_events`, and `admin_audit_events`.
- **Argon2id passwords and hashed session tokens:** `user_accounts.password_hash` stores salted Argon2id hashes (`memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`). `app_sessions` stores SHA-256 digests (`token_hash`) of random 32-byte tokens, and expired rows are deleted during login and on a 15-minute background timer (`backend/src/server.js`).
- **Snapshot validation in migrations:** `backend/src/db/schema.sql` validates and backfills snapshot columns on `clearance_requests` and `clearance_requirement_records` inside a transaction before enforcing `NOT NULL` and foreign-key/check constraints.
- **Local database safety guards:** `backend/src/db/safety.js` refuses startup, migrations, seeds, and test resets unless the target host is loopback (`localhost`, `127.0.0.1`, `::1`), the database name ends in `_dev` (or `_test` for `TEST_DATABASE_URL`), and the matching opt-in flag (`ALLOW_DEV_DATABASE`, `ALLOW_DEV_MIGRATIONS`, `ALLOW_DEMO_SEED`, `ALLOW_TEST_DATABASE_RESET`) equals `YES`.
- **Live-row HMAC verification:** `GET /api/verify/:code` parses `CDCMS-<requestId>-<tag>`, fetches live rows from `clearance_requests`, `student_profiles`, `clearance_requirement_records`, and `instructor_clearance_records`, and checks the HMAC-SHA256 tag via `crypto.timingSafeEqual` against `requestId`, `studentNumber`, and `academicPeriod` (`backend/src/verification.js`).

## Inspecting the Database Locally

Run migrations and load the campus demo dataset (`student1` gets 18 clearance items: 12 office/org + 6 subject/adviser):

```bash
cd backend && npm run db:migrate && npm run db:seed:campus
```

Open PostgreSQL CLI using the URL in `backend/.env` (from inside `backend/`):

```bash
set -a && source .env && set +a
psql "$DATABASE_URL"
```

On Windows (`set -a && source .env` is bash-only), open **SQL Shell (psql)** and connect to `cdcms_dev`, or pass the connection string from `backend/.env` directly in PowerShell:
`psql "<your DATABASE_URL>"`

Inside `psql`, list tables and inspect row counts or `student1`'s item statuses:

```sql
\dt

SELECT 'user_accounts' AS table_name, COUNT(*) FROM user_accounts
UNION ALL SELECT 'student_profiles', COUNT(*) FROM student_profiles
UNION ALL SELECT 'clearance_requests', COUNT(*) FROM clearance_requests
UNION ALL SELECT 'clearance_requirement_records', COUNT(*) FROM clearance_requirement_records
UNION ALL SELECT 'instructor_clearance_records', COUNT(*) FROM instructor_clearance_records
UNION ALL SELECT 'processing_history_events', COUNT(*) FROM processing_history_events;

SELECT crr.office_code_snapshot AS item, crr.status
FROM clearance_requirement_records crr
JOIN clearance_requests cr ON cr.id = crr.clearance_request_id
JOIN student_profiles sp ON sp.id = cr.student_profile_id
JOIN user_accounts ua ON ua.id = sp.user_id
WHERE ua.username = 'student1'
UNION ALL
SELECT icr.assignment_code_snapshot AS item, icr.status
FROM instructor_clearance_records icr
JOIN clearance_requests cr ON cr.id = icr.clearance_request_id
JOIN student_profiles sp ON sp.id = cr.student_profile_id
JOIN user_accounts ua ON ua.id = sp.user_id
WHERE ua.username = 'student1'
ORDER BY item;
```

Reset or switch `student1`'s demo state in `*_dev` without restarting the backend:

```bash
cd backend
npm run db:reset-demo                 # reset student1 to 0/18 (all Pending)
npm run db:demo-state -- deficiency   # 1 Rejected (librarian), 2 Approved
npm run db:demo-state -- almost-done  # 17/18 Approved, 1 Pending (librarian)
```
