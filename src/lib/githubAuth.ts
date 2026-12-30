import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
  STATE_COOKIE,
  clearCookieHeader,
  constantTimeEqual,
  type SessionDeps,
  type SessionUser,
} from './session.js';

/** Lifetime of the OAuth state cookie and its encoded return path. */
export const STATE_TTL_SECONDS = 600;
const MAX_RETURN_TO_LENGTH = 300;

export type GithubAuthDeps = SessionDeps & {
  /** Overrides for tests. `undefined` reads process.env. */
  clientId?: string | null;
  clientSecret?: string | null;
  baseUrl?: string | null;
  fetch?: typeof fetch;
};

export type AuthConfig = {
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
  baseUrl: string;
  /** `Secure` is set on cookies only when the base URL is https. */
  secureCookies: boolean;
};

function readSetting(override: string | null | undefined, envName: string): string | null {
  const value = override !== undefined ? override : process.env[envName];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isLocalHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
}

/**
 * Public origin of the site. AUTH_BASE_URL is required and is never replaced by the
 * request Host. Only when AUTH_BASE_URL is missing may a localhost request use its
 * own origin, so local development works. An invalid AUTH_BASE_URL returns null.
 */
export function resolveAuthBaseUrl(request: Request, baseUrlOverride?: string | null): string | null {
  const override = baseUrlOverride !== undefined ? baseUrlOverride : process.env.AUTH_BASE_URL;
  if (typeof override === 'string' && override.trim()) {
    try {
      const url = new URL(override.trim());
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
      if (url.username || url.password || url.search || url.hash) return null;
      if (url.pathname !== '/' && url.pathname !== '') return null;
      return url.origin;
    } catch {
      return null;
    }
  }
  try {
    const requestUrl = new URL(request.url);
    if (requestUrl.protocol !== 'https:' && requestUrl.protocol !== 'http:') return null;
    if (!isLocalHostname(requestUrl.hostname)) return null;
    return requestUrl.origin;
  } catch {
    return null;
  }
}

export function usesSecureCookies(baseUrl: string): boolean {
  return baseUrl.startsWith('https://');
}

/** Resolve the OAuth settings. Returns `null` when sign-in is not set up on this server. */
export function resolveAuthConfig(request: Request, deps: GithubAuthDeps = {}): AuthConfig | null {
  const clientId = readSetting(deps.clientId, 'GITHUB_CLIENT_ID');
  const clientSecret = readSetting(deps.clientSecret, 'GITHUB_CLIENT_SECRET');
  const sessionSecret = readSetting(deps.sessionSecret, 'SESSION_SECRET');
  if (!clientId || !clientSecret || !sessionSecret) return null;
  const baseUrl = resolveAuthBaseUrl(request, deps.baseUrl);
  if (!baseUrl) return null;
  return { clientId, clientSecret, sessionSecret, baseUrl, secureCookies: usesSecureCookies(baseUrl) };
}

export function callbackUrl(config: Pick<AuthConfig, 'baseUrl'>): string {
  return `${config.baseUrl}/api/auth/callback`;
}

/** Same-origin check for POST routes. A missing or wrong Origin is refused. */
export function hasSameOrigin(request: Request, baseUrl: string): boolean {
  const origin = request.headers.get('origin');
  return typeof origin === 'string' && origin === baseUrl;
}

/** New random OAuth state value. */
export function newState(): string {
  return randomBytes(24).toString('base64url');
}

/** PKCE code verifier: 43 base64url characters (32 random bytes). */
export function newCodeVerifier(): string {
  return randomBytes(32).toString('base64url');
}

/** PKCE S256 challenge for a code verifier. */
export function codeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier, 'utf8').digest('base64url');
}

/**
 * Only same-site paths may be used as a return target after sign-in.
 * Parsed against AUTH_BASE_URL; backslashes, control characters and
 * protocol-relative or percent-encoded tricks fall back to `/`.
 */
export function safeReturnTo(value: unknown, baseUrl: string): string {
  const fallback = '/';
  if (typeof value !== 'string') return fallback;
  if (!value || value.length > MAX_RETURN_TO_LENGTH) return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return fallback;
  }
  if (!decoded.startsWith('/') || decoded.startsWith('//')) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(decoded)) return fallback;
  try {
    const base = new URL(baseUrl);
    const parsed = new URL(value, base);
    const parsedDecoded = new URL(decoded, base);
    if (parsed.origin !== base.origin || parsedDecoded.origin !== base.origin) return fallback;
    // `/..//evil.com` normalises to a protocol-relative path (`//evil.com`). Refuse that too.
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) return fallback;
    if (!parsedDecoded.pathname.startsWith('/') || parsedDecoded.pathname.startsWith('//')) return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export type StateCookie = { state: string; returnTo: string; codeVerifier: string };

function signStatePayload(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload, 'utf8').digest('base64url');
}

/**
 * The state cookie is signed with SESSION_SECRET and holds the random state,
 * the safe return path and the PKCE code verifier, separated by dots.
 */
export function encodeStateCookie(
  state: string,
  returnTo: string,
  codeVerifier: string,
  secret: string,
): string {
  const payload = `${state}.${Buffer.from(returnTo, 'utf8').toString('base64url')}.${codeVerifier}`;
  return `${payload}.${signStatePayload(payload, secret)}`;
}

export function decodeStateCookie(value: string | null | undefined, secret: string | null | undefined): StateCookie | null {
  if (!value || !secret) return null;
  const parts = value.split('.');
  if (parts.length !== 4 || parts.some((part) => !part)) return null;
  const [state, returnToEncoded, codeVerifier, mac] = parts;
  const payload = `${state}.${returnToEncoded}.${codeVerifier}`;
  if (!constantTimeEqual(mac, signStatePayload(payload, secret))) return null;
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(codeVerifier)) return null;
  let returnTo: string;
  try {
    returnTo = Buffer.from(returnToEncoded, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  return { state, returnTo, codeVerifier };
}

export function stateCookieHeader(
  state: string,
  returnTo: string,
  codeVerifier: string,
  secret: string,
  secure: boolean,
): string {
  const value = encodeStateCookie(state, returnTo, codeVerifier, secret);
  const secureFlag = secure ? ' Secure;' : '';
  return `${STATE_COOKIE}=${value}; Path=/api/auth; HttpOnly;${secureFlag} SameSite=Lax; Max-Age=${STATE_TTL_SECONDS}`;
}

export function clearStateCookieHeader(secure: boolean): string {
  return clearCookieHeader(STATE_COOKIE, '/api/auth', secure);
}

/** State from the cookie and state from the callback URL must match. */
export function stateMatches(
  cookieValue: string | null | undefined,
  queryState: string | null,
  secret: string | null | undefined,
): boolean {
  if (!cookieValue || !queryState) return false;
  const parsed = decodeStateCookie(cookieValue, secret);
  if (!parsed) return false;
  return constantTimeEqual(parsed.state, queryState);
}

/** Pick the identity fields we need from the GitHub `/user` reply. */
export function parseGithubUser(data: unknown): SessionUser | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const raw = data as Record<string, unknown>;
  if (typeof raw.id !== 'number' || !Number.isInteger(raw.id) || raw.id <= 0) return null;
  if (typeof raw.login !== 'string') return null;
  const login = raw.login.trim();
  if (!login || login.length > 100) return null;
  const avatar = typeof raw.avatar_url === 'string' ? raw.avatar_url.trim() : '';
  if (avatar && !/^https?:\/\//i.test(avatar)) return null;
  return { uid: String(raw.id), login, avatar };
}

/** Small HTML page for a failed sign-in, since the browser lands here directly. */
export function signInErrorPage(status: number, title: string, message: string): Response {
  const body = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Sidetone Themes</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0d12;color:#e9edf6;font-family:Inter,system-ui,sans-serif">
<main style="max-width:440px;padding:32px;text-align:center">
<h1 style="font-size:24px;margin:0 0 12px">${title}</h1>
<p style="margin:0 0 20px;color:#8d97ab;line-height:1.6">${message}</p>
<a href="/" style="color:#b3a5ff">Back to themes</a>
</main>
</body>
</html>`;
  return new Response(body, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
