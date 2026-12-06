---
name: frozenserver2
description: How to work on the Frozen Server 2 (FS2) government website and its Thai wiki in frozenserver2/ (static HTML/CSS/JS, data built from _admin/*.json by a local admin). Use when editing any FS2 page, news, laws, announcements, elections, addresses, the map, departments, the Transit tool, or when writing, fixing or linking wiki articles.
---

# Working on the Frozen Server 2 website

Frozen Server 2 (FS2) is a Minecraft world run like a country. `frozenserver2/` is its official
government website: plain HTML, CSS and JavaScript, light theme by default, served at
`https://812003.xyz/frozenserver2/`. Lists (news, laws, wiki…) are data, built from `_admin/*.json`
into `data/*.js` by a local admin tool. The owner uploads changed files by hand with FileZilla.

**Read `frozenserver2/DESIGN.md` first.** It is the design system: tokens, components, page chrome, the
wiki layout, the admin and Transit tool. This file is the *workflow* and the *rules*. Do not copy
DESIGN.md here; update DESIGN.md when the design changes.

FS2 has its **own** design. Do not apply the main site's "blueprint" design (root `DESIGN.md`) here.

## Map of the folder

| Path | What it is |
|---|---|
| `index.html`, `news.html`, `government.html`, `announcements.html`, `elections.html`, `laws.html`, `addresses.html`, `map.html`, `wiki.html` | The pages |
| `css/fs2.css` | Tokens and every shared component. `css/wiki.css` adds the wiki |
| `js/fs2.js` | Injects the strip, masthead, navbar, breadcrumbs, footer, theme, news list |
| `js/wiki.js`, `js/wiki-render.js` | The wiki app and its text-to-HTML renderer (shared with the admin preview) |
| `js/map.js`, `js/addresses.js`, `js/laws.js`, `js/elections.js`, `js/announcements.js` | One script per data page |
| `data/*.js` | **Generated.** Never edit by hand |
| `_admin/*.json` | The real data: `news`, `announcements`, `departments`, `laws`, `elections`, `addresses`, `maps`, `wiki`, `transit` |
| `_admin/admin.mjs`, `admin.bat` | Local admin server, http://localhost:4174/admin (also serves the site at `/`) |
| `_admin/sets.mjs` | Validation, backups and rebuilds for every data set (`saveSet`) |
| `_admin/build.mjs` | Rebuilds all `data/*.js` from the JSON |
| `_admin/data.html`, `admin.html`, `transit.html` | Admin pages. `WIKI.md` and `MAPS.md` are short how-tos |
| `_admin/backups/` | A copy of the old file on every save |
| `_originals/` | Full-size original pictures |
| `img/dept/`, `img/emblem/`, `img/flag/`, `img/map/`, `img/web/`, `img/wiki/` | Pictures (WebP; logos PNG; emblem SVG) |
| `html/fs2.html` + `css/index.css` | The old one-page site, kept but not linked |

`_admin/` and `_originals/` are **never uploaded**; the root `.htaccess` also blocks them online.

## Rules the owner cares about

1. **Facts only.** Write only what the owner said or what the data/sources show. If a fact is unknown or
   two sources disagree, leave it out or ask. Never invent dates, names or numbers to fill a gap.
2. **Interface in American English, wiki content in Thai.** Thai appears as a second line in the chrome,
   never replacing the English.
3. **Names that are easy to get wrong:**
   - The government is **รัฐบาลกลางแห่ง Frozen Server 2** / Federal Government of Frozen Server 2
     (**FS2Fed**): the *whole* government, not the president. "รัฐบาลแห่ง Frozen Server 2" does not exist.
   - The president's full title: **ประธานาธิบดีแห่งสหพันธรัฐ Frozen Server 2** (President of the
     Federation of Frozen Server 2). The current president is **kritzy_8** (old username Dave812546).
   - The bank is **ธนาคารกลาง** (Central Bank). The parliament meets in **ห้องประชุมสภาประชาชน**, which
     takes almost all of floor 1 of ทำเนียบแบล็คพิงก์; floor 2 has the Lottery Office, the President's office
     and the map room.
   - City spellings: **นครโฮเวลด์สตาร์ด** (Hovedstad), **เมืองซานลองโกเนีย**, **เขตริเวอร์ลูป**.
     Midtown is not an official district.
   - Rail: **station names in Thai everywhere**. Say **"line diagram" (แผนผังเส้นทาง)**, never "map", for a
     line's diagram. Every line is elevated except Lime (underground). Rides are free.
   - "Frozen Server 2" is never split across lines (`js/fs2.js` glues it).
4. **Laws get their full name at first mention** (e.g. รัฐธรรมนูญแห่ง Frozen Server 2 ฉบับที่ 1 แก้ไขครั้งที่ 13),
   linked to the law's wiki page; short names after that.
5. **Dates:** wiki `3 พฤษภาคม 2023` (Christian Era year); chrome `Jun 15, 2025`; FS2 calendar
   `DD.MM.YYYY` (e.g. `06.11.0004`) labelled "ตามปฏิทิน FS2". Show both where the source has both.
6. **Word carefully around cause and effect.** Example the owner corrected: the federation (3 May 2023)
   and the Central Court verdict (28 Mar 2023) are separate events; the retroactive election change
   (4 May 2023) follows the *verdict*.
7. **Never upload `_admin/` or `_originals/`.** Tell the owner exactly which files to upload after a change.
8. Plain HTML/CSS/JS. No frameworks, no build step for the pages.

## Common tasks

### Change data (news, laws, announcements, elections, addresses, departments)
Use the admin: `frozenserver2/_admin/admin.bat` (or `node _admin/admin.mjs`), open
http://localhost:4174/admin. Each save validates, writes a backup, rebuilds `data/<set>.js` and lists what
to upload. From a script, load the JSON, change it, and call `saveSet(name, data)` from `_admin/sets.mjs`
(same checks and rebuild). `node _admin/build.mjs` rebuilds everything without changing data.

### Write or change wiki articles
- Small edits: admin, **Wiki** tab. It has a step-by-step how-to, templates and a live preview.
- Many articles at once: write a small Node script (outside the repo, e.g. a scratch folder) that
  imports `saveSet`, loads `_admin/wiki.json`, replaces articles by `id`, and saves. Re-running it must be
  safe (replace by id, never append duplicates).
- Article fields: `id` (lowercase-dash, follow the prefixes `city-`, `dept-`, `law-`, `fmrt-`,
  `station-`, `election-`), `th`, `en`, `summary`, `cats` (at least one existing category), `aliases`,
  `notice`, `hero`, `infobox` (`images`, `rows`, optional `layout: "stack"`), `seealso` (must exist),
  `links`, `body`. `updated` is set by `saveSet` when the content changes.
- Markup: see the wiki article `wiki-guide` (วิธีใช้และเขียนวิกิ) and the header of `js/wiki-render.js`.
  Key points: `## ` sections, `**bold**`, `[[id|words]]` or `[words](wiki.html?a=id)` links, `^[source]`
  footnotes, `:::note|warning|tip` … `:::`, `:::hat …`, `![caption](img/wiki/x.webp)` (consecutive lines =
  gallery), tables with a `| --- |` second row, infobox rows starting with `# ` = section header.
- Page layouts already used (keep new pages consistent): rail lines follow Wikipedia's "Circle Line
  (Singapore)"; the FMRT system page follows "Mass Rapid Transit (Singapore)"; cities, departments, laws,
  elections each have a fixed section order (templates in the admin how-to).
- Link other articles at their first mention in each page (body and infobox). Watch ambiguous names:
  on rail pages a bare city name (บ้านไผ่, แบล็คพิงก์) is usually a *station*; "สถานีฮันยาง" may mean the old
  Cheonggyecheon station or the IT-1 station; "แบล็คพิงก์มอลล์" is not the city.
- Critique or analysis of a law goes under a `:::note` that says it is the wiki writer's view.

### Pictures
- Convert to WebP with Pillow: photos ≤1400px wide at quality ~78; screenshots of diagrams from PNG.
- Pixel art (flags, maps, skins): crop transparent edges, upscale with **nearest-neighbor** (never blur).
- Wiki pictures go in `img/wiki/` with a topic prefix (`rail-…`, `city-…`, `dept-…`). The save is refused
  if a referenced picture file does not exist.

### City or world map
Follow `_admin/MAPS.md` (uNmINeD at 2:1, paste the "Rendered:" line, Maps tab).

### Transit tool
Admin **Transit** tab edits `_admin/transit.json` (stations, lines, line-diagram signs, the network map,
plans in `_admin/plans/`). It is **not published**; it exports PNG/SVG pictures. See DESIGN.md §13.

### Change the design
Use the tokens in `css/fs2.css`; check light and dark; update `DESIGN.md` in the same change.

## Testing locally

- The admin server serves the site: http://localhost:4174/map.html etc. Or run a static server from the
  repo root (`python -m http.server 8123`, the `site` entry in `.claude/launch.json`) and open
  http://localhost:8123/frozenserver2/.
- Browsers cache `data/*.js`: reload with cache bypass (or `fetch(url, {cache: "reload"})`) after a rebuild.
- After wiki changes, check every article: no raw markup left in the text (`**`, `[[`, `^[`, `![`,
  `| ---`, `](wiki`) outside `code`, no `a.missing` (red links) unless intended, no table rows with a
  different number of cells, no link from a page to itself. Loading each `wiki.html?a=<id>` in a hidden
  iframe and checking those works well.
- Check both themes, a phone width (~375px), and the console.

## Publishing

Upload with FileZilla, keeping the folder layout: the changed `data/*.js`, new pictures, and any changed
`.html`, `css/`, `js/`. Never `_admin/` or `_originals/`. If a change looks missing online, it is usually
the Cloudflare cache. Commit with git only when the owner asks.

## Gotchas learned the hard way

- **Windows console + Thai:** Python `print` of Thai fails with cp1252; set `PYTHONIOENCODING=utf8` or
  write to a file. Big bash heredocs with Thai and quotes can break; write scripts to files instead.
- When a script edits JS template strings (which contain backticks and `${…}`), assert that each
  search text was found before writing the file; a silent non-match leaves the old text.
- `prepare()` in `sets.mjs` rebuilds infobox images/rows but keeps other infobox fields (`layout`).
- Inline code in wiki text is protected: `^[`, `[[ ]]` and `**` inside backticks are shown as typed, and a
  `|` inside backticks or inside `[[id|words]]` does not split a table cell.
- Short table cells (codes like `RD05`) are kept on one line automatically (`.nw`).
- A regex over Thai text can eat more than intended; keep `.bak` copies and verify with a diff.
- The admin popups use `window.ui` (`ui.js`), not `confirm()`/`alert()`/`prompt()`. Guard leaving
  with `ui.guard()` and skip `beforeunload` when `ui.leaving` is set.
- `admin.mjs` serves only the files it names (e.g. the `/admin/(transit-…|ui).js` route). A new admin
  file needs a route there, and the server needs a restart before it is served; reloading the page alone
  gives a 404. The restart reloads the owner's admin tab and loses unsaved edits, so ask first.
- Saving a transit plan (`transit:<id>`) does not rebuild the website; its backups are named
  `transit@<id>-…` so they stay apart from the main network's.
