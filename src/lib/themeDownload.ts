import type { StoredThemeFile } from './themeStore.js';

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

/** Shared download response for the public and reviewer file routes. */
export function themeFileResponse(file: StoredThemeFile, themeName: string): Response {
  return new Response(file.stream, {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="${downloadFileName(themeName)}"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
