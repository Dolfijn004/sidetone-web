import type { ThemeBase, ThemePreview } from '../data/themes';

const HEX_PREVIEW_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const COLOR_KEYS = ['background', 'surface', 'text', 'muted', 'border', 'accent'] as const;

const TOKEN_FOR_KEY: Record<(typeof COLOR_KEYS)[number], string> = {
  background: '--bg',
  surface: '--surface',
  text: '--text',
  muted: '--muted',
  border: '--line',
  accent: '--accent',
};

/** The six card preview colours of the built-in Dark and Light base themes. */
export const BASE_PREVIEW_COLORS: Record<ThemeBase, Record<(typeof COLOR_KEYS)[number], string>> = {
  dark: {
    background: '#0b0d12',
    surface: '#171b25',
    text: '#e9edf6',
    muted: '#8d97ab',
    border: '#262c3a',
    accent: '#6f4bf0',
  },
  light: {
    background: '#f3f5fa',
    surface: '#ffffff',
    text: '#141824',
    muted: '#556074',
    border: '#778297',
    accent: '#5b3bd6',
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asBase(value: unknown): ThemeBase {
  return value === 'light' ? 'light' : 'dark';
}

/** Preview colours with every missing or invalid value filled from the base theme. */
export function basePreview(base: ThemeBase = 'dark'): ThemePreview {
  return { base, ...BASE_PREVIEW_COLORS[base] };
}

/**
 * Keep only safe hex preview colours (`#rgb`, `#rrggbb`, `#rrggbbaa`). Any
 * other value or missing field falls back to the base theme colour.
 */
export function normalizeThemePreview(raw: unknown): ThemePreview {
  const data = isRecord(raw) ? raw : {};
  const base = asBase(data.base);
  const fallback = BASE_PREVIEW_COLORS[base];
  const pick = (key: (typeof COLOR_KEYS)[number]): string => {
    const value = data[key];
    return typeof value === 'string' && HEX_PREVIEW_RE.test(value)
      ? value.toLowerCase()
      : fallback[key];
  };
  return {
    base,
    background: pick('background'),
    surface: pick('surface'),
    text: pick('text'),
    muted: pick('muted'),
    border: pick('border'),
    accent: pick('accent'),
  };
}

/**
 * Read the card preview from a stored `.sbtheme` file. A broken file or bad
 * tokens never throw; they fall back to the base theme colours.
 */
export function previewFromThemeFile(text: string): ThemePreview {
  let raw: unknown;
  try {
    raw = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    return basePreview('dark');
  }
  if (!isRecord(raw)) return basePreview('dark');
  const tokens = isRecord(raw.tokens) ? raw.tokens : {};
  const preview: Record<string, unknown> = { base: raw.base };
  for (const key of COLOR_KEYS) {
    preview[key] = tokens[TOKEN_FOR_KEY[key]];
  }
  return normalizeThemePreview(preview);
}
