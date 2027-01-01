# Sharing your theme

<!-- lede: How to send a finished theme to Sidetone Themes, and what happens after you submit it. -->

## Before you share

1. Save your file as `<name>.sbtheme` with a short, plain file name.
2. Import it into Sidetone and try it in the Themes panel and on the deck page.
3. Check it in a portrait and a landscape window.
4. Make sure the colours are easy to read. See [Contrast and readability](/docs/contrast).

## Submit your theme

Sign in with GitHub first. Your submission is linked to your GitHub account. The site reads only your public GitHub profile: your numeric id, login and avatar. It does not get access to your repositories.

Open the [submit page](/submit) on this site and fill in the form:

| Field | Rule |
| --- | --- |
| Theme name | Required, plain text, at most 60 characters. |
| Made by | Your GitHub username. Shown as the maker in the gallery. It is locked to the account you signed in with. |
| Description | Optional, plain text, at most 200 characters. |
| Tags | At most 3 from the list: Dark, Light, Colourful, Calm, Minimal, High contrast, Retro. |
| Theme file | One `.sbtheme` file, at most 64 KB. |

Plain text means one line with no markup, links or control characters.

The form checks your fields and file before it sends them. The site checks them again on the server:

- The file ends in `.sbtheme` and is at most 64 KB.
- The file is valid JSON with `format: "sidetone-theme"` and version 1 or 2.
- All 16 core tokens are present, and every token is one of the 71 known colour tokens with a valid colour value.
- The theme name and description are plain text and fit the length limits.
- The tags come from the allowed list and there are at most 3.

If something is wrong, the form shows the error and nothing is sent. The thanks message appears only after the server has stored your submission.

## What happens next

Your file and form details are stored privately and linked to your GitHub account. The submission gets a random id and the status `pending`. There is no public list of submissions and no public read link.

Sign in with the same GitHub account and open [Submissions](/account/submissions). That page has three tabs with counts: Pending, Approved and Needs changes (the stored status for Needs changes is `rejected`). It shows your own themes and any feedback from the reviewer. Feedback stays visible on the submission, also after it is approved or rejected, until the reviewer removes it. The site does not send email. To see the status and feedback, open your Submissions page.

While a theme is Pending or has Needs changes, open its card and choose **Send a new version**. The form is filled in with the current name, description and tags. Pick the fixed `.sbtheme` file and send it. The same rules as the submit form apply. The theme keeps the same id and goes back to Pending. The earlier feedback stays visible until a reviewer clears it. An approved theme cannot be changed in place.

If you sent a theme that you do not want to keep while it is still Pending, choose **Withdraw** on its card. Confirm in the dialog. The submission and its file are removed, and you cannot undo this. A withdrawn pending theme no longer counts toward your pending submissions. Approved themes are already public and cannot be withdrawn. Rejected themes or themes that need changes cannot be withdrawn either; send a new version or ask a reviewer to remove them.

Every theme is checked by hand before it appears in the gallery. A reviewer can mark a submission `approved` or `rejected`, and can leave one plain-text feedback message of at most 1000 characters. Only approved themes show in the gallery on the themes page and can be downloaded there. Pending and rejected themes stay private. You can download your own file at any time while you are signed in. Other people cannot download a pending or rejected file. If a theme is set back to `pending` or `rejected`, it disappears from the gallery and its download link stops working for everyone except you.

The gallery card draws a small preview from six colours in your theme file: `--bg`, `--surface`, `--text`, `--muted`, `--line` and `--accent`. The preview accepts `#rgb`, `#rrggbb` and `#rrggbbaa` colour values. If one of these values is missing or uses another form, the card uses the base theme colour for that part instead.
