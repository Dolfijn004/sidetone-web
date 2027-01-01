import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../components/SessionProvider';
import SubmissionCard from '../components/SubmissionCard';
import { FolderIcon } from '../components/icons';
import { loginUrl } from '../lib/auth';
import {
  AccountApiError,
  SUBMISSION_TABS,
  defaultSubmissionTab,
  fetchAccountSubmissions,
  removeAccountSubmission,
  replaceAccountSubmission,
  shouldRedirectToSignIn,
  submissionCounts,
  type AccountSubmission,
  type SubmissionStatus,
} from '../lib/account';

const EMPTY_TAB_TEXT: Record<SubmissionStatus, string> = {
  pending: 'No submissions are waiting for review.',
  approved: 'No approved submissions yet.',
  rejected: 'No submissions need changes.',
};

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
  /** Test hooks (same pattern as GalleryPage): skip the fetch and start on a tab. */
  initialItems?: AccountSubmission[];
  initialTab?: SubmissionStatus;
};

export default function AccountSubmissionsPage({
  initialItems,
  initialTab,
}: AccountSubmissionsPageProps = {}) {
  const { user, loading } = useSession();
  const injected = initialItems !== undefined;
  const [items, setItems] = useState<AccountSubmission[] | null>(initialItems ?? null);
  const [error, setError] = useState<{ message: string; status: number } | null>(null);
  const [activeTab, setActiveTab] = useState<SubmissionStatus | null>(initialTab ?? null);
  const [updatedId, setUpdatedId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  /** A visitor who signs out in this tab stays here and sees the sign-in card. */
  const wasSignedIn = useRef(false);
  const tabRefs = useRef<Record<SubmissionStatus, HTMLButtonElement | null>>({
    pending: null,
    approved: null,
    rejected: null,
  });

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

  const counts = submissionCounts(items);
  const selectedTab = activeTab ?? defaultSubmissionTab(items);
  const visibleItems = items.filter((item) => item.status === selectedTab);

  const selectTab = (status: SubmissionStatus) => {
    setActiveTab(status);
    setUpdatedId(null);
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % SUBMISSION_TABS.length;
    else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + SUBMISSION_TABS.length) % SUBMISSION_TABS.length;
    } else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = SUBMISSION_TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = SUBMISSION_TABS[nextIndex];
    selectTab(next.status);
    tabRefs.current[next.status]?.focus();
  };

  const handleUpdated = (updated: AccountSubmission) => {
    setItems((current) => (current ? replaceAccountSubmission(current, updated) : current));
    // The theme is pending again. Show the Pending tab so the card and notice stay in view.
    setActiveTab('pending');
    setUpdatedId(updated.id);
  };

  const handleWithdrawn = (id: string) => {
    setItems((current) => (current ? removeAccountSubmission(current, id) : current));
    setUpdatedId((current) => (current === id ? null : current));
  };

  return (
    <SubmissionsShell>
      <div className="subs-tabs" role="tablist" aria-label="Submission status">
        {SUBMISSION_TABS.map((tab, index) => {
          const selected = tab.status === selectedTab;
          const count = counts[tab.status];
          return (
            <button
              key={tab.status}
              ref={(node) => {
                tabRefs.current[tab.status] = node;
              }}
              id={`subs-tab-${tab.status}`}
              type="button"
              role="tab"
              className="subs-tab"
              aria-selected={selected}
              aria-controls="subs-panel"
              tabIndex={selected ? 0 : -1}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              onClick={() => selectTab(tab.status)}
            >
              {tab.label}
              <span
                className="subs-tab-count"
                aria-label={`${count} ${count === 1 ? 'submission' : 'submissions'}`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div
        className="subs-panel"
        id="subs-panel"
        role="tabpanel"
        aria-labelledby={`subs-tab-${selectedTab}`}
      >
        {visibleItems.length === 0 ? (
          <p className="subs-tab-empty">{EMPTY_TAB_TEXT[selectedTab]}</p>
        ) : (
          <div className="subs-list">
            {visibleItems.map((item) => (
              <SubmissionCard
                item={item}
                key={item.id}
                maker={user.login}
                justUpdated={updatedId === item.id}
                onUpdated={handleUpdated}
                onWithdrawn={handleWithdrawn}
              />
            ))}
          </div>
        )}
      </div>

      <p className="subs-foot">
        Only approved themes show in the gallery. Files that are not approved stay private to you
        and the reviewer.
      </p>
    </SubmissionsShell>
  );
}
