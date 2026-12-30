export const MAX_FEEDBACK_LENGTH = 1000;

export type FeedbackResult = { ok: true; value: string | null } | { ok: false; error: string };

/**
 * Check reviewer feedback. One plain-text message; line breaks are kept.
 * An empty message clears the stored feedback (`value: null`).
 */
export function normalizeFeedback(value: unknown): FeedbackResult {
  if (typeof value !== 'string') {
    return { ok: false, error: '"feedback" must be text.' };
  }
  const normalized = value.replace(/\r\n?/g, '\n').trim();
  if (/[\u0000-\u0009\u000b-\u001f\u007f]/.test(normalized)) {
    return { ok: false, error: 'Use plain text only. Remove odd characters.' };
  }
  if (normalized.length > MAX_FEEDBACK_LENGTH) {
    return { ok: false, error: `Keep feedback under ${MAX_FEEDBACK_LENGTH} characters.` };
  }
  return { ok: true, value: normalized ? normalized : null };
}
