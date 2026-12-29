# Let an AI make your theme

<!-- lede: How to work with an AI agent to make a Sidetone theme, and what to tell it. -->

## What an AI agent needs to know

You can let an AI agent write a `.sbtheme` file for you. The agent must know the file format and the limits, because Sidetone rejects a file that breaks them. The full rules are on the [Theme format](/docs/theme-format) and [Styles and snippets](/docs/styles-and-snippets) pages. This page is a short brief you can give the agent.

An AI can pick colours and write JSON, but it cannot see the app. You stay responsible for the result: import the file into Sidetone and look at it before you share it.

## A prompt you can copy

Give the agent your idea, the mood and any colours you want. Then add these rules:

```text
Make a Sidetone theme as a .sbtheme file in JSON format.
Use format "sidetone-theme", version 2 and a base of "dark" or "light".
Give it a plain-text name (at most 60 characters) and description (at most 200 characters).
Set all 16 required colour tokens, and use only the 71 allowed colour tokens.
Use #rrggbb, #rrggbbaa, rgb() or rgba() colour values. Never set font tokens.
Keep normal text at 4.5:1 contrast or more against --bg, --sidebar and --surface.
Keep --muted readable, keep --accent clearly different from --ok and --danger, and keep --accent-text clear on --surface and --bg.
Keep the same mood in every colour. A calm theme should not have a neon danger colour.
Return one complete JSON object with no extra fields.
```

## Rules the agent must follow

- The file is one UTF-8 JSON object of at most 64 KB.
- `format` is `sidetone-theme` and `version` is `1` or `2`. Use `2` for a new theme.
- `name` is plain single-line text of 1 to 60 characters. `description` is optional plain single-line text of at most 200 characters. Neither may contain markup, links or control characters.
- `base` is `dark` or `light`. Missing optional tokens come from the base theme.
- `tokens` holds colour tokens only. The 16 core tokens are required. All 71 colour tokens are allowed and font tokens are never allowed.
- Colour values use `#rrggbb`, `#rrggbbaa`, `rgb(r, g, b)` or `rgba(r, g, b, a)`.
- Do not add fields that are not in the format. Leave out `id` and `accentFrom` in a hand-made theme.

## If you want custom CSS

A version 2 file can also carry a `css` string and a `snippets` list. The `css` string takes colour-only `:root { --accent: #3d6fe0; }` blocks for the theme itself. Each snippet is `{ "name", "css", "enabled" }` and may hold `:root` colour blocks and rules for 13 fixed class selectors, using 26 safe properties. No external URLs, `@import`, scripts or layout properties. Only one snippet per theme is active in Sidetone. The [Styles and snippets](/docs/styles-and-snippets) page lists every selector and property.

For most themes, leave `css` and `snippets` out first. Add them only when you need a small change that the colour tokens cannot make.

## Before you send the theme in

1. Save the file as `<name>.sbtheme`.
2. Import it into Sidetone and look at the Themes panel and the deck page.
3. Check the theme in a portrait and a landscape window.
4. Fix any text that is hard to read.
5. Submit it on the Sidetone Themes site. Every theme is checked by hand before it appears in the gallery.
