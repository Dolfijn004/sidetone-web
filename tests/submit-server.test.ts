import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleSubmit, POST, GET, PUT, PATCH, DELETE, OPTIONS, HEAD, MAX_REQUEST_BYTES } from '../api/submit.ts';
import { ALLOWED_COLOR_TOKENS, CORE_COLOR_TOKENS } from '../src/lib/themeFile.ts';
import { submitTheme } from '../src/lib/submitTheme.ts';

const FULL_TOKENS = Object.fromEntries(ALLOWED_COLOR_TOKENS.map((token) => [token, '#112233']));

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
  headers: Record<string, string> = {},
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
  return new Request('http://localhost/api/submit', { method: 'POST', body: form, headers });
}

type PutCall = { pathname: string; body: unknown; options: Record<string, unknown> };

function fakePut(calls: PutCall[], failOnSecond = false) {
  let count = 0;
  return (async (pathname: string, body: unknown, options: Record<string, unknown>) => {
    count += 1;
    calls.push({ pathname, body, options });
    if (failOnSecond && count === 2) throw new Error('secret internal detail');
    return { pathname, url: 'https://example.invalid/blob' };
  }) as never;
}

test('a valid theme is stored privately under a random id with pending meta', async () => {
  const calls: PutCall[] = [];
  const response = await handleSubmit(makeRequest(), {
    put: fakePut(calls),
    token: 'test-token',
    now: () => new Date('2026-12-29T12:00:00.000Z'),
    makeId: () => 'abc123def456abc123def456abc12345',
  });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].pathname, 'submissions/abc123def456abc123def456abc12345/theme.sbtheme');
  assert.equal(calls[1].pathname, 'submissions/abc123def456abc123def456abc12345/meta.json');
  assert.equal(calls[0].body, themeFile());
  for (const call of calls) {
    assert.equal(call.options.access, 'private');
    assert.equal(call.options.addRandomSuffix, false);
    assert.equal(call.options.token, 'test-token');
  }
  const meta = JSON.parse(String(calls[1].body));
  assert.equal(meta.status, 'pending');
  assert.equal(meta.uploadedAt, '2026-12-29T12:00:00.000Z');
  assert.equal(meta.themeName, 'Harbor');
  assert.equal(meta.maker, 'Sam');
  assert.equal(meta.description, 'Calm blue.');
  assert.deepEqual(meta.tags, ['Dark', 'Calm']);
  assert.equal(meta.fileName, 'harbor.sbtheme');
  assert.deepEqual(meta.theme, { name: 'Harbor', version: 2, base: 'dark' });
  assert.ok(!calls[0].pathname.includes('Harbor'));
});

test('the generated id is long, random and made of hex characters', async () => {
  const calls: PutCall[] = [];
  await handleSubmit(makeRequest(), { put: fakePut(calls), token: 'test-token' });
  const match = /^submissions\/([0-9a-f]{32})\/theme\.sbtheme$/.exec(calls[0].pathname);
  assert.ok(match, `unexpected pathname ${calls[0].pathname}`);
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
      headers: { 'content-type': 'multipart/form-data; boundary=abc' },
      body: 'not really multipart',
    }),
  );
  assert.equal(response.status, 400);
  assert.equal((await response.json()).ok, false);
});

test('wrong request type returns 415', async () => {
  const response = await POST(
    new Request('http://localhost/api/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    }),
  );
  assert.equal(response.status, 415);
  assert.equal((await response.json()).ok, false);
});

test('wrong file extension returns 415 and never stores', async () => {
  const calls: PutCall[] = [];
  const response = await handleSubmit(makeRequest(undefined, { name: 'harbor.txt', content: themeFile() }), {
    put: fakePut(calls),
    token: 'test-token',
  });
  assert.equal(response.status, 415);
  assert.equal(calls.length, 0);
});

test('an oversized request body is rejected with 413 before parsing', async () => {
  const declared = await handleSubmit(
    new Request('http://localhost/api/submit', {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=x', 'content-length': String(MAX_REQUEST_BYTES + 1) },
      body: 'x',
    }),
    { put: fakePut([]), token: 'test-token' },
  );
  assert.equal(declared.status, 413);

  const huge = makeRequest(undefined, { name: 'harbor.sbtheme', content: 'x'.repeat(MAX_REQUEST_BYTES + 2000) });
  const streamed = await handleSubmit(huge, { put: fakePut([]), token: 'test-token' });
  assert.equal(streamed.status, 413);
});

test('a file over 64 KB returns 413', async () => {
  const content = 'x'.repeat(65 * 1024);
  const response = await handleSubmit(makeRequest(undefined, { name: 'harbor.sbtheme', content }), {
    put: fakePut([]),
    token: 'test-token',
  });
  assert.equal(response.status, 413);
});

test('bad fields return 400 with clear messages', async () => {
  const long = 'a'.repeat(61);
  const cases: Array<[Record<string, string | string[]>, RegExp]> = [
    [{ themeName: '', maker: 'Sam', tags: [] }, /theme name/i],
    [{ themeName: 'Harbor', maker: long, tags: [] }, /at most 60/i],
    [{ themeName: 'Harbor', maker: 'Sam', description: 'b'.repeat(201), tags: [] }, /200/],
    [{ themeName: '<b>Harbor</b>', maker: 'Sam', tags: [] }, /plain text/i],
    [{ themeName: 'Harbor', maker: 'Sam', tags: ['Nope'] }, /tags only from the list/i],
    [{ themeName: 'Harbor', maker: 'Sam', tags: ['Dark', 'Light', 'Calm', 'Minimal'] }, /at most 3/i],
    [{ themeName: 'Harbor', maker: 'Sam', tags: ['Dark', 'Dark'] }, /only once/i],
    [{ themeName: 'Harbor', maker: 'Sam', tags: ['Dark', 'Nope', 'Calm'] }, /tags only from the list/i],
  ];
  for (const [fields, pattern] of cases) {
    const calls: PutCall[] = [];
    const response = await handleSubmit(makeRequest(fields), { put: fakePut(calls), token: 'test-token' });
    assert.equal(response.status, 400, JSON.stringify(fields));
    const body = await response.json();
    assert.match(body.error, pattern);
    assert.equal(body.ok, false);
    assert.equal(calls.length, 0);
  }
});

test('a missing file returns 400', async () => {
  const response = await handleSubmit(makeRequest(undefined, null), { put: fakePut([]), token: 'test-token' });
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
    const calls: PutCall[] = [];
    const response = await handleSubmit(makeRequest(undefined, { name: 'harbor.sbtheme', content }), {
      put: fakePut(calls),
      token: 'test-token',
    });
    assert.equal(response.status, 400, content.slice(0, 80));
    const body = await response.json();
    assert.equal(body.ok, false);
    assert.ok(Array.isArray(body.fileErrors) && body.fileErrors.some((m: string) => pattern.test(m)), JSON.stringify(body));
    assert.equal(calls.length, 0);
  }
  assert.equal(CORE_COLOR_TOKENS.length, 16);
});

test('a missing token returns 503 and never stores', async () => {
  const calls: PutCall[] = [];
  const response = await handleSubmit(makeRequest(), { put: fakePut(calls), token: null });
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /not set up/i);
  assert.equal(calls.length, 0);
});

test('a storage failure returns a generic 502 without internal details and cleans up', async () => {
  const calls: PutCall[] = [];
  const deleted: string[] = [];
  const response = await handleSubmit(makeRequest(), {
    put: fakePut(calls, true),
    del: (async (pathname: string) => {
      deleted.push(pathname);
      return { deleted: true };
    }) as never,
    token: 'test-token',
  });
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.doesNotMatch(body.error, /secret|internal/i);
  assert.doesNotMatch(JSON.stringify(body), /test-token/);
  assert.deepEqual(Object.keys(body).sort(), ['error', 'ok']);
  assert.equal(deleted.length, 1);
  assert.match(deleted[0], /^submissions\/[0-9a-f]{32}\/theme\.sbtheme$/);
});

test('a traversal file name stays out of the stored path and is cleaned in meta', async () => {
  const calls: PutCall[] = [];
  const response = await handleSubmit(
    makeRequest(undefined, { name: '../../evil.sbtheme', content: themeFile() }),
    { put: fakePut(calls), token: 'test-token' },
  );
  assert.equal(response.status, 201);
  for (const call of calls) {
    assert.match(call.pathname, /^submissions\/[0-9a-f]{32}\/(theme\.sbtheme|meta\.json)$/);
    assert.ok(!call.pathname.includes('..'));
  }
  const meta = JSON.parse(String(calls[1].body));
  assert.equal(meta.fileName, 'evil.sbtheme');
});

test('a tag sent as a file part is rejected with 400', async () => {
  const form = new FormData();
  form.set('themeName', 'Harbor');
  form.set('maker', 'Sam');
  form.append('tags', new File(['x'], 'tag.txt'));
  form.append('tags', 'Dark');
  form.set('file', new File([themeFile()], 'harbor.sbtheme', { type: 'application/json' }));
  const request = new Request('http://localhost/api/submit', { method: 'POST', body: form });
  const response = await handleSubmit(request, { put: fakePut([]), token: 'test-token' });
  assert.equal(response.status, 400);
});

function jsonResponse(status: number, body: unknown, contentType = 'application/json'): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': contentType } });
}

const clientSubmission = {
  themeName: 'Harbor',
  maker: 'Sam',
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
    assert.equal(form.get('maker'), 'Sam');
    assert.equal(form.get('description'), 'Calm blue.');
    assert.deepEqual(form.getAll('tags'), ['Dark']);
    const file = form.get('file') as File;
    assert.equal(file.name, 'harbor.sbtheme');
    assert.equal(await file.text(), themeFile());
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('submitTheme throws the server message when the endpoint rejects', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => jsonResponse(400, { ok: false, error: 'The file is not valid JSON.' })) as typeof fetch;
  try {
    await assert.rejects(() => submitTheme({ ...clientSubmission, tags: ['Dark'] }), /not valid JSON/);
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
