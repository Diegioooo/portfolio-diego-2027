import { randomBytes, scryptSync, timingSafeEqual, createHmac } from 'node:crypto';

export const COOKIE = 'diego_admin';
export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
export function verifyPassword(password, hash) {
  const [algorithm, salt, expected] = (hash || '').split(':');
  if (algorithm !== 'scrypt' || !/^[a-f0-9]{32}$/.test(salt || '') || !/^[a-f0-9]{128}$/.test(expected || '')) return false;
  const actual = scryptSync(String(password), salt, 64);
  return timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}
function signature(value, secret) { return createHmac('sha256', secret).update(value).digest('base64url'); }
export function sessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32 || !process.env.ADMIN_PASSWORD_HASH) throw Object.assign(new Error('Accesso amministratore da configurare sul server.'), { status: 503 });
  // Changing the password also revokes existing sessions.
  return secret + process.env.ADMIN_PASSWORD_HASH;
}
export function issueSession(secret, now = Date.now()) {
  const session = { exp: now + 8 * 60 * 60 * 1000, csrf: randomBytes(24).toString('base64url') };
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url');
  return { token: `${payload}.${signature(payload, secret)}`, session };
}
export function readSession(token, secret, now = Date.now()) {
  try {
    const [payload, sig, extra] = String(token || '').split('.');
    const expected = signature(payload, secret);
    if (extra || !sig || sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data.exp > now && data.exp <= now + 8 * 60 * 60 * 1000 && typeof data.csrf === 'string' ? data : null;
  } catch { return null; }
}
export function getSession(req) {
  const cookies = Object.fromEntries((req.headers.cookie || '').split(';').map(x => x.trim().split('=')));
  return readSession(cookies[COOKIE], sessionSecret());
}
export function requireSession(req, csrf = false) {
  const session = getSession(req);
  if (!session) throw Object.assign(new Error('Accedi per continuare.'), { status: 401 });
  if (csrf && req.headers['x-csrf-token'] !== session.csrf) throw Object.assign(new Error('Sessione non valida. Ricarica la pagina.'), { status: 403 });
  return session;
}
export function requireOrigin(req) {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (!origin || new URL(origin).host !== host || !/^https?:\/\//.test(origin)) throw Object.assign(new Error('Richiesta non autorizzata.'), { status: 403 });
}
export function cookie(token = '', local = false) {
  return `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${token ? 28800 : 0}${local ? '' : '; Secure'}`;
}
