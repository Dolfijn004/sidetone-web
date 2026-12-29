export type ThemeTag = 'Dark' | 'Light' | 'Colourful' | 'Calm' | 'Minimal' | 'High contrast' | 'Retro';

export type PreviewTokens = {
  '--bg': string;
  '--sidebar': string;
  '--surface': string;
  '--surface-2': string;
  '--surface-3': string;
  '--line': string;
  '--text': string;
  '--muted': string;
  '--accent': string;
  '--accent-soft': string;
  '--accent-text': string;
  '--ok': string;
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
  /** Where the theme came from. Community entries are added after approval. */
  source: 'builtin' | 'community';
  tokens: PreviewTokens;
};

/** Chips shown above the gallery grid. `All` is a filter, not a theme tag. */
export const GALLERY_FILTERS = ['All', 'Dark', 'Light', 'Colourful', 'Calm', 'Minimal'] as const;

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

export const MAX_SUBMIT_TAGS = 3;

type BuiltinSeed = Omit<ThemeEntry, 'maker' | 'file' | 'source'>;

const BUILTINS: BuiltinSeed[] = [
  {
    id: 'dark',
    name: 'Dark',
    description: 'The default dark look.',
    tags: ['Dark', 'Minimal'],
    tokens: {
      '--bg': '#0b0d12',
      '--sidebar': '#10131b',
      '--surface': '#171b25',
      '--surface-2': '#1e2330',
      '--surface-3': '#2a3142',
      '--line': '#262c3a',
      '--text': '#e9edf6',
      '--muted': '#8d97ab',
      '--accent': '#6f4bf0',
      '--accent-soft': '#262047',
      '--accent-text': '#b3a5ff',
      '--ok': '#3ddc97',
    },
  },
  {
    id: 'light',
    name: 'Light',
    description: 'Light surfaces with dark text.',
    tags: ['Light', 'Minimal'],
    tokens: {
      '--bg': '#f3f5fa',
      '--sidebar': '#eaeef6',
      '--surface': '#ffffff',
      '--surface-2': '#f1f4fa',
      '--surface-3': '#e0e5f0',
      '--line': '#778297',
      '--text': '#141824',
      '--muted': '#556074',
      '--accent': '#5b3bd6',
      '--accent-soft': '#ebe5ff',
      '--accent-text': '#4f30c7',
      '--ok': '#0f7045',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'Calm dark blue for late-night work.',
    tags: ['Dark', 'Calm'],
    tokens: {
      '--bg': '#0b1020',
      '--sidebar': '#0e1528',
      '--surface': '#131c33',
      '--surface-2': '#1a2542',
      '--surface-3': '#233254',
      '--line': '#2a3a5c',
      '--text': '#e8eefc',
      '--muted': '#9aa9c8',
      '--accent': '#3d6fe0',
      '--accent-soft': '#162447',
      '--accent-text': '#9dbcff',
      '--ok': '#4fd8a8',
    },
  },
  {
    id: 'graphite',
    name: 'Graphite',
    description: 'Neutral dark grey without distracting colours.',
    tags: ['Dark', 'Minimal'],
    tokens: {
      '--bg': '#101113',
      '--sidebar': '#15171a',
      '--surface': '#1c1f24',
      '--surface-2': '#24282e',
      '--surface-3': '#30353d',
      '--line': '#333a44',
      '--text': '#eceef2',
      '--muted': '#a1a8b3',
      '--accent': '#2e6fd0',
      '--accent-soft': '#1d2a42',
      '--accent-text': '#a8c3ff',
      '--ok': '#4bd6a3',
    },
  },
  {
    id: 'forest',
    name: 'Forest',
    description: 'Calm deep green with soft green accents.',
    tags: ['Dark', 'Calm'],
    tokens: {
      '--bg': '#0a120e',
      '--sidebar': '#0d1712',
      '--surface': '#122019',
      '--surface-2': '#182a21',
      '--surface-3': '#21392d',
      '--line': '#274034',
      '--text': '#e6f2ea',
      '--muted': '#99b3a3',
      '--accent': '#2e9e6b',
      '--accent-soft': '#123023',
      '--accent-text': '#8bdcb4',
      '--ok': '#57d89b',
    },
  },
  {
    id: 'amber',
    name: 'Amber',
    description: 'Warm amber on a dark brown base.',
    tags: ['Dark', 'Colourful'],
    tokens: {
      '--bg': '#171008',
      '--sidebar': '#1e150b',
      '--surface': '#271c10',
      '--surface-2': '#332517',
      '--surface-3': '#443220',
      '--line': '#513c25',
      '--text': '#f7ebd9',
      '--muted': '#c4ad90',
      '--accent': '#b35c1e',
      '--accent-soft': '#3a2412',
      '--accent-text': '#ffc58f',
      '--ok': '#8fd18a',
    },
  },
  {
    id: 'ember',
    name: 'Ember',
    description: 'Deep red embers for late sessions.',
    tags: ['Dark', 'Colourful'],
    tokens: {
      '--bg': '#160c10',
      '--sidebar': '#1d1016',
      '--surface': '#27151d',
      '--surface-2': '#331b25',
      '--surface-3': '#442532',
      '--line': '#57313f',
      '--text': '#f8e8ec',
      '--muted': '#c9a6b0',
      '--accent': '#c4405a',
      '--accent-soft': '#3d1b27',
      '--accent-text': '#ffb1be',
      '--ok': '#75d6a4',
    },
  },
  {
    id: 'lagoon',
    name: 'Lagoon',
    description: 'Teal water with bright cyan accents.',
    tags: ['Dark', 'Colourful'],
    tokens: {
      '--bg': '#071417',
      '--sidebar': '#0a1b1f',
      '--surface': '#0e252a',
      '--surface-2': '#143238',
      '--surface-3': '#1c454d',
      '--line': '#23515a',
      '--text': '#e4f6f7',
      '--muted': '#8fb8bd',
      '--accent': '#0891a8',
      '--accent-soft': '#0d3038',
      '--accent-text': '#7de4f2',
      '--ok': '#5ad9b0',
    },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    description: 'Violet and green light over a dark sky.',
    tags: ['Dark', 'Colourful'],
    tokens: {
      '--bg': '#0e0b1a',
      '--sidebar': '#131024',
      '--surface': '#1a1630',
      '--surface-2': '#231d40',
      '--surface-3': '#302856',
      '--line': '#40366b',
      '--text': '#eeeafc',
      '--muted': '#b1a8cf',
      '--accent': '#7b5cff',
      '--accent-soft': '#2a2352',
      '--accent-text': '#c3b5ff',
      '--ok': '#52e0b3',
    },
  },
  {
    id: 'rosewood',
    name: 'Rosewood',
    description: 'Soft rose and wood tones on a dark base.',
    tags: ['Dark', 'Calm'],
    tokens: {
      '--bg': '#160d13',
      '--sidebar': '#1d1119',
      '--surface': '#281722',
      '--surface-2': '#351f2d',
      '--surface-3': '#472b3d',
      '--line': '#5b394c',
      '--text': '#f8eaf0',
      '--muted': '#cba7b7',
      '--accent': '#b4537c',
      '--accent-soft': '#3c1d2e',
      '--accent-text': '#ffb3d0',
      '--ok': '#7bd4a9',
    },
  },
  {
    id: 'paper',
    name: 'Paper',
    description: 'Warm paper white for daylight work.',
    tags: ['Light', 'Calm'],
    tokens: {
      '--bg': '#f6f1e7',
      '--sidebar': '#efe7d9',
      '--surface': '#fffdf8',
      '--surface-2': '#f5efe3',
      '--surface-3': '#e7dece',
      '--line': '#7d6e5c',
      '--text': '#231c14',
      '--muted': '#6b5d4d',
      '--accent': '#9a4b1f',
      '--accent-soft': '#f3e1d2',
      '--accent-text': '#7f3a15',
      '--ok': '#256b45',
    },
  },
  {
    id: 'sky',
    name: 'Sky',
    description: 'Bright sky blue with cool grey text.',
    tags: ['Light', 'Colourful'],
    tokens: {
      '--bg': '#eef4fa',
      '--sidebar': '#e4edf7',
      '--surface': '#ffffff',
      '--surface-2': '#edf3fa',
      '--surface-3': '#d8e4f2',
      '--line': '#687c96',
      '--text': '#142033',
      '--muted': '#4f6077',
      '--accent': '#1d63b8',
      '--accent-soft': '#dfeafb',
      '--accent-text': '#16539f',
      '--ok': '#0e6b4e',
    },
  },
];

/** Built-in themes ship as real .sbtheme files until community themes are approved. */
const BUILTIN_THEMES: ThemeEntry[] = BUILTINS.map((seed) => ({
  ...seed,
  maker: 'Sidetone',
  file: `/themes/${seed.id}.sbtheme`,
  source: 'builtin',
}));

/**
 * The gallery list. Add an approved community theme by appending an entry here
 * (with its preview tokens) and placing its `.sbtheme` file in
 * `public/themes/<id>.sbtheme`.
 */
export const THEMES: readonly ThemeEntry[] = [...BUILTIN_THEMES];
