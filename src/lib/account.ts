import { SUBMIT_TAGS, type ThemeTag } from '../data/themes';
import type { AccountSubmission, SubmissionStatus } from './accountTypes';

export type { AccountSubmission, SubmissionStatus } from './accountTypes';

const STATUSES: readonly SubmissionStatus[] = ['pending', 'approved', 'rejected'];
const TAG_SET = new Set<string>(SUBMIT_TAGS);

/** Tabs on the Submissions page. The API status for "Needs changes" stays `rejected`. */
export const SUBMISSION_TABS: readonly { status: SubmissionStatus; label: string }[] = [
  { status: 'pending', label: 'Pending' },
  { status: 'approved', label: 'Approved' },
  { status: 'rejected', label: 'Needs changes' },
];

export function submissionCounts(items: readonly AccountSubmission[]): Record<SubmissionStatus, number> {
  const counts: Record<SubmissionStatus, number> = { pending: 0, approved: 0, rejected: 0 };
  for (const item of items) counts[item.status] += 1;
  return counts;
}

/** Default tab: Pending, or the first non-empty tab in tab order when Pending is empty. */
export function defaultSubmissionTab(items: readonly AccountSubmission[]): SubmissionStatus {
  const counts = submissionCounts(items);
  if (counts.pending > 0) return 'pending';
  if (counts.approved > 0) return 'approved';
  if (counts.rejected > 0) return 'rejected';
  return 'pending';
}

/** Replace one item after a successful in-place update, keeping the list order. */
export function replaceAccountSubmission(
  items: readonly AccountSubmission[],
  updated: AccountSubmission,
): AccountSubmission[] {
  return items.map((item) => (item.id === updated.id ? updated : item));
}

/** Remove one withdrawn item from the list. */
export function removeAccountSubmission(
  items: readonly AccountSubmission[],
  id: string,
): AccountSubmission[] {
  return items.filter((item) => item.id !== id);
}

export class AccountApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'AccountApiError';
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A same-site absolute path. Rejects protocol-relative and backslash tricks. */
function isSitePath(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\');
}

/** Accept only well-formed own-submission records from the API reply. */
export function parseAccountSubmissions(data: unknown): AccountSubmission[] {
  if (!Array.isArray(data)) return [];
  const items: AccountSubmission[] = [];
  for (const entry of data) {
    if (!isRecord(entry)) continue;
    const { id, themeName, status, uploadedAt, downloadUrl } = entry;
    if (
      typeof id !== 'string' ||
      !id ||
      typeof themeName !== 'string' ||
      !themeName ||
      typeof status !== 'string' ||
      !STATUSES.includes(status as SubmissionStatus) ||
      typeof uploadedAt !== 'string' ||
      typeof downloadUrl !== 'string' ||
      !isSitePath(downloadUrl)
    ) {
      continue;
    }
    const tags = Array.isArray(entry.tags)
      ? entry.tags.filter((tag): tag is ThemeTag => typeof tag === 'string' && TAG_SET.has(tag))
      : [];
    items.push({
      id,
      kind: entry.kind === 'extension' ? 'extension' : 'theme',
      themeName,
      status: status as SubmissionStatus,
      uploadedAt,
      tags,
      ...(typeof entry.description === 'string' && entry.description ? { description: entry.description } : {}),
      ...(typeof entry.fileName === 'string' && entry.fileName ? { fileName: entry.fileName } : {}),
      ...(typeof entry.fileSize === 'number' && Number.isFinite(entry.fileSize)
        ? { fileSize: entry.fileSize }
        : {}),
      ...(typeof entry.feedback === 'string' && entry.feedback ? { feedback: entry.feedback } : {}),
      ...(typeof entry.feedbackAt === 'string' && entry.feedbackAt
        ? { feedbackAt: entry.feedbackAt }
        : {}),
      downloadUrl,
      ...(isSitePath(entry.galleryUrl) ? { galleryUrl: entry.galleryUrl } : {}),
    });
  }
  return items;
}

const UNREACHABLE_MESSAGE =
  'The server could not be reached. Check your connection and try again.';

async function readAccountJson(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) return null;
  return response.json().catch(() => null);
}

function accountErrorMessage(data: unknown, fallback: string): string {
  return isRecord(data) && typeof data.error === 'string' && data.error.trim()
    ? data.error.trim().slice(0, 300)
    : fallback;
}

/** Load the signed-in user's own submissions. Throws `AccountApiError` with a readable message. */
export async function fetchAccountSubmissions(
  fetcher: typeof fetch = fetch,
): Promise<AccountSubmission[]> {
  let response: Response;
  try {
    response = await fetcher('/api/account/submissions', {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
  } catch {
    throw new AccountApiError(0, UNREACHABLE_MESSAGE);
  }
  const data = await readAccountJson(response);
  if (!response.ok) {
    throw new AccountApiError(response.status, accountErrorMessage(data, 'Your submissions could not be loaded.'));
  }
  if (!Array.isArray(data)) {
    throw new AccountApiError(502, 'The submissions reply was not a list.');
  }
  return parseAccountSubmissions(data);
}

/**
 * Withdraw (delete) one own pending submission. Throws `AccountApiError` with
 * a readable message when the server refuses or cannot be reached.
 */
export async function withdrawSubmission(id: string, fetcher: typeof fetch = fetch): Promise<void> {
  let response: Response;
  try {
    response = await fetcher(`/api/account/submissions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { accept: 'application/json' },
    });
  } catch {
    throw new AccountApiError(0, UNREACHABLE_MESSAGE);
  }
  const data = await readAccountJson(response);
  if (!response.ok) {
    throw new AccountApiError(response.status, accountErrorMessage(data, 'The submission could not be withdrawn.'));
  }
  if (!isRecord(data) || data.ok !== true) {
    throw new AccountApiError(502, 'The submissions reply was not valid.');
  }
}

/** Redirect a signed-out visitor only on first load, never right after an in-tab sign-out. */
export function shouldRedirectToSignIn(
  loading: boolean,
  user: unknown,
  wasSignedIn: boolean,
): boolean {
  return !loading && !user && !wasSignedIn;
}

/** "30 Dec 2026" in UTC, or the raw value when it is not a date. */
export function formatSubmissionDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** Whole kilobytes, at least 1, matching the submit form. */
export function formatFileSize(bytes: number | undefined): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return null;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
