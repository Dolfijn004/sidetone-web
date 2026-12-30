import { useState } from 'react';
import { MAX_THEME_FILE_BYTES, parseThemeFile } from './themeFile';
import { isThemeFileName } from './submitValidation';

export type PickedThemeFile = {
  name: string;
  size: number;
  text: string;
};

/** Browser-side file picker state and checks shared by the submit and update forms. */
export function useThemeFilePicker() {
  const [file, setFile] = useState<PickedThemeFile | null>(null);
  const [fileErrors, setFileErrors] = useState<string[]>([]);

  const pickFile = async (picked: File | undefined | null): Promise<void> => {
    setFile(null);
    setFileErrors([]);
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

  return { file, fileErrors, setFileErrors, pickFile };
}
