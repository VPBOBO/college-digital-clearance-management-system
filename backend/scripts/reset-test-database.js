import dotenv from 'dotenv';
import { assertLocalDatabaseTarget } from '../src/db-safety.js';
import { applySchemaTransactional } from '../src/schema-runner.js';
import { sanitizeDatabaseError } from '../src/safe-diagnostics.js';

dotenv.config();

if (!process.env.TEST_DATABASE_URL) {
  console.error('TEST_DATABASE_URL is required.');
  process.exit(1);
}
try {
  assertLocalDatabaseTarget(process.env.TEST_DATABASE_URL, {
    requiredSuffix: '_test', confirmationName: 'ALLOW_TEST_DATABASE_RESET', confirmationValue: 'YES'
  });
} catch (error) {
  console.error(`Refusing test database reset: ${error.message}`);
  process.exit(1);
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const { pool } = await import('../src/db.js');

try {
  const current = await pool.query('SELECT current_database() AS name');
  const databaseName = current.rows[0].name;
  if (!databaseName.endsWith('_test')) throw new Error('Database name did not pass the _test guard.');
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await applySchemaTransactional(pool);
  console.log(`Dedicated test database schema reset successfully: ${databaseName}`);
} catch (error) {
  const sanitized = sanitizeDatabaseError(error);
  console.error(`Test database reset failed: ${sanitized.code}: ${sanitized.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
