import { AppError } from '../errors.js';
import { reqText, optText, reqId, optId, optBool, recordAudit, withTx, validateRemarkPolicy } from './helpers.js';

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
