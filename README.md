# sidetone-web

Website for Sidetone: the community theme gallery, the theme submission page
and the docs pages.

## Run it

```bash
npm install
npm run dev       # local dev server at http://localhost:5173
npm run build     # type check and static build into dist/
npm run preview   # serve the built site locally
npm test          # automated tests for theme files, docs, form checks and the upload endpoint
```

The site is a static React and Vite build. It deploys on Vercel as-is:
`vercel.json` sends page routes to `index.html`, and real files in `dist/` are
served directly.

## Pages

- `/` gallery: browse and download themes, search and filter by tag.
- `/submit` submit form: checks a `.sbtheme` file in the browser, then posts it to `/api/submit`, which stores it privately in Vercel Blob.
- `/docs` and `/docs/<slug>`: the guide pages written for this site in `content/docs/`.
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

**Note:** the public gallery lists community themes only. It starts empty
because the twelve built-in Sidetone themes already ship inside the app. Their
files are not served from this site; the built-in values stay in
`content/sidetone/themes.ts` as a reference for docs and tests. There are no
approved community themes yet.

The Sidetone source copy and docs data come from these commands:

```bash
npm run sync-upstream      # refresh content/ from Dolfijn004/Sidetone
npm run generate:docs      # rebuild src/generated/docs.json from content/docs/
```

`npm run build` rebuilds `src/generated/docs.json` from `content/docs/` and
copies `content/AGENTS.md` to `public/AGENTS.md` first. It never writes to the
docs Markdown pages.

## Docs content

- The docs are written for this site, not copied from the Sidetone repository.
  The source pages live in `content/docs/*.md`. Each page starts with a `#`
  title and an explicit `<!-- lede: ... -->` summary. The body starts with
  real content, so a lede never repeats the first paragraph and is never cut
  off with an ellipsis.
- `scripts/generate-docs.mjs` reads those pages, groups them under "Getting
  started", "Theme format" and "Sharing", and writes
  `src/generated/docs.json`. It only builds that JSON file and does not
  overwrite the Markdown pages. The generated JSON file is ignored in git and
  rebuilt by `npm run dev` and `npm run build`.
- `content/docs/using-an-ai-agent.md` is the guide page for people who let an AI
  agent make a theme. It is built from `content/AGENTS.md`.
- `content/THEMING.md` is a reference copy from `Dolfijn004/Sidetone`
  (`THEMING.md`). `content/AGENTS.md` is the guide for AI agents, served at
  `/AGENTS.md`. The Sidetone repository does not have an `AGENTS.md` yet
  (checked on `main`, all branches and pull requests on 29 December 2026; the
  branch `agents-md-for-theme-makers` did not exist), so this copy lives here
  until one is added upstream. `npm run sync-upstream` refreshes both reference
  files and leaves `content/docs/` alone.
- `src/lib/markdown.ts` renders the Markdown. It escapes raw HTML, keeps
  pipes inside code spans in table cells, and renders body `###` headings as
  `h2` so each page has a clean heading order under its `h1`.

## Theme submissions

`/submit` sends the form and the `.sbtheme` file to the serverless function
`api/submit.ts` on Vercel. The function lives in the root `api/` folder and
uses the `@vercel/blob` SDK. The form shows the thanks state only after the
server answers `{ "ok": true }`.

How the endpoint works:

- Only `POST` is accepted. Other methods get `405` with `Allow: POST`.
- The request must be `multipart/form-data`. Other types get `415`.
- The body is capped at 128 KB before it is parsed and while it is read
  (`413`). The file itself must stay under 64 KB (`413`).
- The file must end in `.sbtheme` (`415`). It is checked with the same rules
  as the browser: valid JSON, `format: "sidetone-theme"`, version 1 or 2,
  the 16 required core tokens, only the 71 known colour tokens, valid
  colour values, plain-text name and description, and the shapes of
  `accentFrom`, `id` and `snippets` (`400`).
- The form fields get the same checks as the browser: theme name and maker
  are required plain text of at most 60 characters, the description is plain
  text of at most 200 characters, and tags must come from the allowed list
  with at most 3 tags (`400`).
- A valid submission is stored privately in Vercel Blob under
  `submissions/<random-id>/theme.sbtheme` and
  `submissions/<random-id>/meta.json`. The id is 32 random hex characters,
  never the theme name. `meta.json` holds the fields, the upload time and
  `"status": "pending"`. Every blob uses `access: 'private'` and
  `addRandomSuffix: false`. There is no upload list or read endpoint.
- Approved themes still go into the gallery by hand through
  `src/data/themes.ts`.
- If the store fails, the endpoint returns `502` with a generic message. If
  `BLOB_READ_WRITE_TOKEN` is missing, a valid submission gets `503` and
  nothing is stored.

Environment variables:

- `BLOB_READ_WRITE_TOKEN`: the Vercel Blob read/write token. The endpoint
  reads it from `process.env.BLOB_READ_WRITE_TOKEN`. Set it in Vercel for
  development, preview and production. Never commit a token.
- `BLOB_STORE_ID`: set by the Vercel Blob store connection. The SDK uses it
  with Vercel's own runtime credentials when available.
- `BLOB_WEBHOOK_PUBLIC_KEY`: used by Vercel for Blob webhook checks.

Local dev without a token does not upload. `npm run dev` (plain Vite) does
not serve `/api/submit`, and the function returns `503` when it runs without
`BLOB_READ_WRITE_TOKEN`. In both cases the form shows a readable error and
never shows the thanks state.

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

- `tests/theme-files.test.ts`: the public theme list has no built-in themes
  and no built-in `.sbtheme` files are served; tag filters hide tags that no
  listed theme uses; the 12 reference themes in `content/sidetone/themes.ts`
  still hold all 71 colour tokens; validator rules match the importer.
- `tests/gallery.test.ts`: the themes page renders the empty state, the submit
  link and a zero count with no community themes, and shows only tag filters
  used by listed themes.
- `tests/docs.test.ts`: docs generation makes 7 pages in 3 groups and leaves
  the Markdown pages unchanged; every token name in the docs exists in the
  real theme data and all 71 colour tokens are covered; the 13 CSS selectors,
  26 safe properties and limits match; no page has a cut-off lede or a lede
  that repeats its first paragraph; no page has internal history, step
  numbers or source paths; tables keep every cell; raw HTML is escaped;
  headings are in order with unique ids; docs links are valid.
- `tests/submit-validation.test.ts`: form field errors, the `.sbtheme`
  extension check and the 64 KB limit. The 3-tag limit is checked in the
  shared validator and enforced in `SubmitPage.tsx`.
- `tests/submit-server.test.ts`: the `/api/submit` endpoint with a fake blob
  writer: private paths under a random id, pending meta, method, type, size,
  field, file, token and storage-error responses.
