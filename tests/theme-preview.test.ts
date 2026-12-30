import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_PREVIEW_COLORS,
  basePreview,
  normalizeThemePreview,
  previewFromThemeFile,
} from '../src/lib/themePreview.ts';

const PREVIEW_KEYS = ['accent', 'background', 'base', 'border', 'muted', 'surface', 'text'];

function themeDoc(base: unknown, tokens: Record<string, unknown>): string {
  return JSON.stringify({ format: 'sidetone-theme', version: 2, name: 'Harbor', base, tokens });
}

test('preview accepts #rgb, #rrggbb and #rrggbbaa and lowercases them', () => {
  const preview = previewFromThemeFile(
    themeDoc('light', {
      '--bg': '#ABC',
      '--surface': '#FFFFFF',
      '--text': '#11223344',
      '--muted': '#aabbcc',
      '--line': '#000',
      '--accent': '#6F4BF0',
    }),
  );
  assert.deepEqual(preview, {
    base: 'light',
    background: '#abc',
    surface: '#ffffff',
    text: '#11223344',
    muted: '#aabbcc',
    border: '#000',
    accent: '#6f4bf0',
  });
  assert.deepEqual(Object.keys(preview).sort(), PREVIEW_KEYS);
});

test('preview rejects non-hex and malformed colours and falls back to base theme values', () => {
  const badValues: unknown[] = [
    'red',
    'rgb(1, 2, 3)',
    'rgba(17, 34, 51, 0.5)',
    'hsl(0 0% 0%)',
    '#12',
    '#1234',
    '#12345',
    '#1234567',
    '#123456789',
    '#gggggg',
    ' #ffffff',
    '#ffffff ',
    'url(#fff)',
    'var(--bg)',
    'linear-gradient(#fff, #000)',
    123,
    null,
    undefined,
  ];
  for (const bad of badValues) {
    const preview = previewFromThemeFile(
      themeDoc('light', {
        '--bg': bad,
        '--surface': bad,
        '--text': bad,
        '--muted': bad,
        '--line': bad,
        '--accent': bad,
      }),
    );
    assert.deepEqual(preview, basePreview('light'), `bad value ${String(bad)} did not fall back`);
  }
});

test('preview keeps valid tokens and fills only the bad or missing ones', () => {
  const preview = previewFromThemeFile(
    themeDoc('light', {
      '--bg': '#abc',
      '--surface': 'rgb(255, 255, 255)',
      '--text': 'red',
      '--muted': '#12',
      '--line': 'var(--x)',
      '--accent': '#11223344',
    }),
  );
  assert.deepEqual(preview, {
    base: 'light',
    background: '#abc',
    surface: BASE_PREVIEW_COLORS.light.surface,
    text: BASE_PREVIEW_COLORS.light.text,
    muted: BASE_PREVIEW_COLORS.light.muted,
    border: BASE_PREVIEW_COLORS.light.border,
    accent: '#11223344',
  });

  const missing = previewFromThemeFile(themeDoc('dark', { '--bg': '#010203' }));
  assert.deepEqual(missing, {
    base: 'dark',
    background: '#010203',
    surface: BASE_PREVIEW_COLORS.dark.surface,
    text: BASE_PREVIEW_COLORS.dark.text,
    muted: BASE_PREVIEW_COLORS.dark.muted,
    border: BASE_PREVIEW_COLORS.dark.border,
    accent: BASE_PREVIEW_COLORS.dark.accent,
  });
});

test('a broken file, wrong shape or bad base falls back without throwing', () => {
  for (const text of ['', '{', 'null', '[]', '"text"', '{"format":"sidetone-theme"}', '{"tokens":[]}']) {
    assert.deepEqual(previewFromThemeFile(text), basePreview('dark'), text);
  }
  const badBase = previewFromThemeFile(
    themeDoc('sepia', { '--bg': '#010203', '--surface': '#040506', '--text': '#070809', '--muted': '#0a0b0c', '--line': '#0d0e0f', '--accent': '#101112' }),
  );
  assert.equal(badBase.base, 'dark');
  assert.equal(badBase.background, '#010203');
  assert.deepEqual(normalizeThemePreview(undefined), basePreview('dark'));
  assert.deepEqual(normalizeThemePreview('not an object'), basePreview('dark'));
});

test('preview never copies extra tokens from the theme file', () => {
  const preview = previewFromThemeFile(
    themeDoc('dark', {
      '--bg': '#010203',
      '--surface': '#040506',
      '--text': '#070809',
      '--muted': '#0a0b0c',
      '--line': '#0d0e0f',
      '--accent': '#101112',
      '--deck-play': '#ff00ff',
      '--danger': '#00ff00',
      '--snippets-css': 'url(secret)',
    }),
  );
  assert.deepEqual(Object.keys(preview).sort(), PREVIEW_KEYS);
  const serialized = JSON.stringify(preview);
  assert.ok(!serialized.includes('#ff00ff'));
  assert.ok(!serialized.includes('#00ff00'));
  assert.ok(!serialized.includes('url(secret)'));
  assert.ok(!serialized.includes('--deck-play'));
});
