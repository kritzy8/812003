---
name: 812003-admin
description: How to use and change the local content admin of 812003.xyz (_admin/ folder, Node, http://localhost:4173/admin). Use when adding or editing experience/projects/contributions/works entries, Me subpages (me/*.html), link-preview thumbnails (og:image), the blueprint thumbnail generator, the Image files view, or when changing admin.mjs, build.mjs or admin.html themselves.
---

# The 812003.xyz content admin

A small editor that runs **only on the owner's PC**. It edits JSON data and regenerates parts of the static
site's HTML. The owner then uploads the changed `.html` files and images to the server with FileZilla
(there is no shell on the server, no CI, no deploy step).

- Lives in `_admin/`. That folder is in `.gitignore` and blocked online by `.htaccess`.
  **Never commit it, never upload it, never move it into the site.**
- Plain Node (v18+, no npm packages). No framework in the UI either: one HTML file with inline CSS and JS.
- The site's design rules are in `DESIGN.md` and the site workflow in `.claude/skills/812003-site/SKILL.md`.
  The admin UI follows the same "blueprint" design.

## Files

| File | What it is |
|---|---|
| `admin.bat` | Double-click to start. Opens http://localhost:4173/admin and runs `node admin.mjs` |
| `admin.mjs` | The server: API, validation, backups, uploads, thumbnail logic. Also serves the site itself for previews |
| `build.mjs` | The generator. Rewrites only the marked regions of the pages from the JSON |
| `admin.html` | The whole UI (tabs: Lists, Subpages, Thumbnails, Image files) |
| `content.json` | Entries for the Home and Me pages, plus `pages.index/me.thumbnail`. Has a `_readme` explaining fields |
| `subpages/<name>.json` | One file per page in `me/` (EN `name`, TH `name_th`). 14 files today |
| `thumbs.json` | The text each generated thumbnail was drawn from (key = `img/preview/<file>`), so it can be redrawn |
| `backups/` | Automatic copy of a JSON file before every save |

## Running it

```
_admin\admin.bat                 # or: node _admin/admin.mjs
node _admin/build.mjs            # rebuild pages from the JSON, prints "updated <file>" per changed page
node _admin/build.mjs --out DIR  # write the rebuilt pages to DIR instead, to compare without touching the site
```

- Port 4173 by default; `PORT=4299 node _admin/admin.mjs` runs a second copy. **If 4173 is taken, the owner
  probably has their admin window open: test on another port instead of killing it.** A running server keeps
  old code; changes to `admin.mjs` need a restart (admin.html changes only need a page reload).
- Bound to 127.0.0.1, checks the `Host` header, and every POST needs the header `X-Admin: 1` and a local `Origin`.
  Keep these checks.
- The build is **idempotent**: running it twice must print "No changes." the second time. Use that as a test.

## What is generated (do not hand-edit these regions)

`build.mjs` replaces only the text between markers and leaves everything else alone:

- `index.html`, `index-th.html`, `pages/me.html`, `pages/me-th.html`:
  `<!-- gen:experience -->…<!-- /gen:experience -->` and the same for `projects`, `contributions`, `works`,
  plus each section's "NN ENTRIES" counter and the `og:image`.
- `me/<name>.html` (only those with a `subpages/<name>.json`): `<!-- gen:head -->` (title, kicker, subtitle)
  and `<!-- gen:sections -->`, plus `og:image`. Facebook/TikTok embed scripts are added automatically when a
  page has such embeds.

If you edit inside the markers by hand, the next build overwrites it. Edit the JSON instead.

## Data formats

### Entry (`content.json` → `entries[]`, array order = display order)

```json
{
  "id": "msccoop",
  "section": "experience",              // experience | projects | contributions | works
  "pages": ["index", "me"],             // where it shows
  "start": "2024-08-05",                // YYYY-MM-DD or YYYY-MM
  "end": "2024-11-29",                  // same, or "now" (ongoing), or omitted (single date)
  "title": { "en": "…", "th": "…" },
  "desc":  { "en": "…", "th": "…" },    // Home page only; [text](https://url) makes a link
  "link": "https://…",                  // optional external link
  "subpage": { "en": "msccoop", "th": "msccoop_th" },  // optional, file in me/ (wins over link on the Me page)
  "me": { "title": { "th": "…" } }      // optional overrides for the Me page only (start, end, title, link)
}
```

Dates are formatted by the generator, never typed as text: EN uses upper-case short months; TH uses full month
names on Home and short ones on Me; ongoing is "NOW" on Home and "PRESENT" on Me.

### Subpage (`subpages/<name>.json`)

```json
{
  "lang": "en", "kicker": "PORTFOLIO / EXPERIENCES", "title": "…", "subtitle": "Aug 5 - Nov 29, 2024",
  "prefix": "SEC",            // section labels: PRJ | POST | SEC  (→ SEC_01, SEC_02…)
  "countUnit": "",            // e.g. "projects" adds "· 17 projects"
  "thumbnail": "img/preview/thumb-e-portfolio.webp",
  "sections": [
    { "heading": "OVERVIEW", "when": "2024-08", "whenText": "", "blocks": [ … ] }
  ]
}
```

Block types:
- `{ "type": "text", "text": "…" }` – a paragraph; `[text](https://url)` links allowed.
- `{ "type": "video", "id": "<youtube id>", "query": "si=…", "title": "…" }`
- `{ "type": "gallery", "images": [{ "src": "img/elements/me/x.webp" or "https://…", "size": "s-small", "alt": "" }] }`
  sizes: `s-small`, `s-medium`, `s-large`, `s-xlarge`, `s-rotate`.
- `{ "type": "embed", "html": "<div class=\"fb-post\" …>" }` – Facebook post / TikTok embed markup.
- `{ "type": "html", "html": "…" }` – raw HTML, last resort.

EN and TH subpages are **independent files** (their block order may differ). Change both when the owner wants both.
Photos uploaded for subpages go to `img/elements/me/`.

## Thumbnails (link previews)

- Every page with an `og:image` is listed in the **Thumbnails** tab (75 today). Rules for saving:
  - `index.html` + `index-th.html` share one setting (`content.json` `pages.index.thumbnail`);
    `pages/me.html` + `pages/me-th.html` share `pages.me.thumbnail`; each `me/*.html` with a JSON uses that
    JSON's `thumbnail`. These are saved to JSON and then rebuilt.
  - Every other page (novels, tools, error pages…) is rewritten directly: `og:image`, `og:image:width/height`
    and `<link rel="image_src">`.
- Pages store absolute URLs (`https://812003.xyz/img/preview/…`); the JSON stores the relative path.
- Current choice: everything uses `img/preview/main-thumbnail.webp`, except the Me page and its subpages,
  which use `img/preview/thumb-e-portfolio.webp`.
- Recommended image: **1200 × 630**, webp, under 300 KB. The upload check warns outside ratio 1.8–2.0,
  width 600–1600, or over 300 KB.
- **Generator** ("Make image"): draws the blueprint frame on a 1200 × 630 canvas (Inter, JetBrains Mono,
  Noto Sans Thai) from title / left label / right label / footer / theme, saves webp to `img/preview/`, and
  records the text in `thumbs.json`. Only generated images may be overwritten (Edit text / Redraw all).
- **Image files** tab: every file in `img/preview` with size, dimensions, "generated", and which pages use it.
  "Unused" files are safe for the owner to delete; the admin itself never deletes images.

## API (all under `/admin/api/`, JSON)

GET `content`, `subpages`, `subpage?name=`, `images?kind=me|preview`, `thumbspecs`, `pagesettings`,
`allpages`, `thumbfiles`.
POST (with `X-Admin: 1`): `save` (entries), `subpage`, `subpage/create`, `upload?kind=&name=&overwrite=1`
(raw body), `thumbspec`, `pagesettings`, `setthumbs` (`{changes:[{file, thumbnail}]}`).
Saves validate, back up the JSON, run the build, and return `changed` (files to upload).

## How to make a change for the owner

1. Prefer the data: edit `content.json` / `subpages/*.json` (or use the admin), then `node _admin/build.mjs`.
2. Run the build again: it must say "No changes."
3. If you changed the admin itself, test on a spare port in a browser (both themes, a narrow width), then stop
   that server. Leave the owner's own admin window alone.
4. Tell the owner **exactly which files to upload** with FileZilla (the changed `.html` pages and any new images
   under `img/`), and to purge the Cloudflare cache if a change does not show.
5. Do not commit unless asked. `_admin/` is never committed.

## UI conventions (admin.html)

- Helpers: `$(id)`, `el(tag, props, ...kids)`, `iconBtn(faIcon, label, props)`, `corners(node)` (adds the 9px
  corner handles to a `.box`), `banner(kind, title, lines)`, `post(url, body)`, `showView(name)`.
- Views are `<section class="view" id="view-NAME">`; add new ones to the list in `showView` and add a nav button.
- Tokens only (`var(--accent)`, `var(--line-2)`, `var(--panel)`…), dashed lines via `--dash-img`, sharp corners,
  mono upper-case labels, Font Awesome 6 icons. Light theme = `body.light-theme`.
- Ask before leaving a view with unsaved changes (`leaveOk()`); warn on page unload.

## Gotchas

- Importing old HTML into JSON must round-trip: YouTube URLs may carry `?si=`, closing tags may be `</a >`.
- A `<details>` must not have the corner `<i>` elements as direct children (breaks `<summary>`); wrap it in
  `div.box.sec-wrap`.
- On Windows, large shell heredocs with quotes break; write scripts with a file-writing tool.
- Browser tests: a `file://` tab cannot fetch the API; open `http://localhost:<port>/admin`.
