import type { ThemeDocument } from './themeFile';
import type { ThemeTag } from '../data/themes';

export type ThemeSubmission = {
  themeName: string;
  maker: string;
  description?: string;
  tags: ThemeTag[];
  fileName: string;
  /** Validated theme document. */
  document: ThemeDocument;
  /** Original file text, kept so storage can store the file as sent. */
  rawText: string;
};

export type SubmitResult = {
  ok: true;
};

export type SubmitTheme = (submission: ThemeSubmission) => Promise<SubmitResult>;

/**
 * TODO(upload-endpoint): There is no upload endpoint yet. The site has no
 * storage, database or secrets. This stub keeps the form working end to end
 * and logs the submission to the browser console only. Nothing is stored and
 * nothing is sent over the network. To go live, replace the body of
 * `submitTheme` with a `fetch` to the upload endpoint (or call a Vercel
 * function) and throw an error with a readable message when the request
 * fails. The form does not need any change.
 */
export const submitTheme: SubmitTheme = async (submission) => {
  console.info('[sidetone-themes] submission stub, not stored:', submission.themeName);
  return { ok: true };
};
