import express from 'express';
import argon2 from 'argon2';
import { AppError, errorHandler } from './errors.js';
import { calculateCompletion, validateDecision } from './domain.js';
import {
  clearSessionCookie,
  createAuthMiddleware,
  destroySession,
  getUserRoles,
  loginUser,
  requireAuthentication,
  requireRole,
  setSessionCookie
} from './auth.js';
import { createAdminRouter } from './admin-routes.js';
import { createInstructorRouter } from './instructor-routes.js';
import {
  buildVerificationPayload,
  parseVerificationCode,
  resolvePublicWebOrigin,
  verifyCodeMatches
} from './verification.js';

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function asSafeInteger(value) {
  if (!/^\d+$/.test(String(value))) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function allowedOrigins() {
  return new Set((process.env.WEB_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map((item) => item.trim()).filter(Boolean));
}

const PRIVATE_LAN_ORIGIN = /^http:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|[a-z0-9-]+\.local):(5173|4173)$/i;

function isOriginAllowed(origin) {
  if (allowedOrigins().has(origin)) return true;
  return process.env.ALLOW_LAN === "YES" && PRIVATE_LAN_ORIGIN.test(origin);
}

export function createApp(pool) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

  // Permit only the configured browser origins. Native Android requests have no Origin header.
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      if (!isOriginAllowed(origin)) {
        return next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'This application origin is not allowed.'));
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  app.use(createAuthMiddleware(pool));

  app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'cdcms-api' }));

  app.post('/api/auth/login', asyncRoute(async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password) {
      throw new AppError(400, 'LOGIN_FIELDS_REQUIRED', 'Username and password are required.');
    }
    const { token, user } = await loginUser(pool, argon2, username, password);
    setSessionCookie(res, token);
    const roles = await getUserRoles(pool, user.id);
    res.json({ user: { ...user, roles } });
  }));

  app.post('/api/auth/logout', requireAuthentication, asyncRoute(async (req, res) => {
    await destroySession(pool, req);
    clearSessionCookie(res);
    res.json({ ok: true });
  }));

  app.get('/api/me', requireAuthentication, asyncRoute(async (req, res) => {
    const roles = await getUserRoles(pool, req.user.id);
    res.json({ user: { id: req.user.id, username: req.user.username, displayName: req.user.display_name, roles } });
  }));

  app.use('/api/admin', createAdminRouter(pool));
  app.use('/api/instructor', createInstructorRouter(pool));

  app.get('/api/staff/review-items/:recordId', requireAuthentication, requireRole(pool, 'Administrative Office Personnel'), asyncRoute(async (req, res) => {
    const recordId = asSafeInteger(req.params.recordId);
    if (!recordId) throw new AppError(400, 'INVALID_RECORD_ID', 'Record identifier must be a positive integer.');
    const result = await pool.query(
      `SELECT crr.id AS record_id, crr.status, cr.id AS request_id,
              cr.academic_period_label_snapshot AS academic_period,
              sp.student_number, sp.full_name AS student_name,
              sp.year_level, sp.contact_number,
              cr.student_program_name_snapshot AS program_name,
              crr.requirement_code_snapshot AS requirement_code,
              crr.requirement_name_snapshot AS requirement_name,
              crr.requirement_instructions_snapshot AS requirement_instructions,
              crr.office_name_snapshot AS office_name,
              crr.is_mandatory_snapshot AS is_mandatory,
              crr.remark_required_on_reject_snapshot AS remark_required_on_reject,
              crr.created_at,
              phe.remark AS latest_remark,
              phe.created_at AS decided_at
         FROM clearance_requirement_records crr
         JOIN clearance_requests cr ON cr.id = crr.clearance_request_id
         JOIN student_profiles sp ON sp.id = cr.student_profile_id AND sp.is_active = TRUE
         JOIN user_accounts student_account ON student_account.id = sp.user_id AND student_account.is_active = TRUE
         LEFT JOIN LATERAL (
           SELECT remark, created_at
             FROM processing_history_events
            WHERE requirement_record_id = crr.id
            ORDER BY created_at DESC, id DESC
            LIMIT 1
         ) phe ON TRUE
        WHERE crr.id = $1
          AND EXISTS (SELECT 1 FROM office_staff_assignments osa
                       WHERE osa.user_id = $2 AND osa.office_id = crr.office_id AND osa.is_active = TRUE)
        LIMIT 1`,
      [recordId, req.user.id]
    );
    if (result.rowCount !== 1) {
      throw new AppError(404, 'REVIEW_ITEM_NOT_FOUND', 'Review item was not found.');
    }
    res.json({ item: result.rows[0] });
  }));

  app.get('/api/staff/review-items', requireAuthentication, requireRole(pool, 'Administrative Office Personnel'), asyncRoute(async (req, res) => {
    const allowed = new Set(['Pending', 'Approved', 'Rejected', 'All']);
    const status = req.query.status ?? 'Pending';
    if (!allowed.has(status)) throw new AppError(400, 'INVALID_STATUS_FILTER', 'Status filter must be Pending, Approved, Rejected, or All.');

    const result = await pool.query(
      `SELECT crr.id AS record_id,
              crr.status,
              cr.id AS request_id,
              cr.academic_period_label_snapshot AS academic_period,
              sp.student_number,
              sp.full_name AS student_name,
              sp.year_level,
              sp.contact_number,
              cr.student_program_name_snapshot AS program_name,
              crr.requirement_code_snapshot AS requirement_code,
              crr.requirement_name_snapshot AS requirement_name,
              crr.requirement_instructions_snapshot AS requirement_instructions,
              crr.office_name_snapshot AS office_name,
              crr.is_mandatory_snapshot AS is_mandatory,
              crr.remark_required_on_reject_snapshot AS remark_required_on_reject,
              crr.created_at,
              phe.remark AS latest_remark,
              phe.created_at AS decided_at
         FROM clearance_requirement_records crr
         JOIN clearance_requests cr ON cr.id = crr.clearance_request_id
         JOIN student_profiles sp ON sp.id = cr.student_profile_id AND sp.is_active = TRUE
         JOIN user_accounts student_account ON student_account.id = sp.user_id AND student_account.is_active = TRUE
         LEFT JOIN LATERAL (
           SELECT remark, created_at
             FROM processing_history_events
            WHERE requirement_record_id = crr.id
            ORDER BY created_at DESC, id DESC
            LIMIT 1
         ) phe ON TRUE
        WHERE EXISTS (
          SELECT 1 FROM office_staff_assignments osa
           WHERE osa.user_id = $1 AND osa.office_id = crr.office_id AND osa.is_active = TRUE
        )
          AND ($2 = 'All' OR crr.status = $2)
        ORDER BY CASE crr.status WHEN 'Pending' THEN 0 ELSE 1 END, sp.student_number, crr.requirement_code_snapshot`,
      [req.user.id, status]
    );
    res.json({ items: result.rows, filter: status });
  }));

  app.post('/api/staff/review-items/bulk-approve', requireAuthentication, requireRole(pool, 'Administrative Office Personnel'), asyncRoute(async (req, res) => {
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
        `SELECT crr.id, crr.status, crr.office_id,
                crr.remark_required_on_reject_snapshot AS remark_required_on_reject,
                EXISTS (
                  SELECT 1 FROM office_staff_assignments osa
                    JOIN offices o ON o.id = osa.office_id AND o.is_active = TRUE
                   WHERE osa.user_id = $2 AND osa.office_id = crr.office_id AND osa.is_active = TRUE
                ) AS is_assigned
           FROM clearance_requirement_records crr
          WHERE crr.id = ANY($1::bigint[])
          ORDER BY crr.id
          FOR UPDATE OF crr`,
        [uniqueIds, req.user.id]
      );
      if (rowsRes.rowCount !== uniqueIds.length) {
        throw new AppError(404, 'REVIEW_ITEM_NOT_FOUND', 'One or more review items were not found.');
      }

      const approvedIds = [];
      const skippedIds = [];
      for (const record of rowsRes.rows) {
        if (!record.is_assigned) {
          throw new AppError(403, 'OFFICE_ASSIGNMENT_REQUIRED', 'You are not assigned to the office responsible for one or more selected items.');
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
          `UPDATE clearance_requirement_records
              SET status = $2, updated_at = NOW()
            WHERE id = $1 AND status = $3`,
          [record.id, decision.decision, record.status]
        );
        await client.query(
          `INSERT INTO processing_history_events
             (requirement_record_id, actor_user_id, previous_status, new_status, remark)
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

  app.post('/api/staff/review-items/:recordId/decision', requireAuthentication, requireRole(pool, 'Administrative Office Personnel'), asyncRoute(async (req, res) => {
    const recordId = asSafeInteger(req.params.recordId);
    if (!recordId) throw new AppError(400, 'INVALID_RECORD_ID', 'Record identifier must be a positive integer.');
    if (typeof req.body?.decision !== 'string') throw new AppError(400, 'DECISION_REQUIRED', 'Decision is required.');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT crr.id, crr.status, crr.office_id,
                crr.remark_required_on_reject_snapshot AS remark_required_on_reject
           FROM clearance_requirement_records crr
          WHERE crr.id = $1
          FOR UPDATE OF crr`,
        [recordId]
      );
      if (result.rowCount !== 1) throw new AppError(404, 'REVIEW_ITEM_NOT_FOUND', 'Review item was not found.');
      const record = result.rows[0];

      const assignment = await client.query(
        `SELECT 1 FROM office_staff_assignments osa
          JOIN offices o ON o.id = osa.office_id AND o.is_active = TRUE
          WHERE osa.user_id = $1 AND osa.office_id = $2 AND osa.is_active = TRUE`,
        [req.user.id, record.office_id]
      );
      if (assignment.rowCount !== 1) {
        throw new AppError(403, 'OFFICE_ASSIGNMENT_REQUIRED', 'You are not assigned to the office responsible for this item.');
      }

      const decision = validateDecision({
        currentStatus: record.status,
        decision: req.body.decision,
        remarkFlag: record.remark_required_on_reject,
        remark: req.body.remark
      });

      const update = await client.query(
        `UPDATE clearance_requirement_records
            SET status = $2, updated_at = NOW()
          WHERE id = $1 AND status = $3
          RETURNING id, status`,
        [recordId, decision.decision, record.status]
      );
      if (update.rowCount !== 1) throw new AppError(409, 'DECISION_CONFLICT', 'This requirement has already been processed.');

      await client.query(
        `INSERT INTO processing_history_events
           (requirement_record_id, actor_user_id, previous_status, new_status, remark)
         VALUES ($1, $2, $3, $4, $5)`,
        [recordId, req.user.id, record.status, decision.decision, decision.remark]
      );
      await client.query('COMMIT');
      res.json({ recordId, previousStatus: record.status, newStatus: decision.decision });
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
      throw error;
    } finally {
      client.release();
    }
  }));

  const STUDENT_CLEARANCE_ITEMS_SQL = `
    SELECT cr.id AS request_id,
           cr.academic_period_label_snapshot AS academic_period,
           cr.created_at,
           sp.full_name AS student_name,
           sp.student_number,
           cr.student_program_code_snapshot AS student_program_code,
           cr.student_program_name_snapshot AS student_program_name,
           sp.year_level AS student_year_level,
           sp.contact_number AS student_contact_number,
           item.source_order,
           item.responsibility_type,
           item.responsible_party,
           item.record_id,
           item.status,
           item.requirement_code,
           item.requirement_name,
           item.requirement_instructions,
           item.is_mandatory,
           item.remark,
           item.decided_at
      FROM clearance_requests cr
      JOIN student_profiles sp ON sp.id = cr.student_profile_id
      JOIN LATERAL (
        SELECT 0 AS source_order,
               'OFFICE'::text AS responsibility_type,
               crr.office_name_snapshot AS responsible_party,
               crr.id AS record_id,
               crr.status,
               crr.requirement_code_snapshot AS requirement_code,
               crr.requirement_name_snapshot AS requirement_name,
               crr.requirement_instructions_snapshot AS requirement_instructions,
               crr.is_mandatory_snapshot AS is_mandatory,
               (SELECT phe.remark
                  FROM processing_history_events phe
                 WHERE phe.requirement_record_id = crr.id
                 ORDER BY phe.created_at DESC, phe.id DESC
                 LIMIT 1) AS remark,
               (SELECT phe.created_at
                  FROM processing_history_events phe
                 WHERE phe.requirement_record_id = crr.id
                 ORDER BY phe.created_at DESC, phe.id DESC
                 LIMIT 1) AS decided_at
          FROM clearance_requirement_records crr
         WHERE crr.clearance_request_id = cr.id
        UNION ALL
        SELECT 1 AS source_order,
               'INSTRUCTOR'::text AS responsibility_type,
               icr.instructor_name_snapshot AS responsible_party,
               icr.id AS record_id,
               icr.status,
               icr.assignment_code_snapshot AS requirement_code,
               icr.assignment_label_snapshot AS requirement_name,
               icr.instructions_snapshot AS requirement_instructions,
               icr.is_mandatory_snapshot AS is_mandatory,
               (SELECT iphe.remark
                  FROM instructor_processing_history_events iphe
                 WHERE iphe.instructor_record_id = icr.id
                 ORDER BY iphe.created_at DESC, iphe.id DESC
                 LIMIT 1) AS remark,
               (SELECT iphe.created_at
                  FROM instructor_processing_history_events iphe
                 WHERE iphe.instructor_record_id = icr.id
                 ORDER BY iphe.created_at DESC, iphe.id DESC
                 LIMIT 1) AS decided_at
          FROM instructor_clearance_records icr
         WHERE icr.clearance_request_id = cr.id
      ) item ON TRUE`;

  // Public read-only clearance slip verification endpoint for Registrar / QR scanning
  app.get('/api/verify/:code', asyncRoute(async (req, res) => {
    const parsed = parseVerificationCode(req.params.code);
    if (!parsed) {
      throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Clearance verification code is invalid or was not found.');
    }
    const result = await pool.query(
      `${STUDENT_CLEARANCE_ITEMS_SQL}
        WHERE cr.id = $1
        ORDER BY item.source_order, item.record_id`,
      [parsed.requestId]
    );
    if (result.rowCount === 0) {
      throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Clearance verification code is invalid or was not found.');
    }
    const request = groupStudentRows(result.rows)[0];
    const authentic = verifyCodeMatches(parsed.code, {
      requestId: request.requestId,
      studentNumber: request.student?.studentNumber,
      academicPeriod: request.academicPeriod
    });
    if (!authentic) {
      throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Clearance verification code is invalid or was not found.');
    }

    res.json({
      verified: true,
      verificationCode: parsed.code,
      verifiedAt: new Date().toISOString(),
      requestId: request.requestId,
      academicPeriod: request.academicPeriod,
      student: {
        fullName: request.student?.fullName ?? null,
        studentNumber: request.student?.studentNumber ?? null,
        programCode: request.student?.programCode ?? null,
        programName: request.student?.programName ?? null,
        yearLevel: request.student?.yearLevel ?? null
      },
      completion: request.completion,
      requirements: request.requirements.map((item) => ({
        recordId: item.recordId,
        responsibilityType: item.responsibilityType,
        responsibleParty: item.responsibleParty,
        requirementCode: item.requirementCode,
        requirementName: item.requirementName,
        status: item.status,
        isMandatory: item.isMandatory,
        decidedAt: item.decidedAt
      }))
    });
  }));

  app.get('/api/student/clearance-requests', requireAuthentication, requireRole(pool, 'Student'), asyncRoute(async (req, res) => {
    const result = await pool.query(
      `${STUDENT_CLEARANCE_ITEMS_SQL}
        WHERE sp.user_id = $1
        ORDER BY cr.id, item.source_order, item.record_id`,
      [req.user.id]
    );
    const requests = await attachVerifications(groupStudentRows(result.rows), resolvePublicWebOrigin(req));
    res.json({ requests });
  }));

  app.get('/api/student/clearance-requests/:requestId', requireAuthentication, requireRole(pool, 'Student'), asyncRoute(async (req, res) => {
    const requestId = asSafeInteger(req.params.requestId);
    if (!requestId) throw new AppError(404, 'CLEARANCE_NOT_FOUND', 'Clearance request was not found.');
    const result = await pool.query(
      `${STUDENT_CLEARANCE_ITEMS_SQL}
        WHERE cr.id = $1 AND sp.user_id = $2
        ORDER BY item.source_order, item.record_id`,
      [requestId, req.user.id]
    );
    if (result.rowCount === 0) {
      throw new AppError(404, 'CLEARANCE_NOT_FOUND', 'Clearance request was not found.');
    }
    const [request] = await attachVerifications([groupStudentRows(result.rows)[0]], resolvePublicWebOrigin(req));
    res.json({ request });
  }));

  app.use((_req, _res, next) => next(new AppError(404, 'ROUTE_NOT_FOUND', 'API route was not found.')));
  app.use(errorHandler);
  return app;
}

async function attachVerifications(requests, webOrigin) {
  return Promise.all(requests.map(async (request) => ({
    ...request,
    verification: await buildVerificationPayload({
      requestId: request.requestId,
      studentNumber: request.student?.studentNumber,
      academicPeriod: request.academicPeriod,
      webOrigin
    })
  })));
}

function groupStudentRows(rows) {
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.request_id)) {
      grouped.set(row.request_id, {
        requestId: row.request_id,
        academicPeriod: row.academic_period,
        createdAt: row.created_at,
        student: {
          fullName: row.student_name ?? null,
          studentNumber: row.student_number ?? null,
          programCode: row.student_program_code ?? null,
          programName: row.student_program_name ?? null,
          yearLevel: row.student_year_level ?? null,
          contactNumber: row.student_contact_number ?? null
        },
        requirements: []
      });
    }
    grouped.get(row.request_id).requirements.push({
      recordId: row.record_id,
      responsibilityType: row.responsibility_type,
      responsibleParty: row.responsible_party,
      requirementCode: row.requirement_code,
      requirementName: row.requirement_name,
      instructions: row.requirement_instructions ?? null,
      status: row.status,
      isMandatory: row.is_mandatory,
      remark: row.remark,
      decidedAt: row.decided_at ?? null
    });
  }
  return [...grouped.values()].map((request) => ({
    ...request,
    completion: calculateCompletion(request.requirements)
  }));
}
