import { jsonResponse } from '../../src/lib/apiResponse.js';
import {
  callbackUrl,
  codeChallenge,
  newCodeVerifier,
  newState,
  resolveAuthConfig,
  safeReturnTo,
  stateCookieHeader,
  type GithubAuthDeps,
} from '../../src/lib/githubAuth.js';

/** Start GitHub sign-in: set the signed state cookie, then send the browser to GitHub. */
export async function GET(request: Request, deps: GithubAuthDeps = {}): Promise<Response> {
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
