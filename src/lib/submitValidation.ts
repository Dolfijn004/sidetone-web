import { MAX_SUBMIT_TAGS, SUBMIT_TAGS } from '../data/themes.js';
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  THEME_FILE_EXTENSION,
  isPlainText,
} from './themeFile.js';

export type FieldErrors = {
  name?: string;
  maker?: string;
  description?: string;
  tags?: string;
  file?: string;
};

export type SubmitFieldValues = {
  themeName: string;
  maker: string;
  description: string;
  hasFile: boolean;
  /** Tags picked in the form. When omitted, tags are not checked. */
  tags?: readonly string[];
};

const SUBMIT_TAG_SET = new Set<string>(SUBMIT_TAGS);

/** A theme file must end with `.sbtheme` (case-insensitive). */
export function isThemeFileName(fileName: string): boolean {
  return fileName.trim().toLowerCase().endsWith(THEME_FILE_EXTENSION);
}

/** Check the visible submit fields before the form is sent. */
export function validateSubmitFields(values: SubmitFieldValues): FieldErrors {
  const errors: FieldErrors = {};
  const name = values.themeName.trim();
  if (!name) errors.name = 'Add a theme name.';
  else if (name.length > MAX_NAME_LENGTH) errors.name = `Use at most ${MAX_NAME_LENGTH} characters.`;
  else if (!isPlainText(name)) errors.name = 'Use plain text only. Remove markup, links or odd characters.';

  const maker = values.maker.trim();
  if (!maker) errors.maker = 'Add the name of the maker.';
  else if (maker.length > MAX_NAME_LENGTH) errors.maker = `Use at most ${MAX_NAME_LENGTH} characters.`;
  else if (!isPlainText(maker)) errors.maker = 'Use plain text only. Remove markup, links or odd characters.';

  const description = values.description.trim();
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Keep the description under ${MAX_DESCRIPTION_LENGTH} characters.`;
  } else if (description && !isPlainText(description)) {
    errors.description = 'Use plain text only. Remove markup, links or odd characters.';
  }

  if (values.tags !== undefined) {
    if (values.tags.length > MAX_SUBMIT_TAGS) {
      errors.tags = `Pick at most ${MAX_SUBMIT_TAGS} tags.`;
    } else if (values.tags.some((tag) => !SUBMIT_TAG_SET.has(tag))) {
      errors.tags = 'Pick tags only from the list.';
    } else if (new Set(values.tags).size !== values.tags.length) {
      errors.tags = 'Pick each tag only once.';
    }
  }

  if (!values.hasFile) errors.file = 'Choose a .sbtheme file to submit.';
  return errors;
}
