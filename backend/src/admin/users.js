import argon2 from 'argon2';
import { AppError } from '../errors.js';
import { reqText, optText, reqId, optId, optBool, recordAudit, withTx, ARGON_OPTIONS, diffFields, safeUserRow } from './helpers.js';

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
