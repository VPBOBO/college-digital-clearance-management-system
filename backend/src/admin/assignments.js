import { AppError } from '../errors.js';
import { assignClearanceForStudentWithClient } from '../assignment-service.js';
import { reqText, optText, reqId, optId, optBool, recordAudit, withTx, validateRemarkPolicy } from './helpers.js';

// --- Clearance Assignment & Requests ---

export async function assignClearance(pool, actorUserId, body) {
  const studentProfileId = reqId(body?.studentProfileId ?? body?.student_profile_id, 'studentProfileId');
  const templateId = reqId(body?.templateId ?? body?.template_id, 'templateId');

  return withTx(pool, async (client) => {
    const outcome = await assignClearanceForStudentWithClient(client, { studentProfileId, templateId });
    const result = {
      requestId: Number(outcome.requestId),
      created: outcome.created,
      assignedRequirementCount: outcome.assignedRequirementCount,
      assignedOfficeRequirementCount: outcome.assignedOfficeRequirementCount,
      assignedInstructorRequirementCount: outcome.assignedInstructorRequirementCount
    };

    await recordAudit(client, {
      actorUserId,
      action: 'ASSIGN_CLEARANCE',
      entityType: 'clearance_request',
      entityId: result.requestId,
      outcomeId: result.created ? 'CREATED' : 'ALREADY_ASSIGNED',
      changedFields: result.created ? ['clearance_request', 'clearance_requirement_records'] : [],
      after: {
        request_id: result.requestId,
        student_profile_id: studentProfileId,
        template_id: templateId,
        created: result.created,
        assigned_requirement_count: result.assignedRequirementCount
      }
    });

    return result;
  });
}

// --- Instructor Student Assignments ---

export const instructorAssignmentsService = {
  async list(pool) {
    const res = await pool.query(
      `SELECT isa.id,
              isa.instructor_user_id,
              ua.username AS instructor_username,
              ua.display_name AS instructor_name,
              isa.student_profile_id,
              sp.student_number,
              sp.full_name AS student_name,
              isa.academic_period_id,
              ap.code AS academic_period_code,
              ap.label AS academic_period_label,
              isa.assignment_code,
              isa.assignment_label,
              isa.instructions,
              isa.is_mandatory,
              isa.remark_required_on_reject,
              isa.is_active,
              isa.created_at
         FROM instructor_student_assignments isa
         JOIN user_accounts ua ON ua.id = isa.instructor_user_id
         JOIN student_profiles sp ON sp.id = isa.student_profile_id
         JOIN academic_periods ap ON ap.id = isa.academic_period_id
        ORDER BY ap.code, ua.username, sp.student_number, isa.assignment_code`
    );
    return res.rows.map((r) => ({
      ...r,
      id: Number(r.id),
      instructor_user_id: Number(r.instructor_user_id),
      student_profile_id: Number(r.student_profile_id),
      academic_period_id: Number(r.academic_period_id)
    }));
  },
  async create(pool, actorUserId, body) {
    const instructorUserId = reqId(body?.instructorUserId ?? body?.instructor_user_id, 'instructorUserId');
    const studentProfileId = reqId(body?.studentProfileId ?? body?.student_profile_id, 'studentProfileId');
    const academicPeriodId = reqId(body?.academicPeriodId ?? body?.academic_period_id, 'academicPeriodId');
    const assignmentCode = reqText(body?.assignmentCode ?? body?.assignment_code, 'assignmentCode', 64);
    const assignmentLabel = reqText(body?.assignmentLabel ?? body?.assignment_label, 'assignmentLabel', 200);
    const instructions = optText(body?.instructions, 'instructions', 2000) ?? null;
    const isMandatory = optBool(body?.isMandatory ?? body?.is_mandatory, 'isMandatory') ?? true;
    const remarkRequiredOnReject = validateRemarkPolicy(
      body?.remarkRequiredOnReject ?? body?.remark_required_on_reject,
      'UNSPECIFIED'
    );

    return withTx(pool, async (client) => {
      const roleCheck = await client.query(
        `SELECT 1
           FROM user_accounts ua
           JOIN user_role_assignments ura ON ura.user_id = ua.id AND ura.is_active = TRUE
           JOIN role_catalog rc ON rc.id = ura.role_id AND rc.name = 'Instructor / Faculty Member'
          WHERE ua.id = $1 AND ua.is_active = TRUE`,
        [instructorUserId]
      );
      if (roleCheck.rowCount !== 1) {
        throw new AppError(422, 'INVALID_INSTRUCTOR', 'Selected user must be an active Instructor / Faculty Member.');
      }

      const res = await client.query(
        `INSERT INTO instructor_student_assignments
           (instructor_user_id, student_profile_id, academic_period_id,
            assignment_code, assignment_label, instructions,
            is_mandatory, remark_required_on_reject, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
         RETURNING id, instructor_user_id, student_profile_id, academic_period_id,
                   assignment_code, assignment_label, instructions,
                   is_mandatory, remark_required_on_reject, is_active`,
        [
          instructorUserId, studentProfileId, academicPeriodId,
          assignmentCode, assignmentLabel, instructions,
          isMandatory, remarkRequiredOnReject
        ]
      );
      const row = {
        ...res.rows[0],
        id: Number(res.rows[0].id),
        instructor_user_id: Number(res.rows[0].instructor_user_id),
        student_profile_id: Number(res.rows[0].student_profile_id),
        academic_period_id: Number(res.rows[0].academic_period_id)
      };
      await recordAudit(client, {
        actorUserId,
        action: 'CREATE',
        entityType: 'instructor_student_assignment',
        entityId: row.id,
        after: row
      });
      return row;
    });
  },
  async update(pool, actorUserId, idParam, body) {
    const id = reqId(idParam, 'id');
    const assignmentCode = body?.assignmentCode !== undefined || body?.assignment_code !== undefined
      ? reqText(body?.assignmentCode ?? body?.assignment_code, 'assignmentCode', 64)
      : undefined;
    const assignmentLabel = body?.assignmentLabel !== undefined || body?.assignment_label !== undefined
      ? reqText(body?.assignmentLabel ?? body?.assignment_label, 'assignmentLabel', 200)
      : undefined;
    const instructions = optText(body?.instructions, 'instructions', 2000);
    const isMandatory = optBool(body?.isMandatory ?? body?.is_mandatory, 'isMandatory');
    const remarkRequiredOnReject = validateRemarkPolicy(
      body?.remarkRequiredOnReject ?? body?.remark_required_on_reject,
      undefined
    );
    const isActive = optBool(body?.isActive ?? body?.is_active, 'isActive');

    return withTx(pool, async (client) => {
      const prev = await client.query(
        `SELECT id, instructor_user_id, student_profile_id, academic_period_id,
                assignment_code, assignment_label, instructions,
                is_mandatory, remark_required_on_reject, is_active
           FROM instructor_student_assignments
          WHERE id = $1
          FOR UPDATE`,
        [id]
      );
      if (prev.rowCount !== 1) throw new AppError(404, 'NOT_FOUND', 'Instructor assignment was not found.');
      const before = {
        ...prev.rows[0],
        id: Number(prev.rows[0].id),
        instructor_user_id: Number(prev.rows[0].instructor_user_id),
        student_profile_id: Number(prev.rows[0].student_profile_id),
        academic_period_id: Number(prev.rows[0].academic_period_id)
      };

      const upd = await client.query(
        `UPDATE instructor_student_assignments
            SET assignment_code = $2,
                assignment_label = $3,
                instructions = $4,
                is_mandatory = $5,
                remark_required_on_reject = $6,
                is_active = $7
          WHERE id = $1
          RETURNING id, instructor_user_id, student_profile_id, academic_period_id,
                    assignment_code, assignment_label, instructions,
                    is_mandatory, remark_required_on_reject, is_active`,
        [
          id,
          assignmentCode ?? before.assignment_code,
          assignmentLabel ?? before.assignment_label,
          instructions !== undefined ? instructions : before.instructions,
          isMandatory ?? before.is_mandatory,
          remarkRequiredOnReject ?? before.remark_required_on_reject,
          isActive ?? before.is_active
        ]
      );
      const after = {
        ...upd.rows[0],
        id: Number(upd.rows[0].id),
        instructor_user_id: Number(upd.rows[0].instructor_user_id),
        student_profile_id: Number(upd.rows[0].student_profile_id),
        academic_period_id: Number(upd.rows[0].academic_period_id)
      };
      const action = isActive === false && before.is_active === true &&
        assignmentCode === undefined && assignmentLabel === undefined &&
        instructions === undefined && isMandatory === undefined && remarkRequiredOnReject === undefined
        ? 'DEACTIVATE' : 'UPDATE';
      await recordAudit(client, {
        actorUserId,
        action,
        entityType: 'instructor_student_assignment',
        entityId: id,
        before,
        after
      });
      return after;
    });
  },
  async deactivate(pool, actorUserId, idParam) {
    return this.update(pool, actorUserId, idParam, { isActive: false });
  }
};
