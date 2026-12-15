import express from 'express';
import { AppError } from './errors.js';
import { validateDecision } from './domain.js';
import { requireAuthentication, requireRole } from './auth.js';

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function asSafeInteger(value) {
  if (!/^\d+$/.test(String(value))) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function createInstructorRouter(pool) {
  const router = express.Router();

  router.use(requireAuthentication, requireRole(pool, 'Instructor / Faculty Member'));

  router.get('/review-items', asyncRoute(async (req, res) => {
    const allowed = new Set(['Pending', 'Approved', 'Rejected', 'All']);
    const status = req.query.status ?? 'Pending';
    if (!allowed.has(status)) {
      throw new AppError(400, 'INVALID_STATUS_FILTER', 'Status filter must be Pending, Approved, Rejected, or All.');
    }

    const [itemsResult, countsResult] = await Promise.all([
      pool.query(
        `SELECT icr.id AS record_id,
                icr.status,
                cr.id AS request_id,
                cr.academic_period_label_snapshot AS academic_period,
                sp.student_number,
                sp.full_name AS student_name,
                sp.year_level,
                sp.contact_number,
                cr.student_program_name_snapshot AS program_name,
                icr.assignment_code_snapshot AS requirement_code,
                icr.assignment_label_snapshot AS requirement_name,
                icr.instructions_snapshot AS requirement_instructions,
                icr.instructor_name_snapshot AS instructor_name,
                icr.is_mandatory_snapshot AS is_mandatory,
                icr.remark_required_on_reject_snapshot AS remark_required_on_reject,
                isa.is_active AS assignment_is_active,
                icr.created_at,
                icr.updated_at,
                iphe.remark AS latest_remark,
                iphe.created_at AS decided_at
           FROM instructor_clearance_records icr
           JOIN instructor_student_assignments isa ON isa.id = icr.instructor_assignment_id
           JOIN clearance_requests cr ON cr.id = icr.clearance_request_id
           JOIN student_profiles sp ON sp.id = cr.student_profile_id AND sp.is_active = TRUE
           JOIN user_accounts student_account ON student_account.id = sp.user_id AND student_account.is_active = TRUE
           LEFT JOIN LATERAL (
             SELECT remark, created_at
               FROM instructor_processing_history_events
              WHERE instructor_record_id = icr.id
              ORDER BY created_at DESC, id DESC
              LIMIT 1
           ) iphe ON TRUE
          WHERE icr.instructor_user_id = $1
            AND (isa.is_active = TRUE OR icr.status <> 'Pending')
            AND ($2 = 'All' OR icr.status = $2)
          ORDER BY CASE icr.status WHEN 'Pending' THEN 0 ELSE 1 END, sp.student_number, icr.assignment_code_snapshot`,
        [req.user.id, status]
      ),
      pool.query(
        `SELECT COUNT(*) FILTER (WHERE icr.status = 'Pending' AND isa.is_active = TRUE)::int AS pending,
                COUNT(*) FILTER (WHERE icr.status = 'Approved')::int AS approved,
                COUNT(*) FILTER (WHERE icr.status = 'Rejected')::int AS rejected,
                COUNT(*) FILTER (WHERE isa.is_active = TRUE OR icr.status <> 'Pending')::int AS total
           FROM instructor_clearance_records icr
           JOIN instructor_student_assignments isa ON isa.id = icr.instructor_assignment_id
           JOIN clearance_requests cr ON cr.id = icr.clearance_request_id
           JOIN student_profiles sp ON sp.id = cr.student_profile_id AND sp.is_active = TRUE
           JOIN user_accounts student_account ON student_account.id = sp.user_id AND student_account.is_active = TRUE
          WHERE icr.instructor_user_id = $1`,
        [req.user.id]
      )
    ]);

    res.json({
      items: itemsResult.rows,
      filter: status,
      counts: countsResult.rows[0] ?? { pending: 0, approved: 0, rejected: 0, total: 0 }
    });
  }));

  router.get('/review-items/:recordId', asyncRoute(async (req, res) => {
    const recordId = asSafeInteger(req.params.recordId);
    if (!recordId) throw new AppError(400, 'INVALID_RECORD_ID', 'Record identifier must be a positive integer.');

    const result = await pool.query(
      `SELECT icr.id AS record_id,
              icr.status,
              cr.id AS request_id,
              cr.academic_period_label_snapshot AS academic_period,
              sp.student_number,
              sp.full_name AS student_name,
              sp.year_level,
              sp.contact_number,
              cr.student_program_name_snapshot AS program_name,
              icr.assignment_code_snapshot AS requirement_code,
              icr.assignment_label_snapshot AS requirement_name,
              icr.instructions_snapshot AS requirement_instructions,
              icr.instructor_name_snapshot AS instructor_name,
              icr.is_mandatory_snapshot AS is_mandatory,
              icr.remark_required_on_reject_snapshot AS remark_required_on_reject,
              isa.is_active AS assignment_is_active,
              icr.created_at,
              icr.updated_at
         FROM instructor_clearance_records icr
         JOIN instructor_student_assignments isa ON isa.id = icr.instructor_assignment_id
         JOIN clearance_requests cr ON cr.id = icr.clearance_request_id
         JOIN student_profiles sp ON sp.id = cr.student_profile_id AND sp.is_active = TRUE
         JOIN user_accounts student_account ON student_account.id = sp.user_id AND student_account.is_active = TRUE
        WHERE icr.id = $1
          AND icr.instructor_user_id = $2
          AND (isa.is_active = TRUE OR icr.status <> 'Pending')
        LIMIT 1`,
      [recordId, req.user.id]
    );

    if (result.rowCount !== 1) {
      throw new AppError(404, 'REVIEW_ITEM_NOT_FOUND', 'Review item was not found.');
    }

    const historyRes = await pool.query(
      `SELECT iphe.id,
              iphe.actor_user_id,
              ua.username AS actor_username,
              ua.display_name AS actor_display_name,
              iphe.previous_status,
              iphe.new_status,
              iphe.remark,
              iphe.created_at
         FROM instructor_processing_history_events iphe
         JOIN user_accounts ua ON ua.id = iphe.actor_user_id
        WHERE iphe.instructor_record_id = $1
        ORDER BY iphe.created_at DESC, iphe.id DESC`,
      [recordId]
    );

    res.json({ item: result.rows[0], history: historyRes.rows });
  }));

  router.post('/review-items/bulk-approve', asyncRoute(async (req, res) => {
    const rawIds = req.body?.recordIds;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      throw new AppError(400, 'RECORD_IDS_REQUIRED', 'At least one record ID is required.');
    }
    if (rawIds.length > 200) {
      throw new AppError(400, 'BULK_LIMIT_EXCEEDED', 'You can bulk-approve up to 200 items at once.');
    }
    const uniqueIds = [];
    const seen = new Set();
    for (const raw of rawIds) {
      const id = asSafeInteger(raw);
      if (!id) throw new AppError(400, 'INVALID_RECORD_ID', 'All record identifiers must be positive integers.');
      if (!seen.has(id)) {
        seen.add(id);
        uniqueIds.push(id);
      }
    }
    uniqueIds.sort((a, b) => a - b);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const rowsRes = await client.query(
        `SELECT icr.id,
                icr.status,
                icr.instructor_user_id,
                icr.remark_required_on_reject_snapshot AS remark_required_on_reject,
                isa.is_active AS assignment_is_active
           FROM instructor_clearance_records icr
           JOIN instructor_student_assignments isa ON isa.id = icr.instructor_assignment_id
          WHERE icr.id = ANY($1::bigint[])
          ORDER BY icr.id
          FOR UPDATE OF icr`,
        [uniqueIds]
      );
      if (rowsRes.rowCount !== uniqueIds.length) {
        throw new AppError(404, 'REVIEW_ITEM_NOT_FOUND', 'One or more review items were not found.');
      }

      const approvedIds = [];
      const skippedIds = [];
      for (const record of rowsRes.rows) {
        if (Number(record.instructor_user_id) !== Number(req.user.id)) {
          throw new AppError(403, 'INSTRUCTOR_ASSIGNMENT_REQUIRED', 'You are not the instructor assigned to one or more selected items.');
        }
        if (record.assignment_is_active !== true) {
          throw new AppError(403, 'INSTRUCTOR_ASSIGNMENT_INACTIVE', 'Your instructor assignment for one or more selected items is inactive.');
        }
        if (record.status === 'Approved') {
          skippedIds.push(Number(record.id));
          continue;
        }
        const decision = validateDecision({
          currentStatus: record.status,
          decision: 'Approved',
          remarkFlag: record.remark_required_on_reject,
          remark: null
        });
        await client.query(
          `UPDATE instructor_clearance_records
              SET status = $2, updated_at = NOW()
            WHERE id = $1 AND status = $3`,
          [record.id, decision.decision, record.status]
        );
        await client.query(
          `INSERT INTO instructor_processing_history_events
             (instructor_record_id, actor_user_id, previous_status, new_status, remark)
           VALUES ($1, $2, $3, $4, $5)`,
          [record.id, req.user.id, record.status, decision.decision, decision.remark]
        );
        approvedIds.push(Number(record.id));
      }

      await client.query('COMMIT');
      res.json({
        approvedIds,
        skippedIds,
        approvedCount: approvedIds.length,
        skippedCount: skippedIds.length
      });
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
      throw error;
    } finally {
      client.release();
    }
  }));

  router.post('/review-items/:recordId/decision', asyncRoute(async (req, res) => {
    const recordId = asSafeInteger(req.params.recordId);
    if (!recordId) throw new AppError(400, 'INVALID_RECORD_ID', 'Record identifier must be a positive integer.');
    if (typeof req.body?.decision !== 'string') throw new AppError(400, 'DECISION_REQUIRED', 'Decision is required.');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT icr.id,
                icr.status,
                icr.instructor_user_id,
                icr.remark_required_on_reject_snapshot AS remark_required_on_reject,
                isa.is_active AS assignment_is_active
           FROM instructor_clearance_records icr
           JOIN instructor_student_assignments isa ON isa.id = icr.instructor_assignment_id
          WHERE icr.id = $1
          FOR UPDATE OF icr`,
        [recordId]
      );
      if (result.rowCount !== 1) throw new AppError(404, 'REVIEW_ITEM_NOT_FOUND', 'Review item was not found.');
      const record = result.rows[0];

      if (Number(record.instructor_user_id) !== Number(req.user.id)) {
        throw new AppError(403, 'INSTRUCTOR_ASSIGNMENT_REQUIRED', 'You are not the instructor assigned to this item.');
      }

      if (record.assignment_is_active !== true) {
        throw new AppError(403, 'INSTRUCTOR_ASSIGNMENT_INACTIVE', 'Your instructor assignment for this item is inactive.');
      }

      const decision = validateDecision({
        currentStatus: record.status,
        decision: req.body.decision,
        remarkFlag: record.remark_required_on_reject,
        remark: req.body.remark
      });

      const update = await client.query(
        `UPDATE instructor_clearance_records
            SET status = $2, updated_at = NOW()
          WHERE id = $1 AND status = $3
          RETURNING id, status, updated_at`,
        [recordId, decision.decision, record.status]
      );
      if (update.rowCount !== 1) throw new AppError(409, 'DECISION_CONFLICT', 'This requirement has already been processed.');

      const historyInsert = await client.query(
        `INSERT INTO instructor_processing_history_events
           (instructor_record_id, actor_user_id, previous_status, new_status, remark)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, created_at`,
        [recordId, req.user.id, record.status, decision.decision, decision.remark]
      );

      await client.query('COMMIT');
      res.json({
        recordId,
        previousStatus: record.status,
        newStatus: decision.decision,
        remark: decision.remark,
        historyEventId: Number(historyInsert.rows[0].id),
        decidedAt: historyInsert.rows[0].created_at
      });
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
      throw error;
    } finally {
      client.release();
    }
  }));

  return router;
}
