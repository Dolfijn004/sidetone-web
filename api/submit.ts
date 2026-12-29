import { del, put } from '@vercel/blob';
import { MAX_THEME_FILE_BYTES, isPlainText, parseThemeFile } from '../src/lib/themeFile.js';
import { isThemeFileName, validateSubmitFields } from '../src/lib/submitValidation.js';
import type { ThemeTag } from '../src/data/themes.js';

/** Largest request body the endpoint reads, including form overhead. */
export const MAX_REQUEST_BYTES = 128 * 1024;
const MAX_FILE_NAME_LENGTH = 120;
const TOKEN_ENV = 'BLOB_READ_WRITE_TOKEN';

type SubmitDependencies = {
  /** Storage writer. Tests pass a fake; production uses `put` from @vercel/blob. */
  put?: typeof put;
  /** Storage deleter, used to clean up a partial write. */
  del?: typeof del;
  /** Token override. `undefined` reads process.env; `null` or a blank string simulates no token. */
  token?: string | null;
  now?: () => Date;
  makeId?: () => string;
};

function jsonResponse(
  status: number,
  payload: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

function methodNotAllowed(): Response {
  return jsonResponse(405, { ok: false, error: 'Use POST to submit a theme.' }, { allow: 'POST' });
}

function fileError(status: number, message: string): Response {
  return jsonResponse(status, { ok: false, error: message, fields: { file: message } });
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

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function cleanFileName(name: string): string | null {
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned || cleaned.length > MAX_FILE_NAME_LENGTH || !isPlainText(cleaned)) return null;
  return cleaned;
}

function storageErrorMessage(error: unknown): string {
  const name =
    typeof error === 'object' && error !== null && typeof (error as { name?: unknown }).name === 'string'
      ? (error as { name: string }).name
      : 'UnknownError';
  return name;
}

export async function handleSubmit(request: Request, deps: SubmitDependencies = {}): Promise<Response> {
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

  const body = await readBodyWithLimit(request, MAX_REQUEST_BYTES);
  if (!body.ok) {
    return jsonResponse(413, {
      ok: false,
      error: 'The request is too large. Theme files must stay under 64 KB.',
    });
  }

  const bodyBuffer = body.bytes.buffer.slice(
    body.bytes.byteOffset,
    body.bytes.byteOffset + body.bytes.byteLength,
  ) as ArrayBuffer;
  let form: FormData;
  try {
    form = await new Response(bodyBuffer, { headers: { 'content-type': contentType } }).formData();
  } catch {
    return jsonResponse(400, {
      ok: false,
      error: 'The form could not be read. Send the fields and a .sbtheme file as form data.',
    });
  }

  const textField = (name: string): string => {
    const value = form.get(name);
    return typeof value === 'string' ? value : '';
  };
  const themeName = textField('themeName').trim();
  const maker = textField('maker').trim();
  const description = textField('description').trim();
  const rawTags = form.getAll('tags');
  const tagsAreStrings = rawTags.every((entry): entry is string => typeof entry === 'string');
  const tags = rawTags.filter((entry): entry is string => typeof entry === 'string');

  const fileEntry = form.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return fileError(400, 'Choose a .sbtheme file to submit.');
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
    return fileError(415, 'Choose a .sbtheme file. Files must end with .sbtheme.');
  }
  if (file.size > MAX_THEME_FILE_BYTES) {
    return fileError(413, 'The file is larger than 64 KB. Sidetone theme files must stay under 64 KB.');
  }
  const fileName = cleanFileName(file.name);
  if (!fileName) {
    return fileError(400, 'Use a short, plain file name with letters, numbers, dashes or dots.');
  }
  if (Object.keys(fieldErrors).length > 0) {
    const firstMessage =
      fieldErrors.name ??
      fieldErrors.maker ??
      fieldErrors.description ??
      fieldErrors.tags ??
      fieldErrors.file ??
      'Check the form fields and try again.';
    return jsonResponse(400, { ok: false, error: firstMessage, fields: fieldErrors });
  }

  let rawText: string;
  try {
    rawText = await file.text();
  } catch {
    return fileError(400, 'The file could not be read. Choose it again and send it.');
  }

  const parsed = parseThemeFile(rawText, file.size);
  if (!parsed.ok) {
    return jsonResponse(400, {
      ok: false,
      error: 'The theme file was not accepted. Fix the listed problems and send it again.',
      fileErrors: parsed.errors,
    });
  }

  const token = deps.token !== undefined ? deps.token : process.env[TOKEN_ENV];
  if (!token) {
    return jsonResponse(503, {
      ok: false,
      error: 'Uploads are not set up on this server yet. Nothing was sent.',
    });
  }

  const id = (deps.makeId ?? randomId)();
  const now = (deps.now ?? (() => new Date()))();
  const basePath = `submissions/${id}`;
  const meta = {
    id,
    status: 'pending',
    uploadedAt: now.toISOString(),
    themeName,
    maker,
    ...(description ? { description } : {}),
    tags: tags as ThemeTag[],
    fileName,
    fileSize: file.size,
    theme: {
      name: parsed.document.name,
      version: parsed.document.version,
      base: parsed.document.base,
    },
  };

  const writeBlob = deps.put ?? put;
  const removeBlob = deps.del ?? del;
  try {
    await writeBlob(`${basePath}/theme.sbtheme`, rawText, {
      access: 'private',
      addRandomSuffix: false,
      contentType: 'application/json',
      token,
    });
    await writeBlob(`${basePath}/meta.json`, JSON.stringify(meta, null, 2), {
      access: 'private',
      addRandomSuffix: false,
      contentType: 'application/json',
      token,
    });
  } catch (error) {
    console.error('[submit] storage failed:', storageErrorMessage(error));
    await removeBlob(`${basePath}/theme.sbtheme`, { token }).catch(() => undefined);
    return jsonResponse(502, {
      ok: false,
      error: 'The theme could not be stored right now. Try again in a moment.',
    });
  }

  return jsonResponse(201, { ok: true });
}

export async function POST(request: Request): Promise<Response> {
  return handleSubmit(request);
}

export async function GET(): Promise<Response> {
  return methodNotAllowed();
}

export async function PUT(): Promise<Response> {
  return methodNotAllowed();
}

export async function PATCH(): Promise<Response> {
  return methodNotAllowed();
}

export async function DELETE(): Promise<Response> {
  return methodNotAllowed();
}

export async function OPTIONS(): Promise<Response> {
  return methodNotAllowed();
}

export async function HEAD(): Promise<Response> {
  return methodNotAllowed();
}
