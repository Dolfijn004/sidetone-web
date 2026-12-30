# Theme format

<!-- lede: The fields of a .sbtheme file, the two format versions, the limits and a complete example you can copy. -->

## One JSON file

A theme is one UTF-8 JSON object saved as `<name>.sbtheme`. The file must be at most **64 KB** (65,536 bytes). It must be valid JSON with one object at the top level.

Versions 1 and 2 are both accepted. Version 1 holds the fields every theme needs. Version 2 is the current format and can also carry `css`, `id` and `snippets`. A new theme should use version 2.

## Fields

| Field | Required | Value |
| --- | --- | --- |
| `format` | Yes | The string `sidetone-theme`. |
| `version` | Yes | `1` or `2`. Use `2` for a new theme. |
| `name` | Yes | Plain single-line text, 1 to 60 characters after trimming. No markup, links or control characters. |
| `description` | No | Plain single-line text, at most 200 characters. Same plain-text rule. |
| `base` | Yes | `dark` or `light`. Supplies every token you leave out and sets the app's light or dark mode. |
| `accentFrom` | No | Written by the accent picker on a copy: `{ "themeId": "<built-in id>", "accent": "<colour>" }`. Leave it out on a hand-made theme. |
| `tokens` | Yes | An object with colour token names and values. See [Colour tokens](/docs/colour-tokens). |
| `css` | No | Version 2 only. Colour-only CSS for the theme, written as `:root { --accent: #3d6fe0; }` blocks. See [Styles and snippets](/docs/styles-and-snippets). |
| `id` | No | Version 2 only. The source theme id: a built-in id or a `user-...` id of at most 64 characters. Leave it out of new hand-made themes; Sidetone creates a `user-` id on import. |
| `snippets` | No | Version 2 only. Up to 20 CSS snippets, each `{ "name", "css", "enabled" }`. See [Styles and snippets](/docs/styles-and-snippets). |

Unknown top-level fields are rejected. `css`, `id` and `snippets` are rejected in a version 1 file.

## Built-in theme ids

`accentFrom.themeId` must be one of the twelve built-in ids below or a valid `user-...` id. Built-in ids are reserved and read-only.

| Id | Name | Base |
| --- | --- | --- |
| `dark` | Dark | dark |
| `light` | Light | light |
| `midnight` | Midnight | dark |
| `graphite` | Graphite | dark |
| `forest` | Forest | dark |
| `amber` | Amber | dark |
| `ember` | Ember | dark |
| `lagoon` | Lagoon | dark |
| `aurora` | Aurora | dark |
| `rosewood` | Rosewood | dark |
| `paper` | Paper | light |
| `sky` | Sky | light |

## Tokens and colour values

`tokens` may hold only the 71 colour tokens. The 16 core tokens are required. The other 55 inherit from `base` when you leave them out, but a complete theme sets all 71.

Each token value must be one of these forms:

- `#rrggbb` or `#rrggbbaa` (six or eight hexadecimal digits).
- `rgb(r, g, b)` with whole numbers from 0 to 255.
- `rgba(r, g, b, a)` with whole numbers from 0 to 255 and alpha from 0 to 1.

Named colours, `hsl()`, `var()`, `url()`, CSS blocks and scripts are rejected in tokens. Sidetone normalises values when it stores them: hex becomes lowercase, and spacing in `rgb()` and `rgba()` becomes standard. Unknown token names and font tokens are rejected with a clear error.

## Fonts

A theme file holds colours only. Sidetone's base themes set `--font-ui` for interface text, `--font-mono` for fixed-width text and code, and `--font-emoji` for emoji. A `.sbtheme` file that sets any of these is rejected.

Choose `base` to pick the font set. If you need to adjust text size or spacing, use a snippet property such as `font-size`, `font-weight` or `line-height`. The font family cannot be changed from a theme.

## Limits

- Theme file: at most **64 KB** (65,536 bytes).
- Name: 1 to 60 characters. Description: at most 200 characters. Both are plain single-line text.
- Tokens: 16 required core tokens; 71 known colour tokens in total.
- Snippets: at most 20 per theme, at most 64 KB each. The `css` field may be at most 64 KB.
- Sidetone library: at most 200 custom themes and 5 MB in total for stored themes, backups and snippets.
- A complete version 2 file with snippets may be up to 8,740,864 bytes (about 8.3 MiB) when Sidetone imports it. The submit form on this site accepts at most **64 KB**, so keep snippets small or leave them out when you submit a theme here.

## Complete example

This version 2 file has the 16 required core tokens and no CSS. Replace the name, description and colours with your own.

```json
{
  "format": "sidetone-theme",
  "version": 2,
  "name": "Harbor",
  "description": "Calm blue for evening work.",
  "base": "dark",
  "tokens": {
    "--bg": "#0b1020",
    "--sidebar": "#0e1528",
    "--surface": "#131c33",
    "--surface-2": "#1a2542",
    "--surface-3": "#233254",
    "--text": "#e8eefc",
    "--muted": "#9aa9c8",
    "--line": "#2a3a5c",
    "--accent": "#3d6fe0",
    "--accent-soft": "#162447",
    "--accent-text": "#9dbcff",
    "--danger": "#ff7b8f",
    "--danger-soft": "#351924",
    "--ok": "#4fd8a8",
    "--ok-soft": "#0f2a28",
    "--warn": "#ffd166"
  }
}
```

Save this as `harbor.sbtheme` and import it into Sidetone. The other 55 tokens come from the dark base theme until you set them.

## Older version 1 files

Sidetone still imports version 1 `.sbtheme` files. A version 1 file accepts only `format`, `version`, `name`, `description`, `base`, `accentFrom` and `tokens`. It does not accept `css`, `id` or `snippets`. Exports from Sidetone always write a complete version 2 file.
