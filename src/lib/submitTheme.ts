import { parseAccountSubmissions, type AccountSubmission } from './account';
import type { ThemeTag } from '../data/themes';

export type ThemeSubmission = {
  themeName: string;
  maker: string;
  description?: string;
  tags: ThemeTag[];
  fileName: string;
  /** Original file text, kept so storage can store the file as sent. */
  rawText: string;
};

export type SubmitResult = {
  ok: true;
};

export type SubmitTheme = (submission: ThemeSubmission) => Promise<SubmitResult>;

/** A failed submit or update, with the HTTP status so the form can spot an expired session. */
export class SubmitRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'SubmitRequestError';
    this.status = status;
  }
}

const UNREACHABLE_MESSAGE =
  'The upload server could not be reached. Check your connection and try again.';
const OFFLINE_MESSAGE =
  'The upload endpoint is not available here. On local dev, uploads need BLOB_READ_WRITE_TOKEN and a server that serves /api/submit and /api/account/submissions.';
const GENERIC_MESSAGE = 'The theme could not be sent. Try again in a moment.';

function errorFromBody(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const error = (data as { error?: unknown }).error;
  if (typeof error === 'string' && error.trim()) return error.trim().slice(0, 300);
  return null;
}

function buildThemeForm(submission: ThemeSubmission): FormData {
  const body = new FormData();
  body.set('themeName', submission.themeName);
  body.set('maker', submission.maker);
  if (submission.description) body.set('description', submission.description);
  for (const tag of submission.tags) body.append('tags', tag);
  body.set('file', new File([submission.rawText], submission.fileName, { type: 'application/json' }));
  return body;
}

/** Send one theme form to the submit or update endpoint and validate the JSON reply. */
async function sendThemeForm(
  url: string,
  method: 'POST' | 'PUT',
  submission: ThemeSubmission,
): Promise<{ response: Response; data: unknown }> {
  let response: Response;
  try {
    response = await fetch(url, { method, body: buildThemeForm(submission) });
  } catch {
    throw new SubmitRequestError(UNREACHABLE_MESSAGE, 0);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new SubmitRequestError(
      response.status === 404 || response.ok ? OFFLINE_MESSAGE : GENERIC_MESSAGE,
      response.status,
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new SubmitRequestError(GENERIC_MESSAGE, response.status);
  }

  if (!response.ok) {
    throw new SubmitRequestError(errorFromBody(data) ?? GENERIC_MESSAGE, response.status);
  }
  if (typeof data !== 'object' || data === null || (data as { ok?: unknown }).ok !== true) {
    throw new SubmitRequestError(GENERIC_MESSAGE, response.status);
  }
  return { response, data };
}

/**
 * Send one theme submission to `/api/submit`. The endpoint stores the file and
 * its details privately in Vercel Blob and returns `{ ok: true }` on success.
 * Any rejection throws an Error with a readable message for the form.
 */
export const submitTheme: SubmitTheme = async (submission) => {
  await sendThemeForm('/api/submit', 'POST', submission);
  return { ok: true };
};

/**
 * Replace the file and details of an owned submission in place.
 * Resolves with the updated submission from `PUT /api/account/submissions/<id>`.
 */
export async function updateSubmission(
  id: string,
  submission: ThemeSubmission,
): Promise<AccountSubmission> {
  const { response, data } = await sendThemeForm(
    `/api/account/submissions/${encodeURIComponent(id)}`,
    'PUT',
    submission,
  );
  const raw = (data as { submission?: unknown }).submission;
  const parsed = parseAccountSubmissions([raw]);
  if (parsed.length !== 1) throw new SubmitRequestError(GENERIC_MESSAGE, response.status);
  return parsed[0];
}
