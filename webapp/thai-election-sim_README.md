# Thai Parliamentary Election Simulator

A browser-based simulator for Thailand's House of Representatives elections (400 constituency seats + 100 party-list seats). It opens on the real February 2026 result. You can repaint the map, enter votes, forecast with swing and ideology sliders, compare with 2023 and 2019, and see which coalitions could form a government.

The interface is in Thai. This tool is for scenario exploration only. It is not a poll or an official forecast.

On the site it lives at `/election` (the `.htaccess` rule rewrites it to `webapp/thai-election-sim.html`). It uses the site's "blueprint" design (see `DESIGN.md`), so it follows the light/dark theme switch.

## Files

| File | What it is |
| --- | --- |
| `webapp/thai-election-sim.html` | The whole app: markup, script, and the embedded 2026 data |
| `webapp/thai-election-sim_DESIGN.md` | Design notes: colours, margin and flip stripes, layout, map views |
| `css/pages/election-sim.css` | Page styles, all scoped under `body.sim` |
| `webapp/th-districts-2569.json` | Simplified 2026 constituency boundaries for the real map (about 300 KB; the file name keeps the Buddhist-era year) |
| `webapp/elections-history.json` | District and party-list results of 2023 and 2019 for comparison (about 320 KB) |

The two JSON files are fetched at run time, so the page must be served over HTTP (a local server is fine). Opening the HTML file straight from disk will not load the real map or the comparisons.

External resources: Google Fonts (Inter, Noto Sans Thai, JetBrains Mono), Font Awesome (kit script), and [lz-string](https://github.com/pieroxy/lz-string) from jsDelivr (share links). If lz-string fails to load, everything works except the share-link button.

## Features

- **Two ways to fill in results**
  - **Rating mode (โหมดระบายสี):** pick a party and a strength (ชนะขาด / ค่อนข้างแน่ / เอนเอียง), then click or drag across districts. A toss-up brush and an eraser are included. The brush scope can be one district, a whole province, or a whole region.
  - **Vote mode (โหมดกรอกคะแนน):** click a district and enter votes per party (thousands separators are added as you type). The strength is derived from the margin.
- **Close races are striped.** A solid fill is a safe seat (margin 5% or more). A likely seat (3% to under 5%) is mostly the party colour with thin pale lines; a lean (under 3%) is the reverse, mostly pale with thin lines of the party colour. The colour of the party is never faded, so dark parties stay readable. An exact tie is shown as a toss-up.
- **Flipped districts are cross-hatched.** A district whose winner differs from the winner in the election you compare with (the "เปรียบเทียบกับการเลือกตั้ง" menu, 2026 by default) gets thin stripes running the other way, in a tint of the party colour, on top of its margin stripes (or on top of the solid colour for a safe seat). The "show only changed districts" button still filters to just these.
- **Stripe switches:** two checkboxes in the map control bar, "ลายส่วนต่าง" (margin stripes) and "ลายเปลี่ยนมือ" (flip stripes), turn each kind of stripe on or off. With margin stripes off every winner is a solid colour. Both are on by default, and the setting is saved with the scenario. Next to the margin checkbox, a selector chooses how the margin is drawn: "ลายทแยง" (stripes, the default) or "เฉดสี" (a narrower margin is a paler tint of the party colour, with the flip stripes on top).
- **Three map views**
  - **Real constituency map (default):** the 2026 boundaries from [Thai-ECT-election-map](https://github.com/naponjatusripitak/Thai-ECT-election-map) (MIT). Areas too small to click at country scale (Bangkok and its neighbours, Chiang Mai, Nakhon Ratchasima, Songkhla and others) are repeated enlarged in boxes beside the country.
  - **Square-tile map:** one square per district, with every province drawn as its own block, placed by hand after the Nation TV election report. Region name boxes can be clicked to zoom.
  - **Province table:** one full-width band per region, each province with its district squares. Click a province name to paint the whole province.
- **Zoom steps (both maps):** whole country, then a region, then a province. Use the zoom menu in the top right of the map, click a region box or a province name, or use the back button. The mouse back button, the Esc key and the "ย้อนกลับ" button all zoom out one step. Painting works at every zoom level. In a zoomed view the other regions fade, the province borders get heavier, and the province names appear. On the real map the names are hidden in the country view unless "แสดงชื่อจังหวัด" is ticked.
- **Map controls:** a sticky control bar keeps the brushes in reach while you work. The "ขยาย" slider enlarges the map, and the pan button (or the middle mouse button, or Space + drag) moves it. While panning, clicks never paint.
- **Hover card:** hovering a district shows the top parties with votes and percentages, the total, the winning margin and, if a comparison is selected, who held the seat before.
- **Seat summary:** hemicycle chart, seat bar with the majority line, a per-party table (district / party-list / total) and per-region bars. The seven regions are ภาคเหนือ, ภาคตะวันออกเฉียงเหนือ, ภาคกลาง, **กรุงเทพฯและปริมณฑล** (Bangkok, Nonthaburi, Pathum Thani, Samut Prakan, Nakhon Pathom, Samut Sakhon), ภาคตะวันออก, ภาคตะวันตก and ภาคใต้.
- **Party-list seats (บัญชีรายชื่อ):** enter nationwide votes per party. The 100 seats are allocated by largest remainder. Helpers can fill the totals from district votes or approximate them from district seat shares.
- **Coalition builder (รัฐบาล):** tick parties to see whether the bloc reaches a majority and whether a member can nominate a PM candidate. "Auto-find" searches for minimal winning combinations in which every member is necessary. You can require or exclude parties and cap the number of parties.
- **Customizable parties (ตั้งค่าพรรค):** rename, recolor, add or delete parties, and set each party's ideology (see below).
- **Messages:** notices appear as toasts and questions as dialogs, not browser alerts.
- **Save and share:** autosave to `localStorage`, a share link (the scenario compressed into the URL hash), JSON export and import, and CSV export and import of district votes.
- **Random fill (สุ่มทดลอง):** fills every district with random vote counts, so the hover card has scores and the margin decides the stripes, and also random party-list votes.

## Forecast mode (พยากรณ์)

The button **"โหลดผลเลือกตั้งครั้งล่าสุด (2026)"** loads the real 2026 result as the baseline. Every district is filled in vote mode.

- **Swing sliders:** one per party, from -100 to +100 percentage points. Each has a − and + button (0.25 per click, 1 with Shift held) and a number box you can type into. A swing can apply to the whole country or to one region (regional values add on top of the national value). The party's share changes in every district where it ran, the other parties are rescaled so each district still totals 100%, and winners are recalculated at once.
- **Adjusted share:** each party row shows the real share and the share after your adjustment, with the change in points, for example "(จริง 25.4% → 33.4% (+8.0))".
- **Ideology (อุดมการณ์):** two sliders move the whole country along the economic axis (left ↔ right) or the social axis (libertarian ↔ authoritarian), also with − / + buttons (1 per click, 5 with Shift). A collapsible list gives every party its two positions for the forecast. See "Ideology" below.
- **Comparison table:** each party's district seats in the real result and in the forecast, the change, and total seats including party-list.
- **Show only changed districts:** a button filters the map to districts whose winner differs from the real 2026 winner.
- **Party-list:** estimated from the summed district votes by default (or switch it off to use the EC's real party-list votes).
- Moving a slider overwrites any districts you edited by hand. "รีเซ็ตการปรับ" clears all swings and ideology settings, and "ออกจากโหมดพยากรณ์" leaves forecast mode while keeping the current map.

### Ideology

Each party has a position on two axes, from -100 to +100:

- **เศรษฐกิจ (`ec`):** left / welfare state (-100) to right / free market (+100)
- **สังคม (`au`):** libertarian / decentralist (-100) to authoritarian / conservative (+100)

Defaults come from the `PARTY_IDEOLOGY` table in the script (values from -1.00 to +1.00, shown ×100). It covers the 2026 parties and the 2023 and 2019 parties, and lookup is by party name. A value you set yourself in ตั้งค่าพรรค overrides the table, and the forecast tab can override a party's position again for the forecast only. A party that is not in the table, or has been renamed, starts at 0 on both axes.

The effect on the vote: with the country mood at `m` on an axis and a party at position `p`, the party's swing is `IDE_K × (m_ec × p_ec + m_au × p_au) / 10000` points, with `IDE_K = 15`. A mood of +100 gives a party at +100 up to +15 points on that axis, and a party at -100 loses 15. This swing is added to the party's normal national and regional swing. It is a simple model chosen for illustration, not an estimate.

## Comparison with other elections

The "เปรียบเทียบกับการเลือกตั้ง" menu chooses the baseline shown in the hover card and the change markers: the real 2026 result, 2023, or 2019 (district results for each, in `elections-history.json`). For 2023 a button also loads those results as the working data. Parties are matched across elections by name (ก้าวไกล and อนาคตใหม่ are shown as ประชาชน, เพื่อไทรวมพลัง as ไทรวมพลัง, and unknown small parties as อื่น ๆ). 2019 has 350 districts, so it is compared by province and district number.

## Default data: the 2026 election

A first visit loads the real 8 February 2026 result: all 400 constituencies with votes per party, and the real party-list votes and seats (from the Wikipedia page *Results of the 2026 Thai general election*, which cites Thai PBS and the Election Commission). Party colours follow that page. Party-list seats stay at the EC's real numbers until you edit a party-list vote.

The page has a few internal inconsistencies (some row totals do not equal the sum of the party columns). The figures are used as published, except Nakhon Ratchasima 14, where the People's Party and Pheu Thai columns were swapped relative to the page's own winner column.

The 2026 results are embedded in the script as `PRIOR` (district votes, keys `"province|district"`, party order in `PRIOR.p`) and `PRIOR_PL` (party-list votes and seats). To use a different election, regenerate them in the same shape.

## Defaults and rules

| Setting | Value |
| --- | --- |
| Constituency seats | 400 |
| Party-list seats | 100 |
| Total seats | 500 |
| Majority | 251 |
| Minimum seats to nominate a PM candidate | 25 |
| "Comfortable majority" threshold | 300 |

All of these live in the `CONFIG` object near the top of the script. Margin thresholds for the strength levels (5% and 3%) are in `result()`.

## CSV format

Import and export use one row per district per party, with this header (Thai column names):

```
จังหวัด,เขต,พรรค,คะแนน
เชียงใหม่,1,ประชาชน,45000
เชียงใหม่,1,เพื่อไทย,38000
```

Columns are province, district number, party name (or party id), and votes. Unknown party names are added automatically with a random colour. Rows that do not match a known province and district are skipped, and the import reports how many.

## JSON scenarios and saved data

"Save file" writes the full state (parties with their ideology, district results, party-list votes, coalition choices, forecast and view settings). "Open file" only accepts files whose district array matches the current number of districts (400).

The state is version 2 and is autosaved under the key `th-election-sim-v2`. District order was changed once (อุทัยธานี, ตาก and others moved region), so older saves without `ord: 2` are remapped by province and district number when loaded. A forecast adjustment saved for the old region name "กรุงเทพมหานคร" is renamed to "กรุงเทพฯและปริมณฑล". The internal district order does not follow the display regions, so moving a province between regions never breaks saved files.

## Customizing

Everything is in `webapp/thai-election-sim.html`:

- `CONFIG`: seat counts, majority, PM nomination threshold, stable-majority threshold.
- `REGIONS_OLD`: districts per province in the fixed district order (do not reorder; saved files depend on it). `REGIONS` is derived from it, with Bangkok's neighbours moved into the Bangkok region (`BKK_MOVED`). The total must equal `CONFIG.DISTRICT_SEATS`; otherwise a warning banner appears.
- `PROV_POS`, `LAYOUT`, `COLS`, `NUDGE`, `REGION_TAG`, `REGION_TAG_CELL`: placement of the square-tile map (province blocks, hand-set positions, and where the region name boxes go).
- `INSETS`: which areas get an enlarged box on the real map.
- `DEFAULT_PARTIES`, `COLOR_UPDATE`, `EXTRA_COLORS`: starting parties and their colours.
- `PARTY_IDEOLOGY`, `IDE_K`: default ideology positions and the strength of the ideology swing.
- `STRIPE`: stripe widths and gap tints for close races.
- `PRIOR`, `PRIOR_PL`: the embedded 2026 results.

## How it works (briefly)

- **Square-tile map:** every province is a compact block of squares (about as wide as it is tall), started at a hand-set position, pushed apart if blocks overlap, snapped to a grid and outlined. Province and region name boxes are placed by scoring candidate positions for overlap with squares and other names.
- **Real map:** the SVG viewBox is animated between the country, region and province targets. Province names are sized in screen pixels for the current zoom, and names that would sit side by side are pushed apart. Stripes are SVG patterns, re-scaled on every zoom so they stay about 6 pixels wide. The enlarged boxes hold their own copies of the district shapes for the same reason.
- **Coalition search:** brute-forces subsets of up to the 16 largest parties and keeps minimal winning sets, up to the party-count limit you set. At most 40 results are shown.
- **Forecast:** for each district, previous vote shares are shifted by the party's national, regional and ideology swing. Parties with a swing get exactly the adjusted share (floored at 0) and the unswung parties share the remainder in proportion to their previous shares. Votes are then rounded and fed through the normal vote-mode winner logic.

## Notes and limitations

- The square-tile map is a schematic: positions are hand-placed and approximate, not real boundaries.
- The district counts per province are defaults. Verify them against the latest announcement from Thailand's Election Commission (กกต.) before relying on them.
- Forecasts are simple swing models on the real 2026 district results. They ignore candidate effects, turnout changes, and parties that did not run in a district. The ideology effect is a toy model and the default positions are rough estimates.
- Party-list allocation is a simplified largest remainder calculation on the votes you enter. It does not model every detail of the legal formula.
- The 2019 data is the preliminary count (28 March 2019), with 350 districts.
