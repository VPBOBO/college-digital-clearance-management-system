import test, { describe, before, beforeEach, after } from 'node:test';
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

// Build connection URLs for broken test db and matrix test db
const brokenUrl = new URL(devUrl.toString());
brokenUrl.pathname = '/cdcms_td_r09_broken_test';
assertLocalDatabaseTarget(brokenUrl.toString(), {
  requiredSuffix: '_test',
  confirmationName: 'ALLOW_TEST_DATABASE_RESET',
  confirmationValue: 'YES'
});

const matrixUrl = new URL(devUrl.toString());
matrixUrl.pathname = '/cdcms_td_r09_matrix_test';
assertLocalDatabaseTarget(matrixUrl.toString(), {
  requiredSuffix: '_test',
  confirmationName: 'ALLOW_TEST_DATABASE_RESET',
  confirmationValue: 'YES'
});

const brokenPool = new pg.Pool({ connectionString: brokenUrl.toString() });
const matrixPool = new pg.Pool({ connectionString: matrixUrl.toString() });

describe('TD-R09 Broken Legacy Fixture and Rollback (cdcms_td_r09_broken_test)', () => {
  before(async () => {
    const cur = await brokenPool.query('SELECT current_database() AS name');
    assert.equal(cur.rows[0].name, 'cdcms_td_r09_broken_test');
  });

  test('Broken legacy fixture with 1 FK removed fails safely and rolls back completely', async () => {
    const client = await brokenPool.connect();
    try {
      await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
      const brokenSql = await readFile(join(here, 'fixtures/broken_legacy_schema.sql'), 'utf8');
      await client.query(brokenSql);

      // Seed valid foundational data
      await client.query(`
        INSERT INTO role_catalog (name) VALUES ('Student');
        INSERT INTO user_accounts (username, display_name, password_hash) VALUES ('stu', 'Student', 'hash');
        INSERT INTO programs (code, name) VALUES ('BSCS', 'Computer Science');
        INSERT INTO student_profiles (user_id, student_number, full_name, program_id)
        SELECT u.id, 'SN-001', 'Student', p.id FROM user_accounts u, programs p;
        INSERT INTO academic_periods (code, label) VALUES ('2026-1S', 'Period 1');
        INSERT INTO clearance_templates (code, name, academic_period_id)
        SELECT 'T1', 'Template 1', ap.id FROM academic_periods ap;

        -- Insert broken clearance request with unresolvable academic_period_id = 999999
        -- Allowed because academic_period_id FK was removed in broken fixture
        INSERT INTO clearance_requests (student_profile_id, template_id, academic_period_id)
        SELECT sp.id, t.id, 999999 FROM student_profiles sp, clearance_templates t;
      `);

      // Snapshot catalog and row data before upgrade attempt
      const catalogBefore = await extractCatalogMetadata(client);
      const rowsBefore = (await client.query('SELECT * FROM clearance_requests')).rows;

      // Apply updated schema - MUST fail with diagnostic
      let errorThrown = null;
      try {
        await applySchemaTransactional(client);
      } catch (err) {
        errorThrown = err;
      }

      assert.ok(errorThrown, 'Expected schema application to fail on unresolvable legacy source.');
      assert.match(
        errorThrown.message,
        /Diagnostic error: table clearance_requests, row_id \d+, unresolved source: academic_period_id/,
        'Error message must identify table, row ID, and problematic column without leaking confidential values.'
      );

      // Verify full catalog rollback
      const catalogAfter = await extractCatalogMetadata(client);
      const catalogDiff = compareCatalogs(catalogBefore, catalogAfter);
      assert.equal(catalogDiff.equivalent, true, 'Catalog after rollback must be identical to catalog before.');

      // Verify row data rollback
      const rowsAfter = (await client.query('SELECT * FROM clearance_requests')).rows;
      assert.deepEqual(rowsAfter, rowsBefore, 'Row data after rollback must be identical to row data before.');
    } finally {
      client.release();
    }
  });
});

describe('TD-R09 Partial and Incomplete Snapshot Matrix (cdcms_td_r09_matrix_test)', () => {
  before(async () => {
    const cur = await matrixPool.query('SELECT current_database() AS name');
    assert.equal(cur.rows[0].name, 'cdcms_td_r09_matrix_test');
  });

  async function setupMatrixBase(client) {
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    const legacySql = await readFile(join(here, 'fixtures/legacy_schema.sql'), 'utf8');
    await client.query(legacySql);

    // Apply column additions (nullable) as done by schema upgrade before diagnostics
    await client.query(`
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

      INSERT INTO role_catalog (name) VALUES ('Student');
      INSERT INTO user_accounts (username, display_name, password_hash) VALUES ('stu', 'Student', 'hash');
      INSERT INTO programs (code, name) VALUES ('BSCS', 'Computer Science');
      INSERT INTO student_profiles (user_id, student_number, full_name, program_id)
      SELECT u.id, 'SN-001', 'Student', p.id FROM user_accounts u, programs p;
      INSERT INTO academic_periods (code, label) VALUES ('2026-1S', 'Period 1');
      INSERT INTO offices (code, name) VALUES ('OFF1', 'Office 1');
      INSERT INTO requirement_definitions (code, name, office_id)
      SELECT 'DEF1', 'Req 1', o.id FROM offices o;
      INSERT INTO clearance_templates (code, name, academic_period_id)
      SELECT 'T1', 'Template 1', ap.id FROM academic_periods ap;
      INSERT INTO template_requirements (template_id, requirement_definition_id, is_mandatory, remark_required_on_reject)
      SELECT t.id, d.id, TRUE, 'REQUIRED' FROM clearance_templates t, requirement_definitions d;
    `);
  }

  // Matrix tests for clearance_requests:
  // 6 partial cases (sentinel NULL, one other field populated)
  const reqSnapshotCols = [
    'template_name_snapshot',
    'academic_period_code_snapshot',
    'academic_period_label_snapshot',
    'student_program_id_snapshot',
    'student_program_code_snapshot',
    'student_program_name_snapshot'
  ];

  for (const col of reqSnapshotCols) {
    test(`Requests partial snapshot: sentinel NULL with ${col} populated aborts and rolls back`, async () => {
      const client = await matrixPool.connect();
      try {
        await setupMatrixBase(client);
        const dummyVal = col === 'student_program_id_snapshot' ? '1' : "'TEST_VAL'";
        await client.query(`
          INSERT INTO clearance_requests (
            student_profile_id, template_id, academic_period_id, ${col}
          )
          SELECT sp.id, t.id, ap.id, ${dummyVal}
            FROM student_profiles sp, clearance_templates t, academic_periods ap;
        `);

        const catBefore = await extractCatalogMetadata(client);
        const rowsBefore = (await client.query('SELECT * FROM clearance_requests')).rows;

        let err = null;
        try {
          await applySchemaTransactional(client);
        } catch (e) {
          err = e;
        }

        assert.ok(err, `Expected failure for partial snapshot on ${col}`);
        assert.match(
          err.message,
          new RegExp(`Diagnostic error: table clearance_requests, row_id \\d+, partial snapshot: column ${col} is populated while sentinel is NULL`)
        );

        const catAfter = await extractCatalogMetadata(client);
        assert.equal(compareCatalogs(catBefore, catAfter).equivalent, true);
        const rowsAfter = (await client.query('SELECT * FROM clearance_requests')).rows;
        assert.deepEqual(rowsAfter, rowsBefore);
      } finally {
        client.release();
      }
    });
  }

  // 6 incomplete cases (sentinel populated, one required field missing)
  for (const col of reqSnapshotCols) {
    test(`Requests incomplete snapshot: sentinel populated with ${col} NULL aborts and rolls back`, async () => {
      const client = await matrixPool.connect();
      try {
        await setupMatrixBase(client);
        // All fields populated except col
        const colsPopulated = ['template_code_snapshot'];
        const valsPopulated = ["'TMPL'"];
        for (const other of reqSnapshotCols) {
          if (other !== col) {
            colsPopulated.push(other);
            valsPopulated.push(other === 'student_program_id_snapshot' ? '1' : "'VAL'");
          }
        }
        await client.query(`
          INSERT INTO clearance_requests (
            student_profile_id, template_id, academic_period_id, ${colsPopulated.join(', ')}
          )
          SELECT sp.id, t.id, ap.id, ${valsPopulated.join(', ')}
            FROM student_profiles sp, clearance_templates t, academic_periods ap;
        `);

        const catBefore = await extractCatalogMetadata(client);
        const rowsBefore = (await client.query('SELECT * FROM clearance_requests')).rows;

        let err = null;
        try {
          await applySchemaTransactional(client);
        } catch (e) {
          err = e;
        }

        assert.ok(err, `Expected failure for incomplete snapshot missing ${col}`);
        assert.match(
          err.message,
          new RegExp(`Diagnostic error: table clearance_requests, row_id \\d+, incomplete snapshot: column ${col} is NULL`)
        );

        const catAfter = await extractCatalogMetadata(client);
        assert.equal(compareCatalogs(catBefore, catAfter).equivalent, true);
        const rowsAfter = (await client.query('SELECT * FROM clearance_requests')).rows;
        assert.deepEqual(rowsAfter, rowsBefore);
      } finally {
        client.release();
      }
    });
  }

  // Matrix tests for clearance_requirement_records:
  const recRequiredCols = [
    'requirement_definition_id',
    'requirement_name_snapshot',
    'is_mandatory_snapshot',
    'remark_required_on_reject_snapshot',
    'office_code_snapshot',
    'office_name_snapshot'
  ];

  // Partial snapshot: sentinel NULL, one other field populated
  for (const col of recRequiredCols) {
    test(`Records partial snapshot: sentinel NULL with ${col} populated aborts and rolls back`, async () => {
      const client = await matrixPool.connect();
      try {
        await setupMatrixBase(client);
        await client.query(`
          INSERT INTO clearance_requests (student_profile_id, template_id, academic_period_id)
          SELECT sp.id, t.id, ap.id FROM student_profiles sp, clearance_templates t, academic_periods ap;
        `);
        const dummyVal = col === 'requirement_definition_id' ? '1' : col === 'is_mandatory_snapshot' ? 'TRUE' : "'VAL'";
        await client.query(`
          INSERT INTO clearance_requirement_records (
            clearance_request_id, template_requirement_id, office_id, status, ${col}
          )
          SELECT cr.id, tr.id, o.id, 'Pending', ${dummyVal}
            FROM clearance_requests cr, template_requirements tr, offices o;
        `);

        const catBefore = await extractCatalogMetadata(client);
        const rowsBefore = (await client.query('SELECT * FROM clearance_requirement_records')).rows;

        let err = null;
        try {
          await applySchemaTransactional(client);
        } catch (e) {
          err = e;
        }

        assert.ok(err, `Expected failure for partial record snapshot on ${col}`);
        assert.match(
          err.message,
          new RegExp(`Diagnostic error: table clearance_requirement_records, row_id \\d+, partial snapshot: column ${col} is populated while sentinel is NULL`)
        );

        const catAfter = await extractCatalogMetadata(client);
        assert.equal(compareCatalogs(catBefore, catAfter).equivalent, true);
        const rowsAfter = (await client.query('SELECT * FROM clearance_requirement_records')).rows;
        assert.deepEqual(rowsAfter, rowsBefore);
      } finally {
        client.release();
      }
    });
  }

  // Incomplete snapshot: sentinel populated, one required field NULL
  for (const col of recRequiredCols) {
    test(`Records incomplete snapshot: sentinel populated with ${col} NULL aborts and rolls back`, async () => {
      const client = await matrixPool.connect();
      try {
        await setupMatrixBase(client);
        await client.query(`
          INSERT INTO clearance_requests (
            student_profile_id, template_id, academic_period_id,
            template_code_snapshot, template_name_snapshot, academic_period_code_snapshot,
            academic_period_label_snapshot, student_program_id_snapshot,
            student_program_code_snapshot, student_program_name_snapshot
          )
          SELECT sp.id, t.id, ap.id, 'T', 'T', 'P', 'P', p.id, 'P', 'P'
            FROM student_profiles sp, clearance_templates t, academic_periods ap, programs p;
        `);

        const colsPop = ['requirement_code_snapshot'];
        const valsPop = ["'CODE'"];
        for (const other of recRequiredCols) {
          if (other !== col) {
            colsPop.push(other);
            valsPop.push(
              other === 'requirement_definition_id' ? '1' :
              other === 'is_mandatory_snapshot' ? 'TRUE' :
              other === 'remark_required_on_reject_snapshot' ? "'REQUIRED'" : "'VAL'"
            );
          }
        }

        await client.query(`
          INSERT INTO clearance_requirement_records (
            clearance_request_id, template_requirement_id, office_id, status, ${colsPop.join(', ')}
          )
          SELECT cr.id, tr.id, o.id, 'Pending', ${valsPop.join(', ')}
            FROM clearance_requests cr, template_requirements tr, offices o;
        `);

        const catBefore = await extractCatalogMetadata(client);
        const rowsBefore = (await client.query('SELECT * FROM clearance_requirement_records')).rows;

        let err = null;
        try {
          await applySchemaTransactional(client);
        } catch (e) {
          err = e;
        }

        assert.ok(err, `Expected failure for incomplete record snapshot missing ${col}`);
        assert.match(
          err.message,
          new RegExp(`Diagnostic error: table clearance_requirement_records, row_id \\d+, incomplete snapshot: column ${col} is NULL`)
        );

        const catAfter = await extractCatalogMetadata(client);
        assert.equal(compareCatalogs(catBefore, catAfter).equivalent, true);
        const rowsAfter = (await client.query('SELECT * FROM clearance_requirement_records')).rows;
        assert.deepEqual(rowsAfter, rowsBefore);
      } finally {
        client.release();
      }
    });
  }

  // Partial applicability combinations (1 or 2 fields populated out of 3)
  const appCombos = [
    { id: '1', code: 'NULL', name: 'NULL' },
    { id: 'NULL', code: "'BSCS'", name: 'NULL' },
    { id: 'NULL', code: 'NULL', name: "'Computer Science'" },
    { id: '1', code: "'BSCS'", name: 'NULL' },
    { id: '1', code: 'NULL', name: "'Computer Science'" },
    { id: 'NULL', code: "'BSCS'", name: "'Computer Science'" }
  ];

  for (const combo of appCombos) {
    test(`Applicability partial combo (id=${combo.id}, code=${combo.code}, name=${combo.name}) aborts and rolls back`, async () => {
      const client = await matrixPool.connect();
      try {
        await setupMatrixBase(client);
        await client.query(`
          INSERT INTO clearance_requests (
            student_profile_id, template_id, academic_period_id,
            template_code_snapshot, template_name_snapshot, academic_period_code_snapshot,
            academic_period_label_snapshot, student_program_id_snapshot,
            student_program_code_snapshot, student_program_name_snapshot
          )
          SELECT sp.id, t.id, ap.id, 'T', 'T', 'P', 'P', p.id, 'P', 'P'
            FROM student_profiles sp, clearance_templates t, academic_periods ap, programs p;

          INSERT INTO clearance_requirement_records (
            clearance_request_id, template_requirement_id, office_id, status,
            requirement_definition_id, requirement_code_snapshot, requirement_name_snapshot,
            is_mandatory_snapshot, remark_required_on_reject_snapshot, office_code_snapshot, office_name_snapshot,
            applicable_program_id_snapshot, applicable_program_code_snapshot, applicable_program_name_snapshot
          )
          SELECT cr.id, tr.id, o.id, 'Pending',
                 1, 'CODE', 'NAME', TRUE, 'REQUIRED', 'OFF', 'OFF',
                 ${combo.id}, ${combo.code}, ${combo.name}
            FROM clearance_requests cr, template_requirements tr, offices o;
        `);

        const catBefore = await extractCatalogMetadata(client);
        const rowsBefore = (await client.query('SELECT * FROM clearance_requirement_records')).rows;

        let err = null;
        try {
          await applySchemaTransactional(client);
        } catch (e) {
          err = e;
        }

        assert.ok(err, 'Expected failure for inconsistent applicability snapshot triple');
        assert.match(
          err.message,
          /Diagnostic error: table clearance_requirement_records, row_id \d+, inconsistent applicability snapshot triple/
        );

        const catAfter = await extractCatalogMetadata(client);
        assert.equal(compareCatalogs(catBefore, catAfter).equivalent, true);
        const rowsAfter = (await client.query('SELECT * FROM clearance_requirement_records')).rows;
        assert.deepEqual(rowsAfter, rowsBefore);
      } finally {
        client.release();
      }
    });
  }

  const BACKFILL_SOURCE_TABLES = [
    'academic_periods',
    'programs',
    'offices',
    'student_profiles',
    'requirement_definitions',
    'clearance_templates',
    'template_requirements'
  ];

  async function captureBackfillSourceRows(client) {
    // A checked-out pg Client runs one query at a time; do not queue concurrent
    // queries through Promise.all on the same client.
    const entries = [];
    for (const tableName of BACKFILL_SOURCE_TABLES) {
      const rows = (await client.query(`SELECT * FROM ${tableName} ORDER BY id`)).rows;
      entries.push([tableName, rows]);
    }
    return Object.fromEntries(entries);
  }

  async function assertMigrationFailsAndRollsBack(client, expectedMessagePattern) {
    const catBefore = await extractCatalogMetadata(client);
    const reqRowsBefore = (await client.query('SELECT * FROM clearance_requests ORDER BY id')).rows;
    const recRowsBefore = (await client.query('SELECT * FROM clearance_requirement_records ORDER BY id')).rows;
    const sourceRowsBefore = await captureBackfillSourceRows(client);

    let err = null;
    try {
      await applySchemaTransactional(client);
    } catch (e) {
      err = e;
    }

    assert.ok(err, 'Expected schema application to fail with a controlled diagnostic');
    assert.equal(err.code, 'SCHEMA_DIAGNOSTIC_FAILURE', 'Failure must be the controlled migration diagnostic, not an arbitrary database error.');
    assert.match(err.message, expectedMessagePattern);

    const catAfter = await extractCatalogMetadata(client);
    const catalogComparison = compareCatalogs(catBefore, catAfter);
    assert.equal(
      catalogComparison.equivalent,
      true,
      `Captured catalog metadata must roll back cleanly. Differences: ${JSON.stringify(catalogComparison.differences)}`
    );

    const reqRowsAfter = (await client.query('SELECT * FROM clearance_requests ORDER BY id')).rows;
    const recRowsAfter = (await client.query('SELECT * FROM clearance_requirement_records ORDER BY id')).rows;
    const sourceRowsAfter = await captureBackfillSourceRows(client);
    assert.deepEqual(reqRowsAfter, reqRowsBefore, 'Clearance request rows must remain unchanged after rollback.');
    assert.deepEqual(recRowsAfter, recRowsBefore, 'Requirement record rows must remain unchanged after rollback.');
    assert.deepEqual(sourceRowsAfter, sourceRowsBefore, 'Backfill source configuration rows must remain unchanged after rollback.');
  }

  test('Same-named TD-R09 foreign key with ON UPDATE CASCADE is rejected and rolls back', async () => {
    const client = await matrixPool.connect();
    try {
      await setupMatrixBase(client);
      await client.query(`
        ALTER TABLE clearance_requirement_records
        ADD CONSTRAINT clearance_requirement_records_requirement_definition_id_fkey
        FOREIGN KEY (requirement_definition_id)
        REFERENCES requirement_definitions(id)
        ON UPDATE CASCADE ON DELETE RESTRICT;
      `);

      const planted = (await client.query(`
        SELECT contype, confupdtype, confdeltype, confmatchtype
          FROM pg_constraint
         WHERE conname = 'clearance_requirement_records_requirement_definition_id_fkey'
           AND conrelid = 'clearance_requirement_records'::regclass
      `)).rows[0];
      assert.equal(planted.contype, 'f');
      assert.equal(planted.confupdtype, 'c');
      assert.equal(planted.confdeltype, 'r');
      assert.equal(planted.confmatchtype, 's');

      await assertMigrationFailsAndRollsBack(
        client,
        /Diagnostic error: constraint clearance_requirement_records_requirement_definition_id_fkey exists with mismatched definition/
      );
    } finally {
      client.release();
    }
  });

  test('Same-named TD-R09 foreign key with MATCH FULL is rejected and rolls back', async () => {
    const client = await matrixPool.connect();
    try {
      await setupMatrixBase(client);
      await client.query(`
        ALTER TABLE clearance_requirement_records
        ADD CONSTRAINT clearance_requirement_records_requirement_definition_id_fkey
        FOREIGN KEY (requirement_definition_id)
        REFERENCES requirement_definitions(id)
        MATCH FULL ON DELETE RESTRICT;
      `);

      const planted = (await client.query(`
        SELECT contype, confupdtype, confdeltype, confmatchtype
          FROM pg_constraint
         WHERE conname = 'clearance_requirement_records_requirement_definition_id_fkey'
           AND conrelid = 'clearance_requirement_records'::regclass
      `)).rows[0];
      assert.equal(planted.contype, 'f');
      assert.equal(planted.confupdtype, 'a');
      assert.equal(planted.confdeltype, 'r');
      assert.equal(planted.confmatchtype, 'f');

      await assertMigrationFailsAndRollsBack(
        client,
        /Diagnostic error: constraint clearance_requirement_records_requirement_definition_id_fkey exists with mismatched definition/
      );
    } finally {
      client.release();
    }
  });

  test('Records partial snapshot: sentinel NULL with applicability (1, 1, 1) populated aborts before backfill and rolls back', async () => {
    const client = await matrixPool.connect();
    try {
      await setupMatrixBase(client);
      await client.query(`
        INSERT INTO clearance_requests (
          student_profile_id, template_id, academic_period_id,
          template_code_snapshot, template_name_snapshot, academic_period_code_snapshot,
          academic_period_label_snapshot, student_program_id_snapshot,
          student_program_code_snapshot, student_program_name_snapshot
        )
        SELECT sp.id, t.id, ap.id, 'T1', 'Template 1', '2026-1S', 'Period 1', p.id, 'BSCS', 'Computer Science'
          FROM student_profiles sp, clearance_templates t, academic_periods ap, programs p;

        INSERT INTO clearance_requirement_records (
          clearance_request_id, template_requirement_id, office_id, status,
          applicable_program_id_snapshot, applicable_program_code_snapshot, applicable_program_name_snapshot
        )
        SELECT cr.id, tr.id, o.id, 'Pending', p.id, 'BSCS', 'Computer Science'
          FROM clearance_requests cr, template_requirements tr, offices o, programs p;
      `);

      await assertMigrationFailsAndRollsBack(
        client,
        /Diagnostic error: table clearance_requirement_records, row_id \d+, partial snapshot: applicability columns are populated while sentinel is NULL/
      );
    } finally {
      client.release();
    }
  });

  test('Records partial snapshot: requirement_code_snapshot NULL with all other required snapshot fields populated aborts before backfill and rolls back', async () => {
    const client = await matrixPool.connect();
    try {
      await setupMatrixBase(client);
      await client.query(`
        INSERT INTO clearance_requests (
          student_profile_id, template_id, academic_period_id,
          template_code_snapshot, template_name_snapshot, academic_period_code_snapshot,
          academic_period_label_snapshot, student_program_id_snapshot,
          student_program_code_snapshot, student_program_name_snapshot
        )
        SELECT sp.id, t.id, ap.id, 'T1', 'Template 1', '2026-1S', 'Period 1', p.id, 'BSCS', 'Computer Science'
          FROM student_profiles sp, clearance_templates t, academic_periods ap, programs p;

        INSERT INTO clearance_requirement_records (
          clearance_request_id, template_requirement_id, office_id, status,
          requirement_definition_id, requirement_code_snapshot, requirement_name_snapshot,
          is_mandatory_snapshot, remark_required_on_reject_snapshot,
          office_code_snapshot, office_name_snapshot
        )
        SELECT cr.id, tr.id, o.id, 'Pending',
               rd.id, NULL, 'EXISTING_REQ_NAME', FALSE, 'OPTIONAL', 'EXISTING_OFF', 'Existing Office'
          FROM clearance_requests cr, template_requirements tr, offices o, requirement_definitions rd;
      `);

      await assertMigrationFailsAndRollsBack(
        client,
        /Diagnostic error: table clearance_requirement_records, row_id \d+, partial snapshot: column requirement_definition_id is populated while sentinel is NULL/
      );

      const preserved = (await client.query('SELECT requirement_code_snapshot, requirement_name_snapshot FROM clearance_requirement_records')).rows[0];
      assert.equal(preserved.requirement_code_snapshot, null);
      assert.equal(preserved.requirement_name_snapshot, 'EXISTING_REQ_NAME');
    } finally {
      client.release();
    }
  });

  test('Records combined partial snapshot: applicability (1,1,1) with requirement_code_snapshot NULL and other required fields populated aborts before backfill and rolls back', async () => {
    const client = await matrixPool.connect();
    try {
      await setupMatrixBase(client);
      await client.query(`
        INSERT INTO clearance_requests (
          student_profile_id, template_id, academic_period_id,
          template_code_snapshot, template_name_snapshot, academic_period_code_snapshot,
          academic_period_label_snapshot, student_program_id_snapshot,
          student_program_code_snapshot, student_program_name_snapshot
        )
        SELECT sp.id, t.id, ap.id, 'T1', 'Template 1', '2026-1S', 'Period 1', p.id, 'BSCS', 'Computer Science'
          FROM student_profiles sp, clearance_templates t, academic_periods ap, programs p;

        INSERT INTO clearance_requirement_records (
          clearance_request_id, template_requirement_id, office_id, status,
          requirement_definition_id, requirement_code_snapshot, requirement_name_snapshot,
          is_mandatory_snapshot, remark_required_on_reject_snapshot,
          applicable_program_id_snapshot, applicable_program_code_snapshot, applicable_program_name_snapshot,
          office_code_snapshot, office_name_snapshot
        )
        SELECT cr.id, tr.id, o.id, 'Pending',
               rd.id, NULL, 'EXISTING_REQ_NAME', FALSE, 'OPTIONAL',
               p.id, 'BSCS', 'Computer Science', 'EXISTING_OFF', 'Existing Office'
          FROM clearance_requests cr, template_requirements tr, offices o,
               requirement_definitions rd, programs p;
      `);

      const inserted = (await client.query(`
        SELECT requirement_definition_id, requirement_code_snapshot, requirement_name_snapshot,
               is_mandatory_snapshot, remark_required_on_reject_snapshot,
               applicable_program_id_snapshot, applicable_program_code_snapshot, applicable_program_name_snapshot,
               office_code_snapshot, office_name_snapshot
          FROM clearance_requirement_records
      `)).rows[0];
      assert.notEqual(inserted.requirement_definition_id, null);
      assert.equal(inserted.requirement_code_snapshot, null);
      assert.equal(inserted.requirement_name_snapshot, 'EXISTING_REQ_NAME');
      assert.equal(inserted.is_mandatory_snapshot, false);
      assert.equal(inserted.remark_required_on_reject_snapshot, 'OPTIONAL');
      assert.notEqual(inserted.applicable_program_id_snapshot, null);
      assert.equal(inserted.applicable_program_code_snapshot, 'BSCS');
      assert.equal(inserted.applicable_program_name_snapshot, 'Computer Science');
      assert.equal(inserted.office_code_snapshot, 'EXISTING_OFF');
      assert.equal(inserted.office_name_snapshot, 'Existing Office');

      await assertMigrationFailsAndRollsBack(
        client,
        /Diagnostic error: table clearance_requirement_records, row_id \d+, partial snapshot: column requirement_definition_id is populated while sentinel is NULL/
      );
    } finally {
      client.release();
    }
  });

  // Test 28: Existing same-named wrong constraint causes safe failure and rolls back
  test('Existing same-named wrong constraint causes safe failure and rolls back', async () => {
    const client = await matrixPool.connect();
    try {
      await setupMatrixBase(client);

      // Plant a wrong check constraint with the same name as our expected check constraint
      await client.query(`
        ALTER TABLE clearance_requirement_records
        ADD CONSTRAINT clearance_requirement_records_remark_required_on_reject_check
        CHECK (remark_required_on_reject_snapshot IN ('WRONG_VALUE'));
      `);

      await assertMigrationFailsAndRollsBack(
        client,
        /Diagnostic error: constraint clearance_requirement_records_remark_required_on_reject_check exists with mismatched definition/
      );
    } finally {
      client.release();
    }
  });

  test('CHECK constraint created with NOT VALID is rejected and rolls back (remark policy check)', async () => {
    const client = await matrixPool.connect();
    try {
      await setupMatrixBase(client);

      await client.query(`
        ALTER TABLE clearance_requirement_records
        ADD CONSTRAINT clearance_requirement_records_remark_required_on_reject_check
        CHECK (remark_required_on_reject_snapshot IN ('UNSPECIFIED', 'OPTIONAL', 'REQUIRED')) NOT VALID;
      `);

      const preCheck = (await client.query(`
        SELECT contype, convalidated
          FROM pg_constraint
         WHERE conname = 'clearance_requirement_records_remark_required_on_reject_check'
           AND conrelid = 'clearance_requirement_records'::regclass
      `)).rows[0];
      assert.equal(preCheck.contype, 'c');
      assert.equal(preCheck.convalidated, false);

      await assertMigrationFailsAndRollsBack(
        client,
        /Diagnostic error: constraint clearance_requirement_records_remark_required_on_reject_check exists with mismatched definition/
      );

      const postCheck = (await client.query(`
        SELECT convalidated
          FROM pg_constraint
         WHERE conname = 'clearance_requirement_records_remark_required_on_reject_check'
           AND conrelid = 'clearance_requirement_records'::regclass
      `)).rows[0];
      assert.equal(postCheck.convalidated, false);
    } finally {
      client.release();
    }
  });

  test('CHECK constraint created with NOT VALID is rejected and rolls back (applicability check)', async () => {
    const client = await matrixPool.connect();
    try {
      await setupMatrixBase(client);

      await client.query(`
        ALTER TABLE clearance_requirement_records
        ADD CONSTRAINT clearance_requirement_records_applicability_snapshot_check
        CHECK (
          (applicable_program_id_snapshot IS NULL AND applicable_program_code_snapshot IS NULL AND applicable_program_name_snapshot IS NULL)
          OR
          (applicable_program_id_snapshot IS NOT NULL AND applicable_program_code_snapshot IS NOT NULL AND applicable_program_name_snapshot IS NOT NULL)
        ) NOT VALID;
      `);

      await assertMigrationFailsAndRollsBack(
        client,
        /Diagnostic error: constraint clearance_requirement_records_applicability_snapshot_check exists with mismatched definition/
      );
    } finally {
      client.release();
    }
  });

  test('Same-named non-CHECK constraint is rejected with controlled diagnostic and rolls back', async () => {
    const client = await matrixPool.connect();
    try {
      await setupMatrixBase(client);

      await client.query(`
        ALTER TABLE clearance_requirement_records
        ADD CONSTRAINT clearance_requirement_records_remark_required_on_reject_check
        UNIQUE (remark_required_on_reject_snapshot);
      `);

      await assertMigrationFailsAndRollsBack(
        client,
        /Diagnostic error: constraint clearance_requirement_records_remark_required_on_reject_check exists with mismatched definition/
      );
    } finally {
      client.release();
    }
  });

  after(async () => {
    await brokenPool.end();
    await matrixPool.end();
  });
});
