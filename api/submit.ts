import { jsonResponse } from '../src/lib/apiResponse.js';
import { MAX_THEME_FILE_BYTES, isPlainText, parseThemeFile } from '../src/lib/themeFile.js';
import { isThemeFileName, validateSubmitFields } from '../src/lib/submitValidation.js';
import { hasSameOrigin, resolveAuthBaseUrl } from '../src/lib/githubAuth.js';
import { getSession, resolveSessionSecret, type SessionDeps } from '../src/lib/session.js';
import {
  resolveThemeStore,
  type StoredThemeMeta,
  type ThemeStoreDeps,
} from '../src/lib/themeStore.js';
import type { ThemeTag } from '../src/data/themes.js';

/** Largest request body the endpoint reads, including form overhead. */
export const MAX_REQUEST_BYTES = 128 * 1024;
/** Per-account limits, checked against the stored submissions of that GitHub id. */
export const MAX_PENDING_SUBMISSIONS = 5;
export const MAX_DAILY_SUBMISSIONS = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_FILE_NAME_LENGTH = 120;

type SubmitDependencies = ThemeStoreDeps & SessionDeps & {
  /** AUTH_BASE_URL override for tests. */
  baseUrl?: string | null;
  makeId?: () => string;
};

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
  if (!resolveSessionSecret(deps)) {
    return jsonResponse(503, {
      ok: false,
      error: 'Uploads are not set up on this server yet. Nothing was sent.',
    });
  }
  const session = getSession(request, deps);
  if (!session) {
    return jsonResponse(401, { ok: false, error: 'Sign in with GitHub to submit a theme.' });
  }
  const baseUrl = resolveAuthBaseUrl(request, deps.baseUrl);
  if (!baseUrl) {
    return jsonResponse(503, {
      ok: false,
      error: 'Uploads are not set up on this server yet. Nothing was sent.',
    });
  }
  if (!hasSameOrigin(request, baseUrl)) {
    return jsonResponse(403, { ok: false, error: 'Submit must come from this site.' });
  }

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

  const store = resolveThemeStore(deps);
  if (!store) {
    return jsonResponse(503, {
      ok: false,
      error: 'Uploads are not set up on this server yet. Nothing was sent.',
    });
  }
  const now = (deps.now ?? (() => new Date()))();
  try {
    // Quota is best effort: listMetas() and createSubmission() are not one
    // atomic step, so two parallel submits from one account can both pass.
    // The quota is checked here, before the body is read and the file is parsed.
    const metas = await store.listMetas();
    const mine = metas.filter((meta) => meta.owner?.id === session.uid);
    const pending = mine.filter((meta) => meta.status === 'pending').length;
    if (pending >= MAX_PENDING_SUBMISSIONS) {
      return jsonResponse(429, {
        ok: false,
        error: `You already have ${MAX_PENDING_SUBMISSIONS} themes waiting for review. Wait for a review before you send another.`,
      });
    }
    const cutoff = now.getTime() - DAY_MS;
    const recent = mine.filter((meta) => {
      const time = Date.parse(meta.uploadedAt);
      return Number.isFinite(time) && time >= cutoff;
    }).length;
    if (recent >= MAX_DAILY_SUBMISSIONS) {
      return jsonResponse(429, {
        ok: false,
        error: `You can send at most ${MAX_DAILY_SUBMISSIONS} themes in 24 hours. Try again later.`,
      });
    }
  } catch (error) {
    // If the blob list fails, nothing is parsed or stored and the user gets 502.
    console.error('[submit] quota check failed:', storageErrorMessage(error));
    return jsonResponse(502, {
      ok: false,
      error: 'The theme could not be stored right now. Try again in a moment.',
    });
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
  // Made by is locked to the GitHub account. A maker field in the form is ignored.
  const maker = session.login;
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

  const id = (deps.makeId ?? randomId)();
  const meta: StoredThemeMeta = {
    id,
    status: 'pending',
    uploadedAt: now.toISOString(),
    owner: { provider: 'github', id: session.uid, login: session.login },
    kind: 'theme',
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

  try {
    await store.createSubmission(id, meta, rawText);
  } catch (error) {
    console.error('[submit] storage failed:', storageErrorMessage(error));
    return jsonResponse(502, {
      ok: false,
      error: 'The theme could not be stored right now. Try again in a moment.',
    });
  }

  return jsonResponse(201, { ok: true });
}

export async function POST(request: Request, deps: SubmitDependencies = {}): Promise<Response> {
  return handleSubmit(request, deps);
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
