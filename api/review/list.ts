import { jsonResponse } from '../../src/lib/apiResponse.js';
import { checkReviewKey } from '../../src/lib/reviewAuth.js';
import { resolveThemeStore, type ThemeStoreDeps } from '../../src/lib/themeStore.js';

export type ReviewDeps = ThemeStoreDeps & {
  /** Key override for tests. `undefined` reads process.env.REVIEW_KEY. */
  reviewKey?: string | null;
};

export async function GET(request: Request, deps: ReviewDeps = {}): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Use GET to list submissions.' }, { allow: 'GET' });
  }
  const denied = checkReviewKey(request, deps.reviewKey);
  if (denied) return denied;
  const store = resolveThemeStore(deps);
  if (!store) {
    return jsonResponse(503, { ok: false, error: 'Theme review is not available on this server yet.' });
  }
  try {
    const metas = await store.listMetas();
    return jsonResponse(200, metas);
  } catch (error) {
    console.error(
      '[review/list] storage failed:',
      typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : 'UnknownError',
    );
    return jsonResponse(502, { ok: false, error: 'Submissions could not be loaded right now.' });
  }
}
