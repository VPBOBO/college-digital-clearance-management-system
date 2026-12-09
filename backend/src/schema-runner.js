import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { sanitizeDatabaseError } from './safe-diagnostics.js';

const here = dirname(fileURLToPath(import.meta.url));
const DEFAULT_SCHEMA_PATH = join(here, 'schema.sql');

/**
 * Execute a schema file or SQL string in a single transaction on a dedicated client.
 * Guarantees BEGIN, full execution, COMMIT on success, ROLLBACK on failure, and client release.
 * Sanitizes errors so no raw connection strings, credentials, or driver internals leak.
 */
export async function applySchemaTransactional(poolOrClient, sqlOrPath = DEFAULT_SCHEMA_PATH) {
  let sql = sqlOrPath;
  if (!sql.includes('CREATE TABLE') && !sql.includes('DO $$')) {
    sql = await readFile(sqlOrPath, 'utf8');
  }

  const isPool = typeof poolOrClient.totalCount === 'number' || typeof poolOrClient.idleCount === 'number';
  let client = null;

  try {
    // Include Pool connection acquisition in the sanitizing boundary as well.
    // A failed connect() must not expose raw driver host/port/credential details.
    client = isPool ? await poolOrClient.connect() : poolOrClient;
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    return { success: true };
  } catch (rawError) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Preserve the primary error
      }
    }
    const sanitized = sanitizeDatabaseError(rawError);
    const err = new Error(sanitized.message);
    err.code = sanitized.code;
    throw err;
  } finally {
    if (isPool && client) {
      client.release();
    }
  }
}
