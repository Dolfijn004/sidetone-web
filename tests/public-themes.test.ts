import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GET as GET_THEMES } from '../api/themes/index.ts';
import { GET as GET_THEME_FILE } from '../api/themes/[id]/file.ts';
import { createBlobThemeStore } from '../src/lib/themeStore.ts';
import { parsePublicThemes, toGalleryThemes } from '../src/lib/publicThemes.ts';
import { MemoryThemeStore } from './helpers/memoryStore.ts';

const PENDING_ID = 'a'.repeat(32);
const APPROVED_ID = 'b'.repeat(32);
const REJECTED_ID = 'c'.repeat(32);
const APPROVED_OLD_ID = 'd'.repeat(32);

const GOOD_FILE = JSON.stringify({
  format: 'sidetone-theme',
  version: 2,
  name: 'Harbor',
  base: 'light',
  tokens: {
    '--bg': '#fafafa',
    '--surface': '#ffffff',
    '--text': '#111',
    '--muted': '#555555',
    '--line': '#cccccc',
    '--accent': '#6f4bf0aa',
    '--deck-play': '#ff00ff',
  },
});
const BROKEN_FILE = '{"format":"sidetone-theme","tokens": ';

const LIGHT_PREVIEW = {
  base: 'light',
  background: '#fafafa',
  surface: '#ffffff',
  text: '#111',
  muted: '#555555',
  border: '#cccccc',
  accent: '#6f4bf0aa',
};
const DARK_FALLBACK = {
  base: 'dark',
  background: '#0b0d12',
  surface: '#171b25',
  text: '#e9edf6',
  muted: '#8d97ab',
  border: '#262c3a',
  accent: '#6f4bf0',
};
const LIGHT_FALLBACK = {
  base: 'light',
  background: '#f3f5fa',
  surface: '#ffffff',
  text: '#141824',
  muted: '#556074',
  border: '#778297',
  accent: '#5b3bd6',
};

function meta(id: string, status: 'pending' | 'approved' | 'rejected', extra: Record<string, unknown> = {}) {
  return {
    id,
    status,
    uploadedAt: '2026-12-29T12:00:00.000Z',
    themeName: 'Harbor',
    maker: 'Sam',
    description: 'Calm blue.',
    tags: ['Dark', 'Calm'] as ('Dark' | 'Calm')[],
    fileName: 'harbor.sbtheme',
    fileSize: 16,
    theme: { name: 'Harbor', version: 2, base: 'dark' },
    ...extra,
  };
}

function seedStore(): MemoryThemeStore {
  const store = new MemoryThemeStore();
  store.addMeta(meta(PENDING_ID, 'pending', { themeName: 'Pending Theme', uploadedAt: '2026-12-30T12:00:00.000Z' }));
  store.addFile(PENDING_ID, '{"pending":true}');
  store.addMeta(meta(APPROVED_ID, 'approved', { themeName: 'Harbor', uploadedAt: '2026-12-30T11:00:00.000Z' }));
  store.addFile(APPROVED_ID, GOOD_FILE);
  store.addMeta(meta(REJECTED_ID, 'rejected', { themeName: 'Rejected Theme', uploadedAt: '2026-12-30T10:00:00.000Z' }));
  store.addFile(REJECTED_ID, '{"rejected":true}');
  store.addMeta(meta(APPROVED_OLD_ID, 'approved', { themeName: 'Older Theme', uploadedAt: '2026-12-29T09:00:00.000Z' }));
  store.addFile(APPROVED_OLD_ID, BROKEN_FILE);
  return store;
}

function listRequest(): Request {
  return new Request('http://localhost/api/themes', { method: 'GET' });
}

function fileRequest(id: string): Request {
  return new Request(`http://localhost/api/themes/${id}/file`, { method: 'GET' });
}

test('GET /api/themes returns only approved themes, newest first, with a small preview', async () => {
  const store = seedStore();
  const response = await GET_THEMES(listRequest(), { store });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.ok(Array.isArray(body));
  assert.deepEqual(
    body.map((theme: { id: string }) => theme.id),
    [APPROVED_ID, APPROVED_OLD_ID],
  );
  assert.deepEqual(body[0], {
    id: APPROVED_ID,
    name: 'Harbor',
    author: 'Sam',
    description: 'Calm blue.',
    tags: ['Dark', 'Calm'],
    uploadedAt: '2026-12-30T11:00:00.000Z',
    downloadUrl: `/api/themes/${APPROVED_ID}/file`,
    preview: LIGHT_PREVIEW,
  });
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
  assert.deepEqual(Object.keys(body[0].preview).sort(), [
    'accent',
    'background',
    'base',
    'border',
    'muted',
    'surface',
    'text',
  ]);
  assert.equal(body[1].id, APPROVED_OLD_ID);
  assert.deepEqual(body[1].preview, DARK_FALLBACK, 'broken theme file must still list with fallback preview');
  const ids = body.map((theme: { id: string }) => theme.id);
  assert.ok(!ids.includes(PENDING_ID));
  assert.ok(!ids.includes(REJECTED_ID));
  const serialized = JSON.stringify(body);
  assert.ok(!serialized.includes('sidetone-theme'));
  assert.ok(!serialized.includes('#ff00ff'), 'preview must not copy unrelated theme tokens');
  assert.ok(!serialized.includes('--deck-play'));
});

test('preview falls back per bad token, uses the light base, and handles a missing file', async () => {
  const store = new MemoryThemeStore();
  const badId = 'e'.repeat(32);
  const missingId = 'f'.repeat(32);
  store.addMeta(meta(badId, 'approved', { uploadedAt: '2026-12-30T12:00:00.000Z' }));
  store.addFile(
    badId,
    JSON.stringify({
      format: 'sidetone-theme',
      version: 2,
      name: 'Bad Tokens',
      base: 'light',
      tokens: {
        '--bg': '#abc',
        '--surface': 'rgb(255, 255, 255)',
        '--text': 'red',
        '--muted': '#12',
        '--line': 'var(--x)',
        '--accent': '#11223344',
        '--ok': '#00ff00',
      },
    }),
  );
  store.addMeta(
    meta(missingId, 'approved', {
      uploadedAt: '2026-12-30T11:00:00.000Z',
      theme: { name: 'No File', version: 2, base: 'light' },
    }),
  );

  const response = await GET_THEMES(listRequest(), { store });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.length, 2);
  assert.deepEqual(body[0].preview, {
    base: 'light',
    background: '#abc',
    surface: LIGHT_FALLBACK.surface,
    text: LIGHT_FALLBACK.text,
    muted: LIGHT_FALLBACK.muted,
    border: LIGHT_FALLBACK.border,
    accent: '#11223344',
  });
  assert.deepEqual(body[1].preview, LIGHT_FALLBACK);
  assert.ok(!JSON.stringify(body).includes('#00ff00'));
});

test('a pending, rejected, unknown or malformed theme id returns 404 for its file', async () => {
  const store = seedStore();
  for (const id of [PENDING_ID, REJECTED_ID, 'e'.repeat(32), 'not-an-id', '..%2F..%2Fetc', APPROVED_ID.toUpperCase()]) {
    const response = await GET_THEME_FILE(fileRequest(id), { store });
    assert.equal(response.status, 404, id);
    const body = await response.json();
    assert.equal(body.ok, false);
    assert.ok(!JSON.stringify(body).includes('sidetone-theme'));
  }
});

test('an approved theme file downloads as an attachment with the theme name', async () => {
  const store = seedStore();
  store.addMeta(meta(APPROVED_ID, 'approved', { themeName: 'My "Harbor" Theme' }));
  store.addFile(APPROVED_ID, '{"format":"sidetone-theme"}');
  const response = await GET_THEME_FILE(fileRequest(APPROVED_ID), { store });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="My Harbor Theme.sbtheme"');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(await response.text(), '{"format":"sidetone-theme"}');
});

test('public endpoints return 503 when the blob token is not set', async () => {
  const list = await GET_THEMES(listRequest(), { token: null });
  assert.equal(list.status, 503);
  const file = await GET_THEME_FILE(fileRequest(APPROVED_ID), { token: null });
  assert.equal(file.status, 503);
});

test('the gallery parser keeps valid API records, validates previews and maps them', () => {
  const parsed = parsePublicThemes([
    {
      id: 'abc',
      name: 'Harbor',
      author: 'Sam',
      description: 'Calm blue.',
      tags: ['Dark', 'Nope', 'Calm'],
      uploadedAt: '2026-12-29T12:00:00.000Z',
      downloadUrl: '/api/themes/abc/file',
      preview: LIGHT_PREVIEW,
    },
    {
      id: 'bad-preview',
      name: 'Broken Colors',
      author: 'A',
      description: '',
      tags: [],
      uploadedAt: '2026-12-29T12:00:00.000Z',
      downloadUrl: '/api/themes/bad-preview/file',
      preview: {
        base: 'light',
        background: 'red',
        surface: 'rgb(1, 2, 3)',
        text: '#111',
        muted: '#12',
        border: 'url(x)',
        accent: '#ABC',
      },
    },
    {
      id: 'no-preview',
      name: 'No Preview',
      author: 'A',
      description: '',
      tags: [],
      uploadedAt: '2026-12-29T12:00:00.000Z',
      downloadUrl: '/api/themes/no-preview/file',
    },
    { id: '', name: 'Broken' },
    { id: 'x', name: 'Bad URL', author: 'A', description: '', tags: [], uploadedAt: 'x', downloadUrl: 'https://evil.test' },
  ]);
  assert.equal(parsed.length, 3);
  assert.deepEqual(parsed[0].tags, ['Dark', 'Calm']);
  assert.deepEqual(parsed[0].preview, LIGHT_PREVIEW);
  assert.deepEqual(parsed[1].preview, {
    base: 'light',
    background: LIGHT_FALLBACK.background,
    surface: LIGHT_FALLBACK.surface,
    text: '#111',
    muted: LIGHT_FALLBACK.muted,
    border: LIGHT_FALLBACK.border,
    accent: '#abc',
  });
  assert.deepEqual(parsed[2].preview, DARK_FALLBACK);
  assert.deepEqual(toGalleryThemes(parsed), [
    {
      id: 'abc',
      name: 'Harbor',
      maker: 'Sam',
      description: 'Calm blue.',
      tags: ['Dark', 'Calm'],
      file: '/api/themes/abc/file',
      uploadedAt: '2026-12-29T12:00:00.000Z',
      preview: LIGHT_PREVIEW,
    },
    {
      id: 'bad-preview',
      name: 'Broken Colors',
      maker: 'A',
      description: '',
      tags: [],
      file: '/api/themes/bad-preview/file',
      uploadedAt: '2026-12-29T12:00:00.000Z',
      preview: {
        base: 'light',
        background: LIGHT_FALLBACK.background,
        surface: LIGHT_FALLBACK.surface,
        text: '#111',
        muted: LIGHT_FALLBACK.muted,
        border: LIGHT_FALLBACK.border,
        accent: '#abc',
      },
    },
    {
      id: 'no-preview',
      name: 'No Preview',
      maker: 'A',
      description: '',
      tags: [],
      file: '/api/themes/no-preview/file',
      uploadedAt: '2026-12-29T12:00:00.000Z',
      preview: DARK_FALLBACK,
    },
  ]);
});

test('the blob store reads private blobs directly and overwrites meta.json in place', async () => {
  const calls: { method: string; args: unknown[] }[] = [];
  const storedMeta = meta(APPROVED_ID, 'pending');
  const blob = {
    list: (async (...args: unknown[]) => {
      calls.push({ method: 'list', args });
      return {
        blobs: [
          { pathname: `submissions/${APPROVED_ID}/meta.json`, url: 'u', downloadUrl: 'u', size: 10, uploadedAt: new Date() },
          { pathname: `submissions/${APPROVED_ID}/theme.sbtheme`, url: 'u', downloadUrl: 'u', size: 10, uploadedAt: new Date() },
        ],
        hasMore: false,
        cursor: undefined,
      };
    }) as never,
    get: (async (...args: unknown[]) => {
      calls.push({ method: 'get', args });
      const pathname = String(args[0]);
      const text = pathname.endsWith('meta.json') ? JSON.stringify(storedMeta) : '{"format":"sidetone-theme"}';
      return {
        statusCode: 200,
        stream: new Response(text).body,
        headers: new Headers(),
        blob: { size: text.length, contentType: 'application/json' },
      };
    }) as never,
    put: (async (...args: unknown[]) => {
      calls.push({ method: 'put', args });
      return { pathname: args[0], url: 'u' };
    }) as never,
  };
  const store = createBlobThemeStore(blob, 'test-token');
  const metas = await store.listMetas();
  assert.equal(metas.length, 1);
  assert.equal(metas[0].id, APPROVED_ID);
  const file = await store.readFile(APPROVED_ID);
  assert.equal(await new Response(file?.stream).text(), '{"format":"sidetone-theme"}');

  await store.writeMeta({ ...storedMeta, status: 'approved' });
  const putCall = calls.find((call) => call.method === 'put');
  assert.ok(putCall);
  assert.equal(putCall.args[0], `submissions/${APPROVED_ID}/meta.json`);
  const options = putCall.args[2] as Record<string, unknown>;
  assert.equal(options.access, 'private');
  assert.equal(options.allowOverwrite, true);
  assert.equal(options.addRandomSuffix, false);
  assert.equal(options.token, 'test-token');
  assert.equal(JSON.parse(String(putCall.args[1])).status, 'approved');
  const getCalls = calls.filter((call) => call.method === 'get');
  assert.ok(getCalls.every((call) => (call.args[1] as Record<string, unknown>).access === 'private'));
  assert.equal((getCalls[0].args[1] as Record<string, unknown>).useCache, false);
});
