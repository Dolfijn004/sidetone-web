import { jsonResponse } from '../../src/lib/apiResponse.js';
import {
  resolveThemeStore,
  type StoredThemeMeta,
  type ThemeStore,
  type ThemeStoreDeps,
} from '../../src/lib/themeStore.js';
import { normalizeThemePreview, previewFromThemeFile } from '../../src/lib/themePreview.js';
import { SUBMIT_TAGS, type PublicTheme, type ThemePreview, type ThemeTag } from '../../src/data/themes.js';

async function readPreview(store: ThemeStore, meta: StoredThemeMeta): Promise<ThemePreview> {
  try {
    const file = await store.readFile(meta.id);
    if (!file) return normalizeThemePreview({ base: meta.theme?.base });
    return previewFromThemeFile(await new Response(file.stream).text());
  } catch {
    return normalizeThemePreview({ base: meta.theme?.base });
  }
}

function toPublicTheme(meta: StoredThemeMeta, preview: ThemePreview): PublicTheme {
  return {
    id: meta.id,
    name: meta.themeName,
    author: meta.maker,
    description: meta.description ?? '',
    tags: meta.tags.filter((tag): tag is ThemeTag => (SUBMIT_TAGS as readonly string[]).includes(tag)),
    uploadedAt: meta.uploadedAt,
    downloadUrl: `/api/themes/${meta.id}/file`,
    preview,
  };
}

export async function GET(request: Request, deps: ThemeStoreDeps = {}): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Use GET to list themes.' }, { allow: 'GET' });
  }
  const store = resolveThemeStore(deps);
  if (!store) {
    return jsonResponse(503, { ok: false, error: 'Themes are not available on this server yet.' });
  }
  try {
    const metas = await store.listMetas();
    const approved = metas.filter((meta) => meta.status === 'approved');
    const themes = await Promise.all(
      approved.map(async (meta) => toPublicTheme(meta, await readPreview(store, meta))),
    );
    return jsonResponse(200, themes);
  } catch (error) {
    console.error(
      '[themes] storage failed:',
      typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : 'UnknownError',
    );
    return jsonResponse(502, { ok: false, error: 'Themes could not be loaded right now.' });
  }
}
