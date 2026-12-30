import { jsonResponse } from './apiResponse.js';
import {
  callbackUrl,
  clearStateCookieHeader,
  codeChallenge,
  decodeStateCookie,
  hasSameOrigin,
  newCodeVerifier,
  newState,
  parseGithubUser,
  resolveAuthBaseUrl,
  resolveAuthConfig,
  safeReturnTo,
  signInErrorPage,
  stateCookieHeader,
  usesSecureCookies,
  type GithubAuthDeps,
} from './githubAuth.js';
import {
  SESSION_COOKIE,
  STATE_COOKIE,
  clearCookieHeader,
  constantTimeEqual,
  getSession,
  parseCookies,
  sessionCookieHeader,
  type SessionUser,
} from './session.js';

const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_USER_URL = 'https://api.github.com/user';

function requestIsHttps(request: Request): boolean {
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return true;
  }
}

async function exchangeCodeForToken(
  fetchImpl: typeof fetch,
  code: string,
  redirectUri: string,
  clientId: string,
  clientSecret: string,
  codeVerifier: string,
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
      code_verifier: codeVerifier,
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

/** Start GitHub sign-in: set the signed state cookie, then send the browser to GitHub. */
export async function handleLogin(request: Request, deps: GithubAuthDeps = {}): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Use GET to sign in.' }, { allow: 'GET' });
  }
  const config = resolveAuthConfig(request, deps);
  if (!config) {
    return jsonResponse(503, {
      ok: false,
      error: 'Sign-in is not set up on this server yet.',
    });
  }
  const returnTo = safeReturnTo(new URL(request.url).searchParams.get('returnTo'), config.baseUrl);
  const state = newState();
  const codeVerifier = newCodeVerifier();
  const authorize = new URL('https://github.com/login/oauth/authorize');
  authorize.searchParams.set('client_id', config.clientId);
  authorize.searchParams.set('redirect_uri', callbackUrl(config));
  authorize.searchParams.set('state', state);
  authorize.searchParams.set('code_challenge', codeChallenge(codeVerifier));
  authorize.searchParams.set('code_challenge_method', 'S256');

  const headers = new Headers({
    location: authorize.toString(),
    'cache-control': 'no-store',
  });
  headers.append(
    'set-cookie',
    stateCookieHeader(state, returnTo, codeVerifier, config.sessionSecret, config.secureCookies),
  );
  return new Response(null, { status: 302, headers });
}

/** GitHub sends the browser back here. Check state, swap the code, read the user, set the session. */
export async function handleCallback(request: Request, deps: GithubAuthDeps = {}): Promise<Response> {
  /** Clear the state cookie on every path, also on errors. */
  const finish = (response: Response, secureCookies: boolean): Response => {
    response.headers.append('set-cookie', clearStateCookieHeader(secureCookies));
    return response;
  };

  if (request.method !== 'GET') {
    const response = jsonResponse(405, { ok: false, error: 'Use GET to finish sign-in.' }, { allow: 'GET' });
    return finish(response, requestIsHttps(request));
  }
  const config = resolveAuthConfig(request, deps);
  if (!config) {
    return finish(
      signInErrorPage(
        503,
        'Sign-in is not set up',
        'GitHub sign-in is not set up on this server yet. Try again later.',
      ),
      requestIsHttps(request),
    );
  }

  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const githubError = url.searchParams.get('error');
  const stateCookie = parseCookies(request.headers.get('cookie')).get(STATE_COOKIE);

  if (githubError || !code || !state) {
    return finish(
      signInErrorPage(
        400,
        'Sign-in was not completed',
        'GitHub did not send a sign-in code. Go back to the site and try again.',
      ),
      config.secureCookies,
    );
  }
  const parsedState = decodeStateCookie(stateCookie, config.sessionSecret);
  if (!parsedState || !constantTimeEqual(parsedState.state, state)) {
    return finish(
      signInErrorPage(
        400,
        'Sign-in was not completed',
        'The sign-in link is old or not valid. Go back to the site and try again.',
      ),
      config.secureCookies,
    );
  }
  const returnTo = safeReturnTo(parsedState.returnTo, config.baseUrl);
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
      parsedState.codeVerifier,
    );
    if (!accessToken) {
      return finish(
        signInErrorPage(
          502,
          'GitHub sign-in failed',
          'GitHub did not answer as expected. Try again in a moment.',
        ),
        config.secureCookies,
      );
    }
    user = await fetchGithubUser(fetchImpl, accessToken);
  } catch {
    // Never log the code, the token or the client secret.
    return finish(
      signInErrorPage(
        502,
        'GitHub sign-in failed',
        'GitHub could not be reached. Try again in a moment.',
      ),
      config.secureCookies,
    );
  }
  if (!user) {
    return finish(
      signInErrorPage(
        502,
        'GitHub sign-in failed',
        'Your GitHub profile could not be read. Try again in a moment.',
      ),
      config.secureCookies,
    );
  }

  const headers = new Headers({
    location: `${config.baseUrl}${returnTo}`,
    'cache-control': 'no-store',
  });
  headers.append(
    'set-cookie',
    sessionCookieHeader(user, config.sessionSecret, now.getTime(), config.secureCookies),
  );
  headers.append('set-cookie', clearStateCookieHeader(config.secureCookies));
  return new Response(null, { status: 302, headers });
}

/** Clear the session cookie. Same-origin POST only. */
export async function handleLogout(request: Request, deps: GithubAuthDeps = {}): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Use POST to sign out.' }, { allow: 'POST' });
  }
  const baseUrl = resolveAuthBaseUrl(request, deps.baseUrl);
  if (!baseUrl) {
    return jsonResponse(503, { ok: false, error: 'Sign-out is not set up on this server yet.' });
  }
  if (!hasSameOrigin(request, baseUrl)) {
    return jsonResponse(403, { ok: false, error: 'Sign out must come from this site.' });
  }
  return jsonResponse(
    200,
    { ok: true },
    { 'set-cookie': clearCookieHeader(SESSION_COOKIE, '/', usesSecureCookies(baseUrl)) },
  );
}

/** Tell the browser who is signed in, or `null` when signed out. */
export async function handleMe(request: Request, deps: GithubAuthDeps = {}): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Use GET to read the session.' }, { allow: 'GET' });
  }
  if (!resolveAuthBaseUrl(request, deps.baseUrl)) {
    return jsonResponse(503, { ok: false, error: 'Sign-in is not set up on this server yet.' });
  }
  const session = getSession(request, deps);
  const user = session
    ? { id: session.uid, login: session.login, avatar: session.avatar }
    : null;
  return jsonResponse(200, { user });
}
