---
name: 812003-site
description: How to work on the 812003.xyz personal website (static HTML/CSS on Apache behind Cloudflare, "blueprint" design). Use when adding or redesigning a page, adding a novel chapter, editing the home/about entries, the footer, sitemap, short links, or the PDF tools app in this folder.
---

# Working on 812003.xyz

A personal portfolio site: plain HTML, CSS and a little JavaScript. No framework and no build step for the site itself.
Hosted on Apache (clean URLs through `.htaccess`), behind Cloudflare, and uploaded by hand with FileZilla.
Content is in English and Thai.

**Read `DESIGN.md` first.** It is the design system (tokens, components, page structure, rules for new pages).
This file is the *workflow*: how to make changes without breaking anything. Do not copy DESIGN.md content here;
update DESIGN.md when the design changes.

## Map of the folder

| Path | What it is |
|---|---|
| `index.html`, `index-th.html` | Home (EN / TH) |
| `pages/` | About me (`me`, `me-th`), `card`, `link` (Link Center), `kkuiccourse`, `love404`, `kkuicinterncoopguide` |
| `me/*.html` | Work sub-pages, each in EN and `_th` |
| `ttotwkatfp/`, `mynextdoorneighbor/`, `lovster/`, `untiltheendoftime/`, `200yrs/` | Novels: `<novel>/<novel>.html` is the index, `chN.html` are chapters |
| `error/` | 403, 404, 500 |
| `footer/footer.html` | Shared footer, fetched into every page |
| `fragments/` | Shared bio and portrait (edit once, shows everywhere) |
| `css/site/index.css` | The design system |
| `css/pages/`, `css/novels/novel.css` | Small per-page extras |
| `js/` | `darkmode.js`, `novel-list.js` (chapter popup), `pdf-viewer.js`, `link.js` |
| `webapp/` | Thai election simulator (see `.claude/skills/thai-election-sim/SKILL.md`) |
| `api/` | PHP backend for Link Center (short links). Contains config; never print secrets from it |
| `_admin/` | Local-only editor: home/about lists, `me/` subpages, thumbnails (see `.claude/skills/812003-admin/SKILL.md`). Blocked online by `.htaccess` |
| `frozenserver2/` | Separate Minecraft-server site with its **own** design (`frozenserver2/DESIGN.md`). Do not apply the blueprint design there |
| `pdf-tools/` | Separate Docker app (51 client-side PDF tools). **Not uploaded with the site** (see its README) |
| `legacy/` | Backups of the old design. Not linked, not in the sitemap, `Disallow`ed in robots.txt |
| `.htaccess` (server) / `serve.json` (local `npx serve`) | Clean URLs and short links. Keep both in sync |
| `sitemap.xml`, `sitemap.txt`, `robots.txt` | SEO files |

## Rules the owner cares about

1. **Back up before redesigning.** Copy the old page (and its CSS) into `legacy/` with the same relative path before
   changing it. Old CSS goes to `legacy/css/`. If a legacy page referenced a removed stylesheet, point it at the copy in `legacy/css/`.
2. **Match the blueprint design** for every page outside `frozenserver2/` and `pdf-tools/`: sharp corners, 1px lines,
   dashed boxes with corner handles, mono uppercase labels, one accent color, dark first with a light theme.
   Use the tokens (`var(--accent)`, `var(--line-2)`), never hard-coded colors.
3. **Leave the unused pages alone**: `pages/my_midnight.html`, `pages/valentine.html`. They are not redesigned on purpose.
4. **Both languages.** If a page has a `-th` / `_th` twin, change both.
5. **No top navigation bar.** The site intentionally has none; navigation is the footer and in-page links.
6. **Card page stays a single column**, like a link-in-bio page.
7. **Email order:** work email first, school email second, wherever both appear.
8. Keep things simple: plain HTML/CSS/JS, no frameworks, no new build steps for the site.

## Common tasks

### Add a new page
1. Copy the head and body skeleton from a recent page (for example `pages/love404.html` or `pages/kkuiccourse.html`):
   favicons, `og:*` meta (full `https://812003.xyz/...` image URL), the four stylesheets in the order DESIGN.md gives,
   the three floating buttons and `js/darkmode.js` right after `<body>`, `.band > .frame` sections, the corner-handle
   script if there is any `.box`, and the footer fetch at the end.
2. Page-specific CSS goes in `css/pages/<page>.css`, loaded last.
3. Want a short address (`/name`)? Add a rule to `.htaccess` **and** a rewrite to `serve.json`.
   Pages in the root or a folder already work without `.html` (generic rule).
4. Add the clean URL to `sitemap.xml` (with `<lastmod>`) and `sitemap.txt`.
5. Add it to the pages table in `DESIGN.md`.
6. If it should be reachable from everywhere, add a link to `footer/footer.html` (columns: Site, Tools, Social).

### Add a novel chapter
1. Copy the previous chapter `chN.html` to `ch(N+1).html` and replace the text inside `.reader-frame`.
2. Fix the prev/next links in `.ch-nav` and `.g-control` on the new chapter **and** the "next" link on the previous one.
3. Keep `<script src="/js/novel-list.js" defer></script>`. The chapter popup reads the list from the novel index page.
4. On the novel index (`<novel>/<novel>.html`), turn the closed row for that chapter into a normal linked row in
   `#chapter-list` (remove the `.closed-tag`), or add a new row.
5. Add the chapter to both sitemaps.

### Edit experience / projects / works on the home and about pages
Do **not** edit those lists by hand. They are generated between `<!-- gen:SECTION -->` markers from `_admin/content.json`.
Edit the JSON (or run the local admin: `node _admin/admin.mjs`, or double-click `_admin/admin.bat`, then open
http://localhost:4173/admin) and rebuild with `node _admin/build.mjs`. It rewrites `index.html`, `index-th.html`,
`pages/me.html`, `pages/me-th.html`. The same admin also generates the `me/*.html` subpages and manages every
page's link-preview image: see `.claude/skills/812003-admin/SKILL.md`.

### Bio or portrait
Edit `fragments/bio.html`, `fragments/bio-th.html` or `fragments/portrait.html`; pages load them.

### Show a PDF on a page
Put the file in `files/pdf/` and add `<div class="pdfview" data-src="/files/pdf/name.pdf"></div>` plus
`<script src="/js/pdf-viewer.js" defer></script>`. Do not embed third-party viewers (FlipHTML5 etc.).

## Testing locally

- Use a local static server from the site root: `python -m http.server 8123` (the `site` entry in `.claude/launch.json`)
  or VS Code Live Server. These do **not** know the clean URLs, so open the real `.html` files.
  `npx serve` with `serve.json` does understand the clean URLs and short links.
- Check both themes (the theme button, or `localStorage.lightMode`) and a phone width (about 375px).
- Check the browser console for errors and that the footer loaded.

## Publishing

- Upload only the changed files with FileZilla. Do not upload `legacy/` changes unless needed, and never upload
  `pdf-tools/`, `node_modules/`, `_admin/` or `frozenserver2/_admin` / `_originals`.
- After uploading, purge the Cloudflare cache (or turn on Development Mode). Changes that look "not applied" are
  usually the cache.
- Commit with git when the owner asks. Do not commit secrets from `api/`.

## PDF tools (`pdf-tools/`)

A separate client-side app: everything runs in the visitor's browser. Edit only `pdf-tools/src/`, then
`npm run build` (writes `dist/`). Deployed by a friend with `docker compose up -d --build` behind Traefik on port 80;
the domain in `docker-compose.yml` is a placeholder. Tools are plain objects in `src/js/tools/*.js` (see its README for
the format). Pinned on purpose: `@cantoo/pdf-lib` 2.8.0 (newer versions break Thai font subsetting). Thai works
through the bundled Noto Sans Thai; OCR uses tesseract.js with Thai + English data bundled.

## Gotchas learned the hard way

- **Dashed lines** come from `--dash-img`, not `border-style: dashed`. In grids, the last row and column need their own
  right/bottom edges, and empty cells need filler elements, or some boxes look open.
- **Thai PDFs made in Canva** render garbled in pdf.js unless `disableFontFace: true`.
- **Font Awesome color rules** like `.fa-solid { color: inherit }` override the floating buttons' accent; scope them
  with `:not(.ttt):not(.swmode)`.
- Use `aria-label`, not `title`, on the theme button (a `title` flashes while loading).
- Windows: very large shell heredocs can fail; write big files with a file-writing tool instead.
