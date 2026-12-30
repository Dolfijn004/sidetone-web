import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GET as REVIEW_FILE } from '../api/review/file.ts';
import { GET as GET_THEME_FILE } from '../api/themes/[id]/file.ts';
import { GET as GET_THEMES } from '../api/themes/index.ts';
import type { StoredThemeMeta } from '../src/lib/themeStore.ts';
import { MemoryThemeStore } from './helpers/memoryStore.ts';
import { TEST_SESSION_SECRET, sessionCookieHeader } from './helpers/session.ts';

const KEY = 'test-review-key';
const NOW = new Date('2026-12-30T12:00:00.000Z');
const ALICE = { uid: '111111', login: 'alice', avatar: '' };
const APPROVED = 'a'.repeat(32);
const PENDING = 'b'.repeat(32);
const REJECTED = 'c'.repeat(32);
const PENDING_UNOWNED = 'd'.repeat(32);
const PENDING_MISSING_FILE = 'e'.repeat(32);
const UNKNOWN = '9'.repeat(32);

function meta(id: string, status: StoredThemeMeta['status'], extra: Partial<StoredThemeMeta> = {}): StoredThemeMeta {
  return {
    id,
    status,
    uploadedAt: '2026-12-30T10:00:00.000Z',
    themeName: `Theme ${id.slice(0, 1)}`,
    maker: 'Maker',
    tags: ['Dark'],
    fileName: 'harbor.sbtheme',
    fileSize: 16,
    theme: { name: 'Theme', version: 2, base: 'dark' },
    kind: 'theme',
    ...extra,
  };
}

function seed(): MemoryThemeStore {
  const store = new MemoryThemeStore();
  const owner = { provider: 'github' as const, id: ALICE.uid, login: ALICE.login };
  store.addMeta(meta(APPROVED, 'approved', { owner, themeName: 'Approved One' }));
  store.addFile(APPROVED, '{"file":"approved"}');
  store.addMeta(meta(PENDING, 'pending', { owner, themeName: 'Pending One' }));
  store.addFile(PENDING, '{"file":"pending"}');
  store.addMeta(meta(REJECTED, 'rejected', { owner, themeName: 'Rejected One' }));
  store.addFile(REJECTED, '{"file":"rejected"}');
  store.addMeta(meta(PENDING_UNOWNED, 'pending', { themeName: 'Old Unowned' }));
  store.addFile(PENDING_UNOWNED, '{"file":"unowned"}');
  store.addMeta(meta(PENDING_MISSING_FILE, 'pending', { owner, themeName: 'No File' }));
  return store;
}

function reviewRequest(id: string | null, key: string | null = KEY, method = 'GET'): Request {
  const url = new URL('http://localhost/api/review/file');
  if (id !== null) url.searchParams.set('id', id);
  const headers: Record<string, string> = {};
  if (key !== null) headers['x-review-key'] = key;
  return new Request(url.toString(), { method, headers });
}

function publicRequest(id: string, cookie?: string): Request {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  return new Request(`http://localhost/api/themes/${id}/file`, { method: 'GET', headers });
}

test('review file needs the review key, GET and a valid id', async () => {
  const store = seed();
  const deps = { store, reviewKey: KEY };

  assert.equal((await REVIEW_FILE(reviewRequest(PENDING, null), deps)).status, 401);
  assert.equal((await REVIEW_FILE(reviewRequest(PENDING, 'wrong'), deps)).status, 401);
  assert.equal((await REVIEW_FILE(reviewRequest(PENDING), { store, reviewKey: null })).status, 503);

  const wrongMethod = await REVIEW_FILE(reviewRequest(PENDING, KEY, 'POST'), deps);
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'GET');

  assert.equal((await REVIEW_FILE(reviewRequest(null), deps)).status, 400);
  assert.equal((await REVIEW_FILE(reviewRequest('bad id'), deps)).status, 400);
  assert.equal((await REVIEW_FILE(reviewRequest('A'.repeat(32)), deps)).status, 400);
  assert.equal((await REVIEW_FILE(reviewRequest(UNKNOWN), deps)).status, 404);
  assert.equal((await REVIEW_FILE(reviewRequest(PENDING_MISSING_FILE), deps)).status, 404);
});

test('review file downloads pending, rejected, approved and unowned files for the reviewer', async () => {
  const store = seed();
  const deps = { store, reviewKey: KEY };
  for (const [id, body, name] of [
    [PENDING, '{"file":"pending"}', 'Pending One'],
    [REJECTED, '{"file":"rejected"}', 'Rejected One'],
    [APPROVED, '{"file":"approved"}', 'Approved One'],
    [PENDING_UNOWNED, '{"file":"unowned"}', 'Old Unowned'],
  ] as const) {
    const response = await REVIEW_FILE(reviewRequest(id), deps);
    assert.equal(response.status, 200, name);
    assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(response.headers.get('content-disposition'), `attachment; filename="${name}.sbtheme"`);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(await response.text(), body);
  }
});

test('public file route keeps its rules and does not use the review key', async () => {
  const store = seed();
  const publicDeps = {
    store,
    sessionSecret: TEST_SESSION_SECRET,
    now: () => NOW,
  };

  assert.equal((await GET_THEME_FILE(publicRequest(APPROVED), publicDeps)).status, 200);
  assert.equal((await GET_THEME_FILE(publicRequest(PENDING), publicDeps)).status, 404);
  assert.equal((await GET_THEME_FILE(publicRequest(REJECTED), publicDeps)).status, 404);
  assert.equal((await GET_THEME_FILE(publicRequest(PENDING_UNOWNED), publicDeps)).status, 404);
  assert.equal((await GET_THEME_FILE(publicRequest(UNKNOWN), publicDeps)).status, 404);

  // A review key header on the public route changes nothing.
  const withKey = new Request(`http://localhost/api/themes/${PENDING}/file`, {
    headers: { 'x-review-key': KEY },
  });
  assert.equal((await GET_THEME_FILE(withKey, publicDeps)).status, 404);

  // The owner still downloads a pending file through the public route.
  const ownerCookie = sessionCookieHeader(ALICE, NOW.getTime());
  assert.equal((await GET_THEME_FILE(publicRequest(PENDING, ownerCookie), publicDeps)).status, 200);

  const themes = await GET_THEMES(new Request('http://localhost/api/themes'), { store });
  assert.equal(themes.status, 200);
  const list = await themes.json();
  assert.deepEqual(
    list.map((entry: { id: string }) => entry.id),
    [APPROVED],
  );
});

test('review file reports storage failures as a generic 502', async () => {
  const failing = {
    listMetas: async () => [],
    readMeta: async () => {
      throw new Error('secret internal detail');
    },
    writeMeta: async () => undefined,
    readFile: async () => null,
    createSubmission: async () => undefined,
    deleteSubmission: async () => undefined,
  };
  const response = await REVIEW_FILE(reviewRequest(PENDING), { store: failing, reviewKey: KEY });
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.doesNotMatch(body.error, /secret|internal/i);
});
