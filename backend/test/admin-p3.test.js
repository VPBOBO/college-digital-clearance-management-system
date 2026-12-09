import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import dotenv from 'dotenv';
import { assertLocalDatabaseTarget } from '../src/db-safety.js';

const here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(here, '../.env') });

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
  throw new Error('Admin P3 tests may run only against cdcms_td_r09_integration_test.');
}

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';
process.env.COOKIE_SECURE = 'false';

const [{ pool }, { createApp }, argon2Module, schemaRunnerModule] = await Promise.all([
  import('../src/db.js'),
  import('../src/app.js'),
  import('argon2'),
  import('../src/schema-runner.js')
]);
const argon2 = argon2Module.default;
const { applySchemaTransactional } = schemaRunnerModule;

const TEST_PASSWORD = 'admin-p3-test-password-only';
let server;
let baseUrl;
let seeded = {};

async function resetDatabase() {
  const current = await pool.query('SELECT current_database() AS name');
  assert.equal(current.rows[0].name, 'cdcms_td_r09_integration_test');
  assert.equal(process.env.ALLOW_TEST_DATABASE_RESET, 'YES');
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await applySchemaTransactional(pool);

  const roles = [
    'Student',
    'Instructor / Faculty Member',
    'Administrative Office Personnel',
    'Department Personnel',
    'Department Head',
    'System Administrator'
  ];
  for (const name of roles) {
    await pool.query('INSERT INTO role_catalog (name) VALUES ($1)', [name]);
  }

  const hash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const users = {};
  for (const [username, displayName, role] of [
    ['admin', 'Test System Administrator', 'System Administrator'],
    ['reviewer-a', 'Test Reviewer A', 'Administrative Office Personnel'],
    ['student-a', 'Test Student A', 'Student']
  ]) {
    const res = await pool.query(
      'INSERT INTO user_accounts (username, display_name, password_hash) VALUES ($1, $2, $3) RETURNING id',
      [username, displayName, hash]
    );
    users[username] = Number(res.rows[0].id);
    await pool.query(
      `INSERT INTO user_role_assignments (user_id, role_id)
       SELECT $1, id FROM role_catalog WHERE name = $2`,
      [users[username], role]
    );
  }
  seeded = { users };
}

async function login(username, password = TEST_PASSWORD) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? null, body: await res.json() };
}

async function jsonReq(path, { method = 'GET', cookie = null, body = undefined } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

before(async () => {
  await resetDatabase();
  const app = createApp(pool);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

beforeEach(async () => {
  await resetDatabase();
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test('P3 admin routes enforce authentication and System Administrator role boundary', async () => {
  const unauth = await jsonReq('/api/admin/users');
  assert.equal(unauth.status, 401);

  const studentLogin = await login('student-a');
  assert.equal(studentLogin.status, 200);
  const studentAttempt = await jsonReq('/api/admin/users', { cookie: studentLogin.cookie });
  assert.equal(studentAttempt.status, 403);

  const reviewerLogin = await login('reviewer-a');
  assert.equal(reviewerLogin.status, 200);
  const reviewerAttempt = await jsonReq('/api/admin/users', { cookie: reviewerLogin.cookie });
  assert.equal(reviewerAttempt.status, 403);

  const adminLogin = await login('admin');
  assert.equal(adminLogin.status, 200);
  const adminUsers = await jsonReq('/api/admin/users', { cookie: adminLogin.cookie });
  assert.equal(adminUsers.status, 200);
  assert.ok(adminUsers.body.users.length >= 3);

  // Admin approval authority over clearance items remains disabled by default.
  const adminStaffQueue = await jsonReq('/api/staff/review-items', { cookie: adminLogin.cookie });
  assert.equal(adminStaffQueue.status, 403);
});

test('P3 full admin configuration, assignment, instructions snapshot preservation, and audit log', async () => {
  const { cookie: adminCookie } = await login('admin');

  // 1. Academic structure & classifications
  const dept = await jsonReq('/api/admin/departments', {
    method: 'POST', cookie: adminCookie,
    body: { code: 'DEPT-CS', name: 'Sample Computing Department' }
  });
  assert.equal(dept.status, 201);

  const ay = await jsonReq('/api/admin/academic-years', {
    method: 'POST', cookie: adminCookie,
    body: { code: 'AY-2026-2027', label: 'Sample AY 2026-2027' }
  });
  assert.equal(ay.status, 201);

  const term = await jsonReq('/api/admin/terms', {
    method: 'POST', cookie: adminCookie,
    body: { code: 'TERM-1', label: 'First Sample Term', academicYearId: ay.body.academicYear.id }
  });
  assert.equal(term.status, 201);

  const period = await jsonReq('/api/admin/academic-periods', {
    method: 'POST', cookie: adminCookie,
    body: { code: 'PER-2026-1', label: 'Sample Period 2026-1' }
  });
  assert.equal(period.status, 201);

  const classification = await jsonReq('/api/admin/student-classifications', {
    method: 'POST', cookie: adminCookie,
    body: { code: 'REG', label: 'Regular (Sample)' }
  });
  assert.equal(classification.status, 201);

  const program = await jsonReq('/api/admin/programs', {
    method: 'POST', cookie: adminCookie,
    body: { code: 'BSCS-SAMPLE', name: 'Sample BS Computer Science', departmentId: dept.body.department.id }
  });
  assert.equal(program.status, 201);

  const office = await jsonReq('/api/admin/offices', {
    method: 'POST', cookie: adminCookie,
    body: { code: 'LIB-SAMPLE', name: 'Sample Library Office' }
  });
  assert.equal(office.status, 201);

  // 2. Provision new student and reviewer accounts
  const newStudentPassword = 'new-student-temp-pass-123';
  const createdStudentUser = await jsonReq('/api/admin/users', {
    method: 'POST', cookie: adminCookie,
    body: {
      username: 'p3-student',
      displayName: 'P3 Sample Student',
      password: newStudentPassword,
      roleName: 'Student'
    }
  });
  assert.equal(createdStudentUser.status, 201);
  assert.equal('password_hash' in createdStudentUser.body.user, false);
  assert.equal('password' in createdStudentUser.body.user, false);

  const createdReviewerUser = await jsonReq('/api/admin/users', {
    method: 'POST', cookie: adminCookie,
    body: {
      username: 'p3-reviewer',
      displayName: 'P3 Sample Reviewer',
      password: 'new-reviewer-temp-pass-123',
      roleName: 'Administrative Office Personnel'
    }
  });
  assert.equal(createdReviewerUser.status, 201);

  const staffAssign = await jsonReq('/api/admin/office-staff-assignments', {
    method: 'POST', cookie: adminCookie,
    body: { userId: createdReviewerUser.body.user.id, officeId: office.body.office.id }
  });
  assert.equal(staffAssign.status, 201);

  const studentProfile = await jsonReq('/api/admin/student-profiles', {
    method: 'POST', cookie: adminCookie,
    body: {
      userId: createdStudentUser.body.user.id,
      studentNumber: '2026-P3-001',
      fullName: 'P3 Sample Student',
      programId: program.body.program.id,
      classificationId: classification.body.studentClassification.id
    }
  });
  assert.equal(studentProfile.status, 201);

  // 3. Requirement definition (with instructions), template, and template requirement
  const reqDef = await jsonReq('/api/admin/requirement-definitions', {
    method: 'POST', cookie: adminCookie,
    body: {
      code: 'LIB-CLEAR',
      name: 'Library Book Clearance',
      instructions: 'Return all borrowed books and settle library fines at Window 2.',
      officeId: office.body.office.id
    }
  });
  assert.equal(reqDef.status, 201);

  const template = await jsonReq('/api/admin/clearance-templates', {
    method: 'POST', cookie: adminCookie,
    body: {
      code: 'TPL-2026-1',
      name: 'Sample 2026-1 Clearance Template',
      academicPeriodId: period.body.academicPeriod.id
    }
  });
  assert.equal(template.status, 201);

  const tr = await jsonReq('/api/admin/template-requirements', {
    method: 'POST', cookie: adminCookie,
    body: {
      templateId: template.body.clearanceTemplate.id,
      requirementDefinitionId: reqDef.body.requirementDefinition.id,
      isMandatory: true,
      remarkRequiredOnReject: 'REQUIRED',
      applicableProgramId: program.body.program.id
    }
  });
  assert.equal(tr.status, 201);

  // 4. Assign clearance and test idempotency
  const firstAssign = await jsonReq('/api/admin/clearance-assignments', {
    method: 'POST', cookie: adminCookie,
    body: {
      studentProfileId: studentProfile.body.studentProfile.id,
      templateId: template.body.clearanceTemplate.id
    }
  });
  assert.equal(firstAssign.status, 201);
  assert.equal(firstAssign.body.created, true);
  assert.equal(firstAssign.body.assignedRequirementCount, 1);

  const repeatAssign = await jsonReq('/api/admin/clearance-assignments', {
    method: 'POST', cookie: adminCookie,
    body: {
      studentProfileId: studentProfile.body.studentProfile.id,
      templateId: template.body.clearanceTemplate.id
    }
  });
  assert.equal(repeatAssign.status, 200);
  assert.equal(repeatAssign.body.created, false);
  assert.equal(repeatAssign.body.requestId, firstAssign.body.requestId);

  // 5. Mutate requirement instructions AFTER assignment and verify snapshot preservation
  const updatedReqDef = await jsonReq(`/api/admin/requirement-definitions/${reqDef.body.requirementDefinition.id}`, {
    method: 'PATCH', cookie: adminCookie,
    body: {
      name: 'Updated Library Clearance Name',
      instructions: 'Post-assignment instructions that must NOT overwrite historical snapshot.'
    }
  });
  assert.equal(updatedReqDef.status, 200);

  const studentSession = await login('p3-student', newStudentPassword);
  assert.equal(studentSession.status, 200);
  const studentClearance = await jsonReq('/api/student/clearance-requests', { cookie: studentSession.cookie });
  assert.equal(studentClearance.status, 200);
  assert.equal(studentClearance.body.requests.length, 1);
  const studentItem = studentClearance.body.requests[0].requirements[0];
  assert.equal(studentItem.requirementName, 'Library Book Clearance');
  assert.equal(studentItem.instructions, 'Return all borrowed books and settle library fines at Window 2.');

  const reviewerSession = await login('p3-reviewer', 'new-reviewer-temp-pass-123');
  assert.equal(reviewerSession.status, 200);
  const staffQueue = await jsonReq('/api/staff/review-items', { cookie: reviewerSession.cookie });
  assert.equal(staffQueue.status, 200);
  assert.equal(staffQueue.body.items.length, 1);
  assert.equal(staffQueue.body.items[0].requirement_instructions, 'Return all borrowed books and settle library fines at Window 2.');

  // 6. Self-deactivation guard and active-session revocation on user deactivation
  const selfDeactivate = await jsonReq(`/api/admin/users/${seeded.users.admin}/deactivate`, {
    method: 'POST', cookie: adminCookie
  });
  assert.equal(selfDeactivate.status, 400);
  assert.equal(selfDeactivate.body.error.code, 'SELF_DEACTIVATION_FORBIDDEN');

  const deactivateStudent = await jsonReq(`/api/admin/users/${createdStudentUser.body.user.id}/deactivate`, {
    method: 'POST', cookie: adminCookie
  });
  assert.equal(deactivateStudent.status, 200);
  assert.equal(deactivateStudent.body.user.is_active, false);

  const revokedSessionCheck = await jsonReq('/api/me', { cookie: studentSession.cookie });
  assert.equal(revokedSessionCheck.status, 401);

  // 7. Audit log completeness, secret redaction, and append-only immutability
  const auditRes = await jsonReq('/api/admin/audit-events?limit=100', { cookie: adminCookie });
  assert.equal(auditRes.status, 200);
  const actions = new Set(auditRes.body.auditEvents.map((e) => e.action));
  assert.ok(actions.has('CREATE'));
  assert.ok(actions.has('UPDATE'));
  assert.ok(actions.has('DEACTIVATE'));
  assert.ok(actions.has('ASSIGN_CLEARANCE'));

  const rawAudit = JSON.stringify(auditRes.body.auditEvents);
  assert.equal(rawAudit.includes(newStudentPassword), false);
  assert.equal(rawAudit.includes('password_hash'), false);
  assert.equal(rawAudit.includes('$argon2'), false);

  const firstAuditId = auditRes.body.auditEvents[0].id;
  await assert.rejects(
    () => pool.query("UPDATE admin_audit_events SET action = 'UPDATE' WHERE id = $1", [firstAuditId]),
    (err) => err.code === '55000'
  );
  await assert.rejects(
    () => pool.query('DELETE FROM admin_audit_events WHERE id = $1', [firstAuditId]),
    (err) => err.code === '55000'
  );
});
