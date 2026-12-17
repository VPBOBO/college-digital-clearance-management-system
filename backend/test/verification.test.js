import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVerificationPayload,
  parseVerificationCode,
  resolvePublicWebOrigin,
  signVerificationCode,
  verifyCodeMatches
} from '../src/verification.js';

test('signVerificationCode produces deterministic CDCMS code and verifies cleanly', () => {
  const record = {
    requestId: 12,
    studentNumber: '2024-00123',
    academicPeriod: '2nd Semester AY 2025-2026'
  };
  const code = signVerificationCode(record);
  assert.match(code, /^CDCMS-12-[A-F0-9]{10}$/);
  assert.equal(verifyCodeMatches(code, record), true);
  assert.equal(verifyCodeMatches(code.toLowerCase(), record), true);
});

test('verifyCodeMatches rejects tampered code or mismatched student data', () => {
  const record = {
    requestId: 7,
    studentNumber: '2024-00456',
    academicPeriod: '1st Semester AY 2025-2026'
  };
  const code = signVerificationCode(record);
  const tampered = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
  assert.equal(verifyCodeMatches(tampered, record), false);
  assert.equal(verifyCodeMatches(code, { ...record, studentNumber: '2024-99999' }), false);
  assert.equal(parseVerificationCode('INVALID-123'), null);
});

test('buildVerificationPayload returns scannable SVG QR markup and verify URL', async () => {
  const payload = await buildVerificationPayload({
    requestId: 1,
    studentNumber: '2024-00123',
    academicPeriod: '2nd Semester AY 2025-2026',
    webOrigin: 'http://192.168.1.25:5173'
  });
  assert.ok(payload.url.startsWith('http://192.168.1.25:5173/?verify=CDCMS-1-'));
  assert.ok(payload.qrSvg.trim().startsWith('<svg'));
  assert.ok(payload.qrSvg.includes('</svg>'));
});

test('resolvePublicWebOrigin preserves .local origin and avoids loopback when ALLOW_LAN=YES', () => {
  const prevLan = process.env.ALLOW_LAN;
  const prevPub = process.env.PUBLIC_WEB_URL;
  delete process.env.PUBLIC_WEB_URL;
  try {
    assert.equal(
      resolvePublicWebOrigin({ headers: { origin: 'http://vpbobo.local:5173' } }),
      'http://vpbobo.local:5173'
    );
    process.env.ALLOW_LAN = 'NO';
    assert.equal(
      resolvePublicWebOrigin({ headers: { origin: 'http://127.0.0.1:5173' } }),
      'http://localhost:5173'
    );
    process.env.ALLOW_LAN = 'YES';
    const resolved = resolvePublicWebOrigin({ headers: { origin: 'http://127.0.0.1:5173' } });
    assert.match(resolved, /^http:\/\/.+:5173$/);
  } finally {
    if (prevLan === undefined) delete process.env.ALLOW_LAN; else process.env.ALLOW_LAN = prevLan;
    if (prevPub === undefined) delete process.env.PUBLIC_WEB_URL; else process.env.PUBLIC_WEB_URL = prevPub;
  }
});
