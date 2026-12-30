import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/** Signed session cookie. Holds who is signed in; never holds the GitHub token. */
export const SESSION_COOKIE = 'st_session';
/** Short-lived cookie that ties the OAuth state to the browser that started sign-in. */
export const STATE_COOKIE = 'st_oauth_state';
/** 30 days, in seconds. */
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export type SessionUser = {
  /** GitHub numeric id, stored as a string. This is the identity key. */
  uid: string;
  login: string;
  avatar: string;
};

export type SessionPayload = SessionUser & {
  v: 1;
  iat: number;
  exp: number;
};

export type SessionDeps = {
  /** Secret override for tests. `undefined` reads process.env.SESSION_SECRET. */
  sessionSecret?: string | null;
  now?: () => Date;
};

export function resolveSessionSecret(deps: SessionDeps = {}): string | null {
  const value = deps.sessionSecret !== undefined ? deps.sessionSecret : process.env.SESSION_SECRET;
  return typeof value === 'string' && value.trim() ? value : null;
}

/** Constant-time compare of two strings, so a wrong cookie or state cannot be guessed byte by byte. */
export function constantTimeEqual(a: string, b: string): boolean {
  const aHash = createHash('sha256').update(a, 'utf8').digest();
  const bHash = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(aHash, bHash);
}

export function parseCookies(header: string | null | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (!name) continue;
    let value = part.slice(index + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    cookies.set(name, value);
  }
  return cookies;
}

function signature(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data, 'utf8').digest('base64url');
}

/** Build a signed session token: base64url(payload) + '.' + base64url(HMAC-SHA256). */
export function createSessionToken(
  user: SessionUser,
  secret: string,
  nowMs: number = Date.now(),
  ttlSeconds: number = SESSION_TTL_SECONDS,
): string {
  const iat = Math.floor(nowMs / 1000);
  const payload: SessionPayload = {
    v: 1,
    uid: user.uid,
    login: user.login,
    avatar: user.avatar,
    iat,
    exp: iat + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${body}.${signature(body, secret)}`;
}

/** Return the payload only when the signature, shape and expiry are all valid. */
export function verifySessionToken(
  token: string | null | undefined,
  secret: string | null | undefined,
  nowMs: number = Date.now(),
): SessionPayload | null {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [body, provided] = parts;
  if (!constantTimeEqual(provided, signature(body, secret))) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  if (data.v !== 1) return null;
  if (typeof data.uid !== 'string' || !/^\d+$/.test(data.uid)) return null;
  if (typeof data.login !== 'string' || !data.login.trim()) return null;
  if (typeof data.avatar !== 'string') return null;
  if (typeof data.iat !== 'number' || !Number.isFinite(data.iat)) return null;
  if (typeof data.exp !== 'number' || !Number.isFinite(data.exp)) return null;
  const nowSeconds = Math.floor(nowMs / 1000);
  if (data.exp <= nowSeconds) return null;
  return {
    v: 1,
    uid: data.uid,
    login: data.login,
    avatar: data.avatar,
    iat: data.iat,
    exp: data.exp,
  };
}

/** Read and verify the session cookie from a request. Returns `null` when signed out or invalid. */
export function getSession(request: Request, deps: SessionDeps = {}): SessionPayload | null {
  const secret = resolveSessionSecret(deps);
  if (!secret) return null;
  const token = parseCookies(request.headers.get('cookie')).get(SESSION_COOKIE);
  if (!token) return null;
  const now = (deps.now ?? (() => new Date()))().getTime();
  return verifySessionToken(token, secret, now);
}

/** Add the `Secure` flag only when the site base URL is https. */
export function sessionCookieHeader(
  user: SessionUser,
  secret: string,
  nowMs: number = Date.now(),
  secure: boolean = true,
): string {
  const token = createSessionToken(user, secret, nowMs);
  const secureFlag = secure ? ' Secure;' : '';
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly;${secureFlag} SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearCookieHeader(name: string, path = '/', secure: boolean = true): string {
  const secureFlag = secure ? ' Secure;' : '';
  return `${name}=; Path=${path}; HttpOnly;${secureFlag} SameSite=Lax; Max-Age=0`;
}
