import { AppError } from './errors.js';

/**
 * Assign one student's applicable office and instructor requirements from a template
 * using an existing transaction client (caller owns BEGIN / COMMIT / ROLLBACK).
 */
export async function assignClearanceForStudentWithClient(client, { studentProfileId, templateId }) {
  const contextResult = await client.query(
    `SELECT
       -- Student context
       s.student_profile_id,
       s.student_program_id,
       s.student_program_code,
       s.student_program_name,
       s.student_is_active,
       s.user_is_active,
       s.program_is_active,
       -- Template context
       t.template_id,
       t.template_code,
       t.template_name,
       t.academic_period_id,
       t.academic_period_code,
       t.academic_period_label,
       t.template_is_active,
       t.period_is_active,
       -- Requirement context (if any)
       tr.id AS template_requirement_id,
       tr.is_active AS tr_is_active,
       tr.is_mandatory,
       tr.remark_required_on_reject,
       tr.applicable_program_id,
       app_p.code AS applicable_program_code,
       app_p.name AS applicable_program_name,
       app_p.is_active AS applicable_program_is_active,
       rd.id AS requirement_definition_id,
       rd.code AS requirement_code,
       rd.name AS requirement_name,
       rd.instructions AS requirement_instructions,
       rd.office_id,
       rd.is_active AS rd_is_active,
       o.code AS office_code,
       o.name AS office_name,
       o.is_active AS office_is_active
     FROM (
       SELECT sp.id AS student_profile_id,
              sp.program_id AS student_program_id,
              p.code AS student_program_code,
              p.name AS student_program_name,
              sp.is_active AS student_is_active,
              ua.is_active AS user_is_active,
              p.is_active AS program_is_active
         FROM student_profiles sp
         LEFT JOIN user_accounts ua ON ua.id = sp.user_id
         LEFT JOIN programs p ON p.id = sp.program_id
        WHERE sp.id = $1
     ) s
     FULL OUTER JOIN (
       SELECT ct.id AS template_id,
              ct.code AS template_code,
              ct.name AS template_name,
              ct.academic_period_id,
              ap.code AS academic_period_code,
              ap.label AS academic_period_label,
              ct.is_active AS template_is_active,
              ap.is_active AS period_is_active
         FROM clearance_templates ct
         LEFT JOIN academic_periods ap ON ap.id = ct.academic_period_id
        WHERE ct.id = $2
     ) t ON TRUE
     LEFT JOIN template_requirements tr ON tr.template_id = t.template_id
     LEFT JOIN programs app_p ON app_p.id = tr.applicable_program_id
     LEFT JOIN requirement_definitions rd ON rd.id = tr.requirement_definition_id
     LEFT JOIN offices o ON o.id = rd.office_id
    ORDER BY tr.id`,
    [studentProfileId, templateId]
  );

  const rows = contextResult.rows;
  const firstRow = rows[0];

  const studentValid = firstRow &&
    firstRow.student_profile_id !== null &&
    firstRow.student_is_active === true &&
    firstRow.user_is_active === true &&
    firstRow.program_is_active === true;

  if (!studentValid) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student profile was not found or is inactive.');
  }

  const templateValid = firstRow &&
    firstRow.template_id !== null &&
    firstRow.template_is_active === true &&
    firstRow.period_is_active === true;

  if (!templateValid) {
    throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Clearance template was not found or is inactive.');
  }

  const applicableRequirements = rows.filter((row) => {
    if (!row.template_requirement_id) return false;
    const programApplies = row.applicable_program_id === null ||
      Number(row.applicable_program_id) === Number(firstRow.student_program_id);
    if (!programApplies) return false;
    return row.tr_is_active === true && row.rd_is_active === true && row.office_is_active === true;
  });

  const instructorResult = await client.query(
    `SELECT isa.id AS instructor_assignment_id,
            isa.instructor_user_id,
            ua.display_name AS instructor_name,
            isa.assignment_code,
            isa.assignment_label,
            isa.instructions,
            isa.is_mandatory,
            isa.remark_required_on_reject
       FROM instructor_student_assignments isa
       JOIN user_accounts ua ON ua.id = isa.instructor_user_id AND ua.is_active = TRUE
       JOIN user_role_assignments ura ON ura.user_id = ua.id AND ura.is_active = TRUE
       JOIN role_catalog rc ON rc.id = ura.role_id AND rc.name = 'Instructor / Faculty Member'
      WHERE isa.student_profile_id = $1
        AND isa.academic_period_id = $2
        AND isa.is_active = TRUE
      ORDER BY isa.id`,
    [studentProfileId, firstRow.academic_period_id]
  );
  const applicableInstructorAssignments = instructorResult.rows;

  const mandatoryCount =
    applicableRequirements.filter((row) => row.is_mandatory).length +
    applicableInstructorAssignments.filter((row) => row.is_mandatory).length;

  if (mandatoryCount === 0) {
    throw new AppError(422, 'NO_MANDATORY_REQUIREMENTS', 'The applicable template has no mandatory requirements.');
  }

  const insertRequest = await client.query(
    `INSERT INTO clearance_requests (
       student_profile_id, template_id, academic_period_id,
       template_code_snapshot, template_name_snapshot,
       academic_period_code_snapshot, academic_period_label_snapshot,
       student_program_id_snapshot, student_program_code_snapshot, student_program_name_snapshot
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (student_profile_id, template_id, academic_period_id) DO NOTHING
     RETURNING id`,
    [
      studentProfileId,
      templateId,
      firstRow.academic_period_id,
      firstRow.template_code,
      firstRow.template_name,
      firstRow.academic_period_code,
      firstRow.academic_period_label,
      firstRow.student_program_id,
      firstRow.student_program_code,
      firstRow.student_program_name
    ]
  );

  const created = insertRequest.rowCount === 1;
  let requestId = insertRequest.rows[0]?.id;

  if (!created) {
    const existing = await client.query(
      `SELECT id FROM clearance_requests
        WHERE student_profile_id = $1 AND template_id = $2 AND academic_period_id = $3`,
      [studentProfileId, templateId, firstRow.academic_period_id]
    );
    requestId = existing.rows[0]?.id;
    if (!requestId) {
      throw new Error('Conflicting clearance request was not visible after uniqueness check.');
    }
    const existingCounts = await client.query(
      `SELECT
         (SELECT COUNT(*)::int FROM clearance_requirement_records WHERE clearance_request_id = $1) AS office_count,
         (SELECT COUNT(*)::int FROM instructor_clearance_records WHERE clearance_request_id = $1) AS instructor_count`,
      [requestId]
    );
    const officeCount = existingCounts.rows[0].office_count;
    const instructorCount = existingCounts.rows[0].instructor_count;
    return {
      requestId,
      created: false,
      assignedRequirementCount: officeCount + instructorCount,
      assignedOfficeRequirementCount: officeCount,
      assignedInstructorRequirementCount: instructorCount
    };
  }

  for (const req of applicableRequirements) {
    await client.query(
      `INSERT INTO clearance_requirement_records (
         clearance_request_id, template_requirement_id, office_id, status,
         requirement_definition_id, requirement_code_snapshot, requirement_name_snapshot,
         requirement_instructions_snapshot,
         is_mandatory_snapshot, remark_required_on_reject_snapshot,
         applicable_program_id_snapshot, applicable_program_code_snapshot, applicable_program_name_snapshot,
         office_code_snapshot, office_name_snapshot
       )
       VALUES ($1, $2, $3, 'Pending', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        requestId,
        req.template_requirement_id,
        req.office_id,
        req.requirement_definition_id,
        req.requirement_code,
        req.requirement_name,
        req.requirement_instructions ?? null,
        req.is_mandatory,
        req.remark_required_on_reject,
        req.applicable_program_id,
        req.applicable_program_code,
        req.applicable_program_name,
        req.office_code,
        req.office_name
      ]
    );
  }

  for (const inst of applicableInstructorAssignments) {
    await client.query(
      `INSERT INTO instructor_clearance_records (
         clearance_request_id, instructor_assignment_id, instructor_user_id, status,
         assignment_code_snapshot, assignment_label_snapshot, instructions_snapshot,
         instructor_name_snapshot, is_mandatory_snapshot, remark_required_on_reject_snapshot
       )
       VALUES ($1, $2, $3, 'Pending', $4, $5, $6, $7, $8, $9)`,
      [
        requestId,
        inst.instructor_assignment_id,
        inst.instructor_user_id,
        inst.assignment_code,
        inst.assignment_label,
        inst.instructions ?? null,
        inst.instructor_name,
        inst.is_mandatory,
        inst.remark_required_on_reject
      ]
    );
  }

  return {
    requestId,
    created: true,
    assignedRequirementCount: applicableRequirements.length + applicableInstructorAssignments.length,
    assignedOfficeRequirementCount: applicableRequirements.length,
    assignedInstructorRequirementCount: applicableInstructorAssignments.length
  };
}

/**
 * Assign one student's applicable requirements from a template.
 */
export async function assignClearanceForStudent(pool, { studentProfileId, templateId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await assignClearanceForStudentWithClient(client, { studentProfileId, templateId });
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // preserve original error
    }
    throw error;
  } finally {
    client.release();
  }
}
