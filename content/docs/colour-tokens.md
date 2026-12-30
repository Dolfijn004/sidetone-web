# Colour tokens

<!-- lede: The 71 colour tokens a theme can set, grouped so you can find the right one. -->

## How tokens work

A `.sbtheme` file sets colour tokens in its `tokens` object. The **16 core tokens** are required. The other 55 tokens are optional: if you leave one out, the theme uses the value from its `base` theme (`dark` or `light`). A full export from Sidetone sets all 71.

Only these 71 colour tokens are allowed. Font tokens (`--font-ui`, `--font-mono` and `--font-emoji`) belong to the base theme and are never allowed in a theme file. The example values below come from the built-in Dark theme.

## Core colour tokens (required)

| Token | What it colours | Example value |
| --- | --- | --- |
| `--bg` | App background | `#0b0d12` |
| `--sidebar` | Sidebar background | `#10131b` |
| `--surface` | Cards, panels and inputs | `#171b25` |
| `--surface-2` | Raised surface inside cards | `#1e2330` |
| `--surface-3` | Highest surface and dividers | `#2a3142` |
| `--text` | Main text | `#e9edf6` |
| `--muted` | Muted text | `#8d97ab` |
| `--line` | Borders and separators | `#262c3a` |
| `--accent` | Main accent | `#6f4bf0` |
| `--accent-soft` | Soft accent background | `#262047` |
| `--accent-text` | Accent text on dark surfaces | `#b3a5ff` |
| `--danger` | Danger and destructive actions | `#ff6b81` |
| `--danger-soft` | Soft danger background | `#2a1620` |
| `--ok` | OK and success status | `#3ddc97` |
| `--ok-soft` | Soft OK background | `#14281f` |
| `--warn` | Warning status | `#ffc453` |

## Deck colour tokens

These 19 tokens style the on-screen deck page. The real deck drawing keeps its own fixed hardware colours.

| Token | What it colours | Example value |
| --- | --- | --- |
| `--deck-nav` | Deck navigation accent | `#7c5cff` |
| `--deck-folder` | Deck folder accent | `#fbbf24` |
| `--deck-play` | Deck playing accent | `#2ee6a8` |
| `--deck-mat` | Deck mat | `#0a0c11` |
| `--deck-board` | Deck board | `#0b0d12` |
| `--deck-board-top` | Deck board top | `#13161f` |
| `--deck-key` | Deck key base | `#10131a` |
| `--deck-key-top` | Deck key top | `#171b25` |
| `--deck-panel` | Deck panel | `#12151d` |
| `--deck-panel-edge` | Deck panel edge | `#262c3a` |
| `--deck-rim` | Deck rim | `rgba(255, 255, 255, 0.09)` |
| `--deck-hairline` | Deck hairline | `rgba(255, 255, 255, 0.2)` |
| `--deck-ink` | Deck ink | `#ffffff` |
| `--deck-ink-soft` | Soft deck ink | `#e9e4ff` |
| `--deck-on-folder` | Text on a folder key | `#1c1405` |
| `--deck-hint` | Deck hint text | `#7d88a0` |
| `--deck-focus` | Deck focus | `#a78bfa` |
| `--deck-danger` | Deck danger | `#ff9a9a` |
| `--deck-menu-hover` | Deck menu hover | `rgba(111, 75, 240, 0.18)` |

## Surface and field tokens

| Token | What it colours | Example value |
| --- | --- | --- |
| `--surface-raised` | Toast background | `#1c2231` |
| `--surface-hover` | Hovered rows and dialog choices | `#232838` |
| `--surface-emoji` | Emoji picker tile background | `#241b30` |
| `--surface-keycap` | Keyboard shortcut keycap | `#0e1118` |
| `--surface-pad-end` | Lower end of the pad gradient | `#141823` |
| `--surface-meter` | Audio meter track | `#0b0e14` |
| `--surface-window` | Extension panel frame | `#0d0f14` |

## Text and icon tokens

| Token | What it colours | Example value |
| --- | --- | --- |
| `--text-soft` | Body and helper text | `#c2cbdd` |
| `--text-dim` | Hints and secondary labels | `#77839a` |
| `--text-faint` | Status bar, placeholders and small meta text | `#6f7c94` |
| `--text-quiet` | Link meta and quiet status text | `#9aa6bd` |
| `--text-bright` | Keycap labels and bright body text | `#dfe6f5` |
| `--text-icon` | Icon buttons | `#cfd7e8` |
| `--on-accent` | Text and icons on accent; selected ticks | `#ffffff` |
| `--icon-hover` | Icon button hover icon | `#ffffff` |
| `--accent-text-bright` | Active accent text, toast action and inline code | `#d9d0ff` |

## Accent, focus and shadow tokens

| Token | What it colours | Example value |
| --- | --- | --- |
| `--accent-hover` | Primary button hover | `#8060ff` |
| `--focus-ring` | Keyboard focus ring and drop indicator | `#a78bfa` |
| `--shadow-tint` | Black base for shadows and backdrops | `#000000` |

## Danger and warning text tokens

| Token | What it colours | Example value |
| --- | --- | --- |
| `--danger-strong` | Destructive item in a context menu | `#ff9a9a` |
| `--danger-text` | Main danger text | `#ffb3bd` |
| `--danger-text-muted` | Danger status and meta text | `#ffb0b0` |
| `--danger-text-soft` | Danger text in a profile warning | `#ffc0c7` |
| `--danger-text-bright` | Record button and armed danger text | `#ffc0ca` |
| `--danger-text-light` | Extension data question text | `#ffd0d7` |
| `--warn-text` | Warning text and recording label | `#ffd888` |
| `--warn-text-soft` | Warning body text in a profile warning | `#e8d3a4` |

## Favourite, scrollbar and backdrop tokens

| Token | What it colours | Example value |
| --- | --- | --- |
| `--favorite` | Favourite star | `#ffd45e` |
| `--favorite-glow` | Base for favourite border and background mixes | `#ffce4d` |
| `--scrollbar-thumb` | Thin scrollbar thumb | `#333c50` |
| `--scrollbar-thumb-hover` | Thin scrollbar thumb hover | `#46516a` |
| `--cover-fade` | Base for the dark fade on cover cards | `#07090e` |
| `--cover-art-bg` | Cover art backing and image shadow | `#080a10` |
| `--drop-backdrop` | Drag-and-drop overlay | `#080a0f` |
| `--dialog-backdrop` | Modal dialog backdrop | `#05070b` |
| `--ambient-glow` | Ambient glow behind the main view | `rgba(39, 31, 83, 0.3)` |

## Colour values

A token value in a theme file must be one of these forms:

- `#rrggbb` or `#rrggbbaa` (six or eight hexadecimal digits).
- `rgb(r, g, b)` with whole numbers from 0 to 255.
- `rgba(r, g, b, a)` with whole numbers from 0 to 255 and alpha from 0 to 1.

Named colours, `hsl()`, `var()`, `url()` and other functions are rejected in theme tokens. Unknown token names and font tokens are rejected too. Sidetone normalises values when it stores them: hex becomes lowercase, and spacing in `rgb()` and `rgba()` becomes standard.

Sidetone derives some extra values for you. The accent picker can create a copy of your theme with a new accent and keeps the accent text readable. It never writes loose colours into CSS; it only changes tokens.
