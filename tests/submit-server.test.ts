import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleSubmit, POST, GET, PUT, PATCH, DELETE, OPTIONS, HEAD, MAX_REQUEST_BYTES } from '../api/submit.ts';
import { ALLOWED_COLOR_TOKENS, CORE_COLOR_TOKENS } from '../src/lib/themeFile.ts';
import { submitTheme } from '../src/lib/submitTheme.ts';
import { createBlobThemeStore, type StoredThemeMeta } from '../src/lib/themeStore.ts';
import type { SessionUser } from '../src/lib/session.ts';
import { MemoryThemeStore } from './helpers/memoryStore.ts';
import { TEST_SESSION_SECRET, sessionCookieHeader } from './helpers/session.ts';

const FULL_TOKENS = Object.fromEntries(ALLOWED_COLOR_TOKENS.map((token) => [token, '#112233']));
const SESSION_USER: SessionUser = { uid: '1234567', login: 'jason', avatar: '' };
const NOW = () => new Date('2026-12-29T12:00:00.000Z');

function sessionCookie(user: SessionUser = SESSION_USER): string {
  return sessionCookieHeader(user, NOW().getTime());
}

function themeFile(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    format: 'sidetone-theme',
    version: 2,
    name: 'Harbor',
    description: 'Calm blue.',
    base: 'dark',
    tokens: { ...FULL_TOKENS },
    ...overrides,
  });
}

function makeRequest(
  fields: Record<string, string | string[]> = {
    themeName: 'Harbor',
    maker: 'Sam',
    description: 'Calm blue.',
    tags: ['Dark', 'Calm'],
  },
  file?: { name: string; content: string } | null,
  options: { session?: SessionUser | null; headers?: Record<string, string> } = {},
): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) for (const entry of value) form.append(key, entry);
    else form.set(key, value);
  }
  if (file !== null) {
    const picked = file ?? { name: 'harbor.sbtheme', content: themeFile() };
    form.set('file', new File([picked.content], picked.name, { type: 'application/json' }));
  }
  const headers: Record<string, string> = { origin: 'http://localhost', ...options.headers };
  const session = options.session === undefined ? SESSION_USER : options.session;
  if (session) headers.cookie = sessionCookie(session);
  return new Request('http://localhost/api/submit', { method: 'POST', body: form, headers });
}

/** Call handleSubmit with the session secret, clock and an in-memory store filled in. */
function submit(request: Request, deps: Record<string, unknown> = {}): Promise<Response> {
  return handleSubmit(request, {
    sessionSecret: TEST_SESSION_SECRET,
    now: NOW,
    store: new MemoryThemeStore(),
    ...deps,
  } as Parameters<typeof handleSubmit>[1]);
}

function storedMeta(id: string): StoredThemeMeta {
  return {
    id,
    status: 'pending',
    uploadedAt: '2026-12-29T12:00:00.000Z',
    themeName: 'Harbor',
    maker: 'jason',
    tags: ['Dark'],
    fileName: 'harbor.sbtheme',
    fileSize: 16,
    theme: { name: 'Harbor', version: 2, base: 'dark' },
    owner: { provider: 'github', id: '1234567', login: 'jason' },
    kind: 'theme',
  };
}

test('a valid theme is stored under a random id with pending meta and its owner', async () => {
  const store = new MemoryThemeStore();
  const response = await submit(makeRequest(), {
    store,
    makeId: () => 'abc123def456abc123def456abc12345',
  });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { ok: true });
  const id = 'abc123def456abc123def456abc12345';
  assert.deepEqual([...store.metas.keys()], [id]);
  assert.equal(store.files.get(id), themeFile());
  const meta = store.metas.get(id);
  assert.ok(meta);
  assert.equal(meta.status, 'pending');
  assert.equal(meta.uploadedAt, '2026-12-29T12:00:00.000Z');
  assert.equal(meta.themeName, 'Harbor');
  // Made by is locked to the signed-in GitHub login, never the form field.
  assert.equal(meta.maker, 'jason');
  assert.equal(meta.description, 'Calm blue.');
  assert.deepEqual(meta.tags, ['Dark', 'Calm']);
  assert.equal(meta.fileName, 'harbor.sbtheme');
  assert.deepEqual(meta.theme, { name: 'Harbor', version: 2, base: 'dark' });
  assert.deepEqual(meta.owner, { provider: 'github', id: '1234567', login: 'jason' });
  assert.equal(meta.kind, 'theme');
});

test('the generated id is long, random and made of hex characters', async () => {
  const store = new MemoryThemeStore();
  await submit(makeRequest(), { store });
  const keys = [...store.metas.keys()];
  assert.equal(keys.length, 1);
  assert.match(keys[0], /^[0-9a-f]{32}$/);
});

test('the blob store writes private blobs under the id and cleans up a partial write', async () => {
  type Put = { pathname: string; body: unknown; options: Record<string, unknown> };
  const id = 'a'.repeat(32);
  const meta = storedMeta(id);

  const makeBlob = (calls: Put[], deleted: unknown[][], failSecond: boolean) => {
    let count = 0;
    return {
      list: (async () => ({ blobs: [], hasMore: false, cursor: undefined })) as never,
      get: (async () => null) as never,
      put: (async (pathname: string, body: unknown, options: Record<string, unknown>) => {
        count += 1;
        calls.push({ pathname, body, options });
        if (failSecond && count === 2) throw new Error('disk full');
        return { pathname, url: 'https://example.invalid/blob' };
      }) as never,
      del: (async (...args: unknown[]) => {
        deleted.push(args);
      }) as never,
    };
  };

  const calls: Put[] = [];
  const okStore = createBlobThemeStore(makeBlob(calls, [], false), 'test-token');
  await okStore.createSubmission(id, meta, themeFile());
  assert.equal(calls.length, 2);
  assert.equal(calls[0].pathname, `submissions/${id}/theme.sbtheme`);
  assert.equal(calls[1].pathname, `submissions/${id}/meta.json`);
  assert.equal(calls[0].body, themeFile());
  assert.deepEqual(JSON.parse(String(calls[1].body)), meta);
  for (const call of calls) {
    assert.equal(call.options.access, 'private');
    assert.equal(call.options.addRandomSuffix, false);
    assert.equal(call.options.contentType, 'application/json');
    assert.equal(call.options.token, 'test-token');
  }

  const failCalls: Put[] = [];
  const deleted: unknown[][] = [];
  const failStore = createBlobThemeStore(makeBlob(failCalls, deleted, true), 'test-token');
  await assert.rejects(() => failStore.createSubmission(id, meta, themeFile()), /disk full/);
  assert.equal(failCalls.length, 2);
  assert.equal(deleted.length, 1);
  assert.equal(deleted[0][0], `submissions/${id}/theme.sbtheme`);
  assert.deepEqual(deleted[0][1], { token: 'test-token' });
});

test('other methods return 405 with Allow: POST', async () => {
  for (const method of [GET, PUT, PATCH, DELETE, OPTIONS, HEAD]) {
    const response = await method();
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'POST');
    assert.equal((await response.json()).ok, false);
  }
});

test('malformed multipart data returns 400', async () => {
  const response = await POST(
    new Request('http://localhost/api/submit', {
      method: 'POST',
      headers: {
        'content-type': 'multipart/form-data; boundary=abc',
        cookie: sessionCookie(),
        origin: 'http://localhost',
      },
      body: 'not really multipart',
    }),
    { sessionSecret: TEST_SESSION_SECRET, store: new MemoryThemeStore(), token: 'test-token' },
  );
  assert.equal(response.status, 400);
  assert.equal((await response.json()).ok, false);
});

test('wrong request type returns 415', async () => {
  const response = await POST(
    new Request('http://localhost/api/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: sessionCookie(), origin: 'http://localhost' },
      body: '{}',
    }),
    { sessionSecret: TEST_SESSION_SECRET, store: new MemoryThemeStore(), token: 'test-token' },
  );
  assert.equal(response.status, 415);
  assert.equal((await response.json()).ok, false);
});

test('wrong file extension returns 415 and never stores', async () => {
  const store = new MemoryThemeStore();
  const response = await submit(makeRequest(undefined, { name: 'harbor.txt', content: themeFile() }), { store });
  assert.equal(response.status, 415);
  assert.equal(store.metas.size, 0);
});

test('an oversized request body is rejected with 413 before parsing', async () => {
  const store = new MemoryThemeStore();
  const declared = await handleSubmit(
    new Request('http://localhost/api/submit', {
      method: 'POST',
      headers: {
        'content-type': 'multipart/form-data; boundary=x',
        'content-length': String(MAX_REQUEST_BYTES + 1),
        cookie: sessionCookie(),
        origin: 'http://localhost',
      },
      body: 'x',
    }),
    { sessionSecret: TEST_SESSION_SECRET, store, now: NOW },
  );
  assert.equal(declared.status, 413);

  const huge = makeRequest(undefined, { name: 'harbor.sbtheme', content: 'x'.repeat(MAX_REQUEST_BYTES + 2000) });
  const streamed = await submit(huge, { store });
  assert.equal(streamed.status, 413);
  assert.equal(store.metas.size, 0);
});

test('a file over 64 KB returns 413', async () => {
  const content = 'x'.repeat(65 * 1024);
  const response = await submit(makeRequest(undefined, { name: 'harbor.sbtheme', content }));
  assert.equal(response.status, 413);
});

test('bad fields return 400 with clear messages', async () => {
  const cases: Array<[Record<string, string | string[]>, RegExp]> = [
    [{ themeName: '', maker: 'Sam', tags: [] }, /theme name/i],
    [{ themeName: 'Harbor', maker: 'Sam', description: 'b'.repeat(201), tags: [] }, /200/],
    [{ themeName: '<b>Harbor</b>', maker: 'Sam', tags: [] }, /plain text/i],
    [{ themeName: 'Harbor', maker: 'Sam', tags: ['Nope'] }, /tags only from the list/i],
    [{ themeName: 'Harbor', maker: 'Sam', tags: ['Dark', 'Light', 'Calm', 'Minimal'] }, /at most 3/i],
    [{ themeName: 'Harbor', maker: 'Sam', tags: ['Dark', 'Dark'] }, /only once/i],
    [{ themeName: 'Harbor', maker: 'Sam', tags: ['Dark', 'Nope', 'Calm'] }, /tags only from the list/i],
  ];
  for (const [fields, pattern] of cases) {
    const store = new MemoryThemeStore();
    const response = await submit(makeRequest(fields), { store });
    assert.equal(response.status, 400, JSON.stringify(fields));
    const body = await response.json();
    assert.match(body.error, pattern);
    assert.equal(body.ok, false);
    assert.equal(store.metas.size, 0);
  }
});

test('a missing file returns 400', async () => {
  const response = await submit(makeRequest(undefined, null));
  assert.equal(response.status, 400);
});

test('invalid theme files return 400 with file errors', async () => {
  const cases: Array<[string, RegExp]> = [
    ['{ "format": ', /not valid JSON/i],
    [themeFile({ format: 'other' }), /format/i],
    [themeFile({ version: 3 }), /version/i],
    [themeFile({ tokens: { '--bg': '#112233' } }), /missing required colour token/i],
    [themeFile({ tokens: { ...FULL_TOKENS, '--bogus': '#112233' } }), /unknown token/i],
    [themeFile({ tokens: { ...FULL_TOKENS, '--bg': 'blue' } }), /invalid colour/i],
    [themeFile({ name: '<b>Harbor</b>' }), /plain text/i],
    [themeFile({ description: 'Visit https://example.com' }), /plain text/i],
  ];
  for (const [content, pattern] of cases) {
    const store = new MemoryThemeStore();
    const response = await submit(makeRequest(undefined, { name: 'harbor.sbtheme', content }), { store });
    assert.equal(response.status, 400, content.slice(0, 80));
    const body = await response.json();
    assert.equal(body.ok, false);
    assert.ok(Array.isArray(body.fileErrors) && body.fileErrors.some((m: string) => pattern.test(m)), JSON.stringify(body));
    assert.equal(store.metas.size, 0);
  }
  assert.equal(CORE_COLOR_TOKENS.length, 16);
});

test('a missing token returns 503 and never stores', async () => {
  const response = await submit(makeRequest(), { store: undefined, token: null });
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /not set up/i);
});

test('a storage failure returns a generic 502 without internal details', async () => {
  class FailingStore extends MemoryThemeStore {
    override async createSubmission(): Promise<void> {
      throw new Error('secret internal detail');
    }
  }
  const store = new FailingStore();
  const response = await submit(makeRequest(), { store });
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.doesNotMatch(body.error, /secret|internal/i);
  assert.deepEqual(Object.keys(body).sort(), ['error', 'ok']);
  assert.equal(store.metas.size, 0);
});

test('a traversal file name stays out of the stored path and is cleaned in meta', async () => {
  const store = new MemoryThemeStore();
  const response = await submit(
    makeRequest(undefined, { name: '../../evil.sbtheme', content: themeFile() }),
    { store, makeId: () => 'b'.repeat(32) },
  );
  assert.equal(response.status, 201);
  const id = [...store.metas.keys()][0];
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal(store.metas.get(id)?.fileName, 'evil.sbtheme');
  assert.equal(store.files.get(id), themeFile());
  assert.ok(!id.includes('..'));
});

test('a tag sent as a file part is rejected with 400', async () => {
  const form = new FormData();
  form.set('themeName', 'Harbor');
  form.set('maker', 'Sam');
  form.append('tags', new File(['x'], 'tag.txt'));
  form.append('tags', 'Dark');
  form.set('file', new File([themeFile()], 'harbor.sbtheme', { type: 'application/json' }));
  const request = new Request('http://localhost/api/submit', {
    method: 'POST',
    body: form,
    headers: { cookie: sessionCookie(), origin: 'http://localhost' },
  });
  const store = new MemoryThemeStore();
  const response = await submit(request, { store });
  assert.equal(response.status, 400);
  assert.equal(store.metas.size, 0);
});

function jsonResponse(status: number, body: unknown, contentType = 'application/json'): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': contentType } });
}

const clientSubmission = {
  themeName: 'Harbor',
  maker: 'jason',
  description: 'Calm blue.',
  tags: ['Dark'] as const,
  fileName: 'harbor.sbtheme',
  rawText: themeFile(),
};

test('submitTheme sends a form and resolves only when the server says ok', async () => {
  const originalFetch = globalThis.fetch;
  let seen: { url: string; init?: RequestInit } | null = null;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    seen = { url: String(url), init };
    return jsonResponse(201, { ok: true });
  }) as typeof fetch;
  try {
    const result = await submitTheme({ ...clientSubmission, tags: ['Dark'] });
    assert.deepEqual(result, { ok: true });
    assert.ok(seen);
    assert.equal(seen.url, '/api/submit');
    assert.equal(seen.init?.method, 'POST');
    const form = seen.init?.body as FormData;
    assert.equal(form.get('themeName'), 'Harbor');
    assert.equal(form.get('maker'), 'jason');
    assert.equal(form.get('description'), 'Calm blue.');
    assert.deepEqual(form.getAll('tags'), ['Dark']);
    const file = form.get('file') as File;
    assert.equal(file.name, 'harbor.sbtheme');
    assert.equal(await file.text(), themeFile());
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('submitTheme throws the server message and keeps the status', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => jsonResponse(400, { ok: false, error: 'The file is not valid JSON.' })) as typeof fetch;
  try {
    await assert.rejects(
      () => submitTheme({ ...clientSubmission, tags: ['Dark'] }),
      (error: unknown) =>
        error instanceof Error && /not valid JSON/.test(error.message) && (error as { status?: number }).status === 400,
    );

    globalThis.fetch = (async () =>
      jsonResponse(401, { ok: false, error: 'Sign in with GitHub to submit a theme.' })) as typeof fetch;
    await assert.rejects(
      () => submitTheme({ ...clientSubmission, tags: ['Dark'] }),
      (error: unknown) => error instanceof Error && (error as { status?: number }).status === 401,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('submitTheme never resolves on a non-ok JSON reply or non-JSON reply', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () => jsonResponse(200, { ok: false })) as typeof fetch;
    await assert.rejects(() => submitTheme({ ...clientSubmission, tags: ['Dark'] }), /could not be sent/i);

    globalThis.fetch = (async () => new Response('<html>index</html>', { status: 200, headers: { 'content-type': 'text/html' } })) as typeof fetch;
    await assert.rejects(() => submitTheme({ ...clientSubmission, tags: ['Dark'] }), /not available here/i);

    globalThis.fetch = (async () => {
      throw new TypeError('network down');
    }) as typeof fetch;
    await assert.rejects(() => submitTheme({ ...clientSubmission, tags: ['Dark'] }), /could not be reached/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('submitTheme shows the no-token message from the endpoint', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    jsonResponse(503, { ok: false, error: 'Uploads are not set up on this server yet. Nothing was sent.' })) as typeof fetch;
  try {
    await assert.rejects(
      () => submitTheme({ ...clientSubmission, tags: ['Dark'] }),
      /not set up on this server yet/i,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
