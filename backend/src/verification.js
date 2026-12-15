import crypto from 'node:crypto';
import QRCode from 'qrcode';

function verificationSecret() {
  return process.env.VERIFICATION_SECRET
    || process.env.SESSION_SECRET
    || 'cdcms-local-demo-verification-secret';
}

function computeTag({ requestId, studentNumber, academicPeriod }) {
  const payload = `${Number(requestId)}|${String(studentNumber ?? '').trim()}|${String(academicPeriod ?? '').trim()}`;
  return crypto
    .createHmac('sha256', verificationSecret())
    .update(payload)
    .digest('hex')
    .slice(0, 10)
    .toUpperCase();
}

export function signVerificationCode({ requestId, studentNumber, academicPeriod }) {
  const id = Number(requestId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error('requestId must be a positive integer');
  }
  const tag = computeTag({ requestId: id, studentNumber, academicPeriod });
  return `CDCMS-${id}-${tag}`;
}

export function parseVerificationCode(rawCode) {
  if (typeof rawCode !== 'string') return null;
  const cleaned = rawCode.trim().toUpperCase();
  const match = /^CDCMS-(\d+)-([A-F0-9]{10})$/.exec(cleaned);
  if (!match) return null;
  const requestId = Number.parseInt(match[1], 10);
  if (!Number.isSafeInteger(requestId) || requestId <= 0) return null;
  return { code: cleaned, requestId, tag: match[2] };
}

export function verifyCodeMatches(rawCode, { requestId, studentNumber, academicPeriod }) {
  const parsed = parseVerificationCode(rawCode);
  if (!parsed || parsed.requestId !== Number(requestId)) return false;
  const expectedTag = computeTag({ requestId, studentNumber, academicPeriod });
  const actualBuf = Buffer.from(parsed.tag, 'utf8');
  const expectedBuf = Buffer.from(expectedTag, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function resolvePublicWebOrigin(req) {
  if (process.env.PUBLIC_WEB_URL) {
    return process.env.PUBLIC_WEB_URL.replace(/\/+$/, '');
  }
  const origin = req?.headers?.origin;
  if (typeof origin === 'string' && /^https?:\/\//i.test(origin)) {
    return origin.replace(/\/+$/, '');
  }
  const host = req?.headers?.host;
  if (typeof host === 'string' && host.trim()) {
    const hostname = host.split(':')[0].trim();
    if (hostname && hostname !== '10.0.2.2' && hostname !== '127.0.0.1' && hostname !== 'localhost') {
      return `http://${hostname}:5173`;
    }
  }
  return 'http://localhost:5173';
}

export async function buildVerificationPayload({ requestId, studentNumber, academicPeriod, webOrigin }) {
  const code = signVerificationCode({ requestId, studentNumber, academicPeriod });
  const base = (webOrigin || 'http://localhost:5173').replace(/\/+$/, '');
  const url = `${base}/?verify=${encodeURIComponent(code)}`;
  const qrSvg = await QRCode.toString(url, {
    type: 'svg',
    margin: 1,
    width: 132,
    errorCorrectionLevel: 'M'
  });
  return { code, url, qrSvg };
}
