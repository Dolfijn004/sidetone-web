/**
 * Client-side checks for an uploaded .sbtheme file. The rules follow the
 * Sidetone importer (src/shared/theme-format.ts): format, version, required
 * core colour tokens, valid colour values and no font or unknown tokens.
 */

export const THEME_FORMAT = 'sidetone-theme';
export const MAX_THEME_FILE_BYTES = 64 * 1024;
export const MAX_NAME_LENGTH = 60;
export const MAX_DESCRIPTION_LENGTH = 200;

export const CORE_COLOR_TOKENS = [
  '--bg',
  '--sidebar',
  '--surface',
  '--surface-2',
  '--surface-3',
  '--text',
  '--muted',
  '--line',
  '--accent',
  '--accent-soft',
  '--accent-text',
  '--danger',
  '--danger-soft',
  '--ok',
  '--ok-soft',
  '--warn',
] as const;

const ALLOWED_TOP_FIELDS = new Set([
  'format',
  'version',
  'name',
  'description',
  'base',
  'accentFrom',
  'tokens',
  'css',
  'id',
  'snippets',
]);

const HEX_RE = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_RE = /^rgb\(\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*\)$/;
const RGBA_RE =
  /^rgba\(\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*,\s*(0(?:\.\d+)?|\.\d+|1(?:\.0+)?)\s*\)$/;

export type ThemeDocument = {
  format: typeof THEME_FORMAT;
  version: 1 | 2;
  name: string;
  description?: string;
  base: 'dark' | 'light';
  tokens: Record<string, string>;
};

export type ThemeFileResult =
  | { ok: true; document: ThemeDocument }
  | { ok: false; errors: string[] };

function isColour(value: string): boolean {
  const trimmed = value.trim();
  if (HEX_RE.test(trimmed)) return true;
  const rgb = RGB_RE.exec(trimmed);
  if (rgb) return [rgb[1], rgb[2], rgb[3]].every((part) => Number(part) <= 255);
  const rgba = RGBA_RE.exec(trimmed);
  if (rgba) return [rgba[1], rgba[2], rgba[3]].every((part) => Number(part) <= 255);
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseThemeFile(text: string, byteLength = new TextEncoder().encode(text).byteLength): ThemeFileResult {
  const errors: string[] = [];
  if (byteLength > MAX_THEME_FILE_BYTES) {
    return { ok: false, errors: ['The file is larger than 64 KB. Sidetone theme files must stay under 64 KB.'] };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['The file is not valid JSON. Check for a missing quote, comma or bracket.'] };
  }
  if (!isPlainObject(raw)) {
    return { ok: false, errors: ['The file must hold one JSON object with the theme fields.'] };
  }

  if (raw.format !== THEME_FORMAT) {
    errors.push(
      raw.format === undefined
        ? 'The file is missing "format". It must be "sidetone-theme".'
        : `"format" must be "sidetone-theme", not ${JSON.stringify(raw.format)}.`,
    );
  }

  const version = raw.version;
  if (version !== 1 && version !== 2) {
    errors.push(
      version === undefined
        ? 'The file is missing "version". Use 2 for a new theme.'
        : `"version" must be 1 or 2, not ${JSON.stringify(version)}.`,
    );
  }

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_TOP_FIELDS.has(key)) {
      errors.push(`Unknown field "${key}". Allowed fields: ${[...ALLOWED_TOP_FIELDS].join(', ')}.`);
    }
  }

  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    errors.push('The theme needs a "name". It must be text and not empty.');
  } else if (raw.name.trim().length > MAX_NAME_LENGTH) {
    errors.push(`The theme name is ${raw.name.trim().length} characters; the maximum is ${MAX_NAME_LENGTH}.`);
  } else if (/[\u0000-\u001f\u007f]/.test(raw.name)) {
    errors.push('The theme name must be a single line of plain text.');
  }

  if (raw.description !== undefined) {
    if (typeof raw.description !== 'string') {
      errors.push('"description" must be text.');
    } else if (/\r|\n/.test(raw.description)) {
      errors.push('"description" must be a single line of plain text.');
    } else if (raw.description.trim().length > MAX_DESCRIPTION_LENGTH) {
      errors.push(`"description" is too long. The maximum is ${MAX_DESCRIPTION_LENGTH} characters.`);
    }
  }

  if (raw.base !== 'dark' && raw.base !== 'light') {
    errors.push(
      raw.base === undefined
        ? 'The file is missing "base". Use "dark" or "light".'
        : `"base" must be "dark" or "light", not ${JSON.stringify(raw.base)}.`,
    );
  }

  if (raw.css !== undefined) {
    if (version === 1) {
      errors.push('"css" is only allowed in version 2 theme files.');
    } else if (typeof raw.css !== 'string') {
      errors.push('"css" must be text.');
    }
  }

  const tokens: Record<string, string> = {};
  if (!isPlainObject(raw.tokens)) {
    errors.push('The file is missing the colour object "tokens".');
  } else {
    for (const [token, value] of Object.entries(raw.tokens)) {
      if (token.startsWith('--font-')) {
        errors.push(`Token "${token}" sets a font. Theme files hold colours only; fonts come from the base theme.`);
        continue;
      }
      if (!token.startsWith('--')) {
        errors.push(`Unknown token "${token}". Use Sidetone colour tokens such as "--bg" and "--accent".`);
        continue;
      }
      if (typeof value !== 'string' || !isColour(value)) {
        errors.push(
          `Token "${token}" has an invalid colour value ${JSON.stringify(value)}. Use #rrggbb, #rrggbbaa, rgb(r, g, b) or rgba(r, g, b, a).`,
        );
        continue;
      }
      tokens[token] = value.trim().toLowerCase();
    }
    const missing = CORE_COLOR_TOKENS.filter((token) => !(token in (raw.tokens as Record<string, unknown>)));
    if (missing.length) {
      errors.push(
        `The theme is missing required colour token${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}. All 16 core tokens are required.`,
      );
    }
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    document: {
      format: THEME_FORMAT,
      version: version as 1 | 2,
      name: (raw.name as string).trim(),
      ...(raw.description ? { description: (raw.description as string).trim() } : {}),
      base: raw.base as 'dark' | 'light',
      tokens,
    },
  };
}
