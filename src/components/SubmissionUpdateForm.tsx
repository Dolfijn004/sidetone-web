import { useRef, useState } from 'react';
import { MAX_SUBMIT_TAGS, type ThemeTag } from '../data/themes';
import { validateSubmitFields, type FieldErrors } from '../lib/submitValidation';
import { SubmitRequestError, updateSubmission } from '../lib/submitTheme';
import { loginUrl } from '../lib/auth';
import { useThemeFilePicker } from '../lib/useThemeFilePicker';
import type { AccountSubmission } from '../lib/account';
import ThemeFields from './ThemeFields';
import ThemeFileFeedback from './ThemeFileFeedback';

type SubmissionUpdateFormProps = {
  item: AccountSubmission;
  maker: string;
  onUpdated: (updated: AccountSubmission) => void;
  onCancel: () => void;
};

/** Inline form to send a new version of a pending or rejected theme. */
export default function SubmissionUpdateForm({
  item,
  maker,
  onUpdated,
  onCancel,
}: SubmissionUpdateFormProps) {
  const [themeName, setThemeName] = useState(item.themeName);
  const [description, setDescription] = useState(item.description ?? '');
  const [tags, setTags] = useState<ThemeTag[]>(item.tags);
  const { file, fileErrors, setFileErrors, pickFile } = useThemeFilePicker();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const prefix = `update-${item.id}`;
  const fieldsPrefix = `${prefix}-`;
  const fileId = `${prefix}-file`;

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
    await pickFile(picked);
  };

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetErrors();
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
      else fileInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const updated = await updateSubmission(item.id, {
        themeName: themeName.trim(),
        maker,
        ...(description.trim() ? { description: description.trim() } : {}),
        tags,
        fileName: file.name,
        rawText: file.text,
      });
      onUpdated(updated);
    } catch (error) {
      if (error instanceof SubmitRequestError && error.status === 401) {
        setSessionExpired(true);
        setSubmitError('Your session expired. Sign in again to send a new version.');
      } else {
        setSubmitError(
          error instanceof Error && error.message
            ? error.message
            : 'The new version could not be sent. Try again in a moment.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const describedBy =
    [
      fieldErrors.file ? `${fileId}-error` : '',
      fileErrors.length ? `${fileId}-errors` : '',
      !file && item.fileName ? `${fileId}-hint` : '',
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <form
      className="update-form"
      id={`update-form-${item.id}`}
      onSubmit={onSubmit}
      noValidate
      aria-label={`Send a new version of ${item.themeName}`}
    >
      <div className="update-form-head">
        <h3 className="update-form-title">Send a new version</h3>
        <p className="update-form-note">
          The new file goes back into the review queue. The earlier feedback stays visible until a
          reviewer clears it.
        </p>
      </div>

      <ThemeFields
        prefix={fieldsPrefix}
        themeName={themeName}
        onThemeName={setThemeName}
        maker={maker}
        description={description}
        onDescription={setDescription}
        tags={tags}
        onToggleTag={toggleTag}
        fieldErrors={fieldErrors}
        onClearError={clearFieldError}
        nameRef={nameRef}
        descriptionRef={descriptionRef}
      />

      <div className="field">
        <label htmlFor={fileId}>New theme file</label>
        <input
          ref={fileInputRef}
          id={fileId}
          className="input update-file-input"
          type="file"
          accept=".sbtheme,application/json"
          aria-invalid={fileErrors.length || fieldErrors.file ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => {
            void handleFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        {item.fileName && (
          <p className="field-hint" id={`${fileId}-hint`}>
            Current file: {item.fileName}. Choose a new .sbtheme file to replace it.
          </p>
        )}
        <ThemeFileFeedback
          file={file}
          fieldError={fieldErrors.file}
          fileErrors={fileErrors}
          fieldErrorId={`${fileId}-error`}
          fileErrorsId={`${fileId}-errors`}
        />
      </div>

      {submitError && (
        <div className="submit-error" role="alert">
          <p>{submitError}</p>
          {sessionExpired && (
            <a href={loginUrl('/account/submissions')} className="btn btn-secondary btn-sm">
              Sign in again
            </a>
          )}
        </div>
      )}

      <div className="update-form-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
          {submitting ? 'Sending…' : 'Send new version'}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={submitting} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
