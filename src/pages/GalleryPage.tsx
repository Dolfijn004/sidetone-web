import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import ThemePreview from '../components/ThemePreview';
import { getGalleryFilters, type GalleryFilter, type GalleryTheme } from '../data/themes';
import { fetchPublicThemes } from '../lib/publicThemes';

type GalleryPageProps = {
  /** Injected list for tests. When omitted, the page loads `/api/themes`. */
  themes?: readonly GalleryTheme[];
};

export default function GalleryPage({ themes: injected }: GalleryPageProps = {}) {
  const [loaded, setLoaded] = useState<readonly GalleryTheme[] | null>(injected ?? null);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<GalleryFilter>('All');

  useEffect(() => {
    if (injected !== undefined) return;
    let active = true;
    setLoadError(false);
    fetchPublicThemes()
      .then((list) => {
        if (active) setLoaded(list);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [injected]);

  const themes = injected ?? loaded ?? [];
  const isLoading = injected === undefined && loaded === null && !loadError;
  const filters = useMemo(() => getGalleryFilters(themes), [themes]);
  const hasThemes = themes.length > 0;

  useEffect(() => {
    document.title = 'Sidetone Themes';
  }, []);

  useEffect(() => {
    if (!filters.includes(filter)) setFilter('All');
  }, [filters, filter]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return themes.filter((theme) => {
      if (filter !== 'All' && !theme.tags.includes(filter)) return false;
      if (!needle) return true;
      return [theme.name, theme.maker, theme.description, ...theme.tags]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [themes, query, filter]);

  const countLabel = `${results.length} theme${results.length === 1 ? '' : 's'} shown`;

  return (
    <div className="page gallery-page">
      <section className="hero">
        <p className="caption">COMMUNITY THEMES</p>
        <h1>Themes for Sidetone</h1>
        <p className="lede">Browse themes made for Sidetone. Download one and import it in the app.</p>
        {hasThemes && (
          <>
            <div className="search-wrap">
              <label htmlFor="theme-search" className="sr-only">
                Search themes
              </label>
              <svg className="search-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                <path d="M13.2 13.2 17 17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              <input
                id="theme-search"
                className="input search-input"
                type="search"
                placeholder="Search themes"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            {filters.length > 1 && (
              <div className="chips" role="group" aria-label="Filter themes by tag">
                {filters.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={`chip${filter === name ? ' selected' : ''}`}
                    aria-pressed={filter === name}
                    onClick={() => setFilter(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {isLoading ? (
        <p className="empty-state" role="status">
          Loading themes…
        </p>
      ) : loadError ? (
        <div className="empty-state" role="alert">
          <h2>Themes could not be loaded</h2>
          <p>Try again in a moment.</p>
        </div>
      ) : (
        <>
          <p className="result-count" role="status">
            {countLabel}
          </p>

          {!hasThemes ? (
            <div className="empty-state empty-state-first">
              <h2>No community themes yet</h2>
              <p>Be the first to share a theme. Make one in Sidetone, then submit it here.</p>
              <Link to="/submit" className="btn btn-primary">
                Submit a theme
              </Link>
            </div>
          ) : results.length > 0 ? (
            <div className="theme-grid">
              {results.map((theme) => (
                <article className="theme-card" key={theme.id}>
                  {theme.tokens && <ThemePreview tokens={theme.tokens} name={theme.name} />}
                  <div className="theme-card-body">
                    <h2 className="theme-name">{theme.name}</h2>
                    <p className="theme-maker">by {theme.maker}</p>
                    <p className="theme-desc">{theme.description}</p>
                    <div className="theme-card-foot">
                      <a className="btn btn-secondary" href={theme.file} download={`${theme.name}.sbtheme`}>
                        Download
                        <span className="sr-only"> {theme.name}</span>
                      </a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="empty-state">No themes match your search. Try another word or filter.</p>
          )}
        </>
      )}
    </div>
  );
}
