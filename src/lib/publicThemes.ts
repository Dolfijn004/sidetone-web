import { SUBMIT_TAGS, type GalleryTheme, type PublicTheme, type ThemeTag } from '../data/themes';
import { normalizeThemePreview } from './themePreview';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Accept only well-formed public theme records from the API reply. */
export function parsePublicThemes(data: unknown): PublicTheme[] {
  if (!Array.isArray(data)) return [];
  const themes: PublicTheme[] = [];
  for (const item of data) {
    if (!isRecord(item)) continue;
    const { id, name, author, description, tags, uploadedAt, downloadUrl } = item;
    if (
      typeof id !== 'string' ||
      !id ||
      typeof name !== 'string' ||
      !name ||
      typeof author !== 'string' ||
      !author ||
      typeof uploadedAt !== 'string' ||
      typeof downloadUrl !== 'string' ||
      !downloadUrl.startsWith('/')
    ) {
      continue;
    }
    const cleanTags = Array.isArray(tags)
      ? tags.filter((tag): tag is ThemeTag => typeof tag === 'string' && (SUBMIT_TAGS as readonly string[]).includes(tag))
      : [];
    themes.push({
      id,
      name,
      author,
      description: typeof description === 'string' ? description : '',
      tags: cleanTags,
      uploadedAt,
      downloadUrl,
      preview: normalizeThemePreview(item.preview),
    });
  }
  return themes;
}

export function toGalleryThemes(themes: readonly PublicTheme[]): GalleryTheme[] {
  return themes.map((theme) => ({
    id: theme.id,
    name: theme.name,
    maker: theme.author,
    description: theme.description,
    tags: theme.tags,
    file: theme.downloadUrl,
    uploadedAt: theme.uploadedAt,
    preview: theme.preview,
  }));
}

/** Load the approved themes from the site API at runtime. Never cached. */
export async function fetchPublicThemes(fetcher: typeof fetch = fetch): Promise<GalleryTheme[]> {
  const response = await fetcher('/api/themes', {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error('Themes could not be loaded.');
  }
  const data: unknown = await response.json().catch(() => null);
  if (!Array.isArray(data)) {
    throw new Error('The themes reply was not a list.');
  }
  return toGalleryThemes(parsePublicThemes(data));
}
