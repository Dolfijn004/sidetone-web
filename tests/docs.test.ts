import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderMarkdown } from '../src/lib/markdown.ts';

const root = join(import.meta.dirname, '..');
const run = () => execFileSync(process.execPath, [join(root, 'scripts/generate-docs.mjs')], { cwd: root });

run();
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

test('docs generation produces 22 pages in 3 groups with unique slugs', () => {
  assert.equal(docs.groups.length, 3);
  assert.deepEqual(
    docs.groups.map((group) => group.title),
    ['Getting started', 'Theme format', 'Sharing'],
  );
  assert.equal(docs.pages.length, 22);
  const slugs = docs.pages.map((page) => page.slug);
  assert.equal(new Set(slugs).size, 22);
  for (const group of docs.groups) {
    for (const entry of group.pages) {
      assert.ok(slugs.includes(entry.slug), `group link ${entry.slug} has no page`);
    }
  }
  for (const page of docs.pages) {
    assert.ok(page.title && page.introTitle && page.lede && page.body, `${page.slug} is incomplete`);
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
  const v1 = docs.pages.find((page) => page.slug === 'theme-file-format-version-1-sbtheme');
  assert.ok(v1, 'version 1 docs page is missing');
  const html = renderMarkdown(v1.body);
  assert.ok(!html.includes('<built-in'), 'raw <built-in> tag leaked into the page');
  assert.ok(html.includes('&lt;built-in id&gt;'), 'the accentFrom code example lost its text');
  assert.ok(html.includes('user-...'), 'the accentFrom row is truncated');
  assert.ok(html.includes('Absent on imported or hand-made themes'), 'the accentFrom row lost its description');
});

test('raw HTML and markup in Markdown are escaped, not rendered', () => {
  const html = renderMarkdown('Hello <script>alert(1)</script> and <b>bold</b>.');
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<b>'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('docs links point at valid targets', () => {
  for (const page of docs.pages) {
    const html = renderMarkdown(page.body);
    for (const match of html.matchAll(/<a href="([^"]+)"/g)) {
      const href = match[1];
      if (href.startsWith('#')) {
        assert.ok(html.includes(`id="${href.slice(1)}"`), `${page.slug} has a broken anchor ${href}`);
      } else if (!/^https?:/.test(href)) {
        assert.ok(!href.endsWith('.md'), `${page.slug} links to a raw Markdown file: ${href}`);
        assert.ok(href.startsWith('/'), `${page.slug} has a relative link that breaks under /docs/: ${href}`);
      }
    }
  }
});
