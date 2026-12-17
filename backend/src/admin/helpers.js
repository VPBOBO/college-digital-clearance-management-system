import { AppError } from '../errors.js';
import { withTransaction } from '../db/transaction.js';

export const ARGON_OPTIONS = Object.freeze({ type: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const VALID_REMARK_POLICIES = new Set(['UNSPECIFIED', 'OPTIONAL', 'REQUIRED']);

export function reqText(value, field, maxLen = 200) {
  if (typeof value !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be a non-empty string.`);
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be between 1 and ${maxLen} characters.`);
  }
  return trimmed;
}

export function optText(value, field, maxLen = 2000) {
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

export function reqId(value, field) {
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be a positive integer.`);
  }
  return num;
}

export function optId(value, field) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return reqId(value, field);
}

export function optBool(value, field) {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} must be a boolean.`);
  }
  return value;
}

export function diffFields(before, after) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const changed = [];
  for (const key of keys) {
    if (JSON.stringify(before?.[key] ?? null) !== JSON.stringify(after?.[key] ?? null)) {
      changed.push(key);
    }
  }
  return changed.sort();
}

export async function recordAudit(client, { actorUserId, action, entityType, entityId, outcomeId = null, before = null, after = null, changedFields = null }) {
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

export function mapPgError(error) {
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


export async function withTx(pool, fn) {
  try { return await withTransaction(pool, fn); }
  catch (error) { throw mapPgError(error); }
}

export function safeUserRow(row, roles = []) {
  return { id: Number(row.id), username: row.username, display_name: row.display_name, is_active: row.is_active, created_at: row.created_at, roles };
}

export function validateRemarkPolicy(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const normalized = String(value).trim().toUpperCase();
  if (!VALID_REMARK_POLICIES.has(normalized)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'remark_required_on_reject must be UNSPECIFIED, OPTIONAL, or REQUIRED.');
  }
  return normalized;
}
