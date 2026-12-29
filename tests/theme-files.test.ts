import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseThemeFile, ALLOWED_COLOR_TOKENS, CORE_COLOR_TOKENS } from '../src/lib/themeFile.ts';
import { THEMES } from '../src/data/themes.ts';
import { COLOR_TOKENS, THEMES as UPSTREAM_THEMES } from '../content/sidetone/themes.ts';

const root = join(import.meta.dirname, '..');

test('the gallery lists 12 built-in themes with a real file each', () => {
  assert.equal(THEMES.length, 12);
  assert.equal(UPSTREAM_THEMES.length, 12);
  const files = readdirSync(join(root, 'public/themes')).filter((name) => name.endsWith('.sbtheme'));
  assert.equal(files.length, 12);
  for (const theme of THEMES) {
    assert.equal(theme.source, 'builtin');
    assert.equal(theme.file, `/themes/${theme.id}.sbtheme`);
    assert.ok(files.includes(`${theme.id}.sbtheme`), `missing file for ${theme.id}`);
  }
});

test('every built-in .sbtheme file is valid version 2 with all 71 tokens', () => {
  assert.equal(ALLOWED_COLOR_TOKENS.length, 71);
  assert.equal(COLOR_TOKENS.length, 71);
  assert.deepEqual([...ALLOWED_COLOR_TOKENS], [...COLOR_TOKENS]);
  for (const theme of THEMES) {
    const text = readFileSync(join(root, 'public', theme.file), 'utf8');
    const result = parseThemeFile(text);
    assert.equal(result.ok, true, `${theme.id}: ${result.ok ? '' : result.errors.join('; ')}`);
    if (!result.ok) continue;
    const doc = result.document;
    assert.equal(doc.format, 'sidetone-theme');
    assert.equal(doc.version, 2);
    assert.equal(doc.name, theme.name);
    assert.equal(Object.keys(doc.tokens).length, 71);
    for (const token of COLOR_TOKENS) {
      assert.ok(token in doc.tokens, `${theme.id} is missing ${token}`);
    }
    for (const token of CORE_COLOR_TOKENS) {
      assert.ok(token in doc.tokens, `${theme.id} is missing core token ${token}`);
    }
  }
});

test('generated files, preview colours and upstream themes agree', () => {
  for (const theme of THEMES) {
    const doc = JSON.parse(readFileSync(join(root, 'public', theme.file), 'utf8'));
    const upstream = UPSTREAM_THEMES.find((entry) => entry.id === theme.id);
    assert.ok(upstream, `no upstream theme for ${theme.id}`);
    const upstreamColours = Object.fromEntries(COLOR_TOKENS.map((token) => [token, upstream.tokens[token]]));
    assert.deepEqual(doc.tokens, upstreamColours, `${theme.id} tokens differ from upstream`);
    assert.equal(doc.name, upstream.name);
    assert.equal(doc.description, upstream.description);
    assert.equal(doc.base, upstream.base);
    assert.equal(theme.name, upstream.name);
    assert.equal(theme.description, upstream.description);
    for (const [token, value] of Object.entries(theme.tokens)) {
      assert.equal(value, doc.tokens[token], `${theme.id} preview ${token} differs from the file`);
    }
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
