import argon2 from 'argon2';
import { AppError } from '../errors.js';
import { assignClearanceForStudentWithClient } from '../assignment-service.js';
import { parseStudentRosterCsv } from '../csv-import.js';
import { reqText, optText, reqId, optId, optBool, recordAudit, withTx, ARGON_OPTIONS, safeUserRow } from './helpers.js';

// --- Batch CSV Student Roster Import & Bulk Clearance Assignment ---

export async function importStudentsCsv(pool, actorUserId, body) {
  const csvText = body?.csvText ?? body?.csv_text;
  const dryRun = body?.dryRun !== undefined ? Boolean(body.dryRun) : false;
  const defaultPasswordRaw = body?.defaultPassword ?? body?.default_password ?? '';
  const defaultPassword = typeof defaultPasswordRaw === 'string' ? defaultPasswordRaw.trim() : '';
  const templateId = optId(body?.templateId ?? body?.template_id, 'templateId') ?? null;

  const parsedRows = parseStudentRosterCsv(csvText);

  const [progRes, classRes, existingUserRes, existingProfileRes, tplRes] = await Promise.all([
    pool.query('SELECT id, code, name, is_active FROM programs'),
    pool.query('SELECT id, code, label, is_active FROM student_classifications'),
    pool.query('SELECT LOWER(username) AS uname FROM user_accounts'),
    pool.query('SELECT LOWER(student_number) AS snum FROM student_profiles'),
    templateId
      ? pool.query('SELECT id, code, name, is_active FROM clearance_templates WHERE id = $1', [templateId])
      : Promise.resolve({ rowCount: 0, rows: [] })
  ]);

  if (templateId && (tplRes.rowCount !== 1 || !tplRes.rows[0].is_active)) {
    throw new AppError(400, 'INVALID_TEMPLATE', 'Selected clearance template does not exist or is inactive.');
  }

  const programByCode = new Map(progRes.rows.map((p) => [p.code.toLowerCase(), p]));
  const classByCode = new Map(classRes.rows.map((c) => [c.code.toLowerCase(), c]));
  const existingUsers = new Set(existingUserRes.rows.map((r) => r.uname));
  const existingStudentNumbers = new Set(existingProfileRes.rows.map((r) => r.snum));

  const seenUsernames = new Set();
  const seenStudentNumbers = new Set();

  const evaluated = parsedRows.map((row) => {
    const errors = [];
    const username = row.username;
    const studentNumber = row.studentNumber;
    const fullName = row.fullName;
    const programCode = row.programCode;
    const classificationCode = row.classificationCode || null;
    const yearLevel = row.yearLevel || null;
    const contactNumber = row.contactNumber || null;
    const effectivePassword = row.password || defaultPassword;

    if (!username || username.length > 100) errors.push('username is required (1–100 chars).');
    else if (/\s/.test(username)) errors.push('username must not contain spaces.');
    else if (seenUsernames.has(username.toLowerCase())) errors.push('Duplicate username inside CSV.');
    else if (existingUsers.has(username.toLowerCase())) errors.push('Username already exists in system.');
    if (username) seenUsernames.add(username.toLowerCase());

    if (!studentNumber || studentNumber.length > 50) errors.push('student_number is required (1–50 chars).');
    else if (seenStudentNumbers.has(studentNumber.toLowerCase())) errors.push('Duplicate student_number inside CSV.');
    else if (existingStudentNumbers.has(studentNumber.toLowerCase())) errors.push('Student number already exists in system.');
    if (studentNumber) seenStudentNumbers.add(studentNumber.toLowerCase());

    if (!fullName || fullName.length > 150) errors.push('full_name is required (1–150 chars).');

    const program = programCode ? programByCode.get(programCode.toLowerCase()) : null;
    if (!program) errors.push(`Unknown program_code "${programCode || ''}".`);
    else if (!program.is_active) errors.push(`Program "${program.code}" is inactive.`);

    let classification = null;
    if (classificationCode) {
      classification = classByCode.get(classificationCode.toLowerCase()) ?? null;
      if (!classification) errors.push(`Unknown classification_code "${classificationCode}".`);
      else if (!classification.is_active) errors.push(`Classification "${classification.code}" is inactive.`);
    }

    if (yearLevel && yearLevel.length > 50) errors.push('year_level must not exceed 50 chars.');
    if (contactNumber && contactNumber.length > 50) errors.push('contact_number must not exceed 50 chars.');

    if (!effectivePassword || effectivePassword.length < 8) {
      errors.push('Password (row password or defaultPassword) must be at least 8 characters.');
    } else if (effectivePassword.length > 200) {
      errors.push('Password must not exceed 200 characters.');
    }

    return {
      rowNumber: row.rowNumber,
      username,
      studentNumber,
      fullName,
      programCode: program ? program.code : programCode,
      programId: program ? Number(program.id) : null,
      classificationCode: classification ? classification.code : classificationCode,
      classificationId: classification ? Number(classification.id) : null,
      yearLevel,
      contactNumber,
      effectivePassword,
      status: errors.length === 0 ? 'valid' : 'error',
      errors
    };
  });

  const validCount = evaluated.filter((r) => r.status === 'valid').length;
  const errorCount = evaluated.length - validCount;
  const previewRows = evaluated.map(({ effectivePassword: _pw, programId: _pid, classificationId: _cid, ...safe }) => safe);

  if (dryRun) {
    return {
      dryRun: true,
      totalRows: evaluated.length,
      validCount,
      errorCount,
      willAssignTemplate: templateId ? { id: Number(tplRes.rows[0].id), code: tplRes.rows[0].code, name: tplRes.rows[0].name } : null,
      rows: previewRows
    };
  }

  if (errorCount > 0) {
    throw new AppError(
      400,
      'CSV_VALIDATION_FAILED',
      `Cannot import CSV: ${errorCount} of ${evaluated.length} row(s) have validation errors. Run preview to inspect them.`
    );
  }

  // Hash passwords outside the DB transaction so each user gets a unique Argon2 salt without holding DB locks
  const prepared = [];
  for (const row of evaluated) {
    const passwordHash = await argon2.hash(row.effectivePassword, ARGON_OPTIONS);
    prepared.push({ ...row, passwordHash });
  }

  return withTx(pool, async (client) => {
    const roleRes = await client.query('SELECT id, name FROM role_catalog WHERE name = $1', ['Student']);
    if (roleRes.rowCount !== 1) {
      throw new AppError(500, 'ROLE_CATALOG_MISSING', 'Student role is missing from role_catalog.');
    }
    const studentRoleId = Number(roleRes.rows[0].id);

    const createdStudents = [];
    let assignedClearancesCount = 0;

    for (const row of prepared) {
      const userRes = await client.query(
        `INSERT INTO user_accounts (username, display_name, password_hash, is_active)
         VALUES ($1, $2, $3, TRUE)
         RETURNING id, username, display_name, is_active, created_at`,
        [row.username, row.fullName, row.passwordHash]
      );
      const userRow = userRes.rows[0];
      const userId = Number(userRow.id);

      await client.query(
        `INSERT INTO user_role_assignments (user_id, role_id, is_active)
         VALUES ($1, $2, TRUE)`,
        [userId, studentRoleId]
      );

      const safeUser = safeUserRow(userRow, ['Student']);
      await recordAudit(client, {
        actorUserId,
        action: 'CREATE',
        entityType: 'user_account',
        entityId: userId,
        after: safeUser
      });

      const profRes = await client.query(
        `INSERT INTO student_profiles (user_id, student_number, full_name, program_id, classification_id, year_level, contact_number, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
         RETURNING id, user_id, student_number, full_name, program_id, classification_id, year_level, contact_number, is_active`,
        [userId, row.studentNumber, row.fullName, row.programId, row.classificationId, row.yearLevel, row.contactNumber]
      );
      const profile = {
        ...profRes.rows[0],
        id: Number(profRes.rows[0].id),
        user_id: Number(profRes.rows[0].user_id),
        program_id: Number(profRes.rows[0].program_id),
        classification_id: profRes.rows[0].classification_id ? Number(profRes.rows[0].classification_id) : null
      };

      await recordAudit(client, {
        actorUserId,
        action: 'CREATE',
        entityType: 'student_profile',
        entityId: profile.id,
        after: profile
      });

      let clearanceRequestId = null;
      if (templateId) {
        const outcome = await assignClearanceForStudentWithClient(client, {
          studentProfileId: profile.id,
          templateId
        });
        clearanceRequestId = Number(outcome.requestId);
        if (outcome.created) assignedClearancesCount += 1;

        await recordAudit(client, {
          actorUserId,
          action: 'ASSIGN_CLEARANCE',
          entityType: 'clearance_request',
          entityId: clearanceRequestId,
          outcomeId: outcome.created ? 'CREATED' : 'ALREADY_ASSIGNED',
          changedFields: outcome.created ? ['clearance_request', 'clearance_requirement_records'] : [],
          after: {
            request_id: clearanceRequestId,
            student_profile_id: profile.id,
            template_id: templateId,
            created: outcome.created,
            assigned_requirement_count: outcome.assignedRequirementCount
          }
        });
      }

      createdStudents.push({
        rowNumber: row.rowNumber,
        userId,
        studentProfileId: profile.id,
        username: row.username,
        studentNumber: row.studentNumber,
        fullName: row.fullName,
        programCode: row.programCode,
        clearanceRequestId
      });
    }

    return {
      dryRun: false,
      totalRows: prepared.length,
      createdUsersCount: createdStudents.length,
      createdProfilesCount: createdStudents.length,
      assignedClearancesCount,
      students: createdStudents
    };
  });
}

export async function bulkAssignClearance(pool, actorUserId, body) {
  const templateId = reqId(body?.templateId ?? body?.template_id, 'templateId');
  const rawIds = body?.studentProfileIds ?? body?.student_profile_ids;
  const programId = optId(body?.programId ?? body?.program_id, 'programId') ?? null;
  const classificationId = optId(body?.classificationId ?? body?.classification_id, 'classificationId') ?? null;
  const yearLevel = optText(body?.yearLevel ?? body?.year_level, 'yearLevel', 50) ?? null;
  const assignAllActive = Boolean(body?.assignAllActive ?? body?.assign_all_active);

  return withTx(pool, async (client) => {
    let targetIds = [];
    if (Array.isArray(rawIds) && rawIds.length > 0) {
      const unique = [...new Set(rawIds.map((v) => reqId(v, 'studentProfileIds[]')))].sort((a, b) => a - b);
      if (unique.length > 500) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Bulk clearance assignment is limited to 500 students per request.');
      }
      targetIds = unique;
    } else if (programId || classificationId || yearLevel || assignAllActive) {
      const res = await client.query(
        `SELECT sp.id
           FROM student_profiles sp
           JOIN user_accounts ua ON ua.id = sp.user_id
          WHERE sp.is_active = TRUE
            AND ua.is_active = TRUE
            AND ($1::bigint IS NULL OR sp.program_id = $1)
            AND ($2::bigint IS NULL OR sp.classification_id = $2)
            AND ($3::text IS NULL OR LOWER(COALESCE(sp.year_level, '')) = LOWER($3))
          ORDER BY sp.id ASC
          LIMIT 501`,
        [programId, classificationId, yearLevel]
      );
      if (res.rowCount > 500) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Matched cohort exceeds 500 students. Narrow by program or year level.');
      }
      targetIds = res.rows.map((r) => Number(r.id));
    } else {
      throw new AppError(400, 'VALIDATION_ERROR', 'Provide studentProfileIds or a cohort filter (programId, classificationId, yearLevel, or assignAllActive).');
    }

    if (targetIds.length === 0) {
      throw new AppError(400, 'NO_MATCHING_STUDENTS', 'No active student profiles matched the selection.');
    }

    let createdCount = 0;
    let alreadyAssignedCount = 0;
    const results = [];

    for (const studentProfileId of targetIds) {
      const outcome = await assignClearanceForStudentWithClient(client, { studentProfileId, templateId });
      const requestId = Number(outcome.requestId);
      if (outcome.created) createdCount += 1;
      else alreadyAssignedCount += 1;

      await recordAudit(client, {
        actorUserId,
        action: 'ASSIGN_CLEARANCE',
        entityType: 'clearance_request',
        entityId: requestId,
        outcomeId: outcome.created ? 'CREATED' : 'ALREADY_ASSIGNED',
        changedFields: outcome.created ? ['clearance_request', 'clearance_requirement_records'] : [],
        after: {
          request_id: requestId,
          student_profile_id: studentProfileId,
          template_id: templateId,
          created: outcome.created,
          assigned_requirement_count: outcome.assignedRequirementCount
        }
      });

      results.push({
        studentProfileId,
        requestId,
        created: outcome.created,
        assignedRequirementCount: outcome.assignedRequirementCount
      });
    }

    return {
      templateId,
      totalProcessed: results.length,
      createdCount,
      alreadyAssignedCount,
      results
    };
  });
}
