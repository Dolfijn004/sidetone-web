import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useSession } from './SessionProvider';
import { FolderIcon, SignOutIcon, UserIcon } from './icons';
import { loginUrl } from '../lib/auth';

export default function TopBar() {
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const location = useLocation();
  const { user, loading, signOut } = useSession();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
    setAccountOpen(false);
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

  useEffect(() => {
    if (!accountOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setAccountOpen(false);
      accountButtonRef.current?.focus();
    };
    const onDown = (event: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [accountOpen]);

  const returnHere = location.pathname + location.search;

  const handleSignOut = () => {
    if (signingOut) return;
    setSigningOut(true);
    void signOut().finally(() => setSigningOut(false));
  };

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
          {!loading && !user && (
            <a href={loginUrl(returnHere)} className="btn btn-primary topbar-signin">
              <UserIcon />
              Sign in
            </a>
          )}
          {!loading && user && (
            <div className="account-wrap" ref={accountRef}>
              <button
                ref={accountButtonRef}
                type="button"
                className="account-chip"
                aria-expanded={accountOpen}
                aria-controls={accountOpen ? 'account-menu' : undefined}
                aria-haspopup="menu"
                onClick={() => setAccountOpen((value) => !value)}
              >
                {user.avatar ? (
                  <img className="account-avatar" src={user.avatar} alt="" width={28} height={28} />
                ) : (
                  <span className="account-avatar account-avatar-fallback" aria-hidden="true">
                    {user.login.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="account-login">{user.login}</span>
                <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
                  <path
                    d="m6 9 6 6 6-6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              {accountOpen && (
                <div id="account-menu" className="account-menu" role="menu" aria-label="Account">
                  <div className="account-menu-head">
                    <span className="account-menu-name">{user.login}</span>
                    <span className="account-menu-sub">Signed in with GitHub</span>
                  </div>
                  <div className="account-menu-divider" role="separator" />
                  <Link to="/account/submissions" className="account-menu-item" role="menuitem">
                    <FolderIcon />
                    Submissions
                  </Link>
                  <button
                    type="button"
                    className="account-menu-item"
                    role="menuitem"
                    disabled={signingOut}
                    onClick={handleSignOut}
                  >
                    <SignOutIcon />
                    {signingOut ? 'Signing out…' : 'Sign out'}
                  </button>
                </div>
              )}
            </div>
          )}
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
          {!loading && user && (
            <>
              <NavLink to="/account/submissions" className="mobile-link">
                Submissions
              </NavLink>
              <button
                type="button"
                className="btn btn-secondary mobile-signout"
                disabled={signingOut}
                onClick={handleSignOut}
              >
                {signingOut ? 'Signing out…' : `Sign out (${user.login})`}
              </button>
            </>
          )}
          {!loading && !user && (
            <a href={loginUrl(returnHere)} className="btn btn-primary mobile-submit">
              Sign in with GitHub
            </a>
          )}
        </nav>
      )}
    </header>
  );
}
