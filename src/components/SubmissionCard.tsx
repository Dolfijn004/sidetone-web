import { useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AccountApiError,
  formatFileSize,
  formatSubmissionDate,
  withdrawSubmission,
  type AccountSubmission,
} from '../lib/account';
import { downloadOwnFile } from '../lib/accountDownload';
import { loginUrl } from '../lib/auth';
import SubmissionUpdateForm from './SubmissionUpdateForm';
import WithdrawDialog from './WithdrawDialog';
import { ClockIcon, MessageIcon } from './icons';

const STATUS_LABEL: Record<AccountSubmission['status'], string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Needs changes',
};

type DownloadState = 'idle' | 'checking' | 'expired' | 'error';

type SubmissionCardProps = {
  item: AccountSubmission;
  /** Signed-in GitHub login, shown read-only in the update form. */
  maker: string;
  justUpdated?: boolean;
  onUpdated?: (updated: AccountSubmission) => void;
  onWithdrawn?: (id: string) => void;
};

/** One own submission: name, status, file details, download, feedback and update form. */
export default function SubmissionCard({
  item,
  maker,
  justUpdated = false,
  onUpdated,
  onWithdrawn,
}: SubmissionCardProps) {
  const [downloadState, setDownloadState] = useState<DownloadState>('idle');
  const [editing, setEditing] = useState(false);
  const [confirmingWithdraw, setConfirmingWithdraw] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawError, setWithdrawError] = useState('');
  const [withdrawSessionExpired, setWithdrawSessionExpired] = useState(false);
  const size = formatFileSize(item.fileSize);
  const metaParts = [`Submitted ${formatSubmissionDate(item.uploadedAt)}`];
  if (item.fileName) metaParts.push(item.fileName);
  if (size) metaParts.push(size);
  const canUpdate = item.status !== 'approved';

  /**
   * Check `/api/auth/me` before the download starts. A plain link would show
   * raw 404 JSON when the session expired.
   */
  const onDownload = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (downloadState === 'checking') return;
    setDownloadState('checking');
    void downloadOwnFile(item.downloadUrl).then((result) => {
      if (result === 'started') setDownloadState('idle');
      else setDownloadState(result);
    });
  };

  return (
    <article className="submission-card">
      <div className="submission-top">
        <div className="submission-info">
          <div className="submission-title-row">
            <h2 className="submission-title">{item.themeName}</h2>
            <span className={`status-badge status-${item.status}`}>{STATUS_LABEL[item.status]}</span>
          </div>
          <p className="submission-meta">{metaParts.join(' · ')}</p>
          {item.tags.length > 0 && (
            <div className="submission-tags">
              {item.tags.map((tag) => (
                <span className="tag-pill" key={tag}>
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="submission-actions">
          <a
            className="btn btn-secondary btn-sm"
            href={item.downloadUrl}
            download={`${item.themeName}.sbtheme`}
            onClick={onDownload}
            onAuxClick={onDownload}
            aria-busy={downloadState === 'checking' ? true : undefined}
          >
            {downloadState === 'checking' ? 'Checking…' : 'Download'}
            <span className="sr-only"> {item.themeName}</span>
          </a>
          {canUpdate && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              aria-expanded={editing}
              aria-controls={editing ? `update-form-${item.id}` : undefined}
              onClick={() => setEditing((current) => !current)}
            >
              {editing ? 'Close' : 'Send a new version'}
            </button>
          )}
          {item.status === 'pending' && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setWithdrawError('');
                setWithdrawSessionExpired(false);
                setConfirmingWithdraw(true);
              }}
            >
              Withdraw
            </button>
          )}
          {item.status === 'approved' && item.galleryUrl && (
            <Link className="btn btn-secondary btn-sm" to={item.galleryUrl}>
              View in gallery
            </Link>
          )}
        </div>
      </div>

      {downloadState === 'expired' && (
        <p className="field-error" role="alert">
          Session expired. <a href={loginUrl('/account/submissions')}>Sign in again</a>
        </p>
      )}
      {downloadState === 'error' && (
        <p className="field-error" role="alert">
          Could not check your session. Try again.
        </p>
      )}

      {justUpdated && (
        <p className="submission-updated" role="status">
          New version saved. Your theme is back in the queue.
        </p>
      )}

      {item.status === 'pending' && (
        <p className="submission-status">
          <ClockIcon />
          <span>In the queue. A reviewer will check it by hand.</span>
        </p>
      )}

      {item.feedback && (
        <div className="feedback-box">
          <div className="feedback-head">
            <MessageIcon />
            <span>Feedback from the reviewer</span>
          </div>
          <p className="feedback-text">{item.feedback}</p>
        </div>
      )}

      {item.status === 'rejected' && (
        <p className="submission-note">
          Fix the file, then send a new version. The feedback stays until a reviewer clears it.
        </p>
      )}

      {editing && canUpdate && (
        <SubmissionUpdateForm
          item={item}
          maker={maker}
          onCancel={() => setEditing(false)}
          onUpdated={(updated) => {
            setEditing(false);
            onUpdated?.(updated);
          }}
        />
      )}

      {confirmingWithdraw && item.status === 'pending' && (
        <WithdrawDialog
          themeName={item.themeName}
          submitting={withdrawing}
          error={withdrawError}
          sessionExpired={withdrawSessionExpired}
          onCancel={() => setConfirmingWithdraw(false)}
          onConfirm={() => {
            if (withdrawing) return;
            setWithdrawing(true);
            setWithdrawError('');
            setWithdrawSessionExpired(false);
            void withdrawSubmission(item.id)
              .then(() => {
                setConfirmingWithdraw(false);
                onWithdrawn?.(item.id);
              })
              .catch((error: unknown) => {
                if (error instanceof AccountApiError && error.status === 401) {
                  setWithdrawSessionExpired(true);
                  setWithdrawError('Your session expired. Sign in again to withdraw this theme.');
                } else {
                  setWithdrawError(
                    error instanceof Error && error.message
                      ? error.message
                      : 'The submission could not be withdrawn. Try again in a moment.',
                  );
                }
              })
              .finally(() => setWithdrawing(false));
          }}
        />
      )}
    </article>
  );
}
