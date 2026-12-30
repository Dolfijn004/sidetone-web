import { jsonResponse } from '../../src/lib/apiResponse.js';
import {
  handleCallback,
  handleLogin,
  handleLogout,
  handleMe,
} from '../../src/lib/authHandlers.js';
import type { GithubAuthDeps } from '../../src/lib/githubAuth.js';

/** The public auth path segment, or null for `/api/auth` and unknown shapes. */
function authSubpath(request: Request): string | null {
  try {
    const parts = new URL(request.url).pathname.split('/').filter(Boolean);
    if (parts.length !== 3 || parts[0] !== 'api' || parts[1] !== 'auth') return null;
    return decodeURIComponent(parts[2] ?? '');
  } catch {
    return null;
  }
}

/** One Vercel function for all four auth routes, to stay under the Hobby function limit. */
export async function handleAuth(request: Request, deps: GithubAuthDeps = {}): Promise<Response> {
  const subpath = authSubpath(request);
  switch (subpath) {
    case 'login':
      return handleLogin(request, deps);
    case 'callback':
      return handleCallback(request, deps);
    case 'logout':
      return handleLogout(request, deps);
    case 'me':
      return handleMe(request, deps);
    default:
      return jsonResponse(404, { ok: false, error: 'Not found.' });
  }
}

export async function GET(request: Request, deps: GithubAuthDeps = {}): Promise<Response> {
  return handleAuth(request, deps);
}

export async function POST(request: Request, deps: GithubAuthDeps = {}): Promise<Response> {
  return handleAuth(request, deps);
}
