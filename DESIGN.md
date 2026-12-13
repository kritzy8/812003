# Design system: "blueprint"

The look of 812003.xyz after the redesign. Thin lines, dashed boxes with corner handles, small mono labels,
sharp corners, and almost no color except one accent. Inspired by Cloudflare and Raycast.

Everything below lives in one stylesheet: `css/site/index.css`. Pages only add small extras of their own:
one file per page in `css/pages/`, `css/novels/novel.css` for the novels, `error/error.css` and `footer/footer.css`.

## Pages that use it

| Page | File |
|---|---|
| Home (EN / TH) | `index.html`, `index-th.html` |
| About me (EN / TH) | `pages/me.html`, `pages/me-th.html` |
| Work sub-pages (EN / TH) | `me/*.html` |
| Link Center | `pages/link.html` |
| Card | `pages/card.html` |
| KKUIC course tracker | `pages/kkuiccourse.html` |
| Love 404 (pink accent) | `pages/love404.html` |
| Internship / co-op guide | `pages/kkuicinterncoopguide.html` |
| Novels (index + chapters) | `ttotwkatfp/`, `mynextdoorneighbor/`, `lovster/`, `untiltheendoftime/`, `200yrs/`, shared `css/novels/novel.css` |
| 404 / 403 / 500 | `error/404.html`, `error/403.html`, `error/500.html` |
| Thai election simulator | `webapp/thai-election-sim.html` + `css/pages/election-sim.css` |
| Parliament (`/parliament`) | `webapp/parliament/index.html` + `parliament.js` + `data.js` + `css/pages/parliament.css` |
| Transit Maker (`/transit`) | `webapp/transit/index.html` + `css/pages/transit.css` |
| MC Curve & Circle (`/mccurve`) | `webapp/mc-curve/index.html` + `mc-curve.js` + `css/pages/mc-curve.css` |
| Footer (shared) | `footer/footer.html` + `footer/footer.css` |

Not redesigned, on purpose: `pages/my_midnight.html` and `pages/valentine.html` are old one-off pages that are no
longer used, so they keep the old look.
The previous design is kept in `legacy/`.

Other designs in this folder (do not mix them with this one):
- **Frozen Server 2** (`frozenserver2/`) has its own design, described in `frozenserver2/DESIGN.md`.
- **PDF tools** (`pdf-tools/`) copies these tokens and boxes into its own `src/css/app.css`. It is a separate app,
  built and deployed with Docker, and is not uploaded with the site.

## Principles

1. **Lines, not shadows.** Structure comes from 1px lines. The only shadows are on the three floating buttons.
2. **Sharp corners.** No `border-radius` anywhere.
3. **One accent.** Blue. Four small hues (pink, grey, purple, green) are used only to color words in the home headline.
4. **Mono for labels, sans for content.** Anything that is metadata (dates, section numbers, counts) is small uppercase mono.
5. **Quiet dots.** Dots appear only in the spacer strips between sections and in dotted frames, not down the sides of the page.
6. **Dark first.** Dark is the default. Light mode is the same design with the palette swapped.

## Color tokens

Defined on `:root` (dark) and `.light-theme` (light). `js/darkmode.js` toggles `.light-theme` on `<body>` and
remembers the choice in `localStorage` (`lightMode`).

| Token | Dark | Light | Used for |
|---|---|---|---|
| `--bg` | `#08090a` | `#eeeeea` | page background |
| `--panel` | `#0c0d0f` | `#f9f9f7` | the frame and boxes |
| `--line` | `#24262b` | `#cfcfc8` | full lines (band edges, frame sides) |
| `--line-2` | `#33363d` | `#b9b9b1` | dashed lines, box borders, button borders |
| `--dot` | `#23252a` | `#d3d3cb` | dot grid |
| `--txt` | `#f4f4f5` | `#101113` | main text |
| `--muted` | `#9a9ca3` | `#55575c` | secondary text |
| `--faint` | `#80838b` | `#66686e` | mono labels, placeholders |
| `--accent` | `#56ccff` | `#0699d9` | links, icons, primary buttons |
| `--accent-ink` | `#001018` | `#ffffff` | text on an accent fill |
| `--hover` | white 3.5% | black 3.5% | hover tint |
| `--pink` `--grey` `--purple` `--green` | | | headline words only |

Some pages swap the accent with a class on `<body>`:

| Page | Class | Accent | Defined in |
|---|---|---|---|
| 403 | `forbidden` | red (`#ff4d5e` dark, `#c4162a` light) | `error/error.css` |
| 500 | `servererror` | amber (`#ffb020` dark) | `error/error.css` |
| Love 404 | `lovelorn` | pink (`var(--pink)`, white text on it) | `css/pages/love404.css` |

Always set `--accent-ink` with `--accent`, so text on an accent fill stays readable.

## Type

| Role | Font | Notes |
|---|---|---|
| Content | Inter, then Noto Sans Thai | `--sans`. Thai text falls back to Noto Sans Thai automatically. |
| Labels | JetBrains Mono, then Noto Sans Thai | `--mono`, class `.mono`: 11px, uppercase, `letter-spacing: .08em` |

Sizes in use: home headline `clamp(32px, 4.4vw, 52px)`, page title `clamp(30px, 4vw, 46px)`, section title 22px / 600,
row title 16-17px / 600, body 15-16px, labels 11px.

## Page structure

```
body
├─ fixed buttons        .ttt (to top)  .swmode (theme)  .lang-th (language)
├─ .band                full-width line above and below
│   └─ .frame           centered column, max 1040px, panel color, line on left and right
│       ├─ .head        number + title + "/ section" + "NN ENTRIES"
│       └─ content      rows / cells / projects / gallery
├─ .band.spacer         48px strip filled with dots (between sections)
└─ <footer id="footer"> loaded from /footer/footer
```

- `.band` draws the full-width horizontal line. The last band also draws the bottom line.
- `.frame` is the visible column. `.frame.dotted` fills the frame itself with dots.
- `.spacer` is the dotted strip between sections. It is the only place dots run the full width.
- The last frame closes with two small corner handles on its bottom line.

## Components

**Box with corner handles** `.box`: a dashed border with a 9px square at each corner. The squares are added by a
small script at the bottom of each page (`document.querySelectorAll(".box")`). Boxes need that script to show their corners.

**Dashed lines.** Every dashed line is drawn from an image (`--dash-img`, 6px dash, 6px gap), not the browser's `dashed`
style, so it looks the same everywhere. There is one image per theme because a `url()` cannot read the color variables.
To change the rhythm, edit `--dash-img` (and `--f-dash-img` in `footer/footer.css`). The `6` in the `width` is the dash, and the
tile is dash + gap + 2.

**Section head** `.head`: `01  Title  / slug  ....  06 ENTRIES`.

**Rows** `.rows` > `.row`: date on the left (mono), title and text on the right, dashed line between rows.
`.row.linked` with a `.cover` link makes the whole row clickable (used on the me pages).
`.go-link` is a small arrow icon link (used on the home page, where only the icon is clickable).

**Cells** `.cells`: key / value grid for contact and education.

**Projects** `.projects` > `.project.box`: two-column grid of boxes with `PRJ_01` style labels.

**Buttons** `.btn` (outline) and `.btn.primary` (accent fill): mono, uppercase, 12px, square, icon + label.

**Floating buttons** `.ttt`, `.swmode`, `.lang-th`: square, see-through with a 6px blur, thin border, soft shadow.
They only look glassy when something is behind them.

**Sub-page layout** `.proj`: a sticky left column (`.proj-side`: number, title, date) and a main column (`.proj-main`).

**Photo gallery** `.gallery` > `.shot` with a size class. Sizes are relative to a 900px row, so rows line up
and large photos fill the row:

| Class | Size |
|---|---|
| `s-small` | 300 x 150 |
| `s-small-sq` | 150 x 150 |
| `s-medium` | 600 x 300 |
| `s-medium-sq` | 300 x 300 |
| `s-medium-t` | 225 x 450 |
| `s-large` | 900 x 450 |
| `s-large-sq` | 450 x 450 |
| `s-xlarge` | full width, natural ratio |

Clicking a photo opens `<dialog class="lightbox">` with previous / next. On narrow screens the photos stay at their
real size and are centered.

**Footer** `footer/footer.html`: wordmark, three link columns (Site, Tools, Social), then a dashed line and the copyright
with the resources line. It carries its own colors, so it works on pages that do not load `index.css`.

**Card** (`pages/card.html`, `css/pages/card.css`): a single narrow column, like a link-in-bio page. `.card-box` holds
the portrait and bio, then `.card-group`s (Site, Contact, Social) of full-width `.card-link` rows with an icon and an arrow.

**Course list** (`pages/kkuiccourse.html`): `.row.course` rows grouped by program (`.sec`: IJ, BBA, TM, IA, Free
Elective), with a `.ctype` label (Minor or Free) and a `.status` label (`open`, `close`, `unk` for no data).

**Novels** (`css/novels/novel.css`, body class `novel`):
- The index page shows the wide cover in the hero (`.hero-figure`), then the "Also on ReadAWrite" section, then the
  chapter list as `#chapter-list .row`s. (`.cover-box` is the smaller cover on `200yrs`.) Chapters that are not out yet are shown as closed rows with a `.closed-tag`.
- Chapter pages put the text in `.reader-frame` (a narrow reading column; `.poem` for verse) and end with `.ch-nav`.
- `.g-control` is the floating glass bar on chapter pages: previous, chapter list, next.
- **Chapter list popup** (`js/novel-list.js`): the middle button opens a `<dialog class="chlist">` instead of leaving the
  chapter. It reads the list from the novel's main page (`#chapter-list .row`), so there is nothing to keep in sync.
  "Back to main page" inside the popup is the only way to the index. Add
  `<script src="/js/novel-list.js" defer></script>` to every chapter page. On localhost it opens `/novel/novel.html`,
  because a plain local server does not know the clean addresses.

**PDF viewer** (`js/pdf-viewer.js`): `<div class="pdfview" data-src="/files/pdf/name.pdf"></div>` shows a PDF page by
page with pdf.js (works on phones, where an embedded PDF often shows nothing). It loads pdf.js from cdnjs and turns off
the PDF's own fonts (`disableFontFace`), because Thai text from Canva PDFs comes out garbled otherwise. Used on the
internship / co-op guide.

**Transit Maker** (`webapp/transit/`, body class `transit`): an app frame (list on the left, editor on the right, save
bar at the bottom) inside one wide `.frame`. Its markup and scripts are shared with the Frozen Server 2 admin's Transit
tab, so `css/pages/transit.css` maps the admin's variable names onto the tokens and squares everything off, including
the `ui.js` popups and toasts. The pictures it makes keep their own colours. Networks are kept in `localStorage`
(`kz8.transit`, `kz8.transit.net.<id>`) and move as JSON files; the first visit loads `fs2-network.json`.
The **Screen** tab (public app only, `transit-screen.js`) runs a line as an in-train passenger display: a 1280 × 720
(or 1680 × 720) picture scaled to fit, with its own fixed train-screen colours and Noto Sans Thai (`.ts-*` classes,
line colour in `--tline` so it never clashes with the `--line` token). Its controls use the tokens. The Thai line name,
door sides and announcements are saved in the network (`screen`); viewing preferences stay in `kz8.transit.screen`.

**Parliament** (`webapp/parliament/`, body class `parl`, `/parliament`): the same app frame, but for the House of
Representatives. `data.js` is generated from the election results and event list (elections, party registry, snapshots,
sources); `parliament.js` renders one snapshot at a time: a semicircular dot chart (one dot per seat, party colours, a
neutral grey for appointed seats and dark grey for vacant seats), the party table with `+`/`−` against the previous
election or the previous snapshot, and the changelog for that house. Clicking any dot, legend entry or table row opens
the party dialog. Two switches at the top set the chart order (political spectrum / seat count) and the delta basis.
Deep links use the snapshot id (`/parliament#h25-2019-03-24`).

**Forms** (Link Center, `css/pages/link.css`): 1px square inputs on `--bg`, mono uppercase field labels, accent focus border.

## Breakpoints

| Width | What changes |
|---|---|
| 1048px | corner handles on the last frame move inside the edge so the page does not scroll sideways |
| 860px | hero and sub-page columns stack, grids go to one or two columns |
| 560px | tighter paddings, forms and footer stack |
| 520px | phone adjustments for the hero and rows |

## Rules for new pages

1. Load, in this order: `/footer/footer.css`, `/css/site/mainh.css`, `/css/basic.css`, `/css/site/index.css`. Add any page stylesheet last.
2. Put the three fixed buttons and `<script src="/js/darkmode.js">` right after `<body>`. Use `aria-label`, not `title`, on the theme button (a `title` flashes while loading).
3. Build the page from `.band` > `.frame`. Separate sections with `<div class="band spacer"><div class="frame dotted"></div></div>`.
4. Add the corner-handle script if the page has any `.box`.
5. Load the footer with `fetch("/footer/footer")` into `<footer id="footer">`.
6. Use tokens (`var(--line-2)`, `var(--accent)`), never hard-coded colors, so light mode works.
7. Keep content in the shared fragments where they exist: `fragments/bio`, `fragments/bio-th`, `fragments/portrait`.

## Files at a glance

```
css/site/index.css      the design system (this document)
css/site/mainh.css      heading fonts used with it
css/pages/*.css         one small file per page (link, card, kkuiccourse, love404, kkuicinterncoopguide, election-sim)
css/novels/novel.css    novel index and chapter pages
error/error.css        404 / 403 / 500 extras and accent swaps
footer/footer.css      footer
js/darkmode.js         theme switch
js/novel-list.js       chapter list popup on chapter pages
js/pdf-viewer.js       PDF page viewer (.pdfview)
js/link.js             Link Center
robots.txt             crawler rules (keeps /legacy/ and /api/ out) and the sitemap address
sitemap.xml, .txt      every public page; add new pages here
fragments/             bio, portrait (edit once, shows everywhere)
legacy/                the previous design
```
