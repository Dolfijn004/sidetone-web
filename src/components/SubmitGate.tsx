import { loginUrl } from '../lib/auth';
import {
  CheckCircleIcon,
  DownloadIcon,
  MessageIcon,
  ShieldIcon,
  UserIcon,
} from './icons';

/** Shown on /submit when nobody is signed in. */
export default function SubmitGate() {
  return (
    <div className="gate-card">
      <div className="gate-head">
        <span className="gate-icon" aria-hidden="true">
          <UserIcon size={20} />
        </span>
        <div>
          <h2>Sign in with GitHub to submit</h2>
          <p>Your submission is linked to your GitHub account.</p>
        </div>
      </div>
      <hr className="gate-divider" />
      <ul className="gate-list">
        <li>
          <CheckCircleIcon />
          <span>Follow the status of each theme: pending, approved or rejected</span>
        </li>
        <li>
          <MessageIcon size={18} />
          <span>Read the reviewer&apos;s feedback on your theme</span>
        </li>
        <li>
          <DownloadIcon />
          <span>Download your own file at any time, also while it is pending</span>
        </li>
      </ul>
      <div className="gate-note">
        <ShieldIcon />
        <span>
          We read only your public GitHub profile: your numeric id, login and avatar. We do not get
          access to your repositories, and the GitHub token is thrown away right after sign-in.
        </span>
      </div>
      <div className="gate-actions">
        <a href={loginUrl('/submit')} className="btn btn-primary">
          Sign in with GitHub
        </a>
        <p>You go to GitHub, then come straight back to this form.</p>
      </div>
    </div>
  );
}
