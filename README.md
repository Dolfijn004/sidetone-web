# sidetone-web

Website for Sidetone: the community theme gallery, the theme submission page
and the docs pages.

## Run it

```bash
npm install
npm run dev       # local dev server at http://localhost:5173
npm run build     # type check and static build into dist/
npm run preview   # serve the built site locally
npm test          # automated tests for theme files, docs and form validation
```

The site is a static React and Vite build. It deploys on Vercel as-is:
`vercel.json` sends page routes to `index.html`, and real files in `dist/` are
served directly.

## Pages

- `/` gallery: browse and download themes, search and filter by tag.
- `/submit` submit form: checks a `.sbtheme` file in the browser, then calls the submit stub and shows the thanks state. Nothing is sent yet.
- `/docs` and `/docs/<slug>`: docs built from the Markdown files in `content/`.
- `*`: a 404 page with a link back to the gallery.

The top bar and site icons use the official Sidetone logo from
`Dolfijn004/Sidetone` (`build/icon.png`), copied unchanged to
`public/brand/sidetone-logo.png`.

## How theme data works

All gallery themes live in one typed file, `src/data/themes.ts`.

- Each entry has `id`, `name`, `maker`, `description`, `tags`, `file`,
  `source` and preview `tokens`.
- The `file` path points at a real `.sbtheme` file in `public/themes/`.
  The Download button serves that file.
- To add an approved community theme, put its file in
  `public/themes/<id>.sbtheme` and append an entry to `THEMES` in
  `src/data/themes.ts` with its `tokens` colours for the preview. No other
  file needs to change.

**Note:** the gallery starts with the twelve built-in Sidetone themes. They
are generated as real version 2 `.sbtheme` files (all 71 colour tokens) from
`src/shared/themes.ts` in `Dolfijn004/Sidetone`. There are no approved
community themes yet.

The generated files and preview tokens come from the Sidetone source copy:

```bash
npm run sync-upstream      # refresh content/ from Dolfijn004/Sidetone
npm run generate:themes    # rebuild public/themes/*.sbtheme from content/sidetone/themes.ts
npm run generate:docs      # rebuild src/generated/docs.json from content/
```

`npm run build` regenerates the docs and copies `content/AGENTS.md` to
`public/AGENTS.md` first, so the docs always match the files in `content/`.

## Docs content

- `content/THEMING.md` is copied from `Dolfijn004/Sidetone` (`THEMING.md`).
- `content/AGENTS.md` is the guide for AI agents. The Sidetone repository does
  not have an `AGENTS.md` yet (checked on `main`, all branches and pull
  requests on 29 December 2026; the branch `agents-md-for-theme-makers` did
  not exist), so this copy lives here until one is added upstream.
  `npm run sync-upstream` will replace it when upstream has one.
- `scripts/generate-docs.mjs` splits the files on `##` headings into pages,
  groups them under "Getting started", "Theme format" and "Sharing", and
  builds the sidebar tree from the headings.
- `src/lib/markdown.ts` renders the Markdown. It escapes raw HTML, keeps
  pipes inside code spans in table cells, and renders body `###` headings as
  `h2` so each page has a clean heading order under its `h1`.

## Submission is a stub

There is no upload endpoint, storage, database or secret yet.
`src/lib/submitTheme.ts` holds the typed `submitTheme` function. Its current
body is a stub with a `TODO`: it logs the theme to the browser console only
and stores nothing. The form validates the file and shows the thanks state,
but nothing is sent. Replace the stub body with a real request when the
upload endpoint exists. Do not write uploads into `public/`.

The browser checks the structure and colour rules the Sidetone importer
enforces: JSON, `format: "sidetone-theme"`, version 1 or 2, the 16 required
core colour tokens, only the 71 known colour tokens, valid colour values,
plain-text name and description, and the shapes of `accentFrom`, `id` and
`snippets` (including unique plain-text snippet names, up to 20 snippets).
Font tokens and unknown fields are refused, and the file must stay under
64 KB. Only files ending in `.sbtheme` are accepted. The CSS text inside
`css` or `snippets` and the element ids of snippets are checked by Sidetone
itself when the theme is imported.

## Tests

`npm test` runs Node's built-in test runner with `tsx` (no extra dependency):

- `tests/theme-files.test.ts`: the 12 built-in `.sbtheme` files are valid
  version 2 files with all 71 tokens and match `src/data/themes.ts` and
  `content/sidetone/themes.ts`; validator rules match the importer.
- `tests/docs.test.ts`: docs generation makes 22 pages in 3 groups; tables
  keep every cell; raw HTML is escaped; headings are in order with unique
  ids; docs links are valid.
- `tests/submit-validation.test.ts`: form field errors, the `.sbtheme`
  extension check and the 64 KB limit. The 3-tag limit is enforced in
  `SubmitPage.tsx` and was checked in the browser.
