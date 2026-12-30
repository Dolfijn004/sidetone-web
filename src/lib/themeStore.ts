import { get, list, put } from '@vercel/blob';
import type { ThemeTag } from '../data/themes.js';

export type ThemeStatus = 'pending' | 'approved' | 'rejected';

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
};

export type StoredThemeFile = {
  stream: ReadableStream<Uint8Array>;
  size?: number;
};

export interface ThemeStore {
  listMetas(): Promise<StoredThemeMeta[]>;
  readMeta(id: string): Promise<StoredThemeMeta | null>;
  writeMeta(meta: StoredThemeMeta): Promise<void>;
  readFile(id: string): Promise<StoredThemeFile | null>;
}

export type BlobApi = {
  list: typeof list;
  get: typeof get;
  put: typeof put;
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
  return {
    id,
    status: status as ThemeStatus,
    uploadedAt,
    themeName,
    maker,
    ...(typeof data.description === 'string' ? { description: data.description } : {}),
    tags: tags as ThemeTag[],
    ...(typeof data.fileName === 'string' ? { fileName: data.fileName } : {}),
    ...(typeof data.fileSize === 'number' ? { fileSize: data.fileSize } : {}),
    ...(theme && typeof theme.name === 'string' && typeof theme.version === 'number' && typeof theme.base === 'string'
      ? { theme: { name: theme.name, version: theme.version, base: theme.base } }
      : {}),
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

    async readFile(id: string): Promise<StoredThemeFile | null> {
      const result = await blob.get(themeFilePath(id), { access: 'private', token });
      if (!result || result.statusCode !== 200 || !result.stream) return null;
      return { stream: result.stream, size: result.blob.size };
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
    },
    token,
  );
}
