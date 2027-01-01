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

type AccountSession = NonNullable<ReturnType<typeof getSession>>;

function authorizeAccountRequest(
  request: Request,
  deps: AccountUpdateDeps,
  messages: { unset: string; signIn: string; origin: string },
): { ok: true; session: AccountSession } | { ok: false; response: Response } {
  if (!resolveSessionSecret(deps)) {
    return { ok: false, response: jsonResponse(503, { ok: false, error: messages.unset }) };
  }
  const session = getSession(request, deps);
  if (!session) {
    return { ok: false, response: jsonResponse(401, { ok: false, error: messages.signIn }) };
  }
  const baseUrl = resolveAuthBaseUrl(request, deps.baseUrl);
  if (!baseUrl) {
    return { ok: false, response: jsonResponse(503, { ok: false, error: messages.unset }) };
  }
  if (!hasSameOrigin(request, baseUrl)) {
    return { ok: false, response: jsonResponse(403, { ok: false, error: messages.origin }) };
  }
  return { ok: true, session };
}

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

function deleteMethodNotAllowed(): Response {
  return jsonResponse(405, { ok: false, error: 'Use DELETE to withdraw a submission.' }, { allow: 'DELETE' });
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

function withdrawApprovedError(): Response {
  return jsonResponse(409, {
    ok: false,
    error: 'This theme is already approved and is public. It cannot be withdrawn.',
  });
}

function withdrawNotPendingError(): Response {
  return jsonResponse(409, {
    ok: false,
    error: 'Only pending submissions can be withdrawn.',
  });
}

function withdrawStorageError(): Response {
  return jsonResponse(502, {
    ok: false,
    error: 'The submission could not be withdrawn right now. Try again in a moment.',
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

  const auth = authorizeAccountRequest(request, deps, {
    unset: 'Uploads are not set up on this server yet. Nothing was sent.',
    signIn: 'Sign in with GitHub to update a theme.',
    origin: 'Update must come from this site.',
  });
  if (!auth.ok) return auth.response;
  const { session } = auth;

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

/**
 * Withdraw (delete) an owned submission while it is still pending.
 * Removes the meta and theme file from the store, which frees the pending quota.
 */
export async function handleWithdraw(
  request: Request,
  deps: AccountUpdateDeps = {},
): Promise<Response> {
  if (request.method !== 'DELETE') return deleteMethodNotAllowed();

  const auth = authorizeAccountRequest(request, deps, {
    unset: 'Uploads are not set up on this server yet. Nothing was changed.',
    signIn: 'Sign in with GitHub to withdraw a theme.',
    origin: 'Withdraw must come from this site.',
  });
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const id = idFromRequest(request);
  if (!isSubmissionId(id)) return notFound();

  const store = resolveThemeStore(deps);
  if (!store) {
    return jsonResponse(503, {
      ok: false,
      error: 'Uploads are not set up on this server yet. Nothing was changed.',
    });
  }

  let existing: StoredThemeMeta | null;
  try {
    existing = await readMetaSafe(store, id);
  } catch (error) {
    console.error('[account/withdraw] read failed:', storageErrorMessage(error));
    return withdrawStorageError();
  }
  // Another account, an unknown id and an old unowned record all get the same 404.
  if (!existing || existing.owner?.id !== session.uid) return notFound();
  if (existing.status === 'approved') return withdrawApprovedError();
  if (existing.status !== 'pending') return withdrawNotPendingError();

  // Read the meta again right before deleting to narrow the window for a
  // reviewer approval. The read and the delete are not atomic, so an approval
  // that lands in between can still be removed.
  let latest: StoredThemeMeta | null;
  try {
    latest = await readMetaSafe(store, id);
  } catch (error) {
    console.error('[account/withdraw] fresh read failed:', storageErrorMessage(error));
    return withdrawStorageError();
  }
  if (!latest || latest.owner?.id !== session.uid) return notFound();
  if (latest.status === 'approved') return withdrawApprovedError();
  if (latest.status !== 'pending') return withdrawNotPendingError();

  try {
    await store.deleteSubmission(latest.id, latest.filePath);
    return jsonResponse(200, { ok: true, id: latest.id });
  } catch (error) {
    console.error('[account/withdraw] storage failed:', storageErrorMessage(error));
    return withdrawStorageError();
  }
}

export async function DELETE(request: Request, deps: AccountUpdateDeps = {}): Promise<Response> {
  return handleWithdraw(request, deps);
}
