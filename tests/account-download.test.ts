import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleSubmit, MAX_DAILY_SUBMISSIONS, MAX_PENDING_SUBMISSIONS } from '../api/submit.ts';
import { GET as ACCOUNT_LIST } from '../api/account/submissions.ts';
import { GET as GET_THEME_FILE } from '../api/themes/[id]/file.ts';
import { ALLOWED_COLOR_TOKENS } from '../src/lib/themeFile.ts';
import { SESSION_COOKIE, createSessionToken } from '../src/lib/session.ts';
import type { StoredThemeMeta } from '../src/lib/themeStore.ts';
import { MemoryThemeStore } from './helpers/memoryStore.ts';
import { TEST_SESSION_SECRET, sessionCookieHeader } from './helpers/session.ts';

const SECRET = TEST_SESSION_SECRET;
const ALICE = { uid: '111111', login: 'alice', avatar: '' };
const BOB = { uid: '222222', login: 'bob', avatar: '' };
const NOW = new Date('2026-12-30T12:00:00.000Z');

const ID_APPROVED_A = 'a'.repeat(32);
const ID_PENDING_A = 'b'.repeat(32);
const ID_REJECTED_A = 'c'.repeat(32);
const ID_PENDING_B = 'd'.repeat(32);
const ID_PENDING_UNOWNED = 'e'.repeat(32);
const ID_APPROVED_UNOWNED = 'f'.repeat(32);
const ID_UNKNOWN = '9'.repeat(32);

const FULL_TOKENS = Object.fromEntries(ALLOWED_COLOR_TOKENS.map((token) => [token, '#112233']));
const THEME_FILE = JSON.stringify({
  format: 'sidetone-theme',
  version: 2,
  name: 'Harbor',
  base: 'dark',
  tokens: { ...FULL_TOKENS },
});

function cookieFor(user: { uid: string; login: string; avatar: string }, secret = SECRET): string {
  return sessionCookieHeader(user, NOW.getTime(), secret);
}

function submitRequest(options: {
  user?: typeof ALICE | null;
  extraFields?: Record<string, string>;
  url?: string;
  fileContent?: string;
  origin?: string | null;
} = {}): Request {
  const form = new FormData();
  form.set('themeName', 'Harbor');
  form.set('maker', 'Fake Maker');
  form.set('owner', '{"provider":"github","id":"999999","login":"evil"}');
  for (const [key, value] of Object.entries(options.extraFields ?? {})) form.set(key, value);
  form.append('tags', 'Dark');
  form.set('file', new File([options.fileContent ?? THEME_FILE], 'harbor.sbtheme', { type: 'application/json' }));
  const headers: Record<string, string> = {};
  const origin = options.origin === undefined ? 'http://localhost' : options.origin;
  if (origin) headers.origin = origin;
  const user = options.user === undefined ? ALICE : options.user;
  if (user) headers.cookie = cookieFor(user);
  return new Request(options.url ?? 'http://localhost/api/submit', { method: 'POST', body: form, headers });
}

function meta(id: string, status: StoredThemeMeta['status'], extra: Partial<StoredThemeMeta> = {}): StoredThemeMeta {
  return {
    id,
    status,
    uploadedAt: '2026-12-30T10:00:00.000Z',
    themeName: `Theme ${id.slice(0, 1)}`,
    maker: 'Maker',
    tags: ['Dark'],
    fileName: 'harbor.sbtheme',
    fileSize: 3072,
    theme: { name: 'Theme', version: 2, base: 'dark' },
    ...extra,
  };
}

test('submit requires a session: signed out gets 401 and stores nothing', async () => {
  const store = new MemoryThemeStore();
  const response = await handleSubmit(submitRequest({ user: null }), {
    sessionSecret: SECRET,
    store,
    now: () => NOW,
  });
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /sign in with github/i);
  assert.equal(store.metas.size, 0);
});

test('submit gets 503 when SESSION_SECRET is not set and stores nothing', async () => {
  const store = new MemoryThemeStore();
  const response = await handleSubmit(submitRequest(), {
    sessionSecret: null,
    store,
    now: () => NOW,
  });
  assert.equal(response.status, 503);
  assert.equal(store.metas.size, 0);
});

test('submit takes the owner and maker from the signed cookie, never from the form', async () => {
  const store = new MemoryThemeStore();
  const response = await handleSubmit(submitRequest(), {
    sessionSecret: SECRET,
    store,
    now: () => NOW,
    makeId: () => '1'.repeat(32),
  });
  assert.equal(response.status, 201);
  const stored = store.metas.get('1'.repeat(32));
  assert.ok(stored);
  assert.deepEqual(stored.owner, { provider: 'github', id: ALICE.uid, login: ALICE.login });
  assert.equal(stored.kind, 'theme');
  assert.equal(stored.maker, 'alice');
  assert.ok(!JSON.stringify(stored).includes('evil'));
  assert.ok(!JSON.stringify(stored).includes('Fake Maker'));
});

test('submit refuses a missing or foreign Origin with 403 and stores nothing', async () => {
  for (const origin of [null, 'https://evil.example', 'null'] as const) {
    const store = new MemoryThemeStore();
    const response = await handleSubmit(submitRequest({ origin }), {
      sessionSecret: SECRET,
      store,
      now: () => NOW,
    });
    assert.equal(response.status, 403, String(origin));
    assert.match((await response.json()).error, /from this site/i);
    assert.equal(store.metas.size, 0);
  }
});

test('submit uses AUTH_BASE_URL for the Origin check and needs it off localhost', async () => {
  const base = 'https://sidetone-web.vercel.app';
  const store = new MemoryThemeStore();
  const allowed = await handleSubmit(
    submitRequest({ url: `${base}/api/submit`, origin: base }),
    { sessionSecret: SECRET, store, baseUrl: base, now: () => NOW, makeId: () => '1'.repeat(32) },
  );
  assert.equal(allowed.status, 201);
  assert.equal(store.metas.size, 1);

  const wrongOrigin = await handleSubmit(
    submitRequest({ url: `${base}/api/submit`, origin: 'http://localhost' }),
    { sessionSecret: SECRET, store: new MemoryThemeStore(), baseUrl: base, now: () => NOW },
  );
  assert.equal(wrongOrigin.status, 403);

  const missingBase = await handleSubmit(
    submitRequest({ url: `${base}/api/submit`, origin: base }),
    { sessionSecret: SECRET, store: new MemoryThemeStore(), baseUrl: null, now: () => NOW },
  );
  assert.equal(missingBase.status, 503);
});

test('a session signed with another secret is refused with 401', async () => {
  const store = new MemoryThemeStore();
  const request = submitRequest();
  request.headers.set('cookie', cookieFor(ALICE, 'another-secret'));
  const response = await handleSubmit(request, {
    sessionSecret: SECRET,
    store,
    now: () => NOW,
  });
  assert.equal(response.status, 401);
  assert.equal(store.metas.size, 0);
});

test('submit enforces the per-account pending and daily quota with 429', async () => {
  const baseDeps = {
    sessionSecret: SECRET,
    now: () => NOW,
  };

  // 5 pending for Bob must not block Alice.
  const bobStore = new MemoryThemeStore();
  for (let i = 0; i < MAX_PENDING_SUBMISSIONS; i += 1) {
    bobStore.addMeta(meta(i.toString(16).padStart(32, '0'), 'pending', { owner: { provider: 'github', id: BOB.uid, login: BOB.login } }));
  }
  const aliceAllowed = await handleSubmit(submitRequest(), { ...baseDeps, store: bobStore });
  assert.equal(aliceAllowed.status, 201);
  assert.equal(bobStore.metas.size, MAX_PENDING_SUBMISSIONS + 1);

  const pendingFull = new MemoryThemeStore();
  for (let i = 0; i < MAX_PENDING_SUBMISSIONS; i += 1) {
    pendingFull.addMeta(meta(i.toString(16).padStart(32, '0'), 'pending', { owner: { provider: 'github', id: ALICE.uid, login: ALICE.login } }));
  }
  const blockedPending = await handleSubmit(submitRequest(), { ...baseDeps, store: pendingFull });
  assert.equal(blockedPending.status, 429);
  assert.match((await blockedPending.json()).error, /waiting for review/i);
  assert.equal(pendingFull.metas.size, MAX_PENDING_SUBMISSIONS);

  // 20 submissions within 24 hours, all approved: daily limit blocks a new one.
  const dailyFull = new MemoryThemeStore();
  for (let i = 0; i < MAX_DAILY_SUBMISSIONS; i += 1) {
    dailyFull.addMeta(
      meta(i.toString(16).padStart(32, '0'), 'approved', {
        uploadedAt: '2026-12-30T11:00:00.000Z',
        owner: { provider: 'github', id: ALICE.uid, login: ALICE.login },
      }),
    );
  }
  const blockedDaily = await handleSubmit(submitRequest(), { ...baseDeps, store: dailyFull });
  assert.equal(blockedDaily.status, 429);
  assert.match((await blockedDaily.json()).error, /24 hours/i);
  assert.equal(dailyFull.metas.size, MAX_DAILY_SUBMISSIONS);

  // The same count older than 24 hours no longer counts.
  const oldDaily = new MemoryThemeStore();
  for (let i = 0; i < MAX_DAILY_SUBMISSIONS; i += 1) {
    oldDaily.addMeta(
      meta(i.toString(16).padStart(32, '0'), 'approved', {
        uploadedAt: '2026-12-28T11:00:00.000Z',
        owner: { provider: 'github', id: ALICE.uid, login: ALICE.login },
      }),
    );
  }
  const allowedOld = await handleSubmit(submitRequest(), { ...baseDeps, store: oldDaily });
  assert.equal(allowedOld.status, 201);
  assert.equal(oldDaily.metas.size, MAX_DAILY_SUBMISSIONS + 1);
});

test('quota is checked before the file is parsed and a failing blob list gives a generic 502', async () => {
  const baseDeps = { sessionSecret: SECRET, now: () => NOW };

  const full = new MemoryThemeStore();
  for (let i = 0; i < MAX_PENDING_SUBMISSIONS; i += 1) {
    full.addMeta(
      meta(i.toString(16).padStart(32, '0'), 'pending', {
        owner: { provider: 'github', id: ALICE.uid, login: ALICE.login },
      }),
    );
  }
  // The file is not valid JSON, so a 429 proves the quota check ran first.
  const blocked = await handleSubmit(submitRequest({ fileContent: 'not json' }), { ...baseDeps, store: full });
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).error, /waiting for review/i);
  assert.equal(full.metas.size, MAX_PENDING_SUBMISSIONS);

  const failingList = {
    listMetas: async () => {
      throw new Error('list down');
    },
    readMeta: async () => null,
    writeMeta: async () => undefined,
    readFile: async () => null,
    createSubmission: async () => undefined,
    deleteSubmission: async () => undefined,
  };
  // A 502 (not a file error) proves the quota check ran before the file was parsed.
  const failed = await handleSubmit(submitRequest({ fileContent: 'not json' }), {
    ...baseDeps,
    store: failingList,
  });
  assert.equal(failed.status, 502);
  const body = await failed.json();
  assert.equal(body.ok, false);
  assert.doesNotMatch(body.error, /list down/i);
});

function downloadRequest(id: string, cookie?: string): Request {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  return new Request(`http://localhost/api/themes/${id}/file`, { method: 'GET', headers });
}

function downloadStore(): MemoryThemeStore {
  const store = new MemoryThemeStore();
  const ownerA = { provider: 'github' as const, id: ALICE.uid, login: ALICE.login };
  const ownerB = { provider: 'github' as const, id: BOB.uid, login: BOB.login };
  store.addMeta(meta(ID_APPROVED_A, 'approved', { owner: ownerA, themeName: 'Approved Alice' }));
  store.addFile(ID_APPROVED_A, '{"file":"approved-a"}');
  store.addMeta(meta(ID_PENDING_A, 'pending', { owner: ownerA, themeName: 'Pending Alice' }));
  store.addFile(ID_PENDING_A, '{"file":"pending-a"}');
  store.addMeta(meta(ID_REJECTED_A, 'rejected', { owner: ownerA, themeName: 'Rejected Alice' }));
  store.addFile(ID_REJECTED_A, '{"file":"rejected-a"}');
  store.addMeta(meta(ID_PENDING_B, 'pending', { owner: ownerB, themeName: 'Pending Bob' }));
  store.addFile(ID_PENDING_B, '{"file":"pending-b"}');
  store.addMeta(meta(ID_PENDING_UNOWNED, 'pending', { themeName: 'Old Unowned' }));
  store.addFile(ID_PENDING_UNOWNED, '{"file":"unowned"}');
  store.addMeta(meta(ID_APPROVED_UNOWNED, 'approved', { themeName: 'Approved Unowned' }));
  store.addFile(ID_APPROVED_UNOWNED, '{"file":"approved-unowned"}');
  return store;
}

test('download: approved files are public, pending and rejected files only for the owner, all else 404', async () => {
  const store = downloadStore();
  const cookieA = cookieFor(ALICE);
  const cookieB = cookieFor(BOB);
  const deps = { store, sessionSecret: SECRET, now: () => NOW };

  // Anonymous.
  for (const [id, expected, label] of [
    [ID_APPROVED_A, 200, 'approved with owner'],
    [ID_APPROVED_UNOWNED, 200, 'approved unowned'],
    [ID_PENDING_A, 404, 'pending owned'],
    [ID_REJECTED_A, 404, 'rejected owned'],
    [ID_PENDING_UNOWNED, 404, 'pending unowned'],
    [ID_PENDING_B, 404, 'pending other owner'],
    [ID_UNKNOWN, 404, 'unknown id'],
    ['not-an-id', 404, 'malformed id'],
  ] as const) {
    const response = await GET_THEME_FILE(downloadRequest(id), deps);
    assert.equal(response.status, expected, `anonymous ${label}`);
  }

  // Owner Alice.
  for (const [id, expected, label] of [
    [ID_APPROVED_A, 200, 'approved own'],
    [ID_PENDING_A, 200, 'pending own'],
    [ID_REJECTED_A, 200, 'rejected own'],
    [ID_PENDING_B, 404, 'pending Bob'],
    [ID_PENDING_UNOWNED, 404, 'pending unowned'],
    [ID_APPROVED_UNOWNED, 200, 'approved unowned'],
    [ID_UNKNOWN, 404, 'unknown id'],
  ] as const) {
    const response = await GET_THEME_FILE(downloadRequest(id, cookieA), deps);
    assert.equal(response.status, expected, `alice ${label}`);
  }

  // Owner Bob.
  const ownPending = await GET_THEME_FILE(downloadRequest(ID_PENDING_B, cookieB), deps);
  assert.equal(ownPending.status, 200);
  assert.equal(await ownPending.text(), '{"file":"pending-b"}');
  assert.equal((await GET_THEME_FILE(downloadRequest(ID_PENDING_A, cookieB), deps)).status, 404);
  assert.equal((await GET_THEME_FILE(downloadRequest(ID_PENDING_UNOWNED, cookieB), deps)).status, 404);

  // Owner download keeps the attachment headers and status is checked for every request.
  const ownRejected = await GET_THEME_FILE(downloadRequest(ID_REJECTED_A, cookieA), deps);
  assert.equal(ownRejected.status, 200);
  assert.equal(ownRejected.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(ownRejected.headers.get('content-disposition'), 'attachment; filename="Rejected Alice.sbtheme"');
  assert.equal(ownRejected.headers.get('cache-control'), 'no-store');
  assert.equal(await ownRejected.text(), '{"file":"rejected-a"}');

  // A forged or expired cookie does not count as the owner.
  assert.equal((await GET_THEME_FILE(downloadRequest(ID_PENDING_A, cookieFor(ALICE, 'wrong')), deps)).status, 404);
  const expired = `${SESSION_COOKIE}=${createSessionToken(ALICE, SECRET, NOW.getTime() - 31 * 24 * 60 * 60 * 1000)}`;
  assert.equal((await GET_THEME_FILE(downloadRequest(ID_PENDING_A, expired), deps)).status, 404);

  // No owner field at all means nobody owns it.
  const responseText = await (await GET_THEME_FILE(downloadRequest(ID_PENDING_UNOWNED, cookieA), deps)).json();
  assert.equal(responseText.error, 'Theme not found.');
});

function accountRequest(cookie?: string, method = 'GET'): Request {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  return new Request('http://localhost/api/account/submissions', { method, headers });
}

function accountStore(): MemoryThemeStore {
  const store = new MemoryThemeStore();
  const ownerA = { provider: 'github' as const, id: ALICE.uid, login: ALICE.login };
  const ownerB = { provider: 'github' as const, id: BOB.uid, login: BOB.login };
  store.addMeta(
    meta(ID_APPROVED_A, 'approved', {
      owner: ownerA,
      uploadedAt: '2026-12-30T11:00:00.000Z',
      themeName: 'Moss & Cream',
      tags: ['Dark', 'Calm', 'Bogus'] as never,
      feedback: 'Lovely contrast.',
      feedbackAt: '2026-12-30T11:30:00.000Z',
    }),
  );
  store.addFile(ID_APPROVED_A, '{"file":"secret-body"}');
  store.addMeta(
    meta(ID_PENDING_A, 'pending', {
      owner: ownerA,
      uploadedAt: '2026-12-30T12:00:00.000Z',
      themeName: 'Harbor',
      description: 'Calm blue.',
      feedback: 'Still checking.',
    }),
  );
  store.addFile(ID_PENDING_A, '{"file":"secret-body"}');
  store.addMeta(
    meta(ID_REJECTED_A, 'rejected', {
      owner: ownerA,
      uploadedAt: '2026-12-29T12:00:00.000Z',
      themeName: 'Sakura Dusk',
      feedback: 'Too faint.',
      feedbackAt: '2026-12-29T13:00:00.000Z',
    }),
  );
  store.addFile(ID_REJECTED_A, '{"file":"secret-body"}');
  // Another user's submission and an unowned old one must never show.
  store.addMeta(meta(ID_PENDING_B, 'pending', { owner: ownerB, themeName: 'Bob Theme' }));
  store.addMeta(meta(ID_PENDING_UNOWNED, 'pending', { themeName: 'Unowned Theme' }));
  return store;
}

test('account list requires a session and returns only own submissions without file bodies or owner data', async () => {
  const store = accountStore();
  const deps = { store, sessionSecret: SECRET, now: () => NOW };

  const signedOut = await ACCOUNT_LIST(accountRequest(), deps);
  assert.equal(signedOut.status, 401);
  assert.equal((await signedOut.json()).ok, false);

  const noSecret = await ACCOUNT_LIST(accountRequest(cookieFor(ALICE)), {
    store,
    sessionSecret: null,
    now: () => NOW,
  });
  assert.equal(noSecret.status, 503);

  const response = await ACCOUNT_LIST(accountRequest(cookieFor(ALICE)), deps);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.deepEqual(
    body.map((entry: { id: string }) => entry.id),
    [ID_PENDING_A, ID_APPROVED_A, ID_REJECTED_A],
    'own submissions, newest first',
  );
  assert.ok(!JSON.stringify(body).includes('Bob Theme'));
  assert.ok(!JSON.stringify(body).includes('Unowned Theme'));
  assert.ok(!JSON.stringify(body).includes('secret-body'));

  const [pending, approved, rejected] = body;
  assert.deepEqual(pending, {
    id: ID_PENDING_A,
    kind: 'theme',
    themeName: 'Harbor',
    status: 'pending',
    uploadedAt: '2026-12-30T12:00:00.000Z',
    tags: ['Dark'],
    description: 'Calm blue.',
    fileName: 'harbor.sbtheme',
    fileSize: 3072,
    feedback: 'Still checking.',
    downloadUrl: `/api/themes/${ID_PENDING_A}/file`,
  });
  assert.deepEqual(approved, {
    id: ID_APPROVED_A,
    kind: 'theme',
    themeName: 'Moss & Cream',
    status: 'approved',
    uploadedAt: '2026-12-30T11:00:00.000Z',
    tags: ['Dark', 'Calm'],
    fileName: 'harbor.sbtheme',
    fileSize: 3072,
    feedback: 'Lovely contrast.',
    feedbackAt: '2026-12-30T11:30:00.000Z',
    downloadUrl: `/api/themes/${ID_APPROVED_A}/file`,
    galleryUrl: '/',
  });
  assert.equal('galleryUrl' in rejected, false);
  assert.equal(rejected.feedback, 'Too faint.');
  for (const entry of body) {
    assert.equal('owner' in entry, false);
    assert.equal('theme' in entry, false);
  }
  assert.equal('description' in approved, false, 'no description field when the meta has none');

  const wrongMethod = await ACCOUNT_LIST(accountRequest(cookieFor(ALICE), 'POST'), deps);
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'GET');
});

test('account list defaults old owned records to kind theme and reports storage errors as 502', async () => {
  const store = new MemoryThemeStore();
  store.addMeta(
    meta(ID_PENDING_A, 'pending', {
      owner: { provider: 'github', id: ALICE.uid, login: ALICE.login },
      kind: undefined,
    }),
  );
  const ok = await ACCOUNT_LIST(accountRequest(cookieFor(ALICE)), {
    store,
    sessionSecret: SECRET,
    now: () => NOW,
  });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json())[0].kind, 'theme');

  const failing = {
    listMetas: async () => {
      throw new Error('store down');
    },
    readMeta: async () => null,
    writeMeta: async () => undefined,
    readFile: async () => null,
    deleteSubmission: async () => undefined,
  };
  const failed = await ACCOUNT_LIST(accountRequest(cookieFor(ALICE)), {
    store: failing,
    sessionSecret: SECRET,
    now: () => NOW,
  });
  assert.equal(failed.status, 502);
  assert.doesNotMatch((await failed.json()).error, /store down/);
});
