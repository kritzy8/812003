---
name: thai-election-sim
description: How to work on the Thai election simulator (webapp/thai-election-sim.html, served at 812003.xyz/election). Use when changing its map views, margin/flip stripes, forecast (พยากรณ์) sliders, ideology model, party list, colours, province table, insets, or its README.
---

# Thai election simulator

A single-page, client-side simulator of a 400-seat Thai House election: paint districts by party, or type votes,
then see seats, coalitions, a party-list estimate and a forecast. UI text is Thai; code comments are English.
It belongs to the 812003.xyz site, so the site rules (`.claude/skills/812003-site/SKILL.md`, `DESIGN.md`) also apply.

**For what the app does, read `webapp/thai-election-sim_README.md`.** This file says how to change it safely.
**For how it looks, read `webapp/thai-election-sim_DESIGN.md`.**
When a feature, default or rule changes, update the README in the same task; when the look changes, update DESIGN.

## Files

| Path | What it is |
|---|---|
| `webapp/thai-election-sim.html` | The whole app: markup, data and vanilla JS in one file (~8,500 lines, prettier-formatted) |
| `css/pages/election-sim.css` | Its styles, all scoped under `.sim` |
| `webapp/th-districts-2569.json` | District shapes for the real map (fetched) |
| `webapp/elections-history.json` | 2023 and 2019 results by district (`"province|no"` → `[[party, votes], …]`), for comparisons. The 2026 data the forecast starts from is embedded in the HTML |
| `webapp/thai-election-sim_README.md` | User-facing docs |
| `webapp/thai-election-sim_DESIGN.md` | The look: colours, stripe rules, layout, map views, components |
| `.htaccess` | `RewriteRule ^election/?$ /webapp/thai-election-sim.html` |

External: lz-string from jsDelivr (share links), Font Awesome, Google Fonts, `/footer/footer` fetch.

## Where things are in the HTML file

Search by name; line numbers drift. Main pieces, in file order:

- `REGIONS_OLD`: provinces and district counts per old region. **Its order defines district indexes** (`DISTRICTS`),
  which saved files and share links depend on. Never reorder or rename it.
- `KEY = "th-election-sim-v2"`: localStorage key. `freshState()`, `migrateState()`, `validState()`: state `S`.
  New state fields must default sensibly when missing (old saves lack them), e.g. `S.stripeM !== false` means "on".
- `BKK_REG` / `BKK_MOVED`: builds `REGIONS` (display regions) from `REGIONS_OLD`, moving 5 neighbours into
  "กรุงเทพฯและปริมณฑล". Provinces are sorted with `localeCompare(…, "th")` inside each region.
- `result(d)`: winner and margin level of a district. Level 3 = ชนะขาด (margin ≥ 5%), 2 = ค่อนข้างแน่ (3–5%),
  1 = เอนเอียง (< 3%), `p: null` = สูสี/tie. If you change thresholds, also change `renderLegend()`, the vote-mode
  hint text and the README.
- Fills: `tileColor`, `tileFill`, `stripeUrl` (SVG patterns in hidden `#stripeDefs`), `stripeCss` (HTML gradients),
  `updateStripes` (rescales patterns with zoom), `shadeOf`/`shadeMode` (the "เฉดสี" margin option).
  Switches: `stripeM()`, `stripeF()`, `S.marginStyle`. Flips: `cmpInfo()`, `isFlipped(i)`; flip stripes run the
  opposite diagonal, thinner and sparser than margin stripes.
- Views: `renderGeo`/`renderReal` (real map, region→province zoom: `realTarget`, `animateReal`, `placeRealTags`),
  `INSETS` (enlarged boxes on the real map: `c`, `r`, `spanX`, `spanY`, `pad`, `zoom`, `focus`), `applyZoom`,
  `renderGrid` (square tiles), `renderRegionBars` (province table in horizontal region bands).
- `updateTile(i)`: repaints one district everywhere, including inset copies (`INSET_EL`).
- `renderLegend`, `renderToolbar`, `renderCoalition`, `renderPL`, `renderPartyEditor`, `renderAll`, `changed()`
  (saves to localStorage and re-renders).
- Forecast: `byName()` (alphabetical party order, "อื่น ๆ" last; use it for every party list),
  `PARTY_IDEOLOGY` (default ec/au positions, −1…+1, stored ×100 in the UI), `defIde`/`ideOf`/`posOf`,
  `ideSwing` (`IDE_K = 15`), `swingOf`, `forecastDistrict`, `renderForecast`.
  With an ideology mood active, every party's share is adjusted, floored at 0 and **renormalised together**,
  so "อื่น ๆ" does not absorb the swing.

## Owner preferences (learned in past sessions)

- Party lists are always alphabetical (Thai). Party colours follow Thai Wikipedia's party-colour template, with the
  owner's overrides kept: ภูมิใจไทย `#23286F`, ประชาธิปไตยใหม่ `#FF5527`, รวมไทยสร้างชาติ `#2D3484`, ไทยสร้างไทย `#5E1198`.
- Margins are shown with diagonal stripes (solid → mostly colour with pale lines → mostly pale with colour lines),
  not by fading. The shade option stays as an alternative. Outlines for flips were tried and rejected.
- Labels ยางลบ and สูสี are always visible in the palette. Province names are hidden on the country view and shown
  when toggled or zoomed in.
- Wording the owner chose: "เสียงปริ่มน้ำ", "โหลดผลเลือกตั้งครั้งล่าสุด (2026)", "คืนค่าอุดมการณ์เริ่มต้น".
- Forecast sliders go ±100 points, have typed number boxes and −/+ buttons (0.25 per click, 1 with Shift), and show
  "จริง x% → y% (±z)". Ideology sliders have −/+ buttons too.
- The owner tunes inset zoom/positions by hand sometimes; read the current `INSETS` values before changing them.

## Editing tips

- The file is prettier-formatted (double quotes, wrapped lines). Exact-match edits must match that formatting;
  re-read the spot before editing. On Windows, write big patch scripts to a file instead of heredocs.
- Keep it vanilla JS in one file. No frameworks, no build step.
- Check syntax after edits: extract the inline `<script>` and run it through `node --check`.

## Testing

1. Start the `site` server from `.claude/launch.json` (`python -m http.server 8123`) and open
   `http://localhost:8123/webapp/thai-election-sim.html`. Do not delete `.claude/` afterwards: it holds this skill.
2. Reload past the cache (e.g. `fetch(url, {cache: "reload"})` then reload) after editing.
3. The footer fetch 404s locally (it needs the `.htaccess` rewrite); that is expected.
4. Test in both themes, on the real map, square tiles and province table, in rating and vote modes, and with the
   forecast tab. Clear `localStorage["th-election-sim-v2"]` afterwards if you changed it.

## Publishing

Upload the changed files with FileZilla (usually `webapp/thai-election-sim.html`, `css/pages/election-sim.css`,
the README, and the JSON data only if it changed), then purge the Cloudflare cache. Commit only when asked.
