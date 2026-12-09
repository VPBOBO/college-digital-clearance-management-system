/**
 * Safe Diagnostics and Error Sanitization for TD-R09.
 * Only fixed, allowlisted diagnostic messages and fixed error classifications
 * may cross the database boundary. Raw driver fields are never copied.
 */

const CONTROLLED_TABLES = new Set([
  'clearance_requests',
  'clearance_requirement_records'
]);

const CONTROLLED_COLUMNS_BY_TABLE = new Map([
  ['clearance_requests', new Set([
    'template_code_snapshot',
    'template_name_snapshot',
    'academic_period_code_snapshot',
    'academic_period_label_snapshot',
    'student_program_id_snapshot',
    'student_program_code_snapshot',
    'student_program_name_snapshot',
    'template_id',
    'academic_period_id',
    'student_profile_id',
    'student_program_id'
  ])],
  ['clearance_requirement_records', new Set([
    'requirement_definition_id',
    'requirement_code_snapshot',
    'requirement_name_snapshot',
    'is_mandatory_snapshot',
    'remark_required_on_reject_snapshot',
    'applicable_program_id_snapshot',
    'applicable_program_code_snapshot',
    'applicable_program_name_snapshot',
    'office_code_snapshot',
    'office_name_snapshot',
    'template_requirement_id',
    'office_id',
    'applicable_program_id',
    'remark_required_on_reject'
  ])]
]);

const CONTROLLED_CONSTRAINTS = new Set([
  'clearance_requests_student_program_id_snapshot_fkey',
  'clearance_requirement_records_requirement_definition_id_fkey',
  'clearance_requirement_records_applicable_prog_snapshot_fkey',
  'clearance_requirement_records_remark_required_on_reject_check',
  'clearance_requirement_records_applicability_snapshot_check',
  'clearance_requirement_records_clearance_request_id_fkey',
  'processing_history_events_requirement_record_id_fkey',
  'processing_history_events_remark_length_check'
]);

const SAFE_CODE_MESSAGES = new Map([
  ['UNIQUE_VIOLATION', 'A unique constraint was violated.'],
  ['FOREIGN_KEY_VIOLATION', 'A foreign key constraint was violated.'],
  ['CHECK_VIOLATION', 'A check constraint was violated.'],
  ['NOT_NULL_VIOLATION', 'A required database value was missing.'],
  ['CONNECTION_FAILED', 'Database connection failed.']
]);

function validateControlledDiagnostic(message) {
  if (typeof message !== 'string') return null;
  // PostgreSQL may append CONTEXT on following lines. Only consider the exact
  // primary-message line; never copy the context or any driver-supplied fields.
  const primaryLine = message.split(/\r?\n/, 1)[0];
  if (!primaryLine || primaryLine.length > 300) return null;
  message = primaryLine;

  let match = message.match(
    /^Diagnostic error: table ([a-z_]+), row_id ([1-9]\d*), (partial snapshot|incomplete snapshot): column ([a-z_]+) (is populated while sentinel is NULL|is NULL)$/
  );
  if (match) {
    const [, tableName, , kind, columnName, condition] = match;
    if (!CONTROLLED_TABLES.has(tableName)) return null;
    if (!CONTROLLED_COLUMNS_BY_TABLE.get(tableName)?.has(columnName)) return null;
    if (kind === 'partial snapshot' && condition !== 'is populated while sentinel is NULL') return null;
    if (kind === 'incomplete snapshot' && condition !== 'is NULL') return null;
    return message;
  }

  match = message.match(
    /^Diagnostic error: table ([a-z_]+), row_id ([1-9]\d*), partial snapshot: applicability columns are populated while sentinel is NULL$/
  );
  if (match && match[1] === 'clearance_requirement_records') return message;

  match = message.match(
    /^Diagnostic error: table ([a-z_]+), row_id ([1-9]\d*), inconsistent applicability snapshot triple$/
  );
  if (match && match[1] === 'clearance_requirement_records') return message;

  match = message.match(
    /^Diagnostic error: table ([a-z_]+), row_id ([1-9]\d*), (unresolved source|invalid policy value): ([a-z_]+)$/
  );
  if (match) {
    const [, tableName, , issue, columnName] = match;
    if (!CONTROLLED_TABLES.has(tableName)) return null;
    if (!CONTROLLED_COLUMNS_BY_TABLE.get(tableName)?.has(columnName)) return null;
    if (issue === 'invalid policy value' && columnName !== 'remark_required_on_reject') return null;
    return message;
  }

  match = message.match(
    /^Diagnostic error: table ([a-z_]+) contains unpopulated (?:required )?snapshot fields after backfill$/
  );
  if (match && CONTROLLED_TABLES.has(match[1])) return message;

  match = message.match(
    /^Diagnostic error: constraint ([a-z_]+) exists with mismatched definition$/
  );
  if (match && CONTROLLED_CONSTRAINTS.has(match[1])) return message;

  return null;
}

/**
 * Converts PostgreSQL/connection errors to safe, fixed-shape output.
 * Re-sanitizing an already sanitized Error is intentionally idempotent.
 */
export function sanitizeDatabaseError(error) {
  if (!error) {
    return { code: 'UNKNOWN_ERROR', message: 'An unknown error occurred.' };
  }

  const rawMessage = typeof error.message === 'string' ? error.message : '';
  const pgCode = typeof error.code === 'string' ? error.code : '';

  // A raw schema diagnostic must come from PostgreSQL's RAISE EXCEPTION code
  // (P0001). Re-sanitized diagnostics carry our own private classification.
  if (pgCode === 'P0001' || pgCode === 'SCHEMA_DIAGNOSTIC_FAILURE') {
    const controlledDiagnostic = validateControlledDiagnostic(rawMessage);
    if (controlledDiagnostic) {
      return { code: 'SCHEMA_DIAGNOSTIC_FAILURE', message: controlledDiagnostic };
    }
    return { code: 'DATABASE_ERROR', message: 'A database operation failed.' };
  }

  // Preserve only known, already-sanitized classifications when called twice.
  if (SAFE_CODE_MESSAGES.has(pgCode)) {
    return { code: pgCode, message: SAFE_CODE_MESSAGES.get(pgCode) };
  }

  // PostgreSQL driver error codes mapping.
  if (pgCode === '23505') {
    return { code: 'UNIQUE_VIOLATION', message: SAFE_CODE_MESSAGES.get('UNIQUE_VIOLATION') };
  }
  if (pgCode === '23503') {
    return { code: 'FOREIGN_KEY_VIOLATION', message: SAFE_CODE_MESSAGES.get('FOREIGN_KEY_VIOLATION') };
  }
  if (pgCode === '23514') {
    return { code: 'CHECK_VIOLATION', message: SAFE_CODE_MESSAGES.get('CHECK_VIOLATION') };
  }
  if (pgCode === '23502') {
    return { code: 'NOT_NULL_VIOLATION', message: SAFE_CODE_MESSAGES.get('NOT_NULL_VIOLATION') };
  }
  if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', '28P01', '28000', '3D000', '08001', '08006'].includes(pgCode)) {
    return { code: 'CONNECTION_FAILED', message: SAFE_CODE_MESSAGES.get('CONNECTION_FAILED') };
  }

  return {
    code: 'DATABASE_ERROR',
    message: 'A database operation failed.'
  };
}
