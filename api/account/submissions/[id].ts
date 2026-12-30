import { jsonResponse, storageErrorMessage } from '../../../src/lib/apiResponse.js';
import { toAccountSubmission } from '../../../src/lib/accountResponse.js';
import { hasSameOrigin, resolveAuthBaseUrl } from '../../../src/lib/githubAuth.js';
import { getSession, resolveSessionSecret, type SessionDeps } from '../../../src/lib/session.js';
import { readSubmissionForm, submissionHeadersError } from '../../../src/lib/submissionRequest.js';
import {
  isSubmissionId,
  resolveThemeStore,
  type StoredThemeMeta,
  type ThemeStore,
  type ThemeStoreDeps,
} from '../../../src/lib/themeStore.js';

export type AccountUpdateDeps = ThemeStoreDeps & SessionDeps & {
  /** AUTH_BASE_URL override for tests. */
  baseUrl?: string | null;
};

function idFromRequest(request: Request): string {
  try {
    const parts = new URL(request.url).pathname.split('/').filter(Boolean);
    // /api/account/submissions/<id>
    if (parts.length === 4 && parts[0] === 'api' && parts[1] === 'account' && parts[2] === 'submissions') {
      return decodeURIComponent(parts[3] ?? '');
    }
  } catch {
    return '';
  }
  return '';
}

function methodNotAllowed(): Response {
  return jsonResponse(405, { ok: false, error: 'Use PUT to update a submission.' }, { allow: 'PUT' });
}

function notFound(): Response {
  return jsonResponse(404, { ok: false, error: 'Submission not found.' });
}

function approvedError(): Response {
  return jsonResponse(409, {
    ok: false,
    error: 'This theme is already approved and cannot be changed. Send a new theme instead.',
  });
}

function changedError(): Response {
  return jsonResponse(409, {
    ok: false,
    error: 'This submission changed while you were sending. Reload the page and try again.',
  });
}

function storageError(): Response {
  return jsonResponse(502, {
    ok: false,
    error: 'The theme could not be stored right now. Try again in a moment.',
  });
}

function readMetaSafe(store: ThemeStore, id: string): Promise<StoredThemeMeta | null> {
  return store.readMeta(id);
}

/**
 * Replace the file and details of an owned submission in place.
 * Allowed while the submission is pending or rejected; approved is refused.
 * The same validation as /api/submit is used, and the owner and maker come
 * from the signed session. Replacing does not count against the submit quota.
 */
export async function handleUpdate(request: Request, deps: AccountUpdateDeps = {}): Promise<Response> {
  if (request.method !== 'PUT') return methodNotAllowed();

  if (!resolveSessionSecret(deps)) {
    return jsonResponse(503, {
      ok: false,
      error: 'Uploads are not set up on this server yet. Nothing was sent.',
    });
  }
  const session = getSession(request, deps);
  if (!session) {
    return jsonResponse(401, { ok: false, error: 'Sign in with GitHub to update a theme.' });
  }
  const baseUrl = resolveAuthBaseUrl(request, deps.baseUrl);
  if (!baseUrl) {
    return jsonResponse(503, {
      ok: false,
      error: 'Uploads are not set up on this server yet. Nothing was sent.',
    });
  }
  if (!hasSameOrigin(request, baseUrl)) {
    return jsonResponse(403, { ok: false, error: 'Update must come from this site.' });
  }

  const id = idFromRequest(request);
  if (!isSubmissionId(id)) return notFound();

  const store = resolveThemeStore(deps);
  if (!store) {
    return jsonResponse(503, {
      ok: false,
      error: 'Uploads are not set up on this server yet. Nothing was sent.',
    });
  }

  let existing: StoredThemeMeta | null;
  try {
    existing = await readMetaSafe(store, id);
  } catch (error) {
    console.error('[account/update] read failed:', storageErrorMessage(error));
    return storageError();
  }
  // Another account, an unknown id and an old unowned record all get the same 404.
  if (!existing || existing.owner?.id !== session.uid) return notFound();
  if (existing.status === 'approved') return approvedError();

  // The maker stays as the stored snapshot. A maker field in the form is ignored.
  const makerSnapshot = existing.maker.trim() ? existing.maker : session.login;
  const headerError = submissionHeadersError(request);
  if (headerError) return headerError;

  const parsedForm = await readSubmissionForm(request, makerSnapshot);
  if (!parsedForm.ok) return parsedForm.response;
  const { submission } = parsedForm;

  // Read the meta again after the body was parsed, so a reviewer approval or
  // feedback change in that window is not overwritten. Two writes that race
  // after this check can still overwrite each other; the last writer wins.
  let latest: StoredThemeMeta | null;
  try {
    latest = await readMetaSafe(store, id);
  } catch (error) {
    console.error('[account/update] fresh read failed:', storageErrorMessage(error));
    return storageError();
  }
  if (!latest || latest.owner?.id !== session.uid) return notFound();
  if (latest.status === 'approved') return approvedError();
  if (latest.feedback !== existing.feedback || latest.feedbackAt !== existing.feedbackAt) {
    return changedError();
  }

  // Keep id, uploadedAt, owner, kind, maker snapshot, feedback and feedbackAt.
  const updated: StoredThemeMeta = {
    ...latest,
    status: 'pending',
    maker: makerSnapshot,
    kind: latest.kind ?? 'theme',
    themeName: submission.themeName,
    tags: submission.tags,
    fileName: submission.fileName,
    fileSize: submission.fileSize,
    theme: submission.theme,
  };
  if (submission.description) updated.description = submission.description;
  else delete updated.description;

  try {
    const saved = await store.replaceSubmission(latest, updated, submission.rawText);
    return jsonResponse(200, { ok: true, submission: toAccountSubmission(saved) });
  } catch (error) {
    console.error('[account/update] storage failed:', storageErrorMessage(error));
    return storageError();
  }
}

export async function PUT(request: Request, deps: AccountUpdateDeps = {}): Promise<Response> {
  return handleUpdate(request, deps);
}
