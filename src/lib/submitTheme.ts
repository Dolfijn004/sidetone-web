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

/** A failed submit, with the HTTP status so the form can spot an expired session. */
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
  'The upload endpoint is not available here. On local dev, uploads need BLOB_READ_WRITE_TOKEN and a server that serves /api/submit.';
const GENERIC_MESSAGE = 'The theme could not be sent. Try again in a moment.';

function errorFromBody(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const error = (data as { error?: unknown }).error;
  if (typeof error === 'string' && error.trim()) return error.trim().slice(0, 300);
  return null;
}

/**
 * Send one theme submission to `/api/submit`. The endpoint stores the file and
 * its details privately in Vercel Blob and returns `{ ok: true }` on success.
 * Any rejection throws an Error with a readable message for the form.
 */
export const submitTheme: SubmitTheme = async (submission) => {
  const body = new FormData();
  body.set('themeName', submission.themeName);
  body.set('maker', submission.maker);
  if (submission.description) body.set('description', submission.description);
  for (const tag of submission.tags) body.append('tags', tag);
  body.set('file', new File([submission.rawText], submission.fileName, { type: 'application/json' }));

  let response: Response;
  try {
    response = await fetch('/api/submit', { method: 'POST', body });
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
  return { ok: true };
};
