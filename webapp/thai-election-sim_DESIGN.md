# Design: Thai election simulator

How the simulator at `/election` looks and why. It is built on the site's "blueprint" design system
(root `DESIGN.md`: thin lines, dashed boxes, small mono labels, sharp corners, one accent colour). This file covers
only what the simulator adds on top. For what the app does, see `thai-election-sim_README.md`.

Styles live in `css/pages/election-sim.css`, loaded after the site stylesheets. Every rule is scoped under `.sim`
(the page's `<body>` class) so nothing leaks into other pages. Map colours and stripe patterns are built in JavaScript
inside `thai-election-sim.html`.

## Principles

1. **The map is the product.** Party colour carries the meaning, and everything else stays neutral grey on the site
   background so it does not compete.
2. **A party's colour stays true.** A close race is never shown by fading the colour. Stripes thin it out instead,
   so a lean seat still reads as that party.
3. **One glance, then detail.** The whole country fits on screen without scrolling. Province names, district numbers
   and other detail appear when you zoom in or switch them on.
4. **Controls stay near what they change.** The map's controls sit in a sticky bar above the map. The side panel
   shows one tab at a time, so the column never grows long.
5. **Thai first.** All UI text is Thai. Mono labels (section numbers, `/ map`, `NOTE`) stay in English, as on the
   rest of the site.

## Colour

### App tokens

Defined in `election-sim.css` on top of the site's theme tokens (`--line`, `--line-2`, `--panel`, `--accent`,
`--dash-img`, …).

| Token | Dark | Light | Used for |
|---|---|---|---|
| `--empty` | `#1b1d21` | `#e4e4de` | District with no result yet |
| `--tie` | `#5d6168` | `#a3a59f` | สูสี (toss-up) and exact ties |
| `--good` | `#4ade80` | `#178a3f` | Gains, "has a majority" |
| `--bad` | `#ff4d5e` | `#c4162a` | Losses, errors, the reset button on hover |
| `--warn` | `#f5b942` | `#a8620a` | Warnings, เสียงปริ่มน้ำ |

### Party colours

- Each party's colour is stored in its data (`S.parties[].color`) and can be changed in the ตั้งค่าพรรค tab.
- Defaults follow Thai Wikipedia's party-colour template, with the owner's overrides:
  ภูมิใจไทย `#23286F`, ประชาธิปไตยใหม่ `#FF5527`, รวมไทยสร้างชาติ `#2D3484`, ไทยสร้างไทย `#5E1198`.
- Known close pairs: ประชาธิปไตยใหม่ and ประชาชน (both orange), and the navy parties (ภูมิใจไทย, รวมไทยสร้างชาติ).
  Check new colours against these.
- Contrast helpers in JS: `isDark(color)` (luminance below 140) picks white or black tints and text on a party colour.

## Drawing a result

A district shows its winner's colour plus up to two overlays. Both can be switched off in the map bar.

| Level | Margin (`result()`) | Default look ("ลายทแยง") | Shade option ("เฉดสี") |
|---|---|---|---|
| ชนะขาด | 5% or more | Solid party colour | Solid |
| ค่อนข้างแน่ | 3% to under 5% | 135° stripes, 78% colour, 22% pale tint | 30% towards the tint |
| เอนเอียง | under 3% | 135° stripes, 30% colour, 70% pale tint | 58% towards the tint |
| สูสี / tie | — | `--tie` grey | `--tie` grey |
| no result | — | `--empty` | `--empty` |

- **Margin stripes:** period 8px (`STRIPE_PERIOD`), widths and tint strength in the `STRIPE` table. The gap is a
  tint of the same colour (lighter on dark colours, darker on light ones), so stripes show on every party.
- **Flip stripes:** a district that changed hands since the comparison election gets 1px lines every 14px
  (`FLIP_LINE`, `FLIP_PERIOD`) running the other way (45°) in a strong tint of the winner's colour. They are thin and
  sparse on purpose, so they do not fight the margin stripes. Outlines were tried for flips and rejected.
- SVG maps use `<pattern>`s generated once per colour, level and zoom (`stripeUrl`, cached, held in a hidden
  `#stripeDefs` SVG). HTML tiles and swatches use CSS gradients (`stripeCss`). Patterns are rescaled with zoom
  (`updateStripes`) so stripes keep the same screen size.
- The legend above the map shows a sample swatch for each level and for a flip, in the current style, using the
  selected party's colour.

## Type

- Site fonts and sizes from `DESIGN.md`. Mono for section numbers, kickers, small labels and figures.
- Numbers use Thai locale formatting with thousands commas (`fmt()`), including vote inputs.
- Text that must stay on one line (party names in tables, figures) uses the no-wrap helpers near the end of the CSS.

## Page structure

```
band  page head: kicker, h1, lede, action groups (mode: ระบายสี / ใส่คะแนน, load, save, share, reset)
band  summary strip: 01 สรุปที่นั่งในสภา · 02 ที่นั่งรายพรรค · 03 ส.ส. เขต รายภาค
band  spacer (dotted)
band  layout grid
      ├─ col-main   04 แผนที่ [view buttons] / map
      │             sticky map bar: palette · groups (zoom + pan | names + numbers | margin + style + flips)
      │             legend, map, hover card
      └─ col-side   sticky tabs, one panel at a time:
                    05 ผลเลือกตั้ง 2026 และการพยากรณ์ · 06 จำลองจัดตั้งรัฐบาล · 07 ส.ส. บัญชีรายชื่อ · 08 ตั้งค่าพรรค
band  spacer
band  NOTE (bullet list)
band  spacer, footer
dialogs: vote entry, message/confirm (replaces alert/confirm/prompt), toasts
```

- Sections follow the site pattern: `.sec-head` with a mono number, an `h2`, and a mono `/ english` tag.
- Layout: `grid-template-columns: minmax(0, 1fr) var(--side)` with `--side: clamp(440px, 28vw, 560px)`.
  The divider between the columns is a `.layout::after` line that runs the full height (z-index 7, above the sticky
  map bar at 6).
- Map bar groups are `.vgroup`s separated by a thin `--line-2` rule. In the square-tile view only the style group is
  left, so its divider is dropped (`.onegrp`).

## Map views

| View | Look |
|---|---|
| แผนที่เขตเลือกตั้ง (real map) | District shapes from `th-districts-2569.json`. Thin district lines, heavier province lines, heavier still between regions, and all of them heavier when zoomed. Enlarged inset boxes (Bangkok and surroundings 3×2, the Chonburi coast two rows tall, …) along one side, each a clipped copy of the districts. A strip above the map is kept free for the zoom menu. |
| แผนที่ช่องสี่เหลี่ยม (square tiles) | One square per district with gaps, grouped by province, and the district number inside when switched on. Sized to fit the whole country on one screen. |
| ตารางรายจังหวัด (province table) | Horizontal bands, one per region, provinces in Thai alphabetical order. Bangkok's 33 districts run along one long band. |

- Zooming goes country → region → province, from the zoom menu in the top-right corner or by clicking a name.
  Other regions turn into plain grey while one is open.
- Province names are hidden at country level and shown when switched on or zoomed in. On the real map, labels are
  sized in screen pixels and pushed apart where they would collide (e.g. ยโสธร / อำนาจเจริญ).
- Hover card: the district, its winner and margin, and the real 2026 result.

## Components

- **Buttons:** every `button` in the app gets the site `.btn` look. Segmented groups (`.seg`) overlap by −1px; the
  hovered one comes forward so its whole border shows. `.primary` uses the accent. The reset button turns `--bad`
  on hover.
- **Palette:** one swatch per party (alphabetical, "อื่น ๆ" last), then สูสี and ยางลบ. The selected swatch opens to
  show its name. สูสี and ยางลบ always show their names.
- **Forecast sliders:** range ±100 points, with − / + buttons at the ends (0.25 per click, 1 with Shift), a typed
  number box, and "จริง x% → y% (±z)" beside it. Ideology sliders use the same pattern.
- **Bars and tables:** thin bars in party colours. The majority line is marked, and tables use the site's dashed
  rules.
- **Dialogs and toasts:** native `<dialog>` styled as a blueprint box with a mono kicker. Never use browser
  `alert`/`confirm`/`prompt`.

## Breakpoints and motion

- `≤ 1080px`: one column. The side panel drops below the map and stops being sticky, the divider line is hidden,
  and the summary strip stacks.
- `≤ 560px`: tighter padding. The map bar spans the full width.
- `prefers-reduced-motion`: the toast animation is turned off. Map zoom animation does not check it yet.
- Check both themes. Light mode changes `--empty`, `--tie` and the shade tint target.

## Rules for changes

- Keep everything scoped under `.sim`. Use site tokens before adding new ones, and add any new token in both the
  dark and light blocks.
- Never encode meaning only by lightness of a party colour; use stripes (or the optional shade mode).
- New party lists use `byName()` order. New per-district visuals must also update the inset copies (`updateTile`).
- When a design rule here changes, update this file. When a feature changes, update the README.
