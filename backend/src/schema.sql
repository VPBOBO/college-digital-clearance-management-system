CREATE TABLE IF NOT EXISTS role_catalog (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS user_accounts (
  id BIGSERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_role_assignments (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES user_accounts(id),
  role_id BIGINT NOT NULL REFERENCES role_catalog(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS academic_periods (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS programs (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS offices (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS office_staff_assignments (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES user_accounts(id),
  office_id BIGINT NOT NULL REFERENCES offices(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (user_id, office_id)
);
CREATE INDEX IF NOT EXISTS idx_office_staff_user_active ON office_staff_assignments(user_id, is_active);

CREATE TABLE IF NOT EXISTS student_profiles (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL UNIQUE REFERENCES user_accounts(id),
  student_number TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  program_id BIGINT NOT NULL REFERENCES programs(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS requirement_definitions (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  office_id BIGINT NOT NULL REFERENCES offices(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS clearance_templates (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  academic_period_id BIGINT NOT NULL REFERENCES academic_periods(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS template_requirements (
  id BIGSERIAL PRIMARY KEY,
  template_id BIGINT NOT NULL REFERENCES clearance_templates(id),
  requirement_definition_id BIGINT NOT NULL REFERENCES requirement_definitions(id),
  is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  remark_required_on_reject TEXT NOT NULL DEFAULT 'UNSPECIFIED'
    CHECK (remark_required_on_reject IN ('UNSPECIFIED', 'OPTIONAL', 'REQUIRED')),
  applicable_program_id BIGINT REFERENCES programs(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (template_id, requirement_definition_id)
);

CREATE TABLE IF NOT EXISTS clearance_requests (
  id BIGSERIAL PRIMARY KEY,
  student_profile_id BIGINT NOT NULL REFERENCES student_profiles(id),
  template_id BIGINT NOT NULL REFERENCES clearance_templates(id),
  academic_period_id BIGINT NOT NULL REFERENCES academic_periods(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  template_code_snapshot TEXT,
  template_name_snapshot TEXT,
  academic_period_code_snapshot TEXT,
  academic_period_label_snapshot TEXT,
  student_program_id_snapshot BIGINT,
  student_program_code_snapshot TEXT,
  student_program_name_snapshot TEXT,
  UNIQUE (student_profile_id, template_id, academic_period_id)
);

CREATE TABLE IF NOT EXISTS clearance_requirement_records (
  id BIGSERIAL PRIMARY KEY,
  clearance_request_id BIGINT NOT NULL REFERENCES clearance_requests(id) ON DELETE RESTRICT,
  template_requirement_id BIGINT NOT NULL REFERENCES template_requirements(id),
  office_id BIGINT NOT NULL REFERENCES offices(id),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  requirement_definition_id BIGINT,
  requirement_code_snapshot TEXT,
  requirement_name_snapshot TEXT,
  is_mandatory_snapshot BOOLEAN,
  remark_required_on_reject_snapshot TEXT,
  applicable_program_id_snapshot BIGINT,
  applicable_program_code_snapshot TEXT,
  applicable_program_name_snapshot TEXT,
  office_code_snapshot TEXT,
  office_name_snapshot TEXT,
  UNIQUE (clearance_request_id, template_requirement_id)
);
CREATE INDEX IF NOT EXISTS idx_clearance_records_office_status ON clearance_requirement_records(office_id, status);

CREATE TABLE IF NOT EXISTS processing_history_events (
  id BIGSERIAL PRIMARY KEY,
  requirement_record_id BIGINT NOT NULL REFERENCES clearance_requirement_records(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES user_accounts(id),
  previous_status TEXT NOT NULL CHECK (previous_status IN ('Pending', 'Approved', 'Rejected')),
  new_status TEXT NOT NULL CHECK (new_status IN ('Approved', 'Rejected')),
  remark TEXT CONSTRAINT processing_history_events_remark_length_check
    CHECK (remark IS NULL OR char_length(remark) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_processing_history_record_created ON processing_history_events(requirement_record_id, created_at DESC);

CREATE TABLE IF NOT EXISTS app_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES user_accounts(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_app_sessions_expiry ON app_sessions(expires_at);

-- Upgrade-safe FK changes: request/record deletion must never cascade through decision history.
ALTER TABLE clearance_requirement_records
  DROP CONSTRAINT IF EXISTS clearance_requirement_records_clearance_request_id_fkey;
ALTER TABLE clearance_requirement_records
  ADD CONSTRAINT clearance_requirement_records_clearance_request_id_fkey
  FOREIGN KEY (clearance_request_id) REFERENCES clearance_requests(id) ON DELETE RESTRICT;

ALTER TABLE processing_history_events
  DROP CONSTRAINT IF EXISTS processing_history_events_requirement_record_id_fkey;
ALTER TABLE processing_history_events
  ADD CONSTRAINT processing_history_events_requirement_record_id_fkey
  FOREIGN KEY (requirement_record_id) REFERENCES clearance_requirement_records(id) ON DELETE RESTRICT;

ALTER TABLE processing_history_events
  DROP CONSTRAINT IF EXISTS processing_history_events_remark_length_check;
ALTER TABLE processing_history_events
  ADD CONSTRAINT processing_history_events_remark_length_check
  CHECK (remark IS NULL OR char_length(remark) <= 1000);

-- Processing history is append-only for application-level data changes.
CREATE OR REPLACE FUNCTION reject_processing_history_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'processing history events are append-only'
    USING ERRCODE = '55000';
END;
$$;
DROP TRIGGER IF EXISTS processing_history_events_immutable ON processing_history_events;
CREATE TRIGGER processing_history_events_immutable
BEFORE UPDATE OR DELETE ON processing_history_events
FOR EACH ROW EXECUTE FUNCTION reject_processing_history_mutation();

-- TRUNCATE is a statement-level operation and does not fire row-level DELETE triggers.
-- Block it explicitly so ordinary SQL access cannot erase the event table in one command.
DROP TRIGGER IF EXISTS processing_history_events_no_truncate ON processing_history_events;
CREATE TRIGGER processing_history_events_no_truncate
BEFORE TRUNCATE ON processing_history_events
FOR EACH STATEMENT EXECUTE FUNCTION reject_processing_history_mutation();

-- =============================================================================
-- TD-R09 Snapshot columns, upgrade diagnostics, backfill, and constraints
-- =============================================================================

-- Step 1: Ensure columns exist as nullable on existing/upgraded tables
ALTER TABLE clearance_requests
  ADD COLUMN IF NOT EXISTS template_code_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS template_name_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS academic_period_code_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS academic_period_label_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS student_program_id_snapshot BIGINT,
  ADD COLUMN IF NOT EXISTS student_program_code_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS student_program_name_snapshot TEXT;

ALTER TABLE clearance_requirement_records
  ADD COLUMN IF NOT EXISTS requirement_definition_id BIGINT,
  ADD COLUMN IF NOT EXISTS requirement_code_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS requirement_name_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS is_mandatory_snapshot BOOLEAN,
  ADD COLUMN IF NOT EXISTS remark_required_on_reject_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS applicable_program_id_snapshot BIGINT,
  ADD COLUMN IF NOT EXISTS applicable_program_code_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS applicable_program_name_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS office_code_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS office_name_snapshot TEXT;

DO $$
DECLARE
  v_rec RECORD;
  v_count INT;
  v_conname TEXT;
  v_table TEXT;
  v_reftable TEXT;
  v_col TEXT;
  v_refcol TEXT;
  v_expected_expr TEXT;
  v_fk_match BOOLEAN;
  v_chk_match BOOLEAN;
BEGIN
  -- -------------------------------------------------------------------------
  -- STEP 1: Partial and incomplete snapshot diagnostics (Section 4.2)
  -- -------------------------------------------------------------------------

  -- Check clearance_requests
  -- Sentinel: template_code_snapshot IS NULL
  FOR v_rec IN
    SELECT id,
           template_code_snapshot,
           template_name_snapshot,
           academic_period_code_snapshot,
           academic_period_label_snapshot,
           student_program_id_snapshot,
           student_program_code_snapshot,
           student_program_name_snapshot
      FROM clearance_requests
     ORDER BY id
  LOOP
    IF v_rec.template_code_snapshot IS NULL THEN
      -- Partial snapshot check: sentinel is NULL but any other snapshot column is NOT NULL
      IF v_rec.template_name_snapshot IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'template_name_snapshot';
      ELSIF v_rec.academic_period_code_snapshot IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'academic_period_code_snapshot';
      ELSIF v_rec.academic_period_label_snapshot IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'academic_period_label_snapshot';
      ELSIF v_rec.student_program_id_snapshot IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'student_program_id_snapshot';
      ELSIF v_rec.student_program_code_snapshot IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'student_program_code_snapshot';
      ELSIF v_rec.student_program_name_snapshot IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'student_program_name_snapshot';
      END IF;
    ELSE
      -- Incomplete snapshot check: sentinel is NOT NULL but any other required snapshot column IS NULL
      IF v_rec.template_name_snapshot IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'template_name_snapshot';
      ELSIF v_rec.academic_period_code_snapshot IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'academic_period_code_snapshot';
      ELSIF v_rec.academic_period_label_snapshot IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'academic_period_label_snapshot';
      ELSIF v_rec.student_program_id_snapshot IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'student_program_id_snapshot';
      ELSIF v_rec.student_program_code_snapshot IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'student_program_code_snapshot';
      ELSIF v_rec.student_program_name_snapshot IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'student_program_name_snapshot';
      END IF;
    END IF;
  END LOOP;

  -- Check clearance_requirement_records
  -- Sentinel: requirement_code_snapshot IS NULL
  FOR v_rec IN
    SELECT id,
           requirement_definition_id,
           requirement_code_snapshot,
           requirement_name_snapshot,
           is_mandatory_snapshot,
           remark_required_on_reject_snapshot,
           applicable_program_id_snapshot,
           applicable_program_code_snapshot,
           applicable_program_name_snapshot,
           office_code_snapshot,
           office_name_snapshot
      FROM clearance_requirement_records
     ORDER BY id
  LOOP
    -- Check applicability group consistency regardless of sentinel: exactly 1 or 2 populated is invalid
    v_count := (CASE WHEN v_rec.applicable_program_id_snapshot IS NOT NULL THEN 1 ELSE 0 END) +
               (CASE WHEN v_rec.applicable_program_code_snapshot IS NOT NULL THEN 1 ELSE 0 END) +
               (CASE WHEN v_rec.applicable_program_name_snapshot IS NOT NULL THEN 1 ELSE 0 END);
    IF v_count IN (1, 2) THEN
      RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, inconsistent applicability snapshot triple', v_rec.id;
    END IF;

    IF v_rec.requirement_code_snapshot IS NULL THEN
      -- Partial snapshot check: sentinel is NULL but any other snapshot column is NOT NULL
      IF v_rec.requirement_definition_id IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'requirement_definition_id';
      ELSIF v_rec.requirement_name_snapshot IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'requirement_name_snapshot';
      ELSIF v_rec.is_mandatory_snapshot IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'is_mandatory_snapshot';
      ELSIF v_rec.remark_required_on_reject_snapshot IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'remark_required_on_reject_snapshot';
      ELSIF v_count = 3 THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, partial snapshot: applicability columns are populated while sentinel is NULL', v_rec.id;
      ELSIF v_rec.office_code_snapshot IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'office_code_snapshot';
      ELSIF v_rec.office_name_snapshot IS NOT NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, partial snapshot: column % is populated while sentinel is NULL', v_rec.id, 'office_name_snapshot';
      END IF;
    ELSE
      -- Incomplete snapshot check: sentinel is NOT NULL but any required snapshot column IS NULL
      IF v_rec.requirement_definition_id IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'requirement_definition_id';
      ELSIF v_rec.requirement_name_snapshot IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'requirement_name_snapshot';
      ELSIF v_rec.is_mandatory_snapshot IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'is_mandatory_snapshot';
      ELSIF v_rec.remark_required_on_reject_snapshot IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'remark_required_on_reject_snapshot';
      ELSIF v_rec.office_code_snapshot IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'office_code_snapshot';
      ELSIF v_rec.office_name_snapshot IS NULL THEN
        RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, incomplete snapshot: column % is NULL', v_rec.id, 'office_name_snapshot';
      END IF;
    END IF;
  END LOOP;

  -- -------------------------------------------------------------------------
  -- STEP 2: Legacy source diagnostics (Section 4.3)
  -- -------------------------------------------------------------------------

  -- For clearance_requests eligible for backfill (template_code_snapshot IS NULL)
  FOR v_rec IN
    SELECT cr.id, cr.template_id, cr.academic_period_id, cr.student_profile_id
      FROM clearance_requests cr
     WHERE cr.template_code_snapshot IS NULL
     ORDER BY cr.id
  LOOP
    -- Unresolved template
    IF NOT EXISTS (SELECT 1 FROM clearance_templates ct WHERE ct.id = v_rec.template_id) THEN
      RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, unresolved source: %', v_rec.id, 'template_id';
    END IF;
    -- Unresolved academic period
    IF NOT EXISTS (SELECT 1 FROM academic_periods ap WHERE ap.id = v_rec.academic_period_id) THEN
      RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, unresolved source: %', v_rec.id, 'academic_period_id';
    END IF;
    -- Unresolved student profile
    IF NOT EXISTS (SELECT 1 FROM student_profiles sp WHERE sp.id = v_rec.student_profile_id) THEN
      RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, unresolved source: %', v_rec.id, 'student_profile_id';
    END IF;
    -- Unresolved student program
    IF NOT EXISTS (
      SELECT 1 FROM student_profiles sp
        JOIN programs p ON p.id = sp.program_id
       WHERE sp.id = v_rec.student_profile_id
    ) THEN
      RAISE EXCEPTION 'Diagnostic error: table clearance_requests, row_id %, unresolved source: %', v_rec.id, 'student_program_id';
    END IF;
  END LOOP;

  -- For clearance_requirement_records eligible for backfill (requirement_code_snapshot IS NULL)
  FOR v_rec IN
    SELECT crr.id, crr.template_requirement_id, crr.office_id
      FROM clearance_requirement_records crr
     WHERE crr.requirement_code_snapshot IS NULL
     ORDER BY crr.id
  LOOP
    -- Unresolved template requirement
    IF NOT EXISTS (SELECT 1 FROM template_requirements tr WHERE tr.id = v_rec.template_requirement_id) THEN
      RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, unresolved source: %', v_rec.id, 'template_requirement_id';
    END IF;
    -- Unresolved requirement definition
    IF NOT EXISTS (
      SELECT 1 FROM template_requirements tr
        JOIN requirement_definitions rd ON rd.id = tr.requirement_definition_id
       WHERE tr.id = v_rec.template_requirement_id
    ) THEN
      RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, unresolved source: %', v_rec.id, 'requirement_definition_id';
    END IF;
    -- Unresolved assigned office
    IF NOT EXISTS (SELECT 1 FROM offices o WHERE o.id = v_rec.office_id) THEN
      RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, unresolved source: %', v_rec.id, 'office_id';
    END IF;
    -- Unresolved specific applicable program (when applicable_program_id IS NOT NULL)
    IF EXISTS (
      SELECT 1 FROM template_requirements tr
       WHERE tr.id = v_rec.template_requirement_id AND tr.applicable_program_id IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM programs p WHERE p.id = tr.applicable_program_id)
    ) THEN
      RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, unresolved source: %', v_rec.id, 'applicable_program_id';
    END IF;
    -- Invalid rejection policy
    IF EXISTS (
      SELECT 1 FROM template_requirements tr
       WHERE tr.id = v_rec.template_requirement_id
         AND tr.remark_required_on_reject NOT IN ('UNSPECIFIED', 'OPTIONAL', 'REQUIRED')
    ) THEN
      RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records, row_id %, invalid policy value: %', v_rec.id, 'remark_required_on_reject';
    END IF;
  END LOOP;

  -- -------------------------------------------------------------------------
  -- STEP 3: Backfill wholly unpopulated legacy rows (Section 4.3)
  -- -------------------------------------------------------------------------

  -- Backfill clearance_requests
  UPDATE clearance_requests cr
     SET template_code_snapshot = ct.code,
         template_name_snapshot = ct.name,
         academic_period_code_snapshot = ap.code,
         academic_period_label_snapshot = ap.label,
         student_program_id_snapshot = sp.program_id,
         student_program_code_snapshot = p.code,
         student_program_name_snapshot = p.name
    FROM clearance_templates ct,
         academic_periods ap,
         student_profiles sp,
         programs p
   WHERE cr.template_code_snapshot IS NULL
     AND ct.id = cr.template_id
     AND ap.id = cr.academic_period_id
     AND sp.id = cr.student_profile_id
     AND p.id = sp.program_id;

  -- Backfill clearance_requirement_records
  UPDATE clearance_requirement_records crr
     SET requirement_definition_id = tr.requirement_definition_id,
         requirement_code_snapshot = rd.code,
         requirement_name_snapshot = rd.name,
         is_mandatory_snapshot = tr.is_mandatory,
         remark_required_on_reject_snapshot = tr.remark_required_on_reject,
         applicable_program_id_snapshot = tr.applicable_program_id,
         applicable_program_code_snapshot = p.code,
         applicable_program_name_snapshot = p.name,
         office_code_snapshot = o.code,
         office_name_snapshot = o.name
    FROM template_requirements tr
    JOIN requirement_definitions rd ON rd.id = tr.requirement_definition_id
    LEFT JOIN programs p ON p.id = tr.applicable_program_id,
         offices o
   WHERE crr.requirement_code_snapshot IS NULL
     AND tr.id = crr.template_requirement_id
     AND o.id = crr.office_id;

  -- -------------------------------------------------------------------------
  -- STEP 4: Post-backfill verification (Section 4.1 Step 5)
  -- -------------------------------------------------------------------------

  IF EXISTS (
    SELECT 1 FROM clearance_requests
     WHERE template_code_snapshot IS NULL
        OR template_name_snapshot IS NULL
        OR academic_period_code_snapshot IS NULL
        OR academic_period_label_snapshot IS NULL
        OR student_program_id_snapshot IS NULL
        OR student_program_code_snapshot IS NULL
        OR student_program_name_snapshot IS NULL
  ) THEN
    RAISE EXCEPTION 'Diagnostic error: table clearance_requests contains unpopulated snapshot fields after backfill';
  END IF;

  IF EXISTS (
    SELECT 1 FROM clearance_requirement_records
     WHERE requirement_definition_id IS NULL
        OR requirement_code_snapshot IS NULL
        OR requirement_name_snapshot IS NULL
        OR is_mandatory_snapshot IS NULL
        OR remark_required_on_reject_snapshot IS NULL
        OR office_code_snapshot IS NULL
        OR office_name_snapshot IS NULL
  ) THEN
    RAISE EXCEPTION 'Diagnostic error: table clearance_requirement_records contains unpopulated required snapshot fields after backfill';
  END IF;

  -- -------------------------------------------------------------------------
  -- STEP 5: Repeatable constraint creation & verification (Section 4.4)
  -- -------------------------------------------------------------------------

  -- Foreign key 1: clearance_requests(student_program_id_snapshot) -> programs(id)
  v_conname := 'clearance_requests_student_program_id_snapshot_fkey';
  v_table := 'clearance_requests';
  v_col := 'student_program_id_snapshot';
  v_reftable := 'programs';
  v_refcol := 'id';

  SELECT (
    c.contype = 'f' AND
    c.confupdtype = 'a' AND
    c.confdeltype = 'r' AND
    c.confmatchtype = 's' AND
    c.conrelid = v_table::regclass AND
    c.confrelid = v_reftable::regclass AND
    c.convalidated = TRUE AND
    c.condeferrable = FALSE AND
    c.condeferred = FALSE AND
    ARRAY(SELECT a.attname::text FROM unnest(c.conkey) k JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k) = ARRAY[v_col] AND
    ARRAY(SELECT a.attname::text FROM unnest(c.confkey) k JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k) = ARRAY[v_refcol]
  ) INTO v_fk_match
  FROM pg_constraint c
  WHERE c.conname = v_conname AND c.conrelid = v_table::regclass;

  IF v_fk_match IS NULL THEN
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I(%I) ON DELETE RESTRICT',
                   v_table, v_conname, v_col, v_reftable, v_refcol);
  ELSIF v_fk_match = FALSE THEN
    RAISE EXCEPTION 'Diagnostic error: constraint % exists with mismatched definition', v_conname;
  END IF;

  -- Foreign key 2: clearance_requirement_records(requirement_definition_id) -> requirement_definitions(id)
  v_conname := 'clearance_requirement_records_requirement_definition_id_fkey';
  v_table := 'clearance_requirement_records';
  v_col := 'requirement_definition_id';
  v_reftable := 'requirement_definitions';
  v_refcol := 'id';

  SELECT (
    c.contype = 'f' AND
    c.confupdtype = 'a' AND
    c.confdeltype = 'r' AND
    c.confmatchtype = 's' AND
    c.conrelid = v_table::regclass AND
    c.confrelid = v_reftable::regclass AND
    c.convalidated = TRUE AND
    c.condeferrable = FALSE AND
    c.condeferred = FALSE AND
    ARRAY(SELECT a.attname::text FROM unnest(c.conkey) k JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k) = ARRAY[v_col] AND
    ARRAY(SELECT a.attname::text FROM unnest(c.confkey) k JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k) = ARRAY[v_refcol]
  ) INTO v_fk_match
  FROM pg_constraint c
  WHERE c.conname = v_conname AND c.conrelid = v_table::regclass;

  IF v_fk_match IS NULL THEN
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I(%I) ON DELETE RESTRICT',
                   v_table, v_conname, v_col, v_reftable, v_refcol);
  ELSIF v_fk_match = FALSE THEN
    RAISE EXCEPTION 'Diagnostic error: constraint % exists with mismatched definition', v_conname;
  END IF;

  -- Foreign key 3: clearance_requirement_records(applicable_program_id_snapshot) -> programs(id)
  v_conname := 'clearance_requirement_records_applicable_prog_snapshot_fkey';
  v_table := 'clearance_requirement_records';
  v_col := 'applicable_program_id_snapshot';
  v_reftable := 'programs';
  v_refcol := 'id';

  SELECT (
    c.contype = 'f' AND
    c.confupdtype = 'a' AND
    c.confdeltype = 'r' AND
    c.confmatchtype = 's' AND
    c.conrelid = v_table::regclass AND
    c.confrelid = v_reftable::regclass AND
    c.convalidated = TRUE AND
    c.condeferrable = FALSE AND
    c.condeferred = FALSE AND
    ARRAY(SELECT a.attname::text FROM unnest(c.conkey) k JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k) = ARRAY[v_col] AND
    ARRAY(SELECT a.attname::text FROM unnest(c.confkey) k JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k) = ARRAY[v_refcol]
  ) INTO v_fk_match
  FROM pg_constraint c
  WHERE c.conname = v_conname AND c.conrelid = v_table::regclass;

  IF v_fk_match IS NULL THEN
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I(%I) ON DELETE RESTRICT',
                   v_table, v_conname, v_col, v_reftable, v_refcol);
  ELSIF v_fk_match = FALSE THEN
    RAISE EXCEPTION 'Diagnostic error: constraint % exists with mismatched definition', v_conname;
  END IF;

  -- Check constraint 1: remark_required_on_reject_snapshot IN ('UNSPECIFIED', 'OPTIONAL', 'REQUIRED')
  v_conname := 'clearance_requirement_records_remark_required_on_reject_check';
  v_table := 'clearance_requirement_records';

  CREATE TEMP TABLE _td_r09_ref_remark (
    remark_required_on_reject_snapshot TEXT,
    CONSTRAINT _td_r09_ref_remark_chk CHECK (remark_required_on_reject_snapshot IN ('UNSPECIFIED', 'OPTIONAL', 'REQUIRED'))
  ) ON COMMIT DROP;
  SELECT pg_get_expr(conbin, conrelid) INTO v_expected_expr
    FROM pg_constraint
   WHERE conname = '_td_r09_ref_remark_chk' AND conrelid = '_td_r09_ref_remark'::regclass;
  DROP TABLE _td_r09_ref_remark;

  SELECT (
    c.contype = 'c' AND
    c.convalidated = TRUE AND
    c.condeferrable = FALSE AND
    c.condeferred = FALSE AND
    c.connoinherit = FALSE AND
    COALESCE(pg_get_expr(c.conbin, c.conrelid) = v_expected_expr, FALSE)
  ) INTO v_chk_match
    FROM pg_constraint c
   WHERE c.conname = v_conname AND c.conrelid = v_table::regclass;

  IF v_chk_match IS NULL THEN
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (remark_required_on_reject_snapshot IN (''UNSPECIFIED'', ''OPTIONAL'', ''REQUIRED''))',
                   v_table, v_conname);
  ELSIF v_chk_match = FALSE THEN
    RAISE EXCEPTION 'Diagnostic error: constraint % exists with mismatched definition', v_conname;
  END IF;

  -- Check constraint 2: applicability snapshot consistency
  v_conname := 'clearance_requirement_records_applicability_snapshot_check';
  v_table := 'clearance_requirement_records';

  CREATE TEMP TABLE _td_r09_ref_app (
    applicable_program_id_snapshot BIGINT,
    applicable_program_code_snapshot TEXT,
    applicable_program_name_snapshot TEXT,
    CONSTRAINT _td_r09_ref_app_chk CHECK (
      (applicable_program_id_snapshot IS NULL AND applicable_program_code_snapshot IS NULL AND applicable_program_name_snapshot IS NULL)
      OR
      (applicable_program_id_snapshot IS NOT NULL AND applicable_program_code_snapshot IS NOT NULL AND applicable_program_name_snapshot IS NOT NULL)
    )
  ) ON COMMIT DROP;
  SELECT pg_get_expr(conbin, conrelid) INTO v_expected_expr
    FROM pg_constraint
   WHERE conname = '_td_r09_ref_app_chk' AND conrelid = '_td_r09_ref_app'::regclass;
  DROP TABLE _td_r09_ref_app;

  SELECT (
    c.contype = 'c' AND
    c.convalidated = TRUE AND
    c.condeferrable = FALSE AND
    c.condeferred = FALSE AND
    c.connoinherit = FALSE AND
    COALESCE(pg_get_expr(c.conbin, c.conrelid) = v_expected_expr, FALSE)
  ) INTO v_chk_match
    FROM pg_constraint c
   WHERE c.conname = v_conname AND c.conrelid = v_table::regclass;

  IF v_chk_match IS NULL THEN
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (
      (applicable_program_id_snapshot IS NULL AND applicable_program_code_snapshot IS NULL AND applicable_program_name_snapshot IS NULL)
      OR
      (applicable_program_id_snapshot IS NOT NULL AND applicable_program_code_snapshot IS NOT NULL AND applicable_program_name_snapshot IS NOT NULL)
    )', v_table, v_conname);
  ELSIF v_chk_match = FALSE THEN
    RAISE EXCEPTION 'Diagnostic error: constraint % exists with mismatched definition', v_conname;
  END IF;

  -- -------------------------------------------------------------------------
  -- STEP 6: Apply NOT NULL constraints (Section 4.1 Step 7)
  -- -------------------------------------------------------------------------
  ALTER TABLE clearance_requests
    ALTER COLUMN template_code_snapshot SET NOT NULL,
    ALTER COLUMN template_name_snapshot SET NOT NULL,
    ALTER COLUMN academic_period_code_snapshot SET NOT NULL,
    ALTER COLUMN academic_period_label_snapshot SET NOT NULL,
    ALTER COLUMN student_program_id_snapshot SET NOT NULL,
    ALTER COLUMN student_program_code_snapshot SET NOT NULL,
    ALTER COLUMN student_program_name_snapshot SET NOT NULL;

  ALTER TABLE clearance_requirement_records
    ALTER COLUMN requirement_definition_id SET NOT NULL,
    ALTER COLUMN requirement_code_snapshot SET NOT NULL,
    ALTER COLUMN requirement_name_snapshot SET NOT NULL,
    ALTER COLUMN is_mandatory_snapshot SET NOT NULL,
    ALTER COLUMN remark_required_on_reject_snapshot SET NOT NULL,
    ALTER COLUMN office_code_snapshot SET NOT NULL,
    ALTER COLUMN office_name_snapshot SET NOT NULL;

END $$;
