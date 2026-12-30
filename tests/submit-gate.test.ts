import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import SessionProvider from '../src/components/SessionProvider.tsx';
import TopBar from '../src/components/TopBar.tsx';
import SubmitPage from '../src/pages/SubmitPage.tsx';
import AccountSubmissionsPage from '../src/pages/AccountSubmissionsPage.tsx';
import {
  AccountApiError,
  fetchAccountSubmissions,
  formatFileSize,
  formatSubmissionDate,
  parseAccountSubmissions,
  shouldRedirectToSignIn,
  type AccountSubmission,
} from '../src/lib/account.ts';
import { downloadOwnFile } from '../src/lib/accountDownload.ts';
import { fetchSession, loginUrl, parseSessionUser } from '../src/lib/auth.ts';

const USER = { id: '1234567', login: 'jason', avatar: '' };

function render(node: unknown, initialUser?: { id: string; login: string; avatar: string } | null, path = '/'): string {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(
        SessionProvider,
        initialUser === undefined ? {} : { initialUser },
        node as never,
      ),
    ),
  );
}

test('submit page signed out shows the GitHub gate and no form', () => {
  const html = render(createElement(SubmitPage), null, '/submit');
  assert.match(html, /Sign in with GitHub to submit/);
  assert.match(html, /Sign in with GitHub/);
  assert.match(html, /href="\/api\/auth\/login\?returnTo=%2Fsubmit"/);
  assert.match(html, /Your submission is linked to your GitHub account/);
  assert.match(html, /Download your own file at any time/);
  assert.doesNotMatch(html, /<form/);
  assert.doesNotMatch(html, /Theme name/);
  assert.doesNotMatch(html, /Submit theme/);
});

test('submit page signed in shows the account strip and a locked Made by field', () => {
  const html = render(createElement(SubmitPage), USER, '/submit');
  assert.match(html, /Signed in as @jason/);
  assert.match(html, /<form/);
  assert.match(html, /id="theme-maker"[^>]*value="jason"/);
  assert.match(html, /id="theme-maker"[^>]*readOnly/);
  assert.match(html, /Your GitHub username\. Shown as the maker in the gallery\./);
  assert.match(html, /Follow this submission and read feedback/);
  assert.match(html, /href="\/account\/submissions"/);
  assert.doesNotMatch(html, /Sign in with GitHub to submit/);
  assert.doesNotMatch(html, /type="submit"[^>]*>Sign in/);
});

test('submit page shows a checking state while the session loads', () => {
  const html = render(createElement(SubmitPage), undefined, '/submit');
  assert.match(html, /Checking sign-in/);
  assert.doesNotMatch(html, /<form/);
  assert.doesNotMatch(html, /Sign in with GitHub to submit/);
});

test('top bar shows Sign in when signed out and the account chip when signed in', () => {
  const signedOut = render(createElement(TopBar), null, '/submit');
  assert.match(signedOut, /href="\/api\/auth\/login\?returnTo=%2Fsubmit"/);
  assert.match(signedOut, />Sign in</);
  assert.doesNotMatch(signedOut, /account-chip/);

  const signedIn = render(createElement(TopBar), USER, '/submit');
  assert.match(signedIn, /class="account-chip"/);
  assert.match(signedIn, /aria-haspopup="menu"/);
  assert.match(signedIn, />jason</);
  assert.doesNotMatch(signedIn, /href="\/api\/auth\/login/);
});

test('account submissions page asks signed-out visitors to sign in and loads for signed-in users', () => {
  const signedOut = render(createElement(AccountSubmissionsPage), null, '/account/submissions');
  assert.match(signedOut, /Sign in to see your submissions/);
  assert.match(signedOut, /href="\/api\/auth\/login\?returnTo=%2Faccount%2Fsubmissions"/);
  assert.doesNotMatch(signedOut, /No submissions yet/);

  const signedIn = render(createElement(AccountSubmissionsPage), USER, '/account/submissions');
  assert.match(signedIn, /Loading submissions/);
  assert.match(signedIn, /YOUR ACCOUNT|Your account/i);
});

test('account cards show status, download link and reviewer feedback for every status', () => {
  const base = {
    uploadedAt: '2026-12-30T12:00:00.000Z',
    tags: ['Dark' as const],
    fileName: 'harbor.sbtheme',
    fileSize: 3072,
    kind: 'theme' as const,
  };
  const items: AccountSubmission[] = [
    {
      ...base,
      id: '1'.repeat(32),
      themeName: 'Harbor',
      status: 'pending',
      description: 'Calm blue.',
      downloadUrl: `/api/themes/${'1'.repeat(32)}/file`,
    },
    {
      ...base,
      id: '2'.repeat(32),
      themeName: 'Sakura Dusk',
      status: 'rejected',
      feedback: 'The muted text colour is too faint.',
      feedbackAt: '2026-12-30T13:00:00.000Z',
      downloadUrl: `/api/themes/${'2'.repeat(32)}/file`,
    },
    {
      ...base,
      id: '3'.repeat(32),
      themeName: 'Moss & Cream',
      status: 'approved',
      feedback: 'Approved. Lovely contrast.',
      feedbackAt: '2026-12-30T13:05:00.000Z',
      downloadUrl: `/api/themes/${'3'.repeat(32)}/file`,
      galleryUrl: '/',
    },
  ];

  const pendingHtml = render(
    createElement(AccountSubmissionsPage, { initialItems: items, initialTab: 'pending' }),
    USER,
    '/account/submissions',
  );
  assert.match(pendingHtml, /id="subs-tab-pending"[^>]*aria-selected="true"/);
  for (const text of ['Harbor', '>Pending<', 'Submitted 30 Dec 2026', '3 KB', 'harbor.sbtheme']) {
    assert.ok(pendingHtml.includes(text), `pending card misses ${text}`);
  }
  assert.match(pendingHtml, new RegExp(`href="/api/themes/${'1'.repeat(32)}/file"`));
  assert.match(pendingHtml, /In the queue\. A reviewer will check it by hand\./);
  assert.match(pendingHtml, /Send a new version/);
  assert.doesNotMatch(pendingHtml, /Sakura Dusk/);
  assert.doesNotMatch(pendingHtml, /Moss &amp; Cream/);

  const rejectedHtml = render(
    createElement(AccountSubmissionsPage, { initialItems: items, initialTab: 'rejected' }),
    USER,
    '/account/submissions',
  );
  assert.match(rejectedHtml, /Sakura Dusk/);
  assert.match(rejectedHtml, />Needs changes</);
  assert.match(rejectedHtml, /The muted text colour is too faint\./);
  assert.match(rejectedHtml, /Fix the file, then send a new version\./);
  assert.match(rejectedHtml, /Feedback from the reviewer/);
  assert.match(rejectedHtml, /Send a new version/);
  assert.match(rejectedHtml, new RegExp(`href="/api/themes/${'2'.repeat(32)}/file"`));
  assert.doesNotMatch(rejectedHtml, />Harbor</);

  const approvedHtml = render(
    createElement(AccountSubmissionsPage, { initialItems: items, initialTab: 'approved' }),
    USER,
    '/account/submissions',
  );
  assert.match(approvedHtml, /Moss &amp; Cream/);
  assert.match(approvedHtml, />Approved</);
  assert.match(approvedHtml, /Approved\. Lovely contrast\./);
  assert.match(approvedHtml, /Feedback from the reviewer/);
  assert.match(approvedHtml, /View in gallery/);
  assert.doesNotMatch(approvedHtml, /Send a new version/);
  assert.match(approvedHtml, new RegExp(`href="/api/themes/${'3'.repeat(32)}/file"`));
  assert.match(approvedHtml, /Only approved themes show in the gallery\./);
});

test('account page shows the empty state with injected items', () => {
  const html = render(
    createElement(AccountSubmissionsPage, { initialItems: [] }),
    USER,
    '/account/submissions',
  );
  assert.match(html, /No submissions yet/);
  assert.match(html, /href="\/submit"/);
  assert.doesNotMatch(html, /submission-card/);
});

test('the account parser keeps valid records, filters tags and limits URLs', () => {
  const parsed = parseAccountSubmissions([
    {
      id: 'a'.repeat(32),
      kind: 'theme',
      themeName: 'Harbor',
      status: 'approved',
      uploadedAt: '2026-12-30T12:00:00.000Z',
      tags: ['Dark', 'Nope', 'Calm'],
      description: 'Calm blue.',
      fileName: 'harbor.sbtheme',
      fileSize: 3072,
      feedback: 'Lovely.',
      feedbackAt: '2026-12-30T13:00:00.000Z',
      downloadUrl: `/api/themes/${'a'.repeat(32)}/file`,
      galleryUrl: '/',
    },
    {
      id: 'b'.repeat(32),
      themeName: 'Pending One',
      status: 'pending',
      uploadedAt: '2026-12-31T12:00:00.000Z',
      tags: [],
      downloadUrl: `/api/themes/${'b'.repeat(32)}/file`,
      galleryUrl: 'https://evil.example',
      feedback: '',
      fileName: '',
    },
    {
      id: 'e'.repeat(32),
      themeName: 'Protocol Relative Gallery',
      status: 'approved',
      uploadedAt: '2026-12-30T12:00:00.000Z',
      tags: [],
      downloadUrl: `/api/themes/${'e'.repeat(32)}/file`,
      galleryUrl: '//evil.example/gallery',
    },
    {
      id: 'f'.repeat(32),
      themeName: 'Protocol Relative Download',
      status: 'pending',
      uploadedAt: '2026-12-30T12:00:00.000Z',
      tags: [],
      downloadUrl: '//evil.example/file',
    },
    {
      id: 'g'.repeat(32),
      themeName: 'Backslash Download',
      status: 'pending',
      uploadedAt: '2026-12-30T12:00:00.000Z',
      tags: [],
      downloadUrl: '/\\evil.example/file',
    },
    { id: '', themeName: 'No Id', status: 'pending', uploadedAt: 'x', downloadUrl: '/x' },
    { id: 'c', themeName: 'Bad Status', status: 'published', uploadedAt: 'x', downloadUrl: '/x' },
    { id: 'd', themeName: 'Bad URL', status: 'pending', uploadedAt: 'x', downloadUrl: 'https://evil.example' },
    null,
  ]);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[2].themeName, 'Protocol Relative Gallery');
  assert.equal('galleryUrl' in parsed[2], false, 'a protocol-relative gallery URL is dropped');
  assert.deepEqual(parsed[0], {
    id: 'a'.repeat(32),
    kind: 'theme',
    themeName: 'Harbor',
    status: 'approved',
    uploadedAt: '2026-12-30T12:00:00.000Z',
    tags: ['Dark', 'Calm'],
    description: 'Calm blue.',
    fileName: 'harbor.sbtheme',
    fileSize: 3072,
    feedback: 'Lovely.',
    feedbackAt: '2026-12-30T13:00:00.000Z',
    downloadUrl: `/api/themes/${'a'.repeat(32)}/file`,
    galleryUrl: '/',
  });
  assert.deepEqual(parsed[1], {
    id: 'b'.repeat(32),
    kind: 'theme',
    themeName: 'Pending One',
    status: 'pending',
    uploadedAt: '2026-12-31T12:00:00.000Z',
    tags: [],
    downloadUrl: `/api/themes/${'b'.repeat(32)}/file`,
  });
  assert.equal(parseAccountSubmissions({ nope: true }).length, 0);
});

test('a first signed-out visit redirects to sign-in, but an in-tab sign-out does not', () => {
  assert.equal(shouldRedirectToSignIn(true, null, false), false, 'still loading');
  assert.equal(shouldRedirectToSignIn(false, null, false), true, 'first signed-out load');
  assert.equal(shouldRedirectToSignIn(false, USER, false), false, 'signed in');
  assert.equal(shouldRedirectToSignIn(false, null, true), false, 'signed out in this tab');
  assert.equal(shouldRedirectToSignIn(true, USER, true), false, 'loading with a session');
});

test('a download checks /api/auth/me first and reports an expired session instead of starting the download', async () => {
  const expiredCalls: string[] = [];
  let navigated = '';
  const expiredFetcher = (async (input: string | URL | Request) => {
    expiredCalls.push(String(input));
    return new Response(JSON.stringify({ user: null }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  assert.equal(
    await downloadOwnFile('/api/themes/abc/file', {
      fetcher: expiredFetcher,
      navigate: (url) => {
        navigated = url;
      },
    }),
    'expired',
  );
  assert.deepEqual(expiredCalls, ['/api/auth/me']);
  assert.equal(navigated, '');

  const okCalls: string[] = [];
  const okFetcher = (async (input: string | URL | Request) => {
    okCalls.push(String(input));
    return new Response(JSON.stringify({ user: USER }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  assert.equal(
    await downloadOwnFile('/api/themes/abc/file', {
      fetcher: okFetcher,
      navigate: (url) => {
        navigated = url;
      },
    }),
    'started',
  );
  assert.deepEqual(okCalls, ['/api/auth/me']);
  assert.equal(navigated, '/api/themes/abc/file');

  const failingFetcher = (async () => {
    throw new TypeError('offline');
  }) as typeof fetch;
  assert.equal(
    await downloadOwnFile('/api/themes/abc/file', {
      fetcher: failingFetcher,
      navigate: () => {
        throw new Error('must not navigate');
      },
    }),
    'error',
  );

  // A server error (for example missing AUTH_BASE_URL) is not an expired session.
  const unavailableFetcher = (async () =>
    new Response(JSON.stringify({ ok: false, error: 'Sign-in is not set up on this server yet.' }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;
  assert.equal(
    await downloadOwnFile('/api/themes/abc/file', {
      fetcher: unavailableFetcher,
      navigate: () => {
        throw new Error('must not navigate');
      },
    }),
    'error',
  );
});

test('account dates and file sizes render like the mockups', () => {
  assert.equal(formatSubmissionDate('2026-12-30T12:00:00.000Z'), '30 Dec 2026');
  assert.equal(formatSubmissionDate('not a date'), 'not a date');
  assert.equal(formatFileSize(3072), '3 KB');
  assert.equal(formatFileSize(10), '1 KB');
  assert.equal(formatFileSize(0), null);
  assert.equal(formatFileSize(undefined), null);
});

test('fetchAccountSubmissions returns the list, surfaces 401 and rejects other replies', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify([{ id: 'a', themeName: 'Harbor', status: 'pending', uploadedAt: 'x', downloadUrl: '/api/themes/a/file' }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    const list = await fetchAccountSubmissions();
    assert.equal(list.length, 1);
    assert.equal(list[0].themeName, 'Harbor');

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: false, error: 'Sign in with GitHub to see your submissions.' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    await assert.rejects(
      () => fetchAccountSubmissions(),
      (error: unknown) =>
        error instanceof AccountApiError && error.status === 401 && /sign in/i.test(error.message),
    );

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ nope: true }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
    await assert.rejects(() => fetchAccountSubmissions(), /not a list/i);

    globalThis.fetch = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    await assert.rejects(() => fetchAccountSubmissions(), /could not be reached/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('session helpers parse /api/auth/me safely and build the login URL', async () => {
  assert.equal(loginUrl('/submit'), '/api/auth/login?returnTo=%2Fsubmit');
  assert.equal(loginUrl(), '/api/auth/login?returnTo=%2F');
  assert.deepEqual(parseSessionUser({ id: '123', login: 'jason', avatar: '' }), { id: '123', login: 'jason', avatar: '' });
  assert.equal(parseSessionUser({ id: 'abc', login: 'jason', avatar: '' }), null);
  assert.equal(parseSessionUser({ id: '123', login: '', avatar: '' }), null);
  assert.equal(parseSessionUser(null), null);

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ user: { id: '123', login: 'jason', avatar: 'https://a.example/x.png' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    assert.deepEqual(await fetchSession(), { id: '123', login: 'jason', avatar: 'https://a.example/x.png' });

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ user: null }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
    assert.equal(await fetchSession(), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
