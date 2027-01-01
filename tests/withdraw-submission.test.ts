import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { DELETE, handleWithdraw } from '../api/account/submissions/[id].ts';
import { GET as ACCOUNT_LIST } from '../api/account/submissions.ts';
import WithdrawDialog from '../src/components/WithdrawDialog.tsx';
import SubmissionCard from '../src/components/SubmissionCard.tsx';
import {
  AccountApiError,
  removeAccountSubmission,
  withdrawSubmission,
  type AccountSubmission,
} from '../src/lib/account.ts';
import type { StoredThemeMeta } from '../src/lib/themeStore.ts';
import { MemoryThemeStore } from './helpers/memoryStore.ts';
import { TEST_SESSION_SECRET, sessionCookieHeader } from './helpers/session.ts';

const SECRET = TEST_SESSION_SECRET;
const ALICE = { uid: '111111', login: 'alice', avatar: '' };
const BOB = { uid: '222222', login: 'bob', avatar: '' };
const NOW = new Date('2026-12-30T12:00:00.000Z');

const ID_PENDING = 'a'.repeat(32);
const ID_REJECTED = 'b'.repeat(32);
const ID_APPROVED = 'c'.repeat(32);
const ID_BOB = 'd'.repeat(32);
const ID_UNOWNED = 'e'.repeat(32);
const ID_UNKNOWN = 'f'.repeat(32);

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

type WithdrawRequestOptions = {
  user?: typeof ALICE | typeof BOB | null;
  origin?: string | null;
  method?: string;
  url?: string;
};

function withdrawRequest(id: string, options: WithdrawRequestOptions = {}): Request {
  const headers: Record<string, string> = {};
  const origin = options.origin === undefined ? 'http://localhost' : options.origin;
  if (origin) headers.origin = origin;
  const user = options.user === undefined ? ALICE : options.user;
  if (user) headers.cookie = cookieFor(user);
  return new Request(options.url ?? `http://localhost/api/account/submissions/${id}`, {
    method: options.method ?? 'DELETE',
    headers,
  });
}

function deps(store: MemoryThemeStore, extra: Record<string, unknown> = {}) {
  return { store, sessionSecret: SECRET, now: () => NOW, ...extra };
}

test('an owner withdraws a pending submission and the meta and file are removed', async () => {
  class SpyStore extends MemoryThemeStore {
    deleted: Array<{ id: string; filePath?: string }> = [];

    override async deleteSubmission(id: string, filePath?: string): Promise<void> {
      this.deleted.push({ id, filePath });
      await super.deleteSubmission(id);
    }
  }

  const store = new SpyStore();
  const versioned = `submissions/${ID_PENDING}/theme-1111111111111111.sbtheme`;
  store.addMeta(meta(ID_PENDING, 'pending', { filePath: versioned }));
  store.addFile(ID_PENDING, '{"file":true}');
  const otherPending = meta('1'.repeat(32), 'pending');
  store.addMeta(otherPending);
  store.addFile(otherPending.id, '{"keep":true}');

  const response = await DELETE(withdrawRequest(ID_PENDING), deps(store));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { ok: true, id: ID_PENDING });
  assert.equal(store.metas.has(ID_PENDING), false, 'meta is removed');
  assert.equal(store.files.has(ID_PENDING), false, 'file is removed');
  assert.deepEqual(store.deleted, [{ id: ID_PENDING, filePath: versioned }]);
  assert.equal(store.metas.has(otherPending.id), true, 'other pending submissions stay');

  const list = await ACCOUNT_LIST(
    new Request('http://localhost/api/account/submissions', {
      headers: { cookie: cookieFor(ALICE) },
    }),
    deps(store),
  );
  assert.equal(list.status, 200);
  const listed = await list.json();
  assert.equal(listed.some((entry: { id: string }) => entry.id === ID_PENDING), false);
  assert.equal(listed.length, 1, 'pending quota is freed for this account');
});

test('withdraw is limited to the owner and leaves other submissions untouched', async () => {
  const store = new MemoryThemeStore();
  store.addMeta(meta(ID_PENDING, 'pending'));
  store.addFile(ID_PENDING, '{"alice":true}');
  store.addMeta(meta(ID_BOB, 'pending', { owner: { provider: 'github', id: BOB.uid, login: BOB.login } }));
  store.addFile(ID_BOB, '{"bob":true}');
  store.addMeta(meta(ID_UNOWNED, 'pending', { owner: undefined }));
  store.addFile(ID_UNOWNED, '{"unowned":true}');
  const before = JSON.stringify(store.metas.get(ID_PENDING));
  const d = deps(store);

  const bob = await DELETE(withdrawRequest(ID_PENDING, { user: BOB }), d);
  assert.equal(bob.status, 404);
  assert.equal((await bob.json()).error, 'Submission not found.');
  assert.equal(JSON.stringify(store.metas.get(ID_PENDING)), before);
  assert.equal(store.files.get(ID_PENDING), '{"alice":true}');

  const signedOut = await DELETE(withdrawRequest(ID_PENDING, { user: null }), d);
  assert.equal(signedOut.status, 401);
  assert.match((await signedOut.json()).error, /sign in with github/i);

  const unknown = await DELETE(withdrawRequest(ID_UNKNOWN), d);
  assert.equal(unknown.status, 404);

  const unowned = await DELETE(withdrawRequest(ID_UNOWNED), d);
  assert.equal(unowned.status, 404);
  assert.equal(store.metas.has(ID_UNOWNED), true);
  assert.equal(store.files.get(ID_UNOWNED), '{"unowned":true}');

  const badId = await DELETE(withdrawRequest('not-an-id'), d);
  assert.equal(badId.status, 404);

  const wrongOrigin = await DELETE(withdrawRequest(ID_PENDING, { origin: 'https://evil.example' }), d);
  assert.equal(wrongOrigin.status, 403);
  assert.match((await wrongOrigin.json()).error, /from this site/i);

  const missingOrigin = await DELETE(withdrawRequest(ID_PENDING, { origin: null }), d);
  assert.equal(missingOrigin.status, 403);

  const wrongMethod = await handleWithdraw(withdrawRequest(ID_PENDING, { method: 'POST' }), d);
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'DELETE');

  const noSecret = await DELETE(withdrawRequest(ID_PENDING), { store, sessionSecret: null, now: () => NOW });
  assert.equal(noSecret.status, 503);

  const noStore = await DELETE(withdrawRequest(ID_PENDING), {
    sessionSecret: SECRET,
    now: () => NOW,
    token: null,
  });
  assert.equal(noStore.status, 503);

  const remote = 'https://sidetone.example';
  const noBase = await DELETE(
    withdrawRequest(ID_PENDING, { url: `${remote}/api/account/submissions/${ID_PENDING}`, origin: remote }),
    { store, sessionSecret: SECRET, now: () => NOW, baseUrl: null },
  );
  assert.equal(noBase.status, 503);
  assert.equal(JSON.stringify(store.metas.get(ID_PENDING)), before);
  assert.equal(store.files.get(ID_PENDING), '{"alice":true}');
});

test('an approved submission cannot be withdrawn and stays public', async () => {
  const store = new MemoryThemeStore();
  store.addMeta(meta(ID_APPROVED, 'approved'));
  store.addFile(ID_APPROVED, '{"approved":true}');
  const before = JSON.stringify(store.metas.get(ID_APPROVED));

  const response = await DELETE(withdrawRequest(ID_APPROVED), deps(store));
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /already approved/i);
  assert.match(body.error, /cannot be withdrawn/i);
  assert.equal(JSON.stringify(store.metas.get(ID_APPROVED)), before);
  assert.equal(store.files.get(ID_APPROVED), '{"approved":true}');
});

test('withdraw refuses a submission approved between the two meta reads', async () => {
  class SecondReadStore extends MemoryThemeStore {
    calls = 0;

    override async readMeta(id: string): Promise<StoredThemeMeta | null> {
      this.calls += 1;
      const current = await super.readMeta(id);
      if (!current) return current;
      if (this.calls === 2) return { ...current, status: 'approved' };
      return current;
    }
  }
  const store = new SecondReadStore();
  store.addMeta(meta(ID_PENDING, 'pending'));
  store.addFile(ID_PENDING, '{"pending":true}');

  const response = await DELETE(withdrawRequest(ID_PENDING), deps(store));
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /already approved/i);
  assert.equal(store.calls, 2, 'meta is read again before delete');
  assert.equal(store.metas.has(ID_PENDING), true);
  assert.equal(store.files.get(ID_PENDING), '{"pending":true}');
});

test('a rejected submission cannot be withdrawn and stays untouched', async () => {
  const store = new MemoryThemeStore();
  store.addMeta(meta(ID_REJECTED, 'rejected', { feedback: 'Fix the contrast.' }));
  store.addFile(ID_REJECTED, '{"rejected":true}');
  const before = JSON.stringify(store.metas.get(ID_REJECTED));

  const response = await DELETE(withdrawRequest(ID_REJECTED), deps(store));
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /only pending submissions can be withdrawn/i);
  assert.equal(JSON.stringify(store.metas.get(ID_REJECTED)), before);
  assert.equal(store.files.get(ID_REJECTED), '{"rejected":true}');
});

test('a storage failure returns 502 and keeps the submission', async () => {
  class FailingStore extends MemoryThemeStore {
    override async deleteSubmission(): Promise<void> {
      throw new Error('delete failed');
    }
  }
  const store = new FailingStore();
  store.addMeta(meta(ID_PENDING, 'pending'));
  store.addFile(ID_PENDING, '{"file":true}');

  const response = await DELETE(withdrawRequest(ID_PENDING), deps(store));
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /could not be withdrawn/i);
  assert.equal(store.metas.has(ID_PENDING), true);
  assert.equal(store.files.get(ID_PENDING), '{"file":true}');
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('withdrawSubmission sends DELETE and reports server errors', async () => {
  const originalFetch = globalThis.fetch;
  const id = ID_PENDING;
  try {
    let seen: { url: string; init?: RequestInit } | null = null;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      seen = { url: String(url), init };
      return jsonResponse(200, { ok: true, id });
    }) as typeof fetch;
    await withdrawSubmission(id);
    assert.ok(seen);
    assert.equal(seen.url, `/api/account/submissions/${id}`);
    assert.equal(seen.init?.method, 'DELETE');

    globalThis.fetch = (async () =>
      jsonResponse(409, { ok: false, error: 'This theme is already approved and is public.' })) as typeof fetch;
    await assert.rejects(
      () => withdrawSubmission(id),
      (error: unknown) =>
        error instanceof AccountApiError && error.status === 409 && /already approved/.test(error.message),
    );

    globalThis.fetch = (async () =>
      jsonResponse(401, { ok: false, error: 'Sign in with GitHub to withdraw a theme.' })) as typeof fetch;
    await assert.rejects(
      () => withdrawSubmission(id),
      (error: unknown) => error instanceof AccountApiError && error.status === 401,
    );

    globalThis.fetch = (async () => jsonResponse(200, { ok: false })) as typeof fetch;
    await assert.rejects(
      () => withdrawSubmission(id),
      (error: unknown) => error instanceof AccountApiError && error.status === 502,
    );

    globalThis.fetch = (async () => {
      throw new Error('network down');
    }) as typeof fetch;
    await assert.rejects(
      () => withdrawSubmission(id),
      (error: unknown) => error instanceof AccountApiError && error.status === 0,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

const USER = { id: '1234567', login: 'jason', avatar: '' };

const base = {
  uploadedAt: '2026-12-30T12:00:00.000Z',
  tags: ['Dark' as const],
  kind: 'theme' as const,
};

function item(status: AccountSubmission['status'], extra: Partial<AccountSubmission> = {}): AccountSubmission {
  const id = '2'.repeat(32);
  return {
    ...base,
    id,
    themeName: 'Harbor',
    status,
    fileName: 'harbor.sbtheme',
    fileSize: 3072,
    downloadUrl: `/api/themes/${id}/file`,
    ...extra,
  };
}

function renderCard(status: AccountSubmission['status']): string {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: ['/account/submissions'] },
      createElement(SubmissionCard, { item: item(status), maker: 'jason' }),
    ),
  );
}

test('only pending cards show a Withdraw action and approved and rejected cards do not', () => {
  const pendingHtml = renderCard('pending');
  assert.match(pendingHtml, />Withdraw</);
  assert.match(pendingHtml, /Send a new version/);

  const approvedHtml = renderCard('approved');
  assert.doesNotMatch(approvedHtml, />Withdraw</);
  assert.doesNotMatch(approvedHtml, /Send a new version/);

  const rejectedHtml = renderCard('rejected');
  assert.doesNotMatch(rejectedHtml, />Withdraw</);
  assert.match(rejectedHtml, /Send a new version/);
});

test('the withdraw dialog explains the removal and cannot be undone', () => {
  const html = renderToStaticMarkup(
    createElement(WithdrawDialog, {
      themeName: 'Harbor',
      submitting: false,
      error: '',
      sessionExpired: false,
      onCancel: () => undefined,
      onConfirm: () => undefined,
    }),
  );
  assert.match(html, /<dialog[^>]*class="withdraw-dialog"/);
  assert.match(html, /Withdraw this submission\?/);
  assert.match(html, /This removes Harbor and its file from your submissions\. It cannot be undone\./);
  assert.match(html, />Cancel</);
  assert.match(html, />Withdraw submission</);
});

test('the withdraw dialog shows an error and keeps the confirm button disabled while sending', () => {
  const errorHtml = renderToStaticMarkup(
    createElement(WithdrawDialog, {
      themeName: 'Harbor',
      submitting: false,
      error: 'The submission could not be withdrawn.',
      sessionExpired: true,
      onCancel: () => undefined,
      onConfirm: () => undefined,
    }),
  );
  assert.match(errorHtml, /role="alert"/);
  assert.match(errorHtml, /The submission could not be withdrawn\./);
  assert.match(errorHtml, /Sign in again/);

  const sendingHtml = renderToStaticMarkup(
    createElement(WithdrawDialog, {
      themeName: 'Harbor',
      submitting: true,
      error: '',
      sessionExpired: false,
      onCancel: () => undefined,
      onConfirm: () => undefined,
    }),
  );
  assert.match(sendingHtml, />Withdrawing…</);
  assert.match(sendingHtml, /<button[^>]*disabled=""[^>]*>Cancel</);
  assert.doesNotMatch(sendingHtml, />Withdraw submission</);
});

test('removeAccountSubmission removes only the withdrawn item', () => {
  const first = item('pending');
  const second = { ...item('pending'), id: '3'.repeat(32), themeName: 'Dune' };
  const next = removeAccountSubmission([first, second], first.id);
  assert.deepEqual(next, [second]);
  assert.equal(removeAccountSubmission([first], '4'.repeat(32)).length, 1);
});
