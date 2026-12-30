import { jsonResponse } from './apiResponse.js';
import type { ThemeTag } from '../data/themes.js';
import { MAX_THEME_FILE_BYTES, isPlainText, parseThemeFile } from './themeFile.js';
import { isThemeFileName, validateSubmitFields } from './submitValidation.js';

/** Largest request body the submit and update endpoints read, including form overhead. */
export const MAX_REQUEST_BYTES = 128 * 1024;
const MAX_FILE_NAME_LENGTH = 120;

function fileError(status: number, message: string): Response {
  return jsonResponse(status, { ok: false, error: message, fields: { file: message } });
}

function cleanFileName(name: string): string | null {
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned || cleaned.length > MAX_FILE_NAME_LENGTH || !isPlainText(cleaned)) return null;
  return cleaned;
}

async function readBodyWithLimit(
  request: Request,
  limit: number,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false }> {
  if (!request.body) return { ok: true, bytes: new Uint8Array(0) };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > limit) {
      return { ok: false };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}

export type ParsedSubmission = {
  themeName: string;
  description: string;
  tags: ThemeTag[];
  fileName: string;
  fileSize: number;
  rawText: string;
  theme: { name: string; version: number; base: string };
};

export type ParsedSubmissionResult =
  | { ok: true; submission: ParsedSubmission }
  | { ok: false; response: Response };

/**
 * Refuse a wrong content type or a declared length over the limit before the
 * body is read. Both submit and update call this before store work.
 */
export function submissionHeadersError(request: Request): Response | null {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
    return jsonResponse(415, {
      ok: false,
      error: 'Send the form as multipart form data with a .sbtheme file.',
    });
  }
  const contentLength = request.headers.get('content-length');
  if (contentLength !== null) {
    const length = Number(contentLength);
    if (Number.isFinite(length) && length > MAX_REQUEST_BYTES) {
      return jsonResponse(413, {
        ok: false,
        error: 'The request is too large. Theme files must stay under 64 KB.',
      });
    }
  }
  return null;
}

/**
 * Read and validate the multipart body of a theme submission or in-place
 * update. The maker comes from the signed session, never from the form.
 * Returns the same status codes and field messages as `/api/submit`.
 */
export async function readSubmissionForm(request: Request, maker: string): Promise<ParsedSubmissionResult> {
  const body = await readBodyWithLimit(request, MAX_REQUEST_BYTES);
  if (!body.ok) {
    return {
      ok: false,
      response: jsonResponse(413, {
        ok: false,
        error: 'The request is too large. Theme files must stay under 64 KB.',
      }),
    };
  }

  const contentType = request.headers.get('content-type') ?? '';
  const bodyBuffer = body.bytes.buffer.slice(
    body.bytes.byteOffset,
    body.bytes.byteOffset + body.bytes.byteLength,
  ) as ArrayBuffer;
  let form: FormData;
  try {
    form = await new Response(bodyBuffer, { headers: { 'content-type': contentType } }).formData();
  } catch {
    return {
      ok: false,
      response: jsonResponse(400, {
        ok: false,
        error: 'The form could not be read. Send the fields and a .sbtheme file as form data.',
      }),
    };
  }

  const textField = (name: string): string => {
    const value = form.get(name);
    return typeof value === 'string' ? value : '';
  };
  const themeName = textField('themeName').trim();
  const description = textField('description').trim();
  const rawTags = form.getAll('tags');
  const tagsAreStrings = rawTags.every((entry): entry is string => typeof entry === 'string');
  const tags = rawTags.filter((entry): entry is string => typeof entry === 'string');

  const fileEntry = form.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return { ok: false, response: fileError(400, 'Choose a .sbtheme file to submit.') };
  }
  const file = fileEntry;

  const fieldErrors = validateSubmitFields({
    themeName,
    maker,
    description,
    hasFile: true,
    ...(tagsAreStrings ? { tags } : { tags: ['invalid'] }),
  });
  if (!isThemeFileName(file.name)) {
    return { ok: false, response: fileError(415, 'Choose a .sbtheme file. Files must end with .sbtheme.') };
  }
  if (file.size > MAX_THEME_FILE_BYTES) {
    return {
      ok: false,
      response: fileError(413, 'The file is larger than 64 KB. Sidetone theme files must stay under 64 KB.'),
    };
  }
  const fileName = cleanFileName(file.name);
  if (!fileName) {
    return {
      ok: false,
      response: fileError(400, 'Use a short, plain file name with letters, numbers, dashes or dots.'),
    };
  }
  if (Object.keys(fieldErrors).length > 0) {
    const firstMessage =
      fieldErrors.name ??
      fieldErrors.maker ??
      fieldErrors.description ??
      fieldErrors.tags ??
      fieldErrors.file ??
      'Check the form fields and try again.';
    return {
      ok: false,
      response: jsonResponse(400, { ok: false, error: firstMessage, fields: fieldErrors }),
    };
  }

  let rawText: string;
  try {
    rawText = await file.text();
  } catch {
    return { ok: false, response: fileError(400, 'The file could not be read. Choose it again and send it.') };
  }

  const parsed = parseThemeFile(rawText, file.size);
  if (!parsed.ok) {
    return {
      ok: false,
      response: jsonResponse(400, {
        ok: false,
        error: 'The theme file was not accepted. Fix the listed problems and send it again.',
        fileErrors: parsed.errors,
      }),
    };
  }

  return {
    ok: true,
    submission: {
      themeName,
      description,
      tags: tags as ThemeTag[],
      fileName,
      fileSize: file.size,
      rawText,
      theme: {
        name: parsed.document.name,
        version: parsed.document.version,
        base: parsed.document.base,
      },
    },
  };
}
