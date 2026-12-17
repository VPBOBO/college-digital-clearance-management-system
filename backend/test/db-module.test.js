import test from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { DEFAULT_SCHEMA_PATH } from '../src/db/schema-runner.js';
import { withTransaction, checkDatabaseConnection } from '../src/db/transaction.js';

test('DEFAULT_SCHEMA_PATH points to the bundled schema.sql file', async () => {
  assert.match(DEFAULT_SCHEMA_PATH, /src[\\/]db[\\/]schema\.sql$/);
  await access(DEFAULT_SCHEMA_PATH);
});

test('withTransaction commits and releases the client on success', async () => {
  const calls = [];
  let released = false;
  const fakeClient = {
    async query(sql) { calls.push(sql); return { rows: [] }; },
    release() { released = true; }
  };
  const fakePool = {
    async connect() { return fakeClient; }
  };

  const result = await withTransaction(fakePool, async (client) => {
    await client.query('SELECT 42');
    return 'done';
  });

  assert.equal(result, 'done');
  assert.deepEqual(calls, ['BEGIN', 'SELECT 42', 'COMMIT']);
  assert.equal(released, true);
});

test('withTransaction rolls back and releases the client on error', async () => {
  const calls = [];
  let released = false;
  const fakeClient = {
    async query(sql) { calls.push(sql); return { rows: [] }; },
    release() { released = true; }
  };
  const fakePool = {
    async connect() { return fakeClient; }
  };

  await assert.rejects(
    () => withTransaction(fakePool, async () => { throw new Error('boom'); }),
    /boom/
  );
  assert.deepEqual(calls, ['BEGIN', 'ROLLBACK']);
  assert.equal(released, true);
});

test('checkDatabaseConnection returns true when SELECT 1 succeeds', async () => {
  const fakePool = { async query() { return { rows: [{ ok: 1 }] }; } };
  assert.equal(await checkDatabaseConnection(fakePool), true);
});
