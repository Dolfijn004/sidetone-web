// Build src/generated/docs.json from the docs pages written for this site in
// content/docs/. The Markdown pages are the source of truth; this script only
// reads them and never writes to content/docs/.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const GROUPS = [
  {
    key: 'getting-started',
    title: 'Getting started',
    pages: ['getting-started', 'colour-tokens', 'contrast', 'using-an-ai-agent'],
  },
  {
    key: 'theme-format',
    title: 'Theme format',
    pages: ['theme-format', 'styles-and-snippets'],
  },
  {
    key: 'sharing',
    title: 'Sharing',
    pages: ['sharing'],
  },
];

const LEDE_RE = /^<!--\s*lede:\s*(.*?)\s*-->$/;

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parsePage(markdown, file) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const titleIndex = lines.findIndex((line) => line.startsWith('# '));
  if (titleIndex === -1) throw new Error(`Missing "# Title" heading in content/docs/${file}`);
  const title = lines[titleIndex].slice(2).trim();
  const ledeIndex = lines.findIndex((line) => LEDE_RE.test(line));
  if (ledeIndex === -1) throw new Error(`Missing "<!-- lede: ... -->" summary in content/docs/${file}`);
  const lede = (lines[ledeIndex].match(LEDE_RE)?.[1] ?? '').trim();
  if (!lede) throw new Error(`Empty lede in content/docs/${file}`);

  const bodyLines = lines.filter((_, index) => index !== titleIndex && index !== ledeIndex);
  const body = bodyLines.join('\n').trim();
  const subsections = [];
  let inFence = false;
  for (const line of bodyLines) {
    if (/^```/.test(line)) inFence = !inFence;
    if (!inFence && /^## /.test(line)) {
      const heading = line.slice(3).trim();
      subsections.push({ id: slugify(heading.replace(/`/g, '')), title: heading.replace(/`/g, '') });
    }
  }
  return { title, lede, body, subsections };
}

const groups = [];
const pages = [];
const used = new Set();

for (const group of GROUPS) {
  const groupPages = [];
  for (const slug of group.pages) {
    if (used.has(slug)) throw new Error(`Duplicate docs page slug "${slug}"`);
    used.add(slug);
    const file = `${slug}.md`;
    const text = await readFile(join(root, 'content/docs', file), 'utf8');
    const parsed = parsePage(text, file);
    groupPages.push({
      slug,
      group: group.key,
      groupTitle: group.title,
      title: parsed.title,
      introTitle: parsed.title,
      lede: parsed.lede,
      body: parsed.body,
      subsections: parsed.subsections,
    });
  }
  groups.push({
    key: group.key,
    title: group.title,
    pages: groupPages.map((page) => ({ slug: page.slug, title: page.title })),
  });
  pages.push(...groupPages);
}

await mkdir(join(root, 'src/generated'), { recursive: true });
await writeFile(join(root, 'src/generated/docs.json'), `${JSON.stringify({ groups, pages }, null, 2)}\n`);
console.log(`wrote ${pages.length} docs pages in ${groups.length} groups`);
