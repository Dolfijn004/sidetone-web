import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, PUT } from '../api/account/submissions/[id].ts';
import { GET as ACCOUNT_LIST } from '../api/account/submissions.ts';
import { POST as REVIEW_STATUS } from '../api/review/status.ts';
import { GET as GET_THEMES } from '../api/themes/index.ts';
import { GET as GET_THEME_FILE } from '../api/themes/[id]/file.ts';
import { ALLOWED_COLOR_TOKENS } from '../src/lib/themeFile.ts';
import {
  SubmitRequestError,
  updateSubmission,
  type ThemeSubmission,
} from '../src/lib/submitTheme.ts';
import {
  createBlobThemeStore,
  type StoredThemeMeta,
} from '../src/lib/themeStore.ts';
import { MemoryThemeStore } from './helpers/memoryStore.ts';
import { TEST_SESSION_SECRET, sessionCookieHeader } from './helpers/session.ts';

const SECRET = TEST_SESSION_SECRET;
const REVIEW_KEY = 'test-review-key';
const ALICE = { uid: '111111', login: 'alice', avatar: '' };
const BOB = { uid: '222222', login: 'bob', avatar: '' };
const NOW = new Date('2026-12-30T12:00:00.000Z');

const ID_PENDING = 'a'.repeat(32);
const ID_REJECTED = 'b'.repeat(32);
const ID_APPROVED = 'c'.repeat(32);
const ID_BOB = 'd'.repeat(32);
const ID_UNOWNED = 'e'.repeat(32);
const ID_UNKNOWN = 'f'.repeat(32);

const FULL_TOKENS = Object.fromEntries(ALLOWED_COLOR_TOKENS.map((token) => [token, '#112233']));

function themeFile(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    format: 'sidetone-theme',
    version: 2,
    name: 'Harbor Two',
    base: 'dark',
    tokens: { ...FULL_TOKENS },
    ...overrides,
  });
}

function cookieFor(user: { uid: string; login: string; avatar: string }): string {
  return sessionCookieHeader(user, NOW.getTime(), SECRET);
}

function meta(id: string, status: StoredThemeMeta['status'], extra: Partial<StoredThemeMeta> = {}): StoredThemeMeta {
  return {
    id,
    status,
    uploadedAt: '2026-12-29T10:00:00.000Z',
    themeName: 'Harbor',
    maker: 'alice',
    description: 'Calm blue.',
    tags: ['Dark'],
    fileName: 'harbor.sbtheme',
    fileSize: 1234,
    theme: { name: 'Harbor', version: 2, base: 'dark' },
    owner: { provider: 'github', id: ALICE.uid, login: ALICE.login },
    kind: 'theme',
    ...extra,
  };
}

type UpdateRequestOptions = {
  user?: typeof ALICE | null;
  fields?: Record<string, string | string[]>;
  file?: { name: string; content: string } | null;
  origin?: string | null;
  method?: string;
  url?: string;
  headers?: Record<string, string>;
};

function updateRequest(id: string, options: UpdateRequestOptions = {}): Request {
  const fields = options.fields ?? {
    themeName: 'Harbor Two',
    maker: 'Fake Maker',
    description: 'New colours.',
    tags: ['Dark', 'Calm'],
  };
  const form = new FormData();
  form.set('owner', '{"provider":"github","id":"999999","login":"evil"}');
  form.set('status', 'approved');
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) for (const entry of value) form.append(key, entry);
    else form.set(key, value);
  }
  if (options.file !== null) {
    const picked = options.file ?? {
      name: 'harbor-two.sbtheme',
      content: themeFile(),
    };
    form.set('file', new File([picked.content], picked.name, { type: 'application/json' }));
  }
  const headers: Record<string, string> = {};
  const origin = options.origin === undefined ? 'http://localhost' : options.origin;
  if (origin) headers.origin = origin;
  const user = options.user === undefined ? ALICE : options.user;
  if (user) headers.cookie = cookieFor(user);
  Object.assign(headers, options.headers ?? {});
  return new Request(options.url ?? `http://localhost/api/account/submissions/${id}`, {
    method: options.method ?? 'PUT',
    body: form,
    headers,
  });
}

function deps(store: MemoryThemeStore, extra: Record<string, unknown> = {}) {
  return { store, sessionSecret: SECRET, now: () => NOW, ...extra };
}

test('an owner updates a rejected submission in place: same id, pending, new fields, feedback kept', async () => {
  const store = new MemoryThemeStore();
  const oldFeedbackAt = '2026-12-29T09:00:00.000Z';
  store.addMeta(
    meta(ID_REJECTED, 'rejected', {
      themeName: 'Harbor',
      description: 'Old line.',
      maker: 'old-login',
      feedback: 'The muted text colour is too faint.',
      feedbackAt: oldFeedbackAt,
    }),
  );
  store.addFile(ID_REJECTED, '{"old":true}');

  const newContent = themeFile();
  const response = await PUT(updateRequest(ID_REJECTED), deps(store));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.submission.id, ID_REJECTED);
  assert.equal(body.submission.status, 'pending');
  assert.equal(body.submission.themeName, 'Harbor Two');
  assert.equal(body.submission.description, 'New colours.');
  assert.deepEqual(body.submission.tags, ['Dark', 'Calm']);
  assert.equal(body.submission.feedback, 'The muted text colour is too faint.');
  assert.equal(body.submission.feedbackAt, oldFeedbackAt);
  assert.equal('owner' in body.submission, false);
  assert.equal('theme' in body.submission, false);
  assert.equal('filePath' in body.submission, false);

  const saved = store.metas.get(ID_REJECTED);
  assert.ok(saved);
  assert.equal(saved.id, ID_REJECTED, 'same submission id');
  assert.equal(saved.status, 'pending');
  assert.equal(saved.uploadedAt, '2026-12-29T10:00:00.000Z', 'original upload time stays');
  assert.deepEqual(saved.owner, { provider: 'github', id: ALICE.uid, login: ALICE.login });
  assert.equal(saved.maker, 'old-login', 'the stored maker snapshot stays; the form maker is ignored');
  assert.equal(saved.kind, 'theme');
  assert.equal(saved.themeName, 'Harbor Two');
  assert.equal(saved.description, 'New colours.');
  assert.deepEqual(saved.tags, ['Dark', 'Calm']);
  assert.equal(saved.fileName, 'harbor-two.sbtheme');
  assert.equal(saved.fileSize, new TextEncoder().encode(newContent).byteLength);
  assert.deepEqual(saved.theme, { name: 'Harbor Two', version: 2, base: 'dark' });
  assert.equal(saved.feedback, 'The muted text colour is too faint.', 'feedback kept');
  assert.equal(saved.feedbackAt, oldFeedbackAt, 'feedbackAt kept');
  const serialized = JSON.stringify(saved);
  assert.ok(!serialized.includes('evil'));
  assert.ok(!serialized.includes('Fake Maker'));
  assert.equal(saved.status, 'pending', 'a form status field is ignored');
  assert.equal(store.files.get(ID_REJECTED), newContent);

  // The owner downloads the new file and sees the updated item on the account list.
  const download = await GET_THEME_FILE(
    new Request(`http://localhost/api/themes/${ID_REJECTED}/file`, {
      headers: { cookie: cookieFor(ALICE) },
    }),
    deps(store),
  );
  assert.equal(download.status, 200);
  assert.equal(await download.text(), newContent);

  const list = await ACCOUNT_LIST(
    new Request('http://localhost/api/account/submissions', {
      headers: { cookie: cookieFor(ALICE) },
    }),
    deps(store),
  );
  assert.equal(list.status, 200);
  const listed = (await list.json()).find((entry: { id: string }) => entry.id === ID_REJECTED);
  assert.equal(listed.status, 'pending');
  assert.equal(listed.description, 'New colours.');
  assert.equal(listed.feedback, 'The muted text colour is too faint.');
});

test('updating a pending submission keeps it pending, can clear the description and keeps feedback', async () => {
  const store = new MemoryThemeStore();
  store.addMeta(
    meta(ID_PENDING, 'pending', {
      description: 'Old line.',
      feedback: 'Earlier note.',
      feedbackAt: '2026-12-29T08:00:00.000Z',
    }),
  );
  store.addFile(ID_PENDING, '{"old":true}');

  const response = await handleUpdate(
    updateRequest(ID_PENDING, { fields: { themeName: 'Harbor Two', tags: ['Light'] } }),
    deps(store),
  );
  assert.equal(response.status, 200);
  const saved = store.metas.get(ID_PENDING);
  assert.ok(saved);
  assert.equal(saved.status, 'pending');
  assert.equal('description' in saved, false, 'an empty description removes the old one');
  assert.deepEqual(saved.tags, ['Light']);
  assert.equal(saved.feedback, 'Earlier note.');
  assert.equal(saved.feedbackAt, '2026-12-29T08:00:00.000Z');
  assert.equal(store.files.get(ID_PENDING), themeFile());
});

test('only the owner may update: another account, signed-out, unknown and unowned all fail unchanged', async () => {
  const store = new MemoryThemeStore();
  store.addMeta(meta(ID_PENDING, 'pending'));
  store.addFile(ID_PENDING, '{"old":true}');
  store.addMeta(meta(ID_BOB, 'pending', { owner: { provider: 'github', id: BOB.uid, login: BOB.login } }));
  store.addFile(ID_BOB, '{"bob":true}');
  store.addMeta(meta(ID_UNOWNED, 'pending', { owner: undefined }));
  store.addFile(ID_UNOWNED, '{"unowned":true}');
  const before = JSON.stringify(store.metas.get(ID_PENDING));
  const beforeFile = store.files.get(ID_PENDING);
  const d = deps(store);

  const bob = await PUT(updateRequest(ID_PENDING, { user: BOB }), d);
  assert.equal(bob.status, 404);
  assert.equal((await bob.json()).error, 'Submission not found.');
  assert.equal(JSON.stringify(store.metas.get(ID_PENDING)), before);
  assert.equal(store.files.get(ID_PENDING), beforeFile);

  // A wrong content type does not reveal that the id exists to another account.
  const bobBadType = await handleUpdate(
    new Request(`http://localhost/api/account/submissions/${ID_PENDING}`, {
      method: 'PUT',
      headers: { cookie: cookieFor(BOB), origin: 'http://localhost', 'content-type': 'application/json' },
      body: '{}',
    }),
    d,
  );
  assert.equal(bobBadType.status, 404);

  const signedOut = await PUT(updateRequest(ID_PENDING, { user: null }), d);
  assert.equal(signedOut.status, 401);
  assert.match((await signedOut.json()).error, /sign in with github/i);

  const unknown = await PUT(updateRequest(ID_UNKNOWN), d);
  assert.equal(unknown.status, 404);

  const unowned = await PUT(updateRequest(ID_UNOWNED), d);
  assert.equal(unowned.status, 404);
  assert.equal(store.files.get(ID_UNOWNED), '{"unowned":true}');

  const badId = await PUT(updateRequest('not-an-id'), d);
  assert.equal(badId.status, 404);

  const wrongMethod = await handleUpdate(updateRequest(ID_PENDING, { method: 'POST' }), d);
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'PUT');

  const wrongOrigin = await PUT(updateRequest(ID_PENDING, { origin: 'https://evil.example' }), d);
  assert.equal(wrongOrigin.status, 403);
  assert.match((await wrongOrigin.json()).error, /from this site/i);

  const missingOrigin = await PUT(updateRequest(ID_PENDING, { origin: null }), d);
  assert.equal(missingOrigin.status, 403);

  const noSecret = await PUT(updateRequest(ID_PENDING), { store, sessionSecret: null, now: () => NOW });
  assert.equal(noSecret.status, 503);

  const remote = 'https://sidetone.example';
  const noBase = await PUT(
    updateRequest(ID_PENDING, { url: `${remote}/api/account/submissions/${ID_PENDING}`, origin: remote }),
    { store, sessionSecret: SECRET, now: () => NOW, baseUrl: null },
  );
  assert.equal(noBase.status, 503);
  assert.equal(JSON.stringify(store.metas.get(ID_PENDING)), before);
  assert.equal(store.files.get(ID_PENDING), beforeFile);
});

test('an approved submission cannot be updated and stays untouched', async () => {
  const store = new MemoryThemeStore();
  store.addMeta(meta(ID_APPROVED, 'approved', { feedback: 'Looks great.' }));
  store.addFile(ID_APPROVED, '{"approved":true}');
  const before = JSON.stringify(store.metas.get(ID_APPROVED));

  const response = await PUT(updateRequest(ID_APPROVED), deps(store));
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /already approved/i);
  assert.equal(JSON.stringify(store.metas.get(ID_APPROVED)), before);
  assert.equal(store.files.get(ID_APPROVED), '{"approved":true}');
});

test('an invalid file or field is rejected and the old file and meta stay in place', async () => {
  const cases: Array<{ label: string; options: UpdateRequestOptions; status: number; pattern?: RegExp }> = [
    {
      label: 'invalid JSON file',
      options: { file: { name: 'harbor-two.sbtheme', content: '{ "format": ' } },
      status: 400,
      pattern: /not accepted/i,
    },
    {
      label: 'invalid theme fields in file',
      options: { file: { name: 'harbor-two.sbtheme', content: themeFile({ tokens: { '--bg': '#112233' } }) } },
      status: 400,
    },
    {
      label: 'wrong extension',
      options: { file: { name: 'harbor-two.txt', content: themeFile() } },
      status: 415,
      pattern: /\.sbtheme/i,
    },
    {
      label: 'missing file',
      options: { file: null },
      status: 400,
      pattern: /choose a \.sbtheme file/i,
    },
    {
      label: 'empty theme name',
      options: { fields: { themeName: '', tags: ['Dark'] } },
      status: 400,
      pattern: /theme name/i,
    },
    {
      label: 'bad tag',
      options: { fields: { themeName: 'Harbor Two', tags: ['Bogus'] } },
      status: 400,
      pattern: /tags only from the list/i,
    },
    {
      label: 'too many tags',
      options: { fields: { themeName: 'Harbor Two', tags: ['Dark', 'Light', 'Calm', 'Minimal'] } },
      status: 400,
      pattern: /at most 3/i,
    },
    {
      label: 'oversized file',
      options: { file: { name: 'harbor-two.sbtheme', content: 'x'.repeat(65 * 1024) } },
      status: 413,
      pattern: /64 KB/i,
    },
  ];

  for (const entry of cases) {
    const store = new MemoryThemeStore();
    store.addMeta(
      meta(ID_REJECTED, 'rejected', {
        feedback: 'Fix the contrast.',
        feedbackAt: '2026-12-29T09:00:00.000Z',
      }),
    );
    store.addFile(ID_REJECTED, '{"old":true}');
    const before = JSON.stringify(store.metas.get(ID_REJECTED));

    const response = await PUT(updateRequest(ID_REJECTED, entry.options), deps(store));
    assert.equal(response.status, entry.status, entry.label);
    const body = await response.json();
    assert.equal(body.ok, false, entry.label);
    if (entry.pattern) assert.match(body.error, entry.pattern, entry.label);
    if (entry.label === 'invalid JSON file' || entry.label === 'invalid theme fields in file') {
      assert.ok(Array.isArray(body.fileErrors), entry.label);
    }
    assert.equal(JSON.stringify(store.metas.get(ID_REJECTED)), before, entry.label);
    assert.equal(store.files.get(ID_REJECTED), '{"old":true}', entry.label);
  }
});

test('replacing does not count against the pending or daily submit quota', async () => {
  const store = new MemoryThemeStore();
  for (let i = 0; i < 5; i += 1) {
    const id = i.toString(16).padStart(32, '0');
    store.addMeta(
      meta(id, 'pending', {
        uploadedAt: '2026-12-30T11:00:00.000Z',
        owner: { provider: 'github', id: ALICE.uid, login: ALICE.login },
      }),
    );
  }
  for (let i = 0; i < 20; i += 1) {
    const id = (100 + i).toString(16).padStart(32, '0');
    store.addMeta(
      meta(id, 'approved', {
        uploadedAt: '2026-12-30T11:00:00.000Z',
        owner: { provider: 'github', id: ALICE.uid, login: ALICE.login },
      }),
    );
  }
  store.addMeta(
    meta(ID_REJECTED, 'rejected', {
      uploadedAt: '2026-12-20T11:00:00.000Z',
      owner: { provider: 'github', id: ALICE.uid, login: ALICE.login },
      feedback: 'Try again.',
    }),
  );
  store.addFile(ID_REJECTED, '{"old":true}');

  const response = await PUT(updateRequest(ID_REJECTED), deps(store));
  assert.equal(response.status, 200);
  assert.equal(store.metas.get(ID_REJECTED)?.status, 'pending');
  const pendingCount = [...store.metas.values()].filter((entry) => entry.status === 'pending').length;
  assert.equal(pendingCount, 6, 'the rejected submission moved to pending without a quota block');
});
