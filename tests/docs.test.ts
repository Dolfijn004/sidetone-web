import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderMarkdown } from '../src/lib/markdown.ts';
import { buildBreadcrumb } from '../src/lib/breadcrumb.ts';
import { ALLOWED_COLOR_TOKENS, CORE_COLOR_TOKENS } from '../src/lib/themeFile.ts';

const root = join(import.meta.dirname, '..');
const run = () => execFileSync(process.execPath, [join(root, 'scripts/generate-docs.mjs')], { cwd: root });

const DOCS_SOURCE = readFileSync(join(root, 'content/docs/getting-started.md'), 'utf8');
run();
assert.equal(readFileSync(join(root, 'content/docs/getting-started.md'), 'utf8'), DOCS_SOURCE);

const docs = JSON.parse(readFileSync(join(root, 'src/generated/docs.json'), 'utf8')) as {
  groups: { key: string; title: string; pages: { slug: string; title: string }[] }[];
  pages: {
    slug: string;
    group: string;
    groupTitle: string;
    title: string;
    introTitle: string;
    lede: string;
    body: string;
    subsections: { id: string; title: string }[];
  }[];
};

const FONT_TOKENS = ['--font-ui', '--font-mono', '--font-emoji'];
const CSS_SELECTORS = [
  '.sidebar',
  '.nav-buttons',
  '.buttons',
  '.cards',
  '.page-headers',
  '.top-bar',
  '.pads',
  '.pad-names',
  '.pad-details',
  '.collection-tabs',
  '.inputs',
  '.search-bars',
  '.dialogs',
];
const SAFE_PROPERTIES = [
  'background',
  'background-color',
  'border',
  'border-color',
  'border-radius',
  'border-style',
  'border-width',
  'box-shadow',
  'color',
  'font-size',
  'font-style',
  'font-weight',
  'letter-spacing',
  'line-height',
  'margin',
  'opacity',
  'outline',
  'outline-color',
  'outline-offset',
  'outline-style',
  'outline-width',
  'padding',
  'text-align',
  'text-decoration',
  'text-shadow',
  'text-transform',
];

const pageText = (page: (typeof docs.pages)[number]) => `${page.title}\n${page.lede}\n${page.body}`;
const plain = (text: string) =>
  text
    .replace(/[`*_#>|[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

test('docs generation makes 7 pages in 3 groups without touching the Markdown pages', () => {
  assert.equal(docs.groups.length, 3);
  assert.deepEqual(
    docs.groups.map((group) => group.title),
    ['Getting started', 'Theme format', 'Sharing'],
  );
  assert.equal(docs.pages.length, 7);
  assert.deepEqual(
    docs.pages.map((page) => page.slug),
    [
      'getting-started',
      'colour-tokens',
      'contrast',
      'using-an-ai-agent',
      'theme-format',
      'styles-and-snippets',
      'sharing',
    ],
  );
  const slugs = docs.pages.map((page) => page.slug);
  assert.equal(new Set(slugs).size, 7);
  for (const group of docs.groups) {
    for (const entry of group.pages) {
      assert.ok(slugs.includes(entry.slug), `group link ${entry.slug} has no page`);
    }
  }
  for (const page of docs.pages) {
    assert.ok(page.title && page.introTitle && page.lede && page.body, `${page.slug} is incomplete`);
    assert.equal(page.title, page.introTitle, `${page.slug} has two different titles`);
  }
});

test('no lede is cut off or repeats the first paragraph of its page', () => {
  for (const page of docs.pages) {
    assert.ok(page.lede.length >= 20, `${page.slug} lede is too short`);
    assert.ok(page.lede.length <= 220, `${page.slug} lede is too long (${page.lede.length})`);
    assert.ok(!/(?:…|\.\.\.)\s*$/.test(page.lede), `${page.slug} lede ends with an ellipsis`);
    assert.ok(!page.lede.includes('\n'), `${page.slug} lede is not one line`);

    const paragraphs = page.body.split(/\n\s*\n/).map((part) => part.trim());
    const first = paragraphs.find(
      (part) => part && !part.startsWith('#') && !part.startsWith('|') && !part.startsWith('```') && !part.startsWith('-'),
    );
    assert.ok(first, `${page.slug} has no opening paragraph`);
    const a = plain(page.lede);
    const b = plain(first);
    assert.notEqual(a, b, `${page.slug} lede copies the first paragraph`);
    assert.ok(!b.includes(a), `${page.slug} first paragraph repeats its lede`);
    assert.ok(!a.includes(b), `${page.slug} lede repeats its first paragraph`);
    assert.notEqual(a.slice(0, 50), b.slice(0, 50), `${page.slug} lede starts like its first paragraph`);
  }
});

test('every token name in the docs exists in the real theme data', () => {
  const known = new Set<string>([...ALLOWED_COLOR_TOKENS, ...FONT_TOKENS]);
  const tokenPattern = /--[a-z][a-z0-9-]*/g;
  const seen = new Set<string>();
  for (const page of docs.pages) {
    for (const match of pageText(page).matchAll(tokenPattern)) {
      const token = match[0];
      seen.add(token);
      assert.ok(known.has(token), `${page.slug} mentions unknown token ${token}`);
    }
  }
  for (const token of ALLOWED_COLOR_TOKENS) {
    assert.ok(seen.has(token), `docs never mention the real colour token ${token}`);
  }
  for (const token of FONT_TOKENS) {
    assert.ok(seen.has(token), `docs never mention the font token ${token}`);
  }
  const colourPage = docs.pages.find((page) => page.slug === 'colour-tokens');
  assert.ok(colourPage, 'colour tokens page is missing');
  for (const token of CORE_COLOR_TOKENS) {
    assert.ok(colourPage.body.includes(`\`${token}\``), `core token ${token} is missing from the colour tokens page`);
  }
});

test('docs list the real CSS selectors, safe properties and limits', () => {
  const styles = docs.pages.find((page) => page.slug === 'styles-and-snippets');
  assert.ok(styles, 'styles page is missing');
  for (const selector of CSS_SELECTORS) {
    assert.ok(styles.body.includes(`\`${selector}\``), `docs miss CSS selector ${selector}`);
  }
  for (const property of SAFE_PROPERTIES) {
    assert.ok(styles.body.includes(`\`${property}\``), `docs miss safe property ${property}`);
  }
  const all = docs.pages.map(pageText).join('\n');
  for (const fact of ['64 KB', '65,536', '4.5:1', '3:1', '2:1', '200', '20', '71', '16']) {
    assert.ok(all.includes(fact), `docs miss the limit or ratio ${fact}`);
  }
  const format = docs.pages.find((page) => page.slug === 'theme-format');
  assert.ok(format, 'theme format page is missing');
  assert.ok(format.body.includes('8,740,864'), 'theme format page misses the complete file size limit');
});

test('docs pages contain no internal history, step numbers or source paths', () => {
  for (const page of docs.pages) {
    const text = pageText(page);
    for (const banned of ['src/', 'electron/', 'tests/', 'THEMING.md', 'AGENTS.md', 'userData', 'changelog']) {
      assert.ok(!text.includes(banned), `${page.slug} still mentions internal text "${banned}"`);
    }
    assert.ok(!/\bStep\s+\d+\b/.test(text), `${page.slug} still has a step number`);
  }
});

test('docs pages render headings in order with unique ids matching the sidebar', () => {
  for (const page of docs.pages) {
    const html = renderMarkdown(page.body);
    assert.ok(!/<h1[\s>]/.test(html), `${page.slug} body has an h1`);
    const headings = [...html.matchAll(/<h([1-6]) id="([^"]+)"/g)];
    const ids = headings.map((match) => match[2]);
    assert.equal(new Set(ids).size, ids.length, `${page.slug} has duplicate heading ids`);
    let lowest = 2;
    for (const [, level] of headings) {
      const depth = Number(level);
      assert.ok(depth <= lowest + 1, `${page.slug} skips a heading level before h${depth}`);
      lowest = depth;
    }
    for (const sub of page.subsections) {
      assert.ok(ids.includes(sub.id), `${page.slug} misses subheading id ${sub.id}`);
    }
    assert.ok(page.subsections.length > 0, `${page.slug} has no subheadings`);
  }
});

test('docs tables keep every cell and escape raw HTML', () => {
  for (const page of docs.pages) {
    const html = renderMarkdown(page.body);
    for (const table of html.matchAll(/<table>([\s\S]*?)<\/table>/g)) {
      const rows = [...table[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(
        (row) => (row[1].match(/<t[hd][\s>]/g) ?? []).length,
      );
      assert.ok(rows.length >= 2, `${page.slug} has an empty table`);
      const width = rows[0];
      for (const count of rows) {
        assert.equal(count, width, `${page.slug} has a table row with ${count} cells instead of ${width}`);
      }
    }
  }
  const format = docs.pages.find((page) => page.slug === 'theme-format');
  assert.ok(format, 'theme format page is missing');
  const html = renderMarkdown(format.body);
  assert.ok(!html.includes('<built-in'), 'raw <built-in> tag leaked into the page');
  assert.ok(html.includes('&lt;built-in id&gt;'), 'the accentFrom code example lost its text');
});

test('raw HTML and markup in Markdown are escaped, not rendered', () => {
  const html = renderMarkdown('Hello <script>alert(1)</script> and <b>bold</b>.');
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<b>'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('every docs breadcrumb shows each name once and drops the group when it matches the page', () => {
  for (const page of docs.pages) {
    const parts = buildBreadcrumb(page.groupTitle, page.title);
    const labels = parts.map((part) => part.label);
    assert.equal(labels[0], 'Docs', `${page.slug} breadcrumb does not start with Docs`);
    assert.equal(labels.at(-1), page.title, `${page.slug} breadcrumb does not end with the page title`);
    assert.equal(parts.at(-1)?.current, true, `${page.slug} breadcrumb last part is not current`);
    assert.equal(
      labels.length,
      page.groupTitle === page.title ? 2 : 3,
      `${page.slug} breadcrumb has the wrong length`,
    );
    assert.equal(new Set(labels).size, labels.length, `${page.slug} breadcrumb repeats a name`);
    if (page.groupTitle === page.title) {
      assert.deepEqual(labels, ['Docs', page.title], `${page.slug} breadcrumb repeats the group name`);
    } else {
      assert.deepEqual(labels, ['Docs', page.groupTitle, page.title], `${page.slug} breadcrumb misses its group`);
    }
  }
  assert.deepEqual(
    docs.pages
      .filter((page) => page.groupTitle === page.title)
      .map((page) => buildBreadcrumb(page.groupTitle, page.title).map((part) => part.label).join(' / ')),
    ['Docs / Getting started', 'Docs / Theme format'],
  );
});

test('docs links point at valid targets', () => {
  const slugs = new Set(docs.pages.map((page) => page.slug));
  for (const page of docs.pages) {
    const html = renderMarkdown(page.body);
    for (const match of html.matchAll(/<a href="([^"]+)"/g)) {
      const href = match[1];
      if (href.startsWith('#')) {
        assert.ok(html.includes(`id="${href.slice(1)}"`), `${page.slug} has a broken anchor ${href}`);
      } else if (!/^https?:/.test(href)) {
        assert.ok(!href.endsWith('.md'), `${page.slug} links to a raw Markdown file: ${href}`);
        assert.ok(href.startsWith('/'), `${page.slug} has a relative link that breaks under /docs/: ${href}`);
        if (href.startsWith('/docs/')) {
          assert.ok(slugs.has(href.slice('/docs/'.length)), `${page.slug} links to missing page ${href}`);
        }
      }
    }
  }
});
