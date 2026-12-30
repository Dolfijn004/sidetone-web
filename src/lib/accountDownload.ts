import { parseSessionUser } from './auth';

/**
 * Check `/api/auth/me` before a download starts.
 * `expired` only when the server says there is no user (`user: null`);
 * a failed check (network or non-OK response) returns `error`.
 */
export async function downloadOwnFile(
  downloadUrl: string,
  options: { fetcher?: typeof fetch; navigate?: (url: string) => void } = {},
): Promise<'started' | 'expired' | 'error'> {
  const fetcher = options.fetcher ?? fetch;
  let response: Response;
  try {
    response = await fetcher('/api/auth/me', {
      headers: { accept: 'application/json' },
      credentials: 'same-origin',
    });
  } catch {
    return 'error';
  }
  if (!response.ok) return 'error';
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return 'error';
  }
  if (typeof data !== 'object' || data === null || !('user' in data)) return 'error';
  const rawUser = (data as { user?: unknown }).user;
  if (rawUser === null) return 'expired';
  const user = parseSessionUser(rawUser);
  if (!user) return 'error';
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
