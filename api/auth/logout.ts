import { jsonResponse } from '../../src/lib/apiResponse.js';
import {
  hasSameOrigin,
  resolveAuthBaseUrl,
  usesSecureCookies,
  type GithubAuthDeps,
} from '../../src/lib/githubAuth.js';
import { SESSION_COOKIE, clearCookieHeader } from '../../src/lib/session.js';

/** Clear the session cookie. Same-origin POST only. */
export async function POST(request: Request, deps: GithubAuthDeps = {}): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Use POST to sign out.' }, { allow: 'POST' });
  }
  const baseUrl = resolveAuthBaseUrl(request, deps.baseUrl);
  if (!baseUrl) {
    return jsonResponse(503, { ok: false, error: 'Sign-out is not set up on this server yet.' });
  }
  if (!hasSameOrigin(request, baseUrl)) {
    return jsonResponse(403, { ok: false, error: 'Sign out must come from this site.' });
  }
  return jsonResponse(
    200,
    { ok: true },
    { 'set-cookie': clearCookieHeader(SESSION_COOKIE, '/', usesSecureCookies(baseUrl)) },
  );
}
