import { AppError } from './errors.js';

export const MAX_CSV_IMPORT_ROWS = 500;

const HEADER_ALIASES = new Map([
  ['username', 'username'], ['user_name', 'username'], ['user', 'username'],
  ['student_number', 'studentNumber'], ['studentnumber', 'studentNumber'],
  ['student_id', 'studentNumber'], ['studentid', 'studentNumber'], ['id_number', 'studentNumber'],
  ['full_name', 'fullName'], ['fullname', 'fullName'], ['name', 'fullName'], ['student_name', 'fullName'],
  ['program_code', 'programCode'], ['programcode', 'programCode'], ['program', 'programCode'], ['course', 'programCode'],
  ['password', 'password'], ['temp_password', 'password'],
  ['classification_code', 'classificationCode'], ['classificationcode', 'classificationCode'], ['classification', 'classificationCode'],
  ['year_level', 'yearLevel'], ['yearlevel', 'yearLevel'], ['year', 'yearLevel'],
  ['contact_number', 'contactNumber'], ['contactnumber', 'contactNumber'], ['contact', 'contactNumber'], ['phone', 'contactNumber']
]);

const REQUIRED_FIELDS = ['username', 'studentNumber', 'fullName', 'programCode'];

export function parseCsvMatrix(rawText) {
  if (typeof rawText !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', 'csvText must be a string.');
  }
  const text = rawText.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; }
        else inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      if (field.length > 0) throw new AppError(400, 'CSV_PARSE_ERROR', 'Unexpected quote inside unquoted CSV field.');
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field); field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field); rows.push(row); row = []; field = '';
    } else if (ch === '\n') {
      row.push(field); rows.push(row); row = []; field = '';
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new AppError(400, 'CSV_PARSE_ERROR', 'Unterminated quoted field in CSV.');
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((cells) => cells.some((c) => c.trim() !== ''));
}

export function parseStudentRosterCsv(csvText) {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    throw new AppError(400, 'VALIDATION_ERROR', 'CSV must contain a header row and at least one student row.');
  }
  const headerKeys = matrix[0].map((h) => HEADER_ALIASES.get(h.trim().toLowerCase().replace(/[\s-]+/g, '_')) ?? null);
  const present = new Set(headerKeys.filter(Boolean));
  const missing = REQUIRED_FIELDS.filter((f) => !present.has(f));
  if (missing.length > 0) {
    throw new AppError(400, 'CSV_MISSING_HEADERS', `CSV header is missing required column(s): ${missing.join(', ')}.`);
  }
  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_CSV_IMPORT_ROWS) {
    throw new AppError(400, 'CSV_TOO_MANY_ROWS', `CSV exceeds maximum of ${MAX_CSV_IMPORT_ROWS} rows per import.`);
  }
  return dataRows.map((cells, idx) => {
    const rec = { rowNumber: idx + 2, username: '', studentNumber: '', fullName: '', programCode: '', password: '', classificationCode: '', yearLevel: '', contactNumber: '' };
    for (let c = 0; c < headerKeys.length; c += 1) {
      if (headerKeys[c] && cells[c] !== undefined) rec[headerKeys[c]] = cells[c].trim();
    }
    return rec;
  });
}

export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCsvReport(headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
