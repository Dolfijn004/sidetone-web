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

export type ThemeEntry = {
  /** Unique id; also the file name in public/themes. */
  id: string;
  name: string;
  maker: string;
  description: string;
  tags: ThemeTag[];
  /** Real .sbtheme file, relative to the site root. */
  file: string;
  /** Where the theme came from. Approved community themes only. */
  source: 'community';
  tokens: PreviewTokens;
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
export function getGalleryFilters(themes: readonly ThemeEntry[]): GalleryFilter[] {
  return GALLERY_FILTERS.filter(
    (name) => name === 'All' || themes.some((theme) => theme.tags.includes(name)),
  );
}

/**
 * The public gallery list holds approved community themes only. Built-in
 * Sidetone themes already ship inside the app, so they are never listed or
 * served as downloads here. Add an approved community theme by appending an
 * entry here (with its preview tokens) and placing its `.sbtheme` file in
 * `public/themes/<id>.sbtheme`.
 */
export const THEMES: readonly ThemeEntry[] = [];
