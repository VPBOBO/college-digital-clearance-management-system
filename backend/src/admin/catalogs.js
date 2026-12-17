import { AppError } from '../errors.js';
import { reqText, optText, reqId, optId, optBool, recordAudit, withTx, ARGON_OPTIONS, VALID_REMARK_POLICIES } from './helpers.js';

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
