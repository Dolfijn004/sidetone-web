/**
 * Client-side checks for an uploaded .sbtheme file. The rules follow the
 * Sidetone importer (src/shared/theme-format.ts in Dolfijn004/Sidetone):
 * format, version, allowed top fields, plain-text name and description,
 * required core colour tokens, known colour tokens, valid colour values,
 * accentFrom, id and snippets. CSS text itself is checked by Sidetone.
 */

export const THEME_FORMAT = 'sidetone-theme';
export const THEME_FILE_EXTENSION = '.sbtheme';
export const MAX_THEME_FILE_BYTES = 64 * 1024;
export const MAX_NAME_LENGTH = 60;
export const MAX_DESCRIPTION_LENGTH = 200;
export const MAX_THEME_ID_LENGTH = 64;
export const MAX_SNIPPETS = 20;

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

/** All 71 colour tokens the Sidetone importer accepts. */
export const ALLOWED_COLOR_TOKENS = [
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
  '--deck-nav',
  '--deck-folder',
  '--deck-play',
  '--deck-mat',
  '--deck-board',
  '--deck-board-top',
  '--deck-key',
  '--deck-key-top',
  '--deck-panel',
  '--deck-panel-edge',
  '--deck-rim',
  '--deck-hairline',
  '--deck-ink',
  '--deck-ink-soft',
  '--deck-on-folder',
  '--deck-hint',
  '--deck-focus',
  '--deck-danger',
  '--deck-menu-hover',
  '--surface-raised',
  '--surface-hover',
  '--surface-emoji',
  '--surface-keycap',
  '--surface-pad-end',
  '--surface-meter',
  '--surface-window',
  '--text-soft',
  '--text-dim',
  '--text-faint',
  '--text-quiet',
  '--text-bright',
  '--text-icon',
  '--on-accent',
  '--shadow-tint',
  '--icon-hover',
  '--accent-hover',
  '--accent-text-bright',
  '--focus-ring',
  '--danger-strong',
  '--danger-text',
  '--danger-text-muted',
  '--danger-text-soft',
  '--danger-text-bright',
  '--danger-text-light',
  '--warn-text',
  '--warn-text-soft',
  '--favorite',
  '--favorite-glow',
  '--scrollbar-thumb',
  '--scrollbar-thumb-hover',
  '--cover-fade',
  '--cover-art-bg',
  '--drop-backdrop',
  '--dialog-backdrop',
  '--ambient-glow',
] as const;

export const BUILTIN_THEME_IDS = [
  'dark',
  'light',
  'midnight',
  'graphite',
  'forest',
  'amber',
  'ember',
  'lagoon',
  'aurora',
  'rosewood',
  'paper',
  'sky',
] as const;

const ALLOWED_COLOR_TOKEN_SET = new Set<string>(ALLOWED_COLOR_TOKENS);
const BUILTIN_THEME_ID_SET = new Set<string>(BUILTIN_THEME_IDS);
const ALLOWED_TOP_FIELDS = new Set(['format', 'version', 'name', 'description', 'base', 'accentFrom', 'tokens']);
const ALLOWED_PORTABLE_FIELDS = new Set([...ALLOWED_TOP_FIELDS, 'css', 'id', 'snippets']);
const ALLOWED_SNIPPET_FIELDS = new Set(['name', 'css', 'enabled', 'element']);
const USER_THEME_ID_RE = /^user-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MARKUP_RE = /[<>{}`\\]/;
const URL_LIKE_TEXT_RE =
  /(?:https?|ftp|data|javascript|file|vbscript):|\burl\s*\(|(?:^|[\s(])(?:www\.|\/\/)|\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|dev|app|edu|gov|info|biz|me|co|uk|de|nl|be|fr)\b/i;

const HEX_RE = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_RE = /^rgb\(\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*\)$/;
const RGBA_RE =
  /^rgba\(\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*,\s*(0(?:\.\d+)?|\.\d+|1(?:\.0+)?)\s*\)$/;

export type ThemeAccentSource = {
  themeId: string;
  accent: string;
};

export type ThemeDocument = {
  format: typeof THEME_FORMAT;
  version: 1 | 2;
  name: string;
  description?: string;
  base: 'dark' | 'light';
  accentFrom?: ThemeAccentSource;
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
  if (rgba) {
    if (![rgba[1], rgba[2], rgba[3]].every((part) => Number(part) <= 255)) return false;
    const alpha = Number(rgba[4]);
    return Number.isFinite(alpha) && alpha >= 0 && alpha <= 1;
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isThemeId(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false;
  if (BUILTIN_THEME_ID_SET.has(value)) return true;
  return value.length <= MAX_THEME_ID_LENGTH && USER_THEME_ID_RE.test(value);
}

/** True when the text is one line of plain text without markup or URLs. */
export function isPlainText(value: string): boolean {
  return !/[\u0000-\u001f\u007f]/.test(value) && !MARKUP_RE.test(value) && !URL_LIKE_TEXT_RE.test(value);
}

function pushPlainTextError(errors: string[], field: 'name' | 'description', value: unknown): void {
  if (typeof value !== 'string') {
    errors.push(`"${field}" must be text.`);
  } else if (/[\u0000-\u001f\u007f]/.test(value)) {
    errors.push(`"${field}" must be a single line of plain text.`);
  } else if (MARKUP_RE.test(value) || URL_LIKE_TEXT_RE.test(value)) {
    errors.push(`"${field}" must be plain text without markup, scripts or URLs.`);
  }
}

export function parseThemeFile(
  text: string,
  byteLength = new TextEncoder().encode(text).byteLength,
): ThemeFileResult {
  const errors: string[] = [];
  if (byteLength > MAX_THEME_FILE_BYTES) {
    return { ok: false, errors: ['The file is larger than 64 KB. Sidetone theme files must stay under 64 KB.'] };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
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
  const allowPortableFields = version === 2;
  const allowedFields = allowPortableFields ? ALLOWED_PORTABLE_FIELDS : ALLOWED_TOP_FIELDS;

  for (const key of Object.keys(raw)) {
    if (!allowedFields.has(key)) {
      errors.push(
        `Unknown field "${key}" for a version ${typeof version === 'number' ? version : '1 or 2'} file. Allowed fields: ${[...allowedFields].join(', ')}.`,
      );
    }
  }

  let name = '';
  if (raw.name === undefined || (typeof raw.name === 'string' && !raw.name.trim())) {
    errors.push('The theme needs a "name". It must be text and not empty.');
  } else {
    pushPlainTextError(errors, 'name', raw.name);
    if (typeof raw.name === 'string') {
      name = raw.name.trim();
      if (name.length > MAX_NAME_LENGTH) {
        errors.push(`The theme name is ${name.length} characters; the maximum is ${MAX_NAME_LENGTH}.`);
      }
    }
  }

  let description = '';
  if (raw.description !== undefined) {
    pushPlainTextError(errors, 'description', raw.description);
    if (typeof raw.description === 'string') {
      description = raw.description.trim();
      if (description.length > MAX_DESCRIPTION_LENGTH) {
        errors.push(`"description" is too long. The maximum is ${MAX_DESCRIPTION_LENGTH} characters.`);
      }
    }
  }

  if (raw.base !== 'dark' && raw.base !== 'light') {
    errors.push(
      raw.base === undefined
        ? 'The file is missing "base". Use "dark" or "light".'
        : `"base" must be "dark" or "light", not ${JSON.stringify(raw.base)}.`,
    );
  }

  let accentFrom: ThemeAccentSource | undefined;
  if (raw.accentFrom !== undefined) {
    if (!isPlainObject(raw.accentFrom)) {
      errors.push('"accentFrom" must be an object with "themeId" and "accent".');
    } else {
      for (const key of Object.keys(raw.accentFrom)) {
        if (key !== 'themeId' && key !== 'accent') {
          errors.push(`Unknown field "accentFrom.${key}". Allowed fields: themeId, accent.`);
        }
      }
      const sourceId = raw.accentFrom.themeId;
      const sourceAccent = raw.accentFrom.accent;
      if (!isThemeId(sourceId)) {
        errors.push('"accentFrom.themeId" must be a built-in theme id or a user-... theme id.');
      }
      if (typeof sourceAccent !== 'string' || !isColour(sourceAccent)) {
        errors.push('"accentFrom.accent" must be a valid colour.');
      } else if (isThemeId(sourceId)) {
        accentFrom = { themeId: sourceId, accent: sourceAccent.trim().toLowerCase() };
      }
    }
  }

  if (raw.css !== undefined) {
    if (version === 1) {
      errors.push('"css" is only allowed in version 2 theme files.');
    } else if (typeof raw.css !== 'string') {
      errors.push('"css" must be text.');
    }
  }

  if (raw.id !== undefined) {
    if (version === 1) {
      errors.push('"id" is only allowed in version 2 theme files.');
    } else if (!isThemeId(raw.id)) {
      errors.push('"id" must be a built-in theme id or a user-... theme id.');
    }
  }

  if (raw.snippets !== undefined) {
    if (version === 1) {
      errors.push('"snippets" is only allowed in version 2 theme files.');
    } else if (!Array.isArray(raw.snippets)) {
      errors.push('"snippets" must be a list of CSS snippets.');
    } else {
      if (raw.snippets.length > MAX_SNIPPETS) {
        errors.push(`The file has too many CSS snippets (${raw.snippets.length}); the maximum is ${MAX_SNIPPETS}.`);
      }
      const seenNames = new Set<string>();
      raw.snippets.forEach((entry, index) => {
        const label = `snippets[${index}]`;
        if (!isPlainObject(entry)) {
          errors.push(`${label} must be an object with a name and CSS.`);
          return;
        }
        for (const key of Object.keys(entry)) {
          if (!ALLOWED_SNIPPET_FIELDS.has(key)) {
            errors.push(`Unknown field "${label}.${key}". Allowed fields: name, css, enabled, element.`);
          }
        }
        if (typeof entry.name !== 'string' || !entry.name.trim()) {
          errors.push(`${label}.name must be text and not empty.`);
        } else if (MARKUP_RE.test(entry.name) || URL_LIKE_TEXT_RE.test(entry.name)) {
          errors.push(`${label}.name must be plain text without markup, scripts or URLs.`);
        } else {
          const key = entry.name.trim().toLowerCase();
          if (seenNames.has(key)) {
            errors.push(`More than one CSS snippet is named "${entry.name.trim()}".`);
          }
          seenNames.add(key);
        }
        if (typeof entry.css !== 'string') {
          errors.push(`${label}.css must be text.`);
        }
        if (entry.enabled !== undefined && typeof entry.enabled !== 'boolean') {
          errors.push(`${label}.enabled must be true or false.`);
        }
        if (entry.element !== undefined && typeof entry.element !== 'string') {
          errors.push(`${label}.element must be text.`);
        }
      });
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
      if (!ALLOWED_COLOR_TOKEN_SET.has(token)) {
        errors.push(`Unknown token "${token}". Use the 71 Sidetone colour tokens, such as "--bg" and "--accent".`);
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
      name,
      ...(description ? { description } : {}),
      base: raw.base as 'dark' | 'light',
      ...(accentFrom ? { accentFrom } : {}),
      tokens,
    },
  };
}
