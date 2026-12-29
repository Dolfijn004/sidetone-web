// Turn content/THEMING.md and content/AGENTS.md into docs pages with a tree
// built from their headings. Output: src/generated/docs.json.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const GROUPS = [
  {
    key: 'getting-started',
    title: 'Getting started',
    source: 'THEMING.md',
    sections: [
      { name: '__intro__', slug: 'overview', title: 'Overview' },
      { name: 'Safe mode' },
      { name: 'Fixed token rule' },
      { name: 'Default tokens' },
      { name: 'Built-in themes' },
      { name: 'Custom themes in the app' },
    ],
  },
  {
    key: 'theme-format',
    title: 'Theme format',
    source: 'THEMING.md',
    sections: [
      { name: 'Theme file format version 1 (`.sbtheme`)' },
      { name: 'Theme file format version 2 (folder themes, Step 12)' },
      { name: 'Complete theme files (Step 18)' },
      { name: 'Accent picker and accent copies' },
      { name: 'Own pad and collection colours (Step 13)' },
      { name: 'Custom CSS (Steps 11 and 20)' },
      { name: 'Theme editor' },
      { name: 'Importing, exporting and deleting themes' },
      { name: 'Themes page and two fixed tabs (Steps 10, 15 and 16)' },
      { name: 'Themes in profiles and automatic backups' },
    ],
  },
  {
    key: 'sharing',
    title: 'Sharing',
    source: 'AGENTS.md',
    sections: [
      { name: '__intro__', slug: 'for-ai-agents', title: 'Guide for AI agents' },
      { name: 'What a theme is' },
      { name: 'Rules the importer checks' },
      { name: 'Build a theme that is easy to read' },
      { name: 'Custom CSS in version 2 files' },
      { name: 'Before you send the theme in' },
    ],
  },
];

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function cleanHeading(text) {
  return text
    .replace(/\s*\((?:[^)]*Step[^)]*)\)\s*$/i, '')
    .trim();
}

// Split one Markdown document into an intro (h1 preamble) and h2 sections.
function parseMarkdown(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const titleLine = lines.find((line) => line.startsWith('# ')) ?? '# Docs';
  const docTitle = titleLine.slice(2).trim();
  const intro = [];
  const sections = [];
  let current = null;
  let inFence = false;
  for (const line of lines) {
    if (/^```/.test(line)) inFence = !inFence;
    if (!inFence && /^## /.test(line)) {
      current = { heading: line.slice(3).trim(), lines: [] };
      sections.push(current);
      continue;
    }
    if (current) current.lines.push(line);
    else if (line !== titleLine) intro.push(line);
  }
  return { docTitle, intro: intro.join('\n').trim(), sections };
}

// Split a section body into an opening lede and h3 blocks.
function parseBody(body) {
  const lines = body.split('\n');
  const lede = [];
  const blocks = [];
  let current = null;
  let inFence = false;
  for (const line of lines) {
    if (/^```/.test(line)) inFence = !inFence;
    if (!inFence && /^### /.test(line)) {
      current = { heading: line.slice(4).trim(), lines: [] };
      blocks.push(current);
      continue;
    }
    if (current) current.lines.push(line);
    else lede.push(line);
  }
  return { lede: lede.join('\n').trim(), blocks };
}

function makeLede(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.trim());
  if (start === -1) return '';
  const block = [];
  for (let i = start; i < lines.length && lines[i].trim(); i += 1) block.push(lines[i]);
  let joined = block
    .join(' ')
    .replace(/^\s*(?:[-*]|\d+\.)\s+/, '')
    .replace(/\s(?:[-*]|\d+\.)\s+/g, ' ')
    .replace(/[`*]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^```/.test(joined) || joined.startsWith('|') || joined.startsWith('#')) return '';
  if (joined.length <= 220) return joined;
  const cut = joined.slice(0, 200);
  return `${cut.slice(0, cut.lastIndexOf(' ')).trimEnd()}…`;
}

const parsed = {};
for (const source of ['THEMING.md', 'AGENTS.md']) {
  const text = await readFile(join(root, 'content', source), 'utf8');
  parsed[source] = parseMarkdown(text);
}

const groups = [];
const pages = [];
const used = new Set();

for (const group of GROUPS) {
  const doc = parsed[group.source];
  const groupPages = [];
  for (const wanted of group.sections) {
    let title;
    let body;
    let slug;
    if (wanted.name === '__intro__') {
      title = wanted.title;
      slug = wanted.slug;
      body = doc.intro;
    } else {
      const section = doc.sections.find((entry) => entry.heading === wanted.name);
      if (!section) {
        throw new Error(`Missing heading "${wanted.name}" in ${group.source}. Update scripts/generate-docs.mjs.`);
      }
      title = cleanHeading(section.heading);
      body = section.lines.join('\n').trim();
      slug = slugify(title);
    }
    if (used.has(slug)) slug = `${group.key}-${slug}`;
    used.add(slug);
    const parsedBody = parseBody(body);
    const introTitle = wanted.name === '__intro__' ? doc.docTitle : title;
    groupPages.push({
      slug,
      group: group.key,
      groupTitle: group.title,
      title,
      introTitle,
      lede: makeLede(parsedBody.lede || body) || 'Reference page from the Sidetone theming guide.',
      body,
      subsections: parsedBody.blocks.map((block) => ({
        id: slugify(block.heading),
        title: cleanHeading(block.heading),
      })),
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
