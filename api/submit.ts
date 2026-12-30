import { jsonResponse, storageErrorMessage } from '../src/lib/apiResponse.js';
import { hasSameOrigin, resolveAuthBaseUrl } from '../src/lib/githubAuth.js';
import { getSession, resolveSessionSecret, type SessionDeps } from '../src/lib/session.js';
import { readSubmissionForm, submissionHeadersError } from '../src/lib/submissionRequest.js';
import {
  resolveThemeStore,
  type StoredThemeMeta,
  type ThemeStoreDeps,
} from '../src/lib/themeStore.js';

export { MAX_REQUEST_BYTES } from '../src/lib/submissionRequest.js';
/** Per-account limits, checked against the stored submissions of that GitHub id. */
export const MAX_PENDING_SUBMISSIONS = 5;
export const MAX_DAILY_SUBMISSIONS = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

type SubmitDependencies = ThemeStoreDeps & SessionDeps & {
  /** AUTH_BASE_URL override for tests. */
  baseUrl?: string | null;
  makeId?: () => string;
};

function methodNotAllowed(): Response {
  return jsonResponse(405, { ok: false, error: 'Use POST to submit a theme.' }, { allow: 'POST' });
}

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function handleSubmit(request: Request, deps: SubmitDependencies = {}): Promise<Response> {
  if (!resolveSessionSecret(deps)) {
    return jsonResponse(503, {
      ok: false,
      error: 'Uploads are not set up on this server yet. Nothing was sent.',
    });
  }
  const session = getSession(request, deps);
  if (!session) {
    return jsonResponse(401, { ok: false, error: 'Sign in with GitHub to submit a theme.' });
  }
  const baseUrl = resolveAuthBaseUrl(request, deps.baseUrl);
  if (!baseUrl) {
    return jsonResponse(503, {
      ok: false,
      error: 'Uploads are not set up on this server yet. Nothing was sent.',
    });
  }
  if (!hasSameOrigin(request, baseUrl)) {
    return jsonResponse(403, { ok: false, error: 'Submit must come from this site.' });
  }

  const headerError = submissionHeadersError(request);
  if (headerError) return headerError;

  const store = resolveThemeStore(deps);
  if (!store) {
    return jsonResponse(503, {
      ok: false,
      error: 'Uploads are not set up on this server yet. Nothing was sent.',
    });
  }
  const now = (deps.now ?? (() => new Date()))();
  try {
    // Quota is best effort: listMetas() and createSubmission() are not one
    // atomic step, so two parallel submits from one account can both pass.
    // The quota is checked here, before the body is read and the file is parsed.
    const metas = await store.listMetas();
    const mine = metas.filter((meta) => meta.owner?.id === session.uid);
    const pending = mine.filter((meta) => meta.status === 'pending').length;
    if (pending >= MAX_PENDING_SUBMISSIONS) {
      return jsonResponse(429, {
        ok: false,
        error: `You already have ${MAX_PENDING_SUBMISSIONS} themes waiting for review. Wait for a review before you send another.`,
      });
    }
    const cutoff = now.getTime() - DAY_MS;
    const recent = mine.filter((meta) => {
      const time = Date.parse(meta.uploadedAt);
      return Number.isFinite(time) && time >= cutoff;
    }).length;
    if (recent >= MAX_DAILY_SUBMISSIONS) {
      return jsonResponse(429, {
        ok: false,
        error: `You can send at most ${MAX_DAILY_SUBMISSIONS} themes in 24 hours. Try again later.`,
      });
    }
  } catch (error) {
    // If the blob list fails, nothing is parsed or stored and the user gets 502.
    console.error('[submit] quota check failed:', storageErrorMessage(error));
    return jsonResponse(502, {
      ok: false,
      error: 'The theme could not be stored right now. Try again in a moment.',
    });
  }

  const parsedForm = await readSubmissionForm(request, session.login);
  if (!parsedForm.ok) return parsedForm.response;
  const { submission } = parsedForm;

  const id = (deps.makeId ?? randomId)();
  const meta: StoredThemeMeta = {
    id,
    status: 'pending',
    uploadedAt: now.toISOString(),
    owner: { provider: 'github', id: session.uid, login: session.login },
    kind: 'theme',
    themeName: submission.themeName,
    // Made by is locked to the GitHub account. A maker field in the form is ignored.
    maker: session.login,
    ...(submission.description ? { description: submission.description } : {}),
    tags: submission.tags,
    fileName: submission.fileName,
    fileSize: submission.fileSize,
    theme: submission.theme,
  };

  try {
    await store.createSubmission(id, meta, submission.rawText);
  } catch (error) {
    console.error('[submit] storage failed:', storageErrorMessage(error));
    return jsonResponse(502, {
      ok: false,
      error: 'The theme could not be stored right now. Try again in a moment.',
    });
  }

  return jsonResponse(201, { ok: true });
}

export async function POST(request: Request, deps: SubmitDependencies = {}): Promise<Response> {
  return handleSubmit(request, deps);
}

export async function GET(): Promise<Response> {
  return methodNotAllowed();
}

export async function PUT(): Promise<Response> {
  return methodNotAllowed();
}

export async function PATCH(): Promise<Response> {
  return methodNotAllowed();
}

export async function DELETE(): Promise<Response> {
  return methodNotAllowed();
}

export async function OPTIONS(): Promise<Response> {
  return methodNotAllowed();
}

export async function HEAD(): Promise<Response> {
  return methodNotAllowed();
}
