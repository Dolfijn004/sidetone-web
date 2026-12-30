import { randomBytes } from 'node:crypto';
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
};

function readSetting(override: string | null | undefined, envName: string): string | null {
  const value = override !== undefined ? override : process.env[envName];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Public origin of the site, from AUTH_BASE_URL or the request URL. */
export function resolvePublicOrigin(request: Request, baseUrlOverride?: string | null): string | null {
  const override = baseUrlOverride !== undefined ? baseUrlOverride : process.env.AUTH_BASE_URL;
  const raw = typeof override === 'string' && override.trim() ? override.trim() : request.url;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

/** Resolve the OAuth settings. Returns `null` when sign-in is not set up on this server. */
export function resolveAuthConfig(request: Request, deps: GithubAuthDeps = {}): AuthConfig | null {
  const clientId = readSetting(deps.clientId, 'GITHUB_CLIENT_ID');
  const clientSecret = readSetting(deps.clientSecret, 'GITHUB_CLIENT_SECRET');
  const sessionSecret = readSetting(deps.sessionSecret, 'SESSION_SECRET');
  if (!clientId || !clientSecret || !sessionSecret) return null;
  const baseUrl = resolvePublicOrigin(request, deps.baseUrl);
  if (!baseUrl) return null;
  return { clientId, clientSecret, sessionSecret, baseUrl };
}

export function callbackUrl(config: Pick<AuthConfig, 'baseUrl'>): string {
  return `${config.baseUrl}/api/auth/callback`;
}

/** New random OAuth state value. */
export function newState(): string {
  return randomBytes(24).toString('base64url');
}

/** Only same-site absolute paths may be used as a return target after sign-in. */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string') return '/';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_RETURN_TO_LENGTH) return '/';
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  if (trimmed.includes('\\')) return '/';
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return '/';
  return trimmed;
}

export type StateCookie = { state: string; returnTo: string };

/** The state cookie holds the random state plus the safe return path, separated by a dot. */
export function encodeStateCookie(state: string, returnTo: string): string {
  return `${state}.${Buffer.from(returnTo, 'utf8').toString('base64url')}`;
}

export function decodeStateCookie(value: string | null | undefined): StateCookie | null {
  if (!value) return null;
  const parts = value.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const returnTo = Buffer.from(parts[1], 'base64url').toString('utf8');
    return { state: parts[0], returnTo };
  } catch {
    return null;
  }
}

export function stateCookieHeader(state: string, returnTo: string): string {
  const value = encodeStateCookie(state, returnTo);
  return `${STATE_COOKIE}=${value}; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=${STATE_TTL_SECONDS}`;
}

export function clearStateCookieHeader(): string {
  return clearCookieHeader(STATE_COOKIE, '/api/auth');
}

/** State from the cookie and state from the callback URL must match. */
export function stateMatches(cookieValue: string | null | undefined, queryState: string | null): boolean {
  if (!cookieValue || !queryState) return false;
  const parsed = decodeStateCookie(cookieValue);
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
