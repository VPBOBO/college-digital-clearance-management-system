import { AppError } from '../errors.js';
import { formatCsvReport } from '../csv-import.js';
import { reqText, optText, reqId, optId, optBool, recordAudit, withTx, ARGON_OPTIONS, VALID_REMARK_POLICIES } from './helpers.js';

export async function listClearanceRequests(pool, filters = {}) {
  const academicPeriodId = optId(filters?.academicPeriodId, 'academicPeriodId') ?? null;
  const programCode = typeof filters?.programCode === 'string' && filters.programCode.trim()
    ? filters.programCode.trim().toLowerCase() : null;
  const statusFilter = typeof filters?.status === 'string' && filters.status.trim()
    ? filters.status.trim().toLowerCase() : null;
  const search = typeof filters?.search === 'string' && filters.search.trim()
    ? filters.search.trim().toLowerCase() : null;

  const res = await pool.query(
    `SELECT cr.id, cr.student_profile_id, sp.student_number, sp.full_name AS student_name,
            cr.template_id, cr.template_code_snapshot, cr.template_name_snapshot,
            cr.academic_period_id, cr.academic_period_code_snapshot, cr.academic_period_label_snapshot,
            cr.student_program_code_snapshot, cr.student_program_name_snapshot,
            cr.created_at,
            (
              (SELECT COUNT(*)::int FROM clearance_requirement_records WHERE clearance_request_id = cr.id) +
              (SELECT COUNT(*)::int FROM instructor_clearance_records WHERE clearance_request_id = cr.id)
            ) AS requirement_count,
            (
              (SELECT COUNT(*)::int FROM clearance_requirement_records WHERE clearance_request_id = cr.id AND is_mandatory_snapshot = TRUE) +
              (SELECT COUNT(*)::int FROM instructor_clearance_records WHERE clearance_request_id = cr.id AND is_mandatory_snapshot = TRUE)
            ) AS mandatory_count,
            (
              (SELECT COUNT(*)::int FROM clearance_requirement_records WHERE clearance_request_id = cr.id AND is_mandatory_snapshot = TRUE AND status = 'Approved') +
              (SELECT COUNT(*)::int FROM instructor_clearance_records WHERE clearance_request_id = cr.id AND is_mandatory_snapshot = TRUE AND status = 'Approved')
            ) AS mandatory_approved_count,
            (
              (SELECT COUNT(*)::int FROM clearance_requirement_records WHERE clearance_request_id = cr.id AND status = 'Pending') +
              (SELECT COUNT(*)::int FROM instructor_clearance_records WHERE clearance_request_id = cr.id AND status = 'Pending')
            ) AS pending_count,
            (
              (SELECT COUNT(*)::int FROM clearance_requirement_records WHERE clearance_request_id = cr.id AND status = 'Approved') +
              (SELECT COUNT(*)::int FROM instructor_clearance_records WHERE clearance_request_id = cr.id AND status = 'Approved')
            ) AS approved_count,
            (
              (SELECT COUNT(*)::int FROM clearance_requirement_records WHERE clearance_request_id = cr.id AND status = 'Rejected') +
              (SELECT COUNT(*)::int FROM instructor_clearance_records WHERE clearance_request_id = cr.id AND status = 'Rejected')
            ) AS rejected_count
       FROM clearance_requests cr
       JOIN student_profiles sp ON sp.id = cr.student_profile_id
      WHERE ($1::bigint IS NULL OR cr.academic_period_id = $1)
        AND ($2::text IS NULL OR LOWER(cr.student_program_code_snapshot) = $2)
      ORDER BY cr.created_at DESC, cr.id DESC`,
    [academicPeriodId, programCode]
  );

  return res.rows
    .map((r) => {
      const isComplete = r.mandatory_count > 0 && r.mandatory_approved_count === r.mandatory_count;
      const clearanceStatus = isComplete
        ? 'Cleared'
        : r.rejected_count > 0
          ? 'Action Required'
          : 'In Progress';
      return {
        ...r,
        id: Number(r.id),
        student_profile_id: Number(r.student_profile_id),
        template_id: Number(r.template_id),
        academic_period_id: Number(r.academic_period_id),
        is_complete: isComplete,
        clearance_status: clearanceStatus
      };
    })
    .filter((r) => {
      if (statusFilter) {
        const norm = r.clearance_status.toLowerCase().replace(/\s+/g, '_');
        if (norm !== statusFilter && r.clearance_status.toLowerCase() !== statusFilter) return false;
      }
      if (search) {
        const hay = `${r.student_number} ${r.student_name} ${r.student_program_code_snapshot} ${r.template_code_snapshot}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
}

export async function exportClearanceRequestsCsv(pool, filters = {}) {
  const rows = await listClearanceRequests(pool, filters);
  const headers = [
    'Request ID',
    'Student Number',
    'Student Name',
    'Program Code',
    'Program Name',
    'Academic Period Code',
    'Academic Period',
    'Template Code',
    'Clearance Status',
    'Approved',
    'Pending',
    'Action Required',
    'Total Requirements',
    'Assigned At (UTC)'
  ];
  const csvRows = rows.map((r) => [
    r.id,
    r.student_number,
    r.student_name,
    r.student_program_code_snapshot,
    r.student_program_name_snapshot,
    r.academic_period_code_snapshot,
    r.academic_period_label_snapshot,
    r.template_code_snapshot,
    r.clearance_status,
    r.approved_count,
    r.pending_count,
    r.rejected_count,
    r.requirement_count,
    r.created_at ? new Date(r.created_at).toISOString() : ''
  ]);
  return formatCsvReport(headers, csvRows);
}

// --- Audit Events ---

export async function listAuditEvents(pool, { limit = 100, entityType = null, action = null } = {}) {
  const parsedLimit = Number.parseInt(String(limit ?? 100), 10);
  const safeLimit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 500) : 100;
  const cleanEntityType = typeof entityType === 'string' && entityType.trim() ? entityType.trim() : null;
  const cleanAction = typeof action === 'string' && action.trim() ? action.trim() : null;

  const res = await pool.query(
    `SELECT aae.id, aae.actor_user_id, ua.username AS actor_username, ua.display_name AS actor_display_name,
            aae.action, aae.entity_type, aae.entity_id, aae.outcome_id,
            aae.changed_fields, aae.safe_before, aae.safe_after, aae.created_at
       FROM admin_audit_events aae
       JOIN user_accounts ua ON ua.id = aae.actor_user_id
      WHERE ($1::text IS NULL OR aae.entity_type = $1)
        AND ($2::text IS NULL OR aae.action = $2)
      ORDER BY aae.created_at DESC, aae.id DESC
      LIMIT $3`,
    [cleanEntityType, cleanAction, safeLimit]
  );
  return res.rows.map((r) => ({
    ...r,
    id: Number(r.id),
    actor_user_id: Number(r.actor_user_id)
  }));
}
