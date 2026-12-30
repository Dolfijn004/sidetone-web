import { jsonResponse } from '../../src/lib/apiResponse.js';
import { checkReviewKey } from '../../src/lib/reviewAuth.js';
import { isSubmissionId, resolveThemeStore } from '../../src/lib/themeStore.js';
import type { ReviewDeps } from './list.js';

/** Permanently remove one submission and its file. Reviewer only. */
export async function POST(request: Request, deps: ReviewDeps = {}): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Use POST to delete a submission.' }, { allow: 'POST' });
  }
  const denied = checkReviewKey(request, deps.reviewKey);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { ok: false, error: 'Send JSON with "id".' });
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return jsonResponse(400, { ok: false, error: 'Send JSON with "id".' });
  }
  const { id } = body as { id?: unknown };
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
    await store.deleteSubmission(id, meta.filePath);
    return jsonResponse(200, { ok: true, id });
  } catch (error) {
    console.error(
      '[review/delete] storage failed:',
      typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : 'UnknownError',
    );
    return jsonResponse(502, { ok: false, error: 'The submission could not be deleted right now.' });
  }
}
