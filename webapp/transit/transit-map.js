// The full network diagram. Nothing is placed automatically: every station, bend, shape and text
// has the position you gave it in the map editor. This file only turns those positions into shapes:
// lines with rounded corners, station circles and interchange pills, labels, and the legend.

import { BLOCK, fade, segStatus, measure, bounds, EXT_INNER, extensionsOf, trackPairs } from "./transit-render.js";

export const MAP_DEFAULTS = {
  w: 2000, h: 1800, grid: 4, bg: "#f8f7f5", ink: "#111111",
  lineW: 10, corner: 26, cell: 25, marker: 11, pillPad: 2.5,
  mouth: 26, // radius of the curve where a river (stroke) flows into a lake or sea (area) of the same color; 0 = sharp corners
  gap: 2.5, // a thin outline in the background color around every line and station, so crossings read clearly (not used on water or roads)
  font: 13, thFont: 7.5, labelGap: 5,
  walkColor: "#111111",
  scale: 2, // website export: 2 = sharp on high-density screens
  bw: 8, bh: 8, // map art export (only if the map is ever placed in the game)
};
export const LEGEND_DEFAULTS = { show: true, x: 235, y: 1500, scale: 1, box: true, boxFill: "#ffffff", boxLine: "#d9d9d9", boxLineW: 0, boxPad: 40, boxWide: false, barW: 300, extPos: "beside", perCol: 0 };
export const POS = ["NW", "N", "NE", "W", "", "E", "SW", "S", "SE"];
export const LEVELS = { underground: 0, ground: 1, elevated: 2 };
export const LEVEL_NAMES = { underground: "Underground", ground: "Ground level", elevated: "Elevated" };

/** a line edge this close (px) to 0/45/90° is drawn as it is: pills of interchanges sit a little apart */
const LINE_TOL = 3;
export const segKey = (code, a, b) => `${code}:${a}>${b}`;
export const mapOf = (data) => {
  data.map ||= {};
  const m = data.map;
  m.nodes ||= {}; m.segs ||= {}; m.shapes ||= []; m.texts ||= []; m.icons ||= [];
  m.legend ||= {};
  for (const [k, v] of Object.entries(LEGEND_DEFAULTS)) if (!(k in m.legend)) m.legend[k] = v;
  return m;
};
/**
 * The map's settings. When the legend needs more room than the canvas has below it (a long one wraps onto
 * more rows), the canvas grows downward to fit; the saved height is not changed.
 */
export const settings = (data) => {
  const S = { ...MAP_DEFAULTS, ...(data.map || {}) };
  const L = { ...LEGEND_DEFAULTS, ...(data.map?.legend || {}) };
  if (L.show && data.lines) {
    const bottom = legendBottom(data, S, L) + (L.box && L.boxWide ? 0 : 40);
    if (bottom > S.h) { const g = S.grid || 1; S.h = Math.ceil(bottom / g) * g; }
  }
  return S;
};
// the legend's bottom edge, remembered while the things that change its size stay the same
let legendMemo = { key: null, v: 0 };
function legendBottom(data, S, L) {
  const key = JSON.stringify([S.w, L.x, L.y, L.scale, L.box, L.boxWide, L.boxPad, L.barW, L.extPos, L.perCol, Object.keys(L.icons || {}), data.lines.map((l) => [l.kind, l.code, l.name, l.stops.map((p) => p.ext || "").join("|")])]);
  if (legendMemo.key !== key) legendMemo = { key, v: legend([], { ...data, map: { shapes: [], ...(data.map || {}) } }, S, L).y1 };
  return legendMemo.v;
}

/** the lines stopping at a station, in the order the pill shows them */
export function cellsOf(data, stId) {
  const node = data.map?.nodes?.[stId] || {};
  const found = [];
  data.lines.forEach((l) => l.stops.forEach((p) => { if (p.st === stId) found.push({ code: l.code, n: p.n, color: l.color, ext: !!p.ext, status: p.status, line: l }); }));
  if (node.cells) {
    const order = node.cells.toUpperCase().split(/[\s,]+/).filter(Boolean);
    found.sort((a, b) => (order.indexOf(a.code) + 1 || 99) - (order.indexOf(b.code) + 1 || 99));
  }
  return found;
}

/** the center of the cell for one line inside a station's marker */
export function cellPos(data, stId, code) {
  const S = settings(data);
  const node = data.map.nodes[stId];
  const cells = cellsOf(data, stId);
  const k = Math.max(0, cells.findIndex((c) => c.code === code));
  const off = (k - (cells.length - 1) / 2) * S.cell;
  return node.dir === "v" ? [node.x, node.y + off] : [node.x + off, node.y];
}

/** half the size of a station's marker, for placing its label */
function markerHalf(data, stId) {
  const S = settings(data);
  const n = Math.max(1, cellsOf(data, stId).length);
  const node = data.map.nodes[stId];
  const long = ((n - 1) * S.cell) / 2 + S.marker + (n > 1 ? S.pillPad : 0);
  const short = S.marker + (n > 1 ? S.pillPad : 0);
  return node.dir === "v" ? [short, long] : [long, short];
}

/** every drawn piece of track: one per pair of neighboring stops that are both on the map */
export function segments(data) {
  const m = mapOf(data);
  const out = [];
  data.lines.forEach((l) => {
    // the main line, then each extension out from the stop it leaves at (a branch does not cut the main line)
    trackPairs(l).forEach(([a, b]) => {
      if (!m.nodes[a.st] || !m.nodes[b.st]) return;
      const key = segKey(l.code, a.st, b.st);
      const via = m.segs[key]?.via || [];
      const level = m.segs[key]?.level || l.level || "ground"; // a piece can sit on another level than its line
      // raw: the stations and the bends you placed; pts: the same with a 45° bend added wherever an edge would go off 0/45/90°
      const raw = [cellPos(data, a.st, l.code), ...via, cellPos(data, b.st, l.code)];
      out.push({ key, line: l, a: a.st, b: b.st, via, level, ownLevel: !!m.segs[key]?.level, raw, pts: straighten(raw, false, LINE_TOL), status: segStatus(a.status, b.status), ext: !!(a.ext || b.ext) });
    });
  });
  return out;
}

/** a polyline with its corners rounded off (returned as many points) */
export function roundPoly(pts, r, closed = false) {
  const R = (i) => (Array.isArray(r) ? r[i] ?? 0 : r);
  if (pts.length < 3 || (!Array.isArray(r) && r <= 0)) return closed ? pts.concat([pts[0]]) : pts;
  const P = closed ? pts : pts;
  const n = P.length;
  const out = [];
  const corner = (i) => {
    const p = P[i], a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
    const v1 = [a[0] - p[0], a[1] - p[1]], v2 = [b[0] - p[0], b[1] - p[1]];
    const l1 = Math.hypot(...v1), l2 = Math.hypot(...v2);
    if (!l1 || !l2) return [p];
    const u1 = [v1[0] / l1, v1[1] / l1], u2 = [v2[0] / l2, v2[1] / l2];
    const cos = u1[0] * u2[0] + u1[1] * u2[1];
    const ang = Math.acos(Math.max(-1, Math.min(1, cos)));
    if (ang > Math.PI - 0.01) return [p]; // straight on
    const t = Math.min(R(i) / Math.tan(ang / 2), l1 / 2, l2 / 2);
    if (t <= 0) return [p];
    const s = [p[0] + u1[0] * t, p[1] + u1[1] * t], e = [p[0] + u2[0] * t, p[1] + u2[1] * t];
    // a true circular arc (like Illustrator's round corners and the river mouths), not a squarer quadratic curve
    const bl = Math.hypot(u1[0] + u2[0], u1[1] + u2[1]) || 1, bis = [(u1[0] + u2[0]) / bl, (u1[1] + u2[1]) / bl];
    const dO = t / Math.cos(ang / 2), rr = t * Math.tan(ang / 2);
    const O = [p[0] + bis[0] * dO, p[1] + bis[1] * dO];
    const a1 = Math.atan2(s[1] - O[1], s[0] - O[0]), a2 = Math.atan2(e[1] - O[1], e[0] - O[0]);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const res = [], steps = Math.max(6, Math.ceil(Math.abs(d) / 0.12));
    for (let k = 0; k <= steps; k++) { const q = a1 + (d * k) / steps; res.push([O[0] + rr * Math.cos(q), O[1] + rr * Math.sin(q)]); }
    res[0] = s; res[steps] = e;
    return res;
  };
  if (closed) { for (let i = 0; i < n; i++) out.push(...corner(i)); out.push(out[0]); return out; }
  out.push(P[0]);
  for (let i = 1; i < n - 1; i++) out.push(...corner(i));
  out.push(P[n - 1]);
  return out;
}

const textLines = (t) => String(t || "").split("|").map((x) => x.trim());

/** the whole map as shapes, in map units (1 unit = 1 px at full size) */
export function buildMap(data, opts = {}) {
  const S = settings(data);
  const m = mapOf(data);
  const scene = [];
  const byId = new Map(data.stations.map((s) => [s.id, s]));

  // the ground: background, water, land, roads (lines and stations cut their gap out of this)
  scene.push({ t: "rect", x: 0, y: 0, w: S.w, h: S.h, fill: S.bg, base: true });
  const shapes = bankSnap(m.shapes);
  shapes.forEach((sh, i) => {
    if (!sh.pts || sh.pts.length < 2) return;
    const ref = `shape:${i}`;
    if (sh.kind === "area" && sh.pts.length >= 3) scene.push({ t: "poly", pts: roundPoly(sh.pts, areaRadii(sh, shapes), true), fill: sh.color, closed: true, ref, base: true });
    else scene.push({ t: "poly", pts: roundPoly(sh.pts, sh.round || 0, false), color: sh.color, w: sh.width || 20, cap: "round", ref, base: true });
  });

  // river mouths: a curved bit of water in each land corner where a river meets a lake or sea
  if (S.mouth > 0) riverMouths(shapes, S.mouth).forEach((pts) => scene.push({ t: "poly", pts: pts.poly, fill: pts.color, closed: true, base: true }));

  // track: open parts first, dashed parts on top
  const segs = segments(data);
  const drawSeg = (g) => {
    const pts = roundPoly(g.pts, S.corner);
    const c = g.line.color, ref = `seg:${g.key}`;
    if (opts.edit) scene.push({ t: "poly", pts, w: Math.max(S.lineW * 2.4, 22), color: "transparent", cap: "round", ref }); // easier to click
    if (S.gap > 0) scene.push({ t: "poly", pts, w: S.lineW + 2 * S.gap, color: S.bg, cap: "round", ref, knock: true });
    if (g.status === "planned") scene.push({ t: "poly", pts, w: S.lineW, color: fade(c, S.bg, 0.6), cap: "round", ref });
    else if (g.status === "construction") {
      scene.push({ t: "poly", pts, w: S.lineW, color: fade(c, S.bg, 0.72), cap: "round", ref });
      scene.push({ t: "poly", pts, w: S.lineW * 0.55, color: c, cap: "butt", dash: [S.lineW * 1.1, S.lineW * 0.8], ref });
    } else scene.push({ t: "poly", pts, w: S.lineW, color: c, cap: "round", ref });
    // an extension: the same line, outlined, with a white middle
    if (g.ext && g.status !== "construction") scene.push({ t: "poly", pts, w: S.lineW * EXT_INNER, color: "#ffffff", cap: "round", ref });
  };
  // layering: underground lines first, then ground, then elevated (so higher lines cross over lower ones);
  // inside a level, the line's "order" number, then the order of the Lines list
  const rank = (g) => (LEVELS[g.level] ?? 1) * 10000 + (Number(g.line.layer) || 0) * 10 + data.lines.indexOf(g.line) / 100;
  [...segs].sort((a, b) => rank(a) - rank(b) || (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1)).forEach(drawSeg);

  // footpaths between stations
  const done = new Set();
  data.stations.forEach((s) => (s.walk || []).forEach((w) => {
    const k = [s.id, w].sort().join("~");
    if (done.has(k) || !m.nodes[s.id] || !m.nodes[w]) return;
    done.add(k);
    const a = m.nodes[s.id], b = m.nodes[w];
    scene.push({ t: "poly", pts: [[a.x, a.y], [b.x, b.y]], w: S.lineW * 0.32, color: S.walkColor, cap: "round", dash: [0.1, S.lineW * 0.55], ref: `walk:${k}` });
  }));

  // stations
  Object.entries(m.nodes).forEach(([id, node]) => {
    const st = byId.get(id);
    if (!st) return;
    const cells = cellsOf(data, id);
    const ref = `station:${id}`;
    const ring = new Set((node.ring || "").toUpperCase().split(/[\s,]+/).filter(Boolean));
    const [hw0, hh0] = markerHalf(data, id), gp = Math.max(0, S.gap);
    if (gp > 0) {
      if (cells.length > 1) scene.push({ t: "rect", x: node.x - hw0 - gp, y: node.y - hh0 - gp, w: (hw0 + gp) * 2, h: (hh0 + gp) * 2, rx: Math.min(hw0, hh0) + gp, fill: S.bg, ref, knock: true });
      else scene.push({ t: "circle", x: node.x, y: node.y, r: S.marker + gp, fill: S.bg, ref, knock: true });
    }
    if (cells.length > 1) {
      const [hw, hh] = markerHalf(data, id);
      scene.push({ t: "rect", x: node.x - hw, y: node.y - hh, w: hw * 2, h: hh * 2, rx: Math.min(hw, hh), fill: "#ffffff", stroke: S.ink, sw: 2, ref });
    }
    if (!cells.length) scene.push({ t: "circle", x: node.x, y: node.y, r: S.marker, fill: "#ffffff", stroke: S.ink, w: 2, ref });
    cells.forEach((c) => {
      const [x, y] = cellPos(data, id, c.code);
      const dim = c.status === "planned" ? 0.55 : 0;
      const color = c.status === "closed" ? "#9a9a9a" : dim ? fade(c.color, S.bg, dim) : c.color;
      const isRing = ring.has(c.code);
      if (isRing) scene.push({ t: "circle", x, y, r: S.marker - 1.25, fill: "#ffffff", stroke: color, w: 2.5, ref });
      else scene.push({ t: "circle", x, y, r: S.marker, fill: color, ref });
      const light = isRing ? S.ink : "#ffffff";
      scene.push({ t: "text", x, y, dx: 0, dy: S.marker * 0.36, text: c.n, size: S.marker * 0.98, weight: 700, color: light, anchor: "middle", ref });
    });
  });

  // station labels
  Object.entries(m.nodes).forEach(([id, node]) => {
    const st = byId.get(id);
    if (!st || node.hideLabel) return;
    const en = textLines(st.mapLabel || st.en);
    const th = st.th ? [st.th] : [];
    const lh = S.font * 1.05, tlh = S.thFont * 1.5;
    const width = Math.max(...en.map((t) => measure(t, S.font, 600)), ...th.map((t) => measure(t, S.thFont, 400, true)));
    const height = en.length * lh + th.length * tlh;
    const [hw, hh] = markerHalf(data, id);
    const pos = node.pos ?? "E";
    const g = S.labelGap;
    let x, top, anchor;
    const h = pos.includes("E") ? 1 : pos.includes("W") ? -1 : 0;
    const v = pos.includes("S") ? 1 : pos.includes("N") ? -1 : 0;
    anchor = h > 0 ? "start" : h < 0 ? "end" : "middle";
    x = node.x + h * (hw + g);
    if (v === 0) top = node.y - height / 2 + S.font * 0.06;
    else if (v < 0) top = node.y - (h ? hh * 0.4 : hh + g) - height;
    else top = node.y + (h ? hh * 0.4 : hh + g);
    x += node.dx || 0; top += node.dy || 0;
    const ref = `label:${id}`;
    en.forEach((t, k) => scene.push({ t: "text", x, y: top, dx: 0, dy: S.font * 0.82 + k * lh, text: t, size: S.font, weight: 600, color: S.ink, anchor, ref }));
    th.forEach((t, k) => scene.push({ t: "text", x, y: top, dx: 0, dy: en.length * lh + S.thFont * 1.05 + k * tlh, text: t, size: S.thFont, weight: 400, color: fade(S.ink, S.bg, 0.25), anchor, th: true, ref }));
    void width;
  });

  // free text (title, version, notes)
  m.texts.forEach((t, i) => {
    const lines = textLines(t.text);
    const lh = (t.size || 24) * (t.lh || 1.12);
    lines.forEach((line, k) => scene.push({ t: "text", x: t.x, y: t.y, dx: 0, dy: k * lh, text: line, size: t.size || 24, weight: t.weight || 600, color: t.color || S.ink, anchor: t.anchor || "start", th: /[฀-๿]/.test(line), ref: `text:${i}` }));
  });

  if (m.legend.show) legend(scene, data, S, m.legend);

  // icons (Font Awesome), centred on their spot; after the legend so they can sit on its box
  m.icons.forEach((ic, i) => scene.push({ t: "icon", x: ic.x, y: ic.y, size: ic.size || 40, vw: ic.vw, vh: ic.vh, d: ic.d, fill: ic.color || S.ink, ref: `icon:${i}` }));
  return { scene, S };
}

/**
 * The space the network has, and where the network (train lines, stations and their names) sits in it.
 * The space is the canvas above the legend (all of it when the legend is hidden).
 */
export function networkFit(data) {
  const S = settings(data), m = mapOf(data);
  const { scene } = buildMap(data);
  const net = scene.filter((it) => /^(seg|station|label|walk):/.test(it.ref || "") && !it.knock && it.color !== "transparent");
  if (!net.length) return null;
  const b = bounds(net);
  const box = m.legend.show ? scene.find((it) => it.ref === "legend:0" && it.t === "rect") : null;
  const area = { x0: 0, y0: 0, x1: S.w, y1: box ? Math.min(S.h, box.y) : S.h };
  return { b, area };
}

/** move the network and the ground under it (water, land, rivers) so the network is in the middle of its space */
export function centerNetwork(data) {
  const fit = networkFit(data);
  if (!fit) return [0, 0];
  const S = settings(data), m = mapOf(data), g = S.grid || 1;
  const { b, area } = fit;
  // whole grid steps, so everything that sits on the grid (rivers lined up with the sea) stays on it
  const dx = Math.round(((area.x0 + area.x1) / 2 - (b.x0 + b.x1) / 2) / g) * g;
  const dy = Math.round(((area.y0 + area.y1) / 2 - (b.y0 + b.y1) / 2) / g) * g;
  if (!dx && !dy) return [0, 0];
  Object.values(m.nodes).forEach((n) => { n.x += dx; n.y += dy; });
  Object.values(m.segs).forEach((sg) => { if (sg.via) sg.via = sg.via.map(([x, y]) => [x + dx, y + dy]); });
  m.shapes.forEach((sh) => { if (sh.pts) sh.pts = sh.pts.map(([x, y]) => [x + dx, y + dy]); });
  return [dx, dy];
}

/** the area colors that mean a kind of ground, shown in the legend when the map uses them */
export const AREA_KINDS = [["Park", "#d9ecd2"], ["Sand", "#f1e7cf"]];

/** the key at the bottom: one column per system, then what the symbols mean */
export function legend(scene, data, S, L, only = {}) {
  const k = L.scale || 1, ref = "legend:0";
  const X = (v) => L.x + v * k, Y = (v) => L.y + v * k;
  const items = [];
  const lines = only.lines || data.lines; // a line overview shows only its own line and the ones it meets
  // each line with its extensions (an outlined bar): beside it on the same row, or on rows under it.
  // A line and its extensions are one unit (a list of rows) that a column never splits.
  const under = L.extPos === "under";
  const strips = (ls) => ls.map((l) => {
    const all = [l, ...extensionsOf(l).map((e) => ({ code: l.code, name: e.name, color: e.color, kind: l.kind, ext: e, line: l }))];
    return under ? all.map((e) => [e]) : [all];
  });
  const groups = [["intercity", "Intercity Train"], ["fmrt", "FMRT"]].map(([kind, title]) => [title, strips(lines.filter((l) => l.kind === kind))]).filter(([, ls]) => ls.length);
  // the gap between blocks on a row is 176, or down to 96 when that lets the line groups spread into more columns
  const row = 78, MAXGAP = 176, MINGAP = 96, ROWGAP = 64;
  let GAP = MAXGAP;
  // the room to the right edge of the map (keeping 60 px off it); past it, the legend wraps onto a new row below.
  // A band right across the map is centred on it, so it has the whole width less 60 px on each side.
  const wide = L.box && L.boxWide;
  const maxW = Math.max(700, (wide ? S.w - 120 : S.w - L.x - 60) / k);
  let cx = 0, cy = 0, rowH = 0, right = 0;
  const fits = (w) => !cx || cx + GAP + w <= maxW;
  // a block (a group of lines, or the information) of width w and height h, after the last one or on a new row below
  const place = (w, h) => {
    let x = cx ? cx + GAP : 0;
    if (x && x + w > maxW) { cy += rowH + ROWGAP; rowH = 0; x = 0; }
    cx = x + w; rowH = Math.max(rowH, h); right = Math.max(right, cx);
    return [x, cy];
  };
  // an optional icon in front of a heading or a row; returns how far the text moves right
  const icons = L.icons || {};
  const lead = (key, x, cy, size, gap) => {
    const ic = icons[key];
    if (!ic || !ic.d) return 0;
    const w = (size * ic.vw) / ic.vh;
    items.push({ t: "icon", x: X(x + w / 2), y: Y(cy), size: size * k, vw: ic.vw, vh: ic.vh, d: ic.d, fill: ic.color || S.ink });
    return w + gap;
  };
  const heading = (key, title, x, y) => {
    const sh = lead(key, x, y - 13.5, 36, 10);
    items.push({ t: "text", x: X(x + sh), y: Y(y), dx: 0, dy: 0, text: title, size: 38 * k, weight: 700, color: S.ink, anchor: "start" });
  };
  const G = groups.map(([title, st]) => {
    // one width for every entry in the group: the line length setting, or longer when a name needs it
    const cellW = Math.max((L.barW || 300) + 36, ...st.flat(2).map((l) => Math.max(46, measure(l.code, 19, 700) + 16) + 12 + measure(l.name, 21, 600) + 36));
    const total = st.reduce((t, u) => t + u.length, 0);
    // columns of up to `per` rows, filled with whole units in order (a unit taller than that gets a column of its own)
    const cut = (per) => {
      const cs = [];
      let cur = [];
      st.forEach((u) => { if (cur.length && cur.length + u.length > per) { cs.push(cur); cur = []; } cur.push(...u); });
      if (cur.length) cs.push(cur);
      return cs;
    };
    const width = (cs) => cs.reduce((t, part) => t + Math.max(...part.map((p) => p.length)) * cellW, 0) - 36;
    const rowsOf = (cs) => Math.max(...cs.map((c) => c.length));
    return { title, st, cellW, cut, width, rowsOf, total, narrow: width(cut(total)) };
  });
  const tries = (g) => [...Array(g.total).keys()].map((i) => i + 1);
  // a fixed number of lines per column, or (auto) as few rows as lets the groups and the information fit on one row
  const fixed = Math.round(L.perCol) > 0 ? Math.round(L.perCol) : 0;
  let shared = 0;
  if (!fixed) {
    // the most columns (fewest rows) that fit every group and the information on one row, with the gaps as small as they may be
    const most = Math.max(0, ...G.map((g) => g.total));
    const rowW = (h) => G.reduce((t, g) => t + g.width(g.cut(h)), 0) + 380;
    shared = [...Array(most).keys()].map((i) => i + 1).find((h) => rowW(h) + G.length * MINGAP <= maxW) || 0;
    // then the room left over goes back into the gaps, up to their usual size
    if (shared && G.length) GAP = Math.min(MAXGAP, Math.floor((maxW - rowW(shared)) / G.length));
  }
  G.forEach(({ title, st, cellW, cut, width, rowsOf }, gi) => {
    const barW = cellW - 36;
    let per = fixed || shared;
    if (!per) {
      // they do not all fit on one row: the fewest rows that fit this group and the ones after it (at their narrowest), else this group alone
      const after = G.slice(gi + 1).reduce((t, g) => t + GAP + g.narrow, 0) + GAP + 380;
      const g = G[gi];
      per = tries(g).find((q) => fits(width(cut(q)) + after)) ?? tries(g).find((q) => fits(width(cut(q)))) ?? tries(g).find((q) => width(cut(q)) <= maxW) ?? g.total;
    }
    const cs = cut(per);
    const [gx, gy] = place(width(cs), 30 + (rowsOf(cs) - 1) * row + 44);
    heading(st[0][0][0].kind, title, gx, gy);
    let x0 = gx;
    cs.forEach((part) => {
      const y0 = gy;
      part.forEach((strip, r) => strip.forEach((l, j) => {
        const x = x0 + j * cellW, y = y0 + 30 + r * row;
        const code = l.code;
        const cw = Math.max(46, measure(code, 19 * k, 700) / k + 16);
        items.push({ t: "rect", x: X(x), y: Y(y), w: cw * k, h: 26 * k, rx: 2 * k, fill: l.color });
        items.push({ t: "text", x: X(x + cw / 2), y: Y(y), dx: 0, dy: 20 * k, text: code, size: 19 * k, weight: 700, color: "#ffffff", anchor: "middle" });
        items.push({ t: "text", x: X(x + cw + 12), y: Y(y), dx: 0, dy: 20 * k, text: l.name, size: 21 * k, weight: 600, color: S.ink, anchor: "start" });
        if (l.ext) {
          items.push({ t: "rect", x: X(x), y: Y(y + 34), w: barW * k, h: 8 * k, rx: 4 * k, fill: l.color });
          items.push({ t: "rect", x: X(x + 2), y: Y(y + 36.5), w: (barW - 4) * k, h: 3 * k, rx: 1.5 * k, fill: "#ffffff" });
        } else items.push({ t: "rect", x: X(x), y: Y(y + 36), w: barW * k, h: 4 * k, fill: l.color });
        right = Math.max(right, x + cw + 12 + measure(l.name, 21, 600));
      }));
      x0 += Math.max(...part.map((p) => p.length)) * cellW;
    });
  });
  // what the symbols mean
  const [ix, iy] = place(380, 226);
  const IY = (v) => Y(iy + v);
  heading("info", "Information", ix, iy);
  const uc = lead("construction", ix, iy + 42.5, 21, 8);
  items.push({ t: "text", x: X(ix + uc), y: IY(30), dx: 0, dy: 20 * k, text: "Under construction", size: 21 * k, weight: 600, color: S.ink, anchor: "start" });
  items.push({ t: "poly", pts: [[X(ix), IY(64)], [X(ix + 370), IY(64)]], w: 4 * k, color: "#9a9a9a", cap: "butt", dash: [14 * k, 9 * k] });
  items.push({ t: "circle", x: X(ix + 10), y: IY(100), r: 9 * k, fill: "#ffffff", stroke: S.ink, w: 2.5 * k });
  items.push({ t: "text", x: X(ix + 32), y: IY(100), dx: 0, dy: 7.5 * k, text: "Station", size: 21 * k, weight: 600, color: S.ink, anchor: "start" });
  items.push({ t: "rect", x: X(ix + 190), y: IY(91), w: 44 * k, h: 18 * k, rx: 9 * k, fill: "#ffffff", stroke: S.ink, sw: 2.5 * k });
  items.push({ t: "text", x: X(ix + 246), y: IY(100), dx: 0, dy: 7.5 * k, text: "Interchange", size: 21 * k, weight: 600, color: S.ink, anchor: "start" });
  items.push({ t: "poly", pts: [[X(ix + 2), IY(152)], [X(ix + 22), IY(152)]], w: 3 * k, color: S.ink, cap: "round", dash: [0.1, 5.5 * k] });
  items.push({ t: "text", x: X(ix + 32), y: IY(152), dx: 0, dy: 7.5 * k, text: "Connect via footpath", size: 21 * k, weight: 600, color: S.ink, anchor: "start" });
  // the water color: an area color the rivers also use, else the first area that is not land-colored
  const areas = data.map.shapes.filter((s) => s.kind === "area"), strokeColors = new Set(data.map.shapes.filter((s) => s.kind !== "area").map((s) => String(s.color).toLowerCase()));
  const landish = (c) => ["#ffffff", "#fff", String(S.bg).toLowerCase(), ...AREA_KINDS.map(([, k]) => k)].includes(String(c).toLowerCase());
  const water = (areas.find((s) => strokeColors.has(String(s.color).toLowerCase())) || areas.find((s) => !landish(s.color)))?.color;
  // the kinds of ground: water, then park and sand only when the map has an area of that color
  const used = new Set(areas.map((s) => String(s.color).toLowerCase()));
  const kinds = only.noGround ? [] : [...(water ? [["Water", water]] : []), ...AREA_KINDS.filter(([, c]) => used.has(c)).map(([n, c]) => [n, c])];
  // side by side on one row, so the legend does not get taller
  let lastY = 152;
  kinds.forEach(([name, fill], i) => {
    const x = ix + i * 127, y = 204;
    items.push({ t: "circle", x: X(x + 10), y: IY(y), r: 10 * k, fill });
    items.push({ t: "text", x: X(x + 32), y: IY(y), dx: 0, dy: 7.5 * k, text: name, size: 21 * k, weight: 600, color: S.ink, anchor: "start" });
    lastY = y;
  });
  // the box behind the legend (or an invisible one, so the whole legend can still be picked up and moved)
  const pad = L.box ? (L.boxPad ?? 40) : 12;
  const contentW = Math.max(right, ix + 380);
  // in a band, the legend sits in the middle of the map's width
  const shift = wide ? (S.w - contentW * k) / 2 - L.x : 0;
  if (shift) items.forEach((it) => { if (it.x != null) it.x += shift; if (it.pts) it.pts = it.pts.map(([x, y]) => [x + shift, y]); });
  const b = { x0: X(-pad) + shift, y0: Y(-32 - pad), x1: X(contentW + pad) + shift, y1: Y(cy + rowH + pad) };
  const box = { t: "rect", x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0, fill: "transparent", ref };
  if (L.box) Object.assign(box, { fill: L.boxFill || "#ffffff", rx: S.corner, ...(L.boxLineW > 0 ? { stroke: L.boxLine || S.ink, sw: L.boxLineW } : {}) });
  // or a band right across the bottom of the map, from the top of the box down to the edge
  if (L.box && L.boxWide) Object.assign(box, { x: 0, w: S.w, h: S.h - b.y0, rx: 0 });
  scene.push(box);
  items.forEach((it) => scene.push({ ...it, ref }));
  return b;
}

/** fitting the map into blocks of map art, or at full size */
export function mapLayout(data, mode) {
  const S = settings(data);
  if (mode === "full") { const k = S.scale || 1; return { W: Math.round(S.w * k), H: Math.round(S.h * k), s: k, ox: 0, oy: 0, bg: S.bg, textPx: S.font * k }; }
  const W = S.bw * BLOCK, H = S.bh * BLOCK;
  const s = Math.min(W / S.w, H / S.h);
  return { W, H, s, ox: (W - S.w * s) / 2, oy: (H - S.h * s) / 2, bg: S.bg, textPx: S.font * s };
}

/* ---------- 45° geometry: water, land and roads only use 0°, 45° and 90° edges ---------- */
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
const r2 = (v) => Math.round(v * 100) / 100;

/** the point nearest p on a 0/45/90° line through `from`, stepping by the grid so it stays on it */
export function octi(from, p, grid = 1) {
  let best = from, bd = Infinity;
  for (const [dx, dy] of DIRS) {
    const k = Math.round(((p[0] - from[0]) * dx + (p[1] - from[1]) * dy) / ((dx * dx + dy * dy) * grid));
    const q = [from[0] + k * grid * dx, from[1] + k * grid * dy];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

/** the point near p whose edges to both a and b are 0/45/90° (for moving a corner between two others) */
export function octi2(a, b, p, grid = 1) {
  let best = null, bd = Infinity;
  for (const [ux, uy] of DIRS) for (const [vx, vy] of DIRS) {
    const den = ux * vy - uy * vx;
    if (!den) continue;
    const t = ((b[0] - a[0]) * vy - (b[1] - a[1]) * vx) / den;
    const q = [r2(a[0] + t * ux), r2(a[1] + t * uy)];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) { bd = d; best = q; }
  }
  // far from every such corner: keep only the edge to a straight
  const one = octi(a, p, grid);
  return best && bd < 3 * Math.hypot(one[0] - p[0], one[1] - p[1]) + 24 ? best : one;
}

const isOcti = (a, b, tol = 0.01) => { const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]); return dx < tol || dy < tol || Math.abs(dx - dy) < tol; };

/** add a bend wherever an edge is not 0/45/90°: a 45° part first, then a straight part (edges within tol px of an angle count as on it) */
export function straighten(pts, closed, tol = 0.01) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    if (out.length) { const last = out[out.length - 1]; if (Math.abs(last[0] - a[0]) < 0.01 && Math.abs(last[1] - a[1]) < 0.01) continue; }
    out.push(a);
    const b = i < n - 1 ? pts[i + 1] : closed ? pts[0] : null;
    if (!b || isOcti(a, b, tol)) continue;
    const dx = b[0] - a[0], dy = b[1] - a[1], m = Math.min(Math.abs(dx), Math.abs(dy));
    out.push([r2(a[0] + Math.sign(dx) * m), r2(a[1] + Math.sign(dy) * m)]);
  }
  return out;
}

/**
 * Rivers as drawn: where a bank runs within a few pixels of a shore going the same way, that part of the river is
 * moved so the bank lies exactly on the shore. (A 45° river's banks are 14.14 from its middle, so with its points on
 * the grid a bank can never sit exactly on a 45° shore that is on the grid.) The saved points do not change.
 */
const BANK_SNAP = 3;
export function bankSnap(shapes) {
  const edges = [];
  shapes.forEach((a) => { if (a.kind === "area" && a.pts?.length >= 3) a.pts.forEach((p, i) => edges.push([p, a.pts[(i + 1) % a.pts.length], String(a.color).toLowerCase()])); });
  return shapes.map((sh) => {
    if (sh.kind === "area" || !(sh.pts?.length >= 2)) return sh;
    const P = sh.pts, w = (sh.width || 20) / 2, color = String(sh.color).toLowerCase();
    // each piece of the river as a line: its direction, its normal and how far it is moved along that normal
    const segs = [];
    for (let i = 0; i < P.length - 1; i++) {
      const d = norm(sub(P[i + 1], P[i])), nv = [-d[1], d[0]], o = dot(P[i], nv);
      const t0 = Math.min(dot(P[i], d), dot(P[i + 1], d)), t1 = Math.max(dot(P[i], d), dot(P[i + 1], d));
      let shift = 0, best = Infinity;
      for (const [a, b, c] of edges) {
        if (c !== color) continue;
        const e = norm(sub(b, a));
        if (Math.abs(d[0] * e[1] - d[1] * e[0]) > 1e-3) continue; // not the same direction
        const ea = dot(a, d), eb = dot(b, d);
        if (Math.max(ea, eb) < t0 - 2 * w || Math.min(ea, eb) > t1 + 2 * w) continue; // not beside this piece
        for (const side of [1, -1]) {
          const need = dot(a, nv) - (o + side * w);
          if (Math.abs(need) > 1e-6 && Math.abs(need) <= BANK_SNAP && Math.abs(need) < best) { best = Math.abs(need); shift = need; }
        }
      }
      segs.push({ d, nv, o: o + shift, shift });
    }
    if (segs.every((g) => !g.shift)) return sh;
    const pts = P.map((p, i) => {
      const A = segs[i - 1], B = segs[i];
      if (!A) return [p[0] + B.nv[0] * B.shift, p[1] + B.nv[1] * B.shift];
      if (!B) return [p[0] + A.nv[0] * A.shift, p[1] + A.nv[1] * A.shift];
      // a bend: where the two moved lines meet
      const qa = [p[0] + A.nv[0] * A.shift, p[1] + A.nv[1] * A.shift];
      const h = cross(qa, A.d, [p[0] + B.nv[0] * B.shift, p[1] + B.nv[1] * B.shift], [p[0] + B.nv[0] * B.shift + B.d[0], p[1] + B.nv[1] * B.shift + B.d[1]]);
      return h ? [qa[0] + A.d[0] * h[0], qa[1] + A.d[1] * h[0]] : qa;
    });
    return { ...sh, pts };
  });
}

/* ---------- river mouths ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const norm = (a) => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
function inside(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/** where the line p + t*u meets the line a + s*(b - a): returns [t, s] */
function cross(p, u, a, b) {
  const e = sub(b, a), den = u[0] * e[1] - u[1] * e[0];
  if (Math.abs(den) < 1e-9) return null;
  const d = sub(a, p);
  return [(d[0] * e[1] - d[1] * e[0]) / den, (d[0] * u[1] - d[1] * u[0]) / den];
}

/** is p under a shape of this color (an area, or within the width of a stroke) */
function wetIn(shapes) {
  return (p, color) => shapes.some((sh) => String(sh.color).toLowerCase() === color && (sh.kind === "area" ? sh.pts?.length >= 3 && inside(p, sh.pts) : sh.pts?.length >= 2 && distLine(p, sh.pts) < (sh.width || 20) / 2));
}

/**
 * The rounding of each corner of an area. A corner is rounded less when the strip of land (or water)
 * beside it is short, for example a narrow island between the sea and a river: the curves at both
 * ends of the strip then meet in a half circle instead of running into each other.
 */
export function areaRadii(sh, shapes) {
  const P = sh.pts, n = P.length, r = sh.round || 0, color = String(sh.color).toLowerCase();
  if (r <= 0) return P.map(() => 0);
  const wet = wetIn(shapes.filter((o) => o !== sh));
  return P.map((p, i) => {
    const a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
    const u1 = norm(sub(a, p)), u2 = norm(sub(b, p));
    const ang = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2))));
    if (ang > Math.PI - 0.01 || ang < 0.01) return r;
    const tan = Math.tan(ang / 2), max = Math.ceil(2 * (r / tan)) + 2;
    // walk along each edge just outside the area until something of the same color starts
    const run = (u, l) => {
      let nrm = [-u[1], u[0]];
      if (inside([p[0] + u[0] * 2 + nrm[0] * 1.5, p[1] + u[1] * 2 + nrm[1] * 1.5], P)) nrm = [-nrm[0], -nrm[1]];
      for (let s = 0.25; s <= Math.min(max, l); s += 0.25) if (wet([p[0] + u[0] * s + nrm[0] * 1.5, p[1] + u[1] * s + nrm[1] * 1.5], color)) return s - 0.25;
      return Infinity;
    };
    const room = Math.min(run(u1, Math.hypot(...sub(a, p))), run(u2, Math.hypot(...sub(b, p)))) / 2;
    return Math.min(r, room * tan);
  });
}

/** the water-colored corner pieces: one on each bank, at every place a river crosses a shore */
export function riverMouths(shapes, r) {
  const out = [];
  const areas = shapes.filter((s) => s.kind === "area" && s.pts?.length >= 3);
  const rivers = shapes.filter((s) => s.kind !== "area" && s.pts?.length >= 2);
  rivers.forEach((river) => {
    const w = (river.width || 20) / 2;
    const color = String(river.color).toLowerCase();
    areas.filter((a) => String(a.color).toLowerCase() === color).forEach((lake) => {
      const P = lake.pts, n = P.length;
      // a river that stops right at the shore still counts: stretch both ends a little
      const rp = river.pts.map((p) => [...p]);
      const stretch = (i, j) => { const d = norm(sub(rp[i], rp[j])); rp[i] = [rp[i][0] + d[0] * (w + 2), rp[i][1] + d[1] * (w + 2)]; };
      stretch(0, 1); stretch(rp.length - 1, rp.length - 2);
      // every place the middle of the river crosses the shore, in either direction: a river can leave
      // the sea, cross a strip of land and come back to the sea (a strait), with both ends in the water
      const into = (p, u) => !inside([p[0] - u[0] * 0.5, p[1] - u[1] * 0.5], P) && inside([p[0] + u[0] * 0.5, p[1] + u[1] * 0.5], P);
      for (let k = 0; k < rp.length - 1; k++) {
        const p0 = rp[k], p1 = rp[k + 1];
        const dir = norm(sub(p1, p0)), len = Math.hypot(...sub(p1, p0));
        for (let e = 0; e < n; e++) {
          const h = cross(p0, dir, P[e], P[(e + 1) % n]);
          if (!h || h[1] < -1e-6 || h[1] > 1 + 1e-6 || h[0] < -1e-6 || h[0] > len + 1e-6) continue;
          const X = [p0[0] + dir[0] * h[0], p0[1] + dir[1] * h[0]];
          const u = into(X, dir) ? dir : into(X, [-dir[0], -dir[1]]) ? [-dir[0], -dir[1]] : null; // flowing into the lake
          if (!u) continue;
          // each bank finds its own place on the shore (it may cross another side of the lake than the middle of the river)
          for (const side of [1, -1]) {
            const nrm = [-u[1] * side, u[0] * side];
            const bank = [X[0] + nrm[0] * w, X[1] + nrm[1] * w];
            let best = null;
            for (let i = 0; i < n; i++) {
              const a = P[i], b = P[(i + 1) % n];
              const hb = cross(bank, u, a, b);
              if (!hb || hb[1] < -1e-6 || hb[1] > 1 + 1e-6 || Math.abs(hb[0]) > 3 * w) continue;
              const at = [bank[0] + u[0] * hb[0], bank[1] + u[1] * hb[0]];
              if (!into(at, u)) continue; // leaving the lake here, not entering
              if (!best || Math.abs(hb[0]) < Math.abs(best.t)) best = { t: hb[0], i };
            }
            if (!best) continue;
            const a = P[best.i], b = P[(best.i + 1) % n];
            const C = [bank[0] + u[0] * best.t, bank[1] + u[1] * best.t], shore = norm(sub(b, a));
            const fwd = dot(shore, nrm) > 0;
            const r2 = fwd ? shore : [-shore[0], -shore[1]]; // along the shore, away from the river
            // the corner the shore turns at next, and which way it goes from there
            const V = fwd ? b : a, V2 = fwd ? P[(best.i + 2) % n] : P[(best.i - 1 + n) % n];
            out.push({ C, r1: [-u[0], -u[1]], r2, color: river.color, V, e2: norm(sub(V2, V)) });
          }
        }
      }
    });

    // where this river flows into (or across) another river of the same color
    rivers.filter((o) => o !== river && String(o.color).toLowerCase() === color).forEach((other) => {
      const W = (other.width || 20) / 2;
      const B = other.pts;
      const inBand = (p) => distLine(p, B) < W;
      const lakes = areas.filter((a) => String(a.color).toLowerCase() === color);
      const rp = river.pts.map((p) => [...p]);
      const stretch = (i, j) => { const d = norm(sub(rp[i], rp[j])); rp[i] = [rp[i][0] + d[0] * (w + 2), rp[i][1] + d[1] * (w + 2)]; };
      stretch(0, 1); stretch(rp.length - 1, rp.length - 2);
      for (let k = 0; k < rp.length - 1; k++) {
        const p0 = rp[k], p1 = rp[k + 1];
        const len = Math.hypot(...sub(p1, p0));
        const dir = norm(sub(p1, p0));
        for (let i = 0; i < B.length - 1; i++) {
          const e = norm(sub(B[i + 1], B[i])), side = [-e[1], e[0]];
          for (const sb of [1, -1]) {
            // one bank of the other river
            const a = [B[i][0] + side[0] * W * sb, B[i][1] + side[1] * W * sb];
            const b = [B[i + 1][0] + side[0] * W * sb, B[i + 1][1] + side[1] * W * sb];
            const hit = cross(p0, dir, a, b);
            if (!hit || hit[1] < 0 || hit[1] > 1 || hit[0] < 0 || hit[0] > len) continue;
            const X = [p0[0] + dir[0] * hit[0], p0[1] + dir[1] * hit[0]];
            const before = inBand([X[0] - dir[0] * 1.5, X[1] - dir[1] * 1.5]);
            const after = inBand([X[0] + dir[0] * 1.5, X[1] + dir[1] * 1.5]);
            if (before === after) continue;
            const u = after ? dir : [-dir[0], -dir[1]]; // flowing into the other river
            const shore = e;
            for (const s of [1, -1]) {
              const nrm = [-u[1] * s, u[0] * s];
              const bank = [X[0] + nrm[0] * w - u[0] * 4 * W, X[1] + nrm[1] * w - u[1] * 4 * W];
              const h = cross(bank, u, a, b);
              if (!h) continue;
              const C = [bank[0] + u[0] * h[0], bank[1] + u[1] * h[0]];
              if (Math.abs(distLine(C, B) - W) > 1 || lakes.some((l) => inside(C, l.pts))) continue;
              const r2 = dot(shore, nrm) > 0 ? shore : [-shore[0], -shore[1]];
              out.push({ C, r1: [-u[0], -u[1]], r2, color: river.color });
            }
          }
        }
      }
    });
  });
  // a corner found from both rivers is drawn once
  const seen = new Set();
  // only round a corner that really is land: where a river bank runs on along the shore there is no corner, only water
  const wet = wetIn(shapes);
  // how far the land runs from C along a (keeping just inside it, toward b) before the next water
  const landRun = (C, a, b, color, max) => {
    for (let s = 0.25; s <= max; s += 0.25) if (wet([C[0] + a[0] * s + b[0] * 1.5, C[1] + a[1] * s + b[1] * 1.5], color)) return s - 0.25;
    return max;
  };
  const res = [];
  out.forEach(({ C, r1, r2, color: col, V, e2 }) => {
    const k = C.map((v) => Math.round(v)).join(",") + col;
    if (seen.has(k)) return;
    seen.add(k);
    const color = String(col).toLowerCase();
    // the bank meets the shore just short of a corner, leaving a thin sliver of land (a spike) between the bank and
    // the next side of the shore: fill the sliver with water and round from the bank straight onto that next side
    if (V && e2) {
      const phi0 = Math.acos(Math.max(-1, Math.min(1, dot(r1, r2))));
      const reach = r / Math.tan(phi0 / 2), dv = Math.hypot(...sub(V, C));
      const h = dv > 0.5 && dv < reach ? cross(C, r1, V, [V[0] + e2[0], V[1] + e2[1]]) : null;
      if (h && h[0] > 0.5 && h[0] < reach && h[1] < 0.5) {
        const C2 = [C[0] + r1[0] * h[0], C[1] + r1[1] * h[0]];
        const phi = Math.acos(Math.max(-1, Math.min(1, dot(r1, e2))));
        if (phi > 0.05 && phi < Math.PI - 0.05) {
          const tan = Math.tan(phi / 2), tFull = r / tan;
          const room = Math.min(landRun(C2, r1, e2, color, Math.ceil(2 * tFull) + 2), landRun(V, e2, r1, color, Math.ceil(2 * tFull) + 2) + Math.hypot(...sub(V, C2))) / 2;
          const rr = Math.min(r, room * tan);
          const bis = norm([r1[0] + e2[0], r1[1] + e2[1]]);
          if (!wet([C2[0] + bis[0] * 2, C2[1] + bis[1] * 2], color)) {
            // a little bigger than the sliver on its two water sides (shore and bank), so no hairline of land shows
            // there; the third side runs along the land that stays, so it is left where it is
            const G = [(C[0] + V[0] + C2[0]) / 3, (C[1] + V[1] + C2[1]) / 3], gw = 1.5;
            const out1 = (p, q) => { const e = norm(sub(q, p)), m = [-e[1], e[0]]; return dot(m, sub(p, G)) > 0 ? m : [-m[0], -m[1]]; };
            const nS = out1(C, V), nB = out1(C, C2);
            const cc = cross([C[0] + nS[0] * gw, C[1] + nS[1] * gw], norm(sub(V, C)), [C[0] + nB[0] * gw, C[1] + nB[1] * gw], [C2[0] + nB[0] * gw, C2[1] + nB[1] * gw]);
            const Cg = cc ? [C[0] + nS[0] * gw + norm(sub(V, C))[0] * cc[0], C[1] + nS[1] * gw + norm(sub(V, C))[1] * cc[0]] : C;
            res.push({ poly: [Cg, [V[0] + nS[0] * gw, V[1] + nS[1] * gw], V, C2, [C2[0] + nB[0] * gw, C2[1] + nB[1] * gw]], color: col });
            // the sea's own rounding at that shore corner would put a bump of land back beside the sliver: cover it with water
            const toC = norm(sub(C, V)), k = Math.hypot(...sub(C, V)) + 2;
            if (wet([V[0] + (toC[0] + e2[0]) * 1.5, V[1] + (toC[1] + e2[1]) * 1.5], color))
              res.push({ poly: [V, [V[0] + toC[0] * k, V[1] + toC[1] * k], [V[0] + (toC[0] + e2[0]) * k, V[1] + (toC[1] + e2[1]) * k], [V[0] + e2[0] * k, V[1] + e2[1] * k]], color: col });
            const poly = rr >= 1 && fillet(C2, r1, e2, rr);
            if (poly) res.push({ poly, color: col });
            return;
          }
        }
      }
    }
    const phi = Math.acos(Math.max(-1, Math.min(1, dot(r1, r2))));
    if (phi < 0.05 || phi > Math.PI - 0.05) return;
    const tan = Math.tan(phi / 2), tFull = r / tan;
    // a short stretch of land (a narrow island between a river and the sea) gets a smaller curve,
    // so the curves at both ends meet in a half circle instead of overlapping into a point
    const room = Math.min(landRun(C, r1, r2, color, Math.ceil(2 * tFull) + 2), landRun(C, r2, r1, color, Math.ceil(2 * tFull) + 2)) / 2;
    const rr = Math.min(r, room * tan);
    if (rr < 1) return;
    const t = rr / tan, bis = norm([r1[0] + r2[0], r1[1] + r2[1]]);
    const near = [C[0] + bis[0] * 2, C[1] + bis[1] * 2];
    const mid = [C[0] + (r1[0] + r2[0]) * t / 3, C[1] + (r1[1] + r2[1]) * t / 3];
    // only a corner that really is land, where the shore really runs on from the corner (just past it, across the shore, is water)
    const across = [C[0] + (r2[0] - r1[0]) * 3, C[1] + (r2[1] - r1[1]) * 3];
    if (wet(near, color) || wet(mid, color) || !wet(across, color)) return;
    const poly = fillet(C, r1, r2, rr);
    if (poly) res.push({ poly, color: col });
  });
  return res;
}

/** a water-colored corner piece at C, between the land edges going out along r1 and r2 */
function fillet(C, r1, r2, r) {
  const phi = Math.acos(Math.max(-1, Math.min(1, dot(r1, r2))));
  if (phi < 0.05 || phi > Math.PI - 0.05) return null;
  const t = r / Math.tan(phi / 2);
  const bis = norm([r1[0] + r2[0], r1[1] + r2[1]]);
  const O = [C[0] + bis[0] * (r / Math.sin(phi / 2)), C[1] + bis[1] * (r / Math.sin(phi / 2))];
  const T1 = [C[0] + r1[0] * t, C[1] + r1[1] * t], T2 = [C[0] + r2[0] * t, C[1] + r2[1] * t];
  const a1 = Math.atan2(T1[1] - O[1], T1[0] - O[0]), a2 = Math.atan2(T2[1] - O[1], T2[0] - O[0]);
  let d = a2 - a1;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  // the straight sides lie on a bank and a shore, with water beyond both: reach 1.5 past them,
  // so no hairline of land shows where the edges of two water shapes meet
  const inw = (v) => { const p = [-v[1], v[0]]; return dot(p, bis) > 0 ? p : [-p[0], -p[1]]; };
  const n1 = inw(r1), n2 = inw(r2), g = 1.5;
  const poly = [[C[0] - (n1[0] + n2[0]) * g, C[1] - (n1[1] + n2[1]) * g], [T1[0] - n1[0] * g, T1[1] - n1[1] * g]];
  for (let j = 0; j <= 16; j++) { const ang = a1 + (d * j) / 16; poly.push([O[0] + r * Math.cos(ang), O[1] + r * Math.sin(ang)]); }
  poly.push([T2[0] - n2[0] * g, T2[1] - n2[1] * g]);
  return poly;
}

/** shortest distance from p to a polyline */
function distLine(p, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], ab = sub(pts[i + 1], a), L = dot(ab, ab) || 1;
    const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / L));
    best = Math.min(best, Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t));
  }
  return best;
}

/* ---------- spreading stations evenly ---------- */

/** the stretch of a line that holds all these stations, shortest first: { line, route: [station ids in order] } */
export function routeFor(data, ids) {
  const m = mapOf(data), want = new Set(ids);
  let best = null;
  data.lines.forEach((l) => {
    const st = l.stops.map((s) => s.st), n = st.length;
    const at = st.map((s, i) => (want.has(s) ? i : -1)).filter((i) => i >= 0);
    if (new Set(at.map((i) => st[i])).size !== want.size) return;
    let route;
    if (l.loop && n > 2) {
      // go the short way round: start just after the biggest gap between chosen stations
      let gap = -1, start = at[0];
      at.forEach((i, k) => { const nx = at[(k + 1) % at.length], g = (nx - i + n) % n || n; if (g > gap) { gap = g; start = nx; } });
      const len = n - gap + 1;
      route = Array.from({ length: len }, (_, k) => st[(start + k) % n]);
    } else route = st.slice(Math.min(...at), Math.max(...at) + 1);
    if (route.some((s) => !m.nodes[s])) return;
    if (!best || route.length < best.route.length) best = { line: l, route };
  });
  return best;
}

/**
 * Move the chosen stations so they sit evenly along their line, keeping the line's shape.
 * The first and last of them stay put, and so does any station between them that is not chosen.
 */
export function spreadOnLine(data, ids, grid = 1) {
  const r = routeFor(data, ids);
  if (!r) return null;
  const m = mapOf(data), want = new Set(ids), code = r.line.code, route = r.route;
  const keys = route.slice(0, -1).map((a, i) => segKey(code, a, route[i + 1]));
  // the whole path, with the length along it at every point
  const P = [], at = [];
  route.forEach((s, i) => {
    const here = [m.nodes[s].x, m.nodes[s].y];
    if (i) {
      const prev = route[i - 1];
      // the path as drawn, with its automatic 45° bends (they become real bends here)
      straighten([[m.nodes[prev].x, m.nodes[prev].y], ...(m.segs[keys[i - 1]]?.via || []), here], false, LINE_TOL).slice(1, -1).forEach((v) => P.push([...v]));
    }
    at.push(P.length); P.push(here);
  });
  const L = [0];
  for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const pos = at.map((i) => L[i]);
  const pointAt = (d) => {
    let i = 1;
    while (i < P.length - 1 && L[i] < d) i++;
    const seg = L[i] - L[i - 1] || 1, t = Math.max(0, Math.min(1, (d - L[i - 1]) / seg));
    const p = [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t];
    // round the same way from the corner before, so 45° stretches stay exactly 45°
    const q = P[i - 1], g = grid || 1;
    return [q[0] + Math.round((p[0] - q[0]) / g) * g, q[1] + Math.round((p[1] - q[1]) / g) * g];
  };
  // stations that stay put
  const fixed = route.map((s, i) => i === 0 || i === route.length - 1 || !want.has(s));
  const next = [...pos];
  let a = 0;
  for (let b = 1; b < route.length; b++) {
    if (!fixed[b]) continue;
    for (let k = a + 1; k < b; k++) next[k] = pos[a] + ((pos[b] - pos[a]) * (k - a)) / (b - a);
    a = b;
  }
  // the corners of the path, which stay where they are
  const corners = [];
  for (let i = 1; i < P.length - 1; i++) {
    const u = [P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]], v = [P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]];
    const lu = Math.hypot(...u), lv = Math.hypot(...v);
    if (!lu || !lv) continue;
    if (Math.abs((u[0] * v[1] - u[1] * v[0]) / (lu * lv)) > 1e-3 || (u[0] * v[0] + u[1] * v[1]) < 0) corners.push({ d: L[i], p: P[i] });
  }
  let moved = 0;
  route.forEach((s, i) => {
    if (fixed[i]) return;
    const [x, y] = pointAt(next[i]), n = m.nodes[s];
    if (n.x !== x || n.y !== y) moved++;
    n.x = x; n.y = y;
  });
  keys.forEach((key, i) => {
    const via = corners.filter((c) => c.d > next[i] + 0.5 && c.d < next[i + 1] - 0.5).map((c) => [...c.p]);
    if (via.length) (m.segs[key] ||= {}).via = via;
    else if (m.segs[key]) { delete m.segs[key].via; if (!m.segs[key].level) delete m.segs[key]; }
  });
  return { line: r.line, route, moved };
}

/** spread stations evenly in a straight row between the two farthest apart ("row"), or only across ("x") or down ("y") */
export function spreadStraight(data, ids, mode = "row", grid = 1) {
  const m = mapOf(data), N = ids.map((id) => m.nodes[id]).filter(Boolean);
  if (N.length < 3) return 0;
  const g = grid || 1, rnd = (v) => Math.round(v / g) * g;
  if (mode === "x" || mode === "y") {
    N.sort((p, q) => p[mode] - q[mode]);
    const a = N[0][mode], b = N[N.length - 1][mode];
    N.forEach((n, i) => (n[mode] = rnd(a + ((b - a) * i) / (N.length - 1))));
    return N.length;
  }
  let A = N[0], B = N[1], far = -1;
  N.forEach((p) => N.forEach((q) => { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d > far) { far = d; A = p; B = q; } }));
  const u = [B.x - A.x, B.y - A.y];
  N.sort((p, q) => ((p.x - A.x) * u[0] + (p.y - A.y) * u[1]) - ((q.x - A.x) * u[0] + (q.y - A.y) * u[1]));
  const k = N.length - 1;
  N.forEach((n, i) => { if (i && i < k) { n.x = rnd(A.x + (u[0] * i) / k); n.y = rnd(A.y + (u[1] * i) / k); } });
  return N.length;
}
