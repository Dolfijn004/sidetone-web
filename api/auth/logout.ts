import { jsonResponse } from '../../src/lib/apiResponse.js';
import { resolvePublicOrigin, type GithubAuthDeps } from '../../src/lib/githubAuth.js';
import { SESSION_COOKIE, clearCookieHeader } from '../../src/lib/session.js';

/** Clear the session cookie. Same-origin POST only. */
export async function POST(request: Request, deps: GithubAuthDeps = {}): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Use POST to sign out.' }, { allow: 'POST' });
  }
  const origin = request.headers.get('origin');
  if (origin) {
    const expectedOrigin = resolvePublicOrigin(request, deps.baseUrl);
    if (!expectedOrigin || expectedOrigin !== origin) {
      return jsonResponse(403, { ok: false, error: 'Sign out must come from this site.' });
    }
  }
  return jsonResponse(200, { ok: true }, { 'set-cookie': clearCookieHeader(SESSION_COOKIE, '/') });
}
