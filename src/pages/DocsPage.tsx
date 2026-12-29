import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { marked } from 'marked';
import docsData from '../generated/docs.json';

type DocPage = (typeof docsData.pages)[number];
type DocGroup = (typeof docsData.groups)[number];

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const renderer = new marked.Renderer();
renderer.heading = function ({ tokens, depth, text }) {
  const inner = this.parser.parseInline(tokens);
  const plain = text.replace(/`/g, '');
  return `<h${depth} id="${slugify(plain)}">${inner}</h${depth}>\n`;
};
renderer.link = function ({ href, title, tokens }) {
  const inner = this.parser.parseInline(tokens);
  const external = /^https?:/i.test(href ?? '');
  const titleAttr = title ? ` title="${title}"` : '';
  const ext = external ? ' target="_blank" rel="noreferrer noopener"' : '';
  return `<a href="${href ?? '#'}"${titleAttr}${ext}>${inner}</a>`;
};

function renderMarkdown(markdown: string): string {
  return marked.parse(markdown, { renderer, gfm: true, async: false });
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={`chevron${open ? ' open' : ''}`}
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5 6l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type TreeProps = {
  groups: DocGroup[];
  pages: DocPage[];
  activeSlug: string | undefined;
  needle: string;
  closed: Record<string, boolean>;
  onToggleGroup: (key: string, isOpen: boolean) => void;
  onNavigate: () => void;
  idPrefix: string;
};

function DocsTree({ groups, pages, activeSlug, needle, closed, onToggleGroup, onNavigate, idPrefix }: TreeProps) {
  const visibleGroups = groups
    .map((group) => ({
      ...group,
      pages: group.pages.filter((entry) => {
        if (!needle) return true;
        const full = pages.find((candidate) => candidate.slug === entry.slug);
        return `${entry.title} ${group.title} ${full?.lede ?? ''}`.toLowerCase().includes(needle);
      }),
    }))
    .filter((group) => group.pages.length > 0);

  return (
    <nav className="docs-tree" aria-label="Docs">
      {visibleGroups.map((group) => {
        const open = Boolean(needle) || !closed[group.key];
        const listId = `${idPrefix}-docs-group-${group.key}`;
        return (
          <div className="docs-group" key={group.key}>
            <button
              type="button"
              className="docs-group-toggle"
              aria-expanded={open}
              aria-controls={listId}
              onClick={() => onToggleGroup(group.key, open)}
            >
              <span>{group.title}</span>
              <Chevron open={open} />
            </button>
            {open && (
              <ul className="docs-list" id={listId}>
                {group.pages.map((entry) => {
                  const full = pages.find((candidate) => candidate.slug === entry.slug);
                  const active = activeSlug === entry.slug;
                  return (
                    <li key={entry.slug}>
                      <Link
                        to={`/docs/${entry.slug}`}
                        className={`docs-link${active ? ' active' : ''}`}
                        aria-current={active ? 'page' : undefined}
                        onClick={onNavigate}
                      >
                        {entry.title}
                      </Link>
                      {active && full && full.subsections.length > 0 && (
                        <ul className="docs-sublist">
                          {full.subsections.map((sub) => (
                            <li key={sub.id}>
                              <a className="docs-sublink" href={`#${sub.id}`} onClick={onNavigate}>
                                {sub.title}
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
      {visibleGroups.length === 0 && <p className="docs-no-match">No docs match your search.</p>}
    </nav>
  );
}

export default function DocsPage() {
  const { slug } = useParams();
  const pages = docsData.pages as DocPage[];
  const groups = docsData.groups as DocGroup[];
  const page = slug ? pages.find((entry) => entry.slug === slug) : pages[0];
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [treeOpen, setTreeOpen] = useState(false);

  const html = useMemo(() => (page ? renderMarkdown(page.body) : ''), [page]);

  useEffect(() => {
    document.title = page ? `${page.title} · Sidetone Themes` : 'Page not found · Sidetone Themes';
  }, [page]);

  const needle = query.trim().toLowerCase();
  const onToggleGroup = (key: string, isOpen: boolean) =>
    setClosed((current) => ({ ...current, [key]: isOpen }));
  const onNavigate = () => setTreeOpen(false);

  if (!page) {
    return (
      <div className="page docs-page">
        <div className="docs-missing">
          <h1>Page not found</h1>
          <p className="lede">That docs page does not exist.</p>
          <Link to="/docs" className="btn btn-secondary">
            Back to docs
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="docs-layout">
      <aside className="docs-sidebar">
        <div className="docs-search">
          <label htmlFor="docs-search" className="sr-only">
            Search docs
          </label>
          <input
            id="docs-search"
            className="input"
            type="search"
            placeholder="Search docs"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="docs-sidebar-tree">
          <DocsTree
            groups={groups}
            pages={pages}
            activeSlug={page.slug}
            needle={needle}
            closed={closed}
            onToggleGroup={onToggleGroup}
            onNavigate={onNavigate}
            idPrefix="sidebar"
          />
        </div>
      </aside>

      <div className="docs-content">
        <div className="docs-mobile-bar">
          <button
            type="button"
            className="docs-toggle"
            aria-expanded={treeOpen}
            aria-controls="docs-mobile-tree"
            onClick={() => setTreeOpen((value) => !value)}
          >
            <span>
              <span className="docs-toggle-label">Docs menu</span>
              <span className="docs-toggle-current">{page.title}</span>
            </span>
            <Chevron open={treeOpen} />
          </button>
          {treeOpen && (
            <div className="docs-mobile-tree" id="docs-mobile-tree">
              <div className="docs-search">
                <label htmlFor="docs-search-mobile" className="sr-only">
                  Search docs
                </label>
                <input
                  id="docs-search-mobile"
                  className="input"
                  type="search"
                  placeholder="Search docs"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <DocsTree
                groups={groups}
                pages={pages}
                activeSlug={page.slug}
                needle={needle}
                closed={closed}
                onToggleGroup={onToggleGroup}
                onNavigate={onNavigate}
                idPrefix="mobile"
              />
            </div>
          )}
        </div>

        <article className="docs-article">
          <p className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/docs">Docs</Link>
            <span aria-hidden="true"> / </span>
            <span>{page.groupTitle}</span>
            <span aria-hidden="true"> / </span>
            <span className="breadcrumb-current">{page.title}</span>
          </p>
          <h1>{page.introTitle}</h1>
          <p className="lede">{page.lede}</p>
          <hr className="rule" />
          <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
        </article>
      </div>
    </div>
  );
}
