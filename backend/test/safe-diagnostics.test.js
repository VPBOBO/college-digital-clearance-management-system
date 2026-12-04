import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeDatabaseError } from '../src/safe-diagnostics.js';

describe('Safe Diagnostics and Error Sanitization Unit Tests', () => {
  test('handles null and undefined safely', () => {
    assert.deepEqual(sanitizeDatabaseError(null), {
      code: 'UNKNOWN_ERROR',
      message: 'An unknown error occurred.'
    });
    assert.deepEqual(sanitizeDatabaseError(undefined), {
      code: 'UNKNOWN_ERROR',
      message: 'An unknown error occurred.'
    });
  });

  test('preserves only an exact allowlisted schema diagnostic', () => {
    const err = new Error('Diagnostic error: table clearance_requests, row_id 42, unresolved source: academic_period_id\nCONTEXT: PL/pgSQL function inline_code_block line 100');
    err.code = 'P0001';
    const sanitized = sanitizeDatabaseError(err);
    assert.equal(sanitized.code, 'SCHEMA_DIAGNOSTIC_FAILURE');
    assert.equal(sanitized.message, 'Diagnostic error: table clearance_requests, row_id 42, unresolved source: academic_period_id');

    const applicabilityError = new Error(
      'Diagnostic error: table clearance_requirement_records, row_id 8, partial snapshot: applicability columns are populated while sentinel is NULL'
    );
    applicabilityError.code = 'P0001';
    const applicability = sanitizeDatabaseError(applicabilityError);
    assert.equal(applicability.code, 'SCHEMA_DIAGNOSTIC_FAILURE');
    const sanitizedAgain = sanitizeDatabaseError(Object.assign(new Error(applicability.message), { code: applicability.code }));
    assert.deepEqual(sanitizedAgain, applicability);
    assert.deepEqual(sanitizeDatabaseError(new Error(applicability.message)), {
      code: 'DATABASE_ERROR', message: 'A database operation failed.'
    });
  });

  test('rejects forged controlled-diagnostic prefixes and sensitive appended content', () => {
    const marker = 'SENSITIVE_MARKER_DO_NOT_DISCLOSE';
    const forgedMessages = [
      `Diagnostic error: table clearance_requests, row_id 42, ${marker}`,
      `Diagnostic error: table clearance_requests, row_id 42, unresolved source: ${marker}`,
      `Diagnostic error: constraint user_accounts_${marker} exists with mismatched definition`,
      `Diagnostic error: table clearance_requests, row_id 42, unresolved source: academic_period_id ${marker}`
    ];

    for (const message of forgedMessages) {
      const forgedError = new Error(message);
      forgedError.code = 'P0001';
      const sanitized = sanitizeDatabaseError(forgedError);
      assert.deepEqual(sanitized, {
        code: 'DATABASE_ERROR',
        message: 'A database operation failed.'
      });
      assert.equal(JSON.stringify(sanitized).includes(marker), false);
    }

    const multilineMarkerError = new Error(
      `Diagnostic error: table clearance_requests, row_id 42, unresolved source: academic_period_id\nCONTEXT: ${marker}`
    );
    multilineMarkerError.code = 'P0001';
    const multilineSanitized = sanitizeDatabaseError(multilineMarkerError);
    assert.equal(multilineSanitized.message.includes(marker), false);
  });

  test('sanitizes unique constraint violations and strips sensitive markers and driver fields', () => {
    const err = new Error('duplicate key value violates unique constraint "user_accounts_username_key"');
    err.code = '23505';
    err.detail = 'Key (username)=(SECRET_SSN_12345) already exists.';
    err.hint = 'Check conflicting username SECRET_SSN_12345.';
    err.where = 'PL/pgSQL function inline_code_block line 3 (SECRET_SSN_12345)';
    const sanitized = sanitizeDatabaseError(err);
    assert.equal(sanitized.code, 'UNIQUE_VIOLATION');
    assert.equal(sanitized.message, 'A unique constraint was violated.');
    assert.deepEqual(Object.keys(sanitized).sort(), ['code', 'message']);
    assert.ok(!JSON.stringify(sanitized).includes('SECRET_SSN_12345'));

    // The production callers sanitize schema-runner errors a second time.
    assert.deepEqual(sanitizeDatabaseError(Object.assign(new Error(sanitized.message), { code: sanitized.code })), sanitized);
  });

  test('sanitizes foreign key, check, and not-null violations', () => {
    const fkErr = { code: '23503', detail: 'Key (profile_id)=(SECRET) is not present.' };
    assert.equal(sanitizeDatabaseError(fkErr).code, 'FOREIGN_KEY_VIOLATION');

    const checkErr = { code: '23514', detail: 'Failing row contains (SECRET).' };
    assert.equal(sanitizeDatabaseError(checkErr).code, 'CHECK_VIOLATION');

    const notNullErr = { code: '23502', column: 'secret_col' };
    assert.equal(sanitizeDatabaseError(notNullErr).code, 'NOT_NULL_VIOLATION');
  });

  test('sanitizes connection errors and redacts host/port/credentials', () => {
    const connErr = new Error('connect ECONNREFUSED 127.0.0.1:5432');
    connErr.code = 'ECONNREFUSED';
    const sanitized = sanitizeDatabaseError(connErr);
    assert.equal(sanitized.code, 'CONNECTION_FAILED');
    assert.equal(sanitized.message, 'Database connection failed.');
    assert.ok(!JSON.stringify(sanitized).includes('127.0.0.1'));
    assert.ok(!JSON.stringify(sanitized).includes('5432'));
  });
});
