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


test('P3-03: Admin CSV student import supports dry-run preview, atomic commit with auto-assignment, login, and password redaction', async () => {
  const adminLogin = await login('admin');
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.cookie;

  const period = await jsonReq('/api/admin/academic-periods', {
    method: 'POST', cookie: adminCookie, body: { code: 'CSV-2026', label: 'CSV Test Period' }
  });
  const prog = await jsonReq('/api/admin/programs', {
    method: 'POST', cookie: adminCookie, body: { code: 'BSIT-CSV', name: 'BS Information Technology' }
  });
  const cls = await jsonReq('/api/admin/student-classifications', {
    method: 'POST', cookie: adminCookie, body: { code: 'REG', label: 'Regular' }
  });
  const office = await jsonReq('/api/admin/offices', {
    method: 'POST', cookie: adminCookie, body: { code: 'LIB-CSV', name: 'CSV Library' }
  });
  const reqDef = await jsonReq('/api/admin/requirement-definitions', {
    method: 'POST', cookie: adminCookie, body: { code: 'LIB-OK', name: 'Library Clearance', officeId: office.body.office.id }
  });
  const tpl = await jsonReq('/api/admin/clearance-templates', {
    method: 'POST', cookie: adminCookie, body: { code: 'TPL-CSV', name: 'CSV Template', academicPeriodId: period.body.academicPeriod.id }
  });
  await jsonReq('/api/admin/template-requirements', {
    method: 'POST', cookie: adminCookie,
    body: { templateId: tpl.body.clearanceTemplate.id, requirementDefinitionId: reqDef.body.requirementDefinition.id, isMandatory: true }
  });

  // 1. Dry-run preview detects row errors without creating any users
  const badCsv = [
    'username,student_number,full_name,program_code,classification_code,year_level',
    'csv.good,2026-9001,Good Student,BSIT-CSV,REG,3rd Year',
    'csv.badprog,2026-9002,Bad Program Student,NOPE-999,REG,3rd Year',
    'csv.good,2026-9003,Dup Username,BSIT-CSV,REG,3rd Year'
  ].join('\n');

  const previewBad = await jsonReq('/api/admin/students/import-csv', {
    method: 'POST', cookie: adminCookie,
    body: { csvText: badCsv, defaultPassword: 'CsvStudentPass123!', templateId: tpl.body.clearanceTemplate.id, dryRun: true }
  });
  assert.equal(previewBad.status, 200);
  assert.equal(previewBad.body.dryRun, true);
  assert.equal(previewBad.body.validCount, 1);
  assert.equal(previewBad.body.errorCount, 2);
  assert.equal(JSON.stringify(previewBad.body).includes('CsvStudentPass123!'), false);

  // Attempting to commit invalid CSV fails atomically
  const failCommit = await jsonReq('/api/admin/students/import-csv', {
    method: 'POST', cookie: adminCookie,
    body: { csvText: badCsv, defaultPassword: 'CsvStudentPass123!', templateId: tpl.body.clearanceTemplate.id, dryRun: false }
  });
  assert.equal(failCommit.status, 400);
  assert.equal(failCommit.body.error.code, 'CSV_VALIDATION_FAILED');

  // 2. Valid CSV commits atomically with clearance auto-assignment
  const goodCsv = [
    'username,student_number,full_name,program_code,classification_code,year_level,contact_number',
    'csv.ana,2026-9101,"Reyes, Ana",BSIT-CSV,REG,4th Year,0917-111-2222',
    'csv.ben,2026-9102,Ben Cruz,BSIT-CSV,REG,3rd Year,0917-333-4444'
  ].join('\n');

  const commitRes = await jsonReq('/api/admin/students/import-csv', {
    method: 'POST', cookie: adminCookie,
    body: { csvText: goodCsv, defaultPassword: 'CsvStudentPass123!', templateId: tpl.body.clearanceTemplate.id, dryRun: false }
  });
  assert.equal(commitRes.status, 201);
  assert.equal(commitRes.body.createdUsersCount, 2);
  assert.equal(commitRes.body.createdProfilesCount, 2);
  assert.equal(commitRes.body.assignedClearancesCount, 2);

  // Imported student can log in and see auto-assigned clearance
  const stuLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'csv.ana', password: 'CsvStudentPass123!' })
  });
  assert.equal(stuLogin.status, 200);
  const stuCookie = stuLogin.headers.get('set-cookie').split(';')[0];
  const stuReqs = await jsonReq('/api/student/clearance-requests', { cookie: stuCookie });
  assert.equal(stuReqs.status, 200);
  assert.equal(stuReqs.body.requests.length, 1);
  assert.equal(stuReqs.body.requests[0].requirements.length, 1);

  // Audit log redacts passwords
  const auditRes = await jsonReq('/api/admin/audit-events?limit=50', { cookie: adminCookie });
  const rawAudit = JSON.stringify(auditRes.body.auditEvents);
  assert.equal(rawAudit.includes('CsvStudentPass123!'), false);
  assert.equal(rawAudit.includes('$argon2'), false);
});

test('P3-04: Bulk clearance assignment assigns by student list and cohort filter idempotently', async () => {
  const adminLogin = await login('admin');
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.cookie;

  const period = await jsonReq('/api/admin/academic-periods', {
    method: 'POST', cookie: adminCookie, body: { code: 'BLK-A-2026', label: 'Bulk Assign Period' }
  });
  const progA = await jsonReq('/api/admin/programs', {
    method: 'POST', cookie: adminCookie, body: { code: 'BSBA-A', name: 'BS Business Admin' }
  });
  const progB = await jsonReq('/api/admin/programs', {
    method: 'POST', cookie: adminCookie, body: { code: 'BSED-B', name: 'BS Education' }
  });
  const office = await jsonReq('/api/admin/offices', {
    method: 'POST', cookie: adminCookie, body: { code: 'REG-BA', name: 'Registrar Bulk' }
  });
  const reqDef = await jsonReq('/api/admin/requirement-definitions', {
    method: 'POST', cookie: adminCookie, body: { code: 'REG-OK', name: 'Registrar Clearance', officeId: office.body.office.id }
  });
  const tpl = await jsonReq('/api/admin/clearance-templates', {
    method: 'POST', cookie: adminCookie, body: { code: 'TPL-BA', name: 'Bulk Assign Template', academicPeriodId: period.body.academicPeriod.id }
  });
  await jsonReq('/api/admin/template-requirements', {
    method: 'POST', cookie: adminCookie,
    body: { templateId: tpl.body.clearanceTemplate.id, requirementDefinitionId: reqDef.body.requirementDefinition.id, isMandatory: true }
  });

  // Import 3 students across two programs (without template yet)
  const roster = [
    'username,student_number,full_name,program_code,year_level',
    'ba.stu1,2026-8001,Student One,BSBA-A,4th Year',
    'ba.stu2,2026-8002,Student Two,BSBA-A,4th Year',
    'ba.stu3,2026-8003,Student Three,BSED-B,3rd Year'
  ].join('\n');
  const imp = await jsonReq('/api/admin/students/import-csv', {
    method: 'POST', cookie: adminCookie,
    body: { csvText: roster, defaultPassword: 'BulkAssignPass123!', dryRun: false }
  });
  assert.equal(imp.status, 201);
  const [s1, s2, s3] = imp.body.students;

  // Bulk assign by explicit studentProfileIds (first student only)
  const firstRun = await jsonReq('/api/admin/clearance-assignments/bulk', {
    method: 'POST', cookie: adminCookie,
    body: { templateId: tpl.body.clearanceTemplate.id, studentProfileIds: [s1.studentProfileId] }
  });
  assert.equal(firstRun.status, 201);
  assert.equal(firstRun.body.createdCount, 1);
  assert.equal(firstRun.body.alreadyAssignedCount, 0);

  // Bulk assign by program cohort (BSBA-A has s1 + s2 -> s1 already assigned, s2 newly created)
  const cohortRun = await jsonReq('/api/admin/clearance-assignments/bulk', {
    method: 'POST', cookie: adminCookie,
    body: { templateId: tpl.body.clearanceTemplate.id, programId: progA.body.program.id }
  });
  assert.equal(cohortRun.status, 201);
  assert.equal(cohortRun.body.totalProcessed, 2);
  assert.equal(cohortRun.body.createdCount, 1);
  assert.equal(cohortRun.body.alreadyAssignedCount, 1);

  // Repeat cohort run is fully idempotent (200 OK, 0 created, 2 already assigned)
  const repeatRun = await jsonReq('/api/admin/clearance-assignments/bulk', {
    method: 'POST', cookie: adminCookie,
    body: { templateId: tpl.body.clearanceTemplate.id, programId: progA.body.program.id }
  });
  assert.equal(repeatRun.status, 200);
  assert.equal(repeatRun.body.createdCount, 0);
  assert.equal(repeatRun.body.alreadyAssignedCount, 2);

  // Confirm BSED-B student (s3) was NOT assigned by progA cohort
  const reqList = await jsonReq('/api/admin/clearance-requests', { cookie: adminCookie });
  const assignedProfileIds = new Set(reqList.body.clearanceRequests.map((r) => r.student_profile_id));
  assert.equal(assignedProfileIds.has(s1.studentProfileId), true);
  assert.equal(assignedProfileIds.has(s2.studentProfileId), true);
  assert.equal(assignedProfileIds.has(s3.studentProfileId), false);
});

test('P3-05: Admin registrar CSV report endpoint streams filtered clearance progress and enforces admin role', async () => {
  const unauth = await fetch(`${baseUrl}/api/admin/clearance-requests/export.csv`);
  assert.equal(unauth.status, 401);

  const adminLogin = await login('admin');
  const adminCookie = adminLogin.cookie;

  const period = await jsonReq('/api/admin/academic-periods', {
    method: 'POST', cookie: adminCookie, body: { code: 'RPT-2026', label: 'Report Period 2026' }
  });
  const prog = await jsonReq('/api/admin/programs', {
    method: 'POST', cookie: adminCookie, body: { code: 'BSCS-RPT', name: 'BS Computer Science' }
  });
  const office = await jsonReq('/api/admin/offices', {
    method: 'POST', cookie: adminCookie, body: { code: 'FIN-RPT', name: 'Finance Report' }
  });
  const reqDef = await jsonReq('/api/admin/requirement-definitions', {
    method: 'POST', cookie: adminCookie, body: { code: 'FIN-OK', name: 'Finance Clearance', officeId: office.body.office.id }
  });
  const tpl = await jsonReq('/api/admin/clearance-templates', {
    method: 'POST', cookie: adminCookie, body: { code: 'TPL-RPT', name: 'Report Template', academicPeriodId: period.body.academicPeriod.id }
  });
  await jsonReq('/api/admin/template-requirements', {
    method: 'POST', cookie: adminCookie,
    body: { templateId: tpl.body.clearanceTemplate.id, requirementDefinitionId: reqDef.body.requirementDefinition.id, isMandatory: true }
  });

  const imp = await jsonReq('/api/admin/students/import-csv', {
    method: 'POST', cookie: adminCookie,
    body: {
      csvText: 'username,student_number,full_name,program_code\nrpt.stu1,2026-7701,Report Student One,BSCS-RPT',
      defaultPassword: 'ReportPass123!',
      templateId: tpl.body.clearanceTemplate.id,
      dryRun: false
    }
  });
  assert.equal(imp.status, 201);

  const csvRes = await fetch(`${baseUrl}/api/admin/clearance-requests/export.csv?programCode=BSCS-RPT&status=in_progress`, {
    headers: { cookie: adminCookie }
  });
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.headers.get('content-type').includes('text/csv'));
  const csvBody = await csvRes.text();
  assert.ok(csvBody.includes('2026-7701,Report Student One,BSCS-RPT'));
  assert.ok(csvBody.includes(',In Progress,0,1,0,1,'));

  const clearedRes = await fetch(`${baseUrl}/api/admin/clearance-requests/export.csv?programCode=BSCS-RPT&status=cleared`, {
    headers: { cookie: adminCookie }
  });
  const clearedBody = await clearedRes.text();
  assert.equal(clearedBody.includes('2026-7701'), false);
});
