import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import SessionProvider from '../src/components/SessionProvider.tsx';
import AccountSubmissionsPage from '../src/pages/AccountSubmissionsPage.tsx';
import SubmissionCard from '../src/components/SubmissionCard.tsx';
import SubmissionUpdateForm from '../src/components/SubmissionUpdateForm.tsx';
import {
  defaultSubmissionTab,
  replaceAccountSubmission,
  submissionCounts,
  type AccountSubmission,
} from '../src/lib/account.ts';

const USER = { id: '1234567', login: 'jason', avatar: '' };

const base = {
  uploadedAt: '2026-12-30T12:00:00.000Z',
  tags: ['Dark' as const],
  kind: 'theme' as const,
};

function item(
  n: number,
  status: AccountSubmission['status'],
  themeName: string,
  extra: Partial<AccountSubmission> = {},
): AccountSubmission {
  const id = n.toString(16).padStart(32, '0');
  return {
    ...base,
    id,
    themeName,
    status,
    fileName: 'harbor.sbtheme',
    fileSize: 3072,
    downloadUrl: `/api/themes/${id}/file`,
    ...extra,
  };
}

function render(
  node: unknown,
  initialUser: { id: string; login: string; avatar: string } | null = USER,
  path = '/account/submissions',
): string {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(SessionProvider, { initialUser }, node as never),
    ),
  );
}

test('submissions page shows three tabs with count pills and defaults to Pending', () => {
  const items = [
    item(1, 'pending', 'Harbor'),
    item(2, 'pending', 'Dune'),
    item(3, 'approved', 'Moss & Cream'),
    item(4, 'rejected', 'Sakura Dusk'),
  ];
  const html = render(createElement(AccountSubmissionsPage, { initialItems: items }));
  assert.match(html, /role="tablist"/);
  assert.equal((html.match(/role="tab"/g) ?? []).length, 3);
  assert.match(html, /id="subs-tab-pending"[^>]*aria-selected="true"/);
  assert.match(html, /id="subs-tab-approved"[^>]*aria-selected="false"/);
  assert.match(html, /id="subs-tab-rejected"[^>]*aria-selected="false"/);
  assert.match(html, /id="subs-tab-pending"[^>]*tabindex="0"/i);
  assert.match(html, /id="subs-tab-approved"[^>]*tabindex="-1"/i);
  assert.match(html, /id="subs-tab-rejected"[^>]*tabindex="-1"/i);
  assert.match(html, />Pending</);
  assert.match(html, />Approved</);
  assert.match(html, />Needs changes</);
  assert.match(html, /aria-label="2 submissions">2</);
  assert.match(html, /aria-label="1 submission">1</);
  assert.equal((html.match(/aria-label="1 submission"/g) ?? []).length, 2, 'Approved and Needs changes have one each');
  // Only the active tab's cards are in the page.
  assert.match(html, />Harbor</);
  assert.match(html, />Dune</);
  assert.doesNotMatch(html, /Moss &amp; Cream/);
  assert.doesNotMatch(html, /Sakura Dusk/);
  assert.equal((html.match(/Send a new version/g) ?? []).length, 2, 'one update button per pending card');
  assert.match(html, /Only approved themes show in the gallery\./);
});

test('the default tab is the first non-empty tab when Pending is empty', () => {
  const approved = [item(3, 'approved', 'Moss & Cream', { galleryUrl: '/' }), item(4, 'rejected', 'Sakura Dusk')];
  const approvedHtml = render(createElement(AccountSubmissionsPage, { initialItems: approved }));
  assert.match(approvedHtml, /id="subs-tab-approved"[^>]*aria-selected="true"/);
  assert.match(approvedHtml, /aria-label="0 submissions">0</);
  assert.match(approvedHtml, /Moss &amp; Cream/);
  assert.doesNotMatch(approvedHtml, /Sakura Dusk/);
  assert.doesNotMatch(approvedHtml, /Send a new version/);

  const onlyRejected = [item(4, 'rejected', 'Sakura Dusk', { feedback: 'The muted text colour is too faint.' })];
  const rejectedHtml = render(createElement(AccountSubmissionsPage, { initialItems: onlyRejected }));
  assert.match(rejectedHtml, /id="subs-tab-rejected"[^>]*aria-selected="true"/);
  assert.match(rejectedHtml, />Needs changes</);
  assert.match(rejectedHtml, />Sakura Dusk</);
  assert.match(rejectedHtml, /The muted text colour is too faint\./);
  assert.match(rejectedHtml, /Feedback from the reviewer/);
  assert.match(rejectedHtml, /Fix the file, then send a new version\./);
  assert.match(rejectedHtml, /Send a new version/);
});

test('an explicitly chosen empty tab shows its own empty message', () => {
  const items = [item(1, 'pending', 'Harbor')];
  const html = render(
    createElement(AccountSubmissionsPage, { initialItems: items, initialTab: 'approved' }),
  );
  assert.match(html, /id="subs-tab-approved"[^>]*aria-selected="true"/);
  assert.match(html, /No approved submissions yet\./);
  assert.doesNotMatch(html, />Harbor</);
});

test('submission counts and default tab follow the API status values', () => {
  const items = [
    item(1, 'pending', 'A'),
    item(2, 'approved', 'B'),
    item(3, 'approved', 'C'),
    item(4, 'rejected', 'D'),
  ];
  assert.deepEqual(submissionCounts(items), { pending: 1, approved: 2, rejected: 1 });
  assert.equal(defaultSubmissionTab(items), 'pending');
  assert.equal(defaultSubmissionTab(items.slice(1)), 'approved');
  assert.equal(defaultSubmissionTab(items.slice(3)), 'rejected');
  assert.equal(defaultSubmissionTab([]), 'pending');
});

test('the update form is prefilled with the current name, description, tags and a locked maker', () => {
  const id = (11).toString(16).padStart(32, '0');
  const rejected = item(11, 'rejected', 'Sakura Dusk', {
    description: 'Soft pink in the evening.',
    tags: ['Colourful', 'Calm'],
    feedback: 'The muted text colour is too faint.',
    feedbackAt: '2026-12-30T13:00:00.000Z',
  });
  const html = renderToStaticMarkup(
    createElement(SubmissionUpdateForm, {
      item: rejected,
      maker: 'jason',
      onUpdated: () => undefined,
      onCancel: () => undefined,
    }),
  );
  assert.match(html, /<form[^>]*class="update-form"/);
  assert.match(html, new RegExp(`id="update-${id}-theme-name"[^>]*value="Sakura Dusk"`));
  assert.match(html, new RegExp(`id="update-${id}-theme-description"[^>]*value="Soft pink in the evening\\."`));
  assert.match(html, new RegExp(`id="update-${id}-theme-maker"[^>]*readOnly`));
  assert.match(html, new RegExp(`id="update-${id}-theme-maker"[^>]*value="jason"`));
  assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 2, 'current tags are selected');
  assert.match(html, /class="chip selected"[^>]*aria-pressed="true"[^>]*>Colourful</);
  assert.match(html, /class="chip selected"[^>]*aria-pressed="true"[^>]*>Calm</);
  assert.match(html, /type="file"/);
  assert.match(html, /accept="\.sbtheme,application\/json"/);
  assert.match(html, /New theme file/);
  assert.match(html, /Current file: harbor\.sbtheme\. Choose a new \.sbtheme file to replace it\./);
  assert.match(html, /Send new version/);
  assert.match(html, /Cancel/);
  assert.match(html, /The earlier feedback stays visible until a reviewer clears it\./);
});

test('a just-updated pending card shows the short notice and keeps earlier feedback', () => {
  const updated = item(21, 'pending', 'Sakura Dusk updated', {
    description: 'New line.',
    feedback: 'Fix the contrast.',
    feedbackAt: '2026-12-30T13:00:00.000Z',
  });
  const html = renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: ['/account/submissions'] },
      createElement(SubmissionCard, { item: updated, maker: 'jason', justUpdated: true }),
    ),
  );
  assert.match(html, /New version saved\. Your theme is back in the queue\./);
  assert.match(html, /In the queue\. A reviewer will check it by hand\./);
  assert.match(html, />Pending</);
  assert.match(html, /Fix the contrast\./);
  assert.match(html, /Send a new version/);
  assert.doesNotMatch(html, /aria-controls=/i, 'closed form is not referenced by aria-controls');
});

test('replaceAccountSubmission moves an updated item to pending and keeps feedback', () => {
  const items = [
    item(1, 'rejected', 'Sakura Dusk', { feedback: 'Fix the contrast.' }),
    item(2, 'approved', 'Moss & Cream', { galleryUrl: '/' }),
  ];
  const updated: AccountSubmission = {
    ...items[0],
    status: 'pending',
    themeName: 'Sakura Dusk v2',
    description: 'New line.',
  };
  const next = replaceAccountSubmission(items, updated);
  assert.equal(next[0].id, items[0].id);
  assert.equal(next[0].status, 'pending');
  assert.equal(next[0].themeName, 'Sakura Dusk v2');
  assert.equal(next[0].description, 'New line.');
  assert.equal(next[0].feedback, 'Fix the contrast.');
  assert.equal(next[0].feedbackAt, items[0].feedbackAt);
  assert.equal(next[1], items[1]);
  assert.equal(items[0].status, 'rejected', 'the input list is not changed');
});
