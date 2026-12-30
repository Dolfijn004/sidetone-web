import type { RefObject } from 'react';
import { MAX_SUBMIT_TAGS, SUBMIT_TAGS, type ThemeTag } from '../data/themes';
import { MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH } from '../lib/themeFile';
import type { FieldErrors } from '../lib/submitValidation';

type ThemeFieldsProps = {
  /** Prefix for field ids. Submit uses ``, the update form uses `update-<id>-`. */
  prefix: string;
  themeName: string;
  onThemeName: (value: string) => void;
  maker: string;
  description: string;
  onDescription: (value: string) => void;
  tags: ThemeTag[];
  onToggleTag: (tag: ThemeTag) => void;
  fieldErrors: FieldErrors;
  onClearError: (field: keyof FieldErrors) => void;
  nameRef?: RefObject<HTMLInputElement | null>;
  descriptionRef?: RefObject<HTMLInputElement | null>;
};

/** Name, locked maker, description and tags, shared by the submit and update forms. */
export default function ThemeFields({
  prefix,
  themeName,
  onThemeName,
  maker,
  description,
  onDescription,
  tags,
  onToggleTag,
  fieldErrors,
  onClearError,
  nameRef,
  descriptionRef,
}: ThemeFieldsProps) {
  const nameId = `${prefix}theme-name`;
  const makerId = `${prefix}theme-maker`;
  const makerHintId = `${prefix}theme-maker-hint`;
  const descriptionId = `${prefix}theme-description`;
  const tagsErrorId = `${prefix}theme-tags-error`;

  return (
    <>
      <div className="field">
        <label htmlFor={nameId}>Theme name</label>
        <input
          ref={nameRef}
          id={nameId}
          className="input"
          type="text"
          maxLength={MAX_NAME_LENGTH}
          value={themeName}
          onChange={(event) => {
            onThemeName(event.target.value);
            onClearError('name');
          }}
          aria-invalid={fieldErrors.name ? true : undefined}
          aria-describedby={fieldErrors.name ? `${nameId}-error` : undefined}
          required
        />
        {fieldErrors.name && (
          <p className="field-error" id={`${nameId}-error`}>
            {fieldErrors.name}
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor={makerId}>Made by</label>
        <input
          id={makerId}
          className="input input-locked"
          type="text"
          value={maker}
          readOnly
          aria-describedby={makerHintId}
        />
        <p className="field-hint" id={makerHintId}>
          Your GitHub username. Shown as the maker in the gallery.
        </p>
      </div>

      <div className="field">
        <label htmlFor={descriptionId}>
          One line about it <span className="optional">(optional)</span>
        </label>
        <input
          ref={descriptionRef}
          id={descriptionId}
          className="input"
          type="text"
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={description}
          onChange={(event) => {
            onDescription(event.target.value);
            onClearError('description');
          }}
          aria-invalid={fieldErrors.description ? true : undefined}
          aria-describedby={fieldErrors.description ? `${descriptionId}-error` : undefined}
        />
        {fieldErrors.description && (
          <p className="field-error" id={`${descriptionId}-error`}>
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
                onClick={() => onToggleTag(tag)}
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
          <p className="field-error" id={tagsErrorId}>
            {fieldErrors.tags}
          </p>
        )}
      </fieldset>
    </>
  );
}
