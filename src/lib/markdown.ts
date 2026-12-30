import { marked } from 'marked';

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * GFM tables split cells on every pipe, also inside an inline code span.
 * Escape pipes inside backtick spans on table lines so the code stays in
 * one cell. `sync-upstream` can bring in tables like this from THEMING.md.
 */
export function escapeTableCodePipes(markdown: string): string {
  return markdown
    .split('\n')
    .map((line) => {
      if (!line.trimStart().startsWith('|')) return line;
      let inCode = false;
      let codeTicks = 0;
      let out = '';
      for (let index = 0; index < line.length; index += 1) {
        const char = line[index];
        if (char === '\\' && line[index + 1] === '|') {
          out += '\\|';
          index += 1;
          continue;
        }
        if (char === '`') {
          let run = 1;
          while (line[index + run] === '`') run += 1;
          if (!inCode) {
            inCode = true;
            codeTicks = run;
          } else if (run === codeTicks) {
            inCode = false;
            codeTicks = 0;
          }
          out += '`'.repeat(run);
          index += run - 1;
          continue;
        }
        if (char === '|' && inCode) {
          out += '\\|';
          continue;
        }
        out += char;
      }
      return out;
    })
    .join('\n');
}

const renderer = new marked.Renderer();

// A docs page carries its title as <h1> outside the article body. Body
// sections start at `###`, so render them one level higher: h1 -> h2 -> h3.
renderer.heading = function ({ tokens, depth, text }) {
  const level = depth >= 3 ? Math.min(6, depth - 1) : depth;
  const inner = this.parser.parseInline(tokens);
  const plain = text.replace(/`/g, '');
  return `<h${level} id="${slugify(plain)}">${inner}</h${level}>\n`;
};

// Docs Markdown comes from the Sidetone repository. Escape raw HTML instead
// of rendering it, so a stray `<name>` or a changed upstream file cannot
// inject markup into the page.
renderer.html = function ({ text }) {
  return escapeHtml(text);
};

renderer.link = function ({ href, title, tokens }) {
  const inner = this.parser.parseInline(tokens);
  const external = /^https?:/i.test(href ?? '');
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
  const ext = external ? ' target="_blank" rel="noreferrer noopener"' : '';
  return `<a href="${escapeHtml(href ?? '#')}"${titleAttr}${ext}>${inner}</a>`;
};

export function renderMarkdown(markdown: string): string {
  return marked.parse(escapeTableCodePipes(markdown), {
    renderer,
    gfm: true,
    async: false,
  }) as string;
}
