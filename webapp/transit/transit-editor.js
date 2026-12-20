// The network map editor (Map view of the Transit page). You place everything by hand;
// the editor only snaps to the grid and draws lines, pills and labels from the data.
//
//   Select  (V)  drag stations, labels, shapes, text and the legend; click a line to bend it
//   Station (S)  click on the map to place the station picked in the list on the left
//   Area    (A)  pen tool for filled shapes (water, land)
//   Stroke  (L)  pen tool for strokes (roads, rivers)
//   Text    (T)  free text (title, version)

import { BLOCK, paintCanvas, svgFile, svgItems } from "./transit-render.js";
import { MAP_DEFAULTS, LEGEND_DEFAULTS, POS, LEVEL_NAMES, mapOf, settings, buildMap, segments, cellsOf, mapLayout, octi, octi2, straighten, routeFor, spreadOnLine, spreadStraight, centerNetwork, networkFit, AREA_KINDS } from "./transit-map.js";

const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NS = "http://www.w3.org/2000/svg";
const SWATCHES = [["Water", "#cfe6ee"], ["Land", "#f8f7f5"], ...AREA_KINDS, ["Grey", "#e4e4e4"]]; // Park and Sand show up in the legend when used
const TOOLS = [
  ["select", "fa-arrow-pointer", "Select (V)"],
  ["place", "fa-location-dot", "Place station (S)"],
  ["area", "fa-draw-polygon", "Area: water, land (A)"],
  ["stroke", "fa-pen-nib", "Stroke: roads, rivers (L)"],
  ["text", "fa-font", "Text (T)"],
  ["icon", "fa-icons", "Icon (I)"],
];
const HINTS = {
  select: "Drag stations, labels, shapes, text and the legend. Click a line to select the whole line (click it again for just the section between two stations), then drag its + handles to add bends (double-click a bend to remove it). Lines keep to 0°, 45° and 90°. Scroll to zoom; drag empty space to pan. Hold Shift for straight or 45° moves. Shift+click stations, or Shift+drag a box, to select several. With a shape or line piece selected, the same picks several of its points.",
  place: "Pick a station in the list on the left, then click on the map to place it.",
  area: "Click to add corners. Edges keep to 0°, 45° and 90°. Double-click or press Enter to finish (the closing edge gets a 45° bend if it needs one), Esc to cancel.",
  stroke: "Click to add points. Edges keep to 0°, 45° and 90°. Double-click or press Enter to finish, Esc to cancel.",
  text: "Click where the text should go. Use | in the text for a new line.",
  icon: "Pick an icon in the box, then click on the map to place it. Esc cancels.",
};

export function mountMap(pane, ctx) {
  const D = () => ctx.data();
  const M = () => mapOf(D());
  let tool = "select", armed = null, sel = null, pen = null, hover = null;
  let armedIcon = null, pickFor = null; // the icon waiting to be placed; pickFor: index of an icon being swapped
  let selHandle = null;
  let showGrid = true, snapOn = true;
  const saved = JSON.parse(sessionStorage.getItem("fs2-map-view") || "null");
  let view = saved || null;
  const undo = [], redo = [];
  let spaceDown = false;

  pane.classList.add("mapmode");
  pane.innerHTML = `
    <div class="mapwrap">
      <div class="mtools">
        <div class="tgroup" role="toolbar" aria-label="Tools">
          ${TOOLS.map(([k, ic, t]) => `<button class="iconbtn" type="button" data-tool="${k}" title="${t}" aria-label="${t}"><i class="fa-solid ${ic}"></i></button>`).join("")}
        </div>
        <span class="sep"></span>
        <label class="mchk"><input type="checkbox" id="msnap" checked /> Snap</label>
        <label class="mchk"><input type="checkbox" id="mgrid" checked /> Grid</label>
        <span class="sep"></span>
        <button class="iconbtn" id="mundo" type="button" title="Undo (Ctrl+Z)" aria-label="Undo"><i class="fa-solid fa-rotate-left"></i></button>
        <button class="iconbtn" id="mredo" type="button" title="Redo (Ctrl+Y)" aria-label="Redo"><i class="fa-solid fa-rotate-right"></i></button>
        <span class="sep"></span>
        <button class="iconbtn" id="mzout" type="button" aria-label="Zoom out"><i class="fa-solid fa-minus"></i></button>
        <span id="mzl" class="mzl"></span>
        <button class="iconbtn" id="mzin" type="button" aria-label="Zoom in"><i class="fa-solid fa-plus"></i></button>
        <button class="btn sm" id="mfit" type="button">Fit</button>
        <span class="grow"></span>
        <span class="mpos" id="mpos"></span>
      </div>
      <div class="mhint" id="mhint"></div>
      <div class="mbody">
        <div class="mcanvas" id="mc">
          <div id="mpick" hidden style="position:absolute;z-index:5;top:10px;left:10px;width:min(440px,calc(100% - 20px));max-height:calc(100% - 20px);display:flex;flex-direction:column;background:var(--surface,#fff);border:1px solid var(--line-2,#ccd);border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,.25)">
            <div style="display:flex;gap:6px;padding:10px;border-bottom:1px solid var(--line,#dde)">
              <input type="search" id="mpq" placeholder="Search icons: train, ship, star, flag" spellcheck="false" style="flex:1;min-width:0" />
              <select id="mpst" aria-label="Style" style="width:auto;flex:none"><option value="">All</option><option value="solid">Solid</option><option value="regular">Regular</option><option value="brands">Brands</option></select>
              <button class="iconbtn" type="button" id="mpx" aria-label="Close" title="Close (Esc)"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <div id="mpgrid" style="overflow:auto;padding:8px;display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:4px;min-height:80px"></div>
            <div id="mpfoot" style="padding:6px 10px;border-top:1px solid var(--line,#dde);font-size:12px;color:var(--muted,#667)"></div>
          </div>
          <svg id="msvg" xmlns="${NS}">
            <defs><pattern id="mgridp" patternUnits="userSpaceOnUse"><path fill="none" stroke="rgba(30,60,120,.13)"/></pattern><clipPath id="mclip"><rect id="mcliprect" x="0" y="0"/></clipPath></defs>
            <g id="mvp"><g id="mart" clip-path="url(#mclip)"></g><rect id="mgridr" fill="url(#mgridp)" pointer-events="none"/><g id="movl"></g></g>
          </svg>
        </div>
        <aside class="minsp" id="minsp"></aside>
      </div>
    </div>`;
  const $ = (s) => pane.querySelector(s);
  const svg = $("#msvg"), vp = $("#mvp"), art = $("#mart"), ovl = $("#movl");

  /* ---------- view ---------- */
  function fit() {
    const S = settings(D()), r = $("#mc").getBoundingClientRect();
    const z = Math.min((r.width - 40) / S.w, (r.height - 40) / S.h);
    view = { z, tx: (r.width - S.w * z) / 2, ty: (r.height - S.h * z) / 2 };
    applyView();
  }
  function applyView() {
    vp.setAttribute("transform", `translate(${view.tx} ${view.ty}) scale(${view.z})`);
    $("#mzl").textContent = Math.round(view.z * 100) + "%";
    sessionStorage.setItem("fs2-map-view", JSON.stringify(view));
    overlay();
  }
  function zoomAt(f, sx, sy) {
    const z2 = Math.max(0.05, Math.min(12, view.z * f));
    view.tx = sx - ((sx - view.tx) * z2) / view.z; view.ty = sy - ((sy - view.ty) * z2) / view.z; view.z = z2;
    applyView();
  }
  const local = (e) => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const toWorld = (e) => { const [sx, sy] = local(e); return [(sx - view.tx) / view.z, (sy - view.ty) / view.z]; };
  const grid = () => settings(D()).grid || 1;
  const snap = (v) => (snapOn ? Math.round(v / grid()) * grid() : Math.round(v * 10) / 10);
  const constrain = (dx, dy) => {
    if (Math.abs(dx) > 2 * Math.abs(dy)) return [dx, 0];
    if (Math.abs(dy) > 2 * Math.abs(dx)) return [0, dy];
    const d = (Math.abs(dx) + Math.abs(dy)) / 2; return [Math.sign(dx) * d, Math.sign(dy) * d];
  };

  // water, land and roads keep to 0°, 45° and 90°
  function penPoint(w) {
    const last = pen?.pts[pen.pts.length - 1];
    if (last) return octi(last, w, snapOn ? grid() : 1);
    const off = pen?.kind === "stroke" ? edgeOff(NEW_STROKE_W) : 0; // a new river starts where its banks sit on the grid
    return [snapOff(w[0], off), snapOff(w[1], off)];
  }

  // a stroke is drawn on its middle line; its edges (the river banks) should sit on the grid like the edges of areas
  const NEW_STROKE_W = 20;
  const edgeOff = (width) => (snapOn ? ((width / 2) % grid() + grid()) % grid() : 0);
  const snapOff = (v, off) => (snapOn ? Math.round((v - off) / grid()) * grid() + off : Math.round(v * 10) / 10);
  /** the move that puts a stroke's banks on the grid (the same for every point, so the shape stays the same) */
  function alignMove(sh) {
    if (sh.kind !== "stroke" || !sh.pts?.length || !snapOn) return [0, 0];
    const off = edgeOff(sh.width || 20), p = sh.pts[0];
    return [snapOff(p[0], off) - p[0], snapOff(p[1], off) - p[1]].map((v) => Math.round(v * 100) / 100);
  }
  const aligned = (sh) => { const [dx, dy] = alignMove(sh); return !dx && !dy; };
  function alignStroke(sh) { const [dx, dy] = alignMove(sh); if (dx || dy) sh.pts = sh.pts.map(([x, y]) => [x + dx, y + dy]); }
  function shapePoint(sh, i, p) {
    const n = sh.pts.length, closed = sh.kind === "area";
    const prev = i > 0 ? sh.pts[i - 1] : closed ? sh.pts[n - 1] : null;
    const next = i < n - 1 ? sh.pts[i + 1] : closed ? sh.pts[0] : null;
    const g = snapOn ? grid() : 1;
    if (prev && next) return octi2(prev, next, p, g);
    return octi(prev || next, p, g);
  }

  // a line piece keeps its record while it has bends or its own level
  function tidySeg(key) { const g = M().segs[key]; if (g && !(g.via && g.via.length) && !g.level) delete M().segs[key]; else if (g && g.via && !g.via.length) delete g.via; }

  /* ---------- history ---------- */
  let lastTag = "", lastTime = 0;
  function remember(tag = "") {
    const now = Date.now();
    if (tag && tag === lastTag && now - lastTime < 1500) { lastTime = now; return; }
    lastTag = tag; lastTime = now;
    undo.push(JSON.stringify(D().map)); if (undo.length > 200) undo.shift();
    redo.length = 0; histButtons();
  }
  function step(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(D().map));
    D().map = JSON.parse(from.pop());
    lastTag = "";
    if (sel && !exists(sel)) sel = null;
    draw(); inspect(); ctx.changed(); histButtons();
  }
  const histButtons = () => { $("#mundo").disabled = !undo.length; $("#mredo").disabled = !redo.length; };

  /* ---------- drawing ---------- */
  function draw() {
    const { scene, S } = buildMap(D(), { edit: true });
    art.innerHTML = `<rect x="0" y="0" width="${S.w}" height="${S.h}" fill="${S.bg}" class="artboard"/>` + svgItems(scene, true);
    // only what is on the artboard is drawn, the same as in the exported picture
    const cr = $("#mcliprect"); cr.setAttribute("width", S.w); cr.setAttribute("height", S.h);
    const g = S.grid * 10, p = $("#mgridp");
    p.setAttribute("width", g); p.setAttribute("height", g);
    p.firstElementChild.setAttribute("d", `M ${g} 0 L 0 0 0 ${g}`);
    const gr = $("#mgridr");
    gr.setAttribute("width", S.w); gr.setAttribute("height", S.h);
    gr.style.display = showGrid ? "" : "none";
    overlay();
  }

  function refEls(ref) { return [...art.querySelectorAll("[data-ref]")].filter((el) => el.dataset.ref === ref); }
  function boxOf(ref) {
    const els = refEls(ref).filter((el) => el.tagName !== "use" && el.getAttribute("stroke") !== "transparent");
    if (!els.length) return null;
    const r = svg.getBoundingClientRect();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    els.forEach((el) => { const b = el.getBoundingClientRect(); x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top); x1 = Math.max(x1, b.right); y1 = Math.max(y1, b.bottom); });
    const w = (x, y) => [(x - r.left - view.tx) / view.z, (y - r.top - view.ty) / view.z];
    const [a, b] = w(x0, y0), [c, d] = w(x1, y1);
    return { x: a, y: b, w: c - a, h: d - b };
  }
  const selRef = () => (sel ? `${sel.kind}:${sel.id}` : null);
  // several points of the selected shape (or bends of the selected line piece); selHandle is always one of them
  let ptSel = { ref: null, ids: [] };
  const ptsSel = () => (selHandle === null ? [] : ptSel.ref === selRef() && ptSel.ids.includes(selHandle) ? ptSel.ids : [selHandle]);
  function setPts(ids) {
    ids = [...new Set(ids)].sort((a, b) => a - b);
    ptSel = { ref: selRef(), ids };
    selHandle = ids.length ? ids[ids.length - 1] : null;
  }
  const lineCode = (key) => key.slice(0, key.indexOf(":"));
  // the line pieces in the selection: one section, or every section of a line
  const selSegs = () => (sel?.kind === "seg" ? segments(D()).filter((g) => g.key === sel.id) : sel?.kind === "line" ? segments(D()).filter((g) => g.line.code === sel.id) : []);
  // every bend of those pieces, numbered one after the other
  const viaRefs = () => selSegs().flatMap((g) => g.via.map((_, i) => ({ key: g.key, i })));
  const ptsArr = () => (sel?.kind === "shape" ? M().shapes[sel.id]?.pts || [] : viaRefs().map((r) => M().segs[r.key].via[r.i]));
  /** move some points of the selected shape or line piece; shapes get 45° bends where an edge would go off-angle */
  function movePts(orig, ids, ddx, ddy) {
    const moved = orig.map((p, k) => (ids.includes(k) ? [p[0] + ddx, p[1] + ddy] : [...p]));
    if (sel.kind === "seg" || sel.kind === "line") { viaRefs().forEach((r, k) => (M().segs[r.key].via[r.i] = moved[k])); return; }
    const sh = M().shapes[sel.id];
    sh.pts = straighten(moved, sh.kind === "area");
    const used = new Set();
    setPts(ids.map((k) => { const j = sh.pts.findIndex((q, jj) => !used.has(jj) && Math.abs(q[0] - moved[k][0]) < 0.01 && Math.abs(q[1] - moved[k][1]) < 0.01); used.add(j); return j; }).filter((j) => j >= 0));
  }
  const selIds = () => (sel?.kind === "multi" ? sel.ids : sel && (sel.kind === "station" || sel.kind === "label") ? [sel.id] : []);
  function setIds(ids) {
    ids = [...new Set(ids)].filter((id) => M().nodes[id]);
    sel = ids.length > 1 ? { kind: "multi", ids } : ids.length ? { kind: "station", id: ids[0] } : null;
    ctx.onSelect?.(ids.length === 1 ? ids[0] : null);
  }
  function exists(s) {
    const m = M();
    if (s.kind === "multi") { s.ids = s.ids.filter((id) => m.nodes[id]); return s.ids.length > 1; }
    if (s.kind === "station" || s.kind === "label") return !!m.nodes[s.id];
    if (s.kind === "shape") return !!m.shapes[s.id];
    if (s.kind === "text") return !!m.texts[s.id];
    if (s.kind === "icon") return !!m.icons[s.id];
    if (s.kind === "seg") return segments(D()).some((g) => g.key === s.id);
    if (s.kind === "line") return segments(D()).some((g) => g.line.code === s.id);
    return true;
  }

  function overlay() {
    if (!view) return;
    const z = view.z, h = 5.5 / z, out = [];
    const box = (ref, color = "#0b5cab") => {
      const b = boxOf(ref); if (!b) return;
      const p = 4 / z;
      out.push(`<rect x="${b.x - p}" y="${b.y - p}" width="${b.w + 2 * p}" height="${b.h + 2 * p}" fill="none" stroke="${color}" stroke-width="${1.5 / z}" stroke-dasharray="${4 / z} ${3 / z}" pointer-events="none"/>`);
    };
    if (hover && hover !== selRef()) box(hover, "rgba(11,92,171,.45)");
    if (sel) {
      if (sel.kind === "station") { box(`station:${sel.id}`); box(`label:${sel.id}`, "rgba(11,92,171,.45)"); }
      else if (sel.kind === "label") { box(`label:${sel.id}`); box(`station:${sel.id}`, "rgba(11,92,171,.45)"); }
      else if (sel.kind === "multi") sel.ids.forEach((id) => box(`station:${id}`));
      else if (sel.kind === "legend") box("legend:0");
      else if (sel.kind === "text") box(`text:${sel.id}`);
      else if (sel.kind === "icon") box(`icon:${sel.id}`);
      if (sel.kind === "seg" || sel.kind === "line") {
        const picked = ptsSel(), mids = [], vias = [];
        let f = 0;
        selSegs().forEach((g) => {
          out.push(`<polyline points="${g.pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#0b5cab" stroke-width="${1.5 / z}" stroke-dasharray="${4 / z} ${3 / z}" pointer-events="none"/>`);
          g.raw.slice(0, -1).forEach((p, j) => {
            const q = g.raw[j + 1], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
            mids.push(`<g data-h="mid" data-key="${esc(g.key)}" data-i="${j}" class="hmid"><circle cx="${mx}" cy="${my}" r="${h}" /><path d="M ${mx - h * 0.5} ${my} H ${mx + h * 0.5} M ${mx} ${my - h * 0.5} V ${my + h * 0.5}" stroke-width="${1.4 / z}"/></g>`);
          });
          g.via.forEach((p) => { const k = f++; vias.push(`<circle data-h="via" data-i="${k}" class="hpt ${picked.includes(k) ? "on" : ""}" cx="${p[0]}" cy="${p[1]}" r="${h}" stroke-width="${1.6 / z}"/>`); });
        });
        out.push(...mids, ...vias);
      }
      if (sel.kind === "shape") {
        const sh = M().shapes[sel.id];
        if (sh) {
          const pts = sh.pts, n = pts.length, closed = sh.kind === "area";
          out.push(`<${closed ? "polygon" : "polyline"} points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#0b5cab" stroke-width="${1.5 / z}" stroke-dasharray="${4 / z} ${3 / z}" pointer-events="none"/>`);
          for (let j = 0; j < (closed ? n : n - 1); j++) {
            const p = pts[j], q = pts[(j + 1) % n], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
            out.push(`<g data-h="smid" data-i="${j}" class="hmid"><circle cx="${mx}" cy="${my}" r="${h * 0.85}" /><path d="M ${mx - h * 0.45} ${my} H ${mx + h * 0.45} M ${mx} ${my - h * 0.45} V ${my + h * 0.45}" stroke-width="${1.3 / z}"/></g>`);
          }
          pts.forEach((p, i) => out.push(`<circle data-h="spt" data-i="${i}" class="hpt ${ptsSel().includes(i) ? "on" : ""}" cx="${p[0]}" cy="${p[1]}" r="${h}" stroke-width="${1.6 / z}"/>`));
        }
      }
    }
    if (drag?.kind === "marquee") {
      const [a, b] = [drag.start, drag.cur];
      out.push(`<rect x="${Math.min(a[0], b[0])}" y="${Math.min(a[1], b[1])}" width="${Math.abs(a[0] - b[0])}" height="${Math.abs(a[1] - b[1])}" fill="rgba(11,92,171,.08)" stroke="#0b5cab" stroke-width="${1 / z}" stroke-dasharray="${4 / z} ${3 / z}" pointer-events="none"/>`);
    }
    if (pen && pen.pts.length) {
      const pts = pen.cursor ? [...pen.pts, pen.cursor] : pen.pts;
      out.push(`<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="${pen.kind === "area" ? "rgba(86,204,255,.25)" : "none"}" stroke="#0b5cab" stroke-width="${2 / z}" pointer-events="none"/>`);
      pen.pts.forEach((p) => out.push(`<circle cx="${p[0]}" cy="${p[1]}" r="${4 / z}" fill="#fff" stroke="#0b5cab" stroke-width="${1.5 / z}" pointer-events="none"/>`));
    }
    if (tool === "icon" && armedIcon && hoverPt) {
      const ic = armedIcon, size = lastIconSize, k = size / ic.vh;
      out.push(`<path transform="translate(${hoverPt[0] - (ic.vw * k) / 2} ${hoverPt[1] - size / 2}) scale(${k})" d="${ic.d}" fill="rgba(11,92,171,.55)" pointer-events="none"/>`);
    }
    if (tool === "place" && armed && pen?.cursor === undefined && hoverPt) out.push(`<circle cx="${hoverPt[0]}" cy="${hoverPt[1]}" r="${settings(D()).marker}" fill="rgba(11,92,171,.25)" stroke="#0b5cab" stroke-width="${1.5 / z}" pointer-events="none"/>`);
    ovl.innerHTML = out.join("");
  }
  let hoverPt = null;
  let mcOpen = false;

  /* ---------- tools ---------- */
  function setTool(t) {
    if (pen && t !== tool) pen = null;
    tool = t;
    pane.querySelectorAll("[data-tool]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tool === t)));
    svg.dataset.tool = t;
    let hint = HINTS[t];
    if (t === "place" && armed) hint = `Click on the map to place <b>${esc(ctx.stationName(armed))}</b>. Esc cancels.`;
    if (t === "icon" && armedIcon) hint = `Click on the map to place <b>${esc(armedIcon.label || armedIcon.name)}</b>. Pick another in the box, or Esc to stop.`;
    if (t === "icon") openPicker(); else if (t !== "icon" && pickFor === null) closePicker();
    $("#mhint").innerHTML = hint;
    overlay();
  }
  pane.querySelectorAll("[data-tool]").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.tool)));

  function finishPen() {
    if (!pen) return;
    const need = pen.kind === "area" ? 3 : 2;
    if (pen.kind === "area") pen.pts = straighten(pen.pts, true);
    if (pen.pts.length >= need) {
      remember();
      const color = pen.kind === "area" ? SWATCHES[0][1] : "#cfe6ee";
      M().shapes.push(pen.kind === "area" ? { kind: "area", color, round: 26, pts: pen.pts } : { kind: "stroke", color, width: NEW_STROKE_W, round: 26, pts: pen.pts });
      sel = { kind: "shape", id: M().shapes.length - 1 };
      ctx.changed();
    }
    pen = null; setTool("select"); draw(); inspect();
  }

  /* ---------- pointer ---------- */
  let drag = null;
  svg.addEventListener("pointerdown", (e) => {
    svg.setPointerCapture(e.pointerId);
    const [sx, sy] = local(e);
    if (e.button === 1 || spaceDown || e.button === 2) { drag = { kind: "pan", sx, sy, tx: view.tx, ty: view.ty }; e.preventDefault(); return; }
    if (e.button !== 0) return;
    const w = toWorld(e);
    const m = M();

    if (tool === "place") {
      if (!armed) return;
      remember();
      m.nodes[armed] = { x: snap(w[0]), y: snap(w[1]) };
      sel = { kind: "station", id: armed }; armed = null;
      ctx.onSelect?.(sel.id);
      setTool("select"); draw(); inspect(); ctx.changed();
      return;
    }
    if (tool === "area" || tool === "stroke") {
      if (!pen) pen = { kind: tool, pts: [] };
      const last = pen.pts[pen.pts.length - 1];
      const p = penPoint(w);
      if (e.detail >= 2) return finishPen();
      if (!last || last[0] !== p[0] || last[1] !== p[1]) pen.pts.push(p);
      overlay();
      return;
    }
    if (tool === "icon") {
      if (!armedIcon) return;
      remember();
      const ic = armedIcon;
      m.icons.push({ name: ic.name, style: ic.style, vw: ic.vw, vh: ic.vh, d: ic.d, x: snap(w[0]), y: snap(w[1]), size: lastIconSize });
      sel = { kind: "icon", id: m.icons.length - 1 };
      draw(); inspect(); ctx.changed(); // stays in the icon tool, so the same icon can be placed again
      return;
    }
    if (tool === "text") {
      remember();
      m.texts.push({ x: snap(w[0]), y: snap(w[1]), text: "Text", size: 32, weight: 700, anchor: "start" });
      sel = { kind: "text", id: m.texts.length - 1 };
      setTool("select"); draw(); inspect(); ctx.changed();
      return;
    }

    // select tool: handles first
    const hEl = e.target.closest("[data-h]");
    if (hEl && sel) {
      const i = +hEl.dataset.i, kind = hEl.dataset.h;
      if (kind === "spt" || kind === "via") {
        const cur = ptsSel();
        if (e.shiftKey) { setPts(cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]); draw(); inspect(); return; }
        if (cur.length > 1 && cur.includes(i)) { drag = { kind: "pts", start: w, hit: i, ids: [...cur], orig: ptsArr().map((p) => [...p]) }; return; }
      }
      if (sel.kind === "seg" || sel.kind === "line") {
        if (kind === "mid") {
          const key = hEl.dataset.key, g = segments(D()).find((x) => x.key === key);
          remember();
          const seg = (m.segs[key] ||= {}); seg.via ||= [];
          const p = g.raw[i], q = g.raw[i + 1];
          seg.via.splice(i, 0, [snap((p[0] + q[0]) / 2), snap((p[1] + q[1]) / 2)]);
          setPts([viaRefs().findIndex((r) => r.key === key && r.i === i)]);
          drag = { kind: "via", key, i, start: w, orig: [...seg.via[i]], moved: true, remembered: true };
        } else {
          const r = viaRefs()[i], seg = m.segs[r.key];
          selHandle = i; drag = { kind: "via", key: r.key, i: r.i, start: w, orig: [...seg.via[r.i]] };
          if (e.detail >= 2) { remember(); seg.via.splice(r.i, 1); tidySeg(r.key); selHandle = null; drag = null; draw(); inspect(); ctx.changed(); return; }
        }
      } else if (sel.kind === "shape") {
        const sh = m.shapes[sel.id];
        if (kind === "smid") { remember(); const p = sh.pts[i], q = sh.pts[(i + 1) % sh.pts.length]; sh.pts.splice(i + 1, 0, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]); selHandle = i + 1; drag = { kind: "spt", i: i + 1, start: w, orig: [...sh.pts[i + 1]], moved: true, remembered: true }; }
        else {
          selHandle = i; drag = { kind: "spt", i, start: w, orig: [...sh.pts[i]] };
          if (e.detail >= 2 && sh.pts.length > (sh.kind === "area" ? 3 : 2)) { remember(); sh.pts.splice(i, 1); sh.pts = straighten(sh.pts, sh.kind === "area"); selHandle = null; drag = null; draw(); ctx.changed(); return; }
        }
      }
      draw();
      return;
    }

    const refEl = e.target.closest("[data-ref]");
    const ref = refEl?.dataset.ref;
    const keptPts = ptsSel();
    selHandle = null;
    if (e.shiftKey) {
      // several stations: Shift+click adds or removes one, Shift+drag on empty space draws a box
      const k = ref ? ref.slice(0, ref.indexOf(":")) : "", sid = ref ? ref.slice(ref.indexOf(":") + 1) : "";
      if (k !== "station" && k !== "label") {
        if (sel && (sel.kind === "shape" || sel.kind === "seg" || sel.kind === "line")) { drag = { kind: "marquee", pts: true, start: w, cur: w, base: keptPts }; overlay(); return; }
        drag = { kind: "marquee", start: w, cur: w, base: selIds() }; overlay(); return;
      }
      if (k === "station" || k === "label") {
        const ids = selIds();
        setIds(ids.includes(sid) ? ids.filter((x) => x !== sid) : [...ids, sid]);
        inspect(); overlay(); return;
      }
    }
    if (sel?.kind === "multi" && /^(station|label):/.test(ref || "") && sel.ids.includes(ref.slice(ref.indexOf(":") + 1))) {
      drag = { kind: "multi", start: w, hit: ref.slice(ref.indexOf(":") + 1), orig: sel.ids.map((id) => [m.nodes[id].x, m.nodes[id].y]) };
      return;
    }
    if (!ref || ref.startsWith("walk:")) { sel = null; drag = { kind: "pan", sx, sy, tx: view.tx, ty: view.ty, click: true }; inspect(); overlay(); ctx.onSelect?.(null); return; }
    const c = ref.indexOf(":"), kind = ref.slice(0, c), id = kind === "shape" || kind === "text" || kind === "icon" ? +ref.slice(c + 1) : ref.slice(c + 1);
    const before = sel;
    sel = { kind, id };
    if (kind === "seg") {
      // first click picks the whole line; a click on a line that is already picked picks that section
      const code = lineCode(id);
      const inLine = (before?.kind === "line" && before.id === code) || (before?.kind === "seg" && lineCode(before.id) === code);
      if (!inLine) sel = { kind: "line", id: code };
    }
    if (kind === "station" || kind === "label") ctx.onSelect?.(id);
    if (kind === "station") { const n = m.nodes[id]; drag = { kind: "node", start: w, orig: [n.x, n.y] }; }
    else if (kind === "label") { const n = m.nodes[id]; drag = { kind: "label", start: w, orig: [n.dx || 0, n.dy || 0] }; }
    else if (kind === "shape") drag = { kind: "shape", start: w, orig: m.shapes[id].pts.map((p) => [...p]) };
    else if (kind === "text") drag = { kind: "text", start: w, orig: [m.texts[id].x, m.texts[id].y] };
    else if (kind === "icon") drag = { kind: "icon", start: w, orig: [m.icons[id].x, m.icons[id].y] };
    else if (kind === "legend") drag = { kind: "legend", start: w, orig: [m.legend.x, m.legend.y] };
    inspect(); overlay();
  });

  svg.addEventListener("pointermove", (e) => {
    const w = toWorld(e);
    $("#mpos").textContent = `x ${Math.round(w[0])} · y ${Math.round(w[1])}`;
    if (pen) {
      pen.cursor = penPoint(w); overlay(); return;
    }
    if (tool === "place" || tool === "icon") { hoverPt = [snap(w[0]), snap(w[1])]; overlay(); return; }
    if (!drag) {
      const r = e.target.closest("[data-ref]")?.dataset.ref || null;
      const h = r && !r.startsWith("walk:") ? r : null;
      if (h !== hover) { hover = h; overlay(); }
      return;
    }
    if (drag.kind === "pan") {
      const [sx, sy] = local(e);
      if (Math.abs(sx - drag.sx) + Math.abs(sy - drag.sy) > 3) drag.click = false;
      view.tx = drag.tx + sx - drag.sx; view.ty = drag.ty + sy - drag.sy; applyView(); return;
    }
    if (drag.kind === "marquee") { drag.cur = w; overlay(); return; }
    let dx = w[0] - drag.start[0], dy = w[1] - drag.start[1];
    if (!drag.moved && Math.hypot(dx, dy) * view.z < 3) return;
    if (e.shiftKey) [dx, dy] = constrain(dx, dy);
    if (!drag.remembered) { remember(); drag.remembered = true; }
    drag.moved = true;
    const m = M();
    const o = drag.orig;
    if (drag.kind === "pts") movePts(drag.orig, drag.ids, snap(dx), snap(dy));
    else if (drag.kind === "multi") { const ddx = snap(dx), ddy = snap(dy); sel.ids.forEach((id, k) => { m.nodes[id].x = o[k][0] + ddx; m.nodes[id].y = o[k][1] + ddy; }); }
    else if (drag.kind === "node") { const n = m.nodes[sel.id]; n.x = snap(o[0] + dx); n.y = snap(o[1] + dy); }
    else if (drag.kind === "label") { const n = m.nodes[sel.id]; n.dx = Math.round(o[0] + dx); n.dy = Math.round(o[1] + dy); if (!n.dx) delete n.dx; if (!n.dy) delete n.dy; }
    else if (drag.kind === "text") { const t = m.texts[sel.id]; t.x = snap(o[0] + dx); t.y = snap(o[1] + dy); }
    else if (drag.kind === "icon") { const t = m.icons[sel.id]; t.x = snap(o[0] + dx); t.y = snap(o[1] + dy); }
    else if (drag.kind === "legend") { m.legend.x = snap(o[0] + dx); m.legend.y = snap(o[1] + dy); }
    else if (drag.kind === "shape") { const ddx = snap(dx), ddy = snap(dy); m.shapes[sel.id].pts = o.map(([x, y]) => [x + ddx, y + ddy]); }
    else if (drag.kind === "via") {
      // a bend keeps both its edges at 0°, 45° or 90°
      const g = segments(D()).find((x) => x.key === drag.key), prev = g.raw[drag.i], next = g.raw[drag.i + 2];
      m.segs[drag.key].via[drag.i] = octi2(prev, next, [o[0] + dx, o[1] + dy], snapOn ? grid() : 1);
    }
    else if (drag.kind === "spt") m.shapes[sel.id].pts[drag.i] = shapePoint(m.shapes[sel.id], drag.i, [o[0] + dx, o[1] + dy]);
    draw(); ctx.dirty();
  });

  svg.addEventListener("pointerup", () => {
    if (drag?.kind === "marquee" && drag.pts) {
      const [a, b] = [drag.start, drag.cur], x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
      const hit = ptsArr().map((p, i) => (p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1 ? i : -1)).filter((i) => i >= 0);
      setPts([...drag.base, ...hit]); drag = null; draw(); inspect(); return;
    }
    if (drag?.kind === "pts" && !drag.moved) { setPts([drag.hit]); drag = null; draw(); inspect(); return; }
    if (drag?.kind === "marquee") {
      const [a, b] = [drag.start, drag.cur], x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
      const hit = Object.entries(M().nodes).filter(([, n]) => n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1).map(([id]) => id);
      setIds([...drag.base, ...hit]); drag = null; inspect(); overlay(); return;
    }
    if (drag?.kind === "multi" && !drag.moved) { setIds([drag.hit]); drag = null; inspect(); overlay(); return; }
    if (drag && drag.moved) { ctx.changed(); inspect(); }
    drag = null;
  });
  svg.addEventListener("pointerleave", () => { if (hover) { hover = null; overlay(); } });
  svg.addEventListener("dblclick", (e) => { if (pen) { e.preventDefault(); finishPen(); } });
  svg.addEventListener("contextmenu", (e) => e.preventDefault());
  svg.addEventListener("wheel", (e) => { e.preventDefault(); const [sx, sy] = local(e); zoomAt(Math.exp(-e.deltaY * 0.0015), sx, sy); }, { passive: false });

  $("#mzin").addEventListener("click", () => { const r = $("#mc").getBoundingClientRect(); zoomAt(1.25, r.width / 2, r.height / 2); });
  $("#mzout").addEventListener("click", () => { const r = $("#mc").getBoundingClientRect(); zoomAt(0.8, r.width / 2, r.height / 2); });
  $("#mfit").addEventListener("click", fit);
  $("#msnap").addEventListener("change", (e) => (snapOn = e.target.checked));
  $("#mgrid").addEventListener("change", (e) => { showGrid = e.target.checked; draw(); });
  $("#mundo").addEventListener("click", () => step(undo, redo));
  $("#mredo").addEventListener("click", () => step(redo, undo));

  /* ---------- keyboard ---------- */
  function onKey(e) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (e.key === " " && !typing) { spaceDown = e.type === "keydown"; svg.classList.toggle("panning", spaceDown); if (!typing) e.preventDefault(); return; }
    if (e.type !== "keydown" || typing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); return e.shiftKey ? step(redo, undo) : step(undo, redo); }
    if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); return step(redo, undo); }
    if (mod) return;
    if (e.key === "Escape") { armedIcon = null; pickFor = null; closePicker(); if (pen) pen = null; else if (armed) armed = null; else { sel = null; selHandle = null; inspect(); } setTool("select"); return; }
    if (e.key === "Enter" && pen) return finishPen();
    const tk = { v: "select", s: "place", a: "area", l: "stroke", t: "text", i: "icon" }[e.key.toLowerCase()];
    if (tk) return setTool(tk);
    if ((e.key === "Delete" || e.key === "Backspace") && sel) { e.preventDefault(); return removeSelected(); }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (arrows && sel) {
      e.preventDefault();
      const d = (e.shiftKey ? 10 : 1) * grid(), [ax, ay] = [arrows[0] * d, arrows[1] * d], m = M();
      remember("nudge");
      if ((sel.kind === "shape" || sel.kind === "seg" || sel.kind === "line") && ptsSel().length) movePts(ptsArr().map((p) => [...p]), ptsSel(), ax, ay);
      else if (sel.kind === "station") { m.nodes[sel.id].x += ax; m.nodes[sel.id].y += ay; }
      else if (sel.kind === "multi") sel.ids.forEach((id) => { m.nodes[id].x += ax; m.nodes[id].y += ay; });
      else if (sel.kind === "label") { const n = m.nodes[sel.id]; n.dx = (n.dx || 0) + ax; n.dy = (n.dy || 0) + ay; }
      else if (sel.kind === "text") { m.texts[sel.id].x += ax; m.texts[sel.id].y += ay; }
      else if (sel.kind === "icon") { m.icons[sel.id].x += ax; m.icons[sel.id].y += ay; }
      else if (sel.kind === "legend") { m.legend.x += ax; m.legend.y += ay; }
      else if (sel.kind === "shape") m.shapes[sel.id].pts = m.shapes[sel.id].pts.map(([x, y]) => [x + ax, y + ay]);
      draw(); inspect(); ctx.changed();
    }
  }
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);

  function removeSelected() {
    const m = M();
    remember();
    const gone = ptsSel().slice().sort((a, b) => b - a);
    if ((sel.kind === "seg" || sel.kind === "line") && gone.length) {
      const refs = viaRefs();
      gone.forEach((i) => { const r = refs[i]; if (r) m.segs[r.key].via.splice(r.i, 1); });
      new Set(gone.map((i) => refs[i]?.key).filter(Boolean)).forEach(tidySeg); selHandle = null;
    }
    else if (sel.kind === "line") { /* nothing picked: keep the line */ }
    else if (sel.kind === "shape" && gone.length) {
      const sh = m.shapes[sel.id], min = sh.kind === "area" ? 3 : 2;
      gone.forEach((i) => { if (sh.pts.length > min) sh.pts.splice(i, 1); });
      sh.pts = straighten(sh.pts, sh.kind === "area"); selHandle = null;
    }
    else if (sel.kind === "seg") { if (m.segs[sel.id]) { delete m.segs[sel.id].via; tidySeg(sel.id); } }
    else if (sel.kind === "station" || sel.kind === "label") { delete m.nodes[sel.id]; sel = null; }
    else if (sel.kind === "multi") { sel.ids.forEach((id) => delete m.nodes[id]); sel = null; }
    else if (sel.kind === "shape") { m.shapes.splice(sel.id, 1); sel = null; }
    else if (sel.kind === "text") { m.texts.splice(sel.id, 1); sel = null; }
    else if (sel.kind === "icon") { m.icons.splice(sel.id, 1); sel = null; }
    else if (sel.kind === "legend") { m.legend.show = false; sel = null; }
    draw(); inspect(); ctx.changed();
  }

  /* ---------- the panel on the right ---------- */
  function fld(obj, defs, [k, label, kind = "num", ex = {}]) {
    const v = obj[k] ?? defs[k] ?? "";
    const id = "m-" + k;
    if (kind === "check") return `<label class="f check ${ex.wide ? "wide" : ""}"><input type="checkbox" id="${id}" data-k="${k}" data-kind="check" ${v ? "checked" : ""}/> <span>${label}</span></label>`;
    let input;
    if (kind === "select") input = `<select id="${id}" data-k="${k}"${ex.num ? ' data-kind="num"' : ""}>${ex.options.map(([ov, ol]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? "selected" : ""}>${esc(ol)}</option>`).join("")}</select>`;
    else if (kind === "color") input = `<span class="colorrow"><input type="color" data-k="${k}" value="${esc(v)}" aria-label="${label}"/><input type="text" data-k="${k}" value="${esc(v)}" spellcheck="false" aria-label="${label} (hex)"/></span>`;
    else if (kind === "num") input = `<input type="number" id="${id}" data-k="${k}" data-kind="num" value="${esc(v)}" step="${ex.step || 1}" ${ex.min !== undefined ? `min="${ex.min}"` : ""}/>`;
    else input = `<input type="text" id="${id}" data-k="${k}" value="${esc(v)}" ${ex.lang ? `lang="${ex.lang}"` : ""} placeholder="${esc(ex.ph || "")}" spellcheck="false"/>`;
    return `<label class="f ${ex.wide ? "wide" : ""}"><span>${label}</span>${input}</label>`;
  }
  // where the extensions go, and how many lines a column holds (0 = as fits)
  const LEGEND_LAYOUT = (lg) => fld(lg, LEGEND_DEFAULTS, ["extPos", "Extensions", "select", { options: [["beside", "Beside the line"], ["under", "Under the line"]] }])
    + fld(lg, LEGEND_DEFAULTS, ["perCol", "Lines per column", "select", { num: true, options: [[0, "Auto (as fits)"], ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, String(n)])] }]);
  function bind(root, obj, after = () => {}) {
    root.querySelectorAll("[data-k]").forEach((el) => {
      const evt = el.type === "checkbox" || el.tagName === "SELECT" || el.type === "color" ? "change" : "input";
      el.addEventListener(evt, () => {
        const k = el.dataset.k;
        let v = el.type === "checkbox" ? el.checked : el.value;
        if (el.dataset.kind === "num") { if (el.value === "") return; v = Number(el.value); if (!Number.isFinite(v)) return; }
        if (el.type === "text" && root.querySelector(`input[type="color"][data-k="${k}"]`)) { if (!/^#[0-9a-f]{6}$/i.test(v)) return; root.querySelector(`input[type="color"][data-k="${k}"]`).value = v; }
        if (el.type === "color") root.querySelector(`input[type="text"][data-k="${k}"]`).value = v;
        remember("f:" + k + ":" + selRef());
        if (v === "" && ["mapLabel", "cells"].includes(k)) delete obj[k]; else obj[k] = v;
        after(k, v); draw(); ctx.changed();
      });
    });
  }
  const section = (title, body) => `<section><h3>${title}</h3>${body}</section>`;

  function inspect() {
    const box = $("#minsp"), m = M(), data = D();
    if (!sel || !exists(sel)) {
      sel = null;
      const S = settings(data), L = mapLayout(data, "blocks");
      const unalignedCount = snapOn ? m.shapes.filter((sh) => !aligned(sh)).length : 0;
      box.innerHTML = `
        ${section("Export for the website", `
          <div class="grid">${fld(m, MAP_DEFAULTS, ["scale", "PNG size", "select", { num: true, options: [[1, `1× (${S.w} × ${S.h})`], [2, `2× (${S.w * 2} × ${S.h * 2})`], [3, `3× (${S.w * 3} × ${S.h * 3})`]] }])}</div>
          <p class="hint">2× stays sharp on phones and high-density screens. The SVG is always sharp, but needs the Inter and Noto Sans Thai fonts where it is shown.</p>
          <div class="exports">
            <button class="btn primary sm" type="button" id="xfull"><i class="fa-solid fa-download"></i> PNG</button>
            <button class="btn sm" type="button" id="xsvg"><i class="fa-solid fa-bezier-curve"></i> SVG</button>
          </div>
          <details class="mcblock">
            <summary>Map art for Minecraft (optional)</summary>
            <div class="grid">${fld(m, MAP_DEFAULTS, ["bw", "Width (blocks)", "num", { min: 1 }])}${fld(m, MAP_DEFAULTS, ["bh", "Height (blocks)", "num", { min: 1 }])}</div>
            <p class="hint ${L.textPx < 8 ? "warnt" : ""}">${S.bw * BLOCK} × ${S.bh * BLOCK} px. Station names come out <b>${L.textPx.toFixed(1)} px</b> tall${L.textPx < 8 ? ", too small to read on map art" : ""}.</p>
            <div class="exports"><button class="btn sm" type="button" id="xblocks"><i class="fa-solid fa-download"></i> PNG for image2map</button></div>
          </details>`)}
        ${section("Canvas", `<div class="grid">
          ${fld(m, MAP_DEFAULTS, ["w", "Width", "num", { min: 100, step: 10 }])}${fld(m, MAP_DEFAULTS, ["h", "Height", "num", { min: 100, step: 10 }])}
          ${fld(m, MAP_DEFAULTS, ["grid", "Grid step", "num", { min: 1 }])}
          ${fld(m, MAP_DEFAULTS, ["mouth", "River mouth curve", "num", { min: 0 }])}${fld(m, MAP_DEFAULTS, ["bg", "Background", "color"])}${fld(m, MAP_DEFAULTS, ["ink", "Text and outlines", "color"])}</div>
          ${(() => { const f = networkFit(data); if (!f) return ""; const gs = settings(data).grid || 1, ox = Math.round(((f.area.x0 + f.area.x1) / 2 - (f.b.x0 + f.b.x1) / 2) / gs) * gs, oy = Math.round(((f.area.y0 + f.area.y1) / 2 - (f.b.y0 + f.b.y1) / 2) / gs) * gs;
            return `<div class="exports"><button class="btn sm" type="button" id="mcenter"><i class="fa-solid fa-crosshairs"></i> Center the network</button></div><p class="hint">Moves the lines, stations and names, with the water and land under them, to the middle of the canvas above the legend${ox || oy ? ` (now ${[ox ? `${Math.abs(ox)} too far ${ox < 0 ? "right" : "left"}` : "", oy ? `${Math.abs(oy)} too ${oy < 0 ? "low" : "high"}` : ""].filter(Boolean).join(", ")})` : ", where it already is"}. Free text, icons and the legend stay put.</p>`; })()}
          ${unalignedCount ? `<p class="hint warnt">${unalignedCount} ${unalignedCount === 1 ? "stroke has its edges" : "strokes have their edges"} between grid lines, so rivers cannot line up with the sea.</p><div class="exports"><button class="btn sm" type="button" id="malignall"><i class="fa-solid fa-border-all"></i> Line up all strokes with the grid</button></div>` : ""}`)}
        ${section("Lines and stations", `<div class="grid">
          ${fld(m, MAP_DEFAULTS, ["lineW", "Line thickness", "num", { min: 1, step: 0.5 }])}${fld(m, MAP_DEFAULTS, ["corner", "Corner radius", "num", { min: 0 }])}
          ${fld(m, MAP_DEFAULTS, ["marker", "Circle radius", "num", { min: 2, step: 0.5 }])}${fld(m, MAP_DEFAULTS, ["cell", "Pill spacing", "num", { min: 4, step: 0.5 }])}
          ${fld(m, MAP_DEFAULTS, ["pillPad", "Pill padding", "num", { min: 0, step: 0.5 }])}${fld(m, MAP_DEFAULTS, ["gap", "Gap around lines and stations", "num", { min: 0, step: 0.5 }])}${fld(m, MAP_DEFAULTS, ["walkColor", "Footpath dots", "color"])}</div>`)}
        ${section("Labels", `<div class="grid">
          ${fld(m, MAP_DEFAULTS, ["font", "English size", "num", { min: 4, step: 0.5 }])}${fld(m, MAP_DEFAULTS, ["thFont", "Thai size", "num", { min: 3, step: 0.5 }])}
          ${fld(m, MAP_DEFAULTS, ["labelGap", "Gap to station", "num", { min: 0, step: 0.5 }])}</div>`)}
        ${section("Legend", `<div class="grid" id="mleg">${fld(m.legend, LEGEND_DEFAULTS, ["show", "Show the legend", "check", { wide: true }])}${fld(m.legend, LEGEND_DEFAULTS, ["box", "Box behind it", "check", { wide: true }])}${fld(m.legend, LEGEND_DEFAULTS, ["scale", "Size", "num", { min: 0.1, step: 0.05 }])}${fld(m.legend, LEGEND_DEFAULTS, ["barW", "Line length", "num", { min: 100, step: 10 }])}${LEGEND_LAYOUT(m.legend)}</div><p class="hint">Click the legend on the map for its box colors.</p>`)}
        <p class="hint">Nothing selected. Click something on the map to change it.</p>`;
      bind(box.querySelector("section:nth-of-type(2)"), m, (k) => { if (k === "grid") inspect(); });
      $("#mcenter")?.addEventListener("click", () => { remember(); centerNetwork(D()); draw(); inspect(); ctx.changed(); });
      $("#malignall")?.addEventListener("click", () => { remember(); m.shapes.forEach(alignStroke); draw(); inspect(); ctx.changed(); });
      bind(box.querySelector("section:nth-of-type(3)"), m);
      bind(box.querySelector("section:nth-of-type(4)"), m);
      bind($("#mleg"), m.legend);
      const mc = box.querySelector(".mcblock");
      mc.open = mcOpen; mc.addEventListener("toggle", () => (mcOpen = mc.open));
      bind(box.querySelector("section:nth-of-type(1)"), m, () => inspect());
      $("#xblocks").addEventListener("click", () => exportPNG("blocks"));
      $("#xfull").addEventListener("click", () => exportPNG("full"));
      $("#xsvg").addEventListener("click", () => { const L2 = mapLayout({ ...D(), map: { ...D().map, scale: 1 } }, "full"); ctx.download(new Blob([svgFile(buildMap(D()).scene, L2)], { type: "image/svg+xml" }), "network.svg"); });
      return;
    }

    if (sel.kind === "station" || sel.kind === "label") {
      const id = sel.id, st = data.stations.find((s) => s.id === id), node = m.nodes[id];
      const cells = cellsOf(data, id), ring = new Set((node.ring || "").split(/\s+/).filter(Boolean));
      box.innerHTML = `
        ${section("Station", `<div class="grid" id="mst">
          ${fld(st, {}, ["en", "English name", "text", { wide: true }])}
          ${fld(st, {}, ["mapLabel", "Label on the map", "text", { wide: true, ph: st.en + "  (| = new line)" }])}
          ${fld(st, {}, ["th", "Thai name", "text", { wide: true, lang: "th" }])}</div>`)}
        ${section("Label", `
          <div class="posgrid">${POS.map((p) => p ? `<button type="button" data-pos="${p}" aria-pressed="${(node.pos ?? "E") === p && !node.hideLabel}" title="${p}">${p}</button>` : `<button type="button" data-pos="" aria-pressed="${!!node.hideLabel}" title="Hide the label"><i class="fa-solid fa-eye-slash"></i></button>`).join("")}</div>
          <div class="grid" id="mlab">${fld(node, {}, ["dx", "Nudge x", "num"])}${fld(node, {}, ["dy", "Nudge y", "num"])}</div>
          <p class="hint">Drag the label on the map to nudge it.</p>`)}
        ${section("Marker", `<div class="grid" id="mmk">
          ${fld(node, {}, ["x", "x", "num"])}${fld(node, {}, ["y", "y", "num"])}
          ${cells.length > 1 ? fld(node, { dir: "h" }, ["dir", "Pill direction", "select", { options: [["h", "Horizontal"], ["v", "Vertical"]] }]) + fld(node, {}, ["cells", "Order", "text", { ph: cells.map((c) => c.code).join(" ") }]) : ""}</div>
          ${cells.length ? `<div class="ringlist">${cells.map((c) => `<label class="f check"><input type="checkbox" data-ring="${c.code}" ${ring.has(c.code) ? "checked" : ""}/> <span><span class="chip" style="background:${c.color}">${esc(c.code)}${esc(c.n)}</span> outlined</span></label>`).join("")}</div>` : `<p class="hint">This station is not on any line yet.</p>`}`)}
        <div class="exports"><button class="btn sm danger" type="button" id="munplace"><i class="fa-solid fa-xmark"></i> Remove from the map</button></div>`;
      bind($("#mst"), st, () => ctx.refreshList?.());
      bind($("#mlab"), node);
      bind($("#mmk"), node);
      box.querySelectorAll("[data-pos]").forEach((b) => b.addEventListener("click", () => {
        remember();
        if (b.dataset.pos === "") node.hideLabel = !node.hideLabel || undefined;
        else { node.pos = b.dataset.pos; delete node.hideLabel; delete node.dx; delete node.dy; }
        if (!node.hideLabel) delete node.hideLabel;
        if (node.pos === "E") delete node.pos;
        draw(); inspect(); ctx.changed();
      }));
      box.querySelectorAll("[data-ring]").forEach((b) => b.addEventListener("change", () => {
        remember();
        const r = new Set((node.ring || "").split(/\s+/).filter(Boolean));
        b.checked ? r.add(b.dataset.ring) : r.delete(b.dataset.ring);
        if (r.size) node.ring = [...r].join(" "); else delete node.ring;
        draw(); ctx.changed();
      }));
      $("#munplace").addEventListener("click", () => { remember(); delete m.nodes[id]; sel = null; draw(); inspect(); ctx.changed(); });
      return;
    }

    if (sel.kind === "multi") {
      const ids = sel.ids, r = routeFor(data, ids);
      const name = (id) => esc(ctx.stationName(id));
      const ends = r ? `<b>${name(r.route[0])}</b> and <b>${name(r.route[r.route.length - 1])}</b>` : "";
      box.innerHTML = `
        ${section(`${ids.length} stations selected`, `
          <p class="hint">${ids.map(name).join(", ")}</p>
          <p class="hint">Shift+click a station to add or remove it. Drag any of them, or use the arrow keys, to move them all.</p>`)}
        ${section("Spread evenly", `
          <div class="exports"><button class="btn primary sm" type="button" id="msline" ${r && r.route.length > 2 ? "" : "disabled"}><i class="fa-solid fa-route"></i> Along the line</button></div>
          <p class="hint">${r
            ? `Follows <span class="chip" style="background:${r.line.color}">${esc(r.line.code)}</span> and its bends. ${ends} stay put${ids.length === 2 ? `, and every station between them is spaced out evenly.` : `, and so does any station between them that you did not select.`}`
            : "These stations are not all on one line."}</p>
          <div class="exports">
            <button class="btn sm" type="button" data-spread="row" ${ids.length > 2 ? "" : "disabled"}><i class="fa-solid fa-grip-lines"></i> In a straight row</button>
            <button class="btn sm" type="button" data-spread="x" ${ids.length > 2 ? "" : "disabled"} title="Even gaps left to right, heights unchanged"><i class="fa-solid fa-left-right"></i> Across</button>
            <button class="btn sm" type="button" data-spread="y" ${ids.length > 2 ? "" : "disabled"} title="Even gaps top to bottom, left-right unchanged"><i class="fa-solid fa-up-down"></i> Down</button>
          </div>
          <p class="hint">These ignore the line: the two stations farthest apart stay put and the rest are spaced out between them. Across and Down only change one direction.</p>`)}
        <div class="exports"><button class="btn sm danger" type="button" id="munplace"><i class="fa-solid fa-xmark"></i> Remove all from the map</button></div>`;
      const g = snapOn ? grid() : 1;
      $("#msline").addEventListener("click", () => {
        remember();
        spreadOnLine(data, ids.length === 2 ? r.route : ids, g);
        draw(); inspect(); ctx.changed();
      });
      box.querySelectorAll("[data-spread]").forEach((b) => b.addEventListener("click", () => { remember(); spreadStraight(data, ids, b.dataset.spread, g); draw(); inspect(); ctx.changed(); }));
      $("#munplace").addEventListener("click", removeSelected);
      return;
    }

    if (sel.kind === "line") {
      const l = data.lines.find((x) => x.code === sel.id), gs = selSegs(), nb = gs.reduce((n, g) => n + g.via.length, 0), picked = ptsSel().length;
      box.innerHTML = section("Line", `
        <p><span class="chip" style="background:${l.color}">${esc(l.code)}</span> <b>${esc(l.name)}</b></p>
        <p class="hint">${gs.length} section${gs.length === 1 ? "" : "s"} on the map, ${nb} bend${nb === 1 ? "" : "s"}. Drag a <b>+</b> handle to add a bend, drag a bend to move it, double-click it (or press Delete) to remove it. Shift+click bends, or Shift+drag a box, to pick several and move them together.${picked > 1 ? ` <b>${picked} bends picked.</b>` : ""}</p>
        <p class="hint">The line keeps to 0°, 45° and 90°: where two stations are not lined up, a 45° bend is added by itself. Add your own bend to choose where it goes.</p>
        <p class="hint">Level: <b>${esc(LEVEL_NAMES[l.level || "ground"])}</b>. Name, color, level and stops are in the Lines tab. <b>Click the line again</b> to pick only the section between two stations, for example to give it another level.</p>
        <div class="exports"><button class="btn sm" type="button" id="mstraightall" ${nb ? "" : "disabled"}>Remove all bends</button></div>`);
      $("#mstraightall").addEventListener("click", () => { remember(); gs.forEach((g) => { if (m.segs[g.key]) { delete m.segs[g.key].via; tidySeg(g.key); } }); selHandle = null; draw(); inspect(); ctx.changed(); });
      return;
    }

    if (sel.kind === "seg") {
      const g = segments(data).find((x) => x.key === sel.id);
      box.innerHTML = section("Line section", `
        <p><span class="chip" style="background:${g.line.color}">${esc(g.line.code)}</span> <b>${esc(ctx.stationName(g.a))}</b> → <b>${esc(ctx.stationName(g.b))}</b></p>
        <p class="hint">${g.via.length} bend${g.via.length === 1 ? "" : "s"}. Drag a <b>+</b> handle to add a bend, drag a bend to move it, double-click it (or press Delete) to remove it. Shift+click bends, or Shift+drag a box, to pick several and move them together.${ptsSel().length > 1 ? ` <b>${ptsSel().length} bends picked.</b>` : ""} The look (solid, dashed, faded) comes from the stops' status in the Lines tab.</p>
        <label class="f"><span>Level (layering)</span><select id="mseglevel">
          <option value="">Same as the line (${esc(LEVEL_NAMES[g.line.level || "ground"])})</option>
          ${Object.entries(LEVEL_NAMES).map(([k, t]) => `<option value="${k}" ${m.segs[sel.id]?.level === k ? "selected" : ""}>${t}</option>`).join("")}
        </select></label>
        <p class="hint">Set this where the line changes level, for example a tunnel between two stations of an elevated line. Other lines are drawn over or under this piece to match.</p>
        <div class="exports"><button class="btn sm" type="button" id="mstraight" ${g.via.length ? "" : "disabled"}>Remove all bends</button><button class="btn sm" type="button" id="mwhole">Select the whole line</button></div>`);
      $("#mwhole").addEventListener("click", () => { sel = { kind: "line", id: g.line.code }; selHandle = null; draw(); inspect(); });
      $("#mseglevel").addEventListener("change", (e) => {
        remember();
        const rec = (m.segs[sel.id] ||= {});
        if (e.target.value) rec.level = e.target.value; else { delete rec.level; tidySeg(sel.id); }
        draw(); ctx.changed();
      });
      $("#mstraight").addEventListener("click", () => { remember(); if (m.segs[sel.id]) { delete m.segs[sel.id].via; tidySeg(sel.id); } selHandle = null; draw(); inspect(); ctx.changed(); });
      return;
    }

    if (sel.kind === "shape") {
      const sh = m.shapes[sel.id], i = sel.id;
      box.innerHTML = section(sh.kind === "area" ? "Area" : "Stroke", `
        <div class="grid" id="msh">
          ${fld(sh, {}, ["kind", "Type", "select", { options: [["area", "Area (filled)"], ["stroke", "Stroke (line)"]] }])}
          ${fld(sh, {}, ["color", "Color", "color"])}
          ${sh.kind === "stroke" ? fld(sh, { width: 20 }, ["width", "Width", "num", { min: 1 }]) : ""}
          ${fld(sh, { round: 26 }, ["round", "Corner rounding", "num", { min: 0 }])}
        </div>
        ${sh.kind === "stroke" && snapOn ? (aligned(sh)
          ? `<p class="hint">The edges of this stroke sit on the grid, so they line up with the edges of areas.</p>`
          : `<p class="hint warnt">The edges of this stroke sit between grid lines, so they cannot line up with the edges of areas (the sea, land).</p><div class="exports"><button class="btn sm" type="button" id="malign"><i class="fa-solid fa-border-all"></i> Line up with the grid</button></div>`) : ""}
        <div class="swatches">${SWATCHES.map(([n, c]) => `<button type="button" data-sw="${c}" title="${n}"><span style="background:${c}"></span>${n}</button>`).join("")}</div>
        <p class="hint">${sh.pts.length} points. Drag a point to move it, a <b>+</b> to add one, double-click a point to remove it. Shift+click points, or Shift+drag a box around them, to pick several; then drag one of them or use the arrow keys to move them together.${ptsSel().length > 1 ? ` <b>${ptsSel().length} points picked.</b>` : ""} Edges that would go off 0°, 45° or 90° get a 45° bend.</p>
        <div class="exports">
          <button class="btn sm" type="button" data-ord="back" title="Send to back"><i class="fa-solid fa-angles-down"></i> To back</button>
          <button class="btn sm" type="button" data-ord="down"><i class="fa-solid fa-angle-down"></i></button>
          <button class="btn sm" type="button" data-ord="up"><i class="fa-solid fa-angle-up"></i></button>
          <button class="btn sm" type="button" data-ord="front" title="Bring to front"><i class="fa-solid fa-angles-up"></i> To front</button>
          <button class="btn sm danger" type="button" id="mdelsh"><i class="fa-regular fa-trash-can"></i> Delete</button>
        </div>`);
      bind($("#msh"), sh, (k) => {
        if (k === "kind") { if (sh.kind === "stroke") { sh.width ||= 20; alignStroke(sh); } else sh.pts = straighten(sh.pts, true); inspect(); }
        if (k === "width") alignStroke(sh); // a new width moves the banks: keep them on the grid
      });
      $("#malign")?.addEventListener("click", () => { remember(); alignStroke(sh); draw(); inspect(); ctx.changed(); });
      box.querySelectorAll("[data-sw]").forEach((b) => b.addEventListener("click", () => { remember(); sh.color = b.dataset.sw; draw(); inspect(); ctx.changed(); }));
      box.querySelectorAll("[data-ord]").forEach((b) => b.addEventListener("click", () => {
        remember();
        const a = m.shapes; a.splice(i, 1);
        const to = { back: 0, front: a.length, down: Math.max(0, i - 1), up: Math.min(a.length, i + 1) }[b.dataset.ord];
        a.splice(to, 0, sh); sel = { kind: "shape", id: to };
        draw(); inspect(); ctx.changed();
      }));
      $("#mdelsh").addEventListener("click", removeSelected);
      return;
    }

    if (sel.kind === "icon") {
      const ic = m.icons[sel.id], i = sel.id;
      box.innerHTML = section("Icon", `
        <p style="display:flex;align-items:center;gap:10px"><svg viewBox="0 0 ${ic.vw} ${ic.vh}" style="height:32px;width:auto"><path d="${esc(ic.d)}" fill="${esc(ic.color || settings(data).ink)}"/></svg> <b>${esc(ic.name)}</b> <span class="hint">${esc(ic.style || "")}</span></p>
        <div class="grid" id="mic">
          ${fld(ic, { size: 40 }, ["size", "Size (height)", "num", { min: 2 }])}
          ${fld(ic, { color: settings(data).ink }, ["color", "Color", "color"])}
          ${fld(ic, {}, ["x", "x (middle)", "num"])}${fld(ic, {}, ["y", "y (middle)", "num"])}
        </div>
        <div class="exports">
          <button class="btn sm" type="button" id="micswap"><i class="fa-solid fa-arrows-rotate"></i> Change icon</button>
          <button class="btn sm" type="button" id="micdup"><i class="fa-regular fa-copy"></i> Duplicate</button>
          <button class="btn sm danger" type="button" id="micdel"><i class="fa-regular fa-trash-can"></i> Delete</button>
        </div>
        <p class="hint">Icons: Font Awesome Free (CC BY 4.0).</p>`);
      bind($("#mic"), ic, (k, v) => { if (k === "size") lastIconSize = v; });
      $("#micswap").addEventListener("click", () => { pickFor = i; openPicker(); });
      $("#micdup").addEventListener("click", () => { remember(); const g = grid() * 5; m.icons.push({ ...ic, x: ic.x + g, y: ic.y + g }); sel = { kind: "icon", id: m.icons.length - 1 }; draw(); inspect(); ctx.changed(); });
      $("#micdel").addEventListener("click", removeSelected);
      return;
    }

    if (sel.kind === "text") {
      const t = m.texts[sel.id];
      box.innerHTML = section("Text", `
        <div class="grid" id="mtx">
          ${fld(t, {}, ["text", "Text (| = new line)", "text", { wide: true }])}
          ${fld(t, { size: 32 }, ["size", "Size", "num", { min: 2 }])}
          ${fld(t, { weight: 700 }, ["weight", "Weight", "select", { options: [[400, "Regular"], [500, "Medium"], [600, "Semibold"], [700, "Bold"]] }])}
          ${fld(t, { anchor: "start" }, ["anchor", "Align", "select", { options: [["start", "Left"], ["middle", "Center"], ["end", "Right"]] }])}
          ${fld(t, { color: settings(data).ink }, ["color", "Color", "color"])}
          ${fld(t, {}, ["x", "x", "num"])}${fld(t, {}, ["y", "y", "num"])}
        </div>
        <div class="exports"><button class="btn sm danger" type="button" id="mdeltx"><i class="fa-regular fa-trash-can"></i> Delete</button></div>`);
      bind($("#mtx"), t, (k, v) => { if (k === "weight") t.weight = +v; });
      $("#mdeltx").addEventListener("click", removeSelected);
      return;
    }

    if (sel.kind === "legend") {
      box.innerHTML = section("Legend", `<div class="grid" id="mlg">
        ${fld(m.legend, LEGEND_DEFAULTS, ["show", "Show the legend", "check", { wide: true }])}
        ${fld(m.legend, LEGEND_DEFAULTS, ["scale", "Size", "num", { min: 0.1, step: 0.05 }])}
        ${fld(m.legend, LEGEND_DEFAULTS, ["barW", "Line length", "num", { min: 100, step: 10 }])}
        ${LEGEND_LAYOUT(m.legend)}
        ${fld(m.legend, LEGEND_DEFAULTS, ["x", "x", "num"])}${fld(m.legend, LEGEND_DEFAULTS, ["y", "y", "num"])}
        ${fld(m.legend, LEGEND_DEFAULTS, ["box", "Box behind it", "check", { wide: true }])}
        ${m.legend.box ? fld(m.legend, LEGEND_DEFAULTS, ["boxWide", "Stretch across the bottom of the map", "check", { wide: true }]) + fld(m.legend, LEGEND_DEFAULTS, ["boxFill", "Box color", "color"]) + fld(m.legend, LEGEND_DEFAULTS, ["boxPad", "Space inside", "num", { min: 0 }]) + fld(m.legend, LEGEND_DEFAULTS, ["boxLineW", "Outline width (0 = none)", "num", { min: 0, step: 0.5 }]) + fld(m.legend, LEGEND_DEFAULTS, ["boxLine", "Outline color", "color"]) : ""}</div>
        <p class="hint">The legend is made from the Lines tab: intercity lines first, then FMRT.</p>`) +
        section("Legend icons", `<div id="mlgic" class="lgic">${LEGEND_ICONS.map(([key, label]) => {
          const ic = (m.legend.icons || {})[key];
          return `<span style="display:flex;justify-content:center">${ic ? `<svg viewBox="0 0 ${ic.vw} ${ic.vh}" width="${Math.round((20 * ic.vw) / ic.vh)}" height="20"><path d="${ic.d}" fill="currentColor"/></svg>` : ""}</span>
            <span class="nm" title="${esc(label)}${ic ? ` (${esc(ic.name)})` : ""}">${esc(label)}</span>
            <span class="acts"><button type="button" class="btn sm" data-lgpick="${key}" title="${ic ? "Change the icon" : "Add an icon"}" aria-label="${ic ? "Change the icon" : "Add an icon"}">${ic ? `<i class="fa-solid fa-arrows-rotate"></i>` : `<i class="fa-solid fa-plus"></i> Add`}</button>${ic ? `<button type="button" class="btn sm" data-lgdel="${key}" title="Remove the icon" aria-label="Remove the icon"><i class="fa-solid fa-xmark"></i></button>` : ""}</span>`;
        }).join("")}</div><p class="hint">Each icon sits in front of its text and moves with the legend.</p>`);
      bind($("#mlg"), m.legend, (k) => { if (k === "box" || k === "boxWide") inspect(); });
      box.querySelectorAll("[data-lgpick]").forEach((b) => b.addEventListener("click", () => { pickFor = "legend:" + b.dataset.lgpick; openPicker(); renderPicker(); }));
      box.querySelectorAll("[data-lgdel]").forEach((b) => b.addEventListener("click", () => { remember(); delete m.legend.icons[b.dataset.lgdel]; draw(); inspect(); ctx.changed(); }));
      return;
    }
    box.innerHTML = "";
  }

  function exportPNG(mode) {
    const data = D(), L = mapLayout(data, mode), S = settings(data);
    const cv = document.createElement("canvas");
    paintCanvas(cv, buildMap(data).scene, L);
    cv.toBlob((b) => ctx.download(b, mode === "full" ? `network${(S.scale || 1) > 1 ? "@" + S.scale + "x" : ""}.png` : `network-${S.bw}x${S.bh}-blocks.png`));
  }

  /* ---------- the icon picker (Font Awesome Free, stored in fa-icons.json) ---------- */
  let lastIconSize = 40, faList = null;
  const LEGEND_ICONS = [["intercity", "Intercity Train"], ["fmrt", "FMRT"], ["info", "Information"], ["construction", "Under construction"]];
  const loadIcons = () => (faList ||= fetch(new URL("./fa-icons.json", import.meta.url)).then((r) => r.json()).then((j) => j.icons.map(([name, style, vw, vh, d, label, words]) => ({ name, style, vw, vh, d, label, hay: `${name} ${label} ${words}`.toLowerCase() }))));
  function openPicker() {
    const box = $("#mpick");
    if (!box.hidden) { renderPicker(); return; }
    box.hidden = false;
    $("#mpfoot").textContent = "Loading the icons…";
    loadIcons().then(renderPicker, () => ($("#mpfoot").textContent = "The icon list could not be loaded."));
    setTimeout(() => $("#mpq").focus(), 0);
  }
  function closePicker() { $("#mpick").hidden = true; }
  async function renderPicker() {
    const all = await loadIcons();
    const q = $("#mpq").value.trim().toLowerCase(), st = $("#mpst").value;
    const words = q.split(/\s+/).filter(Boolean);
    let hits = all.filter((ic) => (!st || ic.style === st) && words.every((w) => ic.hay.includes(w)));
    if (q) {
      const rank = (ic) => (ic.name === q ? 0 : ic.name.startsWith(q) ? 1 : ic.name.includes(q) ? 2 : 3);
      hits = hits.map((ic, i) => [rank(ic), i, ic]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
    }
    const shown = hits.slice(0, 240);
    $("#mpgrid").innerHTML = shown.map((ic, i) => `<button type="button" data-pi="${i}" title="${esc(ic.label || ic.name)} (${ic.style})" style="display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 2px;border:1px solid ${armedIcon && armedIcon.name === ic.name && armedIcon.style === ic.style ? "#0b5cab" : "transparent"};border-radius:6px;background:none;cursor:pointer;color:inherit">
        <svg viewBox="0 0 ${ic.vw} ${ic.vh}" width="${Math.round((22 * ic.vw) / ic.vh)}" height="22" style="display:block;flex:none"><path d="${ic.d}" fill="currentColor"/></svg>
        <span style="font-size:10px;line-height:1.2;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(ic.name)}</span></button>`).join("") || `<p class="hint" style="grid-column:1/-1">No icon matches.</p>`;
    $("#mpfoot").innerHTML = `${hits.length} icon${hits.length === 1 ? "" : "s"}${hits.length > shown.length ? `, showing the first ${shown.length}: search to narrow down` : ""} · ${typeof pickFor === "string" ? "<b>Click one to put it in the legend.</b>" : pickFor !== null ? "<b>Click one to swap the selected icon.</b>" : "Click one, then click on the map."} · Font Awesome Free, CC BY 4.0`;
    $("#mpgrid").querySelectorAll("[data-pi]").forEach((b) => b.addEventListener("click", () => {
      const ic = shown[+b.dataset.pi];
      if (typeof pickFor === "string" && pickFor.startsWith("legend:")) {
        remember();
        const L = M().legend;
        L.icons = { ...(L.icons || {}), [pickFor.slice(7)]: { name: ic.name, style: ic.style, vw: ic.vw, vh: ic.vh, d: ic.d } };
        sel = { kind: "legend", id: 0 }; pickFor = null; closePicker(); draw(); inspect(); ctx.changed();
        return;
      }
      if (pickFor !== null && M().icons[pickFor]) {
        remember();
        Object.assign(M().icons[pickFor], { name: ic.name, style: ic.style, vw: ic.vw, vh: ic.vh, d: ic.d });
        sel = { kind: "icon", id: pickFor }; pickFor = null; closePicker(); draw(); inspect(); ctx.changed();
        return;
      }
      armedIcon = ic; setTool("icon"); renderPicker();
    }));
  }
  $("#mpq").addEventListener("input", () => renderPicker());
  $("#mpst").addEventListener("change", () => renderPicker());
  $("#mpx").addEventListener("click", () => { closePicker(); pickFor = null; if (tool === "icon") { armedIcon = null; setTool("select"); } });
  // typing in the search box must not trigger the map's keyboard shortcuts
  $("#mpick").addEventListener("keydown", (e) => { if (e.key === "Escape") { closePicker(); pickFor = null; armedIcon = null; setTool("select"); } e.stopPropagation(); });

  /* ---------- start ---------- */
  draw();
  if (!view) { view = { z: 0.3, tx: 0, ty: 0 }; requestAnimationFrame(fit); } else applyView();
  setTool("select"); inspect(); histButtons();
  const ro = new ResizeObserver(() => overlay()); ro.observe($("#mc"));

  return {
    pick(id) {
      if (M().nodes[id]) {
        sel = { kind: "station", id }; setTool("select");
        const n = M().nodes[id], r = $("#mc").getBoundingClientRect();
        view.tx = r.width / 2 - n.x * view.z; view.ty = r.height / 2 - n.y * view.z; applyView();
        inspect(); overlay();
      } else { armed = id; sel = null; setTool("place"); inspect(); }
    },
    destroy() {
      document.removeEventListener("keydown", onKey); document.removeEventListener("keyup", onKey); ro.disconnect();
      pane.classList.remove("mapmode");
    },
  };
}
