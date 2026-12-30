import { randomBytes } from 'node:crypto';
import { del, get, list, put } from '@vercel/blob';
import type { ThemeTag } from '../data/themes.js';

export type ThemeStatus = 'pending' | 'approved' | 'rejected';

export type StoredThemeOwner = {
  provider: 'github';
  /** GitHub numeric id, stored as a string. This is the identity key. */
  id: string;
  login: string;
};

export type SubmissionKind = 'theme' | 'extension';

export type StoredThemeMeta = {
  id: string;
  status: ThemeStatus;
  uploadedAt: string;
  themeName: string;
  maker: string;
  description?: string;
  tags: ThemeTag[];
  fileName?: string;
  fileSize?: number;
  theme?: {
    name: string;
    version: number;
    base: string;
  };
  /** Owner from the signed session at upload. Missing on old submissions. */
  owner?: StoredThemeOwner;
  kind?: SubmissionKind;
  /** Blob path of the current theme file. Missing on old records: use the default path. */
  filePath?: string;
  /** One plain-text reviewer message, kept until the reviewer removes it. */
  feedback?: string;
  feedbackAt?: string;
};

export type StoredThemeFile = {
  stream: ReadableStream<Uint8Array>;
  size?: number;
};

export interface ThemeStore {
  listMetas(): Promise<StoredThemeMeta[]>;
  readMeta(id: string): Promise<StoredThemeMeta | null>;
  writeMeta(meta: StoredThemeMeta): Promise<void>;
  /** Read the theme file of this meta, using its stored file path when set. */
  readFile(meta: Pick<StoredThemeMeta, 'id' | 'filePath'>): Promise<StoredThemeFile | null>;
  /** Store a new submission: the theme file first, then its meta. Cleans up on failure. */
  createSubmission(id: string, meta: StoredThemeMeta, fileText: string): Promise<void>;
  /**
   * Replace the file and meta of an existing submission. Stores the new file
   * first, writes the meta, then removes the old file. Returns the saved meta.
   */
  replaceSubmission(
    previous: StoredThemeMeta,
    meta: StoredThemeMeta,
    fileText: string,
  ): Promise<StoredThemeMeta>;
  /** Remove the meta and the theme file of one submission. */
  deleteSubmission(id: string, filePath?: string): Promise<void>;
}

export type BlobApi = {
  list: typeof list;
  get: typeof get;
  put: typeof put;
  del?: typeof del;
};

export type ThemeStoreDeps = {
  /** In-memory or fake store for tests. */
  store?: ThemeStore;
  /** Token override. `undefined` reads process.env; `null` or blank simulates no token. */
  token?: string | null;
  /** Blob SDK override for tests. */
  blob?: Partial<BlobApi>;
};

const TOKEN_ENV = 'BLOB_READ_WRITE_TOKEN';
const META_PATH_RE = /^submissions\/([0-9a-f]{32})\/meta\.json$/;
const STATUSES: readonly ThemeStatus[] = ['pending', 'approved', 'rejected'];

export function isSubmissionId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
}

export function metaPath(id: string): string {
  return `submissions/${id}/meta.json`;
}

export function themeFilePath(id: string): string {
  return `submissions/${id}/theme.sbtheme`;
}

/** A stored theme file path must sit in the id's own folder and end in .sbtheme. */
export function isSubmissionFilePath(id: string, value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const prefix = `submissions/${id}/`;
  if (!value.startsWith(prefix)) return false;
  const name = value.slice(prefix.length);
  return (
    name.length <= 100 &&
    /^[A-Za-z0-9][A-Za-z0-9._-]*\.sbtheme$/.test(name) &&
    !name.includes('..')
  );
}

function parseMeta(text: string): StoredThemeMeta | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  const id = data.id;
  const status = data.status;
  const uploadedAt = data.uploadedAt;
  const themeName = data.themeName;
  const maker = data.maker;
  if (
    !isSubmissionId(id) ||
    !STATUSES.includes(status as ThemeStatus) ||
    typeof uploadedAt !== 'string' ||
    typeof themeName !== 'string' ||
    typeof maker !== 'string'
  ) {
    return null;
  }
  const tags = Array.isArray(data.tags)
    ? data.tags.filter((tag): tag is string => typeof tag === 'string')
    : [];
  const theme =
    typeof data.theme === 'object' && data.theme !== null && !Array.isArray(data.theme)
      ? (data.theme as { name?: unknown; version?: unknown; base?: unknown })
      : null;
  const ownerRaw = data.owner;
  let owner: StoredThemeOwner | undefined;
  if (typeof ownerRaw === 'object' && ownerRaw !== null && !Array.isArray(ownerRaw)) {
    const candidate = ownerRaw as Record<string, unknown>;
    const keys = Object.keys(candidate);
    const strictShape =
      keys.length === 3 && keys.every((key) => key === 'provider' || key === 'id' || key === 'login');
    if (
      strictShape &&
      candidate.provider === 'github' &&
      typeof candidate.id === 'string' &&
      /^\d{1,30}$/.test(candidate.id) &&
      typeof candidate.login === 'string' &&
      candidate.login.length > 0 &&
      candidate.login.length <= 100 &&
      candidate.login === candidate.login.trim() &&
      !/[\u0000-\u001f\u007f]/.test(candidate.login)
    ) {
      owner = { provider: 'github', id: candidate.id, login: candidate.login };
    }
  }
  // Old metas without a kind are themes. Unknown values also read as theme.
  const kind: SubmissionKind = data.kind === 'extension' ? 'extension' : 'theme';
  // A broken file path reads as the default path. It can never point outside the id folder.
  const filePath = isSubmissionFilePath(id, data.filePath) ? data.filePath : undefined;
  return {
    id,
    status: status as ThemeStatus,
    uploadedAt,
    themeName,
    maker,
    ...(typeof data.description === 'string' ? { description: data.description } : {}),
    tags: tags as ThemeTag[],
    ...(typeof data.fileName === 'string' ? { fileName: data.fileName } : {}),
    ...(filePath ? { filePath } : {}),
    ...(typeof data.fileSize === 'number' ? { fileSize: data.fileSize } : {}),
    ...(theme && typeof theme.name === 'string' && typeof theme.version === 'number' && typeof theme.base === 'string'
      ? { theme: { name: theme.name, version: theme.version, base: theme.base } }
      : {}),
    ...(owner ? { owner } : {}),
    kind,
    ...(typeof data.feedback === 'string' ? { feedback: data.feedback } : {}),
    ...(typeof data.feedbackAt === 'string' ? { feedbackAt: data.feedbackAt } : {}),
  };
}

async function readText(
  pathname: string,
  blobGet: typeof get,
  token: string,
): Promise<string | null> {
  const result = await blobGet(pathname, { access: 'private', token, useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  return new Response(result.stream).text();
}

function newestFirst(a: StoredThemeMeta, b: StoredThemeMeta): number {
  const aTime = Date.parse(a.uploadedAt);
  const bTime = Date.parse(b.uploadedAt);
  const diff = (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
  return diff !== 0 ? diff : a.id.localeCompare(b.id);
}

export function createBlobThemeStore(blob: BlobApi, token: string): ThemeStore {
  const removeBlob = blob.del ?? del;
  const readMeta = async (id: string): Promise<StoredThemeMeta | null> => {
    const text = await readText(metaPath(id), blob.get, token);
    if (text === null) return null;
    const meta = parseMeta(text);
    return meta && meta.id === id ? meta : null;
  };

  return {
    async listMetas(): Promise<StoredThemeMeta[]> {
      const metas: StoredThemeMeta[] = [];
      let cursor: string | undefined;
      for (;;) {
        const result = await blob.list({
          prefix: 'submissions/',
          token,
          ...(cursor ? { cursor } : {}),
        });
        for (const item of result.blobs) {
          const match = META_PATH_RE.exec(item.pathname);
          if (!match) continue;
          const meta = await readMeta(match[1]);
          if (meta) metas.push(meta);
        }
        if (!result.hasMore || !result.cursor) break;
        cursor = result.cursor;
      }
      return metas.sort(newestFirst);
    },

    readMeta,

    async writeMeta(meta: StoredThemeMeta): Promise<void> {
      await blob.put(metaPath(meta.id), JSON.stringify(meta, null, 2), {
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
        token,
      });
    },

    async readFile(meta: Pick<StoredThemeMeta, 'id' | 'filePath'>): Promise<StoredThemeFile | null> {
      const result = await blob.get(meta.filePath ?? themeFilePath(meta.id), { access: 'private', token });
      if (!result || result.statusCode !== 200 || !result.stream) return null;
      return { stream: result.stream, size: result.blob.size };
    },

    async createSubmission(id: string, meta: StoredThemeMeta, fileText: string): Promise<void> {
      await blob.put(themeFilePath(id), fileText, {
        access: 'private',
        addRandomSuffix: false,
        contentType: 'application/json',
        token,
      });
      try {
        await blob.put(metaPath(id), JSON.stringify(meta, null, 2), {
          access: 'private',
          addRandomSuffix: false,
          contentType: 'application/json',
          token,
        });
      } catch (error) {
        await removeBlob(themeFilePath(id), { token }).catch(() => undefined);
        throw error;
      }
    },

    async replaceSubmission(
      previous: StoredThemeMeta,
      meta: StoredThemeMeta,
      fileText: string,
    ): Promise<StoredThemeMeta> {
      const id = meta.id;
      const oldPath = previous.filePath ?? themeFilePath(id);
      // A new path lets the new file and the meta land before the old file is removed.
      const newPath = `submissions/${id}/theme-${randomBytes(8).toString('hex')}.sbtheme`;
      await blob.put(newPath, fileText, {
        access: 'private',
        addRandomSuffix: false,
        contentType: 'application/json',
        token,
      });
      const nextMeta: StoredThemeMeta = { ...meta, filePath: newPath };
      try {
        await blob.put(metaPath(id), JSON.stringify(nextMeta, null, 2), {
          access: 'private',
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'application/json',
          token,
        });
      } catch (error) {
        // The old file and meta are still in place. Remove the new file.
        await removeBlob(newPath, { token }).catch(() => undefined);
        throw error;
      }
      try {
        await removeBlob(oldPath, { token });
      } catch {
        // A missing old file is not an error. A failed cleanup leaves at most a
        // private orphan file; the meta already points to the new file.
      }
      return nextMeta;
    },

    async deleteSubmission(id: string, filePath?: string): Promise<void> {
      let target = filePath;
      if (!target) {
        // Old callers do not pass the path. Read it from meta before meta is removed.
        try {
          target = (await readMeta(id))?.filePath;
        } catch {
          // Fall back to the default file path and let the meta delete report errors.
        }
      }
      // Remove the meta first, so the submission leaves every list at once.
      // A status write that runs at the same time can fail or recreate the meta.
      await removeBlob(metaPath(id), { token });
      try {
        await removeBlob(target ?? themeFilePath(id), { token });
      } catch {
        // A missing file is not an error. A failed cleanup leaves at most a
        // private orphan file, which no route can reach without the meta.
      }
    },
  };
}

/** Use an injected store in tests, or build the private Vercel Blob store. */
export function resolveThemeStore(deps: ThemeStoreDeps = {}): ThemeStore | null {
  if (deps.store) return deps.store;
  const token = deps.token !== undefined ? deps.token : process.env[TOKEN_ENV];
  if (!token) return null;
  return createBlobThemeStore(
    {
      list: deps.blob?.list ?? list,
      get: deps.blob?.get ?? get,
      put: deps.blob?.put ?? put,
      del: deps.blob?.del ?? del,
    },
    token,
  );
}
