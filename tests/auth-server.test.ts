import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GET as AUTH_GET, POST as AUTH_POST } from '../api/auth/[...path].ts';
import {
  handleLogin as LOGIN,
  handleCallback as CALLBACK,
  handleLogout as LOGOUT,
  handleMe as ME,
} from '../src/lib/authHandlers.ts';
import { SESSION_COOKIE, STATE_COOKIE, parseCookies, verifySessionToken } from '../src/lib/session.ts';
import {
  codeChallenge,
  decodeStateCookie,
  stateMatches,
} from '../src/lib/githubAuth.ts';

const SECRET = 'test-session-secret';
const CLIENT_ID = 'client-id-test';
const CLIENT_SECRET = 'client-secret-test';
const BASE = 'https://sidetone-web.vercel.app';
const HTTP_BASE = 'http://localhost:3000';
const NOW = new Date('2026-12-30T12:00:00.000Z');

type FetchCall = { url: string; init?: RequestInit };

function fakeGithub(options: {
  token?: unknown;
  tokenStatus?: number;
  user?: unknown;
  userStatus?: number;
  throwOn?: 'token' | 'user';
  calls?: FetchCall[];
} = {}): typeof fetch {
  const calls = options.calls ?? [];
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes('github.com/login/oauth/access_token')) {
      if (options.throwOn === 'token') throw new TypeError('network down');
      return new Response(JSON.stringify(options.token ?? { access_token: 'gho_secret_token' }), {
        status: options.tokenStatus ?? 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url === 'https://api.github.com/user') {
      if (options.throwOn === 'user') throw new TypeError('network down');
      return new Response(
        JSON.stringify(
          options.user ?? {
            id: 1234567,
            login: 'jason',
            avatar_url: 'https://avatars.example/jason.png',
          },
        ),
        { status: options.userStatus ?? 200, headers: { 'content-type': 'application/json' } },
      );
    }
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
}

function deps(extra: Record<string, unknown> = {}) {
  return {
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    sessionSecret: SECRET,
    baseUrl: BASE,
    now: () => NOW,
    fetch: fakeGithub(),
    ...extra,
  };
}

function cookieValueOf(stateCookie: string): string {
  return decodeURIComponent(stateCookie.slice(`${STATE_COOKIE}=`.length));
}

async function startLogin(
  returnTo?: string,
  extra: Record<string, unknown> = {},
  requestBase = BASE,
) {
  const url = new URL(`${requestBase}/api/auth/login`);
  if (returnTo !== undefined) url.searchParams.set('returnTo', returnTo);
  const response = await LOGIN(new Request(url.toString()), deps(extra));
  const setCookie = response.headers.getSetCookie();
  const stateCookie = setCookie[0]?.split(';')[0] ?? '';
  const location = new URL(response.headers.get('location') ?? '');
  return {
    response,
    stateCookie,
    cookieValue: stateCookie ? cookieValueOf(stateCookie) : '',
    state: location.searchParams.get('state') ?? '',
    location,
    setCookie,
  };
}

function clearedStateCookie(response: Response): string | undefined {
  return response.headers.getSetCookie().find((value) => value.startsWith(`${STATE_COOKIE}=`));
}

test('login redirects to GitHub with client id, callback URL, state and PKCE, and sets a signed state cookie', async () => {
  const { response, stateCookie, cookieValue, state, location, setCookie } = await startLogin('/submit');
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(location.origin, 'https://github.com');
  assert.equal(location.pathname, '/login/oauth/authorize');
  assert.equal(location.searchParams.get('client_id'), CLIENT_ID);
  assert.equal(location.searchParams.get('redirect_uri'), `${BASE}/api/auth/callback`);
  assert.equal(location.searchParams.get('state'), state);
  assert.equal(location.searchParams.get('scope'), null);
  assert.equal(location.searchParams.get('code_challenge_method'), 'S256');
  const challenge = location.searchParams.get('code_challenge') ?? '';
  assert.ok(challenge.length > 20);
  assert.ok(!response.headers.get('location')?.includes(CLIENT_SECRET));

  assert.equal(setCookie.length, 1);
  assert.ok(stateCookie.startsWith(`${STATE_COOKIE}=`));
  const cookieHeader = setCookie[0];
  assert.match(cookieHeader, /Path=\/api\/auth/);
  assert.match(cookieHeader, /HttpOnly/);
  assert.match(cookieHeader, /Secure/);
  assert.match(cookieHeader, /SameSite=Lax/);
  assert.match(cookieHeader, /Max-Age=600/);

  const parsed = decodeStateCookie(cookieValue, SECRET);
  assert.ok(parsed, 'state cookie must be signed and readable');
  assert.equal(parsed.state, state);
  assert.equal(parsed.returnTo, '/submit');
  assert.equal(codeChallenge(parsed.codeVerifier), challenge);
  assert.equal(cookieValue.split('.').length, 4);
  assert.equal(stateMatches(cookieValue, state, SECRET), true);
  assert.equal(stateMatches(cookieValue, 'wrong-state', SECRET), false);
  assert.equal(stateMatches(cookieValue, state, 'wrong-secret'), false);
  assert.equal(stateMatches(`${cookieValue}x`, state, SECRET), false);
});

test('login sanitises returnTo and keeps it in the state cookie, blocking backslashes and control characters', async () => {
  for (const [input, expected] of [
    ['//evil.com/path', '/'],
    ['https://evil.com/path', '/'],
    ['/\\evil.com', '/'],
    ['/%5cevil.com', '/'],
    ['/foo\tbar', '/'],
    ['/foo\nbar', '/'],
    ['/foo\rbar', '/'],
    ['/%0aevil', '/'],
    ['/..//evil.com', '/'],
    ['/%2e%2e//evil.com', '/'],
    ['', '/'],
    ['/account/submissions?x=1', '/account/submissions?x=1'],
  ] as const) {
    const { cookieValue } = await startLogin(input);
    const parsed = decodeStateCookie(cookieValue, SECRET);
    assert.ok(parsed, `state cookie for ${JSON.stringify(input)}`);
    assert.equal(parsed.returnTo, expected, `returnTo ${JSON.stringify(input)}`);
  }
});

test('login returns 503 when settings or AUTH_BASE_URL are missing or invalid, and allows localhost fallback only', async () => {
  const nonLocal = new Request(`${BASE}/api/auth/login`);
  const missing = await LOGIN(nonLocal, {
    clientId: null,
    clientSecret: null,
    sessionSecret: null,
  });
  assert.equal(missing.status, 503);
  assert.equal((await missing.json()).ok, false);

  for (const baseUrl of [null, 'not a url', 'ftp://example.com', 'https://example.com/path', 'https://user:pass@example.com']) {
    const response = await LOGIN(nonLocal, deps({ baseUrl }));
    assert.equal(response.status, 503, String(baseUrl));
  }

  const local = await LOGIN(
    new Request(`${HTTP_BASE}/api/auth/login?returnTo=/submit`),
    deps({ baseUrl: null }),
  );
  assert.equal(local.status, 302);
  const localLocation = new URL(local.headers.get('location') ?? '');
  assert.equal(localLocation.searchParams.get('redirect_uri'), `${HTTP_BASE}/api/auth/callback`);
  const localCookie = local.headers.getSetCookie()[0];
  assert.match(localCookie, /Path=\/api\/auth/);
  assert.match(localCookie, /HttpOnly/);
  assert.doesNotMatch(localCookie, /Secure/);
  assert.match(localCookie, /Max-Age=600/);

  const badLocal = await LOGIN(new Request(`${HTTP_BASE}/api/auth/login`), deps({ baseUrl: 'not a url' }));
  assert.equal(badLocal.status, 503);

  const wrongMethod = await LOGIN(new Request(`${BASE}/api/auth/login`, { method: 'POST' }), deps());
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'GET');
});

test('cookies omit Secure when AUTH_BASE_URL is http', async () => {
  const calls: FetchCall[] = [];
  const fetchImpl = fakeGithub({ calls });
  const login = await startLogin('/account/submissions', { baseUrl: HTTP_BASE, fetch: fetchImpl }, HTTP_BASE);
  assert.equal(login.response.status, 302);
  assert.doesNotMatch(login.setCookie[0], /Secure/);

  const callback = await CALLBACK(
    new Request(`${HTTP_BASE}/api/auth/callback?code=gh-code&state=${login.state}`, {
      headers: { cookie: login.stateCookie },
    }),
    deps({ baseUrl: HTTP_BASE, fetch: fetchImpl }),
  );
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get('location'), `${HTTP_BASE}/account/submissions`);
  const cookies = callback.headers.getSetCookie();
  const sessionCookie = cookies.find((value) => value.startsWith(`${SESSION_COOKIE}=`));
  const clearedState = cookies.find((value) => value.startsWith(`${STATE_COOKIE}=`));
  assert.ok(sessionCookie);
  assert.ok(clearedState);
  assert.doesNotMatch(sessionCookie, /Secure/);
  assert.doesNotMatch(clearedState, /Secure/);
});

test('AUTH_BASE_URL wins over the request host for redirect_uri and the post-login redirect', async () => {
  const login = await startLogin('/submit', {}, 'https://wrong.example');
  assert.equal(login.location.searchParams.get('redirect_uri'), `${BASE}/api/auth/callback`);
  const callback = await CALLBACK(
    new Request(`https://wrong.example/api/auth/callback?code=gh-code&state=${login.state}`, {
      headers: { cookie: login.stateCookie },
    }),
    deps(),
  );
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get('location'), `${BASE}/submit`);
});

test('callback checks state, exchanges the code with PKCE, reads the user and sets the session cookie', async () => {
  const calls: FetchCall[] = [];
  const fetchImpl = fakeGithub({ calls });
  const login = await startLogin('/account/submissions', { fetch: fetchImpl });
  const parsed = decodeStateCookie(login.cookieValue, SECRET);
  assert.ok(parsed);
  const callback = await CALLBACK(
    new Request(`${BASE}/api/auth/callback?code=gh-code&state=${login.state}`, {
      headers: { cookie: login.stateCookie },
    }),
    deps({ fetch: fetchImpl }),
  );
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get('location'), `${BASE}/account/submissions`);
  assert.equal(callback.headers.get('cache-control'), 'no-store');
  const cookies = callback.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  const sessionCookie = cookies.find((value) => value.startsWith(`${SESSION_COOKIE}=`));
  const clearedState = cookies.find((value) => value.startsWith(`${STATE_COOKIE}=`));
  assert.ok(sessionCookie, 'missing session cookie');
  assert.ok(clearedState, 'missing cleared state cookie');
  assert.match(sessionCookie, /Path=\//);
  assert.match(sessionCookie, /HttpOnly/);
  assert.match(sessionCookie, /Secure/);
  assert.match(sessionCookie, /SameSite=Lax/);
  assert.match(sessionCookie, /Max-Age=2592000/);
  assert.match(clearedState, /Max-Age=0/);
  assert.match(clearedState, /Path=\/api\/auth/);
  assert.match(clearedState, /Secure/);
  assert.ok(!sessionCookie.includes(CLIENT_SECRET));
  assert.ok(!callback.headers.get('location')?.includes('gho_secret_token'));

  const token = parseCookies(sessionCookie).get(SESSION_COOKIE) ?? '';
  const payload = verifySessionToken(token, SECRET, NOW.getTime());
  assert.ok(payload);
  assert.equal(payload.uid, '1234567');
  assert.equal(payload.login, 'jason');
  assert.equal(payload.avatar, 'https://avatars.example/jason.png');

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://github.com/login/oauth/access_token');
  assert.equal(calls[0].init?.method, 'POST');
  const body = calls[0].init?.body as URLSearchParams;
  assert.equal(body.get('client_id'), CLIENT_ID);
  assert.equal(body.get('client_secret'), CLIENT_SECRET);
  assert.equal(body.get('code'), 'gh-code');
  assert.equal(body.get('redirect_uri'), `${BASE}/api/auth/callback`);
  assert.equal(body.get('code_verifier'), parsed.codeVerifier);
  assert.equal(
    codeChallenge(body.get('code_verifier') ?? ''),
    login.location.searchParams.get('code_challenge'),
  );
  assert.equal(calls[1].url, 'https://api.github.com/user');
  const userHeaders = calls[1].init?.headers as Record<string, string>;
  assert.equal(userHeaders.authorization, 'Bearer gho_secret_token');
});

test('callback refuses a missing, wrong or stale state and a missing code with 400 and clears the state cookie', async () => {
  const login = await startLogin('/submit');
  const cases: Array<[Request, string]> = [
    [new Request(`${BASE}/api/auth/callback?code=abc&state=${login.state}`), 'no cookie'],
    [
      new Request(`${BASE}/api/auth/callback?code=abc&state=wrong`, {
        headers: { cookie: login.stateCookie },
      }),
      'wrong state',
    ],
    [
      new Request(`${BASE}/api/auth/callback?code=abc`, {
        headers: { cookie: login.stateCookie },
      }),
      'no state',
    ],
    [new Request(`${BASE}/api/auth/callback?state=${login.state}`, { headers: { cookie: login.stateCookie } }), 'no code'],
    [
      new Request(`${BASE}/api/auth/callback?error=access_denied&state=${login.state}`, {
        headers: { cookie: login.stateCookie },
      }),
      'github error',
    ],
    [
      new Request(`${BASE}/api/auth/callback?code=abc&state=${login.state}`, {
        headers: { cookie: `${STATE_COOKIE}=garbage` },
      }),
      'garbage cookie',
    ],
    [
      new Request(`${BASE}/api/auth/callback?code=abc&state=${login.state}`, {
        headers: { cookie: `${STATE_COOKIE}=${login.cookieValue}x` },
      }),
      'tampered signature',
    ],
  ];
  let fetched = 0;
  const neverFetch = (async () => {
    fetched += 1;
    throw new Error('must not exchange a bad state');
  }) as typeof fetch;
  for (const [request, label] of cases) {
    const response = await CALLBACK(request, deps({ fetch: neverFetch }));
    assert.equal(response.status, 400, label);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(response.headers.getSetCookie().some((c) => c.startsWith(`${SESSION_COOKIE}=`)), false, label);
    const cleared = clearedStateCookie(response);
    assert.ok(cleared, `${label}: state cookie must be cleared`);
    assert.match(cleared, /Max-Age=0/);
  }
  assert.equal(fetched, 0);
});

test('callback returns 502 when GitHub fails, never sets a session, clears the state cookie and does not leak secrets', async () => {
  const login = await startLogin('/submit');
  const callbackRequest = () =>
    new Request(`${BASE}/api/auth/callback?code=gh-code&state=${login.state}`, {
      headers: { cookie: login.stateCookie },
    });
  const failures: Array<Record<string, unknown>> = [
    { fetch: fakeGithub({ tokenStatus: 500 }) },
    { fetch: fakeGithub({ token: { error: 'bad_verification_code' } }) },
    { fetch: fakeGithub({ token: { access_token: '' } }) },
    { fetch: fakeGithub({ throwOn: 'token' }) },
    { fetch: fakeGithub({ userStatus: 401 }) },
    { fetch: fakeGithub({ throwOn: 'user' }) },
    { fetch: fakeGithub({ user: { id: 'not-a-number', login: 'jason' } }) },
    { fetch: fakeGithub({ user: { id: 0, login: 'jason' } }) },
    { fetch: fakeGithub({ user: { id: 12, login: '' } }) },
    { fetch: fakeGithub({ user: 'not-an-object' }) },
  ];
  for (const extra of failures) {
    const response = await CALLBACK(callbackRequest(), deps(extra));
    assert.equal(response.status, 502, JSON.stringify(extra));
    assert.equal(response.headers.getSetCookie().some((c) => c.startsWith(`${SESSION_COOKIE}=`)), false);
    const cleared = clearedStateCookie(response);
    assert.ok(cleared, 'state cookie must be cleared on 502');
    assert.match(cleared, /Max-Age=0/);
    const text = await response.text();
    assert.ok(!text.includes(CLIENT_SECRET));
    assert.ok(!text.includes('gho_secret_token'));
  }
});

test('callback returns 503 when sign-in or AUTH_BASE_URL is not set up and clears the state cookie', async () => {
  for (const extra of [
    { clientId: null, clientSecret: null, sessionSecret: null, baseUrl: null },
    { baseUrl: null },
  ]) {
    const response = await CALLBACK(
      new Request(`${BASE}/api/auth/callback?code=abc&state=x`),
      deps(extra),
    );
    assert.equal(response.status, 503, JSON.stringify(extra));
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    const cleared = clearedStateCookie(response);
    assert.ok(cleared);
    assert.match(cleared, /Max-Age=0/);
  }

  const wrongMethod = await CALLBACK(
    new Request(`${BASE}/api/auth/callback`, { method: 'POST' }),
    deps(),
  );
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'GET');
  assert.match(clearedStateCookie(wrongMethod) ?? '', /Max-Age=0/);
});

test('me returns the signed-in user or null', async () => {
  const login = await startLogin('/submit');
  const callback = await CALLBACK(
    new Request(`${BASE}/api/auth/callback?code=gh-code&state=${login.state}`, {
      headers: { cookie: login.stateCookie },
    }),
    deps(),
  );
  const sessionCookie = callback.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${SESSION_COOKIE}=`))
    ?.split(';')[0];
  assert.ok(sessionCookie);

  const signedIn = await ME(new Request(`${BASE}/api/auth/me`, { headers: { cookie: sessionCookie } }), {
    sessionSecret: SECRET,
    baseUrl: BASE,
    now: () => NOW,
  });
  assert.equal(signedIn.status, 200);
  assert.equal(signedIn.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await signedIn.json(), {
    user: { id: '1234567', login: 'jason', avatar: 'https://avatars.example/jason.png' },
  });

  const signedOut = await ME(new Request(`${BASE}/api/auth/me`), {
    sessionSecret: SECRET,
    baseUrl: BASE,
    now: () => NOW,
  });
  assert.deepEqual(await signedOut.json(), { user: null });

  const badCookie = await ME(
    new Request(`${BASE}/api/auth/me`, { headers: { cookie: `${SESSION_COOKIE}=forged.value` } }),
    { sessionSecret: SECRET, baseUrl: BASE, now: () => NOW },
  );
  assert.deepEqual(await badCookie.json(), { user: null });

  const noSecret = await ME(new Request(`${BASE}/api/auth/me`, { headers: { cookie: sessionCookie } }), {
    sessionSecret: null,
    baseUrl: BASE,
    now: () => NOW,
  });
  assert.deepEqual(await noSecret.json(), { user: null });

  const wrongMethod = await ME(new Request(`${BASE}/api/auth/me`, { method: 'POST' }), {
    sessionSecret: SECRET,
    baseUrl: BASE,
  });
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'GET');

  const noBase = await ME(new Request(`${BASE}/api/auth/me`, { headers: { cookie: sessionCookie } }), {
    sessionSecret: SECRET,
    baseUrl: null,
    now: () => NOW,
  });
  assert.equal(noBase.status, 503);

  const local = await ME(
    new Request(`${HTTP_BASE}/api/auth/me`, { headers: { cookie: sessionCookie } }),
    { sessionSecret: SECRET, baseUrl: null, now: () => NOW },
  );
  assert.equal(local.status, 200);
  assert.deepEqual(await local.json(), {
    user: { id: '1234567', login: 'jason', avatar: 'https://avatars.example/jason.png' },
  });
});

test('logout clears the session cookie, needs Origin and AUTH_BASE_URL, and omits Secure on http', async () => {
  const ok = await LOGOUT(
    new Request(`${BASE}/api/auth/logout`, { method: 'POST', headers: { origin: BASE } }),
    deps(),
  );
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true });
  const cleared = ok.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  assert.ok(cleared);
  assert.match(cleared, /Max-Age=0/);
  assert.match(cleared, /Path=\//);
  assert.match(cleared, /Secure/);

  const missingOrigin = await LOGOUT(new Request(`${BASE}/api/auth/logout`, { method: 'POST' }), deps());
  assert.equal(missingOrigin.status, 403);
  assert.equal(missingOrigin.headers.getSetCookie().length, 0);

  const crossSite = await LOGOUT(
    new Request(`${BASE}/api/auth/logout`, { method: 'POST', headers: { origin: 'https://evil.example' } }),
    deps(),
  );
  assert.equal(crossSite.status, 403);
  assert.equal(crossSite.headers.getSetCookie().some((c) => c.startsWith(`${SESSION_COOKIE}=`)), false);

  const noBase = await LOGOUT(
    new Request(`${BASE}/api/auth/logout`, { method: 'POST', headers: { origin: BASE } }),
    deps({ baseUrl: null }),
  );
  assert.equal(noBase.status, 503);
  assert.equal(noBase.headers.getSetCookie().length, 0);

  const httpOk = await LOGOUT(
    new Request(`${HTTP_BASE}/api/auth/logout`, { method: 'POST', headers: { origin: HTTP_BASE } }),
    deps({ baseUrl: HTTP_BASE }),
  );
  assert.equal(httpOk.status, 200);
  const httpCleared = httpOk.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  assert.ok(httpCleared);
  assert.doesNotMatch(httpCleared, /Secure/);

  const wrongMethod = await LOGOUT(new Request(`${BASE}/api/auth/logout`), deps());
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'POST');
});

test('the auth catch-all function serves login, callback, me and logout on the same URLs', async () => {
  const login = await AUTH_GET(new Request(`${BASE}/api/auth/login?returnTo=/submit`), deps());
  assert.equal(login.status, 302);
  const stateCookie = login.headers.getSetCookie()[0]?.split(';')[0] ?? '';
  const state = new URL(login.headers.get('location') ?? '').searchParams.get('state') ?? '';
  assert.ok(stateCookie.startsWith(`${STATE_COOKIE}=`));
  assert.ok(state);

  const callback = await AUTH_GET(
    new Request(`${BASE}/api/auth/callback?code=gh-code&state=${state}`, {
      headers: { cookie: stateCookie },
    }),
    deps(),
  );
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get('location'), `${BASE}/submit`);
  const sessionCookie = callback.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${SESSION_COOKIE}=`))
    ?.split(';')[0];
  assert.ok(sessionCookie);

  const me = await AUTH_GET(
    new Request(`${BASE}/api/auth/me`, { headers: { cookie: sessionCookie } }),
    { sessionSecret: SECRET, baseUrl: BASE, now: () => NOW },
  );
  assert.equal(me.status, 200);
  assert.deepEqual(await me.json(), {
    user: { id: '1234567', login: 'jason', avatar: 'https://avatars.example/jason.png' },
  });

  const logout = await AUTH_POST(
    new Request(`${BASE}/api/auth/logout`, { method: 'POST', headers: { origin: BASE } }),
    deps(),
  );
  assert.equal(logout.status, 200);
  assert.deepEqual(await logout.json(), { ok: true });
  assert.ok(
    logout.headers
      .getSetCookie()
      .some((value) => value.startsWith(`${SESSION_COOKIE}=`) && value.includes('Max-Age=0')),
  );
});

test('unknown auth subpaths get 404 and each known path keeps its handler method rules', async () => {
  for (const path of [
    '/api/auth',
    '/api/auth/',
    '/api/auth/unknown',
    '/api/auth/login/extra',
    '/api/auth/login%2Fextra',
    '/api/auth/%E0%A4%A',
    '/api/auth/LOGIN',
  ]) {
    for (const [method, call] of [
      ['GET', AUTH_GET],
      ['POST', AUTH_POST],
    ] as const) {
      const response = await call(new Request(`${BASE}${path}`, { method }), deps());
      assert.equal(response.status, 404, `${method} ${path}`);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await response.json(), { ok: false, error: 'Not found.' });
    }
  }

  const wrongLoginMethod = await AUTH_POST(new Request(`${BASE}/api/auth/login`, { method: 'POST' }), deps());
  assert.equal(wrongLoginMethod.status, 405);
  assert.equal(wrongLoginMethod.headers.get('allow'), 'GET');
  assert.equal((await wrongLoginMethod.json()).error, 'Use GET to sign in.');

  const wrongCallbackMethod = await AUTH_POST(
    new Request(`${BASE}/api/auth/callback`, { method: 'POST' }),
    deps(),
  );
  assert.equal(wrongCallbackMethod.status, 405);
  assert.equal(wrongCallbackMethod.headers.get('allow'), 'GET');
  assert.match(clearedStateCookie(wrongCallbackMethod) ?? '', /Max-Age=0/);

  const wrongLogoutMethod = await AUTH_GET(new Request(`${BASE}/api/auth/logout`), deps());
  assert.equal(wrongLogoutMethod.status, 405);
  assert.equal(wrongLogoutMethod.headers.get('allow'), 'POST');
  assert.equal((await wrongLogoutMethod.json()).error, 'Use POST to sign out.');

  const wrongMeMethod = await AUTH_POST(new Request(`${BASE}/api/auth/me`, { method: 'POST' }), {
    sessionSecret: SECRET,
    baseUrl: BASE,
    now: () => NOW,
  });
  assert.equal(wrongMeMethod.status, 405);
  assert.equal(wrongMeMethod.headers.get('allow'), 'GET');
});

test('the api folder has one auth function and stays within the Vercel Hobby function limit', () => {
  const apiRoot = fileURLToPath(new URL('../api', import.meta.url));
  const walk = (dir: string, prefix = ''): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      return entry.isDirectory() ? walk(`${dir}/${entry.name}`, path) : [path];
    });
  const files = walk(apiRoot).sort();
  assert.ok(files.length <= 12, `found ${files.length} Serverless Functions under api/`);
  assert.deepEqual(
    files.filter((file) => file.startsWith('auth/')),
    ['auth/[...path].ts'],
    'all auth routes share one catch-all function',
  );
  for (const old of ['auth/login.ts', 'auth/callback.ts', 'auth/logout.ts', 'auth/me.ts']) {
    assert.equal(files.includes(old), false, `${old} must stay deleted`);
  }
});
