import { Link } from 'react-router-dom';
import {
  formatFileSize,
  formatSubmissionDate,
  type AccountSubmission,
} from '../lib/account';
import { ClockIcon, MessageIcon } from './icons';

const STATUS_LABEL: Record<AccountSubmission['status'], string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

type SubmissionCardProps = {
  item: AccountSubmission;
};

/** One own submission: name, status, file details, download and reviewer feedback. */
export default function SubmissionCard({ item }: SubmissionCardProps) {
  const size = formatFileSize(item.fileSize);
  const metaParts = [`Submitted ${formatSubmissionDate(item.uploadedAt)}`];
  if (item.fileName) metaParts.push(item.fileName);
  if (size) metaParts.push(size);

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
          >
            Download
            <span className="sr-only"> {item.themeName}</span>
          </a>
          {item.status === 'approved' && item.galleryUrl && (
            <Link className="btn btn-secondary btn-sm" to={item.galleryUrl}>
              View in gallery
            </Link>
          )}
        </div>
      </div>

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
