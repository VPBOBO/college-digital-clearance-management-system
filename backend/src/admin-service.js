import argon2 from 'argon2';
import { AppError } from './errors.js';
import { assignClearanceForStudentWithClient } from './assignment-service.js';
import { formatCsvReport, parseStudentRosterCsv } from './csv-import.js';

const ARGON_OPTIONS = Object.freeze({ type: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
const VALID_REMARK_POLICIES = new Set(['UNSPECIFIED', 'OPTIONAL', 'REQUIRED']);

function reqText(value, field, maxLen = 200) {
  if (typeof value !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be a non-empty string.`);
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be between 1 and ${maxLen} characters.`);
  }
  return trimmed;
}

function optText(value, field, maxLen = 2000) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be a string or null.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLen) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must not exceed ${maxLen} characters.`);
  }
  return trimmed.length === 0 ? null : trimmed;
}

function reqId(value, field) {
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be a positive integer.`);
  }
  return num;
}

function optId(value, field) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return reqId(value, field);
}

function optBool(value, field) {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be a boolean.`);
  }
  return value;
}

function diffFields(before, after) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const changed = [];
  for (const key of keys) {
    if (JSON.stringify(before?.[key] ?? null) !== JSON.stringify(after?.[key] ?? null)) {
      changed.push(key);
    }
  }
  return changed.sort();
}

async function recordAudit(client, { actorUserId, action, entityType, entityId, outcomeId = null, before = null, after = null, changedFields = null }) {
  const fields = changedFields ?? (action === 'CREATE' ? Object.keys(after ?? {}).sort() : diffFields(before, after));
  await client.query(
    `INSERT INTO admin_audit_events
       (actor_user_id, action, entity_type, entity_id, outcome_id, changed_fields, safe_before, safe_after)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb)`,
    [
      actorUserId,
      action,
      entityType,
      String(entityId),
      outcomeId !== null && outcomeId !== undefined ? String(outcomeId) : null,
      JSON.stringify(fields),
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null
    ]
  );
}

function mapPgError(error) {
  if (error instanceof AppError) return error;
  if (error?.code === '23505') {
    return new AppError(409, 'DUPLICATE_RECORD', 'A record with the same unique key already exists.');
  }
  if (error?.code === '23503') {
    return new AppError(400, 'INVALID_REFERENCE', 'Referenced record does not exist or cannot be modified.');
  }
  if (error?.code === '23514') {
    return new AppError(400, 'VALIDATION_ERROR', 'Provided values failed a data integrity constraint.');
  }
  return error;
}

async function withTx(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    throw mapPgError(error);
  } finally {
    client.release();
  }
}

function safeUserRow(row, roles = []) {
  return {
    id: Number(row.id),
    username: row.username,
    display_name: row.display_name,
    is_active: row.is_active,
    created_at: row.created_at,
    roles
  };
}

// --- Roles & Users ---

export async function listRoles(pool) {
  const res = await pool.query('SELECT id, name FROM role_catalog ORDER BY name');
  return res.rows.map((r) => ({ id: Number(r.id), name: r.name }));
}

export async function listUsers(pool) {
  const res = await pool.query(
    `SELECT ua.id, ua.username, ua.display_name, ua.is_active, ua.created_at,
            COALESCE(
              ARRAY_AGG(rc.name ORDER BY rc.name) FILTER (WHERE ura.is_active = TRUE AND rc.name IS NOT NULL),
              ARRAY[]::text[]
            ) AS roles
       FROM user_accounts ua
       LEFT JOIN user_role_assignments ura ON ura.user_id = ua.id AND ura.is_active = TRUE
       LEFT JOIN role_catalog rc ON rc.id = ura.role_id
      GROUP BY ua.id
      ORDER BY ua.id`
  );
  return res.rows.map((r) => safeUserRow(r, r.roles));
}

export async function createUser(pool, actorUserId, body) {
  const username = reqText(body?.username, 'username', 100);
  const displayName = reqText(body?.displayName ?? body?.display_name, 'displayName', 150);
  const password = reqText(body?.password, 'password', 200);
  if (password.length < 8) {
    throw new AppError(400, 'VALIDATION_ERROR', 'password must be at least 8 characters.');
  }
  const roleName = body?.roleName ?? body?.role_name ?? null;
  if (roleName !== null && typeof roleName !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', 'roleName must be a string when provided.');
  }

  const passwordHash = await argon2.hash(password, ARGON_OPTIONS);

  return withTx(pool, async (client) => {
    const inserted = await client.query(
      `INSERT INTO user_accounts (username, display_name, password_hash, is_active)
       VALUES ($1, $2, $3, TRUE)
       RETURNING id, username, display_name, is_active, created_at`,
      [username, displayName, passwordHash]
    );
    const user = inserted.rows[0];
    const roles = [];

    if (roleName && roleName.trim()) {
      const roleRes = await client.query('SELECT id, name FROM role_catalog WHERE name = $1', [roleName.trim()]);
      if (roleRes.rowCount !== 1) {
        throw new AppError(400, 'INVALID_ROLE', 'Specified role does not exist.');
      }
      await client.query(
        `INSERT INTO user_role_assignments (user_id, role_id, is_active)
         VALUES ($1, $2, TRUE)`,
        [user.id, roleRes.rows[0].id]
      );
      roles.push(roleRes.rows[0].name);
    }

    const safeAfter = safeUserRow(user, roles);
    await recordAudit(client, {
      actorUserId,
      action: 'CREATE',
      entityType: 'user_account',
      entityId: user.id,
      after: safeAfter
    });
    return safeAfter;
  });
}

export async function updateUser(pool, actorUserId, userId, body) {
  const id = reqId(userId, 'userId');
  const displayName = body?.displayName !== undefined || body?.display_name !== undefined
    ? reqText(body?.displayName ?? body?.display_name, 'displayName', 150)
    : undefined;
  const isActive = optBool(body?.isActive ?? body?.is_active, 'isActive');
  const password = body?.password !== undefined ? reqText(body.password, 'password', 200) : undefined;
  if (password !== undefined && password.length < 8) {
    throw new AppError(400, 'VALIDATION_ERROR', 'password must be at least 8 characters.');
  }
  const roleName = body?.roleName !== undefined || body?.role_name !== undefined
    ? (body?.roleName ?? body?.role_name)
    : undefined;

  const passwordHash = password !== undefined ? await argon2.hash(password, ARGON_OPTIONS) : null;

  return withTx(pool, async (client) => {
    const existingRes = await client.query(
      'SELECT id, username, display_name, is_active, created_at FROM user_accounts WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (existingRes.rowCount !== 1) throw new AppError(404, 'USER_NOT_FOUND', 'User account was not found.');

    const prevRolesRes = await client.query(
      `SELECT rc.name FROM user_role_assignments ura
         JOIN role_catalog rc ON rc.id = ura.role_id
        WHERE ura.user_id = $1 AND ura.is_active = TRUE ORDER BY rc.name`,
      [id]
    );
    const before = safeUserRow(existingRes.rows[0], prevRolesRes.rows.map((r) => r.name));

    if (id === Number(actorUserId) && isActive === false) {
      throw new AppError(400, 'SELF_DEACTIVATION_FORBIDDEN', 'You cannot deactivate your own active admin account.');
    }

    const nextDisplay = displayName ?? before.display_name;
    const nextActive = isActive ?? before.is_active;

    const updatedRes = await client.query(
      `UPDATE user_accounts
          SET display_name = $2,
              is_active = $3,
              password_hash = COALESCE($4, password_hash)
        WHERE id = $1
        RETURNING id, username, display_name, is_active, created_at`,
      [id, nextDisplay, nextActive, passwordHash]
    );

    if (nextActive === false) {
      await client.query('DELETE FROM app_sessions WHERE user_id = $1', [id]);
    }

    let nextRoles = before.roles;
    if (roleName !== undefined) {
      const cleaned = roleName === null ? '' : String(roleName).trim();
      await client.query('UPDATE user_role_assignments SET is_active = FALSE WHERE user_id = $1', [id]);
      if (cleaned) {
        const roleRes = await client.query('SELECT id, name FROM role_catalog WHERE name = $1', [cleaned]);
        if (roleRes.rowCount !== 1) throw new AppError(400, 'INVALID_ROLE', 'Specified role does not exist.');
        await client.query(
          `INSERT INTO user_role_assignments (user_id, role_id, is_active)
           VALUES ($1, $2, TRUE)
           ON CONFLICT (user_id, role_id) DO UPDATE SET is_active = TRUE`,
          [id, roleRes.rows[0].id]
        );
        nextRoles = [roleRes.rows[0].name];
      } else {
        nextRoles = [];
      }
    }

    const after = safeUserRow(updatedRes.rows[0], nextRoles);
    const changedFields = diffFields(before, after);
    if (password !== undefined) changedFields.push('password_reset');

    await recordAudit(client, {
      actorUserId,
      action: isActive === false && before.is_active === true && changedFields.length === 1 && changedFields[0] === 'is_active'
        ? 'DEACTIVATE'
        : 'UPDATE',
      entityType: 'user_account',
      entityId: id,
      before,
      after,
      changedFields: [...new Set(changedFields)].sort()
    });
    return after;
  });
}

export async function deactivateUser(pool, actorUserId, userId) {
  return updateUser(pool, actorUserId, userId, { isActive: false });
}

// --- Simple Code/Name or Code/Label Catalog Factory ---

function createSimpleCatalog(table, entityType, textCol) {
  return {
    async list(pool) {
      const res = await pool.query(`SELECT id, code, ${textCol}, is_active FROM ${table} ORDER BY code`);
      return res.rows.map((r) => ({ ...r, id: Number(r.id) }));
    },
    async create(pool, actorUserId, body) {
      const code = reqText(body?.code, 'code', 50);
      const textVal = reqText(body?.[textCol] ?? body?.name ?? body?.label, textCol, 150);
      return withTx(pool, async (client) => {
        const res = await client.query(
          `INSERT INTO ${table} (code, ${textCol}, is_active) VALUES ($1, $2, TRUE)
           RETURNING id, code, ${textCol}, is_active`,
          [code, textVal]
        );
        const row = { ...res.rows[0], id: Number(res.rows[0].id) };
        await recordAudit(client, { actorUserId, action: 'CREATE', entityType, entityId: row.id, after: row });
        return row;
      });
    },
    async update(pool, actorUserId, idParam, body) {
      const id = reqId(idParam, 'id');
      const code = body?.code !== undefined ? reqText(body.code, 'code', 50) : undefined;
      const rawText = body?.[textCol] ?? (textCol === 'name' ? body?.name : body?.label);
      const textVal = rawText !== undefined ? reqText(rawText, textCol, 150) : undefined;
      const isActive = optBool(body?.isActive ?? body?.is_active, 'isActive');
      return withTx(pool, async (client) => {
        const prev = await client.query(`SELECT id, code, ${textCol}, is_active FROM ${table} WHERE id = $1 FOR UPDATE`, [id]);
        if (prev.rowCount !== 1) throw new AppError(404, 'NOT_FOUND', `${entityType} was not found.`);
        const before = { ...prev.rows[0], id: Number(prev.rows[0].id) };
        const upd = await client.query(
          `UPDATE ${table} SET code = $2, ${textCol} = $3, is_active = $4 WHERE id = $1
           RETURNING id, code, ${textCol}, is_active`,
          [id, code ?? before.code, textVal ?? before[textCol], isActive ?? before.is_active]
        );
        const after = { ...upd.rows[0], id: Number(upd.rows[0].id) };
        const action = isActive === false && before.is_active === true && code === undefined && textVal === undefined
          ? 'DEACTIVATE' : 'UPDATE';
        await recordAudit(client, { actorUserId, action, entityType, entityId: id, before, after });
        return after;
      });
    },
    async deactivate(pool, actorUserId, idParam) {
      return this.update(pool, actorUserId, idParam, { isActive: false });
    }
  };
}

export const departmentsService = createSimpleCatalog('departments', 'department', 'name');
export const academicYearsService = createSimpleCatalog('academic_years', 'academic_year', 'label');
export const academicPeriodsService = createSimpleCatalog('academic_periods', 'academic_period', 'label');
export const studentClassificationsService = createSimpleCatalog('student_classifications', 'student_classification', 'label');
export const officesService = createSimpleCatalog('offices', 'office', 'name');

// --- Programs ---

export const programsService = {
  async list(pool) {
    const res = await pool.query(
      `SELECT p.id, p.code, p.name, p.department_id, d.code AS department_code, d.name AS department_name, p.is_active
         FROM programs p
         LEFT JOIN departments d ON d.id = p.department_id
        ORDER BY p.code`
    );
    return res.rows.map((r) => ({
      ...r,
      id: Number(r.id),
      department_id: r.department_id ? Number(r.department_id) : null
    }));
  },
  async create(pool, actorUserId, body) {
    const code = reqText(body?.code, 'code', 50);
    const name = reqText(body?.name, 'name', 150);
    const departmentId = optId(body?.departmentId ?? body?.department_id, 'departmentId') ?? null;
    return withTx(pool, async (client) => {
      const res = await client.query(
        `INSERT INTO programs (code, name, department_id, is_active)
         VALUES ($1, $2, $3, TRUE)
         RETURNING id, code, name, department_id, is_active`,
        [code, name, departmentId]
      );
      const row = { ...res.rows[0], id: Number(res.rows[0].id), department_id: res.rows[0].department_id ? Number(res.rows[0].department_id) : null };
      await recordAudit(client, { actorUserId, action: 'CREATE', entityType: 'program', entityId: row.id, after: row });
      return row;
    });
  },
  async update(pool, actorUserId, idParam, body) {
    const id = reqId(idParam, 'id');
    const code = body?.code !== undefined ? reqText(body.code, 'code', 50) : undefined;
    const name = body?.name !== undefined ? reqText(body.name, 'name', 150) : undefined;
    const departmentId = body?.departmentId !== undefined || body?.department_id !== undefined
      ? optId(body?.departmentId ?? body?.department_id, 'departmentId')
      : undefined;
    const isActive = optBool(body?.isActive ?? body?.is_active, 'isActive');
    return withTx(pool, async (client) => {
      const prev = await client.query('SELECT id, code, name, department_id, is_active FROM programs WHERE id = $1 FOR UPDATE', [id]);
      if (prev.rowCount !== 1) throw new AppError(404, 'NOT_FOUND', 'Program was not found.');
      const before = { ...prev.rows[0], id: Number(prev.rows[0].id), department_id: prev.rows[0].department_id ? Number(prev.rows[0].department_id) : null };
      const upd = await client.query(
        `UPDATE programs SET code = $2, name = $3, department_id = $4, is_active = $5
          WHERE id = $1 RETURNING id, code, name, department_id, is_active`,
        [id, code ?? before.code, name ?? before.name, departmentId !== undefined ? departmentId : before.department_id, isActive ?? before.is_active]
      );
      const after = { ...upd.rows[0], id: Number(upd.rows[0].id), department_id: upd.rows[0].department_id ? Number(upd.rows[0].department_id) : null };
      const action = isActive === false && before.is_active === true && code === undefined && name === undefined && departmentId === undefined
        ? 'DEACTIVATE' : 'UPDATE';
      await recordAudit(client, { actorUserId, action, entityType: 'program', entityId: id, before, after });
      return after;
    });
  },
  async deactivate(pool, actorUserId, idParam) {
    return this.update(pool, actorUserId, idParam, { isActive: false });
  }
};

// --- Terms ---

export const termsService = {
  async list(pool) {
    const res = await pool.query(
      `SELECT t.id, t.code, t.label, t.academic_year_id, ay.code AS academic_year_code, ay.label AS academic_year_label, t.is_active
         FROM terms t
         LEFT JOIN academic_years ay ON ay.id = t.academic_year_id
        ORDER BY t.code`
    );
    return res.rows.map((r) => ({
      ...r,
      id: Number(r.id),
      academic_year_id: r.academic_year_id ? Number(r.academic_year_id) : null
    }));
  },
  async create(pool, actorUserId, body) {
    const code = reqText(body?.code, 'code', 50);
    const label = reqText(body?.label, 'label', 150);
    const academicYearId = optId(body?.academicYearId ?? body?.academic_year_id, 'academicYearId') ?? null;
    return withTx(pool, async (client) => {
      const res = await client.query(
        `INSERT INTO terms (code, label, academic_year_id, is_active)
         VALUES ($1, $2, $3, TRUE)
         RETURNING id, code, label, academic_year_id, is_active`,
        [code, label, academicYearId]
      );
      const row = { ...res.rows[0], id: Number(res.rows[0].id), academic_year_id: res.rows[0].academic_year_id ? Number(res.rows[0].academic_year_id) : null };
      await recordAudit(client, { actorUserId, action: 'CREATE', entityType: 'term', entityId: row.id, after: row });
      return row;
    });
  },
  async update(pool, actorUserId, idParam, body) {
    const id = reqId(idParam, 'id');
    const code = body?.code !== undefined ? reqText(body.code, 'code', 50) : undefined;
    const label = body?.label !== undefined ? reqText(body.label, 'label', 150) : undefined;
    const academicYearId = body?.academicYearId !== undefined || body?.academic_year_id !== undefined
      ? optId(body?.academicYearId ?? body?.academic_year_id, 'academicYearId')
      : undefined;
    const isActive = optBool(body?.isActive ?? body?.is_active, 'isActive');
    return withTx(pool, async (client) => {
      const prev = await client.query('SELECT id, code, label, academic_year_id, is_active FROM terms WHERE id = $1 FOR UPDATE', [id]);
      if (prev.rowCount !== 1) throw new AppError(404, 'NOT_FOUND', 'Term was not found.');
      const before = { ...prev.rows[0], id: Number(prev.rows[0].id), academic_year_id: prev.rows[0].academic_year_id ? Number(prev.rows[0].academic_year_id) : null };
      const upd = await client.query(
        `UPDATE terms SET code = $2, label = $3, academic_year_id = $4, is_active = $5
          WHERE id = $1 RETURNING id, code, label, academic_year_id, is_active`,
        [id, code ?? before.code, label ?? before.label, academicYearId !== undefined ? academicYearId : before.academic_year_id, isActive ?? before.is_active]
      );
      const after = { ...upd.rows[0], id: Number(upd.rows[0].id), academic_year_id: upd.rows[0].academic_year_id ? Number(upd.rows[0].academic_year_id) : null };
      const action = isActive === false && before.is_active === true && code === undefined && label === undefined && academicYearId === undefined
        ? 'DEACTIVATE' : 'UPDATE';
      await recordAudit(client, { actorUserId, action, entityType: 'term', entityId: id, before, after });
      return after;
    });
  },
  async deactivate(pool, actorUserId, idParam) {
    return this.update(pool, actorUserId, idParam, { isActive: false });
  }
};

// --- Office Staff Assignments ---

export const officeStaffAssignmentsService = {
  async list(pool) {
    const res = await pool.query(
      `SELECT osa.id, osa.user_id, ua.username, ua.display_name, osa.office_id, o.code AS office_code, o.name AS office_name, osa.is_active
         FROM office_staff_assignments osa
         JOIN user_accounts ua ON ua.id = osa.user_id
         JOIN offices o ON o.id = osa.office_id
        ORDER BY o.code, ua.username`
    );
    return res.rows.map((r) => ({ ...r, id: Number(r.id), user_id: Number(r.user_id), office_id: Number(r.office_id) }));
  },
  async create(pool, actorUserId, body) {
    const userId = reqId(body?.userId ?? body?.user_id, 'userId');
    const officeId = reqId(body?.officeId ?? body?.office_id, 'officeId');
    return withTx(pool, async (client) => {
      const res = await client.query(
        `INSERT INTO office_staff_assignments (user_id, office_id, is_active)
         VALUES ($1, $2, TRUE)
         RETURNING id, user_id, office_id, is_active`,
        [userId, officeId]
      );
      const row = { ...res.rows[0], id: Number(res.rows[0].id), user_id: Number(res.rows[0].user_id), office_id: Number(res.rows[0].office_id) };
      await recordAudit(client, { actorUserId, action: 'CREATE', entityType: 'office_staff_assignment', entityId: row.id, after: row });
      return row;
    });
  },
  async update(pool, actorUserId, idParam, body) {
    const id = reqId(idParam, 'id');
    const isActive = optBool(body?.isActive ?? body?.is_active, 'isActive');
    if (isActive === undefined) throw new AppError(400, 'VALIDATION_ERROR', 'isActive is required.');
    return withTx(pool, async (client) => {
      const prev = await client.query('SELECT id, user_id, office_id, is_active FROM office_staff_assignments WHERE id = $1 FOR UPDATE', [id]);
      if (prev.rowCount !== 1) throw new AppError(404, 'NOT_FOUND', 'Office staff assignment was not found.');
      const before = { ...prev.rows[0], id: Number(prev.rows[0].id), user_id: Number(prev.rows[0].user_id), office_id: Number(prev.rows[0].office_id) };
      const upd = await client.query(
        'UPDATE office_staff_assignments SET is_active = $2 WHERE id = $1 RETURNING id, user_id, office_id, is_active',
        [id, isActive]
      );
      const after = { ...upd.rows[0], id: Number(upd.rows[0].id), user_id: Number(upd.rows[0].user_id), office_id: Number(upd.rows[0].office_id) };
      const action = isActive === false && before.is_active === true ? 'DEACTIVATE' : 'UPDATE';
      await recordAudit(client, { actorUserId, action, entityType: 'office_staff_assignment', entityId: id, before, after });
      return after;
    });
  },
  async deactivate(pool, actorUserId, idParam) {
    return this.update(pool, actorUserId, idParam, { isActive: false });
  }
};

// --- Student Profiles ---

export const studentProfilesService = {
  async list(pool) {
    const res = await pool.query(
      `SELECT sp.id, sp.user_id, ua.username, ua.is_active AS user_is_active,
              sp.student_number, sp.full_name, sp.program_id,
              p.code AS program_code, p.name AS program_name,
              sp.classification_id, sc.code AS classification_code, sc.label AS classification_label,
              sp.year_level, sp.contact_number, sp.is_active
         FROM student_profiles sp
         JOIN user_accounts ua ON ua.id = sp.user_id
         JOIN programs p ON p.id = sp.program_id
         LEFT JOIN student_classifications sc ON sc.id = sp.classification_id
        ORDER BY sp.student_number`
    );
    return res.rows.map((r) => ({
      ...r,
      id: Number(r.id),
      user_id: Number(r.user_id),
      program_id: Number(r.program_id),
      classification_id: r.classification_id ? Number(r.classification_id) : null
    }));
  },
  async create(pool, actorUserId, body) {
    const userId = reqId(body?.userId ?? body?.user_id, 'userId');
    const studentNumber = reqText(body?.studentNumber ?? body?.student_number, 'studentNumber', 50);
    const fullName = reqText(body?.fullName ?? body?.full_name, 'fullName', 150);
    const programId = reqId(body?.programId ?? body?.program_id, 'programId');
    const classificationId = optId(body?.classificationId ?? body?.classification_id, 'classificationId') ?? null;
    const yearLevel = optText(body?.yearLevel ?? body?.year_level, 'yearLevel', 50) ?? null;
    const contactNumber = optText(body?.contactNumber ?? body?.contact_number, 'contactNumber', 50) ?? null;
    return withTx(pool, async (client) => {
      const res = await client.query(
        `INSERT INTO student_profiles (user_id, student_number, full_name, program_id, classification_id, year_level, contact_number, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
         RETURNING id, user_id, student_number, full_name, program_id, classification_id, year_level, contact_number, is_active`,
        [userId, studentNumber, fullName, programId, classificationId, yearLevel, contactNumber]
      );
      const row = {
        ...res.rows[0],
        id: Number(res.rows[0].id),
        user_id: Number(res.rows[0].user_id),
        program_id: Number(res.rows[0].program_id),
        classification_id: res.rows[0].classification_id ? Number(res.rows[0].classification_id) : null
      };
      await recordAudit(client, { actorUserId, action: 'CREATE', entityType: 'student_profile', entityId: row.id, after: row });
      return row;
    });
  },
  async update(pool, actorUserId, idParam, body) {
    const id = reqId(idParam, 'id');
    const studentNumber = body?.studentNumber !== undefined || body?.student_number !== undefined
      ? reqText(body?.studentNumber ?? body?.student_number, 'studentNumber', 50) : undefined;
    const fullName = body?.fullName !== undefined || body?.full_name !== undefined
      ? reqText(body?.fullName ?? body?.full_name, 'fullName', 150) : undefined;
    const programId = body?.programId !== undefined || body?.program_id !== undefined
      ? reqId(body?.programId ?? body?.program_id, 'programId') : undefined;
    const classificationId = body?.classificationId !== undefined || body?.classification_id !== undefined
      ? optId(body?.classificationId ?? body?.classification_id, 'classificationId') : undefined;
    const yearLevel = body?.yearLevel !== undefined || body?.year_level !== undefined
      ? optText(body?.yearLevel ?? body?.year_level, 'yearLevel', 50) : undefined;
    const contactNumber = body?.contactNumber !== undefined || body?.contact_number !== undefined
      ? optText(body?.contactNumber ?? body?.contact_number, 'contactNumber', 50) : undefined;
    const isActive = optBool(body?.isActive ?? body?.is_active, 'isActive');
    return withTx(pool, async (client) => {
      const prev = await client.query(
        'SELECT id, user_id, student_number, full_name, program_id, classification_id, year_level, contact_number, is_active FROM student_profiles WHERE id = $1 FOR UPDATE',
        [id]
      );
      if (prev.rowCount !== 1) throw new AppError(404, 'NOT_FOUND', 'Student profile was not found.');
      const before = {
        ...prev.rows[0],
        id: Number(prev.rows[0].id),
        user_id: Number(prev.rows[0].user_id),
        program_id: Number(prev.rows[0].program_id),
        classification_id: prev.rows[0].classification_id ? Number(prev.rows[0].classification_id) : null
      };
      const upd = await client.query(
        `UPDATE student_profiles
            SET student_number = $2, full_name = $3, program_id = $4, classification_id = $5,
                year_level = $6, contact_number = $7, is_active = $8
          WHERE id = $1
          RETURNING id, user_id, student_number, full_name, program_id, classification_id, year_level, contact_number, is_active`,
        [
          id,
          studentNumber ?? before.student_number,
          fullName ?? before.full_name,
          programId ?? before.program_id,
          classificationId !== undefined ? classificationId : before.classification_id,
          yearLevel !== undefined ? yearLevel : before.year_level,
          contactNumber !== undefined ? contactNumber : before.contact_number,
          isActive ?? before.is_active
        ]
      );
      const after = {
        ...upd.rows[0],
        id: Number(upd.rows[0].id),
        user_id: Number(upd.rows[0].user_id),
        program_id: Number(upd.rows[0].program_id),
        classification_id: upd.rows[0].classification_id ? Number(upd.rows[0].classification_id) : null
      };
      const action = isActive === false && before.is_active === true &&
        studentNumber === undefined && fullName === undefined && programId === undefined && classificationId === undefined
        ? 'DEACTIVATE' : 'UPDATE';
      await recordAudit(client, { actorUserId, action, entityType: 'student_profile', entityId: id, before, after });
      return after;
    });
  },
  async deactivate(pool, actorUserId, idParam) {
    return this.update(pool, actorUserId, idParam, { isActive: false });
  }
};

function validateRemarkPolicy(value, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !VALID_REMARK_POLICIES.has(value)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'remarkRequiredOnReject must be UNSPECIFIED, OPTIONAL, or REQUIRED.');
  }
  return value;
}

// --- Requirement Definitions ---

export const requirementDefinitionsService = {
  async list(pool) {
    const res = await pool.query(
      `SELECT rd.id, rd.code, rd.name, rd.instructions, rd.office_id,
              o.code AS office_code, o.name AS office_name, rd.is_active
         FROM requirement_definitions rd
         JOIN offices o ON o.id = rd.office_id
        ORDER BY rd.code`
    );
    return res.rows.map((r) => ({
      ...r,
      id: Number(r.id),
      office_id: Number(r.office_id)
    }));
  },
  async create(pool, actorUserId, body) {
    const code = reqText(body?.code, 'code', 50);
    const name = reqText(body?.name, 'name', 150);
    const instructions = optText(body?.instructions, 'instructions', 2000) ?? null;
    const officeId = reqId(body?.officeId ?? body?.office_id, 'officeId');
    return withTx(pool, async (client) => {
      const res = await client.query(
        `INSERT INTO requirement_definitions (code, name, instructions, office_id, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         RETURNING id, code, name, instructions, office_id, is_active`,
        [code, name, instructions, officeId]
      );
      const row = { ...res.rows[0], id: Number(res.rows[0].id), office_id: Number(res.rows[0].office_id) };
      await recordAudit(client, { actorUserId, action: 'CREATE', entityType: 'requirement_definition', entityId: row.id, after: row });
      return row;
    });
  },
  async update(pool, actorUserId, idParam, body) {
    const id = reqId(idParam, 'id');
    const code = body?.code !== undefined ? reqText(body.code, 'code', 50) : undefined;
    const name = body?.name !== undefined ? reqText(body.name, 'name', 150) : undefined;
    const instructions = optText(body?.instructions, 'instructions', 2000);
    const officeId = body?.officeId !== undefined || body?.office_id !== undefined
      ? reqId(body?.officeId ?? body?.office_id, 'officeId')
      : undefined;
    const isActive = optBool(body?.isActive ?? body?.is_active, 'isActive');
    return withTx(pool, async (client) => {
      const prev = await client.query(
        'SELECT id, code, name, instructions, office_id, is_active FROM requirement_definitions WHERE id = $1 FOR UPDATE',
        [id]
      );
      if (prev.rowCount !== 1) throw new AppError(404, 'NOT_FOUND', 'Requirement definition was not found.');
      const before = { ...prev.rows[0], id: Number(prev.rows[0].id), office_id: Number(prev.rows[0].office_id) };
      const upd = await client.query(
        `UPDATE requirement_definitions
            SET code = $2, name = $3, instructions = $4, office_id = $5, is_active = $6
          WHERE id = $1
          RETURNING id, code, name, instructions, office_id, is_active`,
        [
          id,
          code ?? before.code,
          name ?? before.name,
          instructions !== undefined ? instructions : before.instructions,
          officeId ?? before.office_id,
          isActive ?? before.is_active
        ]
      );
      const after = { ...upd.rows[0], id: Number(upd.rows[0].id), office_id: Number(upd.rows[0].office_id) };
      const action = isActive === false && before.is_active === true &&
        code === undefined && name === undefined && instructions === undefined && officeId === undefined
        ? 'DEACTIVATE' : 'UPDATE';
      await recordAudit(client, { actorUserId, action, entityType: 'requirement_definition', entityId: id, before, after });
      return after;
    });
  },
  async deactivate(pool, actorUserId, idParam) {
    return this.update(pool, actorUserId, idParam, { isActive: false });
  }
};

// --- Clearance Templates ---

export const clearanceTemplatesService = {
  async list(pool) {
    const res = await pool.query(
      `SELECT ct.id, ct.code, ct.name, ct.academic_period_id,
              ap.code AS academic_period_code, ap.label AS academic_period_label, ct.is_active
         FROM clearance_templates ct
         JOIN academic_periods ap ON ap.id = ct.academic_period_id
        ORDER BY ct.code`
    );
    return res.rows.map((r) => ({
      ...r,
      id: Number(r.id),
      academic_period_id: Number(r.academic_period_id)
    }));
  },
  async create(pool, actorUserId, body) {
    const code = reqText(body?.code, 'code', 50);
    const name = reqText(body?.name, 'name', 150);
    const academicPeriodId = reqId(body?.academicPeriodId ?? body?.academic_period_id, 'academicPeriodId');
    return withTx(pool, async (client) => {
      const res = await client.query(
        `INSERT INTO clearance_templates (code, name, academic_period_id, is_active)
         VALUES ($1, $2, $3, TRUE)
         RETURNING id, code, name, academic_period_id, is_active`,
        [code, name, academicPeriodId]
      );
      const row = { ...res.rows[0], id: Number(res.rows[0].id), academic_period_id: Number(res.rows[0].academic_period_id) };
      await recordAudit(client, { actorUserId, action: 'CREATE', entityType: 'clearance_template', entityId: row.id, after: row });
      return row;
    });
  },
  async update(pool, actorUserId, idParam, body) {
    const id = reqId(idParam, 'id');
    const code = body?.code !== undefined ? reqText(body.code, 'code', 50) : undefined;
    const name = body?.name !== undefined ? reqText(body.name, 'name', 150) : undefined;
    const academicPeriodId = body?.academicPeriodId !== undefined || body?.academic_period_id !== undefined
      ? reqId(body?.academicPeriodId ?? body?.academic_period_id, 'academicPeriodId')
      : undefined;
    const isActive = optBool(body?.isActive ?? body?.is_active, 'isActive');
    return withTx(pool, async (client) => {
      const prev = await client.query(
        'SELECT id, code, name, academic_period_id, is_active FROM clearance_templates WHERE id = $1 FOR UPDATE',
        [id]
      );
      if (prev.rowCount !== 1) throw new AppError(404, 'NOT_FOUND', 'Clearance template was not found.');
      const before = { ...prev.rows[0], id: Number(prev.rows[0].id), academic_period_id: Number(prev.rows[0].academic_period_id) };
      const upd = await client.query(
        `UPDATE clearance_templates
            SET code = $2, name = $3, academic_period_id = $4, is_active = $5
          WHERE id = $1
          RETURNING id, code, name, academic_period_id, is_active`,
        [
          id,
          code ?? before.code,
          name ?? before.name,
          academicPeriodId ?? before.academic_period_id,
          isActive ?? before.is_active
        ]
      );
      const after = { ...upd.rows[0], id: Number(upd.rows[0].id), academic_period_id: Number(upd.rows[0].academic_period_id) };
      const action = isActive === false && before.is_active === true &&
        code === undefined && name === undefined && academicPeriodId === undefined
        ? 'DEACTIVATE' : 'UPDATE';
      await recordAudit(client, { actorUserId, action, entityType: 'clearance_template', entityId: id, before, after });
      return after;
    });
  },
  async deactivate(pool, actorUserId, idParam) {
    return this.update(pool, actorUserId, idParam, { isActive: false });
  }
};

// --- Template Requirements ---

export const templateRequirementsService = {
  async list(pool, templateIdParam = null) {
    const templateId = templateIdParam !== null && templateIdParam !== undefined && templateIdParam !== ''
      ? reqId(templateIdParam, 'templateId')
      : null;
    const res = await pool.query(
      `SELECT tr.id, tr.template_id, ct.code AS template_code, ct.name AS template_name,
              tr.requirement_definition_id, rd.code AS requirement_code, rd.name AS requirement_name,
              o.id AS office_id, o.code AS office_code, o.name AS office_name,
              tr.is_mandatory, tr.remark_required_on_reject,
              tr.applicable_program_id, p.code AS applicable_program_code, p.name AS applicable_program_name,
              tr.is_active
         FROM template_requirements tr
         JOIN clearance_templates ct ON ct.id = tr.template_id
         JOIN requirement_definitions rd ON rd.id = tr.requirement_definition_id
         JOIN offices o ON o.id = rd.office_id
         LEFT JOIN programs p ON p.id = tr.applicable_program_id
        WHERE ($1::bigint IS NULL OR tr.template_id = $1)
        ORDER BY ct.code, rd.code`,
      [templateId]
    );
    return res.rows.map((r) => ({
      ...r,
      id: Number(r.id),
      template_id: Number(r.template_id),
      requirement_definition_id: Number(r.requirement_definition_id),
      office_id: Number(r.office_id),
      applicable_program_id: r.applicable_program_id ? Number(r.applicable_program_id) : null
    }));
  },
  async create(pool, actorUserId, body) {
    const templateId = reqId(body?.templateId ?? body?.template_id, 'templateId');
    const requirementDefinitionId = reqId(body?.requirementDefinitionId ?? body?.requirement_definition_id, 'requirementDefinitionId');
    const isMandatory = optBool(body?.isMandatory ?? body?.is_mandatory, 'isMandatory') ?? true;
    const remarkRequiredOnReject = validateRemarkPolicy(
      body?.remarkRequiredOnReject ?? body?.remark_required_on_reject,
      'UNSPECIFIED'
    );
    const applicableProgramId = optId(body?.applicableProgramId ?? body?.applicable_program_id, 'applicableProgramId') ?? null;

    return withTx(pool, async (client) => {
      const res = await client.query(
        `INSERT INTO template_requirements
           (template_id, requirement_definition_id, is_mandatory, remark_required_on_reject, applicable_program_id, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING id, template_id, requirement_definition_id, is_mandatory, remark_required_on_reject, applicable_program_id, is_active`,
        [templateId, requirementDefinitionId, isMandatory, remarkRequiredOnReject, applicableProgramId]
      );
      const row = {
        ...res.rows[0],
        id: Number(res.rows[0].id),
        template_id: Number(res.rows[0].template_id),
        requirement_definition_id: Number(res.rows[0].requirement_definition_id),
        applicable_program_id: res.rows[0].applicable_program_id ? Number(res.rows[0].applicable_program_id) : null
      };
      await recordAudit(client, { actorUserId, action: 'CREATE', entityType: 'template_requirement', entityId: row.id, after: row });
      return row;
    });
  },
  async update(pool, actorUserId, idParam, body) {
    const id = reqId(idParam, 'id');
    const isMandatory = optBool(body?.isMandatory ?? body?.is_mandatory, 'isMandatory');
    const remarkRequiredOnReject = body?.remarkRequiredOnReject !== undefined || body?.remark_required_on_reject !== undefined
      ? validateRemarkPolicy(body?.remarkRequiredOnReject ?? body?.remark_required_on_reject, undefined)
      : undefined;
    const applicableProgramId = body?.applicableProgramId !== undefined || body?.applicable_program_id !== undefined
      ? optId(body?.applicableProgramId ?? body?.applicable_program_id, 'applicableProgramId')
      : undefined;
    const isActive = optBool(body?.isActive ?? body?.is_active, 'isActive');

    return withTx(pool, async (client) => {
      const prev = await client.query(
        `SELECT id, template_id, requirement_definition_id, is_mandatory, remark_required_on_reject, applicable_program_id, is_active
           FROM template_requirements WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (prev.rowCount !== 1) throw new AppError(404, 'NOT_FOUND', 'Template requirement was not found.');
      const before = {
        ...prev.rows[0],
        id: Number(prev.rows[0].id),
        template_id: Number(prev.rows[0].template_id),
        requirement_definition_id: Number(prev.rows[0].requirement_definition_id),
        applicable_program_id: prev.rows[0].applicable_program_id ? Number(prev.rows[0].applicable_program_id) : null
      };
      const upd = await client.query(
        `UPDATE template_requirements
            SET is_mandatory = $2,
                remark_required_on_reject = $3,
                applicable_program_id = $4,
                is_active = $5
          WHERE id = $1
          RETURNING id, template_id, requirement_definition_id, is_mandatory, remark_required_on_reject, applicable_program_id, is_active`,
        [
          id,
          isMandatory ?? before.is_mandatory,
          remarkRequiredOnReject ?? before.remark_required_on_reject,
          applicableProgramId !== undefined ? applicableProgramId : before.applicable_program_id,
          isActive ?? before.is_active
        ]
      );
      const after = {
        ...upd.rows[0],
        id: Number(upd.rows[0].id),
        template_id: Number(upd.rows[0].template_id),
        requirement_definition_id: Number(upd.rows[0].requirement_definition_id),
        applicable_program_id: upd.rows[0].applicable_program_id ? Number(upd.rows[0].applicable_program_id) : null
      };
      const action = isActive === false && before.is_active === true &&
        isMandatory === undefined && remarkRequiredOnReject === undefined && applicableProgramId === undefined
        ? 'DEACTIVATE' : 'UPDATE';
      await recordAudit(client, { actorUserId, action, entityType: 'template_requirement', entityId: id, before, after });
      return after;
    });
  },
  async deactivate(pool, actorUserId, idParam) {
    return this.update(pool, actorUserId, idParam, { isActive: false });
  }
};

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

// --- Instructor Student Assignments (P4 demo-only responsibility model; IR-I03 remains open) ---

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
