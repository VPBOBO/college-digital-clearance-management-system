import { AppError } from './errors.js';

/**
 * Assign one student's applicable requirements from a template.
 *
 * TD-R09 Implementation:
 * - Reads all effective assignment context (student profile, user, program, template,
 *   academic period, and potential template requirements) in a single SQL statement.
 * - Captures assignment-time snapshots of effective configuration and office responsibility.
 * - Under PostgreSQL's default READ COMMITTED isolation, snapshots reflect the configuration
 *   as read by the context query, not necessarily as of transaction commit time.
 * - Preserves existing observable behavior: inactive or unresolved definition/office rows
 *   are excluded; assignment succeeds as long as at least one mandatory requirement is applicable.
 * - Duplicate assignment requests do not overwrite snapshots or abort transactions.
 */
export async function assignClearanceForStudent(pool, { studentProfileId, templateId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Single SQL query for complete assignment context (Section 6.1)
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

    // Validate student presence and active status (Section 6.2)
    const studentValid = firstRow &&
      firstRow.student_profile_id !== null &&
      firstRow.student_is_active === true &&
      firstRow.user_is_active === true &&
      firstRow.program_is_active === true;

    if (!studentValid) {
      throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student profile was not found or is inactive.');
    }

    // Validate template presence and active status (Section 6.2)
    const templateValid = firstRow &&
      firstRow.template_id !== null &&
      firstRow.template_is_active === true &&
      firstRow.period_is_active === true;

    if (!templateValid) {
      throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Clearance template was not found or is inactive.');
    }

    // Filter applicable requirements preserving observable baseline behavior:
    // Exclude inactive template requirement, inactive definition, or inactive office.
    // Filter by program applicability (null = all programs, or matching student program).
    const applicableRequirements = rows.filter((row) => {
      if (!row.template_requirement_id) return false;
      const programApplies = row.applicable_program_id === null ||
        Number(row.applicable_program_id) === Number(firstRow.student_program_id);
      if (!programApplies) return false;
      return row.tr_is_active === true && row.rd_is_active === true && row.office_is_active === true;
    });

    const mandatoryCount = applicableRequirements.filter((row) => row.is_mandatory).length;
    if (mandatoryCount === 0) {
      throw new AppError(422, 'NO_MANDATORY_REQUIREMENTS', 'The applicable template has no mandatory requirements.');
    }

    // Insert clearance_requests with all seven snapshot columns (Section 6.3)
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
      // Duplicate assignment path (Section 6.4)
      const existing = await client.query(
        `SELECT id FROM clearance_requests
          WHERE student_profile_id = $1 AND template_id = $2 AND academic_period_id = $3`,
        [studentProfileId, templateId, firstRow.academic_period_id]
      );
      requestId = existing.rows[0]?.id;
      if (!requestId) {
        throw new Error('Conflicting clearance request was not visible after uniqueness check.');
      }
      const existingCount = await client.query(
        'SELECT COUNT(*)::int AS count FROM clearance_requirement_records WHERE clearance_request_id = $1',
        [requestId]
      );
      await client.query('COMMIT');
      return {
        requestId,
        created: false,
        assignedRequirementCount: existingCount.rows[0].count
      };
    }

    // Insert requirement records with all ten snapshot columns (Section 6.3)
    for (const req of applicableRequirements) {
      await client.query(
        `INSERT INTO clearance_requirement_records (
           clearance_request_id, template_requirement_id, office_id, status,
           requirement_definition_id, requirement_code_snapshot, requirement_name_snapshot,
           is_mandatory_snapshot, remark_required_on_reject_snapshot,
           applicable_program_id_snapshot, applicable_program_code_snapshot, applicable_program_name_snapshot,
           office_code_snapshot, office_name_snapshot
         )
         VALUES ($1, $2, $3, 'Pending', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          requestId,
          req.template_requirement_id,
          req.office_id,
          req.requirement_definition_id,
          req.requirement_code,
          req.requirement_name,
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

    await client.query('COMMIT');
    return {
      requestId,
      created: true,
      assignedRequirementCount: applicableRequirements.length
    };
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
