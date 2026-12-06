// A line overview poster: one line drawn top to bottom, in the look of the network map
// (its station circles and interchange pills, its labels, its legend), only bigger.
// Not map art for Minecraft: a normal picture for screens and print.
//
//   const ov = buildOverview(data, line, opts)   -> { scene, W, H, bg } in px at scale 1
//   paintCanvas(canvas, ov.scene, { W: ov.W * k, H: ov.H * k, s: k, ox: 0, oy: 0, bg: ov.bg })
//   svgFile(ov.scene, { W: ov.W, H: ov.H, s: 1, ox: 0, oy: 0, bg: ov.bg })

import { measure, bounds, fade, segStatus, EXT_INNER, extOf, extensionsOf } from "./transit-render.js";
import { settings, mapOf, roundPoly, legend } from "./transit-map.js";

export const OVERVIEW_DEFAULTS = {
  cols: "auto",      // "auto" | "1" | "2" (two columns: down the left, up the right)
  reverse: false,    // run the line the other way
  header: "line",    // "line" (code and name) | "towards" (the last stop, with an arrow)
  th: true,          // Thai names under the English ones
  legend: true,      // the map's legend at the bottom, with only the lines on this poster
  scale: 2,          // PNG size multiplier
  labels: true,      // use each stop's "Label on signs" for its name ("|" breaks the line)
  here: -1,          // "you are here" stop, as an index into line.stops (-1 = none)
  hereText: "You are here",
  passed: false,     // grey out the stops before "you are here" (not for loops)
  top: -1,          // loop only: the stop drawn first, at the top left, as an index into line.stops (-1 = where the line starts)
  names: "outside",  // "outside" | "inside": which side of the track the station names go (the other lines go on the other side)
};

const Z = 2.4;   // the poster is the map's design, this many times bigger
const PAD = 72;

/**
 * The stops in drawing order, each with the lines it meets at the same station and over a footpath.
 * An extension that carries on from the end of the line is part of the list; one that branches off
 * the side hangs off its junction stop, in that stop's "branches".
 */
export function overviewStops(data, line, reverse, labels = true) {
  const byId = new Map(data.stations.map((s) => [s.id, s]));
  const nodes = data.map?.nodes || {};
  const ringOf = (id) => new Set(String(nodes[id]?.ring || "").toUpperCase().split(/[\s,]+/).filter(Boolean));
  const cellOf = (l, q, id) => ({ code: l.code, n: q.n, color: l.color, ext: extOf(l, q), status: q.status || "open", ring: ringOf(id).has(l.code), line: l });
  const entry = (p, i) => {
    const st = byId.get(p.st) || { id: p.st, en: p.st || "?", th: "" };
    // the order of the station's interchange pill on the map, if it has one
    const order = String(nodes[st.id]?.cells || "").toUpperCase().split(/[\s,]+/).filter(Boolean);
    const rank = (c) => order.indexOf(c) + 1 || 99;
    const same = [];
    for (const l of data.lines) {
      if (l === line) continue;
      const q = l.stops.find((q) => q.st === st.id);
      if (q) same.push(cellOf(l, q, st.id));
    }
    same.sort((a, b) => rank(a.code) - rank(b.code));
    // stations linked by a footpath, each as its own marker
    const linked = new Set(st.walk || []);
    data.stations.forEach((o) => { if ((o.walk || []).includes(st.id)) linked.add(o.id); });
    const walk = [...linked].map((id) => data.lines.flatMap((l) => l.stops.filter((q) => q.st === id).map((q) => cellOf(l, q, id)))).filter((g) => g.length);
    // the name as lines: the sign label when there is one (a leading "|" only matters on signs)
    const lab = labels && p.label ? String(p.label).split("|").map((t) => t.trim()).filter(Boolean) : [];
    const en = lab.length ? lab : [st.en];
    return { i, st, en, name: en.join(" "), own: cellOf(line, p, st.id), same, walk, branches: [] };
  };
  let stops = line.stops.map((p, i) => [p, i]).filter(([p]) => !p.ext).map(([p, i]) => entry(p, i));
  for (const e of extensionsOf(line)) {
    const list = e.stops.map((p) => entry(p, line.stops.indexOf(p)));
    const j = e.junctionStop && stops.find((s) => s.i === line.stops.indexOf(e.junctionStop));
    if (!j) stops.push(...list);
    else if (!e.end) j.branches.push({ ext: extOf(line, e.stops[0]), stops: list });
    else if (j === stops[stops.length - 1]) stops.push(...list);
    else stops.unshift(...list.reverse());
  }
  return reverse ? stops.reverse() : stops;
}

/** 1 or 2: how many columns the poster has with these settings */
export function overviewCols(data, line, opts0 = {}) {
  const o = { ...OVERVIEW_DEFAULTS, ...opts0 };
  const n = overviewStops(data, line, false, true).length;
  const cols = o.cols === "1" || o.cols === 1 ? 1 : o.cols === "2" || o.cols === 2 ? 2 : line.loop || n > 14 ? 2 : 1;
  return cols === 2 && n >= 2 ? 2 : 1;
}
/** the choices for where the names go: inside/outside on two columns, left/right of the track on one */
export const nameSides = (cols) => (cols === 2 ? [["outside", "Outside the line"], ["inside", "Inside the line"]] : [["outside", "Right of the line"], ["inside", "Left of the line"]]);

export function buildOverview(data, line, opts0 = {}) {
  const o = { ...OVERVIEW_DEFAULTS, ...opts0 };
  const S0 = settings(data);
  const S = { lineW: S0.lineW * Z, corner: S0.corner * Z, cell: S0.cell * Z, marker: S0.marker * Z, pillPad: S0.pillPad * Z, font: S0.font * Z, thFont: S0.thFont * Z, gapL: S0.labelGap * Z, ink: S0.ink, bg: S0.bg, walk: S0.walkColor };
  const stops = overviewStops(data, line, !!o.reverse, o.labels !== false);
  // a loop has no ends, so it can start from any stop
  if (line.loop && +o.top >= 0) { const t = stops.findIndex((s) => s.i === +o.top); if (t > 0) stops.push(...stops.splice(0, t)); }
  const n = stops.length;
  const showTh = o.th && stops.some((s) => s.st.th);
  const cols = o.cols === "1" || o.cols === 1 ? 1 : o.cols === "2" || o.cols === 2 ? 2 : line.loop || n > 14 ? 2 : 1;
  const two = cols === 2 && n >= 2;
  const hereK = o.here >= 0 ? stops.findIndex((s) => s.i === +o.here) : -1;
  const passedK = o.passed && !line.loop ? hereK : -1; // stops before this one are greyed out
  const GREY = fade("#8a8a8a", S0.bg, 0.3), GREY_T = fade(S0.ink, S0.bg, 0.5);
  const nLines = Math.max(1, ...stops.map((s) => s.en.length));
  const RH = S.marker * 2 + S.font * (0.45 + 1.05 * nLines) + (showTh ? S.thFont * 1.6 : 0);
  const body = [];

  // ---------- track, as the map draws it ----------
  const track = (pts, status, gone, ext) => {
    const c = gone ? GREY : line.color;
    pts = roundPoly(pts, S.corner);
    if (status === "planned") body.push({ t: "poly", pts, w: S.lineW, color: fade(c, S.bg, 0.6), cap: "round" });
    else if (status === "construction") {
      body.push({ t: "poly", pts, w: S.lineW, color: fade(c, S.bg, 0.72), cap: "round" });
      body.push({ t: "poly", pts, w: S.lineW * 0.55, color: c, cap: "butt", dash: [S.lineW * 1.1, S.lineW * 0.8] });
    } else body.push({ t: "poly", pts, w: S.lineW, color: c, cap: "round" });
    // an extension: the same line, outlined, with a white middle
    if (ext && status !== "construction") body.push({ t: "poly", pts, w: S.lineW * EXT_INNER, color: "#ffffff", cap: "round" });
  };

  // ---------- a station marker: one circle, or a white pill of circles (the first cell sits at x) ----------
  const half = (k) => (k > 1 ? S.marker + S.pillPad : S.marker);
  const markerAt = (x, y, cells, dir) => {
    const k = cells.length, h = half(k), sw = 2 * Z;
    const xs = cells.map((_, i) => x + dir * i * S.cell);
    if (k > 1) {
      const x0 = Math.min(xs[0], xs[k - 1]) - h, x1 = Math.max(xs[0], xs[k - 1]) + h;
      body.push({ t: "rect", x: x0, y: y - h, w: x1 - x0, h: h * 2, rx: h, fill: "#ffffff", stroke: S.ink, sw });
    }
    cells.forEach((c, i) => {
      const color = c.status === "closed" ? "#9a9a9a" : c.status === "planned" ? fade(c.color, S.bg, 0.55) : c.color;
      if (c.ring) body.push({ t: "circle", x: xs[i], y, r: S.marker - 1.25 * Z, fill: "#ffffff", stroke: color, w: 2.5 * Z });
      else body.push({ t: "circle", x: xs[i], y, r: S.marker, fill: color });
      body.push({ t: "text", x: xs[i], y, dx: 0, dy: S.marker * 0.36, text: c.n, size: S.marker * 0.98, weight: 700, color: c.ring ? S.ink : "#ffffff", anchor: "middle" });
    });
    return (k - 1) * S.cell + h; // how far it reaches from x in the direction dir
  };
  const LINK = S.cell * 1.3;
  const groupW = (g) => (g.length - 1) * S.cell + 2 * half(g.length);
  // a branch: its stations in a row on the inner side, names under them
  const bFont = S.font * 0.82, bTh = S.thFont * 0.95;
  const branchGeo = (b) => {
    const names = b.stops.map((s) => Math.max(...s.en.map((t) => measure(t, bFont, 600)), showTh && s.st.th ? measure(s.st.th, bTh, 400, true) : 0));
    const SP = Math.max(S.cell * 2.6, Math.max(...names) + S.gapL * 2.5);
    const first = S.cell * 1.5 + Math.max(S.marker, names[0] / 2 - S.cell * 0.5);
    const offs = b.stops.map((_, i) => first + i * SP);
    return { names, offs, w: offs[offs.length - 1] + Math.max(S.marker, names[names.length - 1] / 2) + S.cell * 0.6 };
  };
  const flip = o.names === "inside";
  // how far a stop's name reaches from the track
  const nameW = (s) => half(1 + s.same.length) + S.gapL * 1.6 + Math.max(...s.en.map((t) => measure(t, S.font, 700)), showTh && s.st.th ? measure(s.st.th, S.thFont, 400, true) : 0);
  const otherW = (s) => (s.same.length ? s.same.length * S.cell + half(s.same.length + 1) : S.marker) + s.branches.reduce((a, b) => a + branchGeo(b).w, 0) + s.walk.reduce((a, g) => a + LINK + groupW(g), 0);

  // what sits on the inner side of the track: the other lines, or (names inside) the name
  const innerW = (s) => (flip ? nameW(s) : otherW(s));
  /** one stop: the marker on the track, other lines on one side (inner, unless the names go inside), the name on the other */
  const stop = (s, x, y, side, k) => {
    const dir = (side === "right" ? -1 : 1) * (flip ? -1 : 1); // the side the other lines go
    const from = body.length, here = k === hereK;
    const cells = [s.own, ...s.same];
    // the label, as on the map: English 600, Thai under it, lighter
    const outer = half(cells.length);
    const tx = x - dir * (outer + S.gapL * 1.6);
    const anchor = dir < 0 ? "start" : "end";
    const lh = S.font * 1.05, tlh = S.thFont * 1.5;
    const th = showTh && s.st.th ? [s.st.th] : [];
    const tag = here && o.hereText ? String(o.hereText).toUpperCase() : "";
    const ts = S.font * 0.46, tagH = tag ? ts * 1.75 : 0;
    const height = tagH + lh * s.en.length + th.length * tlh;
    const top = y - height / 2 + S.font * 0.06 + tagH;
    if (here) {
      // "you are here": a dark card that holds the marker and the name, the track running under it
      const padX = S.font * 0.62, padY = S.font * 0.42;
      const textW = Math.max(...s.en.map((t) => measure(t, S.font, 700)), ...th.map((t) => measure(t, S.thFont, 400)), tag ? measure(tag, ts, 700) * 1.08 : 0);
      const xin = x + dir * ((cells.length - 1) * S.cell + outer + S.marker * 0.45);
      const xout = tx - dir * (textW + padX);
      const ch = Math.max(height + padY * 2, outer * 2 + S.marker * 0.9);
      body.push({ t: "rect", x: Math.min(xin, xout), y: y - ch / 2, w: Math.abs(xout - xin), h: ch, rx: S.font * 0.38, fill: S.ink });
      if (cells.length === 1) body.push({ t: "circle", x, y, r: S.marker + 2 * Z, fill: "#ffffff" });
      if (tag) body.push({ t: "text", x: tx, y: top - tagH, dx: 0, dy: ts * 1.05, text: tag, size: ts, weight: 700, color: line.color === S.ink ? "#ffffff" : fade(line.color, "#ffffff", 0.35), anchor });
    }
    // branches: their track first, so the junction's marker sits on top of it
    let reach = (cells.length - 1) * S.cell + half(cells.length);
    const bs = s.branches.map((b) => {
      const g = branchGeo(b), xs = g.offs.map((d) => x + dir * (reach + d)), at = reach;
      const pts = [x, ...xs];
      b.stops.forEach((q, i) => track([[pts[i], y], [pts[i + 1], y]], segStatus(i ? b.stops[i - 1].own.status : s.own.status, q.own.status), false, true));
      reach += g.w;
      return { b, g, xs, at };
    });
    markerAt(x, y, cells, dir);
    for (const { b, g, xs, at } of bs) {
      b.stops.forEach((q, i) => {
        markerAt(xs[i], y, [q.own], dir);
        const top = y + S.marker + S.gapL * 0.7;
        const qi = q.own.status === "closed" ? "#9a9a9a" : q.own.status === "planned" ? fade(S.ink, S.bg, 0.45) : S.ink;
        q.en.forEach((t, j) => body.push({ t: "text", x: xs[i], y: top, dx: 0, dy: bFont * (0.82 + 1.05 * j), text: t, size: bFont, weight: 600, color: qi, anchor: "middle" }));
        if (showTh && q.st.th) body.push({ t: "text", x: xs[i], y: top, dx: 0, dy: bFont * 1.05 * q.en.length + bTh * 1.05, text: q.st.th, size: bTh, weight: 400, color: fade(qi, S.bg, 0.25), anchor: "middle", th: true });
      });
      // the extension's name (and where to change, for a shuttle) above its track
      const lines = [b.ext.name, ...(b.ext.shuttle ? [`Shuttle, change at ${s.name}`] : [])];
      const size = S.thFont * 1.05, lh = size * 1.3, bottom = y - S.marker - S.gapL * 0.6;
      lines.forEach((t, i) => body.push({ t: "text", x: x + dir * (at + S.cell * 0.4), y: bottom - lines.length * lh, dx: 0, dy: size * 0.95 + i * lh, text: t, size, weight: i ? 500 : 700, color: fade(S.ink, S.bg, 0.4), anchor: dir > 0 ? "start" : "end" }));
      void g;
    }
    for (const g of s.walk) {
      const a = x + dir * reach, b = a + dir * LINK;
      body.push({ t: "poly", pts: [[a + dir * S.marker * 0.3, y], [b - dir * S.marker * 0.3, y]], w: S0.lineW * 0.32 * Z, color: S.walk, cap: "round", dash: [0.1, S0.lineW * 0.55 * Z] });
      const h = half(g.length);
      markerAt(b + dir * h, y, g, dir);
      reach += LINK + groupW(g);
    }
    const dead = s.own.status === "closed", dim = s.own.status === "planned";
    const ink = here ? "#ffffff" : dead ? "#9a9a9a" : dim ? fade(S.ink, S.bg, 0.45) : S.ink;
    const thInk = here ? fade("#ffffff", S.ink, 0.3) : fade(ink, S.bg, 0.25);
    s.en.forEach((t, j) => body.push({ t: "text", x: tx, y: top, dx: 0, dy: S.font * 0.82 + j * lh, text: t, size: S.font, weight: here ? 700 : 600, color: ink, anchor }));
    th.forEach((t) => body.push({ t: "text", x: tx, y: top, dx: 0, dy: lh * s.en.length + S.thFont * 1.05, text: t, size: S.thFont, weight: 400, color: thInk, anchor, th: true }));
    if (k < passedK) greyOut(body.slice(from));
  };
  /** grey out what was drawn for a stop already passed (white stays white) */
  const greyOut = (items) => items.forEach((it) => {
    for (const key of ["color", "fill", "stroke"]) {
      const v = it[key];
      if (typeof v !== "string" || v[0] !== "#" || v.length !== 7 || v.toLowerCase() === "#ffffff") continue;
      it[key] = it.t === "text" ? (it.th ? fade(GREY_T, S.bg, 0.3) : GREY_T) : GREY;
    }
  });
  /** two white chevrons on the track just after "you are here", pointing the way the train goes (ux, uy),
      the pair centred on x, y. Drawn after the stops, so the "you are here" card never covers them. */
  const arrows = [];
  const chevrons = (x, y, ux, uy, color = "#ffffff") => {
    const c = S.lineW * 0.3, px = -uy, py = ux;
    for (const k of [0, 1]) {
      const d = c * 1.25 * (k - 0.5), cx = x + ux * d, cy = y + uy * d;
      const back = (s) => [cx - ux * c * 0.5 + px * c * s, cy - uy * c * 0.5 + py * c * s];
      arrows.push({ t: "poly", pts: [back(-1), [cx + ux * c * 0.5, cy + uy * c * 0.5], back(1)], w: S.lineW * 0.17, color, cap: "round" });
    }
  };
  // to the next stop: on a straight stretch, past the middle; round a turn, on its across part (turn = [x, y, ux, uy])
  const ahead = (a, b, k, turn) => {
    if (k !== hereK || hereK < 0) return;
    const color = isExt(k) ? line.color : "#ffffff";
    if (turn) return chevrons(turn[0], turn[1], turn[2], turn[3], color);
    const dy = Math.sign(b[1] - a[1]) || 1;
    chevrons(a[0], a[1] + dy * Math.abs(b[1] - a[1]) * 0.6, 0, dy, color);
  };
  const gone = (k) => k + 1 <= passedK; // the stretch from stop k to k + 1 is behind
  const isExt = (k) => !!(stops[k].own.ext || stops[(k + 1) % n].own.ext);
  /** where the line meets an extension: its name, and for a shuttle where to change, beside that stretch */
  const notes = [];
  const extNote = (k, x, y, side) => {
    const a = stops[k], b = stops[(k + 1) % n];
    if (!a.own.ext === !b.own.ext) return;
    const e = (a.own.ext || b.own.ext), j = a.own.ext ? b : a;
    notes.push({ x, y, side, lines: [e.name, ...(e.shuttle ? [`Shuttle, change at ${j.name}`] : [])], gone: gone(k) });
  };

  if (!two) {
    const ys = stops.map((_, k) => k * RH);
    for (let k = 0; k < n - 1; k++) {
      track([[0, ys[k]], [0, ys[k + 1]]], segStatus(stops[k].own.status, stops[k + 1].own.status), gone(k), isExt(k));
      extNote(k, 0, (ys[k] + ys[k + 1]) / 2, "right");
    }
    if (line.loop && n > 2) {
      // a loop on one column: the closing stretch runs round the back, past the other lines
      const bx = -(Math.max(...stops.map(innerW)) + S.cell * 1.4), t = RH * 0.7;
      track([[0, ys[n - 1]], [0, ys[n - 1] + t], [bx, ys[n - 1] + t], [bx, -t], [0, -t], [0, 0]], segStatus(stops[n - 1].own.status, stops[0].own.status), false, isExt(n - 1));
    }
    if (n === 1) track([[0, 0], [0, 0.01]], stops[0].own.status);
    const bx = line.loop && n > 2 ? -(Math.max(...stops.map(innerW)) + S.cell * 1.4) : 0;
    for (let k = 0; k < n; k++) if (k < n - 1 || (line.loop && n > 2)) ahead([0, ys[k]], [0, ys[k + 1]], k, k < n - 1 ? null : [bx / 2, ys[n - 1] + RH * 0.7, -1, 0]);
    stops.forEach((s, k) => stop(s, 0, ys[k], "right", k));
  } else {
    const T = Math.ceil(n / 2);
    const left = stops.slice(0, T), right = stops.slice(T);
    const RX = Math.max(S.cell * 8, Math.max(...left.map(innerW)) + Math.max(0, ...right.map(innerW)) + S.cell * 2.4);
    // the shorter right-hand column (an odd number of stops) sits centred against the left one
    const off = ((T - (n - T)) * RH) / 2;
    const pos = stops.map((_, k) => (k < T ? [0, k * RH] : [RX, (T - 1 - (k - T)) * RH - off]));
    // the turn at the bottom (and the top of a loop) keeps clear of the rows next to it, with more room
    // where a branch hangs its names under its stations, or its name above them
    const below = (s) => (s?.branches.length ? Math.max(...s.branches.flatMap((b) => b.stops.map((q) => S.marker + S.gapL * 0.7 + bFont * 1.05 * q.en.length + (showTh && q.st.th ? bTh * 1.6 : 0)))) : 0);
    const above = (s) => (s?.branches.length ? S.marker + S.gapL * 0.6 + S.thFont * 1.05 * 1.3 * Math.max(...s.branches.map((b) => (b.ext.shuttle ? 2 : 1))) : 0);
    const clear = RH * 0.75;
    const bottom = (T - 1) * RH + Math.max(clear, Math.max(below(stops[T - 1]), below(stops[T])) + RH * 0.4);
    const top = -Math.max(clear, Math.max(above(stops[0]), above(stops[n - 1])) + RH * 0.4);
    for (let k = 0; k < n - 1; k++) {
      const a = pos[k], b = pos[k + 1], st = segStatus(stops[k].own.status, stops[k + 1].own.status);
      track(k === T - 1 ? [a, [0, bottom], [RX, bottom], b] : [a, b], st, gone(k), isExt(k));
      if (k === T - 1) extNote(k, RX / 2, bottom + S.thFont * 1.2, "middle");
      else extNote(k, a[0], (a[1] + b[1]) / 2, k < T ? "left" : "right");
    }
    if (line.loop) track([pos[n - 1], [RX, top], [0, top], pos[0]], segStatus(stops[n - 1].own.status, stops[0].own.status), false, isExt(n - 1));
    for (let k = 0; k < n; k++) if (k < n - 1 || line.loop) ahead(pos[k], pos[k + 1], k, k === T - 1 ? [RX / 2, bottom, 1, 0] : k === n - 1 ? [RX / 2, top, -1, 0] : null);
    stops.forEach((s, k) => stop(s, pos[k][0], pos[k][1], k < T ? "left" : "right", k));
  }

  body.push(...arrows);
  for (const nt of notes) {
    const size = S.thFont * 1.05, lh = size * 1.3;
    const anchor = nt.side === "right" ? "start" : nt.side === "left" ? "end" : "middle";
    const x = nt.side === "middle" ? nt.x : nt.x + (nt.side === "right" ? 1 : -1) * (S.marker + S.gapL * 1.6);
    const top = nt.side === "middle" ? nt.y : nt.y - (nt.lines.length * lh) / 2;
    const ink = nt.gone ? GREY_T : fade(S.ink, S.bg, 0.4);
    nt.lines.forEach((t, i) => body.push({ t: "text", x, y: top, dx: 0, dy: size * 0.95 + i * lh, text: t, size, weight: i ? 500 : 700, color: ink, anchor }));
  }

  // ---------- header, in the type of the map legend ----------
  const head = [];
  const icon = data.map?.legend?.icons?.[line.kind];
  const term = [...stops].reverse().find((s) => !s.own.ext?.shuttle) || stops[n - 1];
  let hx = PAD;
  const HY = PAD + 46; // baseline of the title
  if (icon?.d) { const s = 52, w = (s * icon.vw) / icon.vh; head.push({ t: "icon", x: hx + w / 2, y: HY - 19, size: s, vw: icon.vw, vh: icon.vh, d: icon.d, fill: icon.color || S.ink }); hx += w + 18; }
  if (o.header === "towards" && term) {
    head.push({ t: "text", x: hx, y: HY - 58, dx: 0, dy: 0, text: "Towards", size: 24, weight: 600, color: fade(S.ink, S.bg, 0.4), anchor: "start" });
    const r = 25;
    head.push({ t: "circle", x: hx + r, y: HY - 17, r, fill: line.color });
    head.push({ t: "text", x: hx + r, y: HY - 17, dx: 0, dy: r * 0.36, text: term.own.n, size: r * 0.98, weight: 700, color: "#ffffff", anchor: "middle" });
    head.push({ t: "text", x: hx + 2 * r + 16, y: HY, dx: 0, dy: 0, text: term.name, size: 52, weight: 700, color: S.ink, anchor: "start" });
    hx += 2 * r + 16 + measure(term.name, 52, 700);
  } else {
    const cw = Math.max(60, measure(line.code, 30, 700) + 24);
    head.push({ t: "rect", x: hx, y: HY - 39, w: cw, h: 42, rx: 3, fill: line.color });
    head.push({ t: "text", x: hx + cw / 2, y: HY - 39, dx: 0, dy: 32, text: line.code, size: 30, weight: 700, color: "#ffffff", anchor: "middle" });
    head.push({ t: "text", x: hx + cw + 18, y: HY, dx: 0, dy: 0, text: line.name, size: 52, weight: 700, color: S.ink, anchor: "start" });
    hx += cw + 18 + measure(line.name, 52, 700);
  }
  const arrow = o.header === "towards";
  const headH = HY + 34;

  // ---------- size and placement ----------
  body.forEach((s) => { if (s.t === "text") s.dy ??= 0; });
  const b = bounds(body);
  const bw = b.x1 - b.x0;
  const met = [line, ...data.lines.filter((l) => l !== line && stops.some((s) => s.same.some((c) => c.line === l) || s.walk.some((g) => g.some((c) => c.line === l))))];
  const L = { ...mapOf(data).legend };
  let legB = null;
  if (o.legend) {
    const tmp = [];
    legend(tmp, data, { ...S0, w: 1e5, h: 1e5 }, { ...L, x: 0, y: 0, boxWide: false }, { lines: met, noGround: true });
    const box = tmp.find((t) => t.t === "rect" && t.ref === "legend:0");
    legB = { x0: box.x, y0: box.y, x1: box.x + box.w, y1: box.y + box.h };
  }
  const W = Math.round(Math.max(800, bw + 2 * PAD, hx + (arrow ? 140 : 0) + PAD, legB ? legB.x1 - legB.x0 + 2 * PAD : 0));
  const bodyTop = headH + 26 + PAD * 0.9;
  const dx = (W - bw) / 2 - b.x0, dy = bodyTop - b.y0;
  for (const s of body) { if (s.pts) s.pts = s.pts.map(([x, y]) => [x + dx, y + dy]); else { s.x += dx; s.y += dy; } }
  const bodyBottom = bodyTop + (b.y1 - b.y0);

  const scene = [];
  scene.push(...head);
  // the line's colour bar under the title, like the bar under each line in the legend
  scene.push({ t: "rect", x: PAD, y: headH, w: W - 2 * PAD, h: 8, fill: line.color });
  if (arrow) {
    const ax = W - PAD - 74, ay = HY - 17;
    scene.push({ t: "poly", pts: [[ax, ay], [ax + 70, ay]], w: 10, color: S.ink, cap: "butt" });
    scene.push({ t: "poly", pts: [[ax + 40, ay - 30], [ax + 68, ay], [ax + 40, ay + 30]], w: 10, color: S.ink, cap: "butt" });
  }
  scene.push(...body);

  let H = Math.round(bodyBottom + PAD);
  if (legB) {
    const lw = legB.x1 - legB.x0, lh = legB.y1 - legB.y0;
    const wide = L.box && L.boxWide;
    const ly0 = bodyBottom + PAD * 1.1;
    H = Math.round(ly0 + lh + (wide ? 0 : PAD));
    const x0 = wide ? PAD - legB.x0 : (W - lw) / 2 - legB.x0;
    legend(scene, data, { ...S0, w: W, h: H }, { ...L, x: x0, y: ly0 - legB.y0 }, { lines: met, noGround: true });
  }
  return { scene, W, H, bg: S.bg };
}
