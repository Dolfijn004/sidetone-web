import { jsonResponse } from '../../src/lib/apiResponse.js';
import { SUBMIT_TAGS, type ThemeTag } from '../../src/data/themes.js';
import { getSession, resolveSessionSecret, type SessionDeps } from '../../src/lib/session.js';
import {
  resolveThemeStore,
  type StoredThemeMeta,
  type ThemeStoreDeps,
} from '../../src/lib/themeStore.js';

export type AccountDeps = ThemeStoreDeps & SessionDeps;

function toAccountSubmission(meta: StoredThemeMeta) {
  const tags = meta.tags.filter((tag): tag is ThemeTag => (SUBMIT_TAGS as readonly string[]).includes(tag));
  return {
    id: meta.id,
    kind: meta.kind ?? 'theme',
    themeName: meta.themeName,
    status: meta.status,
    uploadedAt: meta.uploadedAt,
    tags,
    ...(typeof meta.fileName === 'string' ? { fileName: meta.fileName } : {}),
    ...(typeof meta.fileSize === 'number' ? { fileSize: meta.fileSize } : {}),
    ...(typeof meta.feedback === 'string' && meta.feedback ? { feedback: meta.feedback } : {}),
    ...(typeof meta.feedbackAt === 'string' && meta.feedbackAt ? { feedbackAt: meta.feedbackAt } : {}),
    downloadUrl: `/api/themes/${meta.id}/file`,
    ...(meta.status === 'approved' ? { galleryUrl: '/' } : {}),
  };
}

/** List the signed-in user's own submissions, newest first, without file bodies. */
export async function GET(request: Request, deps: AccountDeps = {}): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Use GET to list your submissions.' }, { allow: 'GET' });
  }
  if (!resolveSessionSecret(deps)) {
    return jsonResponse(503, { ok: false, error: 'Sign in is not set up on this server yet.' });
  }
  const session = getSession(request, deps);
  if (!session) {
    return jsonResponse(401, { ok: false, error: 'Sign in with GitHub to see your submissions.' });
  }
  const store = resolveThemeStore(deps);
  if (!store) {
    return jsonResponse(503, { ok: false, error: 'Your submissions are not available on this server yet.' });
  }
  try {
    const metas = await store.listMetas();
    const mine = metas.filter((meta) => meta.owner?.id === session.uid).map(toAccountSubmission);
    return jsonResponse(200, mine);
  } catch (error) {
    console.error(
      '[account/submissions] storage failed:',
      typeof error === 'object' && error !== null && 'name' in error
        ? String((error as { name: unknown }).name)
        : 'UnknownError',
    );
    return jsonResponse(502, { ok: false, error: 'Your submissions could not be loaded right now.' });
  }
}
