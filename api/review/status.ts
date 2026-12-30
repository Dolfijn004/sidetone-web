import { jsonResponse } from '../../src/lib/apiResponse.js';
import { checkReviewKey } from '../../src/lib/reviewAuth.js';
import { normalizeFeedback } from '../../src/lib/reviewFeedback.js';
import {
  isSubmissionId,
  resolveThemeStore,
  type StoredThemeMeta,
  type ThemeStatus,
} from '../../src/lib/themeStore.js';
import type { ReviewDeps } from './list.js';

const STATUSES: readonly ThemeStatus[] = ['pending', 'approved', 'rejected'];

export type ReviewStatusDeps = ReviewDeps & {
  now?: () => Date;
};

export async function POST(request: Request, deps: ReviewStatusDeps = {}): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Use POST to change a status.' }, { allow: 'POST' });
  }
  const denied = checkReviewKey(request, deps.reviewKey);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { ok: false, error: 'Send JSON with "id" and "status".' });
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return jsonResponse(400, { ok: false, error: 'Send JSON with "id" and "status".' });
  }
  const { id, status } = body as { id?: unknown; status?: unknown };
  if (!isSubmissionId(id)) {
    return jsonResponse(400, { ok: false, error: '"id" must be a submission id.' });
  }
  if (typeof status !== 'string' || !STATUSES.includes(status as ThemeStatus)) {
    return jsonResponse(400, { ok: false, error: '"status" must be pending, approved or rejected.' });
  }

  // Feedback is optional in the body. Omitted keeps the stored feedback.
  // An empty string removes it. Any other value must be valid plain text.
  const hasFeedback = Object.prototype.hasOwnProperty.call(body, 'feedback');
  let nextFeedback: string | null = null;
  if (hasFeedback) {
    const result = normalizeFeedback((body as { feedback?: unknown }).feedback);
    if (!result.ok) {
      return jsonResponse(400, { ok: false, error: result.error, fields: { feedback: result.error } });
    }
    nextFeedback = result.value;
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
    const updated: StoredThemeMeta = { ...meta, status: status as ThemeStatus };
    if (hasFeedback) {
      if (nextFeedback === null) {
        delete updated.feedback;
        delete updated.feedbackAt;
      } else {
        updated.feedback = nextFeedback;
        updated.feedbackAt = (deps.now ?? (() => new Date()))().toISOString();
      }
    }
    await store.writeMeta(updated);
    return jsonResponse(200, updated);
  } catch (error) {
    console.error(
      '[review/status] storage failed:',
      typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : 'UnknownError',
    );
    return jsonResponse(502, { ok: false, error: 'The status could not be changed right now.' });
  }
}
