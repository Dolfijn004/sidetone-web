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

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('updateSubmission sends PUT to the owner endpoint and parses the updated submission', async () => {
  const originalFetch = globalThis.fetch;
  const id = ID_PENDING;
  const submission: ThemeSubmission = {
    themeName: 'Harbor Two',
    maker: 'alice',
    description: 'New colours.',
    tags: ['Dark'],
    fileName: 'harbor-two.sbtheme',
    rawText: themeFile(),
  };
  const updatedRecord = {
    id,
    kind: 'theme',
    themeName: 'Harbor Two',
    status: 'pending',
    uploadedAt: '2026-12-29T10:00:00.000Z',
    tags: ['Dark'],
    description: 'New colours.',
    fileName: 'harbor-two.sbtheme',
    fileSize: 2048,
    feedback: 'Fix the contrast.',
    feedbackAt: '2026-12-29T09:00:00.000Z',
    downloadUrl: `/api/themes/${id}/file`,
  };
  try {
    let seen: { url: string; init?: RequestInit } | null = null;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      seen = { url: String(url), init };
      return jsonResponse(200, { ok: true, submission: updatedRecord });
    }) as typeof fetch;
    const updated = await updateSubmission(id, submission);
    assert.ok(seen);
    assert.equal(seen.url, `/api/account/submissions/${id}`);
    assert.equal(seen.init?.method, 'PUT');
    const form = seen.init?.body as FormData;
    assert.equal(form.get('themeName'), 'Harbor Two');
    assert.equal(form.get('maker'), 'alice');
    assert.equal(form.get('description'), 'New colours.');
    assert.deepEqual(form.getAll('tags'), ['Dark']);
    const file = form.get('file') as File;
    assert.equal(file.name, 'harbor-two.sbtheme');
    assert.equal(await file.text(), themeFile());
    assert.equal(updated.status, 'pending');
    assert.equal(updated.description, 'New colours.');
    assert.equal(updated.feedback, 'Fix the contrast.');
    assert.equal(updated.feedbackAt, '2026-12-29T09:00:00.000Z');

    globalThis.fetch = (async () =>
      jsonResponse(409, { ok: false, error: 'This theme is already approved and cannot be changed.' })) as typeof fetch;
    await assert.rejects(
      () => updateSubmission(id, submission),
      (error: unknown) =>
        error instanceof SubmitRequestError &&
        error.status === 409 &&
        /already approved/.test(error.message),
    );

    globalThis.fetch = (async () =>
      jsonResponse(401, { ok: false, error: 'Sign in with GitHub to update a theme.' })) as typeof fetch;
    await assert.rejects(
      () => updateSubmission(id, submission),
      (error: unknown) => error instanceof SubmitRequestError && error.status === 401,
    );

    globalThis.fetch = (async () => jsonResponse(200, { ok: true, submission: null })) as typeof fetch;
    await assert.rejects(() => updateSubmission(id, submission), /could not be sent/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

type PutCall = { pathname: string; body: unknown; options: Record<string, unknown> };

function fakeBlob(
  state: {
    events?: string[];
    puts?: PutCall[];
    dels?: { pathname: string; options: unknown }[];
    failMetaPut?: boolean;
    failOldDel?: boolean;
  } = {},
) {
  const events = state.events ?? [];
  const puts = state.puts ?? [];
  const dels = state.dels ?? [];
  return {
    list: (async () => ({ blobs: [], hasMore: false, cursor: undefined })) as never,
    get: (async () => null) as never,
    put: (async (pathname: string, body: unknown, options: Record<string, unknown>) => {
      if (pathname.endsWith('meta.json') && state.failMetaPut) {
        events.push('meta:fail');
        throw new Error('meta write failed');
      }
      puts.push({ pathname, body, options });
      events.push(pathname.endsWith('meta.json') ? 'put:meta' : 'put:file');
      return { pathname, url: 'https://example.invalid/blob' };
    }) as never,
    del: (async (pathname: string, options: unknown) => {
      dels.push({ pathname, options });
      events.push(`del:${pathname}`);
      if (state.failOldDel && pathname.endsWith('.sbtheme')) throw new Error('blob not found');
    }) as never,
  };
}

test('blob replacement stores the new file, writes meta, then removes the old file', async () => {
  const id = ID_PENDING;
  const previous = meta(id, 'pending');
  const next = { ...previous, themeName: 'Harbor Two', status: 'pending' as const };
  const newText = themeFile();
  const events: string[] = [];
  const puts: PutCall[] = [];
  const dels: { pathname: string; options: unknown }[] = [];
  const store = createBlobThemeStore(fakeBlob({ events, puts, dels }), 'test-token');

  const saved = await store.replaceSubmission(previous, next, newText);
  const newPath = saved.filePath;
  assert.ok(newPath);
  assert.match(newPath, new RegExp(`^submissions/${id}/theme-[0-9a-f]{16}\\.sbtheme$`));
  assert.notEqual(newPath, `submissions/${id}/theme.sbtheme`);
  assert.deepEqual(events, [
    'put:file',
    'put:meta',
    `del:submissions/${id}/theme.sbtheme`,
  ]);
  assert.equal(puts.length, 2);
  assert.equal(puts[0].pathname, newPath);
  assert.equal(puts[0].body, newText);
  assert.equal(puts[0].options.access, 'private');
  assert.equal(puts[0].options.addRandomSuffix, false);
  assert.equal(puts[0].options.contentType, 'application/json');
  assert.equal(puts[0].options.token, 'test-token');
  assert.equal(puts[1].pathname, `submissions/${id}/meta.json`);
  assert.equal(puts[1].options.allowOverwrite, true);
  const writtenMeta = JSON.parse(String(puts[1].body));
  assert.equal(writtenMeta.filePath, newPath);
  assert.equal(writtenMeta.themeName, 'Harbor Two');
  assert.equal(writtenMeta.status, 'pending');
  assert.equal(dels[0].pathname, `submissions/${id}/theme.sbtheme`);
  assert.deepEqual(dels[0].options, { token: 'test-token' });
});

test('blob replacement treats a missing old file as no error and deletes the previous version path', async () => {
  const id = ID_PENDING;
  const previousPath = `submissions/${id}/theme-1111111111111111.sbtheme`;
  const previous = { ...meta(id, 'pending'), filePath: previousPath };
  const next = { ...previous, themeName: 'Harbor Two', status: 'pending' as const };
  const events: string[] = [];
  const dels: { pathname: string; options: unknown }[] = [];
  const store = createBlobThemeStore(fakeBlob({ events, dels, failOldDel: true }), 'test-token');

  const saved = await store.replaceSubmission(previous, next, themeFile());
  assert.ok(saved.filePath);
  assert.deepEqual(dels.map((entry) => entry.pathname), [previousPath]);
  assert.deepEqual(events, ['put:file', 'put:meta', `del:${previousPath}`]);
  assert.equal(events.includes(`del:submissions/${id}/theme.sbtheme`), false);
});

test('blob replacement removes the new file and keeps the old meta when the meta write fails', async () => {
  const id = ID_PENDING;
  const previous = meta(id, 'rejected', { feedback: 'Keep me.' });
  const next = { ...previous, themeName: 'Harbor Two', status: 'pending' as const };
  const events: string[] = [];
  const dels: { pathname: string; options: unknown }[] = [];
  const store = createBlobThemeStore(fakeBlob({ events, dels, failMetaPut: true }), 'test-token');

  await assert.rejects(() => store.replaceSubmission(previous, next, themeFile()), /meta write failed/);
  assert.deepEqual(events.slice(0, 2), ['put:file', 'meta:fail']);
  assert.equal(events.length, 3);
  const cleanup = dels[0].pathname;
  assert.match(cleanup, new RegExp(`^submissions/${id}/theme-[0-9a-f]{16}\\.sbtheme$`));
  assert.equal(events[2], `del:${cleanup}`);
  assert.equal(events.some((event) => event.includes(`del:submissions/${id}/theme.sbtheme`)), false);
});

test('the blob store reads and deletes the versioned file path from meta', async () => {
  const id = ID_PENDING;
  const versioned = `submissions/${id}/theme-2222222222222222.sbtheme`;
  const storedMeta = meta(id, 'pending');
  const record: Record<string, unknown> = { ...storedMeta, filePath: versioned };
  const getPaths: string[] = [];
  const dels: string[] = [];
  const blob = {
    list: (async () => ({ blobs: [], hasMore: false, cursor: undefined })) as never,
    get: (async (pathname: string) => {
      getPaths.push(pathname);
      if (pathname.endsWith('meta.json')) {
        const text = JSON.stringify(record);
        return { statusCode: 200, stream: new Response(text).body, headers: new Headers(), blob: { size: text.length } };
      }
      if (pathname === versioned) {
        return { statusCode: 200, stream: new Response('new-body').body, headers: new Headers(), blob: { size: 8 } };
      }
      return null;
    }) as never,
    put: (async () => ({ pathname: 'x', url: 'u' })) as never,
    del: (async (pathname: string) => {
      dels.push(pathname);
      if (pathname.endsWith('meta.json')) record.missing = true;
    }) as never,
  };
  const store = createBlobThemeStore(blob, 'test-token');

  const read = await store.readMeta(id);
  assert.equal(read?.filePath, versioned);
  assert.ok(read);
  const file = await store.readFile(read);
  assert.ok(file);
  assert.equal(await new Response(file.stream).text(), 'new-body');
  assert.equal(getPaths.at(-1), versioned);

  await store.deleteSubmission(id, versioned);
  assert.deepEqual(dels, [`submissions/${id}/meta.json`, versioned]);
});

test('update refuses to overwrite a concurrent approval or feedback change', async () => {
  class SecondReadStore extends MemoryThemeStore {
    calls = 0;
    mode: 'approved' | 'feedback' = 'approved';

    override async readMeta(id: string): Promise<StoredThemeMeta | null> {
      this.calls += 1;
      const current = await super.readMeta(id);
      if (!current) return current;
      if (this.calls === 2) {
        if (this.mode === 'approved') return { ...current, status: 'approved' };
        return {
          ...current,
          feedback: 'Reviewer changed this.',
          feedbackAt: '2026-12-30T12:30:00.000Z',
        };
      }
      return current;
    }
  }

  for (const mode of ['approved', 'feedback'] as const) {
    const store = new SecondReadStore();
    store.mode = mode;
    store.addMeta(
      meta(ID_REJECTED, 'rejected', {
        feedback: 'Old note.',
        feedbackAt: '2026-12-29T09:00:00.000Z',
      }),
    );
    store.addFile(ID_REJECTED, '{"old":true}');

    const response = await PUT(updateRequest(ID_REJECTED), deps(store));
    assert.equal(response.status, 409, mode);
    const body = await response.json();
    assert.equal(body.ok, false, mode);
    if (mode === 'approved') assert.match(body.error, /already approved/i);
    else assert.match(body.error, /changed while you were sending/i);
    assert.equal(store.calls, 2, 'meta is read again after the body is parsed');
    assert.equal(store.metas.get(ID_REJECTED)?.status, 'rejected', mode);
    assert.equal(store.metas.get(ID_REJECTED)?.feedback, 'Old note.', mode);
    assert.equal(store.files.get(ID_REJECTED), '{"old":true}', mode);
  }
});

function memoryBlob(initial: Record<string, string> = {}) {
  const blobs = new Map(Object.entries(initial));
  const api = {
    list: async ({ prefix }: { prefix?: string } = {}) => ({
      blobs: [...blobs.keys()]
        .filter((pathname) => pathname.startsWith(prefix ?? ''))
        .map((pathname) => ({ pathname, url: 'u', downloadUrl: 'u', size: 1, uploadedAt: new Date() })),
      hasMore: false,
      cursor: undefined,
    }),
    get: async (pathname: string) => {
      const text = blobs.get(pathname);
      if (text === undefined) return null;
      return {
        statusCode: 200,
        stream: new Response(text).body,
        headers: new Headers(),
        blob: { size: new TextEncoder().encode(text).byteLength },
      };
    },
    put: async (pathname: string, body: unknown) => {
      blobs.set(pathname, String(body));
      return { pathname, url: 'u' };
    },
    del: async (pathname: string) => {
      blobs.delete(pathname);
    },
  };
  return { api: api as never, blobs };
}

test('the updated file drives the gallery preview and public download after approval', async () => {
  const id = ID_REJECTED;
  const newFile = themeFile();
  const oldFile = themeFile({
    name: 'Old Harbor',
    tokens: Object.fromEntries(ALLOWED_COLOR_TOKENS.map((token) => [token, '#aaaaaa'])),
  });
  const { api, blobs } = memoryBlob();
  blobs.set(`submissions/${id}/meta.json`, JSON.stringify(meta(id, 'rejected')));
  blobs.set(`submissions/${id}/theme.sbtheme`, oldFile);
  const store = createBlobThemeStore(api, 'test-token');

  const response = await PUT(
    updateRequest(id, { file: { name: 'harbor-two.sbtheme', content: newFile } }),
    { store, sessionSecret: SECRET, now: () => NOW },
  );
  assert.equal(response.status, 200);
  const savedMeta = JSON.parse(blobs.get(`submissions/${id}/meta.json`) ?? '{}');
  assert.ok(savedMeta.filePath);
  assert.equal(blobs.has(`submissions/${id}/theme.sbtheme`), false, 'old default file removed');
  assert.equal(blobs.has(savedMeta.filePath), true, 'new file stored at the meta path');

  const approve = await REVIEW_STATUS(
    new Request('http://localhost/api/review/status', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-review-key': REVIEW_KEY },
      body: JSON.stringify({ id, status: 'approved' }),
    }),
    { store, reviewKey: REVIEW_KEY },
  );
  assert.equal(approve.status, 200);

  const themesResponse = await GET_THEMES(new Request('http://localhost/api/themes'), { store });
  assert.equal(themesResponse.status, 200);
  const themes = await themesResponse.json();
  const listed = themes.find((entry: { id: string }) => entry.id === id);
  assert.ok(listed, 'updated theme is listed');
  assert.equal(listed.preview.background, '#112233', 'preview uses the new file, not fallback');
  assert.equal(listed.preview.accent, '#112233');

  const download = await GET_THEME_FILE(
    new Request(`http://localhost/api/themes/${id}/file`),
    { store },
  );
  assert.equal(download.status, 200);
  assert.equal(await download.text(), newFile);
});

test('parseMeta keeps only a file path inside the submission folder', async () => {
  const id = ID_PENDING;
  const goodPath = `submissions/${id}/theme-aaaaaaaaaaaaaaaa.sbtheme`;
  for (const [label, filePath, expected] of [
    ['versioned path', goodPath, goodPath],
    ['default path', `submissions/${id}/theme.sbtheme`, `submissions/${id}/theme.sbtheme`],
    ['other folder', `submissions/${'d'.repeat(32)}/theme.sbtheme`, undefined],
    ['traversal', `submissions/${id}/../other/theme.sbtheme`, undefined],
    ['wrong extension', `submissions/${id}/theme.json`, undefined],
    ['absolute url', `https://evil.example/submissions/${id}/theme.sbtheme`, undefined],
    ['number', 42, undefined],
  ] as const) {
    const record: Record<string, unknown> = { ...meta(id, 'pending'), filePath };
    const blob = {
      list: (async () => ({ blobs: [], hasMore: false, cursor: undefined })) as never,
      get: (async () => {
        const text = JSON.stringify(record);
        return { statusCode: 200, stream: new Response(text).body, headers: new Headers(), blob: { size: text.length } };
      }) as never,
      put: (async () => ({ pathname: 'x', url: 'u' })) as never,
    };
    const read = await createBlobThemeStore(blob, 'test-token').readMeta(id);
    assert.equal(read?.filePath, expected, label);
  }
});
