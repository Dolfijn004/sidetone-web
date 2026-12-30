export type ThemeTag = 'Dark' | 'Light' | 'Colourful' | 'Calm' | 'Minimal' | 'High contrast' | 'Retro';

export type PreviewTokens = {
  '--bg': string;
  '--sidebar': string;
  '--surface': string;
  '--surface-2': string;
  '--line': string;
  '--text': string;
  '--muted': string;
  '--accent': string;
  '--accent-soft': string;
  '--accent-text': string;
};

/** A theme shown on the gallery page, loaded from the store at runtime. */
export type GalleryTheme = {
  /** Submission id. */
  id: string;
  name: string;
  maker: string;
  description: string;
  tags: ThemeTag[];
  /** Download path on this site, from the public themes API. */
  file: string;
  uploadedAt: string;
  /** Optional preview colours. Stored submissions do not include these yet. */
  tokens?: PreviewTokens;
};

/** Approved theme record returned by `GET /api/themes`. */
export type PublicTheme = {
  id: string;
  name: string;
  author: string;
  description: string;
  tags: ThemeTag[];
  uploadedAt: string;
  downloadUrl: string;
};

/** Tags a maker can pick on the submit form. */
export const SUBMIT_TAGS: readonly ThemeTag[] = [
  'Dark',
  'Light',
  'Colourful',
  'Calm',
  'Minimal',
  'High contrast',
  'Retro',
];

/** Chips shown above the gallery grid. `All` is a filter, not a theme tag. */
export const GALLERY_FILTERS = ['All', ...SUBMIT_TAGS] as const;

export type GalleryFilter = (typeof GALLERY_FILTERS)[number];

export const MAX_SUBMIT_TAGS = 3;

/** Keep `All`, and hide every tag filter that no listed theme carries. */
export function getGalleryFilters(themes: readonly Pick<GalleryTheme, 'tags'>[]): GalleryFilter[] {
  return GALLERY_FILTERS.filter(
    (name) => name === 'All' || themes.some((theme) => theme.tags.includes(name)),
  );
}
