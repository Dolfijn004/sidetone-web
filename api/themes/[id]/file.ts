import { jsonResponse } from '../../../src/lib/apiResponse.js';
import {
  isSubmissionId,
  resolveThemeStore,
  type ThemeStoreDeps,
} from '../../../src/lib/themeStore.js';

function idFromRequest(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean);
  // /api/themes/<id>/file
  if (parts.length >= 4 && parts[0] === 'api' && parts[1] === 'themes' && parts.at(-1) === 'file') {
    return decodeURIComponent(parts.at(-2) ?? '');
  }
  return '';
}

export function downloadFileName(themeName: string): string {
  const cleaned = themeName
    .replace(/[\u0000-\u001f\u007f"\\]/g, '')
    .replace(/\//g, '-')
    .trim()
    .replace(/\.sbtheme$/i, '');
  const ascii = cleaned
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .trim();
  return `${ascii || 'theme'}.sbtheme`;
}

function notFound(): Response {
  return jsonResponse(404, { ok: false, error: 'Theme not found.' });
}

export async function GET(request: Request, deps: ThemeStoreDeps = {}): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Use GET to download a theme.' }, { allow: 'GET' });
  }
  const id = idFromRequest(request);
  if (!isSubmissionId(id)) return notFound();

  const store = resolveThemeStore(deps);
  if (!store) {
    return jsonResponse(503, { ok: false, error: 'Themes are not available on this server yet.' });
  }
  try {
    const meta = await store.readMeta(id);
    if (!meta || meta.status !== 'approved') return notFound();
    const file = await store.readFile(id);
    if (!file) return notFound();
    const headers: Record<string, string> = {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="${downloadFileName(meta.themeName)}"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    };
    if (typeof file.size === 'number' && Number.isFinite(file.size)) {
      headers['content-length'] = String(file.size);
    }
    return new Response(file.stream, { status: 200, headers });
  } catch (error) {
    console.error(
      '[themes/file] storage failed:',
      typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : 'UnknownError',
    );
    return jsonResponse(502, { ok: false, error: 'The theme could not be downloaded right now.' });
  }
}
