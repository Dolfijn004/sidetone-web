import { fetchSession } from './auth';

/**
 * Check `/api/auth/me` before a download starts. When the session is gone,
 * return `expired` so the page can show a clear message instead of raw JSON.
 */
export async function downloadOwnFile(
  downloadUrl: string,
  options: { fetcher?: typeof fetch; navigate?: (url: string) => void } = {},
): Promise<'started' | 'expired' | 'error'> {
  const fetcher = options.fetcher ?? fetch;
  let user;
  try {
    user = await fetchSession(fetcher);
  } catch {
    return 'error';
  }
  if (!user) return 'expired';
  try {
    const navigate =
      options.navigate ??
      ((url: string) => {
        window.location.assign(url);
      });
    navigate(downloadUrl);
  } catch {
    return 'error';
  }
  return 'started';
}
