// Draws a line-diagram sign (a straight strip or a loop) from the transit data.
//
//   const scene = buildSign(data, sign, measure)   -> shapes in "design units"
//   drawCanvas(ctx, scene, sign)                    -> the exact map-art pixels (128 px per block)
//   toSVG(scene, sign)                              -> the same picture as an SVG file
//
// Nothing here is automatic about WHERE things go on a network map: a sign is always one line,
// laid out from its stops in order. The settings of the sign only change sizes and spacing.

export const BLOCK = 128;
export const STATUSES = { open: "Open", construction: "Under construction", planned: "Planned", closed: "Closed" };

export const DEFAULTS = {
  bw: 3, bh: 1,               // size in blocks (one block = 128 x 128 px of map art)
  from: 0, to: -1,            // first and last stop shown, as places in line.stops (strip only; -1 = the last stop)
  reverse: false,             // draw the line the other way round
  ext: "",                    // "" = the main line, or the name of one of its extensions (a sign of its own)
  openOnly: false,            // leave out stations that are not open yet (or closed)
  here: -1,                   // "you are here" stop (-1 = none)
  hereText: "You are here",
  codes: true,                // "[LM03]" before the name
  codeBreak: false,           // the code on a line of its own
  wrap: 22,                   // longest line of a label, in letters (a "|" in a stop's label forces a break)
  font: 30, weight: 700, angle: 35,
  spacing: 180, thick: 35, r: 20, ring: 5.5,
  bars: true, barW: 14, barH: 48, barGap: 8, barTop: 16,
  corner: 60, rowGap: 0, top: 0, // loop only: corner radius, distance between the rows (0 = automatic), stop at the top left
  pad: 6, fit: 100, bg: "#ffffff", ink: "#111111",
};

// Named looks a sign can start from (sign.preset). Its own settings still win over the preset.
export const PRESETS = {
  default: { name: "Default", v: {} },
  legacy: { name: "Legacy", v: { font: 24, weight: 600, angle: 40, thick: 46, r: 21, barH: 80 } },
};
/** the settings a sign falls back to: the defaults with its preset on top */
export const styleOf = (sign) => ({ ...DEFAULTS, ...(PRESETS[sign?.preset]?.v || {}) });

const DIM = { construction: 1, planned: 2 };
export const segStatus = (a, b) => (Math.max(DIM[a] || 0, DIM[b] || 0) === 2 ? "planned" : Math.max(DIM[a] || 0, DIM[b] || 0) === 1 ? "construction" : "open");
const GREY = "#9a9a9a";

/** mix a color with the background (for planned things) */
// ---------- extensions: a named stretch of a line (stop.ext), drawn as an outlined (double) line in the line's colour ----------
// line.exts[name] = { shuttle: true } when it runs as its own shuttle, and you change at the junction
export const EXT_INNER = 0.42; // the white middle of an extension's track, as a share of the line width
export const extOf = (line, p) => (p?.ext ? { name: p.ext, shuttle: !!line.exts?.[p.ext]?.shuttle } : null);
/**
 * The extensions of a line, in stop order. Each one leaves the main line at a junction stop: by default the main
 * stop just before it in the list (or just after, for one at the start), or the one set in line.exts[name].from.
 *   stops: its stops going out from the junction
 *   end:   it carries straight on from the end of the main line (else it is a branch off the side)
 */
export function extensionsOf(line) {
  const st = line.stops, out = [];
  const main = st.filter((p) => !p.ext);
  st.forEach((p) => {
    if (!p.ext || out.some((e) => e.name === p.ext)) return;
    const idx = st.map((q, j) => (q.ext === p.ext ? j : -1)).filter((j) => j >= 0);
    const before = st.slice(0, idx[0]).reverse().find((q) => !q.ext);
    const after = st.slice(idx[idx.length - 1] + 1).find((q) => !q.ext);
    const set = line.exts?.[p.ext]?.from;
    const junction = main.find((q) => q.st === set) || before || after || null;
    const jAt = st.indexOf(junction), ji = main.indexOf(junction);
    let stops = idx.map((j) => st[j]);
    if (junction && jAt > idx[0]) stops = stops.reverse();
    const end = !!junction && !line.loop && ((ji === main.length - 1 && jAt < idx[0]) || (ji === 0 && jAt > idx[0]));
    out.push({ name: p.ext, shuttle: !!line.exts?.[p.ext]?.shuttle, junction: junction?.st || null, junctionStop: junction, stops, end, color: line.color });
  });
  return out;
}

/** the pieces of track of a line, as pairs of stops: the main line in order (round, for a loop), then each extension out from its junction */
export function trackPairs(line) {
  const main = line.stops.filter((p) => !p.ext);
  const pairs = main.slice(0, -1).map((p, i) => [p, main[i + 1]]);
  if (line.loop && main.length > 2) pairs.push([main[main.length - 1], main[0]]);
  for (const e of extensionsOf(line)) {
    const chain = e.junctionStop ? [e.junctionStop, ...e.stops] : e.stops;
    chain.slice(0, -1).forEach((p, i) => pairs.push([p, chain[i + 1]]));
  }
  return pairs;
}

export function fade(hex, bg, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex), b = p(bg);
  return "#" + a.map((v, i) => Math.round(v * (1 - t) + b[i] * t).toString(16).padStart(2, "0")).join("");
}

/** the stops a sign can show: the main line without its extensions, or one extension (from its junction out) */
export function signStops(line, ext) {
  if (!line) return [];
  const e = ext ? extensionsOf(line).find((x) => x.name === ext) : null;
  if (e) return [e.junctionStop, ...e.stops].filter(Boolean);
  return line.stops.filter((p) => !p.ext);
}

/** the stops of the sign's line, in drawing order, with everything needed to draw them */
export function stopsFor(data, sign) {
  const line = data.lines.find((l) => l.code === sign.line);
  if (!line) return { line: null, stops: [], loop: false };
  const isExt = !!(sign.ext && extensionsOf(line).some((x) => x.name === sign.ext));
  let loop = !!line.loop && !isExt; // an extension is always a strip
  const ring = loop; // a loop line's sign has no first and last stop to cut it, even when it is drawn as a strip
  const byId = new Map(data.stations.map((s) => [s.id, s]));
  const order = data.lines.map((l) => l.code);
  let stops = signStops(line, isExt ? sign.ext : "").map((p) => {
    const i = line.stops.indexOf(p);
    const st = byId.get(p.st) || { id: p.st, en: p.st || "?" };
    let bars;
    if (p.bars) bars = p.bars.split(/\s+/).filter(Boolean);
    else {
      const near = new Set([st.id, ...(st.walk || [])]);
      data.stations.forEach((o) => { if ((o.walk || []).includes(st.id)) near.add(o.id); });
      bars = order.filter((c) => c !== line.code && data.lines.find((l) => l.code === c).stops.some((q) => near.has(q.st)));
    }
    const colors = bars.map((c) => data.lines.find((l) => l.code === c)?.color).filter(Boolean);
    return { i, st, code: line.code + p.n, n: p.n, status: p.status || "open", label: p.label || "", bars: colors };
  });
  if (sign.openOnly && stops.some((s) => s.status !== "open")) {
    // a loop with stations left out is no longer a ring: a strip, starting just after the gap
    if (loop) {
      const k = stops.findIndex((s, j) => s.status === "open" && stops[(j - 1 + stops.length) % stops.length].status !== "open");
      if (k > 0) stops = stops.slice(k).concat(stops.slice(0, k));
      loop = false;
    }
    stops = stops.filter((s) => s.status === "open");
  }
  if (!ring) {
    // first and last stop, by their place in line.stops (one left out is skipped over)
    const a = Math.max(0, stops.findIndex((s) => s.i >= (sign.from || 0)));
    let b = stops.length - 1;
    if (sign.to >= 0) { const k = stops.findLastIndex((s) => s.i <= sign.to); if (k >= 0) b = k; }
    stops = stops.slice(Math.min(a, b), b + 1);
  }
  if (sign.reverse) stops.reverse();
  return { line, stops, loop };
}

/** split a label into lines: the code first, then the name wrapped by words */
function labelLines(s, sign) {
  const code = sign.codes ? `[${s.code}]` : "";
  let parts;
  if (s.label) parts = s.label.split("|").map((t) => t.trim());
  else {
    parts = [];
    for (const w of s.st.en.split(/\s+/)) {
      const cur = parts[parts.length - 1];
      const room = sign.wrap - (parts.length === 1 && code && !sign.codeBreak ? code.length + 1 : 0);
      if (cur !== undefined && (cur + " " + w).length <= room) parts[parts.length - 1] = cur + " " + w;
      else parts.push(w);
    }
    if (code && sign.codeBreak) parts.unshift("");
  }
  if (code) parts[0] = parts[0] ? `${code} ${parts[0]}` : code;
  return parts.filter((t, i) => t || i === 0);
}

/** a label: a column of rotated text lines hanging off a point */
function label(scene, x, y, lines, sign, side, style) {
  const a = sign.angle, lh = sign.font * 1.18;
  lines.forEach((text, k) => {
    // above: the last line sits on the point, earlier lines stack away from it.
    // below: the first line hangs from the point, later lines stack under it.
    const dy = side === "above" ? -(lines.length - 1 - k) * lh : sign.font * 0.74 + k * lh;
    scene.push({ t: "text", x, y, dx: 0, dy, text, size: sign.font, weight: style.weight, color: style.color, anchor: side === "above" ? "start" : "end", angle: a });
  });
}

function stationStyle(s, sign) {
  if (s.status === "closed") return { fill: "#e2e2e2", stroke: GREY, text: GREY };
  if (s.status === "planned") return { fill: sign.bg, stroke: fade(sign.ink, sign.bg, 0.55), text: fade(sign.ink, sign.bg, 0.5) };
  return { fill: "#ffffff", stroke: sign.ink, text: sign.ink };
}

function drawStation(scene, x, y, s, sign, here) {
  const st = stationStyle(s, sign);
  if (here) {
    scene.push({ t: "circle", x, y, r: sign.r + sign.ring, fill: sign.ink });
    scene.push({ t: "circle", x, y, r: sign.r * 0.42, fill: "#ffffff" });
  } else {
    scene.push({ t: "circle", x, y, r: sign.r - sign.ring / 2, fill: st.fill, stroke: st.stroke, w: sign.ring });
  }
  return st;
}

function segment(scene, pts, status, color, sign) {
  if (status === "planned") scene.push({ t: "poly", pts, w: sign.thick, color: fade(color, sign.bg, 0.6), cap: "round" });
  else if (status === "construction") {
    scene.push({ t: "poly", pts, w: sign.thick, color: fade(color, sign.bg, 0.72), cap: "round" });
    scene.push({ t: "poly", pts, w: sign.thick * 0.5, color, cap: "butt", dash: [sign.thick * 0.55, sign.thick * 0.45] });
  } else scene.push({ t: "poly", pts, w: sign.thick, color, cap: "round" });
}

function barsAt(scene, x, y0, dir, s, sign) {
  if (!sign.bars || !s.bars.length) return;
  const n = s.bars.length, total = n * sign.barW + (n - 1) * sign.barGap;
  s.bars.forEach((c, k) => {
    const bx = x - total / 2 + k * (sign.barW + sign.barGap);
    const by = dir > 0 ? y0 : y0 - sign.barH;
    scene.push({ t: "rect", x: bx, y: by, w: sign.barW, h: sign.barH, fill: s.status === "closed" ? GREY : c });
  });
}

/** everything on the sign, in design units */
export function buildSign(data, sign0) {
  const sign = { ...styleOf(sign0), ...sign0 };
  const { line, stops, loop } = stopsFor(data, sign);
  const scene = [];
  if (!line || !stops.length) return { scene, sign, line, stops, loop };
  const color = line.color;
  const hereStop = sign.here >= 0 ? line.stops[sign.here] : null;
  const isHere = (s) => hereStop && s.i === sign.here;
  const textStyle = (s, st) => ({ color: st.text, weight: isHere(s) ? 700 : sign.weight });
  const lift = sign.r + 6; // gap between a circle and its label

  if (!loop) {
    const xs = stops.map((_, k) => k * sign.spacing);
    if (stops.length === 1) segment(scene, [[0, 0], [0.01, 0]], stops[0].status, color, sign);
    for (let k = 0; k < stops.length - 1; k++) segment(scene, [[xs[k], 0], [xs[k + 1], 0]], segStatus(stops[k].status, stops[k + 1].status), color, sign);
    stops.forEach((s, k) => {
      barsAt(scene, xs[k], sign.thick / 2 + sign.barTop, 1, s, sign);
      const st = drawStation(scene, xs[k], 0, s, sign, isHere(s));
      label(scene, xs[k] - sign.r * 0.35, -lift, labelLines(s, sign), sign, "above", textStyle(s, st));
      if (isHere(s) && sign.hereText) {
        const y = sign.thick / 2 + sign.barTop + (sign.bars && s.bars.length ? sign.barH + 12 : 0);
        scene.push({ t: "pill", x: xs[k], y, text: sign.hereText, size: sign.font * 0.8, weight: 700, fill: sign.ink, color: "#ffffff" });
      }
    });
    return { scene, sign, line, stops, loop };
  }

  // ---------- loop: a rounded rectangle, the top row left to right, the bottom row right to left ----------
  const n = stops.length;
  const start = Math.max(0, stops.findIndex((s) => s.i === sign.top)); // the top-left stop, by its place in line.stops
  const ring = stops.slice(start).concat(stops.slice(0, start));
  const T = Math.ceil(n / 2), B = n - T, cols = Math.max(T, B, 1);
  const rc = Math.max(4, sign.corner);
  const side = Math.max(rc, sign.spacing * 0.42);
  const reach = sign.thick / 2 + sign.barTop + (sign.bars ? sign.barH : 0);
  const H = sign.rowGap > 0 ? sign.rowGap : Math.max(reach * 2 + 24, rc * 2 + 10);
  const L = -side, R = (cols - 1) * sign.spacing + side;
  const r2 = Math.min(rc, H / 2, side);
  const topLen = R - L - 2 * r2, sideLen = H - 2 * r2, arc = (Math.PI * r2) / 2;
  const P = 2 * topLen + 2 * sideLen + 4 * arc;
  const bOff = ((cols - B) * sign.spacing) / 2;

  const pos = ring.map((s, k) => {
    if (k < T) { const x = k * sign.spacing; return { x, y: 0, top: true, d: x - (L + r2) }; }
    const x = (cols - 1 - (k - T)) * sign.spacing - bOff;
    return { x, y: H, top: false, d: topLen + arc + sideLen + arc + (R - r2 - x) };
  });

  const pointAt = (d) => {
    d = ((d % P) + P) % P;
    const segs = [
      [topLen, (t) => [L + r2 + t, 0]],
      [arc, (t) => { const a = -Math.PI / 2 + t / r2; return [R - r2 + r2 * Math.cos(a), r2 + r2 * Math.sin(a)]; }],
      [sideLen, (t) => [R, r2 + t]],
      [arc, (t) => { const a = t / r2; return [R - r2 + r2 * Math.cos(a), H - r2 + r2 * Math.sin(a)]; }],
      [topLen, (t) => [R - r2 - t, H]],
      [arc, (t) => { const a = Math.PI / 2 + t / r2; return [L + r2 + r2 * Math.cos(a), H - r2 + r2 * Math.sin(a)]; }],
      [sideLen, (t) => [L, H - r2 - t]],
      [arc, (t) => { const a = Math.PI + t / r2; return [L + r2 + r2 * Math.cos(a), r2 + r2 * Math.sin(a)]; }],
    ];
    for (const [len, f] of segs) { if (d <= len + 1e-9) return f(d); d -= len; }
    return [L + r2, 0];
  };
  const path = (d0, d1) => {
    const pts = [];
    const steps = Math.max(2, Math.ceil((d1 - d0) / 4));
    for (let i = 0; i <= steps; i++) pts.push(pointAt(d0 + ((d1 - d0) * i) / steps));
    return pts;
  };

  // the order around the loop follows the line (reversed signs run the other way)
  const segs = ring.map((s, k) => {
    const nk = (k + 1) % n;
    let d0 = pos[k].d, d1 = pos[nk].d;
    if (d1 <= d0) d1 += P;
    return { d0, d1, status: segStatus(s.status, ring[nk].status) };
  });
  // solid parts first so dashed parts sit on top
  segs.filter((g) => g.status === "open").forEach((g) => segment(scene, path(g.d0, g.d1), "open", color, sign));
  segs.filter((g) => g.status !== "open").forEach((g) => segment(scene, path(g.d0, g.d1), g.status, color, sign));

  ring.forEach((s, k) => {
    const p = pos[k];
    if (p.top) barsAt(scene, p.x, sign.thick / 2 + sign.barTop, 1, s, sign);
    else barsAt(scene, p.x, H - sign.thick / 2 - sign.barTop, -1, s, sign);
  });
  ring.forEach((s, k) => {
    const p = pos[k];
    const st = drawStation(scene, p.x, p.y, s, sign, isHere(s));
    if (p.top) label(scene, p.x - sign.r * 0.35, -lift, labelLines(s, sign), sign, "above", textStyle(s, st));
    else label(scene, p.x + sign.r * 0.35, H + lift, labelLines(s, sign), sign, "below", textStyle(s, st));
  });
  return { scene, sign, line, stops, loop };
}

/* ---------- drawing primitives, shared by the signs and the network map ----------
   poly   { pts, w, color, fill, closed, cap, dash }
   circle { x, y, r, fill, stroke, w }
   rect   { x, y, w, h, fill, rx, stroke, sw }
   pill   { x, y, text, size, weight, fill, color }       (the "You are here" tag)
   text   { x, y, dx, dy, text, size, weight, color, anchor: start|middle|end, angle, th }
   icon   { x, y, size, vw, vh, d, fill }   (a Font Awesome icon: path d in a vw x vh box, drawn size tall, centred on x, y)
   Any shape may carry ref: "kind:id", which the map editor uses to know what was clicked. */
export const FAMILY = 'Inter, "Noto Sans Thai", sans-serif';
export const FAMILY_TH = '"Noto Sans Thai", Inter, sans-serif';
const fam = (s) => (s.th ? FAMILY_TH : FAMILY);
let mctx;
export function measure(text, size, weight, th) {
  if (!mctx) mctx = document.createElement("canvas").getContext("2d");
  mctx.font = `${weight} ${size}px ${th ? FAMILY_TH : FAMILY}`;
  return mctx.measureText(text).width;
}

export function textBox(s) {
  const w = measure(s.text, s.size, s.weight, s.th);
  const lx0 = s.anchor === "end" ? -w : s.anchor === "middle" ? -w / 2 : 0;
  return { lx0, lx1: lx0 + w, ly0: s.dy - s.size * 0.76, ly1: s.dy + s.size * 0.24 };
}

export function bounds(scene) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const s of scene) {
    if (s.t === "poly") { const h = (s.w || 0) / 2; s.pts.forEach(([x, y]) => { add(x - h, y - h); add(x + h, y + h); }); }
    else if (s.t === "circle") { const r = s.r + (s.w || 0) / 2; add(s.x - r, s.y - r); add(s.x + r, s.y + r); }
    else if (s.t === "rect") { add(s.x, s.y); add(s.x + s.w, s.y + s.h); }
    else if (s.t === "icon") { const w = (s.vw / s.vh) * s.size; add(s.x - w / 2, s.y - s.size / 2); add(s.x + w / 2, s.y + s.size / 2); }
    else if (s.t === "pill") { const w = measure(s.text, s.size, s.weight) + s.size * 1.2; add(s.x - w / 2, s.y); add(s.x + w / 2, s.y + s.size * 1.7); }
    else if (s.t === "text") {
      const b = textBox(s);
      const a = (-(s.angle || 0) * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a);
      for (const [lx, ly] of [[b.lx0, b.ly0], [b.lx1, b.ly0], [b.lx0, b.ly1], [b.lx1, b.ly1]]) add(s.x + (s.dx || 0) * 0 + lx * c - ly * n + (s.dx || 0) * c, s.y + lx * n + ly * c + (s.dx || 0) * n);
    }
  }
  return x0 === Infinity ? { x0: 0, y0: 0, x1: 1, y1: 1 } : { x0, y0, x1, y1 };
}

// "base" shapes are the ground (background, water, land). A "knock" shape shows the ground
// instead of its own color: the gap around lines and stations, which then vanishes over water.
export function paint(ctx, scene) {
  let pat = null;
  const ground = () => {
    if (pat) return pat;
    const c = document.createElement("canvas"); c.width = ctx.canvas.width; c.height = ctx.canvas.height;
    const g = c.getContext("2d"), m = ctx.getTransform();
    g.setTransform(m); paint(g, scene.filter((x) => x.base));
    pat = ctx.createPattern(c, "no-repeat"); pat.setTransform(m.inverse());
    return pat;
  };
  for (const s0 of scene) {
    const s = s0.knock ? { ...s0, ...(s0.fill ? { fill: ground() } : {}), ...(s0.color ? { color: ground() } : {}) } : s0;
    ctx.save();
    if (s.t === "poly") {
      ctx.beginPath(); s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (s.closed) ctx.closePath();
      if (s.fill && s.fill !== "transparent") { ctx.fillStyle = s.fill; ctx.fill(); }
      if (s.color && s.w) { ctx.lineWidth = s.w; ctx.strokeStyle = s.color; ctx.lineCap = s.cap || "round"; ctx.lineJoin = "round"; ctx.setLineDash(s.dash || []); ctx.stroke(); }
    } else if (s.t === "circle") {
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      if (s.fill && s.fill !== "transparent") { ctx.fillStyle = s.fill; ctx.fill(); }
      if (s.stroke) { ctx.lineWidth = s.w; ctx.strokeStyle = s.stroke; ctx.stroke(); }
    } else if (s.t === "rect") {
      if (s.fill === "transparent" && !s.stroke) { ctx.restore(); continue; }
      ctx.beginPath(); ctx.roundRect(s.x, s.y, s.w, s.h, s.rx || 0);
      if (s.fill && s.fill !== "transparent") { ctx.fillStyle = s.fill; ctx.fill(); }
      if (s.stroke) { ctx.lineWidth = s.sw || 1; ctx.strokeStyle = s.stroke; ctx.setLineDash(s.dash || []); ctx.stroke(); }
    } else if (s.t === "icon") {
      const k = s.size / s.vh;
      ctx.translate(s.x - (s.vw * k) / 2, s.y - s.size / 2); ctx.scale(k, k);
      ctx.fillStyle = s.fill; ctx.fill(new Path2D(s.d));
    } else if (s.t === "pill") {
      const w = measure(s.text, s.size, s.weight) + s.size * 1.2, h = s.size * 1.7;
      ctx.beginPath(); ctx.roundRect(s.x - w / 2, s.y, w, h, h / 2); ctx.fillStyle = s.fill; ctx.fill();
      ctx.font = `${s.weight} ${s.size}px ${FAMILY}`; ctx.fillStyle = s.color; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.fillText(s.text, s.x, s.y + h / 2 + s.size * 0.36);
    } else if (s.t === "text") {
      ctx.translate(s.x, s.y); if (s.angle) ctx.rotate((-s.angle * Math.PI) / 180);
      ctx.font = `${s.weight} ${s.size}px ${fam(s)}`; ctx.fillStyle = s.color;
      ctx.textAlign = s.anchor === "end" ? "right" : s.anchor === "middle" ? "center" : "left"; ctx.textBaseline = "alphabetic";
      ctx.fillText(s.text, s.dx || 0, s.dy || 0);
    }
    ctx.restore();
  }
}

const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const f = (v) => +(+v).toFixed(2);
let svgN = 0;
export function svgItems(scene, refs = false) {
  const out = [];
  const uid = "k" + (++svgN).toString(36);
  let groundOpen = false, groundDone = false, n = 0;
  for (const s0 of scene) {
    // the ground goes in a group that knock shapes reuse through a mask
    if (s0.base && !groundOpen && !groundDone) { out.push(`<g id="${uid}g">`); groundOpen = true; }
    if (!s0.base && groundOpen) { out.push("</g>"); groundOpen = false; groundDone = true; }
    let s = s0, wrap = null;
    if (s0.knock) {
      const id = `${uid}m${n++}`;
      s = { ...s0, ...(s0.fill ? { fill: "#fff" } : {}), ...(s0.color ? { color: "#fff" } : {}), ref: null };
      wrap = (inner) => `<mask id="${id}" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000">${inner}</mask><use href="#${uid}g" mask="url(#${id})" pointer-events="none"/>`; // a mask does not limit clicks, so the copy must not take any
    }
    const start = out.length;
    const r = refs && s.ref ? ` data-ref="${esc(s.ref)}"` : "";
    if (s.t === "poly") {
      const pts = s.pts.map(([x, y]) => f(x) + "," + f(y)).join(" ");
      const stroke = s.color && s.w ? ` stroke="${s.color}" stroke-width="${f(s.w)}" stroke-linecap="${s.cap || "round"}" stroke-linejoin="round"${s.dash ? ` stroke-dasharray="${s.dash.map(f).join(" ")}"` : ""}` : "";
      out.push(`<${s.closed ? "polygon" : "polyline"} points="${pts}" fill="${s.fill || "none"}"${stroke}${r}/>`);
    } else if (s.t === "circle") out.push(`<circle cx="${f(s.x)}" cy="${f(s.y)}" r="${f(s.r)}" fill="${s.fill || "none"}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${f(s.w)}"` : ""}${r}/>`);
    else if (s.t === "rect") out.push(`<rect x="${f(s.x)}" y="${f(s.y)}" width="${f(s.w)}" height="${f(s.h)}"${s.rx ? ` rx="${f(s.rx)}"` : ""} fill="${s.fill || "none"}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${f(s.sw || 1)}"` : ""}${r}/>`);
    else if (s.t === "icon") {
      const k = s.size / s.vh;
      // an invisible box behind the icon so its holes can be clicked too
      if (r) out.push(`<rect x="${f(s.x - (s.vw * k) / 2)}" y="${f(s.y - s.size / 2)}" width="${f(s.vw * k)}" height="${f(s.size)}" fill="transparent"${r}/>`);
      out.push(`<path transform="translate(${f(s.x - (s.vw * k) / 2)} ${f(s.y - s.size / 2)}) scale(${+k.toFixed(5)})" d="${esc(s.d)}" fill="${s.fill}"${r}/>`);
    } else if (s.t === "pill") {
      const w = measure(s.text, s.size, s.weight) + s.size * 1.2, h = s.size * 1.7;
      out.push(`<rect x="${f(s.x - w / 2)}" y="${f(s.y)}" width="${f(w)}" height="${f(h)}" rx="${f(h / 2)}" fill="${s.fill}"${r}/>`);
      out.push(`<text x="${f(s.x)}" y="${f(s.y + h / 2 + s.size * 0.36)}" font-size="${f(s.size)}" font-weight="${s.weight}" fill="${s.color}" text-anchor="middle"${r}>${esc(s.text)}</text>`);
    } else if (s.t === "text") {
      const tr = s.angle ? `translate(${f(s.x)} ${f(s.y)}) rotate(${-s.angle})` : `translate(${f(s.x)} ${f(s.y)})`;
      out.push(`<text transform="${tr}" x="${f(s.dx || 0)}" y="${f(s.dy || 0)}" font-size="${f(s.size)}" font-weight="${s.weight}" fill="${s.color}" text-anchor="${s.anchor || "start"}"${s.th ? ` font-family='${FAMILY_TH}'` : ""}${r}>${esc(s.text)}</text>`);
    }
    if (wrap) out.splice(start, out.length - start, wrap(out.slice(start).join("")));
  }
  if (groundOpen) out.push("</g>");
  return out.join("\n");
}

/** a whole picture as an SVG file: scene in design units, placed with scale s and offset ox, oy */
export function svgFile(scene, { W, H, s, ox, oy, bg }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family='${FAMILY}'>
<rect width="${W}" height="${H}" fill="${bg}"/>
<g transform="translate(${f(ox)} ${f(oy)}) scale(${+s.toFixed(5)})">
${svgItems(scene)}
</g>
</svg>
`;
}

/** draw a scene onto a canvas of W x H px */
export function paintCanvas(canvas, scene, { W, H, s, ox, oy, bg }) {
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(s, 0, 0, s, ox, oy);
  paint(ctx, scene);
}

/* ---------- signs: fit the design into the blocks ---------- */
export function layout(built) {
  const { scene, sign } = built;
  const W = sign.bw * BLOCK, Hh = sign.bh * BLOCK;
  const b = bounds(scene);
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  const s = Math.min((W - 2 * sign.pad) / bw, (Hh - 2 * sign.pad) / bh) * (sign.fit / 100);
  return { W, H: Hh, s, ox: (W - bw * s) / 2 - b.x0 * s, oy: (Hh - bh * s) / 2 - b.y0 * s, textPx: sign.font * s, bg: sign.bg };
}
export function drawCanvas(canvas, built) { const L = layout(built); paintCanvas(canvas, built.scene, L); return L; }
export function toSVG(built) { return svgFile(built.scene, layout(built)); }
