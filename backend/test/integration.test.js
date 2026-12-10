import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import util from 'node:util';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { assertLocalDatabaseTarget } from '../src/db-safety.js';
import dotenv from 'dotenv';

const here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(here, '../.env') });
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
if (!TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required and must target cdcms_td_r09_integration_test.');
}
const integrationTarget = assertLocalDatabaseTarget(TEST_DATABASE_URL, {
  requiredSuffix: '_test', confirmationName: 'ALLOW_TEST_DATABASE_RESET', confirmationValue: 'YES'
});
if (integrationTarget.databaseName !== 'cdcms_td_r09_integration_test') {
  throw new Error('Integration tests may run only against cdcms_td_r09_integration_test.');
}
process.env.DATABASE_URL = TEST_DATABASE_URL;
  process.env.NODE_ENV = 'test';
  process.env.COOKIE_SECURE = 'false';

  const [{ pool }, { createApp }, argon2Module, assignmentModule, schemaRunnerModule, diagnosticsModule] = await Promise.all([
    import('../src/db.js'),
    import('../src/app.js'),
    import('argon2'),
    import('../src/assignment-service.js'),
    import('../src/schema-runner.js'),
    import('../src/safe-diagnostics.js')
  ]);
  const argon2 = argon2Module.default;
  const { assignClearanceForStudent } = assignmentModule;
  const { applySchemaTransactional } = schemaRunnerModule;
  const { sanitizeDatabaseError } = diagnosticsModule;
  let server;
  let baseUrl;
  let ids = {};
  const TEST_PASSWORD = 'integration-only-not-a-real-password';
  assertLocalDatabaseTarget(TEST_DATABASE_URL, {
    requiredSuffix: '_test', confirmationName: 'ALLOW_TEST_DATABASE_RESET', confirmationValue: 'YES'
  });

  async function resetDatabase() {
    const current = await pool.query('SELECT current_database() AS name');
    assert.equal(current.rows[0].name, 'cdcms_td_r09_integration_test', 'Refusing to reset unless connected to the dedicated TD-R09 integration database.');
    assert.equal(process.env.ALLOW_TEST_DATABASE_RESET, 'YES', 'Set ALLOW_TEST_DATABASE_RESET=YES explicitly before running destructive integration tests.');
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await applySchemaTransactional(pool);

    const roleNames = ['Student', 'Administrative Office Personnel', 'System Administrator'];
    for (const name of roleNames) await pool.query('INSERT INTO role_catalog (name) VALUES ($1)', [name]);
    const hash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const users = {};
    for (const [username, name] of [
      ['admin','Test Admin'], ['reviewer-a','Reviewer A'], ['reviewer-b','Reviewer B'],
      ['student-a','Student A'], ['student-b','Student B']
    ]) {
      const r = await pool.query(
        'INSERT INTO user_accounts (username, display_name, password_hash) VALUES ($1,$2,$3) RETURNING id',
        [username, name, hash]
      );
      users[username] = r.rows[0].id;
    }
    for (const [username, role] of [
      ['admin','System Administrator'], ['reviewer-a','Administrative Office Personnel'],
      ['reviewer-b','Administrative Office Personnel'], ['student-a','Student'], ['student-b','Student']
    ]) {
      await pool.query(
        `INSERT INTO user_role_assignments (user_id, role_id)
         SELECT $1, id FROM role_catalog WHERE name = $2`, [users[username], role]
      );
    }
    const period = (await pool.query("INSERT INTO academic_periods (code,label) VALUES ('TST-1','Test Period') RETURNING id")).rows[0].id;
    const programA = (await pool.query("INSERT INTO programs (code,name) VALUES ('PA','Program A') RETURNING id")).rows[0].id;
    const programB = (await pool.query("INSERT INTO programs (code,name) VALUES ('PB','Program B') RETURNING id")).rows[0].id;
    const officeA = (await pool.query("INSERT INTO offices (code,name) VALUES ('OA','Office A') RETURNING id")).rows[0].id;
    const officeB = (await pool.query("INSERT INTO offices (code,name) VALUES ('OB','Office B') RETURNING id")).rows[0].id;
    await pool.query('INSERT INTO office_staff_assignments (user_id,office_id) VALUES ($1,$2),($3,$4)', [users['reviewer-a'],officeA,users['reviewer-b'],officeB]);
    const studentA = (await pool.query("INSERT INTO student_profiles (user_id,student_number,full_name,program_id) VALUES ($1,'ST-A','Student A',$2) RETURNING id", [users['student-a'],programA])).rows[0].id;
    const studentB = (await pool.query("INSERT INTO student_profiles (user_id,student_number,full_name,program_id) VALUES ($1,'ST-B','Student B',$2) RETURNING id", [users['student-b'],programB])).rows[0].id;
    const reqA = (await pool.query("INSERT INTO requirement_definitions (code,name,office_id) VALUES ('RA','Req A',$1) RETURNING id",[officeA])).rows[0].id;
    const reqB = (await pool.query("INSERT INTO requirement_definitions (code,name,office_id) VALUES ('RB','Req B',$1) RETURNING id",[officeB])).rows[0].id;
    const template = (await pool.query("INSERT INTO clearance_templates (code,name,academic_period_id) VALUES ('T','Template',$1) RETURNING id",[period])).rows[0].id;
    const trA = (await pool.query("INSERT INTO template_requirements (template_id,requirement_definition_id,is_mandatory,remark_required_on_reject,applicable_program_id) VALUES ($1,$2,TRUE,'REQUIRED',$3) RETURNING id",[template,reqA,programA])).rows[0].id;
    const trB = (await pool.query("INSERT INTO template_requirements (template_id,requirement_definition_id,is_mandatory,remark_required_on_reject,applicable_program_id) VALUES ($1,$2,TRUE,'OPTIONAL',$3) RETURNING id",[template,reqB,programB])).rows[0].id;
    const assignedA = await assignClearanceForStudent(pool,{studentProfileId:studentA,templateId:template});
    const assignedB = await assignClearanceForStudent(pool,{studentProfileId:studentB,templateId:template});
    const recordA = (await pool.query('SELECT id FROM clearance_requirement_records WHERE clearance_request_id=$1',[assignedA.requestId])).rows[0].id;
    const recordB = (await pool.query('SELECT id FROM clearance_requirement_records WHERE clearance_request_id=$1',[assignedB.requestId])).rows[0].id;
    ids = { ...users, studentA, studentB, programA, programB, officeA, officeB, period, template, reqA, reqB, trA, trB,
      requestA: assignedA.requestId, requestB: assignedB.requestId, recordA, recordB };
  }

  async function login(username) {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: {'content-type':'application/json'},
      body: JSON.stringify({username,password:TEST_PASSWORD})
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie);
    return cookie.split(';')[0];
  }

  async function decision(cookie, recordId, decision = 'Approved', remark) {
    return fetch(`${baseUrl}/api/staff/review-items/${recordId}/decision`, {
      method: 'POST', headers: {'content-type':'application/json',cookie},
      body: JSON.stringify({decision, ...(remark === undefined ? {} : {remark})})
    });
  }

  before(async () => {
    await resetDatabase();
    const app = createApp(pool);
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  beforeEach(async () => {
    // Recreate the dedicated disposable test schema instead of truncating append-only history.
    await resetDatabase();
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await pool.end();
  });

  test('FS-01 authenticates and does not return password hash', async () => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({username:'student-a',password:TEST_PASSWORD})
    });
    assert.equal(response.status,200);
    const body = await response.json();
    assert.equal(JSON.stringify(body).includes('$argon2id$'),false);
    const hash = (await pool.query('SELECT password_hash FROM user_accounts WHERE username=$1',['student-a'])).rows[0].password_hash;
    assert.equal(hash.startsWith('$argon2id$'),true);
    assert.match(hash,/m=19456,t=2,p=1/);
  });

  test('FS-02 backend assignment applies program-specific requirements', async () => {
    const a = await pool.query('SELECT rd.code FROM clearance_requirement_records crr JOIN template_requirements tr ON tr.id=crr.template_requirement_id JOIN requirement_definitions rd ON rd.id=tr.requirement_definition_id WHERE crr.clearance_request_id=$1',[ids.requestA]);
    const b = await pool.query('SELECT rd.code FROM clearance_requirement_records crr JOIN template_requirements tr ON tr.id=crr.template_requirement_id JOIN requirement_definitions rd ON rd.id=tr.requirement_definition_id WHERE crr.clearance_request_id=$1',[ids.requestB]);
    assert.deepEqual(a.rows.map(x=>x.code),['RA']);
    assert.deepEqual(b.rows.map(x=>x.code),['RB']);
  });

  test('FS-02 assignment rejects a template with zero applicable mandatory requirements', async () => {
    const user = (await pool.query("INSERT INTO user_accounts (username,display_name,password_hash) SELECT 'student-zero','Zero Student',password_hash FROM user_accounts WHERE username='student-a' RETURNING id")).rows[0].id;
    const programA = (await pool.query("SELECT id FROM programs WHERE code='PA'")).rows[0].id;
    const student = (await pool.query("INSERT INTO student_profiles (user_id,student_number,full_name,program_id) VALUES ($1,'ST-ZERO','Zero Student',$2) RETURNING id", [user, programA])).rows[0].id;
    await pool.query('UPDATE template_requirements SET is_active=FALSE WHERE template_id=$1', [ids.template]);
    try {
      await assert.rejects(
        assignClearanceForStudent(pool, { studentProfileId: student, templateId: ids.template }),
        (error) => error.status === 422 && error.code === 'NO_MANDATORY_REQUIREMENTS'
      );
    } finally {
      await pool.query('UPDATE template_requirements SET is_active=TRUE WHERE template_id=$1', [ids.template]);
    }
    const count = await pool.query('SELECT COUNT(*)::int AS count FROM clearance_requests WHERE student_profile_id=$1', [student]);
    assert.equal(count.rows[0].count, 0);
  });

  test('FS-03 review queue defaults to Pending and supports status filtering', async () => {
    const cookie = await login('reviewer-a');
    const pending = await fetch(`${baseUrl}/api/staff/review-items`,{headers:{cookie}});
    assert.equal(pending.status,200);
    const pendingBody = await pending.json();
    assert.equal(pendingBody.filter,'Pending');
    assert.equal(pendingBody.items.length,1);
    await decision(cookie,ids.recordA,'Approved');
    const approved = await fetch(`${baseUrl}/api/staff/review-items?status=Approved`,{headers:{cookie}});
    assert.equal(approved.status,200);
    assert.equal((await approved.json()).items.length,1);
  });

  test('FS-03B Reviewer B cannot see Office A items and detail access is scoped', async () => {
    const reviewerB = await login('reviewer-b');
    const list = await fetch(`${baseUrl}/api/staff/review-items`, { headers: { cookie: reviewerB } });
    assert.equal(list.status, 200);
    const body = await list.json();
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0].requirement_code, 'RB');
    const forbiddenDetail = await fetch(`${baseUrl}/api/staff/review-items/${ids.recordA}`, { headers: { cookie: reviewerB } });
    assert.equal(forbiddenDetail.status, 404);
    const ownDetail = await fetch(`${baseUrl}/api/staff/review-items/${ids.recordB}`, { headers: { cookie: reviewerB } });
    assert.equal(ownDetail.status, 200);
  });

  test('FS-04 authorized reviewer can retrieve a Pending review item', async () => {
    const cookie = await login('reviewer-a');
    const response = await fetch(`${baseUrl}/api/staff/review-items/${ids.recordA}`, { headers: { cookie } });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.item.record_id, ids.recordA);
    assert.equal(body.item.status, 'Pending');
    assert.equal(body.item.requirement_code, 'RA');
  });

  test('FS-05 remarks are always optional on rejection while remarks over 1000 chars return 422', async () => {
    const reviewerA = await login('reviewer-a');
    const tooLong = await decision(reviewerA,ids.recordA,'Rejected','x'.repeat(1001));
    assert.equal(tooLong.status,422);
    const missing = await decision(reviewerA,ids.recordA,'Rejected');
    assert.equal(missing.status,200);
    const reviewerB = await login('reviewer-b');
    const whitespace = await decision(reviewerB,ids.recordB,'Rejected','   \t ');
    assert.equal(whitespace.status,200);
  });

  test('FS-06 wrong office assignment and wrong role return 403', async () => {
    const reviewerB = await login('reviewer-b');
    const denied = await decision(reviewerB,ids.recordA,'Approved');
    assert.equal(denied.status,403);
    const student = await login('student-a');
    const wrongRole = await decision(student,ids.recordA,'Approved');
    assert.equal(wrongRole.status,403);
    const state = await pool.query('SELECT status FROM clearance_requirement_records WHERE id=$1',[ids.recordA]);
    const history = await pool.query('SELECT COUNT(*)::int AS count FROM processing_history_events WHERE requirement_record_id=$1',[ids.recordA]);
    assert.equal(state.rows[0].status,'Pending');
    assert.equal(history.rows[0].count,0);
  });

  test('FS-07 decision and history contain matching actor and status fields', async () => {
    const cookie = await login('reviewer-a');
    const response = await decision(cookie,ids.recordA,'Rejected','Fictional test remark');
    assert.equal(response.status,200);
    const history = await pool.query('SELECT actor_user_id,previous_status,new_status,remark,created_at FROM processing_history_events WHERE requirement_record_id=$1',[ids.recordA]);
    assert.equal(history.rowCount,1);
    assert.equal(Number(history.rows[0].actor_user_id),Number(ids['reviewer-a']));
    assert.equal(history.rows[0].previous_status,'Pending');
    assert.equal(history.rows[0].new_status,'Rejected');
    assert.equal(history.rows[0].remark,'Fictional test remark');
    assert.ok(history.rows[0].created_at instanceof Date);
  });

  test('FS-08 another student receives the identical 404 body as an unknown request', async () => {
    const cookie = await login('student-a');
    const notOwned = await fetch(`${baseUrl}/api/student/clearance-requests/${ids.requestB}`,{headers:{cookie}});
    const missing = await fetch(`${baseUrl}/api/student/clearance-requests/99999999`,{headers:{cookie}});
    assert.equal(notOwned.status,404);
    assert.equal(missing.status,404);
    assert.deepEqual(await notOwned.json(),await missing.json());
  });

  test('FS-09 completion is derived from persisted mandatory requirement status', async () => {
    const reviewer = await login('reviewer-a');
    const student = await login('student-a');
    const before = await fetch(`${baseUrl}/api/student/clearance-requests`, { headers: { cookie: student } });
    const beforeRequest = (await before.json()).requests[0];
    assert.equal(beforeRequest.completion.isComplete, false);
    assert.equal(beforeRequest.completion.mandatoryTotal, 1);
    assert.equal((await decision(reviewer, ids.recordA, 'Approved')).status, 200);
    const after = await fetch(`${baseUrl}/api/student/clearance-requests`, { headers: { cookie: student } });
    const afterRequest = (await after.json()).requests[0];
    assert.equal(afterRequest.completion.isComplete, true);
    assert.equal(afterRequest.completion.mandatoryApproved, 1);
  });

  test('FS-11 a second decision returns 409 before remark validation', async () => {
    const cookie = await login('reviewer-a');
    assert.equal((await decision(cookie,ids.recordA,'Approved')).status,200);
    const second = await decision(cookie,ids.recordA,'Rejected','   ');
    assert.equal(second.status,409);
  });

  test('FS-13 two parallel decisions produce exactly one success and one conflict', async () => {
    const cookie = await login('reviewer-a');
    const results = await Promise.all([
      decision(cookie,ids.recordA,'Approved'),
      decision(cookie,ids.recordA,'Rejected','Parallel test')
    ]);
    assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
    const history = await pool.query('SELECT COUNT(*)::int AS count FROM processing_history_events WHERE requirement_record_id=$1',[ids.recordA]);
    assert.equal(history.rows[0].count,1);
  });

  test('FS-14 unauthenticated protected request returns 401', async () => {
    const response = await fetch(`${baseUrl}/api/student/clearance-requests`);
    assert.equal(response.status,401);
    const staffResponse = await fetch(`${baseUrl}/api/staff/review-items`);
    assert.equal(staffResponse.status,401);
  });

  test('FS-15 history insert failure rolls back the requirement update', async () => {
    await pool.query(`CREATE OR REPLACE FUNCTION fail_history_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test-only history fault'; END $$`);
    await pool.query('CREATE TRIGGER test_fail_history BEFORE INSERT ON processing_history_events FOR EACH ROW EXECUTE FUNCTION fail_history_insert()');
    try {
      const cookie = await login('reviewer-a');
      const response = await decision(cookie,ids.recordA,'Approved');
      assert.equal(response.status,500);
      const state = await pool.query('SELECT status FROM clearance_requirement_records WHERE id=$1',[ids.recordA]);
      const events = await pool.query('SELECT COUNT(*)::int AS count FROM processing_history_events WHERE requirement_record_id=$1',[ids.recordA]);
      assert.equal(state.rows[0].status,'Pending');
      assert.equal(events.rows[0].count,0);
    } finally {
      await pool.query('DROP TRIGGER IF EXISTS test_fail_history ON processing_history_events');
      await pool.query('DROP FUNCTION IF EXISTS fail_history_insert()');
    }
  });

  test('FS-15 status update failure cannot create a history event', async () => {
    await pool.query(`CREATE OR REPLACE FUNCTION fail_status_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test-only status fault'; END $$`);
    await pool.query('CREATE TRIGGER test_fail_status BEFORE UPDATE ON clearance_requirement_records FOR EACH ROW EXECUTE FUNCTION fail_status_update()');
    try {
      const cookie = await login('reviewer-a');
      const response = await decision(cookie,ids.recordA,'Approved');
      assert.equal(response.status,500);
      const state = await pool.query('SELECT status FROM clearance_requirement_records WHERE id=$1',[ids.recordA]);
      const events = await pool.query('SELECT COUNT(*)::int AS count FROM processing_history_events WHERE requirement_record_id=$1',[ids.recordA]);
      assert.equal(state.rows[0].status,'Pending');
      assert.equal(events.rows[0].count,0);
    } finally {
      await pool.query('DROP TRIGGER IF EXISTS test_fail_status ON clearance_requirement_records');
      await pool.query('DROP FUNCTION IF EXISTS fail_status_update()');
    }
  });

  test('FS-16 concurrent duplicate assignment creates one request only', async () => {
    const user = (await pool.query("INSERT INTO user_accounts (username,display_name,password_hash) SELECT 'student-c','Student C',password_hash FROM user_accounts WHERE username='student-a' RETURNING id")).rows[0].id;
    const programA = (await pool.query("SELECT id FROM programs WHERE code='PA'")).rows[0].id;
    const student = (await pool.query("INSERT INTO student_profiles (user_id,student_number,full_name,program_id) VALUES ($1,'ST-C','Student C',$2) RETURNING id",[user,programA])).rows[0].id;
    const results = await Promise.all([
      assignClearanceForStudent(pool,{studentProfileId:student,templateId:ids.template}),
      assignClearanceForStudent(pool,{studentProfileId:student,templateId:ids.template})
    ]);
    assert.equal(results.filter(x=>x.created).length,1);
    const count = await pool.query('SELECT COUNT(*)::int AS count FROM clearance_requests WHERE student_profile_id=$1',[student]);
    assert.equal(count.rows[0].count,1);
  });

  test('history is append-only and request deletion cannot cascade away records/history', async () => {
    const cookie = await login('reviewer-a');
    assert.equal((await decision(cookie, ids.recordA, 'Approved')).status, 200);

    const event = (
      await pool.query(
        'SELECT id FROM processing_history_events WHERE requirement_record_id=$1',
        [ids.recordA]
      )
    ).rows[0];

    await assert.rejects(
      pool.query(
        'UPDATE processing_history_events SET remark=$1 WHERE id=$2',
        ['tamper', event.id]
      ),
      (error) => error.code === '55000'
    );

    await assert.rejects(
      pool.query('DELETE FROM processing_history_events WHERE id=$1', [event.id]),
      (error) => error.code === '55000'
    );

    await assert.rejects(
      pool.query('TRUNCATE TABLE processing_history_events'),
      (error) => error.code === '55000'
    );

    // A requirement record with history cannot be deleted.
    await assert.rejects(
      pool.query(
        'DELETE FROM clearance_requirement_records WHERE id=$1',
        [ids.recordA]
      ),
      (error) =>
        error.code === '23001' &&
        error.constraint === 'processing_history_events_requirement_record_id_fkey'
    );

    // A clearance request containing requirement records cannot be deleted.
    await assert.rejects(
      pool.query(
        'DELETE FROM clearance_requests WHERE id=$1',
        [ids.requestA]
      ),
      (error) =>
        error.code === '23001' &&
        error.constraint === 'clearance_requirement_records_clearance_request_id_fkey'
    );

    // Confirm the requirement record and its history still exist.
    const remaining = await pool.query(
      `SELECT
        (SELECT COUNT(*)::int FROM clearance_requirement_records WHERE id=$1) AS record_count,
        (SELECT COUNT(*)::int FROM processing_history_events WHERE id=$2) AS history_count`,
      [ids.recordA, event.id]
    );

    assert.equal(remaining.rows[0].record_count, 1);
    assert.equal(remaining.rows[0].history_count, 1);
  });

  test('FS-17 inactive office staff assignment is denied', async () => {
    await pool.query('UPDATE office_staff_assignments SET is_active=FALSE WHERE user_id=$1 AND office_id=$2',[ids['reviewer-a'],ids.officeA]);
    const cookie = await login('reviewer-a');
    const response = await decision(cookie,ids.recordA,'Approved');
    assert.equal(response.status,403);
  });

  test('AUTH-04 expired session is rejected on the next authenticated request', async () => {
    const cookie = await login('student-a');
    assert.ok(cookie.startsWith('cdcms.sid='));

    const token = decodeURIComponent(cookie.slice('cdcms.sid='.length));
    const digest = crypto.createHash('sha256').update(token).digest('hex');

    const updated = await pool.query(
      "UPDATE app_sessions SET expires_at=NOW()-INTERVAL '1 minute' WHERE token_hash=$1",
      [digest]
    );
    assert.equal(updated.rowCount, 1);

    const response = await fetch(`${baseUrl}/api/me`, { headers: { cookie } });
    assert.equal(response.status, 401);
  });

  test('AUTH-05 logout invalidates the session and clears the cookie', async () => {
    const cookie = await login('student-a');

    const logout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie }
    });

    assert.equal(logout.status, 200);
    assert.match(logout.headers.get('set-cookie') ?? '', /Max-Age=0/i);

    const replay = await fetch(`${baseUrl}/api/me`, { headers: { cookie } });
    assert.equal(replay.status, 401);
  });

  test('AUTH-06 inactive account cannot use an existing session', async () => {
    const cookie = await login('student-a');

    await pool.query(
      'UPDATE user_accounts SET is_active=FALSE WHERE id=$1',
      [ids['student-a']]
    );

    const response = await fetch(`${baseUrl}/api/me`, { headers: { cookie } });
    assert.equal(response.status, 401);
  });

  // ===========================================================================
  // TD-R09 Snapshot Verification and Behavior Tests
  // ===========================================================================

  test('TD-R09 Test 1, 2, 3: all request and requirement snapshots populated on assignment and direct definition matches', async () => {
    const req = (await pool.query('SELECT * FROM clearance_requests WHERE id = $1', [ids.requestA])).rows[0];
    assert.equal(req.template_code_snapshot, 'T');
    assert.equal(req.template_name_snapshot, 'Template');
    assert.equal(req.academic_period_code_snapshot, 'TST-1');
    assert.equal(req.academic_period_label_snapshot, 'Test Period');
    assert.ok(req.student_program_id_snapshot !== null);
    assert.equal(req.student_program_code_snapshot, 'PA');
    assert.equal(req.student_program_name_snapshot, 'Program A');

    const rec = (await pool.query('SELECT * FROM clearance_requirement_records WHERE id = $1', [ids.recordA])).rows[0];
    assert.equal(Number(rec.requirement_definition_id), Number(ids.reqA));
    assert.equal(rec.requirement_code_snapshot, 'RA');
    assert.equal(rec.requirement_name_snapshot, 'Req A');
    assert.equal(rec.is_mandatory_snapshot, true);
    assert.equal(rec.remark_required_on_reject_snapshot, 'REQUIRED');
    assert.equal(rec.office_code_snapshot, 'OA');
    assert.equal(rec.office_name_snapshot, 'Office A');
    assert.ok(rec.applicable_program_id_snapshot !== null);
    assert.equal(rec.applicable_program_code_snapshot, 'PA');
    assert.equal(rec.applicable_program_name_snapshot, 'Program A');
  });

  const REQUEST_SNAPSHOT_FIELDS = [
    'template_code_snapshot',
    'template_name_snapshot',
    'academic_period_code_snapshot',
    'academic_period_label_snapshot',
    'student_program_id_snapshot',
    'student_program_code_snapshot',
    'student_program_name_snapshot'
  ];

  const RECORD_SNAPSHOT_FIELDS = [
    'requirement_definition_id',
    'requirement_code_snapshot',
    'requirement_name_snapshot',
    'is_mandatory_snapshot',
    'remark_required_on_reject_snapshot',
    'applicable_program_id_snapshot',
    'applicable_program_code_snapshot',
    'applicable_program_name_snapshot',
    'office_code_snapshot',
    'office_name_snapshot'
  ];

  function assertAllSnapshotsMatch(beforeReq, afterReq, beforeRec, afterRec) {
    assert.equal(REQUEST_SNAPSHOT_FIELDS.length + RECORD_SNAPSHOT_FIELDS.length, 17);
    for (const field of REQUEST_SNAPSHOT_FIELDS) {
      assert.equal(afterReq[field], beforeReq[field], `Request snapshot field ${field} must remain unchanged.`);
    }
    for (const field of RECORD_SNAPSHOT_FIELDS) {
      assert.equal(afterRec[field], beforeRec[field], `Requirement snapshot field ${field} must remain unchanged.`);
    }
  }

  test('TD-R09 Test 4 & 12: historical snapshots stay stable while future assignment captures updated definition, code, and name', async () => {
    const beforeReqA = (await pool.query('SELECT * FROM clearance_requests WHERE id = $1', [ids.requestA])).rows[0];
    const beforeRecA = (await pool.query('SELECT * FROM clearance_requirement_records WHERE id = $1', [ids.recordA])).rows[0];

    // Create new definition C, point template_requirement trA to definition C, and update its code/name
    const reqC = (await pool.query("INSERT INTO requirement_definitions (code,name,office_id) VALUES ('RC','Req C',$1) RETURNING id", [ids.officeA])).rows[0].id;
    await pool.query('UPDATE template_requirements SET requirement_definition_id = $1 WHERE id = $2', [reqC, ids.trA]);
    await pool.query("UPDATE requirement_definitions SET code = 'RC-UPDATED', name = 'Req C Updated' WHERE id = $1", [reqC]);

    // 1. Existing historical requirement record must retain its original snapshot values
    const midRecA = (await pool.query('SELECT * FROM clearance_requirement_records WHERE id = $1', [ids.recordA])).rows[0];
    assert.equal(Number(midRecA.requirement_definition_id), Number(ids.reqA));
    assert.equal(midRecA.requirement_code_snapshot, 'RA');
    assert.equal(midRecA.requirement_name_snapshot, 'Req A');
    assert.deepEqual(midRecA, beforeRecA);

    // 2. Create a new assignment after the configuration changes
    const userFuture = (await pool.query("INSERT INTO user_accounts (username,display_name,password_hash) SELECT 'student-future','Future Student',password_hash FROM user_accounts WHERE username='student-a' RETURNING id")).rows[0].id;
    await pool.query("INSERT INTO user_role_assignments (user_id, role_id) SELECT $1, id FROM role_catalog WHERE name = 'Student'", [userFuture]);
    const studentFuture = (await pool.query("INSERT INTO student_profiles (user_id,student_number,full_name,program_id) VALUES ($1,'ST-FUTURE','Future Student',$2) RETURNING id", [userFuture, ids.programA])).rows[0].id;
    const futureAssigned = await assignClearanceForStudent(pool, { studentProfileId: studentFuture, templateId: ids.template });
    assert.equal(futureAssigned.created, true);

    // 3. Confirm the new assignment captures the updated definition ID, code, and name
    const futureRecs = (await pool.query('SELECT * FROM clearance_requirement_records WHERE clearance_request_id = $1 ORDER BY id', [futureAssigned.requestId])).rows;
    assert.equal(futureRecs.length, 1);
    const futureRec = futureRecs[0];
    assert.equal(Number(futureRec.requirement_definition_id), Number(reqC));
    assert.equal(futureRec.requirement_code_snapshot, 'RC-UPDATED');
    assert.equal(futureRec.requirement_name_snapshot, 'Req C Updated');

    const futureCookie = await login('student-future');
    const futureDetailRes = await fetch(`${baseUrl}/api/student/clearance-requests/${futureAssigned.requestId}`, { headers: { cookie: futureCookie } });
    assert.equal(futureDetailRes.status, 200);
    const futureDetailBody = await futureDetailRes.json();
    assert.equal(futureDetailBody.request.requirements[0].requirementCode, 'RC-UPDATED');
    assert.equal(futureDetailBody.request.requirements[0].requirementName, 'Req C Updated');

    // 4. Confirm the original assignment remains completely unchanged
    const afterReqA = (await pool.query('SELECT * FROM clearance_requests WHERE id = $1', [ids.requestA])).rows[0];
    const afterRecA = (await pool.query('SELECT * FROM clearance_requirement_records WHERE id = $1', [ids.recordA])).rows[0];
    assert.deepEqual(afterReqA, beforeReqA);
    assert.deepEqual(afterRecA, beforeRecA);
    assertAllSnapshotsMatch(beforeReqA, afterReqA, beforeRecA, afterRecA);

    const origCookie = await login('student-a');
    const origDetailRes = await fetch(`${baseUrl}/api/student/clearance-requests/${ids.requestA}`, { headers: { cookie: origCookie } });
    assert.equal(origDetailRes.status, 200);
    const origDetailBody = await origDetailRes.json();
    assert.equal(origDetailBody.request.requirements[0].requirementCode, 'RA');
    assert.equal(origDetailBody.request.requirements[0].requirementName, 'Req A');
  });

  test('TD-R09 Test 5: requirement code/name rename does not alter old assignment display', async () => {
    await pool.query("UPDATE requirement_definitions SET code='RA-RENAMED', name='Renamed Name' WHERE id=$1", [ids.reqA]);

    const reviewer = await login('reviewer-a');
    const staffDetail = await fetch(`${baseUrl}/api/staff/review-items/${ids.recordA}`, { headers: { cookie: reviewer } });
    assert.equal(staffDetail.status, 200);
    const staffBody = await staffDetail.json();
    assert.equal(staffBody.item.requirement_code, 'RA');
    assert.equal(staffBody.item.requirement_name, 'Req A');

    const student = await login('student-a');
    const stuDetail = await fetch(`${baseUrl}/api/student/clearance-requests/${ids.requestA}`, { headers: { cookie: student } });
    assert.equal(stuDetail.status, 200);
    const stuBody = await stuDetail.json();
    assert.equal(stuBody.request.requirements[0].requirementCode, 'RA');
    assert.equal(stuBody.request.requirements[0].requirementName, 'Req A');
  });

  test('TD-R09 Test 6: mandatory policy changes do not alter old assignments', async () => {
    await pool.query('UPDATE template_requirements SET is_mandatory = FALSE WHERE id = $1', [ids.trA]);

    const reviewer = await login('reviewer-a');
    const staffRes = await fetch(`${baseUrl}/api/staff/review-items/${ids.recordA}`, { headers: { cookie: reviewer } });
    const staffBody = await staffRes.json();
    assert.equal(staffBody.item.is_mandatory, true);

    const student = await login('student-a');
    const stuRes = await fetch(`${baseUrl}/api/student/clearance-requests/${ids.requestA}`, { headers: { cookie: student } });
    const stuBody = await stuRes.json();
    assert.equal(stuBody.request.requirements[0].isMandatory, true);
  });

  test('TD-R09 Test 7: template remark policy edits do not alter historical snapshot while rejection remarks remain optional', async () => {
    // trA was 'REQUIRED'. Mutating the template requirement must not alter the existing record's snapshot.
    await pool.query("UPDATE template_requirements SET remark_required_on_reject = 'OPTIONAL' WHERE id = $1", [ids.trA]);

    const snap = (await pool.query('SELECT remark_required_on_reject_snapshot FROM clearance_requirement_records WHERE id = $1', [ids.recordA])).rows[0];
    assert.equal(snap.remark_required_on_reject_snapshot, 'REQUIRED');

    const reviewer = await login('reviewer-a');
    const response = await decision(reviewer, ids.recordA, 'Rejected');
    assert.equal(response.status, 200);
  });

  test('TD-R09 Test 8: current definition office changes do not change assigned office_id or office display snapshot', async () => {
    await pool.query('UPDATE requirement_definitions SET office_id = $1 WHERE id = $2', [ids.officeB, ids.reqA]);

    const rec = (await pool.query('SELECT office_id, office_code_snapshot, office_name_snapshot FROM clearance_requirement_records WHERE id=$1', [ids.recordA])).rows[0];
    assert.equal(Number(rec.office_id), Number(ids.officeA));
    assert.equal(rec.office_code_snapshot, 'OA');
    assert.equal(rec.office_name_snapshot, 'Office A');

    // Reviewer A (assigned to Office A) can still view it
    const reviewerA = await login('reviewer-a');
    const resA = await fetch(`${baseUrl}/api/staff/review-items/${ids.recordA}`, { headers: { cookie: reviewerA } });
    assert.equal(resA.status, 200);

    // Reviewer B cannot view it
    const reviewerB = await login('reviewer-b');
    const resB = await fetch(`${baseUrl}/api/staff/review-items/${ids.recordA}`, { headers: { cookie: reviewerB } });
    assert.equal(resB.status, 404);
  });

  test('TD-R09 Test 9 & 10: template, period, and student program changes do not alter request snapshots', async () => {
    await pool.query("UPDATE clearance_templates SET name = 'RENAMED TEMPLATE' WHERE id = $1", [ids.template]);
    await pool.query("UPDATE academic_periods SET label = 'RENAMED PERIOD' WHERE id = $1", [ids.period]);
    await pool.query('UPDATE student_profiles SET program_id = $1 WHERE id = $2', [ids.programB, ids.studentA]);

    const student = await login('student-a');
    const stuRes = await fetch(`${baseUrl}/api/student/clearance-requests/${ids.requestA}`, { headers: { cookie: student } });
    const stuBody = await stuRes.json();
    assert.equal(stuBody.request.academicPeriod, 'Test Period');

    const reviewer = await login('reviewer-a');
    const staffRes = await fetch(`${baseUrl}/api/staff/review-items/${ids.recordA}`, { headers: { cookie: reviewer } });
    const staffBody = await staffRes.json();
    assert.equal(staffBody.item.program_name, 'Program A');
  });

  test('TD-R09 Test 11: applicability-rule change does not alter old requirement applicability snapshots', async () => {
    await pool.query('UPDATE template_requirements SET applicable_program_id = NULL WHERE id = $1', [ids.trA]);

    const rec = (await pool.query('SELECT applicable_program_code_snapshot, applicable_program_name_snapshot FROM clearance_requirement_records WHERE id=$1', [ids.recordA])).rows[0];
    assert.equal(rec.applicable_program_code_snapshot, 'PA');
    assert.equal(rec.applicable_program_name_snapshot, 'Program A');
  });

  test('TD-R09 Test 13: all-program applicability uses all three NULL applicability fields and survives repeated schema application', async () => {
    // Create new template requirement applying to all programs (applicable_program_id = NULL)
    const reqAllDef = (await pool.query("INSERT INTO requirement_definitions (code,name,office_id) VALUES ('R-ALL','Req All',$1) RETURNING id", [ids.officeA])).rows[0].id;
    await pool.query("INSERT INTO template_requirements (template_id,requirement_definition_id,is_mandatory,remark_required_on_reject,applicable_program_id) VALUES ($1,$2,TRUE,'OPTIONAL',NULL)", [ids.template, reqAllDef]);

    // Create a new student to assign
    const user = (await pool.query("INSERT INTO user_accounts (username,display_name,password_hash) SELECT 'stu-all','Student All',password_hash FROM user_accounts WHERE username='student-a' RETURNING id")).rows[0].id;
    const stu = (await pool.query("INSERT INTO student_profiles (user_id,student_number,full_name,program_id) VALUES ($1,'ST-ALL','Student All',$2) RETURNING id", [user, ids.programA])).rows[0].id;
    const assigned = await assignClearanceForStudent(pool, { studentProfileId: stu, templateId: ids.template });

    const recs = (await pool.query('SELECT * FROM clearance_requirement_records WHERE clearance_request_id=$1', [assigned.requestId])).rows;
    const allRec = recs.find((r) => r.requirement_code_snapshot === 'R-ALL');
    assert.ok(allRec);
    assert.equal(allRec.applicable_program_id_snapshot, null);
    assert.equal(allRec.applicable_program_code_snapshot, null);
    assert.equal(allRec.applicable_program_name_snapshot, null);

    // Apply schema again to test survivability
    await applySchemaTransactional(pool);

    const afterRec = (await pool.query('SELECT * FROM clearance_requirement_records WHERE id=$1', [allRec.id])).rows[0];
    assert.equal(afterRec.applicable_program_id_snapshot, null);
    assert.equal(afterRec.applicable_program_code_snapshot, null);
    assert.equal(afterRec.applicable_program_name_snapshot, null);
  });

  test('TD-R09 Test 14 & 15: historical student list/detail survive deactivation of relevant configuration rows', async () => {
    await pool.query('UPDATE clearance_templates SET is_active = FALSE WHERE id = $1', [ids.template]);
    await pool.query('UPDATE template_requirements SET is_active = FALSE WHERE template_id = $1', [ids.template]);
    await pool.query('UPDATE requirement_definitions SET is_active = FALSE WHERE id = $1', [ids.reqA]);
    await pool.query('UPDATE programs SET is_active = FALSE WHERE id = $1', [ids.programA]);
    await pool.query('UPDATE academic_periods SET is_active = FALSE WHERE id = $1', [ids.period]);
    await pool.query('UPDATE offices SET is_active = FALSE WHERE id = $1', [ids.officeA]);

    const student = await login('student-a');
    const listRes = await fetch(`${baseUrl}/api/student/clearance-requests`, { headers: { cookie: student } });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.requests.length, 1);
    assert.equal(listBody.requests[0].academicPeriod, 'Test Period');
    assert.equal(listBody.requests[0].requirements[0].requirementCode, 'RA');
    assert.equal(listBody.requests[0].requirements[0].requirementName, 'Req A');

    const detailRes = await fetch(`${baseUrl}/api/student/clearance-requests/${ids.requestA}`, { headers: { cookie: student } });
    assert.equal(detailRes.status, 200);

    // Wrong student still gets identical 404 response
    const studentB = await login('student-b');
    const notFound = await fetch(`${baseUrl}/api/student/clearance-requests/${ids.requestA}`, { headers: { cookie: studentB } });
    const missing = await fetch(`${baseUrl}/api/student/clearance-requests/99999999`, { headers: { cookie: studentB } });
    assert.equal(notFound.status, 404);
    assert.deepEqual(await notFound.json(), await missing.json());
  });

  test('TD-R09 Test 16, 17, 18: historical staff list/detail survive office deactivation, unassigned staff denied, decisions refused', async () => {
    // Deactivate Office A
    await pool.query('UPDATE offices SET is_active = FALSE WHERE id = $1', [ids.officeA]);

    // Reviewer A still has active office_staff_assignment to Office A
    const reviewerA = await login('reviewer-a');

    // 16. Staff list and detail still return historical items with office_name_snapshot
    const listRes = await fetch(`${baseUrl}/api/staff/review-items`, { headers: { cookie: reviewerA } });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.items.length, 1);
    assert.equal(listBody.items[0].office_name, 'Office A');

    const detailRes = await fetch(`${baseUrl}/api/staff/review-items/${ids.recordA}`, { headers: { cookie: reviewerA } });
    assert.equal(detailRes.status, 200);
    const detailBody = await detailRes.json();
    assert.equal(detailBody.item.office_name, 'Office A');

    // 17. Reviewer B without active office assignment remains denied (404)
    const reviewerB = await login('reviewer-b');
    const deniedDetail = await fetch(`${baseUrl}/api/staff/review-items/${ids.recordA}`, { headers: { cookie: reviewerB } });
    assert.equal(deniedDetail.status, 404);

    // 18. Decision against deactivated office is refused (403)
    const decRes = await decision(reviewerA, ids.recordA, 'Approved');
    assert.equal(decRes.status, 403);

    // Verify DB status and history event count remain unchanged
    const statusRow = (await pool.query('SELECT status FROM clearance_requirement_records WHERE id=$1', [ids.recordA])).rows[0];
    assert.equal(statusRow.status, 'Pending');
    const histCount = (await pool.query('SELECT COUNT(*)::int AS count FROM processing_history_events WHERE requirement_record_id=$1', [ids.recordA])).rows[0];
    assert.equal(histCount.count, 0);
  });

  test('TD-R09 Test 20: decision endpoint leaves every snapshot unchanged', async () => {
    const beforeReq = (await pool.query('SELECT * FROM clearance_requests WHERE id=$1', [ids.requestA])).rows[0];
    const beforeRec = (await pool.query('SELECT * FROM clearance_requirement_records WHERE id=$1', [ids.recordA])).rows[0];

    const reviewer = await login('reviewer-a');
    const res = await decision(reviewer, ids.recordA, 'Approved');
    assert.equal(res.status, 200);

    const afterReq = (await pool.query('SELECT * FROM clearance_requests WHERE id=$1', [ids.requestA])).rows[0];
    const afterRec = (await pool.query('SELECT * FROM clearance_requirement_records WHERE id=$1', [ids.recordA])).rows[0];

    // Every snapshot column on request must match exactly
    assert.equal(afterReq.template_code_snapshot, beforeReq.template_code_snapshot);
    assert.equal(afterReq.template_name_snapshot, beforeReq.template_name_snapshot);
    assert.equal(afterReq.academic_period_code_snapshot, beforeReq.academic_period_code_snapshot);
    assert.equal(afterReq.academic_period_label_snapshot, beforeReq.academic_period_label_snapshot);
    assert.equal(afterReq.student_program_id_snapshot, beforeReq.student_program_id_snapshot);
    assert.equal(afterReq.student_program_code_snapshot, beforeReq.student_program_code_snapshot);
    assert.equal(afterReq.student_program_name_snapshot, beforeReq.student_program_name_snapshot);

    // Every snapshot column on requirement record must match exactly
    assert.equal(afterRec.requirement_definition_id, beforeRec.requirement_definition_id);
    assert.equal(afterRec.requirement_code_snapshot, beforeRec.requirement_code_snapshot);
    assert.equal(afterRec.requirement_name_snapshot, beforeRec.requirement_name_snapshot);
    assert.equal(afterRec.is_mandatory_snapshot, beforeRec.is_mandatory_snapshot);
    assert.equal(afterRec.remark_required_on_reject_snapshot, beforeRec.remark_required_on_reject_snapshot);
    assert.equal(afterRec.applicable_program_id_snapshot, beforeRec.applicable_program_id_snapshot);
    assert.equal(afterRec.applicable_program_code_snapshot, beforeRec.applicable_program_code_snapshot);
    assert.equal(afterRec.applicable_program_name_snapshot, beforeRec.applicable_program_name_snapshot);
    assert.equal(afterRec.office_code_snapshot, beforeRec.office_code_snapshot);
    assert.equal(afterRec.office_name_snapshot, beforeRec.office_name_snapshot);
  });

  test('TD-R09 Test 21 & 22: duplicate assignment leaves every snapshot unchanged after source configuration changes', async () => {
    const beforeReq = (await pool.query('SELECT * FROM clearance_requests WHERE id=$1', [ids.requestA])).rows[0];
    const beforeRecs = (await pool.query('SELECT * FROM clearance_requirement_records WHERE clearance_request_id=$1 ORDER BY id', [ids.requestA])).rows;
    assert.equal(beforeRecs.length, 1);

    // Mutate all relevant source configuration fields
    await pool.query("UPDATE clearance_templates SET code = 'T-MUT', name = 'MUTATED TEMPLATE' WHERE id = $1", [ids.template]);
    await pool.query("UPDATE academic_periods SET code = 'TST-MUT', label = 'MUTATED PERIOD' WHERE id = $1", [ids.period]);
    await pool.query("UPDATE programs SET code = 'PA-MUT', name = 'MUTATED PROGRAM' WHERE id = $1", [ids.programA]);
    await pool.query('UPDATE student_profiles SET program_id = $1 WHERE id = $2', [ids.programB, ids.studentA]);
    const newDef = (await pool.query("INSERT INTO requirement_definitions (code, name, office_id) VALUES ('RD-NEW', 'New Def', $1) RETURNING id", [ids.officeB])).rows[0].id;
    await pool.query("UPDATE requirement_definitions SET code = 'RA-MUT', name = 'MUTATED REQ', office_id = $1 WHERE id = $2", [ids.officeB, ids.reqA]);
    await pool.query("UPDATE offices SET code = 'OA-MUT', name = 'MUTATED OFFICE' WHERE id = $1", [ids.officeA]);
    await pool.query("UPDATE template_requirements SET requirement_definition_id = $1, is_mandatory = FALSE, remark_required_on_reject = 'OPTIONAL', applicable_program_id = NULL WHERE id = $2", [newDef, ids.trA]);

    // Call duplicate assignment
    const result = await assignClearanceForStudent(pool, { studentProfileId: ids.studentA, templateId: ids.template });
    assert.equal(result.created, false);
    assert.equal(result.requestId, ids.requestA);
    assert.equal(result.assignedRequirementCount, 1);

    // Verify all 17 snapshot fields and full rows are completely unchanged
    const afterReq = (await pool.query('SELECT * FROM clearance_requests WHERE id=$1', [ids.requestA])).rows[0];
    const afterRecs = (await pool.query('SELECT * FROM clearance_requirement_records WHERE clearance_request_id=$1 ORDER BY id', [ids.requestA])).rows;
    assert.equal(afterRecs.length, 1);
    assertAllSnapshotsMatch(beforeReq, afterReq, beforeRecs[0], afterRecs[0]);
    assert.deepEqual(afterReq, beforeReq);
    assert.deepEqual(afterRecs, beforeRecs);
  });

  test('TD-R09 Test 22b: duplicate assignment preserves NULL applicability and all 17 snapshots for all-program requirement', async () => {
    const reqAllDef = (await pool.query("INSERT INTO requirement_definitions (code,name,office_id) VALUES ('R-ALL','Req All',$1) RETURNING id", [ids.officeA])).rows[0].id;
    const trAll = (await pool.query("INSERT INTO template_requirements (template_id,requirement_definition_id,is_mandatory,remark_required_on_reject,applicable_program_id) VALUES ($1,$2,TRUE,'OPTIONAL',NULL) RETURNING id", [ids.template, reqAllDef])).rows[0].id;

    const userAll = (await pool.query("INSERT INTO user_accounts (username,display_name,password_hash) SELECT 'stu-dup-all','Student Dup All',password_hash FROM user_accounts WHERE username='student-a' RETURNING id")).rows[0].id;
    const stuAll = (await pool.query("INSERT INTO student_profiles (user_id,student_number,full_name,program_id) VALUES ($1,'ST-DUP-ALL','Student Dup All',$2) RETURNING id", [userAll, ids.programA])).rows[0].id;

    const first = await assignClearanceForStudent(pool, { studentProfileId: stuAll, templateId: ids.template });
    assert.equal(first.created, true);

    const beforeReq = (await pool.query('SELECT * FROM clearance_requests WHERE id=$1', [first.requestId])).rows[0];
    const beforeRecs = (await pool.query('SELECT * FROM clearance_requirement_records WHERE clearance_request_id=$1 ORDER BY id', [first.requestId])).rows;
    const beforeAllRec = beforeRecs.find((r) => r.requirement_code_snapshot === 'R-ALL');
    assert.ok(beforeAllRec);
    assert.equal(beforeAllRec.applicable_program_id_snapshot, null);
    assert.equal(beforeAllRec.applicable_program_code_snapshot, null);
    assert.equal(beforeAllRec.applicable_program_name_snapshot, null);

    // Mutate configuration including changing the all-program rule to a specific program
    await pool.query('UPDATE template_requirements SET applicable_program_id = $1, is_mandatory = FALSE, remark_required_on_reject = $2 WHERE id = $3', [ids.programA, 'REQUIRED', trAll]);
    await pool.query("UPDATE requirement_definitions SET code = 'R-ALL-MUT', name = 'Mutated All', office_id = $1 WHERE id = $2", [ids.officeB, reqAllDef]);
    await pool.query("UPDATE clearance_templates SET code = 'T-MUT', name = 'Mutated Template' WHERE id = $1", [ids.template]);
    await pool.query("UPDATE academic_periods SET code = 'P-MUT', label = 'Mutated Period' WHERE id = $1", [ids.period]);
    await pool.query("UPDATE programs SET code = 'PA-MUT', name = 'Mutated Program' WHERE id = $1", [ids.programA]);
    await pool.query("UPDATE offices SET code = 'OA-MUT', name = 'Mutated Office' WHERE id = $1", [ids.officeA]);

    const repeated = await assignClearanceForStudent(pool, { studentProfileId: stuAll, templateId: ids.template });
    assert.equal(repeated.created, false);
    assert.equal(repeated.requestId, first.requestId);
    assert.equal(repeated.assignedRequirementCount, beforeRecs.length);

    const afterReq = (await pool.query('SELECT * FROM clearance_requests WHERE id=$1', [first.requestId])).rows[0];
    const afterRecs = (await pool.query('SELECT * FROM clearance_requirement_records WHERE clearance_request_id=$1 ORDER BY id', [first.requestId])).rows;
    assert.equal(afterRecs.length, beforeRecs.length);

    for (let i = 0; i < beforeRecs.length; i += 1) {
      assertAllSnapshotsMatch(beforeReq, afterReq, beforeRecs[i], afterRecs[i]);
    }
    const afterAllRec = afterRecs.find((r) => r.id === beforeAllRec.id);
    assert.equal(afterAllRec.applicable_program_id_snapshot, null);
    assert.equal(afterAllRec.applicable_program_code_snapshot, null);
    assert.equal(afterAllRec.applicable_program_name_snapshot, null);
    assert.deepEqual(afterReq, beforeReq);
    assert.deepEqual(afterRecs, beforeRecs);
  });

  test('TD-R09 Test 30: diagnostic confidentiality holds for real constraint and connection failures', async () => {
    const SENSITIVE_MARKER = 'SECRET_STUDENT_SSN_987654321';

    // Seed a user whose username IS the sensitive marker so conflicting inserts leak it in PG error detail
    await pool.query('INSERT INTO user_accounts (username, display_name, password_hash) VALUES ($1, $2, $3)', [
      SENSITIVE_MARKER, 'Sensitive User', 'hash'
    ]);

    let caughtConstraintError = null;
    try {
      await pool.query('INSERT INTO user_accounts (username, display_name, password_hash) VALUES ($1, $2, $3)', [
        SENSITIVE_MARKER, 'Conflicting User', 'hash'
      ]);
    } catch (e) {
      caughtConstraintError = e;
    }

    assert.ok(caughtConstraintError, 'Constraint violation must be thrown by PostgreSQL');
    assert.equal(caughtConstraintError.code, '23505');
    assert.equal(String(caughtConstraintError.detail ?? '').includes(SENSITIVE_MARKER), true, 'PostgreSQL detail must include the conflicting username for a genuine test');

    const sanitizedConstraint = sanitizeDatabaseError(caughtConstraintError);
    assert.equal(sanitizedConstraint.code, 'UNIQUE_VIOLATION');
    assert.equal(sanitizedConstraint.message, 'A unique constraint was violated.');
    assert.equal(sanitizedConstraint.detail, undefined);
    assert.equal(sanitizedConstraint.hint, undefined);
    assert.equal(sanitizedConstraint.where, undefined);
    assert.deepEqual(Object.keys(sanitizedConstraint).sort(), ['code', 'message']);
    assert.equal(JSON.stringify(sanitizedConstraint).includes(SENSITIVE_MARKER), false, 'Sanitized error must not contain conflicting username');
    assert.equal(sanitizedConstraint.message.includes('password'), false, 'Sanitized message must not contain credentials or field names');

    // Run a conflicting-username unique violation inside applySchemaTransactional and capture console output
    const capturedLogs = [];
    const capturedStdout = [];
    const capturedStderr = [];
    const origLog = console.log;
    const origWarn = console.warn;
    const origError = console.error;
    const origStdoutWrite = process.stdout.write;
    const origStderrWrite = process.stderr.write;
    const captureWrite = (sink) => (chunk, encoding, callback) => {
      sink.push(Buffer.isBuffer(chunk) ? chunk.toString(typeof encoding === 'string' ? encoding : undefined) : String(chunk));
      const done = typeof encoding === 'function' ? encoding : callback;
      if (typeof done === 'function') queueMicrotask(done);
      return true;
    };
    console.log = (...args) => capturedLogs.push(args.map(String).join(' '));
    console.warn = (...args) => capturedLogs.push(args.map(String).join(' '));
    console.error = (...args) => capturedLogs.push(args.map(String).join(' '));
    process.stdout.write = captureWrite(capturedStdout);
    process.stderr.write = captureWrite(capturedStderr);

    let runnerUniqueError = null;
    try {
      await applySchemaTransactional(pool, `
        DO $$
        BEGIN
          INSERT INTO user_accounts (username, display_name, password_hash)
          VALUES ('${SENSITIVE_MARKER}', 'Conflicting Runner User', 'hash');
        END $$;
      `);
    } catch (e) {
      runnerUniqueError = e;
      const sanitizedForLog = sanitizeDatabaseError(e);
      console.error(`Database schema application failed during apply development schema: ${sanitizedForLog.code}: ${sanitizedForLog.message}`);
    } finally {
      console.log = origLog;
      console.warn = origWarn;
      console.error = origError;
      process.stdout.write = origStdoutWrite;
      process.stderr.write = origStderrWrite;
    }

    assert.ok(runnerUniqueError, 'Runner must reject unique-constraint violation');
    assert.equal(runnerUniqueError.code, 'UNIQUE_VIOLATION');
    assert.equal(runnerUniqueError.detail, undefined);
    assert.equal(runnerUniqueError.hint, undefined);
    assert.equal(runnerUniqueError.where, undefined);
    assert.equal(runnerUniqueError.cause, undefined);
    assert.equal(runnerUniqueError.message.includes(SENSITIVE_MARKER), false, 'Runner error message must not expose marker');
    assert.equal(JSON.stringify(runnerUniqueError).includes(SENSITIVE_MARKER), false, 'Serialized runner error must not expose marker');
    assert.equal(util.inspect(runnerUniqueError, { showHidden: true, depth: null }).includes(SENSITIVE_MARKER), false, 'Inspected runner error must not expose marker');
    assert.equal(capturedLogs.join('\n').includes(SENSITIVE_MARKER), false, 'Captured console output must not expose marker');
    assert.equal(capturedStdout.join('').includes(SENSITIVE_MARKER), false, 'Captured stdout must not expose marker');
    assert.equal(capturedStderr.join('').includes(SENSITIVE_MARKER), false, 'Captured stderr must not expose marker');

    // Verify driver detail, hint, and where fields produced by PostgreSQL are all stripped
    let rawPlpgsqlUniqueErr = null;
    try {
      await pool.query(`
        DO $$
        BEGIN
          INSERT INTO user_accounts (username, display_name, password_hash)
          VALUES ('${SENSITIVE_MARKER}', 'Conflicting PL/pgSQL User', 'hash');
        END $$;
      `);
    } catch (e) {
      rawPlpgsqlUniqueErr = e;
    }
    assert.ok(rawPlpgsqlUniqueErr);
    assert.equal(rawPlpgsqlUniqueErr.code, '23505');
    assert.equal(String(rawPlpgsqlUniqueErr.detail ?? '').includes(SENSITIVE_MARKER), true);
    assert.equal(String(rawPlpgsqlUniqueErr.where ?? '').includes(SENSITIVE_MARKER), true);

    const sanitizedPlpgsqlUnique = sanitizeDatabaseError(rawPlpgsqlUniqueErr);
    assert.equal(sanitizedPlpgsqlUnique.code, 'UNIQUE_VIOLATION');
    assert.equal(sanitizedPlpgsqlUnique.detail, undefined);
    assert.equal(sanitizedPlpgsqlUnique.hint, undefined);
    assert.equal(sanitizedPlpgsqlUnique.where, undefined);
    assert.equal(JSON.stringify(sanitizedPlpgsqlUnique).includes(SENSITIVE_MARKER), false);

    let rawDetailHintWhereErr = null;
    try {
      await pool.query(`
        DO $$
        BEGIN
          RAISE EXCEPTION 'Internal failure involving %', '${SENSITIVE_MARKER}'
            USING ERRCODE = '45000',
                  DETAIL = 'Conflicting username=${SENSITIVE_MARKER}',
                  HINT = 'Check username ${SENSITIVE_MARKER}';
        END $$;
      `);
    } catch (e) {
      rawDetailHintWhereErr = e;
    }
    assert.ok(rawDetailHintWhereErr);
    assert.equal(String(rawDetailHintWhereErr.detail ?? '').includes(SENSITIVE_MARKER), true);
    assert.equal(String(rawDetailHintWhereErr.hint ?? '').includes(SENSITIVE_MARKER), true);
    assert.ok(rawDetailHintWhereErr.where, 'PostgreSQL driver error must include where field');

    const sanitizedDriverFields = sanitizeDatabaseError(rawDetailHintWhereErr);
    assert.equal(sanitizedDriverFields.detail, undefined);
    assert.equal(sanitizedDriverFields.hint, undefined);
    assert.equal(sanitizedDriverFields.where, undefined);
    assert.equal(JSON.stringify(sanitizedDriverFields).includes(SENSITIVE_MARKER), false);

    let runnerDetailHintWhereErr = null;
    try {
      await applySchemaTransactional(pool, `
        DO $$
        BEGIN
          RAISE EXCEPTION 'Internal failure involving %', '${SENSITIVE_MARKER}'
            USING ERRCODE = '45000',
                  DETAIL = 'Conflicting username=${SENSITIVE_MARKER}',
                  HINT = 'Check username ${SENSITIVE_MARKER}';
        END $$;
      `);
    } catch (e) {
      runnerDetailHintWhereErr = e;
    }
    assert.ok(runnerDetailHintWhereErr);
    assert.equal(runnerDetailHintWhereErr.detail, undefined);
    assert.equal(runnerDetailHintWhereErr.hint, undefined);
    assert.equal(runnerDetailHintWhereErr.where, undefined);
    assert.equal(util.inspect(runnerDetailHintWhereErr, { showHidden: true, depth: null }).includes(SENSITIVE_MARKER), false);

    // Test deliberately invalid host/port connection failure
    const badClient = new (await import('pg')).default.Client({
      host: '127.0.0.1',
      port: 54329, // closed port
      connectionTimeoutMillis: 500
    });
    let caughtConnError = null;
    try {
      await badClient.connect();
    } catch (e) {
      caughtConnError = e;
    } finally {
      try { await badClient.end(); } catch { /* ignore */ }
    }

    assert.ok(caughtConnError, 'Connection to closed port must fail');
    const sanitizedConn = sanitizeDatabaseError(caughtConnError);
    assert.equal(sanitizedConn.code, 'CONNECTION_FAILED');
    assert.equal(sanitizedConn.detail, undefined);
    assert.equal(sanitizedConn.hint, undefined);
    assert.equal(sanitizedConn.where, undefined);
    assert.equal(sanitizedConn.message.includes('54329'), false, 'Sanitized message must not contain port');
    assert.equal(sanitizedConn.message.includes('127.0.0.1'), false, 'Sanitized message must not contain host');

    // A Pool acquisition failure must also be caught inside the schema runner's
    // sanitizing boundary (not only connection failures after a client exists).
    const pgModule = await import('pg');
    const badPool = new pgModule.default.Pool({
      host: '127.0.0.1',
      port: 54329, // closed port
      connectionTimeoutMillis: 500,
      max: 1
    });
    let caughtPoolRunnerError = null;
    try {
      await applySchemaTransactional(badPool, 'DO $$ BEGIN NULL; END $$;');
    } catch (e) {
      caughtPoolRunnerError = e;
    } finally {
      await badPool.end();
    }

    assert.ok(caughtPoolRunnerError, 'Schema runner must reject a failed Pool connection.');
    assert.equal(caughtPoolRunnerError.code, 'CONNECTION_FAILED');
    assert.equal(caughtPoolRunnerError.message, 'Database connection failed.');
    assert.equal(caughtPoolRunnerError.detail, undefined);
    assert.equal(caughtPoolRunnerError.hint, undefined);
    assert.equal(caughtPoolRunnerError.where, undefined);
    assert.equal(caughtPoolRunnerError.cause, undefined);
    assert.equal(util.inspect(caughtPoolRunnerError, { showHidden: true, depth: null }).includes('54329'), false);
    assert.equal(util.inspect(caughtPoolRunnerError, { showHidden: true, depth: null }).includes('127.0.0.1'), false);
  });
