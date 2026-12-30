import { jsonResponse } from '../../src/lib/apiResponse.js';
import { resolveAuthBaseUrl } from '../../src/lib/githubAuth.js';
import { getSession, type SessionDeps } from '../../src/lib/session.js';

export type MeDeps = SessionDeps & { baseUrl?: string | null };

/** Tell the browser who is signed in, or `null` when signed out. */
export async function GET(request: Request, deps: MeDeps = {}): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Use GET to read the session.' }, { allow: 'GET' });
  }
  if (!resolveAuthBaseUrl(request, deps.baseUrl)) {
    return jsonResponse(503, { ok: false, error: 'Sign-in is not set up on this server yet.' });
  }
  const session = getSession(request, deps);
  const user = session
    ? { id: session.uid, login: session.login, avatar: session.avatar }
    : null;
  return jsonResponse(200, { user });
}
