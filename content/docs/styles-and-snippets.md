# Styles and snippets

<!-- lede: How to add safe CSS to a version 2 theme: a colour-only css field and small snippets for fixed parts of the interface. -->

## Two places for CSS

A version 2 `.sbtheme` file can carry CSS in two places:

- `css` holds colour-only rules for the theme itself. Each rule must be a `:root { --accent: #3d6fe0; }` block that sets one of the 71 colour tokens. `/* comments */` are allowed. A maximum of 64 KB.
- `snippets` is a list of named CSS boxes. A snippet can set colour tokens in a `:root` block and can style 13 fixed parts of the interface with safe properties. A theme can have at most 20 snippets, each at most 64 KB.

Sidetone applies the theme tokens first, then the theme's `css`, then the active snippet. Only one snippet per theme is active at a time. The `enabled` field is the **Use my CSS** state that Sidetone stores for each snippet.

## What a snippet may contain

A snippet is one CSS box with:

- `/* comments */`
- `:root { --accent: #3d6fe0; }` colour blocks that set the 71 colour tokens
- `.<element> { ... }` rules that use one of the 13 selectors below

Sidetone rejects any other selector, a comma list of selectors, a combinator, a nested rule or an extra brace. It also rejects at-rules such as `@import`, `url()`, `content`, `expression()`, `!important`, quotes, backslashes, `//` comments, unknown functions and unknown tokens. Every rule gets a clear English error message when you save it or when Sidetone loads the file.

## The 13 selectors

| Selector | Part of the app it styles |
| --- | --- |
| `.sidebar` | Sidebar |
| `.nav-buttons` | Sidebar buttons |
| `.buttons` | Buttons |
| `.cards` | Cards |
| `.page-headers` | Page headers |
| `.top-bar` | The whole top bar, from the logo to the window buttons |
| `.pads` | Sound pads |
| `.pad-names` | Pad names |
| `.pad-details` | Pad details |
| `.collection-tabs` | Collection tabs |
| `.inputs` | Text fields and dropdowns |
| `.search-bars` | Search bars |
| `.dialogs` | Dialogs and drawers |

A `.top-bar` rule paints the full width of the window bar. The logo, page title and window buttons sit on it and keep their own controls. The CSS changes only the look; dragging the window and clicking the buttons still work.

## Allowed properties

An element rule may use only these 26 properties:

- `background`, `background-color`, `border`, `border-color`, `border-radius`, `border-style`, `border-width`
- `box-shadow`, `color`, `opacity`
- `font-size`, `font-style`, `font-weight`, `letter-spacing`, `line-height`, `text-align`, `text-decoration`, `text-shadow`, `text-transform`
- `margin`, `padding`
- `outline`, `outline-color`, `outline-offset`, `outline-style`, `outline-width`

Every declaration needs a semicolon. Layout properties such as `display`, `position` and `grid` are not allowed.

Colour tokens only work in the colour part of these ten properties: `background`, `background-color`, `border`, `border-color`, `box-shadow`, `color`, `outline`, `outline-color`, `text-decoration` and `text-shadow`. Other safe properties need a normal value.

In safe properties, you may use numbers, lengths, `calc()`, `min()`, `max()`, `clamp()`, gradients and colour functions. Colour values may be a hex colour, a named colour, `rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`, `color-mix()`, `light-dark()`, or `var()` that points at another colour token with an optional colour fallback.

You cannot set `font-family` in a snippet, and font tokens are not allowed.

## Small examples

A theme `css` field with one colour override:

```json
"css": ":root {\n  --accent: #3d6fe0;\n}\n"
```

One snippet that sets a token and styles the buttons:

```json
{
  "snippets": [
    {
      "name": "Soft buttons",
      "css": ":root {\n  --ok: #4fd8a8;\n}\n.buttons {\n  background: #162447;\n  color: var(--text);\n  border: 1px solid var(--line);\n  border-radius: 12px;\n}\n",
      "enabled": true
    }
  ]
}
```

Put the `css` value and the `snippets` list next to `tokens` in a version 2 theme file. Keep snippet names short and unique within the theme; each name is plain single-line text of at most 60 characters.
