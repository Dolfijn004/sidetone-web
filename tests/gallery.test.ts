import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import GalleryPage from '../src/pages/GalleryPage.tsx';
import type { GalleryTheme } from '../src/data/themes.ts';

const BUILTIN_NAMES = [
  'Dark',
  'Light',
  'Midnight',
  'Graphite',
  'Forest',
  'Amber',
  'Ember',
  'Lagoon',
  'Aurora',
  'Rosewood',
  'Paper',
  'Sky',
];

const sampleTheme: GalleryTheme = {
  id: 'a'.repeat(32),
  name: 'Harbor',
  maker: 'Sam',
  description: 'Calm blue for evening work.',
  tags: ['Dark', 'Calm'],
  file: `/api/themes/${'a'.repeat(32)}/file`,
  uploadedAt: '2026-12-29T12:00:00.000Z',
  preview: {
    base: 'dark',
    background: '#0b1020',
    surface: '#131c33',
    text: '#e8eefc',
    muted: '#9aa9c8',
    border: '#2a3a5c',
    accent: '#3d6fe0',
  },
};

function renderGallery(themes?: readonly GalleryTheme[]): string {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(GalleryPage, themes === undefined ? {} : { themes }),
    ),
  );
}

test('the themes page shows the empty state and a zero count with no community themes', () => {
  const html = renderGallery([]);
  assert.match(html, /0 themes shown/);
  assert.match(html, /No community themes yet/);
  assert.match(html, /href="\/submit"/);
  assert.match(html, /Submit a theme/);
  assert.doesNotMatch(html, /theme-card/);
  assert.doesNotMatch(html, /\sdownload=/);
  assert.doesNotMatch(html, /Filter themes by tag/);
  assert.doesNotMatch(html, /Search themes/);
  for (const name of BUILTIN_NAMES) {
    assert.ok(!html.includes(`>${name}<`), `the themes page renders built-in theme ${name}`);
  }
});

test('the themes page shows only the tag filters used by listed community themes', () => {
  const html = renderGallery([sampleTheme]);
  assert.match(html, /1 theme shown/);
  assert.match(html, /Harbor/);
  assert.match(html, /by Sam/);
  assert.match(html, /href="\/api\/themes\/a{32}\/file"/);
  assert.match(html, /download="Harbor.sbtheme"/);
  assert.doesNotMatch(html, /No community themes yet/);
  assert.match(html, />All<\/button>/);
  assert.match(html, />Dark<\/button>/);
  assert.match(html, />Calm<\/button>/);
  for (const hidden of ['Light', 'Colourful', 'Minimal', 'High contrast', 'Retro']) {
    assert.ok(!html.includes(`>${hidden}</button>`), `unused tag filter ${hidden} is shown`);
  }
});

test('a theme card draws the preview mock-up from the preview colours', () => {
  const html = renderGallery([sampleTheme]);
  assert.match(html, /class="preview"/);
  assert.match(html, /aria-label="Preview of Sidetone in the Harbor theme"/);
  assert.match(html, /data-base="dark"/);
  assert.match(html, /--p-bg:#0b1020/);
  assert.match(html, /--p-surface:#131c33/);
  assert.match(html, /--p-line:#2a3a5c/);
  assert.match(html, /--p-text:#e8eefc/);
  assert.match(html, /--p-muted:#9aa9c8/);
  assert.match(html, /--p-accent:#3d6fe0/);
  for (const part of ['preview-window', 'preview-bar', 'preview-side', 'preview-main', 'preview-pad']) {
    assert.ok(html.includes(part), `preview mock-up misses ${part}`);
  }
});

test('the themes page shows a loading state before the store list arrives', () => {
  const html = renderGallery();
  assert.match(html, /Loading themes/);
  assert.doesNotMatch(html, /No community themes yet/);
  assert.doesNotMatch(html, /theme-card/);
});
