import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import dotenv from 'dotenv';
import { assertLocalDatabaseTarget } from '../src/db-safety.js';
import { applySchemaTransactional } from '../src/schema-runner.js';
import { extractCatalogMetadata, compareCatalogs } from './catalog-comparator.js';

const here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(here, '../.env') });
const devUrl = new URL(process.env.DATABASE_URL);

const freshUrl = new URL(devUrl.toString());
freshUrl.pathname = '/cdcms_td_r09_fresh_test';
assertLocalDatabaseTarget(freshUrl.toString(), {
  requiredSuffix: '_test',
  confirmationName: 'ALLOW_TEST_DATABASE_RESET',
  confirmationValue: 'YES'
});

const legacyUrl = new URL(devUrl.toString());
legacyUrl.pathname = '/cdcms_td_r09_legacy_test';
assertLocalDatabaseTarget(legacyUrl.toString(), {
  requiredSuffix: '_test',
  confirmationName: 'ALLOW_TEST_DATABASE_RESET',
  confirmationValue: 'YES'
});

const freshPool = new pg.Pool({ connectionString: freshUrl.toString() });
const legacyPool = new pg.Pool({ connectionString: legacyUrl.toString() });

async function assertRequiredCheckConstraints(client) {
  const expectedChecks = [
    {
      tableName: 'clearance_requirement_records',
      conname: 'clearance_requirement_records_remark_required_on_reject_check',
      expectedExpr: "(remark_required_on_reject_snapshot = ANY (ARRAY['UNSPECIFIED'::text, 'OPTIONAL'::text, 'REQUIRED'::text]))"
    },
    {
      tableName: 'clearance_requirement_records',
      conname: 'clearance_requirement_records_applicability_snapshot_check',
      expectedExpr: '(((applicable_program_id_snapshot IS NULL) AND (applicable_program_code_snapshot IS NULL) AND (applicable_program_name_snapshot IS NULL)) OR ((applicable_program_id_snapshot IS NOT NULL) AND (applicable_program_code_snapshot IS NOT NULL) AND (applicable_program_name_snapshot IS NOT NULL)))'
    },
    {
      tableName: 'processing_history_events',
      conname: 'processing_history_events_remark_length_check',
      expectedExpr: '((remark IS NULL) OR (char_length(remark) <= 1000))'
    }
  ];

  const { rows } = await client.query(`
    SELECT c.conname,
           c.contype,
           c.convalidated,
           c.condeferrable,
           c.condeferred,
           c.connoinherit,
           c.conrelid::regclass::text AS table_name,
           pg_get_expr(c.conbin, c.conrelid) AS check_expr
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
     WHERE n.nspname = 'public'
       AND c.conname = ANY($1::text[])
     ORDER BY c.conname
  `, [expectedChecks.map((item) => item.conname)]);

  const byName = new Map(rows.map((row) => [row.conname, row]));
  for (const expected of expectedChecks) {
    const actual = byName.get(expected.conname);
    assert.ok(actual, `Required CHECK constraint ${expected.conname} must exist.`);
    assert.equal(actual.table_name, expected.tableName, `Constraint ${expected.conname} must belong to ${expected.tableName}.`);
    assert.equal(actual.contype, 'c', `Constraint ${expected.conname} must have contype = 'c' (CHECK constraint).`);
    assert.equal(actual.convalidated, true, `Constraint ${expected.conname} must have convalidated = TRUE.`);
    assert.equal(actual.condeferrable, false, `Constraint ${expected.conname} must not be deferrable.`);
    assert.equal(actual.condeferred, false, `Constraint ${expected.conname} must not be deferred.`);
    assert.equal(actual.connoinherit, false, `Constraint ${expected.conname} must not be NO INHERIT.`);
    assert.equal(actual.check_expr, expected.expectedExpr, `Constraint ${expected.conname} definition mismatch.`);
  }
}

describe('TD-R09 Fresh Schema Creation (cdcms_td_r09_fresh_test)', () => {
  before(async () => {
    const cur = await freshPool.query('SELECT current_database() AS name');
    assert.equal(cur.rows[0].name, 'cdcms_td_r09_fresh_test');
  });

  test('Fresh schema creates all TD-R09 snapshot columns, constraints, and repeatable structure', async () => {
    const client = await freshPool.connect();
    try {
      await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
      const res = await applySchemaTransactional(client);
      assert.equal(res.success, true);

      // Verify clearance_requests snapshot columns exist and are NOT NULL
      const reqCols = await client.query(`
        SELECT column_name, data_type, is_nullable
          FROM information_schema.columns
         WHERE table_name = 'clearance_requests'
           AND column_name LIKE '%snapshot%'
         ORDER BY column_name;
      `);
      assert.equal(reqCols.rows.length, 7);
      for (const row of reqCols.rows) {
        assert.equal(row.is_nullable, 'NO', `Column ${row.column_name} must be NOT NULL`);
      }

      // Verify clearance_requirement_records snapshot columns
      const recCols = await client.query(`
        SELECT column_name, data_type, is_nullable
          FROM information_schema.columns
         WHERE table_name = 'clearance_requirement_records'
           AND (column_name LIKE '%snapshot%' OR column_name = 'requirement_definition_id')
         ORDER BY column_name;
      `);
      assert.equal(recCols.rows.length, 11);
      const nullableAllowed = new Set([
        'applicable_program_id_snapshot',
        'applicable_program_code_snapshot',
        'applicable_program_name_snapshot',
        'requirement_instructions_snapshot'
      ]);
      for (const row of recCols.rows) {
        if (nullableAllowed.has(row.column_name)) {
          assert.equal(row.is_nullable, 'YES', `Column ${row.column_name} should be nullable`);
        } else {
          assert.equal(row.is_nullable, 'NO', `Column ${row.column_name} must be NOT NULL`);
        }
      }

      // Verify required CHECK constraints are CHECKs, convalidated = TRUE, with expected definitions
      await assertRequiredCheckConstraints(client);

      // Verify repeated schema application is idempotent
      const res2 = await applySchemaTransactional(client);
      assert.equal(res2.success, true);
      await assertRequiredCheckConstraints(client);
    } finally {
      client.release();
    }
  });
});

describe('TD-R09 Authentic Legacy Upgrade and Backfill (cdcms_td_r09_legacy_test)', () => {
  before(async () => {
    const cur = await legacyPool.query('SELECT current_database() AS name');
    assert.equal(cur.rows[0].name, 'cdcms_td_r09_legacy_test');
  });

  test('Authentic legacy database upgrades, backfills snapshots, preserves history, and matches fresh catalog', async () => {
    const client = await legacyPool.connect();
    try {
      await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');

      // 1. Apply authentic legacy schema (blob: 15455dbec4939ff43cd9ad04c43c2db3354584e1)
      const legacySql = await readFile(join(here, 'fixtures/legacy_schema.sql'), 'utf8');
      await client.query(legacySql);

      // Verify legacy schema lacks all snapshot columns
      const checkOldCols = await client.query(`
        SELECT column_name FROM information_schema.columns
         WHERE table_schema = 'public' AND column_name LIKE '%snapshot%';
      `);
      assert.equal(checkOldCols.rows.length, 0, 'Authentic legacy schema must not contain any snapshot column.');

      // 2. Insert representative legacy fixtures
      await client.query(`
        INSERT INTO role_catalog (name) VALUES ('Student'), ('Administrative Office Personnel'), ('System Administrator');
        INSERT INTO user_accounts (username, display_name, password_hash)
        VALUES ('stu1', 'Student One', 'dummy_hash'), ('rev1', 'Reviewer One', 'dummy_hash');
        INSERT INTO user_role_assignments (user_id, role_id)
        SELECT u.id, r.id FROM user_accounts u, role_catalog r WHERE u.username='stu1' AND r.name='Student';
        INSERT INTO user_role_assignments (user_id, role_id)
        SELECT u.id, r.id FROM user_accounts u, role_catalog r WHERE u.username='rev1' AND r.name='Administrative Office Personnel';

        INSERT INTO academic_periods (code, label) VALUES ('2026-1S', 'First Semester 2026');
        INSERT INTO programs (code, name) VALUES ('BSCS', 'Computer Science'), ('BSIT', 'Information Technology');
        INSERT INTO offices (code, name) VALUES ('REG', 'Registrar'), ('LIB', 'Library');
        INSERT INTO office_staff_assignments (user_id, office_id)
        SELECT u.id, o.id FROM user_accounts u, offices o WHERE u.username='rev1' AND o.code='REG';

        INSERT INTO student_profiles (user_id, student_number, full_name, program_id)
        SELECT u.id, 'SN-2026-001', 'Student One', p.id FROM user_accounts u, programs p WHERE u.username='stu1' AND p.code='BSCS';

        INSERT INTO requirement_definitions (code, name, office_id)
        SELECT 'DEF-CLEAR', 'Library Clearance', o.id FROM offices o WHERE o.code='LIB';
        INSERT INTO requirement_definitions (code, name, office_id)
        SELECT 'DEF-TRANS', 'Official Transcript', o.id FROM offices o WHERE o.code='REG';

        INSERT INTO clearance_templates (code, name, academic_period_id)
        SELECT 'TMPL-2026', 'Graduation Template', ap.id FROM academic_periods ap WHERE ap.code='2026-1S';

        -- TR1: All-program requirement
        INSERT INTO template_requirements (template_id, requirement_definition_id, is_mandatory, remark_required_on_reject, applicable_program_id)
        SELECT t.id, d.id, TRUE, 'REQUIRED', NULL
          FROM clearance_templates t, requirement_definitions d
         WHERE t.code='TMPL-2026' AND d.code='DEF-CLEAR';

        -- TR2: Specific-program requirement (BSCS)
        INSERT INTO template_requirements (template_id, requirement_definition_id, is_mandatory, remark_required_on_reject, applicable_program_id)
        SELECT t.id, d.id, FALSE, 'OPTIONAL', p.id
          FROM clearance_templates t, requirement_definitions d, programs p
         WHERE t.code='TMPL-2026' AND d.code='DEF-TRANS' AND p.code='BSCS';

        -- Legacy clearance_request
        INSERT INTO clearance_requests (student_profile_id, template_id, academic_period_id)
        SELECT sp.id, t.id, ap.id
          FROM student_profiles sp, clearance_templates t, academic_periods ap
         WHERE sp.student_number='SN-2026-001' AND t.code='TMPL-2026' AND ap.code='2026-1S';

        -- Legacy requirement records
        INSERT INTO clearance_requirement_records (clearance_request_id, template_requirement_id, office_id, status)
        SELECT cr.id, tr.id, o.id, 'Pending'
          FROM clearance_requests cr, template_requirements tr, requirement_definitions rd, offices o
         WHERE rd.id = tr.requirement_definition_id AND rd.code='DEF-CLEAR' AND o.code='LIB';

        INSERT INTO clearance_requirement_records (clearance_request_id, template_requirement_id, office_id, status)
        SELECT cr.id, tr.id, o.id, 'Approved'
          FROM clearance_requests cr, template_requirements tr, requirement_definitions rd, offices o
         WHERE rd.id = tr.requirement_definition_id AND rd.code='DEF-TRANS' AND o.code='REG';

        -- Legacy processing history event
        INSERT INTO processing_history_events (requirement_record_id, actor_user_id, previous_status, new_status, remark)
        SELECT crr.id, u.id, 'Pending', 'Approved', 'Authentic legacy event remark'
          FROM clearance_requirement_records crr, user_accounts u
         WHERE crr.status='Approved' AND u.username='rev1';
      `);

      // 3. Apply updated schema to upgrade legacy database
      await applySchemaTransactional(client);

      // 4. Verify all 7 request snapshot columns are backfilled accurately
      const reqRow = (await client.query('SELECT * FROM clearance_requests')).rows[0];
      assert.equal(reqRow.template_code_snapshot, 'TMPL-2026');
      assert.equal(reqRow.template_name_snapshot, 'Graduation Template');
      assert.equal(reqRow.academic_period_code_snapshot, '2026-1S');
      assert.equal(reqRow.academic_period_label_snapshot, 'First Semester 2026');
      assert.equal(reqRow.student_program_code_snapshot, 'BSCS');
      assert.equal(reqRow.student_program_name_snapshot, 'Computer Science');

      // 5. Verify requirement records backfill
      const recRows = (await client.query(`
        SELECT crr.*, rd.code AS def_code
          FROM clearance_requirement_records crr
          JOIN requirement_definitions rd ON rd.id = crr.requirement_definition_id
         ORDER BY crr.id
      `)).rows;
      assert.equal(recRows.length, 2);

      // Record 1 (all-program requirement):
      const recAll = recRows.find((r) => r.def_code === 'DEF-CLEAR');
      assert.equal(recAll.requirement_code_snapshot, 'DEF-CLEAR');
      assert.equal(recAll.requirement_name_snapshot, 'Library Clearance');
      assert.equal(recAll.is_mandatory_snapshot, true);
      assert.equal(recAll.remark_required_on_reject_snapshot, 'REQUIRED');
      assert.equal(recAll.office_code_snapshot, 'LIB');
      assert.equal(recAll.office_name_snapshot, 'Library');
      assert.equal(recAll.applicable_program_id_snapshot, null);
      assert.equal(recAll.applicable_program_code_snapshot, null);
      assert.equal(recAll.applicable_program_name_snapshot, null);

      // Record 2 (specific-program requirement):
      const recSpec = recRows.find((r) => r.def_code === 'DEF-TRANS');
      assert.equal(recSpec.requirement_code_snapshot, 'DEF-TRANS');
      assert.equal(recSpec.requirement_name_snapshot, 'Official Transcript');
      assert.equal(recSpec.is_mandatory_snapshot, false);
      assert.equal(recSpec.remark_required_on_reject_snapshot, 'OPTIONAL');
      assert.equal(recSpec.office_code_snapshot, 'REG');
      assert.equal(recSpec.office_name_snapshot, 'Registrar');
      assert.ok(recSpec.applicable_program_id_snapshot !== null);
      assert.equal(recSpec.applicable_program_code_snapshot, 'BSCS');
      assert.equal(recSpec.applicable_program_name_snapshot, 'Computer Science');

      // 6. Verify processing history event is preserved
      const histRows = (await client.query('SELECT * FROM processing_history_events')).rows;
      assert.equal(histRows.length, 1);
      assert.equal(histRows[0].remark, 'Authentic legacy event remark');
      assert.equal(histRows[0].previous_status, 'Pending');
      assert.equal(histRows[0].new_status, 'Approved');

      // 7. Mutate linked configuration and reapply schema: verify snapshots are NOT overwritten
      await client.query(`
        UPDATE clearance_templates SET name = 'MUTATED TEMPLATE NAME';
        UPDATE requirement_definitions SET name = 'MUTATED REQ NAME';
        UPDATE programs SET name = 'MUTATED PROGRAM NAME';
        UPDATE offices SET name = 'MUTATED OFFICE NAME';
        UPDATE academic_periods SET label = 'MUTATED PERIOD LABEL';
      `);

      await applySchemaTransactional(client);

      // Check request snapshots are still original
      const reqAfter = (await client.query('SELECT * FROM clearance_requests')).rows[0];
      assert.equal(reqAfter.template_name_snapshot, 'Graduation Template');
      assert.equal(reqAfter.academic_period_label_snapshot, 'First Semester 2026');
      assert.equal(reqAfter.student_program_name_snapshot, 'Computer Science');

      // Check requirement snapshots are still original
      const recAfter = (await client.query('SELECT * FROM clearance_requirement_records WHERE requirement_code_snapshot = $1', ['DEF-CLEAR'])).rows[0];
      assert.equal(recAfter.requirement_name_snapshot, 'Library Clearance');
      assert.equal(recAfter.office_name_snapshot, 'Library');

      // 8. Verify required CHECK constraints on upgraded DB
      await assertRequiredCheckConstraints(client);

      // 9. Catalog equivalence comparison against fresh DB
      const freshCatalog = await extractCatalogMetadata(freshPool);
      const upgradedCatalog = await extractCatalogMetadata(client);
      const comparison = compareCatalogs(freshCatalog, upgradedCatalog);
      assert.equal(
        comparison.equivalent,
        true,
        `Fresh and upgraded catalogs must be equivalent (ignoring ordinal position). Differences: ${JSON.stringify(comparison.differences)}`
      );
    } finally {
      client.release();
    }
  });

  after(async () => {
    await freshPool.end();
    await legacyPool.end();
  });
});
