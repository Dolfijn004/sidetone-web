# Guide for AI agents

This file is for AI coding agents that help someone build a Sidetone theme.
Read it before you write a theme file. The full reference lives in the
Sidetone repository's `THEMING.md`.

## What a theme is

A Sidetone theme is one JSON document saved with the `.sbtheme` extension.
Sidetone calls the format `sidetone-theme`. Version 1 and version 2 files both
import into Sidetone. Version 2 files can also carry custom CSS.

The top level looks like this:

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

## Rules the importer checks

- `format` must be the string `sidetone-theme`.
- `version` must be `1` or `2`.
- `name` is a non-empty single line of text, at most 60 characters.
- `description` is optional, single line, at most 200 characters.
- `base` must be `dark` or `light`. Missing optional tokens come from the base
  theme, so you do not need to set them, but a complete file sets all 71
  colour tokens.
- `tokens` must hold colour tokens only. Fonts come from the base theme and
  are not allowed in a theme file.
- The 16 core tokens above are required. Use `#rrggbb`, `#rrggbbaa`,
  `rgb(r, g, b)` or `rgba(r, g, b, a)` values.
- A `.sbtheme` file must stay under 64 KB.

## Build a theme that is easy to read

- Pick one base, then choose every colour against it. Do not mix light
  surfaces with dark base text without checking contrast.
- Keep `--text` at 4.5:1 or more against `--bg`, `--sidebar` and `--surface`.
- Keep `--muted` readable against `--bg` and `--surface`. It carries labels.
- Keep `--accent` distinct from `--ok` and `--danger`.
- Check that `--accent-text` reads clearly on `--surface` and `--bg`.
- Keep the same colour language in every token. A calm theme should not have
  a neon danger colour.

## Custom CSS in version 2 files

A portable version 2 `.sbtheme` file may add a `css` string. The CSS is
optional and is checked by Sidetone. Put colour overrides there, not layout
changes. Do not use external URLs, imports or scripts.

## Before you send the theme in

1. Save the file as `<name>.sbtheme`.
2. Import it into Sidetone and look at the Themes panel and the deck page.
3. Check the theme in a portrait and a landscape window.
4. Submit it on the Sidetone Themes site. Every theme is checked by hand
   before it appears in the gallery.
