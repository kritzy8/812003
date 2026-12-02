# Design system: "blueprint"

The look of 812003.xyz after the redesign. Thin lines, dashed boxes with corner handles, small mono labels,
sharp corners, and almost no color except one accent. Inspired by Cloudflare and Raycast.

Everything below lives in one stylesheet: `css/site/index.css`. Pages only add small extras of their own
(`css/pages/link.css`, `error/error.css`, `footer/footer.css`).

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
| 404 / 403 | `error/404.html`, `error/403.html` |
| Footer (shared) | `footer/footer.html` + `footer/footer.css` |

Not redesigned yet: `wsp2023`, `my_midnight`, `valentine`.
The previous design is kept in `legacy/`.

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
| `--faint` | `#62656d` | `#8a8c91` | mono labels, placeholders |
| `--accent` | `#56ccff` | `#0699d9` | links, icons, primary buttons |
| `--accent-ink` | `#001018` | `#ffffff` | text on an accent fill |
| `--hover` | white 3.5% | black 3.5% | hover tint |
| `--pink` `--grey` `--purple` `--green` | | | headline words only |

The 403 page swaps the accent for red (`#ff4d5e` dark, `#c4162a` light) with class `forbidden` on `<body>`.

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
css/pages/link.css      Link Center extras
error/error.css        404 / 403 extras
footer/footer.css      footer
js/darkmode.js         theme switch
fragments/             bio, portrait (edit once, shows everywhere)
legacy/                the previous design
```
