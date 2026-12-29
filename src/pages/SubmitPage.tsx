import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MAX_SUBMIT_TAGS, SUBMIT_TAGS, type ThemeTag } from '../data/themes';
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  MAX_THEME_FILE_BYTES,
  parseThemeFile,
  type ThemeDocument,
} from '../lib/themeFile';
import { submitTheme } from '../lib/submitTheme';

type PickedFile = {
  name: string;
  size: number;
  text: string;
  document: ThemeDocument;
};

type FieldErrors = {
  name?: string;
  maker?: string;
  description?: string;
  file?: string;
};

export default function SubmitPage() {
  const [themeName, setThemeName] = useState('');
  const [maker, setMaker] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<ThemeTag[]>([]);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = 'Submit a theme · Sidetone Themes';
  }, []);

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
  };

  const toggleTag = (tag: ThemeTag) => {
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
    setFile({ name: picked.name, size: picked.size, text, document: result.document });
  };

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const picked = event.dataTransfer.files?.[0];
    void handleFile(picked);
  };

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetErrors();
    const nextErrors: FieldErrors = {};
    const name = themeName.trim();
    if (!name) nextErrors.name = 'Add a theme name.';
    else if (name.length > MAX_NAME_LENGTH) nextErrors.name = `Use at most ${MAX_NAME_LENGTH} characters.`;
    const by = maker.trim();
    if (!by) nextErrors.maker = 'Add the name of the maker.';
    else if (by.length > MAX_NAME_LENGTH) nextErrors.maker = `Use at most ${MAX_NAME_LENGTH} characters.`;
    if (description.trim().length > MAX_DESCRIPTION_LENGTH) {
      nextErrors.description = `Keep the description under ${MAX_DESCRIPTION_LENGTH} characters.`;
    }
    if (!file) nextErrors.file = 'Choose a .sbtheme file to submit.';
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !file) return;

    setSubmitting(true);
    try {
      await submitTheme({
        themeName: name,
        maker: by,
        ...(description.trim() ? { description: description.trim() } : {}),
        tags,
        fileName: file.name,
        document: file.document,
        rawText: file.text,
      });
      setDone(true);
    } catch (error) {
      setSubmitError(
        error instanceof Error && error.message
          ? error.message
          : 'The theme could not be sent. Try again in a moment.',
      );
    } finally {
      setSubmitting(false);
    }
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
          <h1>Thanks, it&apos;s in the queue</h1>
          <p className="lede">
            A person will check your theme by hand. If it passes, it will show up in the gallery.
          </p>
          <Link to="/" className="btn btn-secondary">
            Back to themes
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page submit-page">
      <div className="submit-head">
        <p className="caption">FOR THEME MAKERS</p>
        <h1>Submit a theme</h1>
        <p className="lede">
          Made a theme? Send it in. Every theme is checked by hand before it shows up in the gallery.
        </p>
      </div>

      <form className="form-card" onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor="theme-name">Theme name</label>
          <input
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
            className="input"
            type="text"
            maxLength={MAX_NAME_LENGTH}
            value={maker}
            onChange={(event) => {
              setMaker(event.target.value);
              clearFieldError('maker');
            }}
            aria-invalid={fieldErrors.maker ? true : undefined}
            aria-describedby={fieldErrors.maker ? 'theme-maker-error' : undefined}
            required
          />
          {fieldErrors.maker && (
            <p className="field-error" id="theme-maker-error">
              {fieldErrors.maker}
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="theme-description">
            One line about it <span className="optional">(optional)</span>
          </label>
          <input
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
        </fieldset>

        <div className="field">
          <span className="label-text" id="theme-file-label">
            Theme file
          </span>
          <div
            className={`dropzone${dragging ? ' dragging' : ''}${fileErrors.length ? ' has-error' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            aria-describedby={fileErrors.length ? 'file-errors' : undefined}
          >
            <input
              ref={inputRef}
              id="theme-file"
              className="sr-only"
              type="file"
              accept=".sbtheme,application/json"
              aria-labelledby="theme-file-label"
              aria-describedby={fileErrors.length ? 'file-errors' : undefined}
              tabIndex={-1}
              onChange={(event) => {
                void handleFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <button type="button" className="dropzone-button" onClick={() => inputRef.current?.click()}>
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
            <p className="file-picked">
              <span className="file-ok" aria-hidden="true">
                ✓
              </span>{' '}
              {file.name} is ready ({Math.max(1, Math.round(file.size / 1024))} KB)
            </p>
          )}
          {fieldErrors.file && <p className="field-error">{fieldErrors.file}</p>}
          {fileErrors.length > 0 && (
            <ul className="file-errors" id="file-errors" role="alert">
              {fileErrors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="note-box">
          <strong>Every theme is checked by hand.</strong> A person imports the file into Sidetone and checks the
          colours before it is listed. Submissions stay private until then.
        </div>

        <p className="agent-line">
          Building with an AI agent? Point it at{' '}
          <a href="/AGENTS.md" target="_blank" rel="noreferrer noopener">
            AGENTS.md
          </a>
          .
        </p>

        {submitError && (
          <p className="submit-error" role="alert">
            {submitError}
          </p>
        )}

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Sending…' : 'Submit theme'}
        </button>
      </form>
    </div>
  );
}
