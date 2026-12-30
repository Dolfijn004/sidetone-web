import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GET as LOGIN } from '../api/auth/login.ts';
import { GET as CALLBACK } from '../api/auth/callback.ts';
import { POST as LOGOUT } from '../api/auth/logout.ts';
import { GET as ME } from '../api/auth/me.ts';
import { SESSION_COOKIE, STATE_COOKIE, parseCookies, verifySessionToken } from '../src/lib/session.ts';

const SECRET = 'test-session-secret';
const CLIENT_ID = 'client-id-test';
const CLIENT_SECRET = 'client-secret-test';
const BASE = 'https://sidetone-web.vercel.app';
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

async function startLogin(returnTo?: string, extra: Record<string, unknown> = {}) {
  const url = new URL(`${BASE}/api/auth/login`);
  if (returnTo !== undefined) url.searchParams.set('returnTo', returnTo);
  const response = await LOGIN(new Request(url.toString()), deps(extra));
  const setCookie = response.headers.getSetCookie();
  const stateCookie = setCookie[0]?.split(';')[0] ?? '';
  const location = new URL(response.headers.get('location') ?? '');
  return { response, stateCookie, state: location.searchParams.get('state') ?? '', location, setCookie };
}

test('login redirects to GitHub with client id, callback URL and state, and sets a short state cookie', async () => {
  const { response, stateCookie, state, location, setCookie } = await startLogin('/submit');
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(location.origin, 'https://github.com');
  assert.equal(location.pathname, '/login/oauth/authorize');
  assert.equal(location.searchParams.get('client_id'), CLIENT_ID);
  assert.equal(location.searchParams.get('redirect_uri'), `${BASE}/api/auth/callback`);
  assert.equal(location.searchParams.get('state'), state);
  assert.equal(location.searchParams.get('scope'), null);
  assert.ok(!response.headers.get('location')?.includes(CLIENT_SECRET));
  assert.equal(setCookie.length, 1);
  assert.ok(stateCookie.startsWith(`${STATE_COOKIE}=`));
  const cookieHeader = setCookie[0];
  assert.match(cookieHeader, /Path=\/api\/auth/);
  assert.match(cookieHeader, /HttpOnly/);
  assert.match(cookieHeader, /Secure/);
  assert.match(cookieHeader, /SameSite=Lax/);
  assert.match(cookieHeader, /Max-Age=600/);
  const cookieValue = decodeURIComponent(stateCookie.slice(`${STATE_COOKIE}=`.length));
  assert.ok(cookieValue.startsWith(`${state}.`));
});

test('login sanitises returnTo so it cannot redirect to another site', async () => {
  for (const [input, expected] of [
    ['//evil.com/path', '/'],
    ['https://evil.com/path', '/'],
    ['/\\evil.com', '/'],
    ['', '/'],
    ['/account/submissions?x=1', '/account/submissions?x=1'],
  ] as const) {
    const { stateCookie } = await startLogin(input);
    const cookieValue = stateCookie.slice(`${STATE_COOKIE}=`.length);
    const encoded = cookieValue.split('.')[1];
    const decoded = Buffer.from(encoded, 'base64url').toString('utf8');
    assert.equal(decoded, expected, `returnTo ${input}`);
  }
});

test('login returns 503 when the OAuth settings are missing and 405 for other methods', async () => {
  const missing = await LOGIN(new Request(`${BASE}/api/auth/login`), {
    clientId: null,
    clientSecret: null,
    sessionSecret: null,
  });
  assert.equal(missing.status, 503);
  assert.equal((await missing.json()).ok, false);
  const wrongMethod = await LOGIN(new Request(`${BASE}/api/auth/login`, { method: 'POST' }), deps());
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'GET');
});

test('callback checks state, exchanges the code once, reads the user and sets the session cookie', async () => {
  const calls: FetchCall[] = [];
  const fetchImpl = fakeGithub({ calls });
  const login = await startLogin('/account/submissions', { fetch: fetchImpl });
  const callback = await CALLBACK(
    new Request(`${BASE}/api/auth/callback?code=gh-code&state=${login.state}`, {
      headers: { cookie: login.stateCookie },
    }),
    deps({ fetch: fetchImpl }),
  );
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get('location'), '/account/submissions');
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
  assert.equal(calls[1].url, 'https://api.github.com/user');
  const userHeaders = calls[1].init?.headers as Record<string, string>;
  assert.equal(userHeaders.authorization, 'Bearer gho_secret_token');
});

test('callback refuses a missing, wrong or stale state and a missing code with 400', async () => {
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
  }
  assert.equal(fetched, 0);
});

test('callback returns 502 when GitHub fails, never sets a session and does not leak secrets', async () => {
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
    const text = await response.text();
    assert.ok(!text.includes(CLIENT_SECRET));
    assert.ok(!text.includes('gho_secret_token'));
  }
});

test('callback returns 503 when sign-in is not set up', async () => {
  const response = await CALLBACK(new Request(`${BASE}/api/auth/callback?code=abc&state=x`), {
    clientId: null,
    clientSecret: null,
    sessionSecret: null,
  });
  assert.equal(response.status, 503);
  assert.match(response.headers.get('content-type') ?? '', /text\/html/);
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
    now: () => NOW,
  });
  assert.equal(signedIn.status, 200);
  assert.equal(signedIn.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await signedIn.json(), {
    user: { id: '1234567', login: 'jason', avatar: 'https://avatars.example/jason.png' },
  });

  const signedOut = await ME(new Request(`${BASE}/api/auth/me`), { sessionSecret: SECRET, now: () => NOW });
  assert.deepEqual(await signedOut.json(), { user: null });

  const badCookie = await ME(
    new Request(`${BASE}/api/auth/me`, { headers: { cookie: `${SESSION_COOKIE}=forged.value` } }),
    { sessionSecret: SECRET, now: () => NOW },
  );
  assert.deepEqual(await badCookie.json(), { user: null });

  const noSecret = await ME(new Request(`${BASE}/api/auth/me`, { headers: { cookie: sessionCookie } }), {
    sessionSecret: null,
    now: () => NOW,
  });
  assert.deepEqual(await noSecret.json(), { user: null });

  const wrongMethod = await ME(new Request(`${BASE}/api/auth/me`, { method: 'POST' }), { sessionSecret: SECRET });
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'GET');
});

test('logout clears the session cookie and refuses a cross-site origin', async () => {
  const ok = await LOGOUT(new Request(`${BASE}/api/auth/logout`, { method: 'POST' }), deps());
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true });
  const cleared = ok.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  assert.ok(cleared);
  assert.match(cleared, /Max-Age=0/);
  assert.match(cleared, /Path=\//);

  const sameOrigin = await LOGOUT(
    new Request(`${BASE}/api/auth/logout`, { method: 'POST', headers: { origin: BASE } }),
    deps(),
  );
  assert.equal(sameOrigin.status, 200);

  const crossSite = await LOGOUT(
    new Request(`${BASE}/api/auth/logout`, { method: 'POST', headers: { origin: 'https://evil.example' } }),
    deps(),
  );
  assert.equal(crossSite.status, 403);
  assert.equal(crossSite.headers.getSetCookie().some((c) => c.startsWith(`${SESSION_COOKIE}=`)), false);

  const wrongMethod = await LOGOUT(new Request(`${BASE}/api/auth/logout`), deps());
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'POST');
});
