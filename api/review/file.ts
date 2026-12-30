import { jsonResponse } from '../../src/lib/apiResponse.js';
import { checkReviewKey } from '../../src/lib/reviewAuth.js';
import { themeFileResponse } from '../../src/lib/themeDownload.js';
import { isSubmissionId, resolveThemeStore } from '../../src/lib/themeStore.js';
import type { ReviewDeps } from './list.js';

/**
 * Reviewer download of one submission file, at any status.
 * Needs `x-review-key`, because a plain browser link cannot send the header.
 * The public file route (`/api/themes/<id>/file`) keeps its own rules.
 */
export async function GET(request: Request, deps: ReviewDeps = {}): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Use GET to download a submission file.' }, { allow: 'GET' });
  }
  const denied = checkReviewKey(request, deps.reviewKey);
  if (denied) return denied;

  const id = new URL(request.url).searchParams.get('id');
  if (!isSubmissionId(id)) {
    return jsonResponse(400, { ok: false, error: '"id" must be a submission id.' });
  }
  const store = resolveThemeStore(deps);
  if (!store) {
    return jsonResponse(503, { ok: false, error: 'Theme review is not available on this server yet.' });
  }
  try {
    const meta = await store.readMeta(id);
    if (!meta) {
      return jsonResponse(404, { ok: false, error: 'Submission not found.' });
    }
    const file = await store.readFile(meta);
    if (!file) {
      return jsonResponse(404, { ok: false, error: 'Theme file not found.' });
    }
    return themeFileResponse(file, meta.themeName);
  } catch (error) {
    console.error(
      '[review/file] storage failed:',
      typeof error === 'object' && error !== null && 'name' in error
        ? String((error as { name: unknown }).name)
        : 'UnknownError',
    );
    return jsonResponse(502, { ok: false, error: 'The file could not be downloaded right now.' });
  }
}
