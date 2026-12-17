import test from 'node:test';
import assert from 'node:assert/strict';
import * as adminService from '../src/admin-service.js';
import { reqText, reqId, diffFields, mapPgError, validateRemarkPolicy, withTx } from '../src/admin/helpers.js';

test('admin-service re-exports all 24 modular admin services and functions', () => {
  assert.equal(Object.keys(adminService).length, 24);
  assert.equal(typeof adminService.listUsers, 'function');
  assert.equal(typeof adminService.programsService.list, 'function');
  assert.equal(typeof adminService.bulkAssignClearance, 'function');
});

test('admin helpers validate input, diff fields, and normalize remark policies', () => {
  assert.equal(reqText('  BSIT  ', 'code'), 'BSIT');
  assert.throws(() => reqText('   ', 'code'), /VALIDATION_ERROR|between 1/);
  assert.equal(reqId('42', 'id'), 42);
  assert.throws(() => reqId(-1, 'id'), /positive integer/);
  assert.deepEqual(diffFields({ a: 1, b: 'x' }, { a: 1, b: 'y', c: true }), ['b', 'c']);
  assert.equal(validateRemarkPolicy('optional', 'UNSPECIFIED'), 'OPTIONAL');
  assert.throws(() => validateRemarkPolicy('INVALID', 'OPTIONAL'), /UNSPECIFIED/);
});

test('mapPgError and withTx map PostgreSQL codes to AppError', async () => {
  assert.equal(mapPgError({ code: '23505' }).statusCode, 409);
  assert.equal(mapPgError({ code: '23503' }).statusCode, 400);
  const fakePool = {
    async connect() {
      return { async query() { return { rows: [] }; }, release() {} };
    }
  };
  await assert.rejects(
    () => withTx(fakePool, async () => { throw { code: '23505' }; }),
    (err) => err.statusCode === 409 && err.code === 'DUPLICATE_RECORD'
  );
});
