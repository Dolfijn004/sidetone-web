import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../components/SessionProvider';
import SubmissionCard from '../components/SubmissionCard';
import { FolderIcon } from '../components/icons';
import { loginUrl } from '../lib/auth';
import {
  AccountApiError,
  fetchAccountSubmissions,
  shouldRedirectToSignIn,
  type AccountSubmission,
} from '../lib/account';

function SubmissionsShell({ children }: { children: ReactNode }) {
  return (
    <div className="page subs-page">
      <div className="subs-col">
        <div className="subs-head">
          <p className="caption">YOUR ACCOUNT</p>
          <h1>Submissions</h1>
          <p className="lede">Themes you sent in, with their status and the reviewer&apos;s feedback.</p>
        </div>
        {children}
      </div>
    </div>
  );
}

function SignInCard() {
  return (
    <div className="subs-empty-card">
      <h2>Sign in to see your submissions</h2>
      <p>Sign in with GitHub to follow your themes and read the reviewer&apos;s feedback.</p>
      <a href={loginUrl('/account/submissions')} className="btn btn-primary">
        Sign in with GitHub
      </a>
    </div>
  );
}

type AccountSubmissionsPageProps = {
  /** Test hook (same pattern as GalleryPage): skips the fetch and shows these items. */
  initialItems?: AccountSubmission[];
};

export default function AccountSubmissionsPage({ initialItems }: AccountSubmissionsPageProps = {}) {
  const { user, loading } = useSession();
  const injected = initialItems !== undefined;
  const [items, setItems] = useState<AccountSubmission[] | null>(initialItems ?? null);
  const [error, setError] = useState<{ message: string; status: number } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  /** A visitor who signs out in this tab stays here and sees the sign-in card. */
  const wasSignedIn = useRef(false);

  useEffect(() => {
    document.title = 'Submissions · Sidetone Themes';
  }, []);

  useEffect(() => {
    if (user) wasSignedIn.current = true;
  }, [user]);

  useEffect(() => {
    if (!shouldRedirectToSignIn(loading, user, wasSignedIn.current)) return;
    // First visit signed out: go to GitHub and come straight back to this page.
    window.location.assign(loginUrl('/account/submissions'));
  }, [loading, user]);

  useEffect(() => {
    if (injected || loading || !user) return;
    let active = true;
    setError(null);
    setItems(null);
    fetchAccountSubmissions()
      .then((list) => {
        if (active) setItems(list);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof AccountApiError) {
          setError({ message: caught.message, status: caught.status });
        } else {
          setError({ message: 'Your submissions could not be loaded. Try again in a moment.', status: 0 });
        }
      });
    return () => {
      active = false;
    };
  }, [injected, loading, user, reloadKey]);

  if (loading) {
    return (
      <SubmissionsShell>
        <p className="empty-state" role="status">
          Checking sign-in…
        </p>
      </SubmissionsShell>
    );
  }

  if (!user) {
    return (
      <SubmissionsShell>
        <SignInCard />
      </SubmissionsShell>
    );
  }

  if (error) {
    const expired = error.status === 401;
    return (
      <SubmissionsShell>
        <div className="subs-empty-card" role="alert">
          <h2>{expired ? 'Your session expired' : 'Submissions could not be loaded'}</h2>
          <p>
            {expired
              ? 'Sign in again to see your submissions and their feedback.'
              : error.message}
          </p>
          {expired ? (
            <a href={loginUrl('/account/submissions')} className="btn btn-primary">
              Sign in with GitHub
            </a>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((key) => key + 1)}>
              Try again
            </button>
          )}
        </div>
      </SubmissionsShell>
    );
  }

  if (items === null) {
    return (
      <SubmissionsShell>
        <p className="empty-state" role="status">
          Loading submissions…
        </p>
      </SubmissionsShell>
    );
  }

  if (items.length === 0) {
    return (
      <SubmissionsShell>
        <div className="subs-empty-card">
          <span className="subs-empty-icon" aria-hidden="true">
            <FolderIcon size={36} />
          </span>
          <h2>No submissions yet</h2>
          <p>When you send in a theme, it shows up here with its status and the reviewer&apos;s feedback.</p>
          <Link to="/submit" className="btn btn-primary">
            Submit a theme
          </Link>
        </div>
      </SubmissionsShell>
    );
  }

  const pending = items.filter((item) => item.status === 'pending').length;
  const approved = items.filter((item) => item.status === 'approved').length;
  const rejected = items.filter((item) => item.status === 'rejected').length;
  const countParts = [`${items.length} submission${items.length === 1 ? '' : 's'}`];
  if (pending > 0) countParts.push(`${pending} pending`);
  if (approved > 0) countParts.push(`${approved} approved`);
  if (rejected > 0) countParts.push(`${rejected} rejected`);

  return (
    <SubmissionsShell>
      <p className="subs-count">{countParts.join(' · ')}</p>

      <div className="subs-list">
        {items.map((item) => (
          <SubmissionCard item={item} key={item.id} />
        ))}
      </div>

      <p className="subs-foot">
        Only approved themes show in the gallery. Pending and rejected files stay private to you
        and the reviewer.
      </p>
    </SubmissionsShell>
  );
}
