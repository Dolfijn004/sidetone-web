type ThemeFileFeedbackProps = {
  file: { name: string; size: number } | null;
  fieldError?: string;
  fileErrors: readonly string[];
  fieldErrorId: string;
  fileErrorsId: string;
};

/** Picked-file line and error list shared by the submit and update forms. */
export default function ThemeFileFeedback({
  file,
  fieldError,
  fileErrors,
  fieldErrorId,
  fileErrorsId,
}: ThemeFileFeedbackProps) {
  return (
    <>
      {file && (
        <p className="file-picked" role="status">
          <span className="file-ok" aria-hidden="true">
            ✓
          </span>{' '}
          {file.name} is ready ({Math.max(1, Math.round(file.size / 1024))} KB)
        </p>
      )}
      {fieldError && (
        <p className="field-error" id={fieldErrorId} role="alert">
          {fieldError}
        </p>
      )}
      {fileErrors.length > 0 && (
        <ul className="file-errors" id={fileErrorsId} role="alert">
          {fileErrors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </>
  );
}
