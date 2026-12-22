# Frozen Server 2: design system

The official website of the Federal Government of Frozen Server 2 (FS2), a Minecraft world. It is a
static site (HTML, CSS, plain JavaScript, no build step for the pages) served from `/frozenserver2/` on
812003.xyz.

The look is **modern institutional**: a government website, not a game fan page. Think of the clean
national portals (GOV.UK, USWDS) with a navy band, white paper, one bright accent, and calm cards.

This is a separate design from the main 812003.xyz "blueprint" system in the root `DESIGN.md`. Do not
mix the two: FS2 is light by default, has rounded corners, and uses shadows.

---

## 1. Principles

1. **Official first.** Every page opens with the official strip, the masthead with the seal, and the
   navy navigation bar. A visitor should always know this is the government's site.
2. **One accent.** The world blue `#56ccff` (the color of the snowflake emblem) marks active navigation,
   key actions, and focus on dark surfaces. Neutral dividers and borders structure the rest of the interface.
   Department colors appear only where a department is meant (labels, swatches, news types).
3. **Light by default.** White paper, deep-navy text. Dark mode uses lightly blue-tinted charcoal and exists only when the reader picks it with
   the theme button. It is never taken from the system setting.
4. **Bilingual, English-led chrome.** Navigation, buttons, and labels are in American English. Thai sits
   next to it as a second line (`<span>` under a title, `.th` under a card name), never replacing it.
   Wiki articles are the exception: their content is Thai.
5. **The name never breaks.** "Frozen Server 2" is always kept on one line (`glue()` in `js/fs2.js`
   swaps the spaces for no-break spaces). Very large titles may still break as "Frozen / Server 2".
6. **Data, not markup.** Lists that change (news, laws, announcements, elections, addresses, departments,
   maps, wiki) live in `_admin/*.json` and are built into `data/*.js`. Pages render them with JavaScript.
   Nobody edits `data/*.js` by hand.
7. **Quiet motion.** Short color and background transitions (0.12 to 0.2 s). The department marquee,
   atlas carousel, and one-time home stats animation respect `prefers-reduced-motion`.

---

## 2. Files

| What | File |
|---|---|
| Design tokens, chrome, every shared component | `css/fs2.css` |
| Wiki only (layout, article, infobox, tools) | `css/wiki.css` |
| Old one-page site, kept for reference, not linked | `html/fs2.html` + `css/index.css` |
| Chrome (strip, masthead, navbar, breadcrumbs, footer, back-to-top), theme, news list, departments | `js/fs2.js` |
| One script per data page | `js/announcements.js`, `js/elections.js`, `js/laws.js`, `js/addresses.js`, `js/map.js` |
| Wiki app and its text renderer | `js/wiki.js`, `js/wiki-render.js` |
| Built data (never edit) | `data/*.js` |
| Sources of the data, the local admin, backups | `_admin/` (never uploaded) |
| Admin pages | `_admin/admin.html` (News), `_admin/data.html` (the other data tabs), `_admin/transit.html` (Transit) |
| Admin server, saving and checks | `_admin/admin.mjs`, `_admin/sets.mjs`, `_admin/build.mjs` |
| Admin popups and toasts | `_admin/ui.js` |
| Transit drawing tools | `_admin/transit-render.js` (signs), `transit-map.js` (network map), `transit-overview.js` (line posters), `transit-editor.js` (map editor) |
| Icon list for the map editor | `_admin/fa-icons.json` (Font Awesome Free 6.7.2, CC BY 4.0) |
| Full-size originals | `_originals/` (never uploaded) |

`.htaccess` at the site root blocks `_admin` and `_originals` with a 403, in case they are uploaded by
mistake.

### Pages

| Page | File | `data-page` | Data it loads (besides `news`) |
|---|---|---|---|
| Home | `index.html` | `home` | departments, laws, addresses |
| News | `news.html` | `news` | |
| Government overview | `government.html` | `gov` | departments |
| Announcements | `announcements.html` | `gov` | departments, announcements |
| Elections | `elections.html` | `gov` | elections |
| Laws | `laws.html` | `gov` | laws |
| Addresses | `addresses.html` | `gov` | addresses, maps |
| Map | `map.html` | `map` | addresses, maps |
| Wiki | `wiki.html` | `wiki` | wiki |

Every page loads `data/news.js` (the chrome shows the latest entry date, and the wiki home uses it for
"In the news" and "On this day").

`data-page` on `<body>` tells `js/fs2.js` which navigation item gets `aria-current="page"`.
The four Government sub-pages share `gov`, so the Government tab stays lit on all of them.

---

## 3. Color

### Tokens

Defined on `:root` (light) and `:root[data-theme="dark"]` in `css/fs2.css`.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--bg` | `#ffffff` | `#141619` | page background |
| `--surface` | `#ffffff` | `#1e2024` | cards, tables, inputs |
| `--elev` | `#f2f6fb` | `#191b1e` | tinted bands and secondary surfaces |
| `--line` | `#dfe6f0` | `#33363a` | dividers inside cards |
| `--line-2` | `#c8d3e3` | `#41444a` | card and input borders |
| `--text` | `#0e1c3a` | `#eeeeee` | main text |
| `--soft` | `#2c3b57` | `#cccccc` | secondary body text |
| `--muted` | `#52627d` | `#aaaaaa` | captions, meta, Thai second lines |
| `--navy` | `#12274d` | `#17191d` | primary buttons, table heads and information panels |
| `--navy-deep` | `#0b1a36` | `#111318` | official strip, footer, dropdown menus and dark-mode page heads/navbar |
| `--accent` | `#56ccff` | `#56ccff` | the one accent (see principle 2) |
| `--accent-text` | `#0a63a8` | `#56ccff` | accent text on the page background |
| `--link` | `#0b5cab` | `#56ccff` | links, "Read more", focus outline |
| `--shadow` | light single-layer shadow | none | cards, tables |

Rules:
- `--accent` is too light for text on white. Use `--accent-text` or `--link` for words.
- On navy, text is white (`#fff`) or white at 70 to 82% for secondary lines, never `--muted`.
- Text on an `--accent` fill is navy `#0b1a36` / `#101d33`, never white.
- Dark mode uses lightly blue-tinted charcoal surfaces and borders while retaining cyan interactive
  highlights and meaningful category colors. Hero and photograph overlays have the same subtle cool tint.

### Department colors

From the colour table of the Flags and Symbols Act. They live in `_admin/departments.json` and become CSS
variables `--d-<key>` at runtime (light, plus `colorDark` where the light color is too dark on navy).

| Key | Department | Light | Dark |
|---|---|---|---|
| `fed` | Federal Government (FS2Fed) | `#56ccff` | |
| `doed` | Department of Education | `#d12a28` | |
| `dot` | Department of Transportation | `#28292d` | `#9aa3b2` |
| `dt` | Department of the Treasury | `#0dcb67` | |
| `dod` | Department of Defense | `#02514a` | `#2f9c8c` |
| `cb` | Central Bank | `#fcba03` | |
| `lo` | Lottery Office | `#fc728b` | |
| `wa` | World Archives | `#2556a1` | `#5b8fe0` |
| `pp` | People's Parliament | `#7f30bd` | `#a566e8` |
| `cc` | Central Court | `#f16d33` | |

### News types

The six news tags reuse department colors so the meaning carries over.

| Tag | Token | Color | Icon |
|---|---|---|---|
| `version` | `--t-version` | `#0dcb67` (Treasury green) | `code-branch` |
| `law` | `--t-law` | `#7f30bd` / dark `#a566e8` | `scale-balanced` |
| `world` | `--t-world` | `#56ccff` | `earth-asia` |
| `gov` | `--t-gov` | `#2556a1` / dark `#5b8fe0` | `landmark` |
| `court` | `--t-court` | `#f16d33` | `gavel` |
| `build` | `--t-build` | `#fcba03` | `cube` |

### Fixed colors outside the tokens

- Map backdrop `#0b1a36`. Map pins white with a navy ring; the selected pin is pink `#ff2d78`.
- Wiki: red link `#c0392b`; `:::warning` box edge amber `#e0a100`; `:::tip` box edge green `#0dcb67`.
- Law status chips: current = `--t-version`, decree = `--t-court`, replaced = grey `#9aa3b2`.

---

## 4. Type

- **Family:** `Inter` for Latin, `Noto Sans Thai` for Thai, both from Google Fonts (weights 400, 500, 600, 700).
  One stack, `--sans`, everywhere. There is no serif and no monospace in the chrome
  (`ui-monospace` is used only for `code` inside wiki articles).
- **Body:** 16.5px, line-height 1.65. Wiki article text: 17px (adjustable by the reader), line-height 1.95,
  because Thai needs the extra height.
- **Headings** are bold (700) with tight negative letter-spacing, and fluid with `clamp()`:

| Role | Size | Tracking |
|---|---|---|
| Hero title (`.hero h1`) | 46 to 92px | -0.045em |
| Page title (`.page-title h1`) | 36 to 58px | -0.035em |
| Section title (`.sec-head h2`) | 30 to 46px | -0.03em |
| Wiki article title | 32 to 46px | -0.03em |
| Card title | 19px (large card 26px) | -0.02em |

- **Section titles.** Use a single, natural heading in the primary text color, such as "Need something? Start here."
  or "How our government works".
- **Labels** (`.mono`, footer column heads, table heads, eyebrows): 13 to 14px, weight 600, sentence case.
  Despite the name, `.mono` uses the sans font.
- **Numbers** in dates, counts, and stats use `font-variant-numeric: tabular-nums`.
- **Eyebrow:** a small muted bilingual category label above a section title.

---

## 5. Layout

- **Container:** `.wrap` = `min(1180px, 100% - 48px)`, centered (32px gutter under 760px).
- **Radius:** `--r: 6px` for cards and buttons, 8 to 10px for wiki cards and dialogs, 50% for the seal and
  carousel buttons. Indicators (`.tag`, `.dept`, `.status-chip`, `.branch .abbr`) have square corners;
  supplemental chips (`.chips span`) have a 4px radius.
- **Section rhythm:** `section.block` has 104px top padding (76px on phones). Every other section is
  `.tint`: an `--elev` band with lines above and below, so white and pale-blue bands alternate.
- **Section head:** `.sec-head` holds the eyebrow, the `h2`, an optional lead paragraph
  (`max-width: 58ch`), and a "more" link pushed to the right.
- **Reading width:** paragraphs are capped around 54 to 70ch.

### Breakpoints

| Width | What changes |
|---|---|
| 1000px | 4-column cards become 2, stats become 2 columns, two-column sections stack, footer becomes 2 columns |
| 760px | Single column, navbar becomes a horizontal scroller, the "Latest news" button hides, data tables turn into stacked rows, sticky filters stop sticking |
| 520px | `.nw` (no-wrap) text is allowed to wrap |
| Wiki 1180px | Contents column moves above the article |
| Wiki 860px | Infobox stops floating and sits above the text, wiki bar wraps |
| Wiki 600px | The text tabs (Read, Cite) hide; the Tools menu stays |

---

## 6. Page chrome

All of this is injected by `js/fs2.js` into empty placeholders, so every page gets the same header and
footer from one place.

```html
<body data-page="news">
  <a class="skip" href="#main">Skip to content</a>
  <header id="top"></header>          <!-- strip + masthead + navbar -->
  <main id="main"> … </main>
  <footer id="foot"></footer>
  <script src="data/….js"></script>
  <script src="js/fs2.js"></script>
</body>
```

1. **Official strip** (`.gov-strip`): navy-deep, 13px. Flag icon and "An official website of the
   **Federal Government of Frozen Server 2**".
2. **Masthead** (`.masthead`): white. The seal (`img/dept/fed.png` in a 58px circle with a neutral ring),
   "Frozen Server 2" and the line "Federal Government · รัฐบาลกลางแห่ง Frozen Server 2". The theme
   button sits on the right.
3. **Navbar** (`.navbar`): navy, sticky at the top. Items: Home, News, Government
   (with a dropdown: Announcements, Elections, Laws, Addresses), Map, Wiki. Each has a small monochrome icon.
   The current page gets a lighter background and an accent underline. A "Latest news" button
   (accent fill) sits on the right. The dropdown opens on hover (with a short close delay), on the arrow
   button, and closes on Escape, outside click, scroll, or resize. Its height is written to `--nav-h` so
   sticky elements below can sit under it.
4. **Page head** (`.page-head`, every page except Home and the wiki): navy band with breadcrumbs
   (`<div id="crumbs" data-here="News" data-parent="government.html" data-parent-label="Government">`),
   a title and a lead paragraph.
5. **Footer**: navy-deep. Seal and name, three link columns (Government,
   Services, This site), then the base line with copyright ("under the license to Triangle"), the
   archive address, and credits.
6. **Back to top** (`.ttt`): a 44px navy square bottom-right that appears after 600px of scrolling.

### Theme

- An inline script in `<head>` reads `localStorage["fs2-theme"]` and sets `<html data-theme>` before
  the CSS loads, so there is no flash.
- The masthead button switches `light` and `dark` and saves the choice. With nothing saved, the site is light.

---

## 7. Components

### Buttons
- `.btn`: outlined navy, 6px radius, 15.5px semibold. Hover fills navy.
- `.btn.primary`: solid navy. On navy or photo backgrounds (`.navbar`, `.hero`) it becomes accent-filled
  with navy text.
- `.btn.sm`: smaller padding. Group buttons in `.btns` (12px gap).
- In the hero, outline buttons are white at 55% and fill with white 14% on hover.

### Hero (Home only)
Night photo of the world (`img/web/hero-night.webp`) under a navy gradient that fades from left to right,
with a large title, English tagline, and buttons.
The stats card (`.stats`) overlaps the bottom of the hero by 82px on a pale `--elev` band.

### Stats
`.stats`: one white card with a thin neutral border, five equal cells split by lines. Big number (34 to 52px)
and a muted label. The home stats show world age, nations, cities, players, and buildings
(from the address directory). Digits roll upward from zero together over 1.3s
on page load when motion is enabled. Two columns under 1000px.

### Department marquee
`.depts`: the "Our departments" heading above logos and abbreviations scrolling sideways, grey and faded until hovered,
with faded edges (CSS mask). Pauses on hover. With reduced motion it becomes a static wrapped list.

### Cards
- `.card`: white, 1px line, 6px radius, light shadow. A simple monochrome icon (`.ico`) where helpful,
  title, Thai line (`.th`), muted text, and a "go" link at the bottom. Linked cards turn their
  border navy on hover.
- Use `--card-pad` (24px desktop, 20px on phones) for standard card insets on all four sides.
  Smaller cards use `--card-pad-compact` (20px desktop, 16px on phones).
- `.card.lg` spans two columns with the same padding. `.card.photo-card` uses actual FS2 photography
  with a gradient fading upward from the bottom and white text with a shadow. Its icon and heading align at the top with the other service
  cards, while the link stays at the bottom. The home map and wiki cards use photographs of Hanyang
  and BLACKPINK City.
- Grids: `.cards` (4 columns), `.quick` (5 columns on Government), `.vm` (2 columns), `.nations`,
  `.branches` (full-width Executive panel, Legislative and Judicial side by side below).

### Labels (one style everywhere)
News category tags (`.tag`), department and law type labels (`.dept`), law status indicators
(`.status-chip`), and branch abbreviations (`.branch .abbr`) use square corners, a colored border,
a solid strip at the left, and the theme surface behind the text. The color `--c` comes from the
news category, department, law type or status. Announcements use the same label style for the
issuing department. `.chips span` uses subdued neutral backgrounds for supplemental information.

### News
- **Home:** `.entries` card with alternating neutral row backgrounds, thin dividers and a meta column
  (date, FS2 date, tag), followed by the title, English line and excerpt. Entry titles share the same
  size. On phones the metadata sits above the content.
- **News page:** sticky `.controls` bar under the navbar (type filters, search, count), year tabs, and
  compact `.row-btn` rows (date, tag, title, chevron) with alternating backgrounds that expand into
  `.row-body` details.
- **Dates** are shown twice: the real date (`Jun 15, 2025`) and the FS2 calendar date (`Jun 15, 5`,
  stored as `DD.MM.YYYY`).

### Filters
`.filters button`: square-edged buttons with a colored border and solid left strip, matching the
indicator labels. Category, law type, law status and department filters reuse their indicator colors.
Other filters use a neutral color. Selected = `aria-pressed="true"`, solid navy fill (accent fill
in dark mode), with the left strip matching the contrasting text color.
Counts sit in a small `sup`.

### Data tables
`table.data` inside `.table-wrap`: sentence-case white header text on navy, 16 to 20px cell padding,
alternating surface and pale blue-gray rows, and a distinct hover tint. Column classes set widths
(`.c-date`, `.c-title`, `.c-by`, `.c-doc`, `.c-type`,
`.c-status`, `.c-addr`, `.c-name`, `.c-owner`, `.c-loc`). Under 760px each row becomes a stacked block
and the header hides.

### Facts list
`.facts-card` with `.facts` rows: a muted label on the left, the value in bold on the right, and an
optional small muted note under it. Thin horizontal lines divide the rows.

### Vision box
`.vision`: navy panel with a simple heading, the statement in 22px white,
and a smaller translation under it.

### Government page parts
- `.branch` cards list departments with logos and abbreviations, with thin neutral borders and standard
  card padding. Executive spans both columns and lists departments in a two-column grid that grows with
  the data. Legislative and Judicial have equal heights underneath. On phones all panels and department
  lists stack in one column. The final department row has no extra bottom padding.
- `.emblem`: the emblem directly on the section background beside its explanation. `.formula`: the emblem built from its
  parts, with `+` and `=` operators.
- `.dept-emblems`: grid of department logos with names and meanings.
- `.swatches`: color chips with name and hex, for the official color table.
- `.specs`: figures of the official lockups and their rules.

### Galleries and carousel
- `.gallery`: 3 (or 2 with `.two`) photo tiles, 16:9, caption on a dark gradient, slight zoom on hover.
- `.carousel` (Home atlas): one large slide in the middle, neighbors half-visible, blurred and faded;
  loops; prev/next round buttons and dot indicators (the current dot stretches into a pill). Under 700px
  slides are wider and the arrow buttons hide.

### Elections
The election page uses a two-column layout. The main column displays the election count beside its heading and
lists `.election` cards with separate Gregorian and FS2 dates, the outcome, candidate vote bars,
recorded votes and percentage, and links to available wiki election articles. An elected candidate
gets a text label. Revision links on affected cards point to a compact historical note below the results.
Tied or otherwise unresolved results show their status, and Vote No is a ballot
option. The sidebar contains the next scheduled election, current election rules and a chronological
stacked vote-share chart that uses the candidate colors and links to the corresponding result cards.
The columns stack below 1000px.
The CMS accepts an optional confirmed winner and result note for elections resolved through an official
determination, such as a runoff.

### Laws

The register opens on legislation in force. Its compact toolbar offers In force, Upcoming, Archive
and All documents, with a bilingual title/version/date search and a type selector. All documents
preserves existing links using `#all`. Current legislation is grouped by legal type, law family and
edition, with expandable version histories. Archive and all-document views are chronological.
Thai law titles link to their wiki articles where available, while the official PDF remains a
separate button. Promulgation and effective dates appear in their respective Gregorian and FS2
calendars. Status chips identify archived and upcoming instruments and the register links explicit
replacement and repeal relationships. Small colored law-type markers use the same palette as the
category chips. PDF actions use a blue document icon, and historical lists alternate surface and
pale tinted backgrounds. Rows stack on mobile.

Legal status is resolved from the published record, its effective date and explicit relationships.
The shared `js/law-register.mjs` also supports the CMS. Current legislation retains its existing
status during the transition to Constitution No. 2. Private draft law records are excluded from
public exports.

Once the published full Constitution (family `const`, edition 2) is in force, the current-laws
view automatically groups its instrument types under the headings Constitution, Federal legislation,
Executive instruments and Member-state legislation. Legacy types continue to appear within the
appropriate section during the transition. Headings use their plain names without tier numbers.
Until the second Constitution is in force, the existing type-based layout remains in use.

### Addresses and map
- `.tp` small outlined buttons ("Copy /tp", "Map").
- `.mapdlg`: a `<dialog>` with the city map, pixel-sharp at zoom (`image-rendering: pixelated`), and a
  pulsing pink pin for the chosen address.
- Map page: `.viewer` (drag and zoom tiles), city boxes `.cbox` with an accent label,
  pins `.mpin`, zoom controls `.vcontrols`, coordinate readout `.vread`.
- At a mapped T-junction on the same level, the through road's fill covers the end of a higher-class branch.
- A public station marker uses the station's main entrance. Its line panel lists the named entrances for directions.
  Extensions appear as indented branches attached to their configured main-line junction. The main line
  continues past each branch, and a shuttle's label identifies the station where riders change. The map
  paths and routing share the same extension topology as the transit diagrams. The panel uses a thin,
  continuous rounded connector aligned to the branch station centers, with a lighter color for planned
  or otherwise unopened branch sections. Loop services display their main stops starting at 01, while
  preserving the stored cyclic order. Continuation controls above and below the list jump to its
  opposite end. Incomplete loops are labeled partially open.
  In Land & Roads, stops can share a named door. Merging doors reassigns those stops and preserves their track points.
  **Use existing address** makes a door follow an address pin, with one shared marker while transit is visible.
- The public map and Land & Roads editor draw zebra crossings as closely spaced, flat stripes across the road.
  Use pale paint on colored surfaces and muted blue-gray on white or light-gray streets in the light palette.
- In the Land & Roads map toolbar, **Dim roads** sits beside the basemap selector. It saves locally and sets
  road fills to 40% opacity while keeping road edges, nodes, and zebra crossings fully opaque.
- In the Land & Roads editor, search leads the sidebar when nothing is selected. An address inspector starts
  with the house number, city, and linked street or soi. Place details and plot fields follow, while the
  approach road and entrance coordinates live under Routing and location. Road inspectors put type and name
  above access settings and open Segments and nodes when a segment is selected on the map.
- The place card uses the site surface behind the Font Awesome place icon, the place name, Thai name and linked address.
  Directions, Start here and Copy /tp pair round icon backgrounds with labels. Directions uses the solid blue treatment.
  Compact rows show ownership and coordinates. On narrow maps, the sheet opens with the header and actions
  visible. Tap or swipe its handle to show the details and any linked articles or transit lines.
- The road card shares the place card header and uses separate rows for road type, direction and status.
- City flags (`.flag`): 24 by 16px with a hairline ring.

### Focus and states
- `:focus-visible` = 3px `--link` outline, 2px offset. On navy, the outline is the accent.
- Selected or current items use `aria-current` / `aria-pressed` / `aria-expanded`, and the CSS styles those
  attributes, so the visual state and the accessible state can't disagree.

---

## 8. The wiki

The wiki is an app inside `wiki.html`. `js/wiki.js` reads `?a=`, `?c=`, `?q=`, `?all`, `?recent`,
`?random`, `?links=` and draws the right view. `js/wiki-render.js` turns article text into HTML and is
shared with the admin preview, so both always look the same.

- **No page head.** A slim white `.wbar` replaces the navy page head: the wiki logo ("Frozen Server 2
  Wiki" / สารานุกรมโลก), the search box with suggestions, and a Random button.
- **Home:** `.welcome` panel (article count), featured article, category cards
  (`.ccard`), article cards (`.acard` with thumbnail), "Did you know", "In the news",
  "On this day", recently updated.
- **Article:** title and English title, then tabs (Read, Cite, Tools menu with text size). Contents list
  (`.wtoc`) sticky in a 240px left column, numbered 1, 1.1, 2. The text (`.wbody`) with the infobox
  (`.winfo`, 320px) floated right into it. References, see also, outside links, the navbox of all
  categories, and the "last edited" line at the bottom.
- **Infobox:** navy header with the Thai title, pictures (side by side, or full
  width one under another with `layout: "stack"`), and label/value rows. A label starting with `#` is a
  section header row on `--elev`.
- **Text styles:** `h2` with a line under it, `h3`, `h4`; links underlined in `--link`; red links for
  missing articles; `.callout` boxes (note = accent edge, warning = amber, tip = green); `.hatnote`;
  footnote numbers; tables with lines on every cell (short code cells never wrap); figures with captions,
  floated `{right}` / `{left}`, and galleries.
- **Link previews:** hovering a link to another article shows its title, picture, and summary.

How to write articles: the `wiki-guide` article in the wiki itself, and the how-to panel in the admin
Wiki tab. Writing rules for articles are in that guide (Thai content, full law names at first mention,
station names in Thai, dates as `3 พฤษภาคม 2023` and FS2 dates as `DD.MM.YYYY`).

---

## 9. Imagery

| Folder | Content | Format |
|---|---|---|
| `img/dept/` | Department logos (square, `fed.png` is also the seal and favicon) | PNG, 200px or larger |
| `img/emblem/` | The snowflake, its two arrows, and the official lockups | SVG, WebP |
| `img/flag/` | City and world flags | WebP |
| `img/map/` | City maps (2 pixels per block) and the world `tiles/` | WebP |
| `img/web/` | Site photos: hero, atlas slides, buildings | WebP |
| `img/wiki/` | Wiki pictures, uploaded through the admin | WebP |

- Photos are screenshots of the world. Use WebP, about 1400px wide for content, smaller for cards.
- Pixel art (flags, maps) is scaled up with nearest-neighbor so blocks stay sharp; never blur it.
- Photo cards and hero images always get a dark overlay behind white text.
- Every image has `alt` text; decorative ones use `alt=""`.

---

## 10. Icons

Font Awesome 6 (kit `d68c00e31a`), solid style, written as `<i class="fa-solid fa-… " aria-hidden="true"></i>`.
Icons are always paired with a text label; an icon-only button gets an `aria-label`. External links get
the small `arrow-up-right-from-square` icon (`.ext-i`).

---

## 11. Content rules

- **Voice:** plain, short, official but friendly. American English spelling and short sentences.
- **Names:** "Frozen Server 2" in full in titles (FS2 is fine in tight spots). The government is the
  "Federal Government of Frozen Server 2" (FS2Fed): the whole government, not the president.
- **Thai:** given as a second line, not as a replacement, except in the wiki.
- **Dates:** `Mon D, YYYY` in the chrome, plus the FS2 date where the source has one.
- **Page titles:** `<Page> — Frozen Server 2` (Home: `Frozen Server 2 — Federal Government`).
- **Meta:** each page has a description, the shared `og:image`, `theme-color` `#12274d`, and
  `color-scheme: light dark`.

---

## 12. Data and publishing

```
_admin/<set>.json  --(admin save, or node _admin/build.mjs)-->  data/<set>.js  -->  page script
```

- Sets: `news`, `announcements`, `departments`, `laws`, `elections`, `addresses`, `maps`, `wiki`.
  `transit` (and its plans) is saved and checked the same way, but has no `data/` file: it stays in the admin.
- Edit them in the local admin: run `_admin/admin.bat`, open http://localhost:4174/admin. It validates
  each save, keeps a backup in `_admin/backups/`, rebuilds the `data/*.js` file, and lists what to upload.
- Each built file sets a global (`window.FS2_NEWS`, `window.FS2_DEPTS`, …) that the page script reads.
- **Upload with FileZilla:** the changed `data/*.js`, new pictures, and any changed `.html`, `css/`, `js/`.
  **Never upload `_admin/` or `_originals/`.**

---

## 13. The admin

A local tool, served by `node _admin/admin.mjs` on http://localhost:4174 (127.0.0.1 only). It also
serves the site itself at `/`, so its previews use the real `css/fs2.css` and `js/wiki-render.js`.
None of it is uploaded.

### Look

The admin reuses the site's tokens and buttons (`css/fs2.css`), in a denser, app-like layout:

- **Top bar** (`.adm-top`): navy-deep with a 3px accent bottom edge, the seal and "FS2 Admin", then the
  tabs: News, Announcements, Departments, Laws, Elections, Addresses, Maps, Wiki, Transit. The current
  tab is an accent-filled pill with navy text; the others are white at 80%. On the data tabs, "Open page" on the
  right opens the matching public page.
- **Work area:** the page fills the window (`100dvh`, no page scroll) on an `--elev` background.
  A list on the left (white; 360px on News, 400 to 560px on the data tabs, 320px on Transit; search box on top, the current item marked with a 4px accent
  bar on its left) and the editor on the right, scrolling on its own.
- **Save bar** (`.adm-bar`): pinned to the bottom of the editor, white with a soft upward shadow. It holds
  the state ("All changes saved", or what is unsaved), messages, the list of problems, and the buttons
  (Duplicate, Delete in red, Save changes in navy).
- **Editor parts:** small-caps section titles (13px, `--muted`), fields with a 13 to 14px semibold label
  over the input, inputs with a 1px `--line-2` border and 6px radius, focus = 3px `--link` outline.
  Optional parts fold away in `<details>` cards.
- **Help panels** (`.card2.how`): numbered steps, then folded "good to know" and warning lists. The Maps
  tab and the Wiki tab have one each.
- **Wiki editor:** text box and live preview side by side (`.wk-split`), a formatting toolbar, info box
  pictures as 240×160 thumbnails beside their caption, and fact rows as single lines (label, value, move
  up, move down, remove).
- **Lists of an entry** (`.items`): date in small caps, a sharp category label, and the title.

### Popups (`ui.js`)

The admin never uses the browser's `confirm()`, `alert()` or `prompt()`. `ui.js` sets `window.ui`:

- `ui.confirm(text, { title, ok, danger })`, `ui.alert(...)`, `ui.prompt(...)`: a centered dialog,
  12px radius, a round icon at the top left, the action buttons at the bottom right. The OK button is
  blue `#1d4fb8`; with `danger` the icon and button turn red `#b3261e`. The backdrop is navy at 42% with
  a slight blur.
- `ui.toast(text, { kind: "ok" | "error" | "info", ms })`: a dark navy card (`#14213a`) at the bottom
  right with a colored left edge and icon (green ok, red error, blue info) and a close button. It goes
  away after 3.5 s (7 s for errors), and waits while the mouse is over it.
- `ui.guard(() => isDirty)`: with unsaved changes, a click on a link that leaves the page asks "Leave
  without saving?" in this popup. The page's own `beforeunload` must skip when `ui.leaving` is true. A
  reload, closing the tab or typing an address still shows the browser's "Leave site?" box: browsers do
  not let pages restyle it.

These popups carry their own colors (they also run on pages without `fs2.css`), so they are the one place
in the admin that does not use the tokens.

### Transit

The Transit tab (`/admin/transit`) edits `_admin/transit.json`: stations, lines, and line-diagram signs.
**It is not published on the FS2 website**; it makes pictures.

The tool itself (`transit-*.js`, `fa-icons.json`, and the popups `ui.js`) lives in `webapp/transit/`, where it is
also the public **Transit Maker** (812003.xyz/transit) in the main site's blueprint design. The admin serves those
same files at `/admin/…`, so there is one copy. Every admin save rewrites `webapp/transit/fs2-network.json`, the
example the public app starts from. The public app's look is in the root `DESIGN.md`.
The public app also has a **Screen** tab (`transit-screen.js`, not in the admin) that plays a line as an in-train
display. It saves an optional top-level `screen` key in the network (`{ ticker: [...], lines: { CODE: { th, doors:
{ stationId: "left" | "right" | "both" } } } }`); the admin's `prepare()` keeps it as it is, so files go both ways.

- **Views** (a 4-way segmented switch at the top of the list): Signs, Lines, Stations, Map.
- **Lines:** code, name, color, kind (FMRT or intercity), loop, level (underground, ground, elevated), and
  the stops in order, each with its number, status (open, under construction, planned, closed) and
  optional extension name. List items show the line code on a chip in the line's color.
  A line's "Set every stop to" menu changes the status of all its stops at once (for a planned line).
- **Stations:** English and Thai names, an optional label for signs (`|` = new line), footpath links.
- **Signs** (`transit-render.js`): a one-line strip or loop, drawn as Minecraft map art at 128 pixels per
  block, sized in blocks. Shown pixel-sharp on a checkerboard board; downloads as PNG (for image2map) or
  SVG. Two style presets: Default and Legacy.
- **Line overview** (`transit-overview.js`): a bigger poster of one line top to bottom, in the network
  map's style, with optional "you are here", Thai names, and the legend; PNG or SVG.
  - **Station names** (`names`): on two columns, outside the line (default) or inside it, between the
    columns; on one column the same setting reads "Right of the line" / "Left of the line". The other
    lines, footpaths and branches go on the opposite side. With names inside, the gap between the
    columns is sized to the longest names.
  - **Top-left stop** (`top`, loop lines only): the stop the poster starts from; the rest of the loop
    follows in order (also with "Run the line the other way").
- **Map** (`transit-map.js`, `transit-editor.js`): the whole network diagram, placed entirely by hand.
  Lines keep to 0°, 45° and 90° with rounded corners; interchanges are pills; planned and
  under-construction parts are faded; extensions are drawn as outlined lines. Tools: Select (V), Station
  (S), Area (A, water and land), Stroke (L, roads and rivers), Text (T), Icon (I, from `fa-icons.json`).
  The map has its own background `#f8f7f5` and ink `#111111`, and exports at 2× for screens.
- **Map legend** (`legend()` in `transit-map.js`, settings in `map.legend`): Intercity, then FMRT, then
  Information, on one row when they fit; past the right edge (60 px margin) a block wraps onto a new row.
  - Every bar in a group is one width: **Line length** (`barW`, default 300), or longer when a name
    needs it.
  - **Extensions** (`extPos`): beside their line on the same row (default) or on rows under it. A line
    and its extensions always stay in one column.
  - **Lines per column** (`perCol`): 0 = Auto, otherwise a fixed number. Auto uses the fewest rows
    (most columns) that keep all the groups and Information on one row; the gaps between blocks shrink
    from 176 px down to 96 px to make room, and any space left goes back into them. If nothing fits on
    one row, each group takes the fewest rows that fit.
  - "Stretch across the bottom of the map" (`boxWide`) centres the legend in the band.
  - The canvas grows downward when the legend needs more room (`settings()` raises `h`, rounded to the
    grid).
- **Plans:** other copies of the network (for example future extensions), each in
  `_admin/plans/transit-<name>.json`, picked in the dropdown at the top of the list. A plan is marked in
  purple (`#7a5ad8` border on `#f4f0ff`) so it is never mistaken for the main network. A new plan starts
  from the open network or from a blank canvas.

## 14. Do and don't

Do:
- Add new pages by copying an existing one: same `<head>`, `data-page`, `#top`, `#crumbs`, `#main`,
  `#foot`, and `js/fs2.js` last.
- Use the tokens. A new component should look right in both themes without extra rules.
- Give department-related things the department color through `--c` or `--d-<key>`.
- Keep the accent for active navigation, key actions, focus indicators, and meaningful markers.

Don't:
- Add a second accent color or gradients other than the dark photo overlays.
- Put `--accent` text on white, or `--muted` text on navy.
- Add decorative stripes to cards or headings.
- Follow the system dark mode automatically.
- Hard-code lists in HTML that already exist in `_admin/*.json`.
- Split "Frozen Server 2" across lines.
