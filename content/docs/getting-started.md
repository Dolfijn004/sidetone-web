# Getting started

<!-- lede: What a Sidetone theme is, and the short path from an idea to a file you can share. -->

## What is a Sidetone theme?

A Sidetone theme is a file that changes the colours of the Sidetone app. It is one JSON document saved with the `.sbtheme` extension. Sidetone calls the format `sidetone-theme`.

A theme sets **colour tokens**. A token is a named colour that the app uses for one job, such as `--bg` for the background or `--accent` for buttons and highlights. You give each token a colour, and every part of the app that uses that token changes with it.

A theme does not change the layout of the app. Fonts come from the base theme (`dark` or `light`). In version 2 you can also add limited CSS: colour overrides for the theme and small style changes for fixed parts of the interface. See [Theme format](/docs/theme-format) and [Styles and snippets](/docs/styles-and-snippets).

## What you need

- A colour palette for the main surfaces, text, accent and status colours.
- A text editor, or an AI agent that can write JSON. See [Let an AI make your theme](/docs/using-an-ai-agent).
- The Sidetone app to try the theme before you share it.

## Make your first theme

1. Pick a base: `dark` or `light`. The base supplies every token you do not set and sets the app's light or dark mode.
2. Set the 16 required core tokens. Start with `--bg`, `--surface`, `--text`, `--muted`, `--line` and `--accent`, then the rest. The [Colour tokens](/docs/colour-tokens) page explains each one.
3. Save the file as `<name>.sbtheme`. Start from the example on the [Theme format](/docs/theme-format) page.
4. Import it into Sidetone: open the **Themes** panel, choose **Import**, and pick your file. Sidetone checks the file and adds the theme to **Your themes**.
5. Try the theme on the main window and on the deck page, in a portrait and a landscape window. Fix any colour that is hard to read. The [Contrast and readability](/docs/contrast) page has the rules.
6. Happy with it? Export it from Sidetone or keep your file, then [share it](/docs/sharing).

## Import and use a theme

To use a theme from the gallery or from a friend, download its `.sbtheme` file and import it in Sidetone with **Themes → Import**. If a custom theme already has the same name or source id, Sidetone asks whether to replace it or add it as a copy.

The twelve built-in themes stay read-only. You can select them, copy them or edit a copy. Custom themes use ids that start with `user-`.

## Fonts

Fonts are fixed by the base theme. A `.sbtheme` file holds colours only; font tokens such as `--font-ui` are rejected in a theme file. A version 2 snippet can change text size, weight and spacing, but not the font family.
