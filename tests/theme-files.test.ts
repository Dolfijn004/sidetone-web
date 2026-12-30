import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseThemeFile, ALLOWED_COLOR_TOKENS, CORE_COLOR_TOKENS } from '../src/lib/themeFile.ts';
import { getGalleryFilters, THEMES, type ThemeEntry } from '../src/data/themes.ts';
import { COLOR_TOKENS, THEMES as UPSTREAM_THEMES } from '../content/sidetone/themes.ts';

const root = join(import.meta.dirname, '..');

const BUILTIN_IDS = [
  'dark',
  'light',
  'midnight',
  'graphite',
  'forest',
  'amber',
  'ember',
  'lagoon',
  'aurora',
  'rosewood',
  'paper',
  'sky',
];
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

const sampleTokens = {
  '--bg': '#0b1020',
  '--sidebar': '#0e1528',
  '--surface': '#131c33',
  '--surface-2': '#1a2542',
  '--line': '#2a3a5c',
  '--text': '#e8eefc',
  '--muted': '#9aa9c8',
  '--accent': '#3d6fe0',
  '--accent-soft': '#162447',
  '--accent-text': '#9dbcff',
};

const sampleTheme: ThemeEntry = {
  id: 'harbor',
  name: 'Harbor',
  maker: 'Sam',
  description: 'Calm blue for evening work.',
  tags: ['Dark', 'Calm'],
  file: '/themes/harbor.sbtheme',
  source: 'community',
  tokens: sampleTokens,
};

test('the public theme list has no built-in themes and no built-in files are served', () => {
  assert.equal(UPSTREAM_THEMES.length, 12);
  assert.equal(THEMES.length, 0);
  for (const theme of THEMES) {
    assert.equal(theme.source, 'community');
    assert.ok(!BUILTIN_IDS.includes(theme.id), `public theme list contains built-in id ${theme.id}`);
    assert.ok(!BUILTIN_NAMES.includes(theme.name), `public theme list contains built-in name ${theme.name}`);
  }
  const themesDir = join(root, 'public/themes');
  const files = existsSync(themesDir)
    ? readdirSync(themesDir).filter((name) => name.endsWith('.sbtheme'))
    : [];
  assert.deepEqual(files, [], 'built-in .sbtheme files must not be served from public/themes');
  for (const name of BUILTIN_NAMES) {
    assert.ok(
      !existsSync(join(themesDir, `${name.toLowerCase()}.sbtheme`)),
      `built-in file for ${name} must not exist`,
    );
  }
});

test('only tag filters used by a listed theme are shown', () => {
  assert.deepEqual(getGalleryFilters([]), ['All']);
  assert.deepEqual(getGalleryFilters([sampleTheme]), ['All', 'Dark', 'Calm']);
  assert.ok(!getGalleryFilters([sampleTheme]).includes('Light'));
  assert.ok(!getGalleryFilters([sampleTheme]).includes('Retro'));
});

test('the reference built-in themes still hold all 71 colour tokens', () => {
  assert.equal(ALLOWED_COLOR_TOKENS.length, 71);
  assert.equal(COLOR_TOKENS.length, 71);
  assert.deepEqual([...ALLOWED_COLOR_TOKENS], [...COLOR_TOKENS]);
  for (const theme of UPSTREAM_THEMES) {
    for (const token of COLOR_TOKENS) {
      assert.ok(token in theme.tokens, `${theme.id} is missing ${token}`);
    }
    for (const token of CORE_COLOR_TOKENS) {
      assert.ok(token in theme.tokens, `${theme.id} is missing core token ${token}`);
    }
  }
});

test('built-in theme colour data is valid version 2 reference data', () => {
  for (const theme of UPSTREAM_THEMES) {
    const colourTokens = Object.fromEntries(COLOR_TOKENS.map((token) => [token, theme.tokens[token]]));
    const doc = {
      format: 'sidetone-theme',
      version: 2,
      id: theme.id,
      name: theme.name,
      description: theme.description,
      base: theme.base,
      tokens: colourTokens,
    };
    const result = parseThemeFile(JSON.stringify(doc));
    assert.equal(result.ok, true, `${theme.id}: ${result.ok ? '' : result.errors.join('; ')}`);
  }
});

const validTokens = Object.fromEntries(CORE_COLOR_TOKENS.map((token) => [token, '#112233']));

function errorsFor(doc: unknown): string[] {
  const result = parseThemeFile(JSON.stringify(doc));
  return result.ok ? [] : result.errors;
}

test('the validator accepts a minimal version 1 file and a BOM', () => {
  const doc = { format: 'sidetone-theme', version: 1, name: 'Plain', base: 'dark', tokens: validTokens };
  assert.deepEqual(errorsFor(doc), []);
  const withBom = `\uFEFF${JSON.stringify(doc)}`;
  assert.equal(parseThemeFile(withBom).ok, true);
});

test('the validator matches the Sidetone importer rules', () => {
  const base = { format: 'sidetone-theme', version: 2, name: 'Plain', base: 'dark', tokens: validTokens };

  assert.ok(errorsFor({ ...base, tokens: { ...validTokens, '--bogus': '#112233' } }).some((m) => m.includes('--bogus')));
  assert.ok(errorsFor({ ...base, tokens: { ...validTokens, '--font-ui': 'Inter' } }).some((m) => m.includes('font')));
  assert.ok(errorsFor({ ...base, version: 1, id: 'plain' }).some((m) => m.includes('"id"')));
  assert.ok(errorsFor({ ...base, version: 1, css: ':root{}' }).some((m) => m.includes('"css"')));
  assert.ok(errorsFor({ ...base, version: 1, snippets: [] }).some((m) => m.includes('"snippets"')));
  assert.ok(errorsFor({ ...base, accentFrom: 'nope' }).some((m) => m.includes('accentFrom')));
  assert.ok(
    errorsFor({ ...base, accentFrom: { themeId: 'nope', accent: '#112233' } }).some((m) =>
      m.includes('accentFrom.themeId'),
    ),
  );
  assert.ok(errorsFor({ ...base, name: '<b>Plain</b>' }).some((m) => m.includes('plain text')));
  assert.ok(errorsFor({ ...base, description: 'see https://example.com' }).some((m) => m.includes('plain text')));
  assert.ok(errorsFor({ ...base, id: 'user-abc' }).length === 0);
  assert.ok(errorsFor({ ...base, id: 'bad id' }).some((m) => m.includes('"id"')));
  assert.ok(errorsFor({ ...base, snippets: 'nope' }).some((m) => m.includes('snippets')));
  assert.ok(errorsFor({ ...base, snippets: [{ name: 'One', css: ':root{}' }] }).length === 0);
  assert.ok(errorsFor({ ...base, snippets: [{ name: 'One' }] }).some((m) => m.includes('css')));
  assert.ok(errorsFor({ ...base, snippets: [{ name: '<svg>', css: ':root{}' }] }).some((m) => m.includes('plain text')));
  assert.ok(
    errorsFor({
      ...base,
      snippets: [
        { name: 'One', css: ':root{}' },
        { name: 'one', css: ':root{}' },
      ],
    }).some((m) => m.includes('More than one')),
  );

  const { '--bg': _removed, ...missingCore } = validTokens;
  assert.ok(errorsFor({ ...base, tokens: missingCore }).some((m) => m.includes('--bg')));
  assert.ok(errorsFor({ ...base, tokens: { ...validTokens, '--bg': 'blue' } }).some((m) => m.includes('invalid colour')));
  assert.ok(errorsFor({ ...base, base: 'grey' }).some((m) => m.includes('"base"')));
  assert.ok(errorsFor({ ...base, extra: true }).some((m) => m.includes('Unknown field')));
  assert.ok(errorsFor({ ...base, version: 3 }).some((m) => m.includes('version')));
});
