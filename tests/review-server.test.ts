import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GET as REVIEW_LIST } from '../api/review/list.ts';
import { POST as REVIEW_STATUS } from '../api/review/status.ts';
import { GET as GET_THEMES } from '../api/themes/index.ts';
import { GET as GET_THEME_FILE } from '../api/themes/[id]/file.ts';
import { MemoryThemeStore } from './helpers/memoryStore.ts';

const KEY = 'test-review-key';
const ID_A = '1'.repeat(32);
const ID_B = '2'.repeat(32);
const ID_C = '3'.repeat(32);
const UNKNOWN_ID = '4'.repeat(32);

function meta(id: string, status: 'pending' | 'approved' | 'rejected', uploadedAt: string, extras: Record<string, unknown> = {}) {
  return {
    id,
    status,
    uploadedAt,
    themeName: `Theme ${id.slice(0, 1)}`,
    maker: 'Sam',
    description: 'Calm blue.',
    tags: ['Dark'] as 'Dark'[],
    fileName: 'harbor.sbtheme',
    fileSize: 22,
    theme: { name: `Theme ${id.slice(0, 1)}`, version: 2 as const, base: 'dark' },
    ...extras,
  };
}

function seed(): MemoryThemeStore {
  const store = new MemoryThemeStore();
  store.addMeta(meta(ID_A, 'pending', '2026-12-29T10:00:00.000Z'));
  store.addFile(ID_A, '{"file":"a"}');
  store.addMeta(meta(ID_B, 'approved', '2026-12-30T10:00:00.000Z'));
  store.addFile(ID_B, '{"file":"b"}');
  store.addMeta(meta(ID_C, 'rejected', '2026-12-28T10:00:00.000Z'));
  store.addFile(ID_C, '{"file":"c"}');
  return store;
}

function listRequest(key?: string): Request {
  const headers: Record<string, string> = {};
  if (key !== undefined) headers['x-review-key'] = key;
  return new Request('http://localhost/api/review/list', { method: 'GET', headers });
}

function statusRequest(body: unknown, key?: string, raw = false): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (key !== undefined) headers['x-review-key'] = key;
  return new Request('http://localhost/api/review/status', {
    method: 'POST',
    headers,
    body: raw ? String(body) : JSON.stringify(body),
  });
}

test('review endpoints reject a missing or wrong key with 401', async () => {
  const store = seed();
  for (const key of [undefined, '', 'wrong', `${KEY}x`, KEY.slice(0, -1)]) {
    const list = await REVIEW_LIST(listRequest(key), { store, reviewKey: KEY });
    assert.equal(list.status, 401, `list key ${String(key)}`);
    assert.equal((await list.json()).ok, false);
    const status = await REVIEW_STATUS(statusRequest({ id: ID_A, status: 'approved' }, key), {
      store,
      reviewKey: KEY,
    });
    assert.equal(status.status, 401, `status key ${String(key)}`);
  }
  assert.equal(store.metas.get(ID_A)?.status, 'pending');
});

test('review endpoints return 503 when REVIEW_KEY is not set', async () => {
  const store = seed();
  const list = await REVIEW_LIST(listRequest(KEY), { store, reviewKey: null });
  assert.equal(list.status, 503);
  const status = await REVIEW_STATUS(statusRequest({ id: ID_A, status: 'approved' }, KEY), {
    store,
    reviewKey: null,
  });
  assert.equal(status.status, 503);
  assert.equal(store.metas.get(ID_A)?.status, 'pending');
});

test('GET /api/review/list returns all submissions, newest first, metadata only', async () => {
  const store = seed();
  const response = await REVIEW_LIST(listRequest(KEY), { store, reviewKey: KEY });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.deepEqual(
    body.map((entry: { id: string }) => entry.id),
    [ID_B, ID_A, ID_C],
  );
  assert.deepEqual(
    body.map((entry: { status: string }) => entry.status),
    ['approved', 'pending', 'rejected'],
  );
  for (const entry of body) {
    assert.equal(entry.themeName.startsWith('Theme '), true);
    assert.equal('fileContent' in entry, false);
    assert.ok(!JSON.stringify(entry).includes('"file":"'));
  }
});

test('POST /api/review/status rejects a bad status, bad id, bad JSON and unknown id', async () => {
  const store = seed();
  const cases: Array<[Request, number, string]> = [
    [statusRequest({ id: ID_A, status: 'published' }, KEY), 400, 'bad status'],
    [statusRequest({ id: ID_A, status: 'APPROVED' }, KEY), 400, 'uppercase status'],
    [statusRequest({ id: ID_A, status: 1 }, KEY), 400, 'number status'],
    [statusRequest({ status: 'approved' }, KEY), 400, 'missing id'],
    [statusRequest({ id: 'bad id', status: 'approved' }, KEY), 400, 'bad id'],
    [statusRequest({ id: 'A'.repeat(32), status: 'approved' }, KEY), 400, 'uppercase id'],
    [statusRequest('{"id": ', KEY, true), 400, 'broken json'],
    [statusRequest(null, KEY), 400, 'null body'],
    [statusRequest({ id: UNKNOWN_ID, status: 'approved' }, KEY), 404, 'unknown id'],
  ];
  for (const [request, expected, label] of cases) {
    const response = await REVIEW_STATUS(request, { store, reviewKey: KEY });
    assert.equal(response.status, expected, label);
    assert.equal((await response.json()).ok, false);
  }
  assert.equal(store.metas.get(ID_A)?.status, 'pending');
  assert.equal(store.metas.get(UNKNOWN_ID), undefined);
});

test('approving a theme persists and publishes it; setting it back to pending hides it again', async () => {
  const store = seed();
  const deps = { store, reviewKey: KEY };

  const approve = await REVIEW_STATUS(statusRequest({ id: ID_A, status: 'approved' }, KEY), deps);
  assert.equal(approve.status, 200);
  const updated = await approve.json();
  assert.equal(updated.id, ID_A);
  assert.equal(updated.status, 'approved');
  assert.equal(store.metas.get(ID_A)?.status, 'approved');
  assert.equal(store.files.get(ID_A), '{"file":"a"}');

  const listAfterApprove = await REVIEW_LIST(listRequest(KEY), deps);
  assert.equal((await listAfterApprove.json()).find((entry: { id: string }) => entry.id === ID_A).status, 'approved');

  const publicAfterApprove = await GET_THEMES(new Request('http://localhost/api/themes'), deps);
  const publicBody = await publicAfterApprove.json();
  assert.deepEqual(
    publicBody.map((entry: { id: string }) => entry.id),
    [ID_B, ID_A],
  );
  assert.equal(publicBody[0].preview.base, 'dark');
  assert.equal(publicBody[0].preview.background, '#0b0d12');
  const download = await GET_THEME_FILE(new Request(`http://localhost/api/themes/${ID_A}/file`), deps);
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-disposition'), 'attachment; filename="Theme 1.sbtheme"');
  assert.equal(await download.text(), '{"file":"a"}');

  const pendingAgain = await REVIEW_STATUS(statusRequest({ id: ID_A, status: 'pending' }, KEY), deps);
  assert.equal(pendingAgain.status, 200);
  assert.equal((await pendingAgain.json()).status, 'pending');
  assert.equal(store.metas.get(ID_A)?.status, 'pending');

  const publicAfterPending = await GET_THEMES(new Request('http://localhost/api/themes'), deps);
  assert.deepEqual(
    (await publicAfterPending.json()).map((entry: { id: string }) => entry.id),
    [ID_B],
  );
  const hiddenFile = await GET_THEME_FILE(new Request(`http://localhost/api/themes/${ID_A}/file`), deps);
  assert.equal(hiddenFile.status, 404);

  const reject = await REVIEW_STATUS(statusRequest({ id: ID_B, status: 'rejected' }, KEY), deps);
  assert.equal(reject.status, 200);
  const publicAfterReject = await GET_THEMES(new Request('http://localhost/api/themes'), deps);
  assert.deepEqual(await publicAfterReject.json(), []);
  const rejectedFile = await GET_THEME_FILE(new Request(`http://localhost/api/themes/${ID_B}/file`), deps);
  assert.equal(rejectedFile.status, 404);
});

test('the review status endpoint only accepts POST and list only accepts GET', async () => {
  const store = seed();
  const getStatus = await REVIEW_STATUS(new Request('http://localhost/api/review/status'), {
    store,
    reviewKey: KEY,
  });
  assert.equal(getStatus.status, 405);
  assert.equal(getStatus.headers.get('allow'), 'POST');
  const postList = await REVIEW_LIST(new Request('http://localhost/api/review/list', { method: 'POST' }), {
    store,
    reviewKey: KEY,
  });
  assert.equal(postList.status, 405);
  assert.equal(postList.headers.get('allow'), 'GET');
});
