import { jsonResponse } from '../../src/lib/apiResponse.js';
import { toAccountSubmission } from '../../src/lib/accountResponse.js';
import { getSession, resolveSessionSecret, type SessionDeps } from '../../src/lib/session.js';
import { resolveThemeStore, type ThemeStoreDeps } from '../../src/lib/themeStore.js';

export type AccountDeps = ThemeStoreDeps & SessionDeps;

/** List the signed-in user's own submissions, newest first, without file bodies. */
export async function GET(request: Request, deps: AccountDeps = {}): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Use GET to list your submissions.' }, { allow: 'GET' });
  }
  if (!resolveSessionSecret(deps)) {
    return jsonResponse(503, { ok: false, error: 'Sign in is not set up on this server yet.' });
  }
  const session = getSession(request, deps);
  if (!session) {
    return jsonResponse(401, { ok: false, error: 'Sign in with GitHub to see your submissions.' });
  }
  const store = resolveThemeStore(deps);
  if (!store) {
    return jsonResponse(503, { ok: false, error: 'Your submissions are not available on this server yet.' });
  }
  try {
    const metas = await store.listMetas();
    const mine = metas.filter((meta) => meta.owner?.id === session.uid).map(toAccountSubmission);
    return jsonResponse(200, mine);
  } catch (error) {
    console.error(
      '[account/submissions] storage failed:',
      typeof error === 'object' && error !== null && 'name' in error
        ? String((error as { name: unknown }).name)
        : 'UnknownError',
    );
    return jsonResponse(502, { ok: false, error: 'Your submissions could not be loaded right now.' });
  }
}
