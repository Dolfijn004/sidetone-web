import { jsonResponse } from '../../src/lib/apiResponse.js';
import { getSession, type SessionDeps } from '../../src/lib/session.js';

/** Tell the browser who is signed in, or `null` when signed out. */
export async function GET(request: Request, deps: SessionDeps = {}): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Use GET to read the session.' }, { allow: 'GET' });
  }
  const session = getSession(request, deps);
  const user = session
    ? { id: session.uid, login: session.login, avatar: session.avatar }
    : null;
  return jsonResponse(200, { user });
}
