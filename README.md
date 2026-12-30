# sidetone-web

Website for Sidetone: the community theme gallery, the theme submission page
and the docs pages.

## Run it

```bash
npm install
npm run dev       # local dev server at http://localhost:5173
npm run build     # type check and static build into dist/
npm run preview   # serve the built site locally
npm test          # automated tests for theme files, docs, form checks and the API
```

The site is a static React and Vite build. It deploys on Vercel as-is:
`vercel.json` sends page routes to `index.html`, and real files in `dist/` are
served directly. The `/api/*` routes are Vercel functions. Plain `npm run dev`
does not serve them.

## Pages

- `/` gallery: loads the approved themes at runtime from `GET /api/themes`, then browses, searches, filters and downloads them.
- `/submit` submit form: needs GitHub sign-in. It checks a `.sbtheme` file in the browser, then posts it to `/api/submit`, which stores it privately in Vercel Blob.
- `/account/submissions` account page: lists your own themes with their status and the reviewer's feedback, and lets you download your own file.
- `/docs` and `/docs/<slug>`: the guide pages written for this site in `content/docs/`.
- `*`: a 404 page with a link back to the gallery.

The top bar and site icons use the official Sidetone logo from
`Dolfijn004/Sidetone` (`build/icon.png`), copied unchanged to
`public/brand/sidetone-logo.png`.

## How theme data works

The gallery list is not in the source code and is not part of the build. The
themes page fetches it in the browser from `GET /api/themes` on every visit.
Only submissions with status `approved` in the Vercel Blob store are returned.

Each public item has `id`, `name`, `author`, `description`, `tags`,
`uploadedAt`, `downloadUrl` (`/api/themes/<id>/file`) and a small `preview`
object. `preview` holds `base` (`dark` or `light`) and six colours read from
the stored `.sbtheme` file: `background` (`--bg`), `surface` (`--surface`),
`text` (`--text`), `muted` (`--muted`), `border` (`--line`) and `accent`
(`--accent`). It never returns all 71 tokens.

Only `#rgb`, `#rrggbb` and `#rrggbbaa` values are accepted for the preview.
A missing or other value falls back to the base theme colour (Dark or Light),
and a broken file still lists with the base colours, so one bad file never
blanks the gallery. The card draws its small app mock-up from these six
colours; it does not read token values in the browser.

- `GET /api/themes/<id>/file` streams the stored `.sbtheme` file as an
  attachment only when that submission is `approved`. The file name in
  `Content-Disposition` comes from the theme name.
- An unknown id, a malformed id, a `pending` submission and a `rejected`
  submission all return 404. Another submission's file is never exposed.
- A status change shows on the next page load. No rebuild and no commit are
  needed.

**Note:** the public gallery lists community themes only. The twelve built-in
Sidetone themes already ship inside the app. Their files are not served from
this site; the built-in values stay in `content/sidetone/themes.ts` as a
reference for docs and tests.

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
- The form fields get the same checks as the browser: theme name is required plain text of at most 60 characters, the description is plain text of at most 200 characters, and tags must come from the allowed list with at most 3 tags (`400`). `maker` is locked to the signed-in GitHub login; a maker field in the form is ignored.
- A valid submission is stored privately in Vercel Blob under
  `submissions/<random-id>/theme.sbtheme` and
  `submissions/<random-id>/meta.json`. The id is 32 random hex characters,
  never the theme name. `meta.json` holds the fields, the upload time and
  `"status": "pending"`. Every blob uses `access: 'private'` and
  `addRandomSuffix: false`. New uploads always start as `pending`.
- A valid session cookie is required. Without one the endpoint returns `401` and stores nothing. Without `SESSION_SECRET` it returns `503` and stores nothing.
- The stored `meta.json` gets `"owner": { "provider": "github", "id": "<github numeric id>", "login": "<github login>" }` and `"kind": "theme"`. The owner comes from the signed session cookie, never from a form field. `maker` is the GitHub login from that cookie.
- Per-account quota, checked against the stored submissions of that GitHub id: at most 5 pending submissions and at most 20 submissions per rolling 24 hours (`429`).
- If the store fails, the endpoint returns `502` with a generic message. If `BLOB_READ_WRITE_TOKEN` is missing, a valid submission gets `503` and nothing is stored.

## GitHub sign-in and accounts

The site uses GitHub OAuth with its own small code in `api/auth/`. No other provider and no auth library are used.

- `GET /api/auth/login?returnTo=/submit` sets a short-lived cookie `st_oauth_state` (HttpOnly, Secure, SameSite=Lax, Path=/api/auth, 10 minutes) and redirects to GitHub. `returnTo` must be a path on this site; any other value becomes `/`.
- `GET /api/auth/callback` checks the state, swaps the code for a GitHub token, reads `id`, `login` and `avatar_url` from `GET https://api.github.com/user`, and discards the token. It sets the session cookie and redirects to `returnTo`. Bad or missing state and a missing code get `400`; a GitHub failure gets `502`; missing settings get `503`.
- `st_session` holds base64url(JSON) + `.` + base64url(HMAC-SHA256) signed with `SESSION_SECRET`. Flags: `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000` (30 days). The payload has `v`, `uid` (GitHub numeric id as a string), `login`, `avatar`, `iat` and `exp`. The numeric id is the identity key; a login rename does not lose ownership.
- `POST /api/auth/logout` clears the session cookie. A request with a foreign `Origin` gets `403`.
- `GET /api/auth/me` returns `{ "user": { "id", "login", "avatar" } }` or `{ "user": null }`.
- `GET /api/account/submissions` needs a valid session (`401` otherwise) and lists only the signed-in user's own submissions, newest first: `id`, `kind`, `themeName`, `status`, `uploadedAt`, `tags`, `fileName`, `fileSize`, `feedback` and `feedbackAt` when stored, `downloadUrl`, and `galleryUrl` only when approved. It never returns file bodies or another owner's records.
- `GET /api/themes/<id>/file` returns approved files to anyone. A pending or rejected file is returned only when the session id matches `owner.id`. Everyone else (anonymous, another signed-in user, or an old submission without an owner) gets `404`, the same as an unknown id.
- Old submissions without `owner` stay valid: they still list for the reviewer, an approved one is public, and nobody sees it on a Submissions page.

## Theme review (internal, key only)

There is no button, page or control on the site that changes a status. A
reviewer uses the two endpoints below with the `x-review-key` header. The
header must match `REVIEW_KEY`; the compare is constant-time. A wrong or
missing key gets `401`. If `REVIEW_KEY` is not set, both endpoints get `503`.
The key is read at runtime from `process.env.REVIEW_KEY` and is never sent to
the browser.

- `GET /api/review/list` returns every submission with its metadata and
  `status` (`pending`, `approved` or `rejected`), newest first. It returns
  metadata only, never the file body.
- `POST /api/review/status` takes JSON
  `{ "id": "<submission id>", "status": "pending" | "approved" | "rejected" }`.
  It checks both fields, updates that submission's `meta.json` in the store
  and returns the updated record. A bad id or another status gets `400`; a
  missing submission gets `404`.

Example approve call:

```bash
curl -X POST https://<site>/api/review/status \
  -H "x-review-key: $REVIEW_KEY" \
  -H "content-type: application/json" \
  -d '{"id":"<submission id>","status":"approved"}'
```

`feedback` is optional in the status body. When present it must be a text of
at most 1000 characters; line breaks are kept and control characters are
refused (`400`). It is stored as `feedback` with `feedbackAt`. When omitted, the
stored feedback stays as it is. An empty string removes it. Changing the status
(also back to `pending`) keeps the feedback. `GET /api/review/list` includes
`owner`, `kind`, `feedback` and `feedbackAt` when stored. The public
`GET /api/themes` reply never includes `owner` or `feedback`.

- `POST /api/review/delete` takes JSON `{ "id": "<submission id>" }` with the
  same `x-review-key` header. It removes `meta.json` and the `.sbtheme` file
  and returns `{ "ok": true, "id": "<submission id>" }`. A bad id gets `400`;
  a missing submission gets `404`. Use it to remove test submissions or a theme
  that must be taken down.

Example reject with feedback:

```bash
curl -X POST https://<site>/api/review/status \
  -H "x-review-key: $REVIEW_KEY" \
  -H "content-type: application/json" \
  -d '{"id":"<submission id>","status":"rejected","feedback":"The muted text colour is too faint. Darken --muted and send the theme again."}'
```

Example delete call (removes `meta.json` and the `.sbtheme` file, for example a test
submission that should not go live):

```bash
curl -X POST https://<site>/api/review/delete \
  -H "x-review-key: $REVIEW_KEY" \
  -H "content-type: application/json" \
  -d '{"id":"<submission id>"}'
```

When a submission is approved, it shows on the next load of the themes page
and its file downloads from `/api/themes/<id>/file` for anyone. When it is set
back to `pending` or `rejected`, it disappears from the list and its download
link returns `404` to everyone except the signed-in owner.

## Environment variables

- `BLOB_READ_WRITE_TOKEN`: the Vercel Blob read/write token. The API reads it
  from `process.env.BLOB_READ_WRITE_TOKEN`. Set it in Vercel for development,
  preview and production. Never commit a token.
- `BLOB_STORE_ID`: set by the Vercel Blob store connection. The SDK uses it
  with Vercel's own runtime credentials when available.
- `BLOB_WEBHOOK_PUBLIC_KEY`: used by Vercel for Blob webhook checks.
- `REVIEW_KEY`: the internal review key. Set it in Vercel for preview and
  production. Never commit it or send it to the browser.
- `GITHUB_CLIENT_ID`: Client ID of the GitHub OAuth App. Set it in Vercel for
  the environments that use that app (Production, Preview, Development).
- `GITHUB_CLIENT_SECRET`: Client secret of that GitHub OAuth App. Mark it as a
  secret. Never commit it.
- `SESSION_SECRET`: random secret of at least 32 bytes (for example
  `openssl rand -base64 48`). Signs the `st_session` cookie. Mark it as a
  secret. A different value per environment is fine; changing it signs
  everyone out in that environment.
- `AUTH_BASE_URL` (optional): the public origin of the site, for example
  `https://sidetone-web.vercel.app`. Used to build the OAuth callback URL.
  When it is not set, the request origin is used, which matches the production
  alias and the branch alias of a preview.

Use two GitHub OAuth Apps: one for production with callback
`https://sidetone-web.vercel.app/api/auth/callback`, and one for preview with
the stable branch alias as callback (`https://<branch-alias>/api/auth/callback`).
The Preview environment variables in Vercel hold the Preview app's Client ID
and secret; the Production variables hold the Production app's values.

Local dev without a token does not upload. `npm run dev` (plain Vite) does
not serve `/api/*`, and the functions return `503` when they run without
`BLOB_READ_WRITE_TOKEN`. The submit form then shows a readable error and never
shows the thanks state. The gallery shows a "Themes could not be loaded"
message when `/api/themes` is not available.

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

- `tests/theme-files.test.ts`: no built-in themes or built-in `.sbtheme`
  files are served from the public folder; tag filters hide tags that no
  listed theme uses; the 12 reference themes in `content/sidetone/themes.ts`
  still hold all 71 colour tokens; validator rules match the importer.
- `tests/gallery.test.ts`: the themes page renders the loading state, the
  empty state with the submit link and a zero count, the preview mock-up from
  the preview colours, and shows only tag filters used by the listed themes.
- `tests/public-themes.test.ts`: `GET /api/themes` lists only approved themes
  with the public fields and the small preview; preview tokens come from the
  stored file, bad tokens fall back per field, a broken or missing file still
  lists; a pending, rejected, unknown or malformed id gets 404; an approved
  file downloads as an attachment; public API replies are parsed safely; the
  Blob store reads private blobs and overwrites `meta.json` in place.
- `tests/theme-preview.test.ts`: the preview reader accepts only `#rgb`,
  `#rrggbb` and `#rrggbbaa`; non-hex, malformed or missing values fall back
  to the base theme colours; broken files never throw; extra tokens are
  never copied into the preview.
- `tests/review-server.test.ts`: the review key check (401, 503),
  `GET /api/review/list` order and metadata, status validation (400, 404),
  and that an approval persists, publishes the theme and its file, and that
  setting it back to pending or rejected hides both again.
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
  writer: private paths under a random id, pending meta with owner and kind,
  method, type, size, field, file, token and storage-error responses.
- `tests/session.test.ts`: session token round trip, tampered payload, wrong
  secret, bad shape, expiry, cookie flags and parsing.
- `tests/auth-server.test.ts`: login redirect, state cookie, returnTo safety,
  callback state checks, GitHub exchange, session cookie, missing settings,
  `me` and `logout` origin checks.
- `tests/account-download.test.ts`: submit gate (`401`, `503`), owner and maker
  from the cookie, quota (`429`), the download rule table, and the account list
  (own records only, limited fields, no file bodies).
- `tests/review-feedback.test.ts`: feedback trimming, line breaks, limits,
  keep/clear rules, kept on pending, public list leakage, review delete and
  the blob store delete call.
- `tests/submit-gate.test.ts`: the signed-out gate, locked Made by field,
  account strip, top bar sign-in and account chip, and the account page and
  client parsers.
