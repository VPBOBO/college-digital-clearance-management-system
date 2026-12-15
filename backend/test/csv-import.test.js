import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCsvReport, parseCsvMatrix, parseStudentRosterCsv } from '../src/csv-import.js';

test('parseCsvMatrix handles UTF-8 BOM, quoted commas, escaped quotes, and CRLF', () => {
  const input = '\uFEFFusername,student_number,full_name,program_code\r\njdoe,2026-0001,"Doe, ""Johnny"" Jr.",BSIT\r\n\r\nasmith,2026-0002,Alice Smith,BSCS\n';
  const matrix = parseCsvMatrix(input);
  assert.equal(matrix.length, 3);
  assert.deepEqual(matrix[1], ['jdoe', '2026-0001', 'Doe, "Johnny" Jr.', 'BSIT']);
  assert.deepEqual(matrix[2], ['asmith', '2026-0002', 'Alice Smith', 'BSCS']);
});

test('parseStudentRosterCsv maps flexible header aliases and optional fields', () => {
  const csv = 'User Name,Student ID,Name,Program,Year,Contact,Classification\nstu.maria,2026-101,Maria Santos,BSIT,3rd Year,0917-555-0101,REG';
  const rows = parseStudentRosterCsv(csv);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    rowNumber: 2, username: 'stu.maria', studentNumber: '2026-101', fullName: 'Maria Santos',
    programCode: 'BSIT', password: '', classificationCode: 'REG', yearLevel: '3rd Year', contactNumber: '0917-555-0101'
  });
});

test('parseStudentRosterCsv rejects missing required headers or unterminated quotes', () => {
  assert.throws(() => parseStudentRosterCsv('username,full_name\njdoe,John Doe'), (e) => e.code === 'CSV_MISSING_HEADERS');
  assert.throws(() => parseStudentRosterCsv('username,student_number,full_name,program_code\njdoe,1,"Broken,BSIT'), (e) => e.code === 'CSV_PARSE_ERROR');
});

test('formatCsvReport quotes commas/newlines and neutralizes spreadsheet formula injection', () => {
  const csv = formatCsvReport(
    ['Student ID', 'Name', 'Notes'],
    [
      ['2026-001', 'Reyes, Ana', '=HYPERLINK("http://evil")'],
      ['2026-002', 'Ben Cruz', '+SUM(1,2)']
    ]
  );
  assert.ok(csv.startsWith('\uFEFFStudent ID,Name,Notes\r\n'));
  assert.ok(csv.includes('2026-001,"Reyes, Ana","\'=HYPERLINK(""http://evil"")"'));
  assert.ok(csv.includes('2026-002,Ben Cruz,"\'+SUM(1,2)"'));
});
