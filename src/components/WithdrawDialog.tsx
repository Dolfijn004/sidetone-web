import { useEffect, useRef } from 'react';
import { loginUrl } from '../lib/auth';

type WithdrawDialogProps = {
  themeName: string;
  submitting: boolean;
  error: string;
  sessionExpired: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Confirmation dialog shown before a creator withdraws a pending submission. */
export default function WithdrawDialog({
  themeName,
  submitting,
  error,
  sessionExpired,
  onCancel,
  onConfirm,
}: WithdrawDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="withdraw-dialog"
      aria-labelledby="withdraw-dialog-title"
      aria-describedby="withdraw-dialog-note"
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting) onCancel();
      }}
    >
      <h2 id="withdraw-dialog-title">Withdraw this submission?</h2>
      <p id="withdraw-dialog-note" className="withdraw-dialog-note">
        This removes {themeName} and its file from your submissions. It cannot be undone.
      </p>
      {error && (
        <div className="submit-error" role="alert">
          <p>{error}</p>
          {sessionExpired && (
            <a href={loginUrl('/account/submissions')} className="btn btn-secondary btn-sm">
              Sign in again
            </a>
          )}
        </div>
      )}
      <div className="withdraw-dialog-actions">
        <button type="button" className="btn btn-secondary btn-sm" disabled={submitting} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-danger btn-sm" disabled={submitting} onClick={onConfirm}>
          {submitting ? 'Withdrawing…' : 'Withdraw submission'}
        </button>
      </div>
    </dialog>
  );
}
