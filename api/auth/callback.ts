import { jsonResponse } from '../../src/lib/apiResponse.js';
import {
  callbackUrl,
  decodeStateCookie,
  parseGithubUser,
  resolveAuthConfig,
  safeReturnTo,
  signInErrorPage,
  stateMatches,
  clearStateCookieHeader,
  type GithubAuthDeps,
} from '../../src/lib/githubAuth.js';
import {
  STATE_COOKIE,
  parseCookies,
  sessionCookieHeader,
  type SessionUser,
} from '../../src/lib/session.js';

const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_USER_URL = 'https://api.github.com/user';

async function exchangeCodeForToken(
  fetchImpl: typeof fetch,
  code: string,
  redirectUri: string,
  clientId: string,
  clientSecret: string,
): Promise<string | null> {
  const response = await fetchImpl(GITHUB_TOKEN_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
      'user-agent': 'sidetone-web',
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!response.ok) return null;
  const data: unknown = await response.json().catch(() => null);
  if (typeof data !== 'object' || data === null) return null;
  const token = (data as { access_token?: unknown }).access_token;
  return typeof token === 'string' && token ? token : null;
}

async function fetchGithubUser(fetchImpl: typeof fetch, accessToken: string): Promise<SessionUser | null> {
  const response = await fetchImpl(GITHUB_USER_URL, {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'sidetone-web',
    },
  });
  if (!response.ok) return null;
  const data: unknown = await response.json().catch(() => null);
  return parseGithubUser(data);
}

/** GitHub sends the browser back here. Check state, swap the code, read the user, set the session. */
export async function GET(request: Request, deps: GithubAuthDeps = {}): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Use GET to finish sign-in.' }, { allow: 'GET' });
  }
  const config = resolveAuthConfig(request, deps);
  if (!config) {
    return signInErrorPage(
      503,
      'Sign-in is not set up',
      'GitHub sign-in is not set up on this server yet. Try again later.',
    );
  }

  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const githubError = url.searchParams.get('error');
  const stateCookie = parseCookies(request.headers.get('cookie')).get(STATE_COOKIE);

  if (githubError || !code || !state) {
    return signInErrorPage(
      400,
      'Sign-in was not completed',
      'GitHub did not send a sign-in code. Go back to the site and try again.',
    );
  }
  if (!stateMatches(stateCookie, state)) {
    return signInErrorPage(
      400,
      'Sign-in was not completed',
      'The sign-in link is old or not valid. Go back to the site and try again.',
    );
  }

  const parsedState = decodeStateCookie(stateCookie);
  const returnTo = safeReturnTo(parsedState?.returnTo);
  const fetchImpl = deps.fetch ?? fetch;
  const now = (deps.now ?? (() => new Date()))();

  let user: SessionUser | null;
  try {
    const accessToken = await exchangeCodeForToken(
      fetchImpl,
      code,
      callbackUrl(config),
      config.clientId,
      config.clientSecret,
    );
    if (!accessToken) {
      return signInErrorPage(
        502,
        'GitHub sign-in failed',
        'GitHub did not answer as expected. Try again in a moment.',
      );
    }
    user = await fetchGithubUser(fetchImpl, accessToken);
  } catch {
    // Never log the code, the token or the client secret.
    return signInErrorPage(
      502,
      'GitHub sign-in failed',
      'GitHub could not be reached. Try again in a moment.',
    );
  }
  if (!user) {
    return signInErrorPage(
      502,
      'GitHub sign-in failed',
      'Your GitHub profile could not be read. Try again in a moment.',
    );
  }

  const headers = new Headers({
    location: returnTo,
    'cache-control': 'no-store',
  });
  headers.append('set-cookie', sessionCookieHeader(user, config.sessionSecret, now.getTime()));
  headers.append('set-cookie', clearStateCookieHeader());
  return new Response(null, { status: 302, headers });
}
