import { useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  formatFileSize,
  formatSubmissionDate,
  type AccountSubmission,
} from '../lib/account';
import { downloadOwnFile } from '../lib/accountDownload';
import { loginUrl } from '../lib/auth';
import { ClockIcon, MessageIcon } from './icons';

const STATUS_LABEL: Record<AccountSubmission['status'], string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

type DownloadState = 'idle' | 'checking' | 'expired' | 'error';

type SubmissionCardProps = {
  item: AccountSubmission;
};

/** One own submission: name, status, file details, download and reviewer feedback. */
export default function SubmissionCard({ item }: SubmissionCardProps) {
  const [downloadState, setDownloadState] = useState<DownloadState>('idle');
  const size = formatFileSize(item.fileSize);
  const metaParts = [`Submitted ${formatSubmissionDate(item.uploadedAt)}`];
  if (item.fileName) metaParts.push(item.fileName);
  if (size) metaParts.push(size);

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
        <p className="submission-note">Fix the file and send it in again as a new submission.</p>
      )}
    </article>
  );
}
