import crypto from 'node:crypto';
import argon2 from 'argon2';
import { pool } from './db.js';
import { assignClearanceForStudent } from './assignment-service.js';
import { assertLocalDatabaseTarget } from './db-safety.js';

const suppliedPassword = Boolean(process.env.SEED_PASSWORD);
const demoPassword = process.env.SEED_PASSWORD || crypto.randomBytes(15).toString('base64url');
const createdAccounts = [];
let stage = 'database safety check';

async function ensureByCode(table, col, code, val, extraCol = null, extraVal = null) {
  if (extraCol) {
    await pool.query(
      `INSERT INTO ${table} (code, ${col}, ${extraCol}, is_active) VALUES ($1, $2, $3, TRUE) ON CONFLICT (code) DO NOTHING`,
      [code, val, extraVal]
    );
  } else {
    await pool.query(
      `INSERT INTO ${table} (code, ${col}, is_active) VALUES ($1, $2, TRUE) ON CONFLICT (code) DO NOTHING`,
      [code, val]
    );
  }
  return (await pool.query(`SELECT id FROM ${table} WHERE code = $1`, [code])).rows[0].id;
}

async function ensureAccount(username, displayName) {
  const hash = await argon2.hash(demoPassword, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const res = await pool.query(
    `INSERT INTO user_accounts (username, display_name, password_hash, is_active)
     VALUES ($1, $2, $3, TRUE) ON CONFLICT (username) DO NOTHING RETURNING id`,
    [username, displayName, hash]
  );
  if (res.rowCount === 1) { createdAccounts.push(username); return res.rows[0].id; }
  return (await pool.query('SELECT id FROM user_accounts WHERE username = $1', [username])).rows[0].id;
}

async function ensureRole(userId, roleName) {
  await pool.query(
    `INSERT INTO user_role_assignments (user_id, role_id, is_active)
     SELECT $1, id, TRUE FROM role_catalog WHERE name = $2 ON CONFLICT (user_id, role_id) DO NOTHING`,
    [userId, roleName]
  );
}

async function main() {
  const { databaseName } = assertLocalDatabaseTarget(process.env.DATABASE_URL, {
    requiredSuffix: '_dev', confirmationName: 'ALLOW_DEMO_SEED', confirmationValue: 'YES'
  });

  stage = 'ensure roles';
  for (const role of [
    'Student', 'Instructor / Faculty Member', 'Administrative Office Personnel',
    'Department Personnel', 'Department Head', 'System Administrator'
  ]) {
    await pool.query('INSERT INTO role_catalog (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [role]);
  }

  stage = 'ensure academic setup';
  const deptId = await ensureByCode('departments', 'name', 'CCS', 'College of Computer Studies');
  const syId = await ensureByCode('academic_years', 'label', 'SY-2026-2027', 'SY 2026-2027');
  await ensureByCode('terms', 'label', '1ST-SEM-2026-2027', '1st Semester', 'academic_year_id', syId);
  const regClassId = await ensureByCode('student_classifications', 'label', 'REGULAR', 'Regular');
  const irregClassId = await ensureByCode('student_classifications', 'label', 'IRREGULAR', 'Irregular');
  const periodId = await ensureByCode('academic_periods', 'label', 'SY2026-2027-1ST', '1st Semester, SY 2026-2027');
  const bsitId = await ensureByCode('programs', 'name', 'BSIT', 'BS Information Technology', 'department_id', deptId);
  const bscsId = await ensureByCode('programs', 'name', 'BSCS', 'BS Computer Science', 'department_id', deptId);

  const adminId = await ensureAccount('admin', 'System Administrator');
  await ensureRole(adminId, 'System Administrator');

  stage = 'ensure offices, orgs, and staff';
  const templateId = await ensureByCode(
    'clearance_templates', 'name', 'CAMPUS-CLEARANCE-2026-1ST',
    'Semestral Student Clearance Form (1st Semester, SY 2026-2027)', 'academic_period_id', periodId
  );

  const offices = [
    ['LIB', 'Librarian', 'CLR-LIB', 'Library Clearance', 'Return borrowed books and settle fines. (Signature & Stamp)', 'librarian', 'Maria Santos - Librarian'],
    ['REG', 'Registrar', 'CLR-REG', 'Registrar Clearance', 'Verify student records and pending credentials. (Signature & Stamp)', 'registrar', 'Elena Reyes - Registrar'],
    ['CASH', 'Cashier', 'CLR-CASH', 'Cashier Clearance', 'Present official receipts for tuition and fees. (Signature & Stamp)', 'cashier', 'Roberto Cruz - Cashier'],
    ['GUID', 'Guidance Counselor', 'CLR-GUID', 'Guidance Office Clearance', 'Complete student inventory and counseling check. (Signature)', 'guidance', 'Liza Mendoza - Guidance Counselor'],
    ['ADM', 'Admission in-Charge', 'CLR-ADM', 'Admission Clearance', 'Verify Form 137, birth certificate, and admission file. (Signature & Stamp)', 'admission', 'Grace Bautista - Admission in-Charge'],
    ['ACCT', 'Accounting in-Charge', 'CLR-ACCT', 'Accounting Clearance', 'Settle remaining balance and verify ledger. (Signature & Stamp)', 'accounting', 'Daniel Villanueva - Accounting in-Charge'],
    ['SOC-TREAS', 'Society Treasurer', 'CLR-SOC-TREAS', 'Society Treasurer', 'Settle course society dues. (Signature)', 'soc-treasurer', 'Camille Flores - Society Treasurer'],
    ['SOC-PRES', 'Society President', 'CLR-SOC-PRES', 'Society President', 'Confirm society activity attendance. (Signature)', 'soc-president', 'Miguel Torres - Society President'],
    ['SOC-ADV', 'Society Adviser', 'CLR-SOC-ADV', 'Society Adviser', 'Endorsement after society officer sign-offs. (Signature)', 'soc-adviser', 'Prof. Ramon Navarro - Society Adviser'],
    ['SSC-TREAS', 'SSC Treasurer', 'CLR-SSC-TREAS', 'SSC Treasurer', 'Settle Supreme Student Council fees. (Signature)', 'ssc-treasurer', 'Trisha Aquino - SSC Treasurer'],
    ['SSC-PRES', 'SSC President', 'CLR-SSC-PRES', 'SSC President', 'Verify student council clearance endorsement. (Signature)', 'ssc-president', 'Joshua Lim - SSC President'],
    ['SSC-ADV', 'SSC Adviser', 'CLR-SSC-ADV', 'SSC Adviser', 'Final endorsement from the SSC Adviser. (Signature)', 'ssc-adviser', 'Dr. Teresa Morales - SSC Adviser']
  ];

  for (const [oCode, oName, rCode, rName, instr, user, disp] of offices) {
    const officeId = await ensureByCode('offices', 'name', oCode, oName);
    const staffId = await ensureAccount(user, disp);
    await ensureRole(staffId, 'Administrative Office Personnel');
    await pool.query(
      'INSERT INTO office_staff_assignments (user_id, office_id, is_active) VALUES ($1, $2, TRUE) ON CONFLICT (user_id, office_id) DO NOTHING',
      [staffId, officeId]
    );
    await pool.query(
      `INSERT INTO requirement_definitions (code, name, instructions, office_id, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (code) DO UPDATE SET instructions = COALESCE(requirement_definitions.instructions, EXCLUDED.instructions)`,
      [rCode, rName, instr, officeId]
    );
    const reqId = (await pool.query('SELECT id FROM requirement_definitions WHERE code = $1', [rCode])).rows[0].id;
    await pool.query(
      `INSERT INTO template_requirements (template_id, requirement_definition_id, is_mandatory, remark_required_on_reject, applicable_program_id, is_active)
       VALUES ($1, $2, TRUE, 'OPTIONAL', NULL, TRUE) ON CONFLICT (template_id, requirement_definition_id) DO NOTHING`,
      [templateId, reqId]
    );
  }

  stage = 'ensure subject adviser and instructors';
  const facultyAccounts = [
    ['adviser-it3a', 'Prof. Evelyn Garcia (Subject Adviser)'],
    ['inst-it301', 'Engr. Carlo Mendoza'],
    ['inst-it302', 'Prof. Patricia Ramos'],
    ['inst-it303', 'Mr. Kevin Dela Cruz'],
    ['inst-it304', 'Ms. Andrea Soriano'],
    ['inst-it305', 'Engr. Paolo Villanueva'],
    ['inst-cs201', 'Dr. Marco Bautista'],
    ['inst-cs202', 'Prof. Clara Santos']
  ];
  const facultyIdByUser = {};
  for (const [user, disp] of facultyAccounts) {
    const uid = await ensureAccount(user, disp);
    await ensureRole(uid, 'Instructor / Faculty Member');
    facultyIdByUser[user] = uid;
  }

  const subjects = {
    'ADV-CLASS': { user: 'adviser-it3a', code: 'ADV-CLASS', label: 'Subject / Class Adviser', instr: 'Verify clearance completeness and class attendance. (Signature)' },
    'IT-301':    { user: 'inst-it301',   code: 'IT-301',    label: 'IT 301 - Systems Integration & Architecture', instr: 'Submit final systems project and lab activities. (Signature)' },
    'IT-302':    { user: 'inst-it302',   code: 'IT-302',    label: 'IT 302 - Information Assurance & Security', instr: 'Complete security audit lab and final exam. (Signature)' },
    'IT-303':    { user: 'inst-it303',   code: 'IT-303',    label: 'IT 303 - Web Systems & Technologies', instr: 'Submit deployed web app and source repository. (Signature)' },
    'IT-304':    { user: 'inst-it304',   code: 'IT-304',    label: 'IT 304 - Advanced Database Systems', instr: 'Submit ERD, SQL scripts, and lab practical. (Signature)' },
    'IT-305':    { user: 'inst-it305',   code: 'IT-305',    label: 'IT 305 - Mobile Application Development', instr: 'Demo working Android APK and final presentation. (Signature)' },
    'CS-201':    { user: 'inst-cs201',   code: 'CS-201',    label: 'CS 201 - Data Structures & Algorithms', instr: 'Submit algorithm benchmarks and final machine problem. (Signature)' },
    'CS-202':    { user: 'inst-cs202',   code: 'CS-202',    label: 'CS 202 - Operating Systems', instr: 'Complete process scheduling lab and oral defense. (Signature)' },
    'CS-203':    { user: 'inst-it301',   code: 'CS-203',    label: 'CS 203 - Computer Architecture', instr: 'Submit assembly lab portfolio and final exam. (Signature)' }
  };

  stage = 'ensure students and assign clearance';
  const students = [
    // Regular BSIT student: 5 distinct subjects with 5 distinct instructors + Class Adviser (18 mandatory items)
    {
      user: 'juan.delacruz', stuNo: '2024-00123', fullName: 'Juan Dela Cruz',
      progId: bsitId, classId: regClassId, yearLevel: '3rd Year', contact: '0917-555-0142',
      subjectCodes: ['ADV-CLASS', 'IT-301', 'IT-302', 'IT-303', 'IT-304', 'IT-305']
    },
    // Irregular BSCS student: 4 subjects across 3 instructors (inst-it301 teaches both IT-301 & CS-203) + Class Adviser (17 mandatory items)
    {
      user: 'maria.reyes', stuNo: '2024-00456', fullName: 'Maria Clara Reyes',
      progId: bscsId, classId: irregClassId, yearLevel: '2nd Year', contact: '0918-555-0198',
      subjectCodes: ['ADV-CLASS', 'CS-201', 'CS-202', 'IT-301', 'CS-203']
    }
  ];

  for (const s of students) {
    const uid = await ensureAccount(s.user, s.fullName);
    await ensureRole(uid, 'Student');
    await pool.query(
      `INSERT INTO student_profiles (user_id, student_number, full_name, program_id, classification_id, year_level, contact_number, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
       ON CONFLICT (student_number) DO UPDATE
         SET classification_id = EXCLUDED.classification_id,
             year_level = COALESCE(student_profiles.year_level, EXCLUDED.year_level),
             contact_number = COALESCE(student_profiles.contact_number, EXCLUDED.contact_number)`,
      [uid, s.stuNo, s.fullName, s.progId, s.classId, s.yearLevel, s.contact]
    );
    const spId = (await pool.query('SELECT id FROM student_profiles WHERE student_number = $1', [s.stuNo])).rows[0].id;
    for (const code of s.subjectCodes) {
      const subj = subjects[code];
      await pool.query(
        `INSERT INTO instructor_student_assignments
           (instructor_user_id, student_profile_id, academic_period_id, assignment_code, assignment_label, instructions, is_mandatory, remark_required_on_reject, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, 'OPTIONAL', TRUE)
         ON CONFLICT (instructor_user_id, student_profile_id, academic_period_id, assignment_code) DO NOTHING`,
        [facultyIdByUser[subj.user], spId, periodId, subj.code, subj.label, subj.instr]
      );
    }
    const res = await assignClearanceForStudent(pool, { studentProfileId: spId, templateId });
    console.log(`${s.fullName} (${s.user}): request #${res.requestId}, ${res.assignedRequirementCount} items (${res.assignedOfficeRequirementCount} offices/orgs + ${res.assignedInstructorRequirementCount} subjects/adviser)`);
  }

  console.log(`Campus demo data ready in ${databaseName}. New accounts: ${createdAccounts.length}.`);
  if (createdAccounts.length && !suppliedPassword) console.log(`Generated local password: ${demoPassword}`);
}

try {
  await main();
} catch (error) {
  const msg = String(error?.message ?? 'No error detail.').replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[redacted]').slice(0, 240);
  console.error(`Campus seed failed during ${stage}: ${error?.code ?? error?.name ?? 'error'}: ${msg}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
