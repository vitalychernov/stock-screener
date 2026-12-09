import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';

// Password: APP_PASSWORD_HASH ("scrypt$<salt hex>$<hash hex>", see README) is preferred over plain APP_PASSWORD.
// Neither set = auth disabled (local dev).
const PASSWORD_HASH = process.env.APP_PASSWORD_HASH || '';
const PASSWORD      = process.env.APP_PASSWORD || '';
export const authEnabled = !!(PASSWORD_HASH || PASSWORD);

// Without AUTH_SECRET a random one is used, so every restart logs everyone out
const SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
if (authEnabled && !process.env.AUTH_SECRET) {
  console.warn('[auth] AUTH_SECRET is not set — sessions will not survive a restart');
}

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const MAX_FAILED_LOGINS = 5;
const LOGIN_WINDOW_MS   = 15 * 60 * 1000;

// In memory: a restart forgets revoked tokens and failed attempts
const revoked = new Map<string, number>();                               // token id -> expiry
const failedLogins = new Map<string, { count: number; since: number }>(); // ip -> attempts

const b64url = (buf: Buffer | string) => Buffer.from(buf).toString('base64url');
const sign = (data: string) => b64url(crypto.createHmac('sha256', SECRET).update(data).digest());

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function checkPassword(input: string): boolean {
  if (PASSWORD_HASH) {
    const [scheme, salt, hash] = PASSWORD_HASH.split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const actual = crypto.scryptSync(input, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }
  return safeEqual(input, PASSWORD);
}

export function issueToken(): string {
  const payload = b64url(JSON.stringify({ jti: crypto.randomBytes(16).toString('hex'), exp: Date.now() + TOKEN_TTL_MS }));
  return `${payload}.${sign(payload)}`;
}

function verifyToken(token: string): { jti: string; exp: number } | null {
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !safeEqual(sig, sign(payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    if (typeof data.exp !== 'number' || data.exp < Date.now() || revoked.has(data.jti)) return null;
    return data;
  } catch {
    return null;
  }
}

export function revokeToken(jti: string, exp: number): void {
  const now = Date.now();
  for (const [id, until] of revoked) if (until < now) revoked.delete(id);
  revoked.set(jti, exp);
}

// Returns seconds to wait if the IP is locked out, otherwise 0
export function loginLockout(ip: string): number {
  const entry = failedLogins.get(ip);
  if (!entry) return 0;
  const elapsed = Date.now() - entry.since;
  if (elapsed > LOGIN_WINDOW_MS) {
    failedLogins.delete(ip);
    return 0;
  }
  return entry.count >= MAX_FAILED_LOGINS ? Math.ceil((LOGIN_WINDOW_MS - elapsed) / 1000) : 0;
}

export function recordLogin(ip: string, ok: boolean): void {
  if (ok) {
    failedLogins.delete(ip);
    return;
  }
  const entry = failedLogins.get(ip);
  if (!entry || Date.now() - entry.since > LOGIN_WINDOW_MS) failedLogins.set(ip, { count: 1, since: Date.now() });
  else entry.count += 1;
}

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  // Read-only access is public; anything that changes state or spends API quota needs the password
  if (!authEnabled || req.method === 'GET') return next();

  const header = req.headers['authorization'] ?? '';
  const session = header.startsWith('Bearer ') ? verifyToken(header.slice(7)) : null;

  if (!session) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  res.locals.session = session;
  next();
}
