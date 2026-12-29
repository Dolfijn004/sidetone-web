import { useEffect, useMemo, useState } from 'react';
import ThemePreview from '../components/ThemePreview';
import { GALLERY_FILTERS, THEMES } from '../data/themes';

type Filter = (typeof GALLERY_FILTERS)[number];

export default function GalleryPage() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('All');

  useEffect(() => {
    document.title = 'Sidetone Themes';
  }, []);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return THEMES.filter((theme) => {
      if (filter !== 'All' && !theme.tags.includes(filter)) return false;
      if (!needle) return true;
      return [theme.name, theme.maker, theme.description, ...theme.tags]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [query, filter]);

  return (
    <div className="page gallery-page">
      <section className="hero">
        <p className="caption">COMMUNITY THEMES</p>
        <h1>Themes for Sidetone</h1>
        <p className="lede">Browse themes made for Sidetone. Download one and import it in the app.</p>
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
        <div className="chips" role="group" aria-label="Filter themes by tag">
          {GALLERY_FILTERS.map((name) => (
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
        <p className="sr-only" role="status">
          {results.length === 0
            ? 'No themes found.'
            : `${results.length} theme${results.length === 1 ? '' : 's'} shown.`}
        </p>
      </section>

      {results.length > 0 ? (
        <div className="theme-grid">
          {results.map((theme) => (
            <article className="theme-card" key={theme.id}>
              <ThemePreview tokens={theme.tokens} name={theme.name} />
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
    </div>
  );
}
