import { api } from './api.js';

const VERIFY_CODE_RE = /\bCDCMS-(\d+)-([A-F0-9]{10})\b/i;

export function extractVerifyCode(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  try {
    if (/^https?:\/\//i.test(text)) {
      const url = new URL(text);
      const param = url.searchParams.get('verify');
      if (param) {
        const m = param.match(VERIFY_CODE_RE);
        if (m) return `CDCMS-${m[1]}-${m[2].toUpperCase()}`;
      }
    }
  } catch {
    // Fall through to raw regex extraction
  }
  const match = text.match(VERIFY_CODE_RE);
  if (!match) return null;
  return `CDCMS-${match[1]}-${match[2].toUpperCase()}`;
}

export async function resolveStudentFromQr(rawCode) {
  const code = extractVerifyCode(rawCode);
  if (!code) return null;
  return api(`/api/verify/${encodeURIComponent(code)}`);
}
