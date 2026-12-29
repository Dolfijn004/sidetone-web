import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';

export default function TopBar() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      menuButtonRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link to="/" className="wordmark" aria-label="Sidetone Themes home">
          <img
            className="wordmark-logo"
            src="/brand/sidetone-logo.png"
            alt=""
            width={512}
            height={512}
          />
          <span className="wordmark-main">Sidetone</span>
          <span className="wordmark-sub">Themes</span>
        </Link>
        <nav className="topnav" aria-label="Main">
          <NavLink to="/" end className={({ isActive }) => `navlink${isActive ? ' active' : ''}`}>
            Themes
          </NavLink>
          <NavLink to="/docs" className={({ isActive }) => `navlink${isActive ? ' active' : ''}`}>
            Docs
          </NavLink>
        </nav>
        <div className="topbar-actions">
          <Link to="/submit" className="btn btn-secondary topbar-submit">
            Submit a theme
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            className="menu-button"
            aria-expanded={open}
            aria-controls={open ? 'mobile-menu' : undefined}
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((value) => !value)}
          >
            <span className="menu-icon" aria-hidden="true" />
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-menu" className="mobile-menu" aria-label="Main">
          <NavLink to="/" end className="mobile-link">
            Themes
          </NavLink>
          <NavLink to="/docs" className="mobile-link">
            Docs
          </NavLink>
          <Link to="/submit" className="btn btn-secondary mobile-submit">
            Submit a theme
          </Link>
        </nav>
      )}
    </header>
  );
}
