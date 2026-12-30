import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import docsData from '../generated/docs.json';
import { renderMarkdown } from '../lib/markdown';
import { buildBreadcrumb } from '../lib/breadcrumb';

type DocPage = (typeof docsData.pages)[number];
type DocGroup = (typeof docsData.groups)[number];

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
              aria-controls={open ? listId : undefined}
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
  const location = useLocation();
  const pages = docsData.pages as DocPage[];
  const groups = docsData.groups as DocGroup[];
  const page = slug ? pages.find((entry) => entry.slug === slug) : pages[0];
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [treeOpen, setTreeOpen] = useState(false);
  const treeToggleRef = useRef<HTMLButtonElement>(null);

  const html = useMemo(() => (page ? renderMarkdown(page.body) : ''), [page]);
  const breadcrumb = page ? buildBreadcrumb(page.groupTitle, page.title) : [];

  useEffect(() => {
    document.title = page ? `${page.title} · Sidetone Themes` : 'Page not found · Sidetone Themes';
  }, [page]);

  useEffect(() => {
    if (!page) return;
    const hash = decodeURIComponent(location.hash.slice(1));
    const target = hash ? document.getElementById(hash) : null;
    if (target) {
      target.scrollIntoView();
      return;
    }
    window.scrollTo(0, 0);
  }, [page, location.hash]);

  useEffect(() => {
    if (!treeOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setTreeOpen(false);
      treeToggleRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [treeOpen]);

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
            ref={treeToggleRef}
            type="button"
            className="docs-toggle"
            aria-expanded={treeOpen}
            aria-controls={treeOpen ? 'docs-mobile-tree' : undefined}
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
          <nav className="breadcrumb" aria-label="Breadcrumb">
            {breadcrumb.map((part, index) => (
              <span key={`${part.label}-${index}`} className="breadcrumb-part">
                {index > 0 && <span aria-hidden="true"> / </span>}
                {index === 0 ? (
                  <Link to="/docs">{part.label}</Link>
                ) : (
                  <span
                    className={part.current ? 'breadcrumb-current' : undefined}
                    aria-current={part.current ? 'page' : undefined}
                  >
                    {part.label}
                  </span>
                )}
              </span>
            ))}
          </nav>
          <h1>{page.introTitle}</h1>
          <p className="lede">{page.lede}</p>
          <hr className="rule" />
          <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
        </article>
      </div>
    </div>
  );
}
