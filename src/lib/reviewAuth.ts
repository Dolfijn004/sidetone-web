import { createHash, timingSafeEqual } from 'node:crypto';
import { jsonResponse } from './apiResponse.js';

const REVIEW_KEY_HEADER = 'x-review-key';
const REVIEW_KEY_ENV = 'REVIEW_KEY';

/** Constant-time compare of the provided key and the expected key. */
export function keysMatch(provided: string, expected: string): boolean {
  const providedHash = createHash('sha256').update(provided, 'utf8').digest();
  const expectedHash = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(providedHash, expectedHash);
}

/**
 * Check the review key. Returns `null` when the request may continue, or the
 * error response to send (503 when REVIEW_KEY is not set, 401 otherwise).
 */
export function checkReviewKey(request: Request, keyOverride?: string | null): Response | null {
  const expected = keyOverride !== undefined ? keyOverride : process.env[REVIEW_KEY_ENV];
  if (!expected) {
    return jsonResponse(503, {
      ok: false,
      error: 'Theme review is not set up on this server yet.',
    });
  }
  const provided = request.headers.get(REVIEW_KEY_HEADER);
  if (provided === null || !keysMatch(provided, expected)) {
    return jsonResponse(401, {
      ok: false,
      error: 'A valid review key is required.',
    });
  }
  return null;
}
