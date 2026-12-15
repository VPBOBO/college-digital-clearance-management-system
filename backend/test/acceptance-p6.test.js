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
  throw new Error('P6 acceptance tests may run only against cdcms_td_r09_integration_test.');
}

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';
process.env.COOKIE_SECURE = 'false';

const { pool } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');

const ARGON = { type: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const ADMIN_PASS = 'admin-p6-pass-123';
let server;
let baseUrl;
let adminId;

async function resetEmptyWithAdmin() {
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

  const hash = await argon2.hash(ADMIN_PASS, ARGON);
  adminId = Number((await pool.query(
    'INSERT INTO user_accounts (username, display_name, password_hash, is_active) VALUES ($1, $2, $3, TRUE) RETURNING id',
    ['p6-admin', 'P6 System Administrator', hash]
  )).rows[0].id);

  await pool.query(
    `INSERT INTO user_role_assignments (user_id, role_id, is_active)
     SELECT $1, id, TRUE FROM role_catalog WHERE name = 'System Administrator'`,
    [adminId]
  );
}

async function login(username, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const data = await res.json();
  const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? null;
  return { status: res.status, cookie, data };
}

async function apiReq(cookie, path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, data };
}

before(async () => {
  server = http.createServer(createApp(pool));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(async () => {
  await resetEmptyWithAdmin();
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test('P6-01 (MAC-002..007, MAC-009..011): Full end-to-end lifecycle from admin setup through office/instructor processing, completion, and history preservation', async () => {
  const adminLogin = await login('p6-admin', ADMIN_PASS);
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.cookie;

  // TS-03 / TS-04 / MAC-004: Admin configures academic catalogs, office, requirements, and template
  const dept = await apiReq(adminCookie, '/api/admin/departments', {
    method: 'POST',
    body: { code: 'P6-CS', name: 'Sample Computing Department' }
  });
  assert.equal(dept.status, 201);

  const ay = await apiReq(adminCookie, '/api/admin/academic-years', {
    method: 'POST',
    body: { code: 'AY-2026-2027', label: 'Sample AY 2026-2027' }
  });
  assert.equal(ay.status, 201);

  const term = await apiReq(adminCookie, '/api/admin/terms', {
    method: 'POST',
    body: { code: 'SEM-2', label: 'Second Semester (Sample)', academicYearId: ay.data.academicYear.id }
  });
  assert.equal(term.status, 201);

  const period = await apiReq(adminCookie, '/api/admin/academic-periods', {
    method: 'POST',
    body: { code: 'P6-2026-2', label: 'Sample Period 2026-2' }
  });
  assert.equal(period.status, 201);

  const classification = await apiReq(adminCookie, '/api/admin/student-classifications', {
    method: 'POST',
    body: { code: 'REG', label: 'Regular (Sample)' }
  });
  assert.equal(classification.status, 201);

  const program = await apiReq(adminCookie, '/api/admin/programs', {
    method: 'POST',
    body: { code: 'BSCS', name: 'Sample BS Computer Science', departmentId: dept.data.department.id }
  });
  assert.equal(program.status, 201);

  const office = await apiReq(adminCookie, '/api/admin/offices', {
    method: 'POST',
    body: { code: 'LIB-P6', name: 'Sample Central Library' }
  });
  assert.equal(office.status, 201);

  const reqMandatoryOffice = await apiReq(adminCookie, '/api/admin/requirement-definitions', {
    method: 'POST',
    body: {
      code: 'LIB-BOOKS',
      name: 'Library Book Return',
      instructions: 'Return all borrowed books at Counter 1.',
      officeId: office.data.office.id
    }
  });
  assert.equal(reqMandatoryOffice.status, 201);

  const reqOptionalOffice = await apiReq(adminCookie, '/api/admin/requirement-definitions', {
    method: 'POST',
    body: {
      code: 'LIB-SURVEY',
      name: 'Library Exit Survey',
      instructions: 'Optional feedback form.',
      officeId: office.data.office.id
    }
  });
  assert.equal(reqOptionalOffice.status, 201);

  const template = await apiReq(adminCookie, '/api/admin/clearance-templates', {
    method: 'POST',
    body: {
      code: 'TPL-P6-2026',
      name: 'Sample P6 Clearance Template',
      academicPeriodId: period.data.academicPeriod.id
    }
  });
  assert.equal(template.status, 201);

  assert.equal((await apiReq(adminCookie, '/api/admin/template-requirements', {
    method: 'POST',
    body: {
      templateId: template.data.clearanceTemplate.id,
      requirementDefinitionId: reqMandatoryOffice.data.requirementDefinition.id,
      isMandatory: true,
      remarkRequiredOnReject: 'REQUIRED',
      applicableProgramId: program.data.program.id
    }
  })).status, 201);

  assert.equal((await apiReq(adminCookie, '/api/admin/template-requirements', {
    method: 'POST',
    body: {
      templateId: template.data.clearanceTemplate.id,
      requirementDefinitionId: reqOptionalOffice.data.requirementDefinition.id,
      isMandatory: false,
      remarkRequiredOnReject: 'OPTIONAL',
      applicableProgramId: program.data.program.id
    }
  })).status, 201);

  // TS-01 / MAC-003: Provision reviewer, instructor, and two students with Argon2id hashes
  const userPass = 'p6-demo-pass-123';
  const revUser = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST',
    body: { username: 'p6-rev', displayName: 'Sample Library Reviewer', password: userPass, roleName: 'Administrative Office Personnel' }
  });
  const instUser = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST',
    body: { username: 'p6-inst', displayName: 'Sample Capstone Instructor', password: userPass, roleName: 'Instructor / Faculty Member' }
  });
  const stu1User = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST',
    body: { username: 'p6-stu-1', displayName: 'Sample Student One', password: userPass, roleName: 'Student' }
  });
  const stu2User = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST',
    body: { username: 'p6-stu-2', displayName: 'Sample Student Two', password: userPass, roleName: 'Student' }
  });
  for (const res of [revUser, instUser, stu1User, stu2User]) {
    assert.equal(res.status, 201);
    assert.equal(JSON.stringify(res.data).includes('$argon2'), false);
    assert.equal(JSON.stringify(res.data).includes(userPass), false);
  }

  // Verify Argon2id hash format in PostgreSQL (MAC-003)
  const storedHashes = await pool.query(
    "SELECT username, password_hash FROM user_accounts WHERE username IN ('p6-rev', 'p6-inst', 'p6-stu-1', 'p6-stu-2')"
  );
  assert.equal(storedHashes.rowCount, 4);
  for (const row of storedHashes.rows) {
    assert.match(row.password_hash, /^\$argon2id\$/);
    assert.equal(await argon2.verify(row.password_hash, userPass), true);
  }

  assert.equal((await apiReq(adminCookie, '/api/admin/office-staff-assignments', {
    method: 'POST',
    body: { userId: revUser.data.user.id, officeId: office.data.office.id }
  })).status, 201);

  const stu1Profile = await apiReq(adminCookie, '/api/admin/student-profiles', {
    method: 'POST',
    body: {
      userId: stu1User.data.user.id,
      studentNumber: 'P6-2026-001',
      fullName: 'Sample Student One',
      programId: program.data.program.id,
      classificationId: classification.data.studentClassification.id
    }
  });
  const stu2Profile = await apiReq(adminCookie, '/api/admin/student-profiles', {
    method: 'POST',
    body: {
      userId: stu2User.data.user.id,
      studentNumber: 'P6-2026-002',
      fullName: 'Sample Student Two',
      programId: program.data.program.id,
      classificationId: classification.data.studentClassification.id
    }
  });
  assert.equal(stu1Profile.status, 201);
  assert.equal(stu2Profile.status, 201);

  const instAssign = await apiReq(adminCookie, '/api/admin/instructor-assignments', {
    method: 'POST',
    body: {
      instructorUserId: instUser.data.user.id,
      studentProfileId: stu1Profile.data.studentProfile.id,
      academicPeriodId: period.data.academicPeriod.id,
      assignmentCode: 'CAP-401',
      assignmentLabel: 'Capstone Manuscript Clearance',
      instructions: 'Upload signed final manuscript.',
      isMandatory: true,
      remarkRequiredOnReject: 'REQUIRED'
    }
  });
  assert.equal(instAssign.status, 201);

  // TS-06: Generate clearances for both students
  const gen1 = await apiReq(adminCookie, '/api/admin/clearance-assignments', {
    method: 'POST',
    body: { studentProfileId: stu1Profile.data.studentProfile.id, templateId: template.data.clearanceTemplate.id }
  });
  assert.equal(gen1.status, 201);
  assert.equal(gen1.data.assignedOfficeRequirementCount, 2);
  assert.equal(gen1.data.assignedInstructorRequirementCount, 1);

  const gen2 = await apiReq(adminCookie, '/api/admin/clearance-assignments', {
    method: 'POST',
    body: { studentProfileId: stu2Profile.data.studentProfile.id, templateId: template.data.clearanceTemplate.id }
  });
  assert.equal(gen2.status, 201);
  assert.equal(gen2.data.assignedOfficeRequirementCount, 2);
  assert.equal(gen2.data.assignedInstructorRequirementCount, 0);

  // Sign in all four non-admin actors
  const revCookie = (await login('p6-rev', userPass)).cookie;
  const instCookie = (await login('p6-inst', userPass)).cookie;
  const stu1Cookie = (await login('p6-stu-1', userPass)).cookie;
  const stu2Cookie = (await login('p6-stu-2', userPass)).cookie;

  // TS-09 / MAC-005 / TS-02: Student-1 sees own items; Student-2 cannot read Student-1's request
  const stu1Start = await apiReq(stu1Cookie, '/api/student/clearance-requests');
  assert.equal(stu1Start.status, 200);
  assert.equal(stu1Start.data.requests.length, 1);
  const stu1Req = stu1Start.data.requests[0];
  assert.equal(stu1Req.completion.isComplete, false);
  assert.equal(stu1Req.completion.displayLabel, 'In Progress');
  assert.equal(stu1Req.completion.mandatoryTotal, 2);
  assert.equal(stu1Req.completion.mandatoryApproved, 0);
  assert.equal(stu1Req.requirements.length, 3);

  const crossStudentRead = await apiReq(stu2Cookie, `/api/student/clearance-requests/${stu1Req.requestId}`);
  assert.equal(crossStudentRead.status, 404);

  // TS-02 / TS-08 / MAC-010: Invalid inputs and unauthorized actions fail cleanly without mutating state
  const revQueue = await apiReq(revCookie, '/api/staff/review-items?status=Pending');
  assert.equal(revQueue.status, 200);
  const stu1OfficeMandatory = revQueue.data.items.find(
    (i) => i.student_number === 'P6-2026-001' && i.requirement_code === 'LIB-BOOKS'
  );
  const stu2OfficeMandatory = revQueue.data.items.find(
    (i) => i.student_number === 'P6-2026-002' && i.requirement_code === 'LIB-BOOKS'
  );
  const stu2OfficeOptional = revQueue.data.items.find(
    (i) => i.student_number === 'P6-2026-002' && i.requirement_code === 'LIB-SURVEY'
  );

  const instQueue = await apiReq(instCookie, '/api/instructor/review-items?status=Pending');
  assert.equal(instQueue.status, 200);
  assert.equal(instQueue.data.items.length, 1);
  const stu1InstItem = instQueue.data.items[0];

  // Student cannot decide office or instructor items
  assert.equal((await apiReq(stu1Cookie, `/api/staff/review-items/${stu1OfficeMandatory.record_id}/decision`, {
    method: 'POST', body: { decision: 'Approved' }
  })).status, 403);
  assert.equal((await apiReq(stu1Cookie, `/api/instructor/review-items/${stu1InstItem.record_id}/decision`, {
    method: 'POST', body: { decision: 'Approved' }
  })).status, 403);

  // Role isolation between office reviewer and instructor
  assert.equal((await apiReq(revCookie, '/api/instructor/review-items')).status, 403);
  assert.equal((await apiReq(instCookie, '/api/staff/review-items')).status, 403);

  // Oversized remarks (>1000 chars) are rejected with 422 on both office and instructor routes
  assert.equal((await apiReq(revCookie, `/api/staff/review-items/${stu1OfficeMandatory.record_id}/decision`, {
    method: 'POST', body: { decision: 'Rejected', remark: 'x'.repeat(1001) }
  })).status, 422);
  assert.equal((await apiReq(instCookie, `/api/instructor/review-items/${stu1InstItem.record_id}/decision`, {
    method: 'POST', body: { decision: 'Rejected', remark: 'x'.repeat(1001) }
  })).status, 422);

  // TS-07 / TS-08 / TS-11 / TS-16 / TS-17: Process Student-1 to completion and Student-2 to Needs Attention
  assert.equal((await apiReq(revCookie, `/api/staff/review-items/${stu1OfficeMandatory.record_id}/decision`, {
    method: 'POST', body: { decision: 'Approved', remark: 'Books returned in good condition.' }
  })).status, 200);

  // Mid-way check: 1/2 mandatory approved -> still incomplete
  const stu1Mid = await apiReq(stu1Cookie, `/api/student/clearance-requests/${stu1Req.requestId}`);
  assert.equal(stu1Mid.data.request.completion.isComplete, false);
  assert.equal(stu1Mid.data.request.completion.mandatoryApproved, 1);
  assert.equal(stu1Mid.data.request.completion.displayLabel, 'In Progress');

  // Instructor approves Student-1's mandatory capstone item -> 2/2 mandatory approved -> Requirements Complete (optional item remains Pending)
  assert.equal((await apiReq(instCookie, `/api/instructor/review-items/${stu1InstItem.record_id}/decision`, {
    method: 'POST', body: { decision: 'Approved', remark: 'Manuscript approved.' }
  })).status, 200);

  const stu1Complete = await apiReq(stu1Cookie, `/api/student/clearance-requests/${stu1Req.requestId}`);
  assert.equal(stu1Complete.status, 200);
  assert.equal(stu1Complete.data.request.completion.isComplete, true);
  assert.equal(stu1Complete.data.request.completion.mandatoryApproved, 2);
  assert.equal(stu1Complete.data.request.completion.mandatoryTotal, 2);
  assert.equal(stu1Complete.data.request.completion.displayLabel, 'Requirements Complete');

  // Student-2: OPTIONAL reject allows blank remark; REQUIRED reject succeeds with remark -> Needs Attention
  assert.equal((await apiReq(revCookie, `/api/staff/review-items/${stu2OfficeOptional.record_id}/decision`, {
    method: 'POST', body: { decision: 'Rejected', remark: '' }
  })).status, 200);
  assert.equal((await apiReq(revCookie, `/api/staff/review-items/${stu2OfficeMandatory.record_id}/decision`, {
    method: 'POST', body: { decision: 'Rejected', remark: 'Unreturned reference manual.' }
  })).status, 200);

  const stu2After = await apiReq(stu2Cookie, '/api/student/clearance-requests');
  assert.equal(stu2After.data.requests[0].completion.isComplete, false);
  assert.equal(stu2After.data.requests[0].completion.displayLabel, 'Needs Attention');

  // TS-14 / MAC-011: Post-completion config edits and reviewer/instructor deactivation preserve historical context
  assert.equal((await apiReq(adminCookie, `/api/admin/requirement-definitions/${reqMandatoryOffice.data.requirementDefinition.id}`, {
    method: 'PATCH',
    body: { name: 'Renamed Future Library Rule', instructions: 'New future instructions.' }
  })).status, 200);
  assert.equal((await apiReq(adminCookie, `/api/admin/instructor-assignments/${instAssign.data.instructorAssignment.id}`, {
    method: 'PATCH',
    body: { assignmentLabel: 'Renamed Future Capstone Rule', instructions: 'Different future instructions.' }
  })).status, 200);
  assert.equal((await apiReq(adminCookie, `/api/admin/users/${revUser.data.user.id}/deactivate`, { method: 'POST' })).status, 200);
  assert.equal((await apiReq(adminCookie, `/api/admin/users/${instUser.data.user.id}/deactivate`, { method: 'POST' })).status, 200);

  // Deactivated reviewer and instructor sessions are immediately revoked
  assert.equal((await apiReq(revCookie, '/api/me')).status, 401);
  assert.equal((await apiReq(instCookie, '/api/me')).status, 401);

  // Student-1 still sees original snapshotted names, instructions, and remarks
  const stu1AfterMutation = await apiReq(stu1Cookie, `/api/student/clearance-requests/${stu1Req.requestId}`);
  const officeItem = stu1AfterMutation.data.request.requirements.find((r) => r.requirementCode === 'LIB-BOOKS');
  const instItem = stu1AfterMutation.data.request.requirements.find((r) => r.requirementCode === 'CAP-401');
  assert.equal(officeItem.requirementName, 'Library Book Return');
  assert.equal(officeItem.instructions, 'Return all borrowed books at Counter 1.');
  assert.equal(officeItem.responsibleParty, 'Sample Central Library');
  assert.equal(officeItem.remark, 'Books returned in good condition.');
  assert.equal(instItem.requirementName, 'Capstone Manuscript Clearance');
  assert.equal(instItem.instructions, 'Upload signed final manuscript.');
  assert.equal(instItem.responsibleParty, 'Sample Capstone Instructor');
  assert.equal(instItem.remark, 'Manuscript approved.');
});

test('P6-02 (TS-10 / RH-007 / MAC-011): Seeded-fixture multi-event history preservation without exposing an in-app reopen workflow', async () => {
  // Supplemental backend/DB history representation test per v0.3 TS-10 (not an in-app recovery flow).
  const adminCookie = (await login('p6-admin', ADMIN_PASS)).cookie;
  const period = await apiReq(adminCookie, '/api/admin/academic-periods', {
    method: 'POST', body: { code: 'TS10-2026', label: 'TS-10 Period' }
  });
  const program = await apiReq(adminCookie, '/api/admin/programs', {
    method: 'POST', body: { code: 'TS10-PROG', name: 'TS-10 Program' }
  });
  const office = await apiReq(adminCookie, '/api/admin/offices', {
    method: 'POST', body: { code: 'TS10-OFF', name: 'TS-10 Office' }
  });
  const reqDef = await apiReq(adminCookie, '/api/admin/requirement-definitions', {
    method: 'POST', body: { code: 'TS10-REQ', name: 'TS-10 Requirement', officeId: office.data.office.id }
  });
  const tpl = await apiReq(adminCookie, '/api/admin/clearance-templates', {
    method: 'POST', body: { code: 'TS10-TPL', name: 'TS-10 Template', academicPeriodId: period.data.academicPeriod.id }
  });
  await apiReq(adminCookie, '/api/admin/template-requirements', {
    method: 'POST',
    body: { templateId: tpl.data.clearanceTemplate.id, requirementDefinitionId: reqDef.data.requirementDefinition.id, isMandatory: true, remarkRequiredOnReject: 'REQUIRED' }
  });

  const rev = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST', body: { username: 'ts10-rev', displayName: 'TS10 Reviewer', password: 'ts10-pass-123', roleName: 'Administrative Office Personnel' }
  });
  const inst = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST', body: { username: 'ts10-inst', displayName: 'TS10 Instructor', password: 'ts10-pass-123', roleName: 'Instructor / Faculty Member' }
  });
  const stu = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST', body: { username: 'ts10-stu', displayName: 'TS10 Student', password: 'ts10-pass-123', roleName: 'Student' }
  });
  await apiReq(adminCookie, '/api/admin/office-staff-assignments', {
    method: 'POST', body: { userId: rev.data.user.id, officeId: office.data.office.id }
  });
  const stuProfile = await apiReq(adminCookie, '/api/admin/student-profiles', {
    method: 'POST', body: { userId: stu.data.user.id, studentNumber: 'TS10-001', fullName: 'TS10 Student', programId: program.data.program.id }
  });
  await apiReq(adminCookie, '/api/admin/instructor-assignments', {
    method: 'POST',
    body: {
      instructorUserId: inst.data.user.id,
      studentProfileId: stuProfile.data.studentProfile.id,
      academicPeriodId: period.data.academicPeriod.id,
      assignmentCode: 'TS10-INST',
      assignmentLabel: 'TS10 Instructor Check',
      isMandatory: true,
      remarkRequiredOnReject: 'REQUIRED'
    }
  });
  await apiReq(adminCookie, '/api/admin/clearance-assignments', {
    method: 'POST', body: { studentProfileId: stuProfile.data.studentProfile.id, templateId: tpl.data.clearanceTemplate.id }
  });

  const revCookie = (await login('ts10-rev', 'ts10-pass-123')).cookie;
  const instCookie = (await login('ts10-inst', 'ts10-pass-123')).cookie;
  const officeRecId = (await apiReq(revCookie, '/api/staff/review-items')).data.items[0].record_id;
  const instRecId = (await apiReq(instCookie, '/api/instructor/review-items')).data.items[0].record_id;

  // Initial rejection through the app
  assert.equal((await apiReq(revCookie, `/api/staff/review-items/${officeRecId}/decision`, {
    method: 'POST', body: { decision: 'Rejected', remark: 'Initial deficiency found.' }
  })).status, 200);
  assert.equal((await apiReq(instCookie, `/api/instructor/review-items/${instRecId}/decision`, {
    method: 'POST', body: { decision: 'Rejected', remark: 'Initial instructor deficiency.' }
  })).status, 200);

  // Duplicate rejection is blocked with 409, while resolving a deficiency (Rejected -> Approved) succeeds
  assert.equal((await apiReq(revCookie, `/api/staff/review-items/${officeRecId}/decision`, {
    method: 'POST', body: { decision: 'Rejected', remark: 'Duplicate hold should be blocked' }
  })).status, 409);
  assert.equal((await apiReq(instCookie, `/api/instructor/review-items/${instRecId}/decision`, {
    method: 'POST', body: { decision: 'Rejected', remark: 'Duplicate hold should be blocked' }
  })).status, 409);

  // Resolving deficiencies through the app creates append-only multi-event history (RH-007)
  assert.equal((await apiReq(revCookie, `/api/staff/review-items/${officeRecId}/decision`, {
    method: 'POST', body: { decision: 'Approved', remark: 'Deficiency resolved for TS-10.' }
  })).status, 200);
  assert.equal((await apiReq(instCookie, `/api/instructor/review-items/${instRecId}/decision`, {
    method: 'POST', body: { decision: 'Approved', remark: 'Instructor deficiency resolved for TS-10.' }
  })).status, 200);

  // Once Approved, further changes are locked with 409
  assert.equal((await apiReq(revCookie, `/api/staff/review-items/${officeRecId}/decision`, {
    method: 'POST', body: { decision: 'Rejected', remark: 'Should be blocked after approval' }
  })).status, 409);
  assert.equal((await apiReq(instCookie, `/api/instructor/review-items/${instRecId}/decision`, {
    method: 'POST', body: { decision: 'Rejected', remark: 'Should be blocked after approval' }
  })).status, 409);

  const officeHistoryRows = (await pool.query(
    'SELECT previous_status, new_status, remark FROM processing_history_events WHERE requirement_record_id = $1 ORDER BY id ASC',
    [officeRecId]
  )).rows;
  const instDetail = await apiReq(instCookie, `/api/instructor/review-items/${instRecId}`);
  assert.equal(officeHistoryRows.length, 2);
  assert.equal(instDetail.data.history.length, 2);
  assert.deepEqual(
    officeHistoryRows.map((h) => h.new_status),
    ['Rejected', 'Approved']
  );
  assert.deepEqual(
    instDetail.data.history.map((h) => h.new_status).sort(),
    ['Approved', 'Rejected']
  );

  // Both history tables reject UPDATE and DELETE at the PostgreSQL trigger layer
  await assert.rejects(() => pool.query("UPDATE processing_history_events SET remark = 'tamper'"), /append-only/);
  await assert.rejects(() => pool.query('DELETE FROM processing_history_events'), /append-only/);
  await assert.rejects(() => pool.query("UPDATE instructor_processing_history_events SET remark = 'tamper'"), /append-only/);
  await assert.rejects(() => pool.query('DELETE FROM instructor_processing_history_events'), /append-only/);
});

test('P6-03 (MAC-008 API Contract / TS-09 / TS-17): Student endpoint exposes exact contract required by both Web and Android clients without secret leakage', async () => {
  const adminCookie = (await login('p6-admin', ADMIN_PASS)).cookie;
  const period = await apiReq(adminCookie, '/api/admin/academic-periods', {
    method: 'POST', body: { code: 'AND-2026', label: 'Android Contract Period' }
  });
  const program = await apiReq(adminCookie, '/api/admin/programs', {
    method: 'POST', body: { code: 'BSIT', name: 'Sample BSIT' }
  });
  const office = await apiReq(adminCookie, '/api/admin/offices', {
    method: 'POST', body: { code: 'REG', name: 'Sample Registrar Office' }
  });
  const reqDef = await apiReq(adminCookie, '/api/admin/requirement-definitions', {
    method: 'POST',
    body: { code: 'REG-FORM', name: 'Registrar Form Check', instructions: 'Submit signed form.', officeId: office.data.office.id }
  });
  const tpl = await apiReq(adminCookie, '/api/admin/clearance-templates', {
    method: 'POST', body: { code: 'TPL-AND', name: 'Android Template', academicPeriodId: period.data.academicPeriod.id }
  });
  await apiReq(adminCookie, '/api/admin/template-requirements', {
    method: 'POST',
    body: { templateId: tpl.data.clearanceTemplate.id, requirementDefinitionId: reqDef.data.requirementDefinition.id, isMandatory: true }
  });
  const inst = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST', body: { username: 'and-inst', displayName: 'Prof. Sample Android', password: 'and-pass-123', roleName: 'Instructor / Faculty Member' }
  });
  const stu = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST', body: { username: 'and-stu', displayName: 'Android Sample Student', password: 'and-pass-123', roleName: 'Student' }
  });
  const profile = await apiReq(adminCookie, '/api/admin/student-profiles', {
    method: 'POST', body: { userId: stu.data.user.id, studentNumber: 'AND-001', fullName: 'Android Sample Student', programId: program.data.program.id }
  });
  await apiReq(adminCookie, '/api/admin/instructor-assignments', {
    method: 'POST',
    body: {
      instructorUserId: inst.data.user.id,
      studentProfileId: profile.data.studentProfile.id,
      academicPeriodId: period.data.academicPeriod.id,
      assignmentCode: 'IT-202',
      assignmentLabel: 'Lab Equipment Return',
      instructions: 'Return lab kit to Room 204.',
      isMandatory: true
    }
  });
  await apiReq(adminCookie, '/api/admin/clearance-assignments', {
    method: 'POST', body: { studentProfileId: profile.data.studentProfile.id, templateId: tpl.data.clearanceTemplate.id }
  });

  // Mimic Android MainActivity login -> /api/me -> /api/student/clearance-requests flow
  const stuLogin = await login('and-stu', 'and-pass-123');
  assert.equal(stuLogin.status, 200);
  const me = await apiReq(stuLogin.cookie, '/api/me');
  assert.equal(me.status, 200);
  assert.ok(me.data.user.roles.includes('Student'));

  const payload = await apiReq(stuLogin.cookie, '/api/student/clearance-requests');
  assert.equal(payload.status, 200);
  assert.equal(payload.data.requests.length, 1);

  const reqObj = payload.data.requests[0];
  assert.ok(reqObj.requestId);
  assert.equal(reqObj.academicPeriod, 'Android Contract Period');
  assert.deepEqual(reqObj.completion, {
    isComplete: false,
    configurationValid: true,
    mandatoryTotal: 2,
    mandatoryApproved: 0,
    mandatoryRejected: 0,
    displayLabel: 'In Progress',
    warning: null
  });

  assert.equal(reqObj.requirements.length, 2);
  const [officeRow, instRow] = reqObj.requirements;
  assert.equal(officeRow.responsibilityType, 'OFFICE');
  assert.equal(officeRow.responsibleParty, 'Sample Registrar Office');
  assert.equal(officeRow.requirementCode, 'REG-FORM');
  assert.equal(officeRow.instructions, 'Submit signed form.');
  assert.equal(instRow.responsibilityType, 'INSTRUCTOR');
  assert.equal(instRow.responsibleParty, 'Prof. Sample Android');
  assert.equal(instRow.requirementCode, 'IT-202');
  assert.equal(instRow.instructions, 'Return lab kit to Room 204.');
});

test('P6.4 Public QR verification endpoint confirms authentic slips, redacts contact, and rejects tampered codes', async () => {
  const adminCookie = (await login('p6-admin', ADMIN_PASS)).cookie;

  const period = await apiReq(adminCookie, '/api/admin/academic-periods', {
    method: 'POST', body: { code: 'VER-2026', label: 'Verify Test Period' }
  });
  const program = await apiReq(adminCookie, '/api/admin/programs', {
    method: 'POST', body: { code: 'BSCS', name: 'BS Computer Science' }
  });
  const office = await apiReq(adminCookie, '/api/admin/offices', {
    method: 'POST', body: { code: 'LIB-V', name: 'Sample Library' }
  });
  const reqDef = await apiReq(adminCookie, '/api/admin/requirement-definitions', {
    method: 'POST', body: { code: 'LIB-CLR', name: 'Library Clearance', officeId: office.data.office.id }
  });
  const tpl = await apiReq(adminCookie, '/api/admin/clearance-templates', {
    method: 'POST', body: { code: 'TPL-VER', name: 'Verify Template', academicPeriodId: period.data.academicPeriod.id }
  });
  await apiReq(adminCookie, '/api/admin/template-requirements', {
    method: 'POST', body: { templateId: tpl.data.clearanceTemplate.id, requirementDefinitionId: reqDef.data.requirementDefinition.id, isMandatory: true }
  });
  const stu = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST', body: { username: 'ver-stu', displayName: 'Verify Student', password: 'ver-pass-123', roleName: 'Student' }
  });
  const profile = await apiReq(adminCookie, '/api/admin/student-profiles', {
    method: 'POST',
    body: {
      userId: stu.data.user.id,
      studentNumber: 'VER-001',
      fullName: 'Verify Student',
      programId: program.data.program.id,
      yearLevel: '4th Year',
      contactNumber: '0917-000-9999'
    }
  });
  await apiReq(adminCookie, '/api/admin/clearance-assignments', {
    method: 'POST', body: { studentProfileId: profile.data.studentProfile.id, templateId: tpl.data.clearanceTemplate.id }
  });

  const stuLogin = await login('ver-stu', 'ver-pass-123');
  const clearances = await apiReq(stuLogin.cookie, '/api/student/clearance-requests');
  assert.equal(clearances.status, 200);
  const v = clearances.data.requests[0].verification;
  assert.ok(v && /^CDCMS-\d+-[A-F0-9]{10}$/.test(v.code));
  assert.ok(v.qrSvg.trim().startsWith('<svg'));

  const okRes = await fetch(`${baseUrl}/api/verify/${encodeURIComponent(v.code)}`);
  assert.equal(okRes.status, 200);
  const okBody = await okRes.json();
  assert.equal(okBody.verified, true);
  assert.equal(okBody.verificationCode, v.code);
  assert.equal(okBody.student.studentNumber, 'VER-001');
  assert.equal(okBody.student.contactNumber, undefined);

  const tampered = v.code.slice(0, -1) + (v.code.endsWith('0') ? '1' : '0');
  const badRes = await fetch(`${baseUrl}/api/verify/${encodeURIComponent(tampered)}`);
  assert.equal(badRes.status, 404);
});

test('P6.5 Office and Instructor bulk approvals commit atomically, skip already approved, and block unauthorized records', async () => {
  const adminCookie = (await login('p6-admin', ADMIN_PASS)).cookie;

  const period = await apiReq(adminCookie, '/api/admin/academic-periods', {
    method: 'POST', body: { code: 'BLK-2026', label: 'Bulk Test Period' }
  });
  const program = await apiReq(adminCookie, '/api/admin/programs', {
    method: 'POST', body: { code: 'BSIT-B', name: 'BSIT Bulk' }
  });
  const office1 = await apiReq(adminCookie, '/api/admin/offices', {
    method: 'POST', body: { code: 'OFF-A', name: 'Office Alpha' }
  });
  const office2 = await apiReq(adminCookie, '/api/admin/offices', {
    method: 'POST', body: { code: 'OFF-B', name: 'Office Beta' }
  });
  const req1 = await apiReq(adminCookie, '/api/admin/requirement-definitions', {
    method: 'POST', body: { code: 'REQ-A', name: 'Req Alpha', officeId: office1.data.office.id }
  });
  const req2 = await apiReq(adminCookie, '/api/admin/requirement-definitions', {
    method: 'POST', body: { code: 'REQ-B', name: 'Req Beta', officeId: office2.data.office.id }
  });
  const tpl = await apiReq(adminCookie, '/api/admin/clearance-templates', {
    method: 'POST', body: { code: 'TPL-BLK', name: 'Bulk Template', academicPeriodId: period.data.academicPeriod.id }
  });
  await apiReq(adminCookie, '/api/admin/template-requirements', {
    method: 'POST', body: { templateId: tpl.data.clearanceTemplate.id, requirementDefinitionId: req1.data.requirementDefinition.id, isMandatory: true }
  });
  await apiReq(adminCookie, '/api/admin/template-requirements', {
    method: 'POST', body: { templateId: tpl.data.clearanceTemplate.id, requirementDefinitionId: req2.data.requirementDefinition.id, isMandatory: true }
  });

  const staff1 = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST', body: { username: 'bulk-staff1', displayName: 'Staff Alpha', password: 'bulk-pass-123', roleName: 'Administrative Office Personnel' }
  });
  const staff2 = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST', body: { username: 'bulk-staff2', displayName: 'Staff Beta', password: 'bulk-pass-123', roleName: 'Administrative Office Personnel' }
  });
  await apiReq(adminCookie, '/api/admin/office-staff-assignments', {
    method: 'POST', body: { userId: staff1.data.user.id, officeId: office1.data.office.id }
  });
  await apiReq(adminCookie, '/api/admin/office-staff-assignments', {
    method: 'POST', body: { userId: staff2.data.user.id, officeId: office2.data.office.id }
  });

  const inst1 = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST', body: { username: 'bulk-inst1', displayName: 'Prof. Bulk 1', password: 'bulk-pass-123', roleName: 'Instructor / Faculty Member' }
  });
  const inst2 = await apiReq(adminCookie, '/api/admin/users', {
    method: 'POST', body: { username: 'bulk-inst2', displayName: 'Prof. Bulk 2', password: 'bulk-pass-123', roleName: 'Instructor / Faculty Member' }
  });

  for (const num of ['1', '2']) {
    const stu = await apiReq(adminCookie, '/api/admin/users', {
      method: 'POST', body: { username: `bulk-stu${num}`, displayName: `Bulk Student ${num}`, password: 'bulk-pass-123', roleName: 'Student' }
    });
    const prof = await apiReq(adminCookie, '/api/admin/student-profiles', {
      method: 'POST', body: { userId: stu.data.user.id, studentNumber: `BLK-00${num}`, fullName: `Bulk Student ${num}`, programId: program.data.program.id }
    });
    await apiReq(adminCookie, '/api/admin/instructor-assignments', {
      method: 'POST',
      body: {
        instructorUserId: inst1.data.user.id,
        studentProfileId: prof.data.studentProfile.id,
        academicPeriodId: period.data.academicPeriod.id,
        assignmentCode: 'CS-101',
        assignmentLabel: 'Course Clearance',
        isMandatory: true
      }
    });
    await apiReq(adminCookie, '/api/admin/clearance-assignments', {
      method: 'POST', body: { studentProfileId: prof.data.studentProfile.id, templateId: tpl.data.clearanceTemplate.id }
    });
  }

  const s1Login = await login('bulk-staff1', 'bulk-pass-123');
  const s2Login = await login('bulk-staff2', 'bulk-pass-123');
  const s1Queue = await apiReq(s1Login.cookie, '/api/staff/review-items?status=Pending');
  const s2Queue = await apiReq(s2Login.cookie, '/api/staff/review-items?status=Pending');
  assert.equal(s1Queue.data.items.length, 2);

  const forbiddenStaff = await apiReq(s1Login.cookie, '/api/staff/review-items/bulk-approve', {
    method: 'POST',
    body: { recordIds: [s1Queue.data.items[0].record_id, s2Queue.data.items[0].record_id] }
  });
  assert.equal(forbiddenStaff.status, 403);

  const staffIds = s1Queue.data.items.map((x) => x.record_id);
  const staffBulk = await apiReq(s1Login.cookie, '/api/staff/review-items/bulk-approve', {
    method: 'POST', body: { recordIds: staffIds }
  });
  assert.equal(staffBulk.status, 200);
  assert.equal(staffBulk.data.approvedCount, 2);
  assert.equal(staffBulk.data.skippedCount, 0);

  const staffBulkRepeat = await apiReq(s1Login.cookie, '/api/staff/review-items/bulk-approve', {
    method: 'POST', body: { recordIds: staffIds }
  });
  assert.equal(staffBulkRepeat.status, 200);
  assert.equal(staffBulkRepeat.data.approvedCount, 0);
  assert.equal(staffBulkRepeat.data.skippedCount, 2);

  const i1Login = await login('bulk-inst1', 'bulk-pass-123');
  const i2Login = await login('bulk-inst2', 'bulk-pass-123');
  const i1Queue = await apiReq(i1Login.cookie, '/api/instructor/review-items?status=Pending');
  assert.equal(i1Queue.data.items.length, 2);
  const instIds = i1Queue.data.items.map((x) => x.record_id);

  const forbiddenInst = await apiReq(i2Login.cookie, '/api/instructor/review-items/bulk-approve', {
    method: 'POST', body: { recordIds: instIds }
  });
  assert.equal(forbiddenInst.status, 403);

  const instBulk = await apiReq(i1Login.cookie, '/api/instructor/review-items/bulk-approve', {
    method: 'POST', body: { recordIds: instIds }
  });
  assert.equal(instBulk.status, 200);
  assert.equal(instBulk.data.approvedCount, 2);
  assert.equal(instBulk.data.skippedCount, 0);
});
