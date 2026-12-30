import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MAX_SUBMIT_TAGS, SUBMIT_TAGS, type ThemeTag } from '../data/themes';
import { MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH, MAX_THEME_FILE_BYTES, parseThemeFile } from '../lib/themeFile';
import { isThemeFileName, validateSubmitFields, type FieldErrors } from '../lib/submitValidation';
import { SubmitRequestError, submitTheme } from '../lib/submitTheme';
import { loginUrl } from '../lib/auth';
import { useSession } from '../components/SessionProvider';
import SubmitGate from '../components/SubmitGate';

type PickedFile = {
  name: string;
  size: number;
  text: string;
};

export default function SubmitPage() {
  const { user, loading, signOut } = useSession();
  const [themeName, setThemeName] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<ThemeTag[]>([]);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLInputElement>(null);
  const dropzoneButtonRef = useRef<HTMLButtonElement>(null);
  const thanksHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = done ? 'Thanks · Sidetone Themes' : 'Submit a theme · Sidetone Themes';
  }, [done]);

  useEffect(() => {
    if (done) thanksHeadingRef.current?.focus();
  }, [done]);

  const clearFieldError = (field: keyof FieldErrors) => {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const resetErrors = () => {
    setFieldErrors({});
    setFileErrors([]);
    setSubmitError('');
    setSessionExpired(false);
  };

  const toggleTag = (tag: ThemeTag) => {
    clearFieldError('tags');
    setTags((current) => {
      if (current.includes(tag)) return current.filter((entry) => entry !== tag);
      if (current.length >= MAX_SUBMIT_TAGS) return current;
      return [...current, tag];
    });
  };

  const handleFile = async (picked: File | undefined | null) => {
    resetErrors();
    setFile(null);
    if (!picked) return;
    if (!isThemeFileName(picked.name)) {
      setFileErrors(['Choose a .sbtheme file. Files must end with .sbtheme.']);
      return;
    }
    if (picked.size > MAX_THEME_FILE_BYTES) {
      setFileErrors(['The file is larger than 64 KB. Sidetone theme files must stay under 64 KB.']);
      return;
    }
    let text: string;
    try {
      text = await picked.text();
    } catch {
      setFileErrors(['The file could not be read. Try to choose it again.']);
      return;
    }
    const result = parseThemeFile(text, picked.size);
    if (!result.ok) {
      setFileErrors(result.errors);
      return;
    }
    setFile({ name: picked.name, size: picked.size, text });
  };

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const picked = event.dataTransfer.files?.[0];
    void handleFile(picked);
  };

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;
    resetErrors();
    // Made by is locked to the GitHub account name.
    const maker = user.login;
    const nextErrors = validateSubmitFields({
      themeName,
      maker,
      description,
      hasFile: file !== null,
      tags,
    });
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !file) {
      if (nextErrors.name) nameRef.current?.focus();
      else if (nextErrors.description) descriptionRef.current?.focus();
      else if (nextErrors.tags) dropzoneButtonRef.current?.focus();
      else if (nextErrors.file) dropzoneButtonRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await submitTheme({
        themeName: themeName.trim(),
        maker,
        ...(description.trim() ? { description: description.trim() } : {}),
        tags,
        fileName: file.name,
        rawText: file.text,
      });
      setDone(true);
    } catch (error) {
      if (error instanceof SubmitRequestError && error.status === 401) {
        setSessionExpired(true);
        setSubmitError('Your session expired. Sign in again to send your theme.');
      } else {
        setSubmitError(
          error instanceof Error && error.message
            ? error.message
            : 'The theme could not be sent. Try again in a moment.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = () => {
    if (signingOut) return;
    setSigningOut(true);
    void signOut().finally(() => setSigningOut(false));
  };

  if (done) {
    return (
      <div className="page submit-page">
        <div className="thanks-card" role="status">
          <span className="thanks-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="28" height="28">
              <path
                d="M5 12.5 10 17.5 19 7.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <h1 ref={thanksHeadingRef} tabIndex={-1}>
            Thanks, it&apos;s in the queue
          </h1>
          <p className="lede">
            A person will check your theme by hand. Follow its status and read feedback on your
            Submissions page.
          </p>
          <div className="thanks-actions">
            <Link to="/account/submissions" className="btn btn-primary">
              View your submissions
            </Link>
            <Link to="/" className="btn btn-secondary">
              Back to themes
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const head = (
    <div className="submit-head">
      <p className="caption">FOR THEME MAKERS</p>
      <h1>Submit a theme</h1>
      <p className="lede">
        Made a theme? Send it in. Every theme is checked by hand before it shows up in the gallery.
      </p>
    </div>
  );

  if (loading) {
    return (
      <div className="page submit-page">
        {head}
        <p className="empty-state" role="status">
          Checking sign-in…
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="page submit-page">
        {head}
        <SubmitGate />
      </div>
    );
  }

  const fileDescribedBy =
    [fieldErrors.file ? 'theme-file-error' : '', fileErrors.length ? 'file-errors' : ''].filter(Boolean).join(' ') ||
    undefined;

  return (
    <div className="page submit-page">
      {head}

      <form className="form-card" onSubmit={onSubmit} noValidate>
        <div className="account-strip">
          <div className="account-strip-id">
            {user.avatar ? (
              <img className="account-avatar" src={user.avatar} alt="" width={28} height={28} />
            ) : (
              <span className="account-avatar account-avatar-fallback" aria-hidden="true">
                {user.login.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span>Signed in as @{user.login}</span>
          </div>
          <button type="button" className="link-button" disabled={signingOut} onClick={handleSignOut}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>

        <div className="field">
          <label htmlFor="theme-name">Theme name</label>
          <input
            ref={nameRef}
            id="theme-name"
            className="input"
            type="text"
            maxLength={MAX_NAME_LENGTH}
            value={themeName}
            onChange={(event) => {
              setThemeName(event.target.value);
              clearFieldError('name');
            }}
            aria-invalid={fieldErrors.name ? true : undefined}
            aria-describedby={fieldErrors.name ? 'theme-name-error' : undefined}
            required
          />
          {fieldErrors.name && (
            <p className="field-error" id="theme-name-error">
              {fieldErrors.name}
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="theme-maker">Made by</label>
          <input
            id="theme-maker"
            className="input input-locked"
            type="text"
            value={user.login}
            readOnly
            aria-describedby="theme-maker-hint"
          />
          <p className="field-hint" id="theme-maker-hint">
            Your GitHub username. Shown as the maker in the gallery.
          </p>
        </div>

        <div className="field">
          <label htmlFor="theme-description">
            One line about it <span className="optional">(optional)</span>
          </label>
          <input
            ref={descriptionRef}
            id="theme-description"
            className="input"
            type="text"
            maxLength={MAX_DESCRIPTION_LENGTH}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              clearFieldError('description');
            }}
            aria-invalid={fieldErrors.description ? true : undefined}
            aria-describedby={fieldErrors.description ? 'theme-description-error' : undefined}
          />
          {fieldErrors.description && (
            <p className="field-error" id="theme-description-error">
              {fieldErrors.description}
            </p>
          )}
        </div>

        <fieldset className="field tag-field">
          <legend>
            Tags <span className="optional">(pick up to {MAX_SUBMIT_TAGS})</span>
          </legend>
          <div className="chips">
            {SUBMIT_TAGS.map((tag) => {
              const selected = tags.includes(tag);
              const full = !selected && tags.length >= MAX_SUBMIT_TAGS;
              return (
                <button
                  key={tag}
                  type="button"
                  className={`chip${selected ? ' selected' : ''}`}
                  aria-pressed={selected}
                  disabled={full}
                  onClick={() => toggleTag(tag)}
                >
                  {tag}
                </button>
              );
            })}
          </div>
          {tags.length >= MAX_SUBMIT_TAGS && (
            <p className="tag-hint" role="status">
              You picked {MAX_SUBMIT_TAGS} tags. Remove one to pick another.
            </p>
          )}
          {fieldErrors.tags && (
            <p className="field-error" id="theme-tags-error">
              {fieldErrors.tags}
            </p>
          )}
        </fieldset>

        <div className="field">
          <span className="label-text" id="theme-file-label">
            Theme file
          </span>
          <div
            className={`dropzone${dragging ? ' dragging' : ''}${fileErrors.length || fieldErrors.file ? ' has-error' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <input
              ref={inputRef}
              id="theme-file"
              className="sr-only"
              type="file"
              accept=".sbtheme,application/json"
              aria-labelledby="theme-file-label"
              aria-describedby={fileDescribedBy}
              tabIndex={-1}
              onChange={(event) => {
                void handleFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <button
              ref={dropzoneButtonRef}
              type="button"
              className="dropzone-button"
              aria-describedby={fileDescribedBy}
              aria-invalid={fileErrors.length || fieldErrors.file ? true : undefined}
              onClick={() => inputRef.current?.click()}
            >
              <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false">
                <path
                  d="M12 16V5m0 0L7.5 9.5M12 5l4.5 4.5M5 16.5v1.5A1.5 1.5 0 0 0 6.5 19.5h11a1.5 1.5 0 0 0 1.5-1.5v-1.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="dropzone-title">Drop your .sbtheme file here</span>
              <span className="dropzone-sub">or click to choose a file</span>
            </button>
          </div>
          {file && (
            <p className="file-picked" role="status">
              <span className="file-ok" aria-hidden="true">
                ✓
              </span>{' '}
              {file.name} is ready ({Math.max(1, Math.round(file.size / 1024))} KB)
            </p>
          )}
          {fieldErrors.file && (
            <p className="field-error" id="theme-file-error" role="alert">
              {fieldErrors.file}
            </p>
          )}
          {fileErrors.length > 0 && (
            <ul className="file-errors" id="file-errors" role="alert">
              {fileErrors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="note-box">
          <strong>Every theme is checked by hand.</strong> Follow this submission and read feedback
          under <Link to="/account/submissions">Submissions</Link>. A person imports the file into
          Sidetone and checks the colours before it is listed. Submissions stay private until then.
        </div>

        <p className="agent-line">
          Building with an AI agent? Point it at{' '}
          <a href="/AGENTS.md" target="_blank" rel="noreferrer noopener">
            AGENTS.md
          </a>
          .
        </p>

        {submitError && (
          <div className="submit-error" role="alert">
            <p>{submitError}</p>
            {sessionExpired && (
              <a
                href={loginUrl('/submit')}
                className="btn btn-secondary btn-sm"
                target="_blank"
                rel="noopener noreferrer"
              >
                Sign in again
              </a>
            )}
          </div>
        )}

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Sending…' : 'Submit theme'}
        </button>
      </form>
    </div>
  );
}
