import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GET as REVIEW_LIST } from '../api/review/list.ts';
import { POST as REVIEW_STATUS } from '../api/review/status.ts';
import { POST as REVIEW_DELETE } from '../api/review/delete.ts';
import { GET as GET_THEMES } from '../api/themes/index.ts';
import { GET as GET_THEME_FILE } from '../api/themes/[id]/file.ts';
import { createBlobThemeStore, type StoredThemeMeta } from '../src/lib/themeStore.ts';
import { normalizeFeedback, MAX_FEEDBACK_LENGTH } from '../src/lib/reviewFeedback.ts';
import { MemoryThemeStore } from './helpers/memoryStore.ts';

const KEY = 'test-review-key';
const ID_A = 'a'.repeat(32);
const ID_B = 'b'.repeat(32);
const NOW = new Date('2026-12-30T13:00:00.000Z');
const OWNER = { provider: 'github' as const, id: '1234567', login: 'jason-gh' };

function meta(id: string, status: StoredThemeMeta['status'], extra: Partial<StoredThemeMeta> = {}): StoredThemeMeta {
  return {
    id,
    status,
    uploadedAt: '2026-12-30T10:00:00.000Z',
    themeName: `Theme ${id.slice(0, 1)}`,
    maker: 'Sam',
    description: 'Calm blue.',
    tags: ['Dark'],
    fileName: 'harbor.sbtheme',
    fileSize: 22,
    theme: { name: 'Theme', version: 2, base: 'dark' },
    owner: OWNER,
    kind: 'theme',
    ...extra,
  };
}

function seed(): MemoryThemeStore {
  const store = new MemoryThemeStore();
  store.addMeta(meta(ID_A, 'pending'));
  store.addFile(ID_A, '{"file":"a"}');
  store.addMeta(meta(ID_B, 'approved', { feedback: 'Older note.', feedbackAt: '2026-12-29T09:00:00.000Z' }));
  store.addFile(ID_B, '{"file":"b"}');
  return store;
}

function statusRequest(body: unknown, key: string | undefined = KEY, raw = false): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (key !== undefined) headers['x-review-key'] = key;
  return new Request('http://localhost/api/review/status', {
    method: 'POST',
    headers,
    body: raw ? String(body) : JSON.stringify(body),
  });
}

function deleteRequest(body: unknown, key: string | null = KEY): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (key !== null) headers['x-review-key'] = key;
  return new Request('http://localhost/api/review/delete', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function listRequest(key = KEY): Request {
  return new Request('http://localhost/api/review/list', { method: 'GET', headers: { 'x-review-key': key } });
}

test('review feedback is stored trimmed with line breaks kept and a feedbackAt time', async () => {
  const store = seed();
  const deps = { store, reviewKey: KEY, now: () => NOW };
  const response = await REVIEW_STATUS(
    statusRequest({ id: ID_A, status: 'rejected', feedback: '  First line.\r\nSecond line.\n\nThird.  ' }),
    deps,
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'rejected');
  assert.equal(body.feedback, 'First line.\nSecond line.\n\nThird.');
  assert.equal(body.feedbackAt, NOW.toISOString());
  assert.equal(store.metas.get(ID_A)?.feedback, 'First line.\nSecond line.\n\nThird.');
  assert.equal(store.metas.get(ID_A)?.feedbackAt, NOW.toISOString());
});

test('bad feedback is refused with 400 and changes nothing', async () => {
  const store = seed();
  const deps = { store, reviewKey: KEY, now: () => NOW };
  const before = JSON.stringify(store.metas.get(ID_A));
  const cases: Array<[unknown, RegExp, string]> = [
    ['a'.repeat(MAX_FEEDBACK_LENGTH + 1), /under 1000/i, 'too long'],
    ['bad\u0007bell', /plain text/i, 'bell control char'],
    ['tab\there', /plain text/i, 'tab'],
    [42, /must be text/i, 'number'],
    [null, /must be text/i, 'null'],
    [['line'], /must be text/i, 'array'],
  ];
  for (const [feedback, pattern, label] of cases) {
    const response = await REVIEW_STATUS(statusRequest({ id: ID_A, status: 'approved', feedback }), deps);
    assert.equal(response.status, 400, label);
    const body = await response.json();
    assert.equal(body.ok, false);
    assert.match(body.error, pattern, label);
    assert.ok(body.fields?.feedback);
  }
  assert.equal(JSON.stringify(store.metas.get(ID_A)), before);

  // Exactly 1000 characters is fine.
  const exact = await REVIEW_STATUS(
    statusRequest({ id: ID_A, status: 'approved', feedback: 'a'.repeat(MAX_FEEDBACK_LENGTH) }),
    deps,
  );
  assert.equal(exact.status, 200);
  assert.equal((await exact.json()).feedback.length, MAX_FEEDBACK_LENGTH);
  assert.equal(MAX_FEEDBACK_LENGTH, 1000);
  assert.deepEqual(normalizeFeedback(''), { ok: true, value: null });
  assert.deepEqual(normalizeFeedback('  hello  '), { ok: true, value: 'hello' });
  assert.equal(normalizeFeedback('\u0000x').ok, false);
});

test('whitespace-only feedback counts as clearing and also removes feedbackAt', async () => {
  assert.deepEqual(normalizeFeedback(''), { ok: true, value: null });
  assert.deepEqual(normalizeFeedback('   '), { ok: true, value: null });
  assert.deepEqual(normalizeFeedback(' \n\t \n '), { ok: true, value: null });
  assert.deepEqual(normalizeFeedback('  hello  '), { ok: true, value: 'hello' });

  for (const whitespace of ['', '   ', ' \n\t \n ']) {
    const store = seed();
    assert.equal(store.metas.get(ID_B)?.feedback, 'Older note.');
    assert.equal(store.metas.get(ID_B)?.feedbackAt, '2026-12-29T09:00:00.000Z');
    const response = await REVIEW_STATUS(
      statusRequest({ id: ID_B, status: 'pending', feedback: whitespace }),
      { store, reviewKey: KEY, now: () => new Date('2027-01-02T00:00:00.000Z') },
    );
    assert.equal(response.status, 200, JSON.stringify(whitespace));
    const body = await response.json();
    assert.equal(body.status, 'pending');
    assert.equal('feedback' in body, false, JSON.stringify(whitespace));
    assert.equal('feedbackAt' in body, false, JSON.stringify(whitespace));
    const saved = store.metas.get(ID_B);
    assert.equal('feedback' in (saved ?? {}), false);
    assert.equal('feedbackAt' in (saved ?? {}), false);
  }
});

test('feedback is kept when omitted, kept on approved and pending, and only an empty message clears it', async () => {
  const store = seed();
  const deps = { store, reviewKey: KEY, now: () => NOW };

  // Set feedback once.
  const first = await REVIEW_STATUS(statusRequest({ id: ID_A, status: 'rejected', feedback: 'Fix the contrast.' }), deps);
  assert.equal(first.status, 200);

  // Omitted feedback keeps the text and its timestamp when the status changes.
  const approved = await REVIEW_STATUS(statusRequest({ id: ID_A, status: 'approved' }), {
    ...deps,
    now: () => new Date('2026-12-31T08:00:00.000Z'),
  });
  const approvedBody = await approved.json();
  assert.equal(approvedBody.status, 'approved');
  assert.equal(approvedBody.feedback, 'Fix the contrast.');
  assert.equal(approvedBody.feedbackAt, NOW.toISOString());

  // Back to pending: Jason chose to keep the feedback.
  const pending = await REVIEW_STATUS(statusRequest({ id: ID_A, status: 'pending' }), deps);
  const pendingBody = await pending.json();
  assert.equal(pendingBody.status, 'pending');
  assert.equal(pendingBody.feedback, 'Fix the contrast.');

  // A new message replaces the old one and gets a new time.
  const replaced = await REVIEW_STATUS(
    statusRequest({ id: ID_A, status: 'rejected', feedback: 'New note.' }),
    { ...deps, now: () => new Date('2027-01-01T00:00:00.000Z') },
  );
  const replacedBody = await replaced.json();
  assert.equal(replacedBody.feedback, 'New note.');
  assert.equal(replacedBody.feedbackAt, '2027-01-01T00:00:00.000Z');

  // An empty message removes the feedback.
  const cleared = await REVIEW_STATUS(statusRequest({ id: ID_A, status: 'rejected', feedback: '   ' }), deps);
  const clearedBody = await cleared.json();
  assert.equal(clearedBody.status, 'rejected');
  assert.equal('feedback' in clearedBody, false);
  assert.equal('feedbackAt' in clearedBody, false);
  assert.equal('feedback' in (store.metas.get(ID_A) ?? {}), false);
  assert.equal('feedbackAt' in (store.metas.get(ID_A) ?? {}), false);
});

test('review list shows owner and feedback; the public themes list never leaks them', async () => {
  const store = seed();
  const deps = { store, reviewKey: KEY, now: () => NOW };
  const list = await REVIEW_LIST(listRequest(), deps);
  assert.equal(list.status, 200);
  const entries = await list.json();
  const entryB = entries.find((entry: { id: string }) => entry.id === ID_B);
  assert.deepEqual(entryB.owner, OWNER);
  assert.equal(entryB.kind, 'theme');
  assert.equal(entryB.feedback, 'Older note.');
  assert.equal(entryB.feedbackAt, '2026-12-29T09:00:00.000Z');

  const publicThemes = await GET_THEMES(new Request('http://localhost/api/themes'), { store });
  assert.equal(publicThemes.status, 200);
  const body = await publicThemes.json();
  assert.equal(body.length, 1);
  const serialized = JSON.stringify(body);
  assert.ok(!serialized.includes('Older note.'));
  assert.ok(!serialized.includes('feedback'));
  assert.ok(!serialized.includes('feedbackAt'));
  assert.ok(!serialized.includes('owner'));
  assert.ok(!serialized.includes('jason-gh'));
  assert.ok(!serialized.includes('1234567'));
  assert.deepEqual(Object.keys(body[0]).sort(), [
    'author',
    'description',
    'downloadUrl',
    'id',
    'name',
    'preview',
    'tags',
    'uploadedAt',
  ]);
});

test('review delete requires the key, validates the id, removes meta and file, and blocks the old download', async () => {
  const store = seed();
  const deps = { store, reviewKey: KEY, now: () => NOW };

  assert.equal((await REVIEW_DELETE(deleteRequest({ id: ID_A }, null), deps)).status, 401);
  assert.equal((await REVIEW_DELETE(deleteRequest({ id: ID_A }, 'wrong'), deps)).status, 401);
  const wrongMethod = await REVIEW_DELETE(
    new Request('http://localhost/api/review/delete', { method: 'GET', headers: { 'x-review-key': KEY } }),
    deps,
  );
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'POST');

  const badJson = await REVIEW_DELETE(
    new Request('http://localhost/api/review/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-review-key': KEY },
      body: '{"id":',
    }),
    deps,
  );
  assert.equal(badJson.status, 400);
  assert.equal((await REVIEW_DELETE(deleteRequest({ id: 'bad id' }), deps)).status, 400);
  assert.equal((await REVIEW_DELETE(deleteRequest({ id: 'A'.repeat(32) }), deps)).status, 400);
  assert.equal((await REVIEW_DELETE(deleteRequest({ id: 'c'.repeat(32) }), deps)).status, 404);
  assert.equal(store.metas.has(ID_A), true);

  const deleted = await REVIEW_DELETE(deleteRequest({ id: ID_A }), deps);
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { ok: true, id: ID_A });
  assert.equal(store.metas.has(ID_A), false);
  assert.equal(store.files.has(ID_A), false);
  assert.equal((await REVIEW_DELETE(deleteRequest({ id: ID_A }), deps)).status, 404);

  const list = await REVIEW_LIST(listRequest(), deps);
  assert.deepEqual(
    (await list.json()).map((entry: { id: string }) => entry.id),
    [ID_B],
  );
  const download = await GET_THEME_FILE(new Request(`http://localhost/api/themes/${ID_A}/file`), {
    store,
    sessionSecret: 'test-secret',
    now: () => NOW,
  });
  assert.equal(download.status, 404);
});

test('deleting an approved submission removes it from the public themes list', async () => {
  const store = seed();
  const deps = { store, reviewKey: KEY, now: () => NOW };
  const before = await GET_THEMES(new Request('http://localhost/api/themes'), { store });
  assert.equal((await before.json()).length, 1);
  assert.equal((await REVIEW_DELETE(deleteRequest({ id: ID_B }), deps)).status, 200);
  const after = await GET_THEMES(new Request('http://localhost/api/themes'), { store });
  assert.deepEqual(await after.json(), []);
  const file = await GET_THEME_FILE(new Request(`http://localhost/api/themes/${ID_B}/file`), { store });
  assert.equal(file.status, 404);
});

test('the blob store parses owner, kind and feedback', async () => {
  const stored = meta(ID_A, 'approved', { feedback: 'Nice.', feedbackAt: '2026-12-30T13:00:00.000Z' });
  const blob = {
    list: (async () => ({ blobs: [], hasMore: false, cursor: undefined })) as never,
    get: (async () => {
      const text = JSON.stringify(stored);
      return { statusCode: 200, stream: new Response(text).body, headers: new Headers(), blob: { size: text.length } };
    }) as never,
    put: (async () => ({ pathname: 'x', url: 'u' })) as never,
  };
  const store = createBlobThemeStore(blob, 'test-token');
  const read = await store.readMeta(ID_A);
  assert.deepEqual(read?.owner, OWNER);
  assert.equal(read?.kind, 'theme');
  assert.equal(read?.feedback, 'Nice.');
  assert.equal(read?.feedbackAt, '2026-12-30T13:00:00.000Z');
});

test('the blob store deletes meta first, then the file, and treats a missing file as no error', async () => {
  const calls: { pathname: string; options: unknown }[] = [];
  let failFile = false;
  const store = createBlobThemeStore(
    {
      list: (async () => ({ blobs: [], hasMore: false, cursor: undefined })) as never,
      get: (async () => null) as never,
      put: (async () => ({ pathname: 'x', url: 'u' })) as never,
      del: (async (pathname: string, options: unknown) => {
        calls.push({ pathname, options });
        if (failFile && pathname.endsWith('theme.sbtheme')) throw new Error('blob not found');
      }) as never,
    },
    'test-token',
  );

  await store.deleteSubmission(ID_A);
  assert.deepEqual(
    calls.map((call) => call.pathname),
    [`submissions/${ID_A}/meta.json`, `submissions/${ID_A}/theme.sbtheme`],
  );
  assert.deepEqual(calls[0].options, { token: 'test-token' });
  assert.deepEqual(calls[1].options, { token: 'test-token' });

  // A missing file is not an error.
  calls.length = 0;
  failFile = true;
  await store.deleteSubmission(ID_A);
  assert.deepEqual(
    calls.map((call) => call.pathname),
    [`submissions/${ID_A}/meta.json`, `submissions/${ID_A}/theme.sbtheme`],
  );

  // If deleting meta fails, the file is not touched and the error goes up.
  calls.length = 0;
  const metaFails = createBlobThemeStore(
    {
      list: (async () => ({ blobs: [], hasMore: false, cursor: undefined })) as never,
      get: (async () => null) as never,
      put: (async () => ({ pathname: 'x', url: 'u' })) as never,
      del: (async (pathname: string) => {
        calls.push({ pathname, options: null });
        if (pathname.endsWith('meta.json')) throw new Error('meta delete failed');
      }) as never,
    },
    'test-token',
  );
  await assert.rejects(() => metaFails.deleteSubmission(ID_A), /meta delete failed/);
  assert.deepEqual(
    calls.map((call) => call.pathname),
    [`submissions/${ID_A}/meta.json`],
  );
});

test('parseMeta fills old kind as theme and drops any broken owner', async () => {
  const base = meta(ID_A, 'pending');
  const records: Record<string, unknown> = {
    legacy: (() => {
      const { owner: _owner, kind: _kind, ...legacy } = base;
      return legacy;
    })(),
    badId: { ...base, owner: { provider: 'github', id: 'not-numeric', login: 'x' } },
    numericId: { ...base, owner: { provider: 'github', id: 123, login: 'x' } },
    otherProvider: { ...base, owner: { provider: 'gitlab', id: '123', login: 'x' } },
    extraKey: { ...base, owner: { provider: 'github', id: '123', login: 'x', admin: true } },
    missingKey: { ...base, owner: { provider: 'github', id: '123' } },
    controlLogin: { ...base, owner: { provider: 'github', id: '123', login: 'ja\u0000son' } },
    spacedLogin: { ...base, owner: { provider: 'github', id: '123', login: ' jason ' } },
    emptyLogin: { ...base, owner: { provider: 'github', id: '123', login: '' } },
    unknownKind: { ...base, kind: 'plugin', owner: undefined },
  };
  for (const [label, record] of Object.entries(records)) {
    const blob = {
      list: (async () => ({ blobs: [], hasMore: false, cursor: undefined })) as never,
      get: (async () => {
        const text = JSON.stringify(record);
        return { statusCode: 200, stream: new Response(text).body, headers: new Headers(), blob: { size: text.length } };
      }) as never,
      put: (async () => ({ pathname: 'x', url: 'u' })) as never,
    };
    const store = createBlobThemeStore(blob, 'test-token');
    const read = await store.readMeta(ID_A);
    assert.ok(read, label);
    assert.equal(read.owner, undefined, label);
    assert.equal(read.kind, 'theme', label);
  }
});
