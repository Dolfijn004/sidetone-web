export type SessionUser = {
  /** GitHub numeric id as a string. */
  id: string;
  login: string;
  avatar: string;
};

export function loginUrl(returnTo = '/'): string {
  return `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
}

/** Accept only a well-formed user record from `/api/auth/me`. */
export function parseSessionUser(data: unknown): SessionUser | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const raw = data as Record<string, unknown>;
  if (typeof raw.id !== 'string' || !/^\d+$/.test(raw.id)) return null;
  if (typeof raw.login !== 'string' || !raw.login.trim()) return null;
  if (typeof raw.avatar !== 'string') return null;
  return { id: raw.id, login: raw.login.trim(), avatar: raw.avatar };
}

/** Load the signed-in user from the site. Returns `null` when signed out or unavailable. */
export async function fetchSession(fetcher: typeof fetch = fetch): Promise<SessionUser | null> {
  const response = await fetcher('/api/auth/me', {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const data: unknown = await response.json().catch(() => null);
  if (typeof data !== 'object' || data === null) return null;
  return parseSessionUser((data as { user?: unknown }).user);
}

/** Ask the server to clear the session cookie. */
export async function signOutRequest(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetcher('/api/auth/logout', {
      method: 'POST',
      headers: { accept: 'application/json' },
    });
    return response.ok;
  } catch {
    return false;
  }
}
