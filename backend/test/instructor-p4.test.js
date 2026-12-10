import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import dotenv from 'dotenv';
import argon2 from 'argon2';
import { assertLocalDatabaseTarget } from '../src/db-safety.js';
import { applySchemaTransactional } from '../src/schema-runner.js';

dotenv.config();

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
if (!TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required and must target cdcms_td_r09_integration_test.');
}
const target = assertLocalDatabaseTarget(TEST_DATABASE_URL, {
  requiredSuffix: '_test',
  confirmationName: 'ALLOW_TEST_DATABASE_RESET',
  confirmationValue: 'YES'
});
if (target.databaseName !== 'cdcms_td_r09_integration_test') {
  throw new Error('Instructor P4 tests may run only against cdcms_td_r09_integration_test.');
}

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';
process.env.COOKIE_SECURE = 'false';

const { pool } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');

const ARGON = { type: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 };
let server;
let baseUrl;
let fixtures;

async function resetDb() {
  const current = await pool.query('SELECT current_database() AS name');
  assert.equal(current.rows[0].name, 'cdcms_td_r09_integration_test');
  assert.equal(process.env.ALLOW_TEST_DATABASE_RESET, 'YES');

  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await applySchemaTransactional(pool);

  for (const role of [
    'Student',
    'Instructor / Faculty Member',
    'Administrative Office Personnel',
    'Department Personnel',
    'Department Head',
    'System Administrator'
  ]) {
    await pool.query('INSERT INTO role_catalog (name) VALUES ($1)', [role]);
  }

  const hash = await argon2.hash('pass1234', ARGON);
  async function mkUser(username, displayName, roleName) {
    const u = (await pool.query(
      'INSERT INTO user_accounts (username, display_name, password_hash, is_active) VALUES ($1, $2, $3, TRUE) RETURNING id',
      [username, displayName, hash]
    )).rows[0].id;
    await pool.query(
      `INSERT INTO user_role_assignments (user_id, role_id, is_active)
       SELECT $1, id, TRUE FROM role_catalog WHERE name = $2`,
      [u, roleName]
    );
    return Number(u);
  }

  const adminId = await mkUser('admin', 'System Admin', 'System Administrator');
  const reviewerAId = await mkUser('reviewer-a', 'Office Reviewer A', 'Administrative Office Personnel');
  const instructorAId = await mkUser('instructor-a', 'Instructor Alpha', 'Instructor / Faculty Member');
  const instructorBId = await mkUser('instructor-b', 'Instructor Beta', 'Instructor / Faculty Member');
  const studentAUserId = await mkUser('student-a', 'Student Alpha', 'Student');
  const studentBUserId = await mkUser('student-b', 'Student Beta', 'Student');

  const periodId = Number((await pool.query(
    "INSERT INTO academic_periods (code, label, is_active) VALUES ('P4-2026', 'P4 Test Period', TRUE) RETURNING id"
  )).rows[0].id);
  const programAId = Number((await pool.query(
    "INSERT INTO programs (code, name, is_active) VALUES ('BSCS', 'Computer Science', TRUE) RETURNING id"
  )).rows[0].id);
  const officeAId = Number((await pool.query(
    "INSERT INTO offices (code, name, is_active) VALUES ('LIB', 'Library', TRUE) RETURNING id"
  )).rows[0].id);
  await pool.query(
    'INSERT INTO office_staff_assignments (user_id, office_id, is_active) VALUES ($1, $2, TRUE)',
    [reviewerAId, officeAId]
  );

  const studentAProfileId = Number((await pool.query(
    "INSERT INTO student_profiles (user_id, student_number, full_name, program_id, is_active) VALUES ($1, 'P4-STU-1', 'Student Alpha', $2, TRUE) RETURNING id",
    [studentAUserId, programAId]
  )).rows[0].id);
  const studentBProfileId = Number((await pool.query(
    "INSERT INTO student_profiles (user_id, student_number, full_name, program_id, is_active) VALUES ($1, 'P4-STU-2', 'Student Beta', $2, TRUE) RETURNING id",
    [studentBUserId, programAId]
  )).rows[0].id);

  const reqOfficeId = Number((await pool.query(
    "INSERT INTO requirement_definitions (code, name, instructions, office_id, is_active) VALUES ('OFF-LIB', 'Library Books Return', 'Return all borrowed books.', $1, TRUE) RETURNING id",
    [officeAId]
  )).rows[0].id);
  const templateId = Number((await pool.query(
    "INSERT INTO clearance_templates (code, name, academic_period_id, is_active) VALUES ('TPL-P4', 'P4 Template', $1, TRUE) RETURNING id",
    [periodId]
  )).rows[0].id);
  await pool.query(
    `INSERT INTO template_requirements (template_id, requirement_definition_id, is_mandatory, remark_required_on_reject, applicable_program_id, is_active)
     VALUES ($1, $2, TRUE, 'OPTIONAL', NULL, TRUE)`,
    [templateId, reqOfficeId]
  );

  fixtures = {
    adminId, reviewerAId, instructorAId, instructorBId,
    studentAUserId, studentBUserId,
    periodId, programAId, officeAId,
    studentAProfileId, studentBProfileId,
    reqOfficeId, templateId
  };
}

async function login(username, password = 'pass1234') {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  assert.equal(res.status, 200, `Login failed for ${username}`);
  return res.headers.get('set-cookie').split(';')[0];
}

async function apiReq(cookie, path, { method = 'GET', body } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json() };
}

before(async () => {
  server = http.createServer(createApp(pool));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(async () => {
  await resetDb();
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test('P4-01: Admin configures instructor assignments, enforces role validation, and audits mutations', async () => {
  const adminCookie = await login('admin');

  // Non-instructor account is rejected
  const bad = await apiReq(adminCookie, '/api/admin/instructor-assignments', {
    method: 'POST',
    body: {
      instructorUserId: fixtures.reviewerAId,
      studentProfileId: fixtures.studentAProfileId,
      academicPeriodId: fixtures.periodId,
      assignmentCode: 'CS-101',
      assignmentLabel: 'Intro to Computing'
    }
  });
  assert.equal(bad.status, 422);
  assert.equal(bad.data.error.code, 'INVALID_INSTRUCTOR');

  // Valid instructor assignment succeeds and is audited
  const created = await apiReq(adminCookie, '/api/admin/instructor-assignments', {
    method: 'POST',
    body: {
      instructorUserId: fixtures.instructorAId,
      studentProfileId: fixtures.studentAProfileId,
      academicPeriodId: fixtures.periodId,
      assignmentCode: 'CS-101',
      assignmentLabel: 'Intro to Computing',
      instructions: 'Submit final project.',
      isMandatory: true,
      remarkRequiredOnReject: 'REQUIRED'
    }
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.instructorAssignment.assignment_code, 'CS-101');

  const audit = await apiReq(adminCookie, '/api/admin/audit-events?entityType=instructor_student_assignment');
  assert.equal(audit.status, 200);
  assert.equal(audit.data.auditEvents.length, 1);
  assert.equal(audit.data.auditEvents[0].action, 'CREATE');
});

test('P4-02 (IR-002 / TS-07 / TS-11): Scoped instructor queues, cross-role isolation, append-only history, and combined completion', async () => {
  const adminCookie = await login('admin');
  const reviewerCookie = await login('reviewer-a');
  const instACookie = await login('instructor-a');
  const instBCookie = await login('instructor-b');
  const stuACookie = await login('student-a');

  // Assign instructor-a -> student-a (mandatory) and instructor-b -> student-b (mandatory)
  assert.equal((await apiReq(adminCookie, '/api/admin/instructor-assignments', {
    method: 'POST',
    body: {
      instructorUserId: fixtures.instructorAId,
      studentProfileId: fixtures.studentAProfileId,
      academicPeriodId: fixtures.periodId,
      assignmentCode: 'INST-CS101',
      assignmentLabel: 'CS101 Project Clearance',
      instructions: 'Upload final report.',
      isMandatory: true,
      remarkRequiredOnReject: 'REQUIRED'
    }
  })).status, 201);

  assert.equal((await apiReq(adminCookie, '/api/admin/instructor-assignments', {
    method: 'POST',
    body: {
      instructorUserId: fixtures.instructorBId,
      studentProfileId: fixtures.studentBProfileId,
      academicPeriodId: fixtures.periodId,
      assignmentCode: 'INST-LAB201',
      assignmentLabel: 'Lab Kit Clearance',
      isMandatory: true,
      remarkRequiredOnReject: 'OPTIONAL'
    }
  })).status, 201);

  // Generate clearance for both students
  const assignA = await apiReq(adminCookie, '/api/admin/clearance-assignments', {
    method: 'POST',
    body: { studentProfileId: fixtures.studentAProfileId, templateId: fixtures.templateId }
  });
  assert.equal(assignA.status, 201);
  assert.equal(assignA.data.assignedOfficeRequirementCount, 1);
  assert.equal(assignA.data.assignedInstructorRequirementCount, 1);
  assert.equal(assignA.data.assignedRequirementCount, 2);

  const assignB = await apiReq(adminCookie, '/api/admin/clearance-assignments', {
    method: 'POST',
    body: { studentProfileId: fixtures.studentBProfileId, templateId: fixtures.templateId }
  });
  assert.equal(assignB.status, 201);

  // Role isolation: office reviewer blocked from /api/instructor/*, instructor blocked from /api/staff/*
  assert.equal((await apiReq(reviewerCookie, '/api/instructor/review-items')).status, 403);
  assert.equal((await apiReq(instACookie, '/api/staff/review-items')).status, 403);

  // IR-002 scoping: instructor-a sees only student-a; instructor-b sees only student-b
  const queueA = await apiReq(instACookie, '/api/instructor/review-items?status=Pending');
  assert.equal(queueA.status, 200);
  assert.equal(queueA.data.items.length, 1);
  assert.equal(queueA.data.items[0].student_number, 'P4-STU-1');
  assert.equal(queueA.data.counts.pending, 1);

  const queueB = await apiReq(instBCookie, '/api/instructor/review-items?status=Pending');
  assert.equal(queueB.status, 200);
  assert.equal(queueB.data.items.length, 1);
  assert.equal(queueB.data.items[0].student_number, 'P4-STU-2');

  const recordAId = queueA.data.items[0].record_id;
  const recordBId = queueB.data.items[0].record_id;

  // Cross-instructor isolation: instructor-a cannot view or decide instructor-b's item
  assert.equal((await apiReq(instACookie, `/api/instructor/review-items/${recordBId}`)).status, 404);
  const crossDecision = await apiReq(instACookie, `/api/instructor/review-items/${recordBId}/decision`, {
    method: 'POST',
    body: { decision: 'Approved' }
  });
  assert.equal(crossDecision.status, 403);
  assert.equal(crossDecision.data.error.code, 'INSTRUCTOR_ASSIGNMENT_REQUIRED');

  // TS-11 combined completion: approving only office requirement leaves student-a incomplete (1/2)
  const staffQueue = await apiReq(reviewerCookie, '/api/staff/review-items?status=Pending');
  const officeRecA = staffQueue.data.items.find((i) => i.student_number === 'P4-STU-1');
  assert.equal((await apiReq(reviewerCookie, `/api/staff/review-items/${officeRecA.record_id}/decision`, {
    method: 'POST',
    body: { decision: 'Approved' }
  })).status, 200);

  const stuMid = await apiReq(stuACookie, '/api/student/clearance-requests');
  assert.equal(stuMid.status, 200);
  assert.equal(stuMid.data.requests[0].completion.isComplete, false);
  assert.equal(stuMid.data.requests[0].completion.mandatoryTotal, 2);
  assert.equal(stuMid.data.requests[0].completion.mandatoryApproved, 1);

  // TS-07: instructor-a approves assigned item -> records actor/time/result & completes student clearance (2/2)
  const instApprove = await apiReq(instACookie, `/api/instructor/review-items/${recordAId}/decision`, {
    method: 'POST',
    body: { decision: 'Approved', remark: 'All project files verified.' }
  });
  assert.equal(instApprove.status, 200);
  assert.equal(instApprove.data.previousStatus, 'Pending');
  assert.equal(instApprove.data.newStatus, 'Approved');

  // Second decision must fail with 409 DECISION_CONFLICT (no reopen/revoke)
  const repeat = await apiReq(instACookie, `/api/instructor/review-items/${recordAId}/decision`, {
    method: 'POST',
    body: { decision: 'Rejected', remark: 'Too late' }
  });
  assert.equal(repeat.status, 409);

  // Detail endpoint returns append-only history event
  const detailA = await apiReq(instACookie, `/api/instructor/review-items/${recordAId}`);
  assert.equal(detailA.status, 200);
  assert.equal(detailA.data.history.length, 1);
  assert.equal(detailA.data.history[0].actor_username, 'instructor-a');
  assert.equal(detailA.data.history[0].new_status, 'Approved');

  // Append-only trigger rejects UPDATE and DELETE on instructor_processing_history_events
  await assert.rejects(
    () => pool.query("UPDATE instructor_processing_history_events SET remark = 'tampered'"),
    /append-only/
  );
  await assert.rejects(
    () => pool.query('DELETE FROM instructor_processing_history_events'),
    /append-only/
  );

  // Student-a now sees Requirements Complete (2/2) with both OFFICE and INSTRUCTOR entries
  const stuDone = await apiReq(stuACookie, '/api/student/clearance-requests');
  assert.equal(stuDone.data.requests[0].completion.isComplete, true);
  assert.equal(stuDone.data.requests[0].completion.mandatoryApproved, 2);
  const types = stuDone.data.requests[0].requirements.map((r) => r.responsibilityType);
  assert.deepEqual(types, ['OFFICE', 'INSTRUCTOR']);
});

test('P4-03 (TS-08): Rejection remark policies REQUIRED, OPTIONAL, and UNSPECIFIED', async () => {
  const adminCookie = await login('admin');
  const instACookie = await login('instructor-a');

  for (const [code, policy] of [
    ['POL-REQ', 'REQUIRED'],
    ['POL-OPT', 'OPTIONAL'],
    ['POL-UNS', 'UNSPECIFIED']
  ]) {
    assert.equal((await apiReq(adminCookie, '/api/admin/instructor-assignments', {
      method: 'POST',
      body: {
        instructorUserId: fixtures.instructorAId,
        studentProfileId: fixtures.studentAProfileId,
        academicPeriodId: fixtures.periodId,
        assignmentCode: code,
        assignmentLabel: `Policy ${policy}`,
        isMandatory: false,
        remarkRequiredOnReject: policy
      }
    })).status, 201);
  }

  assert.equal((await apiReq(adminCookie, '/api/admin/clearance-assignments', {
    method: 'POST',
    body: { studentProfileId: fixtures.studentAProfileId, templateId: fixtures.templateId }
  })).status, 201);

  const queue = await apiReq(instACookie, '/api/instructor/review-items?status=Pending');
  const byCode = Object.fromEntries(queue.data.items.map((i) => [i.requirement_code, i.record_id]));

  // Remarks over 1000 characters are blocked (422); blank or optional remarks succeed regardless of legacy flag
  const reqTooLong = await apiReq(instACookie, `/api/instructor/review-items/${byCode['POL-REQ']}/decision`, {
    method: 'POST',
    body: { decision: 'Rejected', remark: 'x'.repeat(1001) }
  });
  assert.equal(reqTooLong.status, 422);
  assert.equal(reqTooLong.data.error.code, 'REMARK_TOO_LONG');

  const reqBlank = await apiReq(instACookie, `/api/instructor/review-items/${byCode['POL-REQ']}/decision`, {
    method: 'POST',
    body: { decision: 'Rejected', remark: '   ' }
  });
  assert.equal(reqBlank.status, 200);
  assert.equal(reqBlank.data.remark, null);

  // Non-empty optional remark is trimmed and stored
  const optWithNote = await apiReq(instACookie, `/api/instructor/review-items/${byCode['POL-OPT']}/decision`, {
    method: 'POST',
    body: { decision: 'Rejected', remark: '  Missing signed lab sheet.  ' }
  });
  assert.equal(optWithNote.status, 200);
  assert.equal(optWithNote.data.remark, 'Missing signed lab sheet.');

  // UNSPECIFIED permits empty remark
  const unsBlank = await apiReq(instACookie, `/api/instructor/review-items/${byCode['POL-UNS']}/decision`, {
    method: 'POST',
    body: { decision: 'Rejected' }
  });
  assert.equal(unsBlank.status, 200);
});

test('P4-04 (TD-R09 & AUTH-07): Historical snapshots survive config edits; inactive assignment blocks pending decisions', async () => {
  const adminCookie = await login('admin');
  const instACookie = await login('instructor-a');
  const stuACookie = await login('student-a');

  const assignment = await apiReq(adminCookie, '/api/admin/instructor-assignments', {
    method: 'POST',
    body: {
      instructorUserId: fixtures.instructorAId,
      studentProfileId: fixtures.studentAProfileId,
      academicPeriodId: fixtures.periodId,
      assignmentCode: 'HIST-01',
      assignmentLabel: 'Original Instructor Label',
      instructions: 'Original instructions',
      isMandatory: true,
      remarkRequiredOnReject: 'REQUIRED'
    }
  });
  assert.equal(assignment.status, 201);
  const assignmentId = assignment.data.instructorAssignment.id;

  assert.equal((await apiReq(adminCookie, '/api/admin/clearance-assignments', {
    method: 'POST',
    body: { studentProfileId: fixtures.studentAProfileId, templateId: fixtures.templateId }
  })).status, 201);

  const queueBefore = await apiReq(instACookie, '/api/instructor/review-items?status=Pending');
  const recordId = queueBefore.data.items[0].record_id;

  // Admin renames instructor display_name and edits assignment label/policy
  await pool.query("UPDATE user_accounts SET display_name = 'Renamed Instructor' WHERE id = $1", [fixtures.instructorAId]);
  assert.equal((await apiReq(adminCookie, `/api/admin/instructor-assignments/${assignmentId}`, {
    method: 'PATCH',
    body: {
      assignmentLabel: 'Mutated Future Label',
      remarkRequiredOnReject: 'OPTIONAL'
    }
  })).status, 200);

  // Snapshot on existing record remains unchanged after admin config edits
  const stuView = await apiReq(stuACookie, '/api/student/clearance-requests');
  const instItem = stuView.data.requests[0].requirements.find((r) => r.responsibilityType === 'INSTRUCTOR');
  assert.equal(instItem.requirementName, 'Original Instructor Label');
  assert.equal(instItem.responsibleParty, 'Instructor Alpha');

  const snapRow = (await pool.query(
    'SELECT remark_required_on_reject_snapshot FROM instructor_clearance_records WHERE id = $1',
    [recordId]
  )).rows[0];
  assert.equal(snapRow.remark_required_on_reject_snapshot, 'REQUIRED');

  // AUTH-07: Deactivating the instructor assignment blocks pending decisions
  assert.equal((await apiReq(adminCookie, `/api/admin/instructor-assignments/${assignmentId}/deactivate`, {
    method: 'POST'
  })).status, 200);

  const blocked = await apiReq(instACookie, `/api/instructor/review-items/${recordId}/decision`, {
    method: 'POST',
    body: { decision: 'Approved' }
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.error.code, 'INSTRUCTOR_ASSIGNMENT_INACTIVE');
});
