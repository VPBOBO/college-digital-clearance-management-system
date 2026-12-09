import { pool } from './db.js';
import { assertLocalDatabaseTarget } from './db-safety.js';
import { applySchemaTransactional } from './schema-runner.js';
import { sanitizeDatabaseError } from './safe-diagnostics.js';

let stage = 'database safety check';
try {
  assertLocalDatabaseTarget(process.env.DATABASE_URL, {
    requiredSuffix: '_dev', confirmationName: 'ALLOW_DEV_MIGRATIONS', confirmationValue: 'YES'
  });
  stage = 'apply development schema';
  await applySchemaTransactional(pool);
  console.log('Local development database schema applied successfully.');
} catch (error) {
  const sanitized = sanitizeDatabaseError(error);
  console.error(`Database schema application failed during ${stage}: ${sanitized.code}: ${sanitized.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
