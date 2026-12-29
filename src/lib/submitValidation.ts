import { MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH, THEME_FILE_EXTENSION } from './themeFile';

export type FieldErrors = {
  name?: string;
  maker?: string;
  description?: string;
  file?: string;
};

export type SubmitFieldValues = {
  themeName: string;
  maker: string;
  description: string;
  hasFile: boolean;
};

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
  const maker = values.maker.trim();
  if (!maker) errors.maker = 'Add the name of the maker.';
  else if (maker.length > MAX_NAME_LENGTH) errors.maker = `Use at most ${MAX_NAME_LENGTH} characters.`;
  if (values.description.trim().length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Keep the description under ${MAX_DESCRIPTION_LENGTH} characters.`;
  }
  if (!values.hasFile) errors.file = 'Choose a .sbtheme file to submit.';
  return errors;
}
