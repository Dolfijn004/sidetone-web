# Contrast and readability

<!-- lede: How to keep text, borders and focus rings easy to see, and which contrast ratios Sidetone checks. -->

## What contrast ratio means

Contrast ratio compares how bright two colours look side by side. It is written as a ratio, for example `4.5:1`. A higher ratio means the colours stand apart more. White text on a black background is high. Grey text on a dark grey card is low.

## The rules

- **Normal text: at least `4.5:1`.**
  - `--text` against `--bg`, `--sidebar` and `--surface`.
  - `--muted` against `--bg` and `--surface`.
  - `--accent-text` against `--surface` and `--bg`.
  - `--on-accent` against `--accent`. For light-base themes, also check `--accent-hover` and `--deck-nav`.
- **Borders and focus: at least `3:1`.**
  - `--focus-ring` and `--deck-focus` against the surfaces where they appear.
  - For a light-base theme, `--line` against the main surfaces.
- **Colour meaning:** keep `--accent` clearly different from `--ok` and `--danger`, so a button does not look like an error.
- **Mood:** keep the same colour language in every token. A calm theme should not have a neon danger colour.

## What Sidetone checks

Sidetone's own tests check every built-in theme:

- Normal text is at least `4.5:1` against its surface.
- `--focus-ring` and `--deck-focus` are at least `3:1` against the surfaces where they are required.
- On light-base themes, `--line` is at least `3:1` against the main surfaces.
- `--on-accent` is at least `4.5:1` against `--accent` on every built-in theme, and against `--accent-hover` and `--deck-nav` on Light and the ten extra built-in themes.

The accent picker applies the same text and focus rules when it makes an accent copy. It chooses white or black for `--on-accent`, whichever contrasts more with the accent (at least `4.5:1` on the accent and its hover colour), and derives the other accent tokens so text stays at least `4.5:1` on the main surfaces. Focus rings stay at least `3:1`.

For a custom theme, Sidetone shows a warning when the effective text colour on `--accent` is below `2:1`. This is a warning only; the colours are still saved. Check the warning and fix the colours if you need to.

## A quick way to check

1. Find the lightest and the darkest surface in your theme.
2. Check `--text` on both, then `--muted`, `--accent-text` and `--line`.
3. Check `--on-accent` on `--accent`, on buttons, and on hovered buttons.
4. Look at dialogs, menus, warnings and the deck page in Sidetone. If a label is hard to find, make the two colours further apart.
5. Check the theme in a portrait and a landscape window, and at a larger text scaling if you use one.
