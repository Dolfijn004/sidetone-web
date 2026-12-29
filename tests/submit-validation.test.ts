import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isThemeFileName, validateSubmitFields } from '../src/lib/submitValidation.ts';
import { parseThemeFile } from '../src/lib/themeFile.ts';

test('empty submit shows errors for name, maker and file', () => {
  assert.deepEqual(validateSubmitFields({ themeName: '', maker: '', description: '', hasFile: false }), {
    name: 'Add a theme name.',
    maker: 'Add the name of the maker.',
    file: 'Choose a .sbtheme file to submit.',
  });
});

test('whitespace-only values count as empty', () => {
  const errors = validateSubmitFields({ themeName: '   ', maker: '\t', description: '  ', hasFile: true });
  assert.ok(errors.name);
  assert.ok(errors.maker);
  assert.equal(errors.file, undefined);
  assert.equal(errors.description, undefined);
});

test('valid fields pass and length limits apply', () => {
  assert.deepEqual(
    validateSubmitFields({ themeName: 'Harbor', maker: 'Sam', description: 'Calm blue.', hasFile: true }),
    {},
  );
  const long = 'a'.repeat(61);
  const errors = validateSubmitFields({ themeName: long, maker: long, description: 'b'.repeat(201), hasFile: true });
  assert.match(errors.name ?? '', /at most 60/);
  assert.match(errors.maker ?? '', /at most 60/);
  assert.match(errors.description ?? '', /200/);
});

test('only .sbtheme files are accepted', () => {
  assert.equal(isThemeFileName('harbor.sbtheme'), true);
  assert.equal(isThemeFileName('HARBOR.SBTHEME'), true);
  assert.equal(isThemeFileName('theme.txt'), false);
  assert.equal(isThemeFileName('theme.sbtheme.json'), false);
  assert.equal(isThemeFileName('sbtheme'), false);
});

test('a file over 64 KB or broken JSON is rejected', () => {
  const big = parseThemeFile('x'.repeat(65 * 1024));
  assert.equal(big.ok, false);
  assert.match(big.ok ? '' : big.errors[0], /larger than 64 KB/);
  const broken = parseThemeFile('{ "format": ');
  assert.equal(broken.ok, false);
  assert.match(broken.ok ? '' : broken.errors[0], /not valid JSON/);
});
