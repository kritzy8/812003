import { placeIcon } from "./place-icons.mjs?v=bc73f64a837b";
import { glyphs } from "./place-glyphs.mjs?v=bc73f64a837b";
import { railNetwork, directions, pin, trackSegments, stationMarkers } from "./navigation.mjs?v=bc73f64a837b";
import { extensionsOf, mainLineDisplayStops } from "./transit-topology.mjs?v=bc73f64a837b";
import { roadStyle, roadLegend } from "./road-styles.mjs?v=bc73f64a837b";
import { roadCrossingColor, roadCrossingStripes } from "./road-crossings.mjs?v=bc73f64a837b";
import { exitServesLine } from "./station-entrances.mjs?v=bc73f64a837b";
import { areaLabelAnchors, areaLabelFits, boundaryLabels, boundaryStyle, districtBorderSpans, sharedBoundaries } from "./admin-boundaries.mjs?v=bc73f64a837b";

const { esc, ic } = window.FS2;
const W = window.FS2_WORLD;
const CITIES = window.FS2_MAPS || {};
const ALL = window.FS2_ADDR || [];
const $ = id => document.getElementById(id);
const viewer = $("viewer"), tilesEl = $("tiles"), overlay = $("overlay"), pop = $("pop"), read = $("read");
const fullMapButton = $("fullMap"), exitFullMap = $("exitFullMap");
const privateMap = new URLSearchParams(location.search).has("editor");
const land = window.FS2_LAND || { features: [], articles: [], ids: [] };
let atlas;
try {
  const response = await fetch(privateMap ? "_admin/api/atlas" : "data/atlas.json?v=8d23d1913db2");
  if (!response.ok) throw Error("Map data unavailable");
  atlas = await response.json();
} catch {
  atlas = await fetch("/webapp/transit/fs2-network.json?v=808a37e660b1").then(r => r.json()).catch(() => ({ lines: [], stations: [] }));
  $("mapStatus").textContent = "Map links unavailable. Reload the page to retry.";
}
if (atlas.features) land.features = atlas.features;
ALL.forEach((a, i) => Object.assign(a, atlas.addresses?.[i] || { id: land.ids[i] || String(i) }));
const ADDR = ALL.filter(a => Number.isFinite(a.x) && Number.isFinite(a.z));
const addressById = new Map(ADDR.map(a => [a.id, a]));
const rail = railNetwork(atlas.stations, atlas.lines, ADDR);
const roads = land.features.filter(f => f.type === "road");
// Older published maps included a single city in the road description.
for (const road of roads) if (road.detail) {
  road.detail = road.detail.split(" · ").filter(part => !Object.hasOwn(CITIES, part)).join(" · ");
}
const byId = new Map(land.features.map(f => [f.id, f]));
// Match addressRoadGroups in the editor. Published names already fall back to Thai.
const roadGroups = new Map(roads.filter(r => !r.unnamed && r.name?.trim()).map(r =>
  [r, r.name.trim().normalize().replace(/\s+/g, " ").toLowerCase()]));
let mode = $("views").querySelector('[aria-pressed="true"]').dataset.view, chosen = null, route = null;
const lineWiki = { BL: "fmrt-blue", RD: "fmrt-red", LM: "fmrt-lime", PK: "fmrt-pink", PP: "fmrt-purple", IT1: "intercity-it1" };
const cityEls = Object.entries(CITIES).map(([name, m]) => ({ name, m, bw: m.w / m.s, bh: m.h / m.s }));
const normalizePlaceName = value => (value || "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
const cityNames = new Map(cityEls.map(c => [normalizePlaceName(c.name), c.name]));
const featureZoom = { river: 0, water: 0, country: 0, district: .2, zone: .5, plot: .5 };
const mapPalette = () => mode === "map" && document.documentElement.dataset.theme === "dark" ? "dark" : mode;
roadLegend($("roadLegend"), mapPalette());
const addressName = a => [[a.no, a.street || a.streetTh].filter(Boolean).join(" "), a.name || a.nameTh].filter(Boolean).join(" · ");
const stationFor = a => rail.stops.get(a.station);
const pointOf = f => f.points[Math.floor(f.points.length / 2)];
// Label thresholds in pixels per block. Pin selection and search bypass these limits.
const zoom = { region: .2, city: .55, countryLabelMax: .75, neighborhood: 1.2, street: 2, house: 3.2 };
// Existing public exports identify land use by the CMS swatch (geometry.mjs).
// Values are the display name, light fill, dark fill and minimum scale.
const landUses = {
  "#eaba38": ["Residential", "#dcd8ce", "#202c3d", zoom.neighborhood],
  "#398bf0": ["Commercial", "#fff0cb", "#443a29", zoom.city],
  "#7771eb": ["Office", "#e6edf6", "#29394e", zoom.neighborhood],
  "#b77850": ["Industrial", "#e9e6ee", "#353344", zoom.city],
  "#d85bb1": ["Mixed Use", "#fce8d5", "#40352e", zoom.neighborhood],
  "#f16c65": ["Civic & Institutional", "#e8e6f8", "#343451", zoom.city],
  "#69c747": ["Park & Recreation", "#c8eac6", "#16483f", 0],
  "#8495a8": ["Transport & Utilities", "#e1e5ea", "#303c49", zoom.neighborhood],
  "#128465": ["Conservation", "#b9deb9", "#123d33", 0],
  "#abb936": ["Agriculture", "#e7edcd", "#34412d", zoom.neighborhood],
  "#a25bdd": ["Special Use", "#f0e3f3", "#403047", zoom.neighborhood]
};
const landmarks = new Set(["monument", "building-columns", "tree", "landmark", "plane", "camera"]);
const neighborhood = new Set(["school", "graduation-cap", "store", "bag-shopping", "cart-shopping", "utensils",
  "mug-saucer", "cake-candles", "hospital", "book-open", "futbol", "shield-halved", "bus", "bed", "martini-glass"]);
function placeZoom(a, symbol) {
  if (a.landmark === true) return zoom.city;
  if (symbol?.icon === "house" || /\b(house by|townhouse|rowhouse|condominium|home|residence|apartment|vacant|empty lot)\b/i.test(a.name)) return zoom.house;
  if (a.landmark ?? (landmarks.has(symbol?.icon) || /monument|museum|park|control center|government house/i.test(a.name))) return zoom.city;
  return neighborhood.has(symbol?.icon) ? zoom.neighborhood : zoom.street;
}
const S0 = W.s;                        // pixels per block of the finest tile level (2)
const wB = W.w / S0, hB = W.h / S0;    // the world picture in blocks
const view = { cx: W.x0 + wB / 2, cz: W.z0 + hB / 2, s: 0.1 };
let vw = 0, vh = 0, sMin = 0.05;
const sMax = 8;

const toX = (x) => (x - view.cx) * view.s + vw / 2;
const toY = (z) => (z - view.cz) * view.s + vh / 2;
const fromX = (px) => (px - vw / 2) / view.s + view.cx;
const fromZ = (py) => (py - vh / 2) / view.s + view.cz;

/* ---------- overlay: city outlines and address pins ---------- */
const pinMargin = 32; // Keep partially visible icons and their shadows at the viewport edge.
const pinEls = ADDR.map((a, i) => {
  const el = document.createElement("button");
  el.type = "button"; el.className = "mpin";
  const symbol = placeIcon(a);
  if (symbol) {
    const [w, h, d] = glyphs[symbol.icon];
    el.style.setProperty("--pin-color", symbol.color);
    el.innerHTML = `<svg aria-hidden="true" viewBox="0 0 ${w} ${h}"><path fill="currentColor" d="${d}"/></svg>`;
  }
  previewPin(el, { a });
  el.setAttribute("aria-label", `${a.no} ${a.street}, ${a.city}: ${a.name}`);
  el.addEventListener("click", (e) => { e.stopPropagation(); openPop(a); });
  overlay.appendChild(el);
  return { a, el, symbol, minZoom: placeZoom(a, symbol) };
});

/* ---------- tiles ---------- */
const drawTiles = createWorldTiles(W, tilesEl, view, toX, toY, fromX, fromZ);
const wikiLinks = id => land.articles.filter(a => a.place === id)
  .map(a => `<p><a href="wiki.html?a=${encodeURIComponent(a.id)}">${esc(a.title)} · Wiki</a></p>`).join("");
const pointMenu = $("pointMenu");
const endpoints = ["originPlace", "endPlace"].map((field, i) => {
  const marker = document.createElement("span");
  marker.className = "route-marker" + (i ? " destination" : "");
  marker.textContent = i ? "B" : "A";
  marker.hidden = true;
  overlay.append(marker);
  return { field, marker };
});
const vectors = document.createElementNS("http://www.w3.org/2000/svg", "svg");
vectors.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
overlay.append(vectors);
const layers = new Map();
const layerIcons = { river: "water", water: "droplet", transit: "train", pins: "location-dot", road: "road", plot: "draw-polygon", district: "city", country: "flag", zone: "shapes" };
const layerNames = { river: "Rivers", water: "Water", transit: "Transit", pins: "Address pins", road: "Roads", plot: "Plots", district: "Districts", country: "Countries", zone: "Land use" };
const enabled = key => layers.get(key)?.getAttribute("aria-pressed") === "true";
function toggle(key, on) { layers.get(key)?.setAttribute("aria-pressed", String(on)); }
for (const [key, label] of Object.entries(layerNames)) {
  if (!["transit", "pins"].includes(key) && !land.features.some(f => f.type === key || key === "zone" && f.zoneColor)) continue;
  const button = document.createElement("button");
  button.innerHTML = ic(layerIcons[key]) + "<span>" + label + "</span>" + ic("check");
  button.onclick = () => {
    toggle(key, !enabled(key));
    if (key === "district") {
      try { localStorage.setItem("fs2-outlines", enabled(key) ? "on" : "off"); } catch { }
    }
    render();
  };
  layers.set(key, button);
  toggle(key, true);
  $("mapLayers").append(button);
}
const layerPanel = $("layerPanel");
function updateLandUseMenu() {
  const button = layers.get("zone");
  if (!button) return;
  button.hidden = mode !== "map";
  $("landLegend").hidden = button.hidden;
}
updateLandUseMenu();
function positionLayers(event) {
  if (event.type === "beforetoggle" ? event.newState !== "open" : !layerPanel.matches(":popover-open")) return;
  const anchor = $("layerToggle").getBoundingClientRect();
  if (!exitFullMap.hidden) {
    const bottom = innerHeight - anchor.top + 8;
    const left = $("views").getBoundingClientRect().left;
    layerPanel.style.inset = "auto auto " + bottom + "px " + left + "px";
    layerPanel.style.maxHeight = Math.max(0, innerHeight - bottom - 8) + "px";
    return;
  }
  const top = Math.max(8, Math.min(anchor.bottom + 8, innerHeight - 240));
  const right = Math.max(8, document.documentElement.clientWidth - anchor.right);
  layerPanel.style.inset = top + "px " + right + "px auto auto";
  layerPanel.style.maxHeight = Math.max(100, innerHeight - top - 10) + "px";
}
layerPanel.addEventListener("beforetoggle", positionLayers);
window.addEventListener("resize", positionLayers);
window.addEventListener("scroll", positionLayers, { passive: true });
const views = $("views");
const viewButtons = views.querySelectorAll("[data-view]");
const selection = document.createElement("span");
selection.className = "view-selection";
views.prepend(selection);
function alignSelection(animate = false) {
  const active = views.querySelector('[aria-pressed="true"]');
  selection.style.transition = animate && !matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "transform 180ms ease-out, width 180ms ease-out" : "none";
  selection.style.transform = "translateX(" + active.offsetLeft + "px)";
  selection.style.width = active.offsetWidth + "px";
}
alignSelection();
const viewObserver = new ResizeObserver(() => alignSelection());
for (const button of viewButtons) viewObserver.observe(button);
views.onclick = e => {
  const button = e.target.closest("[data-view]");
  if (!button) return;
  mode = button.dataset.view;
  updateLandUseMenu();
  roadLegend($("roadLegend"), mapPalette());
  for (const b of viewButtons) b.setAttribute("aria-pressed", b.dataset.view === mode);
  alignSelection(true);
  toggle("transit", mode !== "imagery");
  toggle("pins", mode !== "imagery");
  render();
};
const svg = tag => document.createElementNS(vectors.namespaceURI, tag);
// Draw once in world coordinates. Specific plots take precedence over broad
// zones. Matching strokes cover antialiasing seams between adjacent polygons.
const landLayer = svg("g");
landLayer.setAttribute("class", "land-use");
vectors.append(landLayer);
const usedStyles = new Set();
for (const type of ["zone", "plot"]) {
  for (const f of land.features) {
    if (f.type !== type) continue;
    const style = landUses[(type === "zone" ? f.color : f.zoneColor)?.toLowerCase()];
    if (!style) continue;
    usedStyles.add(style);
    const [, light, dark, min] = style;
    const path = svg("path");
    path.setAttribute("d", "M" + f.points.join("L") + "Z");
    path.setAttribute("vector-effect", "non-scaling-stroke");
    path.style.setProperty("--day", light);
    path.style.setProperty("--night", dark);
    if (min === zoom.neighborhood) path.classList.add("neighborhood");
    if (min === zoom.city) path.classList.add("city");
    if (min === 0) {
      // Only large parks and conservation areas survive at world scale.
      const twiceArea = f.points.reduce((sum, [x, z], i) => {
        const [u, v] = f.points[(i + 1) % f.points.length];
        return sum + x * v - z * u;
      }, 0);
      if (Math.abs(twiceArea) / 2 < 10000) path.classList.add("city");
    }
    landLayer.append(path);
  }
}
for (const style of Object.values(landUses)) {
  if (!usedStyles.has(style)) continue;
  const [name, light, dark] = style;
  const item = document.createElement("span");
  item.style.setProperty("--day", light);
  item.style.setProperty("--night", dark);
  item.textContent = name;
  $("landSwatches").append(item);
}
const arrowLayer = svg("g"), railLayer = svg("g"), routeLayer = svg("g");
const borderNames = svg("g");
borderNames.setAttribute("pointer-events", "none");
const adminBorders = sharedBoundaries(land.features.filter(f => f.type === "country" || f.type === "district"));
const areaAnchors = new Map(land.features.filter(f => f.type === "country" || f.type === "district")
  .map(f => [f, areaLabelAnchors(f.points)]));
const districtBorder = svg("path");
districtBorder.setAttribute("d", districtBorderSpans(land.features.filter(f => f.type === "district")).map(r => "M" + r.join("L")).join(""));
districtBorder.setAttribute("fill", "none");
districtBorder.setAttribute("pointer-events", "none");
districtBorder.setAttribute("vector-effect", "non-scaling-stroke");
const labelLayer = document.createElement("div");
overlay.append(labelLayer);
const riverNames = svg("g");
// Paint all casings before the interiors at each crossing level. This leaves
// an open junction at grade while keeping bridge and tunnel edges intact.
const roadLayers = ["Tunnel", "Ground", "Bridge"].map(level => {
  const group = svg("g"), edges = svg("g"), fills = svg("g");
  group.append(edges, fills);
  return { level, group, edges, fills };
});
const crossingLayer = svg("g");
const roadLevel = (road, i) => road.structures?.[i] || "Ground";
function roadRuns(f) {
  const runs = [];
  for (let i = 0; i < f.points.length - 1; i++) {
    const level = roadLevel(f, i);
    if (runs.at(-1)?.level !== level) runs.push({ level, points: [f.points[i]], surface: [] });
    runs.at(-1).points.push(f.points[i + 1]);
  }
  if (runs.length === 1) runs[0].surface = f.surface;
  else {
    // roadSurface emits a quadrilateral per segment, then an optional corner triangle.
    let piece = 0;
    for (const run of runs) for (let i = 1; i < run.points.length; i++) {
      if (run.points[i].every((v, k) => v === run.points[i - 1][k])) continue;
      if (f.surface?.[piece]) run.surface.push(f.surface[piece++]);
      if (f.surface?.[piece]?.length === 3) run.surface.push(f.surface[piece++]);
    }
  }
  return runs;
}
const rank = f => f.type === "water" ? -2 : f.type === "river" ? -1 : f.type === "road" ? roadStyle(f).width : 0;
function terminalRoadJoins(roads) {
  const nodes = new Map();
  for (const road of roads) road.junctions?.forEach((id, index) => {
    if (!id) return;
    const key = id + ":" + road.points[index].join(",");
    if (!nodes.has(key)) nodes.set(key, []);
    nodes.get(key).push({ road, index, terminal: index === 0 || index === road.points.length - 1 });
  });
  const joins = new Map();
  for (const members of nodes.values()) {
    if (members.length !== 2) continue;
    const end = members.find(node => node.terminal), through = members.find(node => !node.terminal);
    if (!end || !through || end.road === through.road || rank(end.road) <= rank(through.road)) continue;
    const level = roadLevel(end.road, Math.max(0, end.index - 1));
    if (level !== roadLevel(through.road, through.index - 1) || level !== roadLevel(through.road, through.index)) continue;
    const road = through.road;
    const surface = [];
    let piece = 0;
    for (let i = 0; i <= through.index && road.surface?.[piece]; i++) {
      if (road.points[i].every((v, k) => v === road.points[i + 1][k])) continue;
      const quad = road.surface[piece++];
      if (i >= through.index - 1) surface.push(quad);
      if (road.surface[piece]?.length === 3) {
        if (i === through.index) surface.push(road.surface[piece]);
        piece++;
      }
    }
    if (!joins.has(end.road)) joins.set(end.road, []);
    joins.get(end.road).push({ index: end.index, road, surface, points: road.points.slice(through.index - 1, through.index + 2) });
  }
  return joins;
}
const terminalJoins = terminalRoadJoins(roads), roadMasks = svg("defs");
vectors.append(roadMasks);
const isWater = f => f.type === "water" || f.type === "river";
// Bounds are in blocks. A road run can be wider than its centerline, and a
// polygon or river can cross the viewport without a single vertex inside it.
function shapeBounds(f, run) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const ring of [run?.points || f.points, ...(run?.surface || []), ...(f.islands || [])]) {
    for (const [x, z] of ring) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, z);
      bottom = Math.max(bottom, z);
    }
  }
  const pad = f.type === "river" ? (f.width || 0) / 2 : 0;
  return { left: left - pad, right: right + pad, top: top - pad, bottom: bottom + pad };
}
const shapes = [...land.features].sort((a, b) => rank(a) - rank(b)).flatMap(f => {
  const runs = f.type === "road" ? roadRuns(f) : [null];
  return runs.map((run, index) => makeShape(f, run, index === 0));
});
function makeShape(f, run, primary) {
  const path = svg("path");
  const edge = f.type === "road" ? svg("path") : null;
  if (edge) {
    edge.setAttribute("fill", "none");
    edge.setAttribute("stroke-linejoin", "round");
    path.setAttribute("stroke-linejoin", "round");
    const layer = roadLayers.find(l => l.level === run.level) || roadLayers[1];
    layer.edges.append(edge);
    layer.fills.append(path);
    edge.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linecap", "round");
  }
  const joins = edge && terminalJoins.get(f)?.filter(join =>
    f.points[join.index] === (join.index === 0 ? run.points[0] : run.points.at(-1)));
  if (joins?.length) {
    const mask = svg("mask"), background = svg("rect");
    mask.id = "road-join-mask-" + roadMasks.childElementCount;
    mask.setAttribute("maskUnits", "userSpaceOnUse");
    mask.setAttribute("x", "0");
    mask.setAttribute("y", "0");
    mask.setAttribute("width", "100%");
    mask.setAttribute("height", "100%");
    background.setAttribute("width", "100%");
    background.setAttribute("height", "100%");
    background.setAttribute("fill", "white");
    mask.append(background);
    for (const join of joins) {
      join.cutout = svg("path");
      join.cutout.setAttribute("stroke", "black");
      join.cutout.setAttribute("stroke-linecap", "round");
      join.cutout.setAttribute("stroke-linejoin", "round");
      mask.append(join.cutout);
    }
    roadMasks.append(mask);
    path.setAttribute("mask", "url(#" + mask.id + ")");
  }
  if (isWater(f)) {
    path.style.pointerEvents = "none";
    path.setAttribute("d", [f.points, ...(f.islands || [])].map(r => "M" + r.join("L") + (f.type === "water" ? "Z" : "")).join(""));
    path.setAttribute("vector-effect", "non-scaling-stroke");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
  } else {
    // Roads and plots are background geometry; address pins hold the details.
    path.style.pointerEvents = "none";
  }
  if (!edge) vectors.append(path);
  return { path, edge, f, run, primary, joins, bounds: shapeBounds(f, run) };
}
vectors.append(districtBorder, ...roadLayers.map(l => l.group), crossingLayer, arrowLayer, railLayer, routeLayer, riverNames, borderNames);
function showFeature(f, x, z) {
  if (f.type === "plot") return;
  closePop();
  chosen = f;
  pop._a = null;
  if (f.type === "road") openRoadCard(f);
  else pop.innerHTML = `<div class="vp-head"><b>${esc(f.name)}</b><button class="pclose" aria-label="Close">×</button></div>
    <div class="vp-body">${esc([f.roadType, f.oneWay && "One-way", f.detail].filter(Boolean).join(" · "))}${wikiLinks(f.id)}</div>`;
  pop.hidden = false;
  render();
  if (x !== undefined && z !== undefined) revealBox({ x: x - 4, z: z - 4, w: 8, h: 8 });
}
let activeService = null, activeStation = null, serviceBackStation = null;
let selectedExit = null, exitMarkers = [];
const exitIcon = "arrow-right-to-bracket";
function clearExitSelection() {
  for (const { marker } of exitMarkers) marker.remove();
  exitMarkers = [];
  selectedExit = null;
  for (const button of pop.querySelectorAll('[data-door][aria-pressed="true"]')) button.setAttribute("aria-pressed", "false");
}
function selectStationExit(station, door) {
  if (selectedExit?.station !== station) {
    clearExitSelection();
    exitMarkers = stationExits(station, activeService).map(exit => {
      const marker = document.createElement("button");
      marker.type = "button";
      marker.className = "station-exit-marker";
      marker.innerHTML = ic(exitIcon);
      marker.onclick = e => {
        e.stopPropagation();
        if (selectedExit.door !== exit) return selectStationExit(station, exit);
        const rect = marker.getBoundingClientRect();
        openPointMenu(rect.right + 5, rect.top, { label: exit.name, destination: doorDestination(station, exit) });
      };
      overlay.append(marker);
      return { exit, marker };
    });
  }
  selectedExit = { station, door };
  const buttons = pop.querySelectorAll("[data-door]");
  for (const button of buttons) {
    button.setAttribute("aria-pressed", String(button.dataset.doorStation === station.id && button.dataset.door === door.id));
  }
  for (const { exit, marker } of exitMarkers) {
    const selected = exit === door;
    marker.classList.toggle("is-selected", selected);
    marker.title = selected ? `Directions for ${exit.name}` : `Show ${exit.name} on map`;
    marker.setAttribute("aria-label", marker.title);
  }
  frameService([door.point], true);
}
function stationPosition(id) {
  const s = rail.stops.get(id);
  return s?.world || (s?.entrances.length ? pin(s.entrances[0]) : mainEntrance(id));
}
function mainEntrance(id) {
  const station = rail.stops.get(id);
  return station?.doors?.find(door => door.id === station.mainDoor)?.point;
}
const stopPosition = stop => stop.entrance || stationPosition(stop.st) || stop.track;
function serviceStyle(line) {
  const color = /^#[0-9a-f]{6}$/i.test(line.color) ? line.color : "#19365b";
  const [r, g, b] = color.slice(1).match(/../g).map(v => parseInt(v, 16));
  return "--rail:" + color + ";--ink:" + (r * .299 + g * .587 + b * .114 > 148 ? "#0b1830" : "white");
}
function serviceBadge(line) {
  return `<span class="service-code" style="${serviceStyle(line)}">${esc(line.code)}</span>`;
}
function stationExits(station, line) {
  return (station.doors || []).filter(door => !line || exitServesLine(door, line.code));
}
function showOnlyExit(station, line) {
  const exits = stationExits(station, line);
  if (exits.length !== 1) return false;
  selectStationExit(station, exits[0]);
  return true;
}
function exitList(station, line) {
  const doors = stationExits(station, line);
  if (doors.length < 2) return "";
  return `<details class="station-exits${line ? "" : " place-exits"}"><summary>Exits</summary>
    ${doors.map(door => `<button type="button" data-door="${esc(door.id)}" data-door-station="${esc(station.id)}" aria-pressed="false">
      ${ic(exitIcon)} <span>${esc(door.name)}</span>
      ${line ? "" : station.lines.filter(service => exitServesLine(door, service.code)).map(serviceBadge).join("")}</button>`).join("")}
    </details>`;
}
function transferButtons(stop, line) {
  const station = rail.stops.get(stop.st);
  const nearby = new Set(station.walk || []);
  for (const s of rail.stops.values()) if (s.walk?.includes(stop.st)) nearby.add(s.id);
  const buttons = [];
  for (const id of [stop.st, ...nearby]) {
    const target = rail.stops.get(id);
    for (const next of target?.lines || []) {
      if (next === line) continue;
      const other = next.stops.find(s => s.st === id);
      const walk = id !== stop.st;
      const stopCode = next.code + other.n;
      const hint = (walk ? "Walk to " + target.en + " · " : "") + next.name + " · " + stopCode;
      const label = walk ? `${ic("person-walking")} Walk · ${esc(stopCode)}` :
        `<span class="service-code">${esc(stopCode)}</span> ${esc(next.name)}`;
      buttons.push(`<button type="button" class="transfer${walk ? "" : " same-station"}" data-service="${esc(next.code)}" data-stop="${esc(id)}" title="${esc(hint)}" aria-label="${esc(hint)}" style="${serviceStyle(next)}">${label}</button>`);
    }
  }
  return buttons.length ? '<div class="transfers">' + buttons.join("") + '</div>' : "";
}
function panelInsets() {
  if (pop.hidden) return { x: 0, y: 0 };
  return viewer.clientWidth < 760 ? { x: 0, y: vh - pop.offsetTop + 12 } : { x: pop.offsetLeft + pop.offsetWidth + 14, y: 0 };
}
function frameRect(x, z, w, h, { pad = .78, usePanel = false, zoom = false } = {}) {
  const ins = usePanel ? panelInsets() : { x: 0, y: 0 };
  const availW = Math.max(120, vw - ins.x), availH = Math.max(120, vh - ins.y);
  view.s = zoom ? Math.max(view.s, 3) : Math.max(sMin, Math.min(sMax, availW * pad / (w + 32), availH * pad / (h + 32)));
  view.cx = x + w / 2 - ins.x / (2 * view.s);
  view.cz = z + h / 2 + ins.y / (2 * view.s);
  clampView();
  render();
}
function framePoints(points, opts = {}) {
  if (!points.length) return render();
  const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  const x = Math.min(...xs), z = Math.min(...zs);
  frameRect(x, z, Math.max(...xs) - x, Math.max(...zs) - z, opts);
}
function addressPoints(a) {
  const plot = byId.get(a.plot), point = pin(a);
  return plot?.points?.length ? [...plot.points, point] : [point];
}
function addressBounds(a) {
  const plot = byId.get(a.plot);
  if (!plot?.points?.length) { const [x, z] = pin(a); return { x: x - 40, z: z - 40, w: 80, h: 80 }; }
  const xs = [], zs = [];
  for (const [x, z] of [...plot.points, pin(a)]) { xs.push(x); zs.push(z); }
  const x = Math.min(...xs), z = Math.min(...zs);
  return { x, z, w: Math.max(...xs) - x, h: Math.max(...zs) - z };
}
function revealBox(box, pad = 18) {
  if (pop.hidden) return;
  const ins = panelInsets(), left = ins.x, top = 0, right = vw, bottom = vh - ins.y;
  if (box.w * view.s > right - left - 2 * pad || box.h * view.s > bottom - top - 2 * pad)
    return frameRect(box.x, box.z, box.w, box.h, { usePanel: true, pad: .84 });
  const x0 = toX(box.x), x1 = toX(box.x + box.w), y0 = toY(box.z), y1 = toY(box.z + box.h);
  let dx = 0, dy = 0;
  if (x0 < left + pad) dx = left + pad - x0; else if (x1 > right - pad) dx = right - pad - x1;
  if (y0 < top + pad) dy = top + pad - y0; else if (y1 > bottom - pad) dy = bottom - pad - y1;
  if (!dx && !dy) return;
  view.cx -= dx / view.s; view.cz -= dy / view.s;
  clampView();
  render();
}
function frameService(points, zoom = false) {
  if (!points.length) return render();
  framePoints(points, { usePanel: true, zoom });
}
function showService(line, id, { fitLine = true, backStation = null, focusExit = true } = {}) {
  if (!line) return;
  hidePreview();
  clearExitSelection();
  if (!enabled("transit")) toggle("transit", true);
  chosen = null;
  pop._a = null;
  activeService = line;
  activeStation = id;
  serviceBackStation = backStation;
  resetPlaceCard();
  pinEls.forEach(({ el }) => el.classList.remove("on"));
  const stops = line.stops.filter(s => rail.stops.has(s.st));
  const open = stops.filter(s => s.status === "open").length;
  function stopRow(stop, extensionMarkup = "", inBranch = false) {
    const station = rail.stops.get(stop.st);
    const mapped = stopPosition(stop);
    const statusLabel = { construction: "Under construction", planned: "Planned", closed: "Closed" };
    const status = [!inBranch && stop.ext, statusLabel[stop.status], !mapped ? "Location pending" : ""].filter(Boolean).join(" · ");
    return `<li class="${stop.status === "open" ? "" : "future"}">
      <button class="rail-stop" data-station="${esc(stop.st)}" aria-current="${stop.st === id}" ${mapped ? "" : "disabled"}>
        <span class="stop-no">${esc(stop.n)}</span>
        <span>${esc(station.en)}<small lang="th">${esc(station.th || "")}</small>${status ? "<small>" + esc(status) + "</small>" : ""}</span>
      </button>${transferButtons(stop, line)}
      ${stop.status === "open" ? exitList(station, line) : ""}${extensionMarkup}</li>`;
  }
  const extensions = extensionsOf(line);
  function extensionRows(extension, detached = false) {
    const branchStops = extension.stops.filter(stop => rail.stops.has(stop.st));
    if (!branchStops.length) return "";
    const junction = rail.stops.get(extension.junction);
    const connection = junction ? (extension.shuttle ? "Shuttle · Change at " : extension.end ? "Continues from " : "Branch from ") + junction.en : extension.shuttle ? "Shuttle" : "Extension";
    return `<section class="service-extension${branchStops[0].status !== "open" ? " branch-future" : ""}${detached ? " detached" : ""}" aria-label="${esc(extension.name)}">
      <div class="service-extension-head"><strong>${esc(extension.name)}</strong><small>${esc(connection)}</small></div>
      <ol class="service-branch-stops">${branchStops.map(stop => stopRow(stop, "", true)).join("")}</ol>
    </section>`;
  }
  const mainStops = mainLineDisplayStops(line).filter(stop => rail.stops.has(stop.st));
  const loop = line.loop && mainStops.length > 1;
  const partialLoop = loop && mainStops.some(stop => stop.status === "open") && mainStops.some(stop => stop.status !== "open");
  const first = mainStops[0], last = mainStops.at(-1);
  const closedJoin = loop && (first.status !== "open" || last.status !== "open");
  function loopMarker(atStart, stop) {
    const code = line.code + stop.n;
    const name = rail.stops.get(stop.st).en;
    const label = atStart ? "Continues from" : "Continues to";
    return `<li class="service-loop-continuation ${atStart ? "loop-start" : "loop-end"}${closedJoin ? " future" : ""}" role="presentation">
      <button type="button" class="service-loop-link" data-loop-jump="${atStart ? "end" : "start"}" aria-label="${esc(label + " " + code + " " + name + ". Jump to " + (atStart ? "the end" : "the start") + " of the loop list")}">
        <span class="service-loop-icon" aria-hidden="true">${ic("arrow-rotate-right")}</span>
        <span>${label} <b>${esc(code)}</b><small>${esc(name)}</small></span>
      </button>
    </li>`;
  }
  const mainRows = mainStops.map(stop => stopRow(stop, extensions.filter(extension => extension.junctionStop === stop).map(extension => extensionRows(extension)).join(""))).join("");
  const detachedRows = extensions.filter(extension => !mainStops.includes(extension.junctionStop)).map(extension => `<li class="service-detached">${extensionRows(extension, true)}</li>`).join("");
  const rows = (loop ? loopMarker(true, last) : "") + mainRows + (loop ? loopMarker(false, first) : "") + detachedRows;
  pop.classList.add("service-card");
  pop.style.cssText = serviceStyle(line);
  pop.innerHTML = `<div class="service-head">
    <div>${ic("train")}${serviceBadge(line)}<strong>${esc(line.name)}</strong></div>
    <small>${line.kind === "intercity" ? "Intercity" : "FMRT"} · ${open} open stops${line.loop ? partialLoop ? " · Partially open loop" : " · Loop" : ""}</small>
    ${backStation ? `<button type="button" class="service-back" data-back-station>${ic("arrow-left")} Back to station</button>` : ""}
    <button type="button" class="pclose" aria-label="Close line overview">${ic("xmark")}</button>
    </div><ol class="service-stops">${rows}</ol>
    <div class="service-foot"><button data-fit-line>${ic("expand")} Whole line</button>
    <a href="wiki.html?a=${lineWiki[line.code] || "rail-transport"}">Line guide ${ic("arrow-up-right-from-square")}</a></div>`;
  pop.hidden = false;
  const selectedRow = pop.querySelector('[aria-current="true"]')?.closest("li");
  const list = pop.querySelector(".service-stops");
  if (selectedRow) {
    const offset = selectedRow.getBoundingClientRect().top - list.getBoundingClientRect().top;
    list.scrollTop += offset - Math.max(0, (list.clientHeight - selectedRow.offsetHeight) / 2);
  }
  if (focusExit && stops.some(stop => stop.st === id && stop.status === "open") && showOnlyExit(rail.stops.get(id), line)) return;
  if (fitLine) frameService([...trackSegments(line, stationPosition).flatMap(t => t.points), ...stops.map(stopPosition).filter(Boolean)]);
  else render();
}
function linePath(points) {
  return "M" + points.map(([x, z]) => toX(x) + "," + toY(z)).join("L");
}
function stroke(layer, points, color, width, dash = "") {
  if (points.length < 2) return;
  const path = svg("path");
  path.setAttribute("d", linePath(points));
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", color);
  path.setAttribute("stroke-width", width);
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  if (dash) path.setAttribute("stroke-dasharray", dash);
  layer.append(path);
  return path;
}
const card = document.createElement("aside");
card.className = "pin-preview";
card.hidden = true;
viewer.append(card);
let previewTimer;
function hidePreview() {
  clearTimeout(previewTimer);
  card.hidden = true;
}
function leavePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(hidePreview, 220);
}
card.onpointerenter = () => clearTimeout(previewTimer);
card.onpointerleave = leavePreview;
card.onpointerdown = card.onpointerup = card.ondblclick = card.onwheel = e => e.stopPropagation();
function previewPin(el, info) {
  el.onpointerenter = e => {
    if (e.pointerType === "touch" || e.buttons) return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => showPreview(el, info), 260);
  };
  el.onpointerleave = leavePreview;
}
function showPreview(el, { a, station, lines, point }) {
  if (!el.isConnected || !el.matches(":hover") || (a && chosen === a)) return hidePreview();
  const title = station?.en || a.name || addressName(a);
  const thai = station ? station.th : a.nameTh;
  const detail = station ? [...new Set(lines.map(l => l.kind === "intercity" ? "Intercity train" : "FMRT"))].join(" · ") :
    [[a.no, a.street || a.streetTh].filter(Boolean).join(" "), a.city].filter(Boolean).join(", ");
  const [x, z] = station ? point.map(Math.floor) : [a.x, a.z];
  card.innerHTML = `<button class="pin-go" aria-label="Directions here" title="Directions here">${ic("diamond-turn-right")}</button>
    <strong>${esc(title)}</strong>${thai ? `<small lang="th">${esc(thai)}</small>` : ""}
    <div>${esc(detail)}</div><div class="pin-lines"></div><small>X ${x} · Z ${z}</small>`;
  card.querySelector(".pin-go").onclick = () => {
    const main = station?.doors?.find(door => door.id === station.mainDoor);
    chooseEndpoint("endPlace", main ? doorDestination(station, main) : station ? x + ", " + z : addressName(a) + " · " + a.city);
  };
  for (const line of lines || []) {
    const stop = line.stops.find(t => t.st === station.id && t.status === "open");
    const button = document.createElement("button");
    button.className = "service-code";
    button.style.cssText = serviceStyle(line);
    button.textContent = line.code + stop.n;
    button.setAttribute("aria-label", line.name + " · " + line.code + stop.n);
    button.onclick = () => showService(line, station.id, { fitLine: false });
    card.querySelector(".pin-lines").append(button);
  }
  card.hidden = false;
  const anchor = el.getBoundingClientRect(), box = viewer.getBoundingClientRect();
  const left = anchor.left - box.left + (anchor.width - card.offsetWidth) / 2;
  const top = anchor.top - box.top - card.offsetHeight - 7;
  card.style.left = Math.max(8, Math.min(left, vw - card.offsetWidth - 8)) + "px";
  card.style.top = Math.max(8, top >= 8 ? top : Math.min(vh - card.offsetHeight - 8, anchor.bottom - box.top + 7)) + "px";
}
// Cache dimensions only. Positions and collision boxes still follow the camera.
const labelMetrics = new Map();
let metricPalette, metricRatio;
function rememberMetric(key, value) {
  if (labelMetrics.size >= 2048) labelMetrics.delete(labelMetrics.keys().next().value);
  labelMetrics.set(key, value);
  return value;
}
function labelSize(el) {
  // A station name below its zoom threshold isn't attached to the label layer.
  if (!el.isConnected) return [0, 0];
  const key = el.tagName + "|" + el.className + "|" + el.style.fontSize + "|" + el.innerHTML;
  const saved = labelMetrics.get(key);
  if (saved) return saved;
  const size = [el.offsetWidth / 2, el.offsetHeight / 2];
  return size[0] && size[1] ? rememberMetric(key, size) : size;
}
function drawStationLabels(stations, boxes, pinBoxes) {
  const detailed = view.s >= 2;
  const shown = new Map();
  const hits = (x, y, half, h) => boxes.some(b => Math.abs(x - b.x) < half + b.half && Math.abs(y - b.y) < h + b.h);
  for (const s of stations) {
    const { station, lines, service, open, x, y } = s;
    const group = document.createElement("div");
    group.className = "atlas-label station-badges" + (view.s < 1 ? " compact" : "");
    const intercity = service.kind === "intercity";
    const badge = document.createElement("button");
    badge.className = intercity ? "intercity" : "fmrt";
    badge.setAttribute("aria-label", station.en + " · " + (intercity ? "Intercity train" : "FMRT"));
    badge.innerHTML = intercity ? ic("train") : "F";
    badge.onclick = open;
    group.append(badge);
    previewPin(group, s);
    previewPin(s.marker, s);
    if (service === activeService && station.id === activeStation) group.classList.add("current");
    group.style.left = x + "px"; group.style.top = y + "px";
    const name = document.createElement("button");
    name.className = "atlas-label station" + (detailed ? " detailed" : "");
    name.innerHTML = esc(station.en) + (detailed && station.th ? '<small lang="th">' + esc(station.th) + '</small>' : "");
    name.onclick = open;
    previewPin(name, s);
    s.group = group; s.name = name;
    labelLayer.append(group);
    if (view.s >= zoom.city || service === activeService && station.id === activeStation) labelLayer.append(name);
  }
  // Measure together so moving the map only requires one layout pass.
  for (const s of stations) {
    [s.half, s.h] = labelSize(s.name);
    [s.rx, s.ry] = labelSize(s.group);
  }
  for (const s of stations) {
    if (hits(s.x, s.y, s.rx, s.ry)) {
      s.group.remove();
      if (view.s < .55) {
        s.marker.remove();
        continue;
      }
      s.rx = s.ry = 6;
    } else s.marker.style.display = "none";
    boxes.push({ x: s.x, y: s.y, half: s.rx + 2, h: s.ry + 2 });
  }
  boxes.push(...pinBoxes);
  for (const { station, name, x, y, half, h, rx } of stations) {
    if (!name.isConnected) continue;
    const dx = rx + half + 3;
    const previous = shown.get(station.id);
    const pos = (!previous || Math.hypot(x - previous.x, y - previous.y) > 150) &&
      [[x + dx, y], [x - dx, y]].find(([cx, cy]) =>
        cx >= half && cx + half <= vw && cy >= h && cy + h <= vh && !hits(cx, cy, half, h));
    if (!pos) { name.remove(); continue; }
    shown.set(station.id, { x, y });
    name.style.textAlign = pos[0] > x ? "left" : "right";
    name.style.left = pos[0] + "px"; name.style.top = pos[1] + "px";
    boxes.push({ x: pos[0], y: pos[1], half: half + 3, h: h + 2 });
  }
  return shown;
}
// Combine straight sections across junction nodes before clipping to the viewport.
const measure = document.createElement("canvas").getContext("2d");
const labelFont = getComputedStyle(viewer).getPropertyValue("--map-font").trim();
function textWidth(font, text) {
  const key = "canvas|" + font + "|" + text;
  const saved = labelMetrics.get(key);
  if (saved !== undefined) return saved;
  measure.font = font + labelFont;
  return rememberMetric(key, measure.measureText(text).width);
}
// Sample along the river in screen pixels. Avoid sharp bends and keep the
// lettering upright even if the river was drawn from east to west.
function riverLabel(f, boxes) {
  const length = textWidth("italic 500 14px ", f.name) + 20;
  const points = f.points.map(([x, z]) => [toX(x), toY(z)]);
  const distances = [0], centers = [];
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], dx = points[i][0] - x, dy = points[i][1] - y;
    const span = Math.hypot(dx, dy);
    distances.push(distances[i - 1] + span);
    if (!span) continue;
    const t = Math.max(0, Math.min(1, ((vw / 2 - x) * dx + (vh / 2 - y) * dy) / (span * span)));
    const d = Math.hypot(x + t * dx - vw / 2, y + t * dy - vh / 2);
    if (d > Math.hypot(vw, vh) / 2 + length) continue;
    for (const offset of [0, -length, length]) {
      const at = distances[i - 1] + t * span + offset;
      if (at >= distances[i - 1] && at <= distances[i]) centers.push({ at, score: d + Math.abs(offset) });
    }
  }
  const total = distances.at(-1);
  if (total < length) return;
  function sample(at) {
    let lo = 0, hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (hi + lo) >> 1;
      if (distances[mid] < at) lo = mid; else hi = mid;
    }
    const t = (at - distances[lo]) / (distances[hi] - distances[lo] || 1);
    return points[lo].map((v, k) => v + t * (points[hi][k] - v));
  }
  for (const { at } of centers.sort((a, b) => a.score - b.score)) {
    const start = Math.max(0, Math.min(total - length, at - length / 2));
    const count = Math.ceil(length / 12);
    const path = Array.from({ length: count + 1 }, (_, i) => sample(start + i * length / count));
    const dx = path.at(-1)[0] - path[0][0], dy = path.at(-1)[1] - path[0][1];
    if (Math.hypot(dx, dy) < length * .95 || path.some(([x, y], i) =>
      x < 10 || y < 10 || x > vw - 10 || y > vh - 10 ||
      i && (x - path[i - 1][0]) * dx + (y - path[i - 1][1]) * dy < .79 * length * length / count ||
      boxes.some(b => Math.abs(x - b.x) < b.half + 12 && Math.abs(y - b.y) < b.h + 12))) continue;
    if (dx < 0) path.reverse();
    const guide = svg("path"), text = svg("text"), name = svg("textPath");
    guide.id = "river-guide-" + riverNames.childElementCount;
    guide.setAttribute("d", "M" + path.join("L"));
    guide.setAttribute("fill", "none");
    text.setAttribute("class", "river-name");
    text.setAttribute("dy", ".34em");
    name.setAttribute("href", "#" + guide.id);
    name.setAttribute("startOffset", "50%");
    name.setAttribute("text-anchor", "middle");
    name.textContent = f.name;
    text.append(name);
    riverNames.append(guide, text);
    for (const [x, y] of path) boxes.push({ x, y, half: 12, h: 12 });
    return;
  }
}
function roadLabel(road, boxes, major) {
  const half = textWidth(major ? "600 14px " : "500 13px ", road.name) / 2 + 6;
  const runs = [];
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1], b = road.points[i];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (!len) continue;
    const u = dx / len, v = dy / len;
    const sides = road.widths?.[i - 1]?.sides;
    const offset = view.s >= 1.5 && sides ? (sides[1] - sides[0]) * view.s / 2 : 0;
    const last = runs.at(-1);
    if (last && last.u * u + last.v * v > .999999 && last.offset === offset) last.length += len * view.s;
    else runs.push({ x: toX(a[0]) - v * offset, y: toY(a[1]) + u * offset, u, v, offset, length: len * view.s });
  }
  const candidates = [];
  for (const { x, y, u, v, length } of runs) {
    let lo = 0, hi = length;
    for (const [origin, step, limit] of [[x, u, vw], [y, v, vh]]) {
      if (!step) {
        if (origin < 8 || origin > limit - 8) hi = -1;
        continue;
      }
      const a = (8 - origin) / step, b = (limit - 8 - origin) / step;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
    }
    if (hi - lo < 2 * half) continue;
    const angle = Math.atan2(v, u);
    for (const t of [.5, .25, .75, 0, 1]) {
      const along = lo + half + (hi - lo - 2 * half) * t;
      candidates.push({
        x: x + u * along, y: y + v * along, angle: angle + (u < 0 ? Math.PI : 0),
        half: Math.abs(u) * half + Math.abs(v) * 10, h: Math.abs(v) * half + Math.abs(u) * 10, score: (hi - lo) * (1 - Math.abs(t - .5))
      });
    }
  }
  return candidates.sort((a, b) => b.score - a.score).find(c => !boxes.some(b =>
    Math.abs(c.x - b.x) < c.half + b.half && Math.abs(c.y - b.y) < c.h + b.h));
}
function drawFeatures() {
  const palette = mapPalette(), dark = palette === "dark";
  if (metricPalette !== palette || metricRatio !== window.devicePixelRatio) {
    labelMetrics.clear();
    metricPalette = palette;
    metricRatio = window.devicePixelRatio;
  }
  const labels = [], stations = [];
  const scale = view.s, imagery = mode === "imagery", paper = mode === "map";
  const worldOverview = scale <= Math.max(zoom.region, sMin * 1.4);
  const countryOverview = worldOverview && !imagery && enabled("country");
  const districtOverview = worldOverview && !imagery && !countryOverview && enabled("district");
  landLayer.style.display = !worldOverview && paper && enabled("zone") ? "" : "none";
  landLayer.classList.toggle("city-scale", scale >= zoom.city);
  landLayer.classList.toggle("neighborhood-scale", scale >= zoom.neighborhood);
  landLayer.setAttribute("transform", "translate(" + toX(0) + " " + toY(0) + ") scale(" + scale + ")");
  const district = boundaryStyle("district", palette);
  districtBorder.style.display = !imagery && !countryOverview && enabled("district") && (districtOverview || scale >= featureZoom.district) ? "" : "none";
  districtBorder.setAttribute("transform", `translate(${toX(0)} ${toY(0)}) scale(${scale})`);
  districtBorder.setAttribute("stroke", district.color);
  districtBorder.setAttribute("stroke-width", district.width);
  districtBorder.setAttribute("stroke-dasharray", district.dash.join(" "));
  const water = dark ? "#103b60" : "#aad3df";
  const colors = { river: water, water, plot: dark ? "#43546a" : paper ? "#8e998c" : "#e6faf9" };
  function label(point, text, kind, priority, click, address) {
    if (text) labels.push({ point, text, kind, priority, click, address });
  }
  arrowLayer.replaceChildren();
  crossingLayer.replaceChildren();
  riverNames.replaceChildren();
  borderNames.replaceChildren();
  for (const { group } of roadLayers) group.setAttribute("opacity", paper ? "1" : ".82");
  crossingLayer.setAttribute("opacity", paper ? "1" : ".82");
  const selectedGroup = roadGroups.get(chosen);
  // Leave 40 CSS pixels around the view for strokes, casings and arrows.
  const dx = (vw / 2 + 40) / scale, dz = (vh / 2 + 40) / scale;
  const left = view.cx - dx, right = view.cx + dx, top = view.cz - dz, bottom = view.cz + dz;
  for (const { path, edge, f, run, primary, joins, bounds } of shapes) {
    const focus = chosen === f || chosen?.plot === f.id || (selectedGroup !== undefined && roadGroups.get(f) === selectedGroup);
    const road = f.type === "road";
    const border = f.type === "country" || f.type === "district" ? boundaryStyle(f.international ? "international" : f.type, palette) : null;
    const style = road && roadStyle(f, palette);
    const min = road ? style.min : f.international ? zoom.city : featureZoom[f.type];
    const overviewFeature = border || isWater(f);
    const visible = focus || (!worldOverview || overviewFeature) && f.type !== "zone" && enabled(f.type) && (scale >= min || districtOverview && f.type === "district") && !imagery &&
      (f.type !== "plot" || paper || scale >= 1.5);
    // Keep label eligibility independent of the path, including multi-run
    // roads and water names drawn over Hybrid imagery.
    const inView = bounds.right >= left && bounds.left <= right && bounds.bottom >= top && bounds.top <= bottom;
    const drawShape = visible && (focus || inView) && !(mode === "hybrid" && isWater(f));
    const display = drawShape ? "" : "none";
    if (path.style.display !== display) {
      path.style.display = display;
      if (edge) edge.style.display = display;
    }
    const center = pointOf(f);
    if (primary && (!worldOverview || border || focus) && (focus || visible && f.type !== "plot" || imagery && enabled(f.type) && (scale >= .5 && road && min <= .2 || f.type === "district" && scale >= .2))) {
      if (road) {
        const major = min === 0;
        const threshold = major ? zoom.region : min <= .2 ? zoom.neighborhood : zoom.street;
        if (!f.unnamed && (focus || scale >= threshold))
          labels.push({ road: f, text: f.name, major, priority: focus ? 0 : major ? 3 : 6 });
      } else if (f.type === "river") {
        if (!f.unnamed && f.name && (focus || scale >= (f.width >= 8 ? zoom.region : zoom.city))) labels.push({ river: f, priority: 4 });
      } else if (border) {
        const city = f.type === "district" && cityNames.get(normalizePlaceName(f.name));
        const anchors = areaAnchors.get(f);
        const labelVisible = f.international ? !worldOverview && scale >= zoom.city :
          f.type === "country" ? scale < zoom.countryLabelMax : !countryOverview && (districtOverview || !city);
        if (labelVisible && !f.unnamed && f.name && anchors?.length) {
          labels.push({ anchors, area: f.points, text: city || f.name, kind: city ? "city" : f.type, priority: f.type === "country" ? 1 : 2, click: () => showFeature(f, ...anchors[0].point) });
        }
      } else if (focus || scale >= zoom.city) {
        label(center, f.unnamed ? "" : f.name, focus ? "selected" : f.type, focus ? 0 : 2, isWater(f) || f.type === "plot" ? null : () => showFeature(f, ...center));
      }
    }
    if (!drawShape) continue;
    if (road && f.oneWay && scale >= .5) {
      for (let i = 1; i < run.points.length; i++) {
        const a = run.points[i - 1], b = run.points[i];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) * scale;
        if (length < 20) continue;
        const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + (f.oneWay === "reverse" ? 180 : 0);
        const count = Math.max(1, Math.floor(length / 135));
        const step = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 0 : 1;
        const bounds = step ? [fromZ(-10), fromZ(vh + 10)] : [fromX(-10), fromX(vw + 10)];
        const range = bounds.map(v => (v - a[step]) / (b[step] - a[step]) * count);
        for (let k = Math.max(0, Math.floor(Math.min(...range))); k < Math.min(count, Math.ceil(Math.max(...range))); k++) {
          const t = (k + .5) / count;
          const x = toX(a[0] + t * (b[0] - a[0])), y = toY(a[1] + t * (b[1] - a[1]));
          if (x < 0 || x > vw || y < 0 || y > vh) continue;
          const arrow = svg("path");
          arrow.setAttribute("d", "M5.5 0L-4.5 -4L-2.5 0L-4.5 4Z");
          arrow.setAttribute("transform", "translate(" + x + " " + y + ") rotate(" + angle + ")");
          arrow.setAttribute("fill", dark ? "#d5e2f1" : style.edge);
          arrow.setAttribute("fill-opacity", dark ? ".9" : ".85");
          arrowLayer.append(arrow);
        }
      }
    }
    const customColor = f.color?.toLowerCase() === "#ffffff" && border ? null : f.color;
    const color = focus ? (dark ? "#54caff" : "#da2161") : road ? style.color : customColor || border?.color || colors[f.type];
    const surface = road && scale >= 1.5 && run.surface?.length ? run.surface : null;
    const polygons = surface || [run?.points || f.points, ...(f.islands || [])];
    if (isWater(f))
      path.setAttribute("transform", "translate(" + toX(0) + " " + toY(0) + ") scale(" + scale + ")");
    else path.setAttribute("d", polygons.map(r => linePath(r) + (road && !surface ? "" : "Z")).join(""));
    path.setAttribute("stroke", f.type === "district" && !focus ? "none" : color);
    const weight = border?.width ?? (f.type === "river" ? Math.max(1.5, f.width * scale) : surface ? 1 : road ? style.width * (scale < .2 ? .55 : 1) : 1.5);
    path.setAttribute("stroke-width", focus ? Math.max(3, weight) : weight);
    if (edge) {
      edge.setAttribute("d", path.getAttribute("d"));
      edge.setAttribute("stroke", focus ? (dark ? "#06547d" : "#902040") : style.edge);
      edge.setAttribute("stroke-width", weight + (scale < .2 ? 1 : 2));
    }
    // Let the through road cover the branch's end cap while retaining the open casing at the junction.
    for (const join of joins || []) {
      const throughStyle = roadStyle(join.road, palette);
      const throughFocused = chosen === join.road || (selectedGroup !== undefined && roadGroups.get(join.road) === selectedGroup);
      const throughVisible = throughFocused || (!imagery && enabled("road") && scale >= throughStyle.min);
      join.cutout.style.display = !focus && throughVisible ? "" : "none";
      const footprint = scale >= 1.5 && join.surface.length;
      join.cutout.setAttribute("d", footprint ? join.surface.map(r => linePath(r) + "Z").join("") : linePath(join.points));
      join.cutout.setAttribute("fill", footprint ? "black" : "none");
      join.cutout.setAttribute("stroke-width", footprint ? 1 : throughStyle.width * (scale < .2 ? .55 : 1));
    }
    // Keep public plots selectable independently of the background shading.
    if (f.type === "plot" && !focus) path.setAttribute("stroke", "none");
    const opacity = surface ? "1" : focus ? ".35" : f.type === "water" ? (paper ? "1" : ".24") : "0";
    if (f.type === "water") path.setAttribute("fill-rule", "evenodd");
    path.setAttribute("fill", surface || ["water", "plot", "zone"].includes(f.type) ? color : "none");
    path.setAttribute("fill-opacity", opacity);
    path.setAttribute("stroke-dasharray", border?.dash.join(" ") || "none");
  }
  if (!worldOverview && !imagery && enabled("road")) {
    for (const road of roads) {
      if (!road.crossings?.some(Boolean)) continue;
      const focus = chosen === road || (selectedGroup !== undefined && roadGroups.get(road) === selectedGroup);
      const style = roadStyle(road, palette);
      const visible = focus || scale >= style.min;
      if (!visible || !focus && scale < 1.5) continue;
      const stripes = roadCrossingStripes(road, segment => road.widths?.[segment]?.sides);
      if (!stripes.length) continue;
      const path = svg("path");
      path.setAttribute("d", stripes.map(poly => "M" + poly.map(([x, z]) => toX(x) + "," + toY(z)).join("L") + "Z").join(""));
      path.setAttribute("fill", roadCrossingColor(road, palette));
      path.style.pointerEvents = "none";
      crossingLayer.append(path);
    }
  }
  railLayer.replaceChildren();
  if (enabled("transit") && (!worldOverview || activeService)) {
    const services = [...atlas.lines].sort((a, b) => Number(a === activeService) - Number(b === activeService));
    for (const line of services) {
      const selected = line === activeService;
      if (!selected && (worldOverview || scale < .2 && line.kind !== "intercity")) continue;
      for (const track of trackSegments(line, stationPosition)) {
        if (selected) stroke(railLayer, track.points, "white", 8);
        else if (dark && !activeService && line.kind === "intercity")
          stroke(railLayer, track.points, "#c0cddc", 5, "6 4");
        const path = stroke(railLayer, track.points, line.color, selected ? 5 : 3, selected ? "" : "6 4");
        if (dark) path.style.filter = "brightness(1.15)";
        if (activeService && !selected) path.style.opacity = ".35";
        const hit = stroke(railLayer, track.points, "transparent", 12);
        hit.style.cssText = "pointer-events:stroke;cursor:pointer";
        hit.onclick = () => showService(line);
      }
    }
    for (const { id, point, lines, tracks } of stationMarkers(atlas.lines, stationPosition, mainEntrance)) {
      const station = rail.stops.get(id);
      if (!station || worldOverview && !lines.includes(activeService) || scale < zoom.region && !lines.includes(activeService) && !lines.some(l => l.kind === "intercity")) continue;
      if (scale >= .5) for (const track of tracks) stroke(railLayer, [track.entrance, track.point], "#425276", 1.5, "2 4");
      const marker = svg("circle");
      marker.setAttribute("cx", toX(point[0])); marker.setAttribute("cy", toY(point[1]));
      marker.setAttribute("r", scale < .55 ? 2.5 : 4); marker.setAttribute("fill", "white");
      marker.setAttribute("stroke", lines.length === 1 ? lines[0].color : "#283549"); marker.setAttribute("stroke-width", scale < .55 ? 1.5 : 2);
      const service = lines.includes(activeService) ? activeService : lines[0];
      if (activeService && service === activeService) {
        marker.setAttribute("stroke", service.color);
        if (id === activeStation) { marker.setAttribute("r", 8); marker.setAttribute("fill", service.color); }
      }
      const open = () => lines.length > 1 ? openStationCard(station) : showService(service, id, { fitLine: false });
      marker.style.cssText = "pointer-events:all;cursor:pointer";
      marker.onclick = open;
      railLayer.append(marker);
      const x = toX(point[0]), y = toY(point[1]);
      if (x >= 0 && x <= vw && y >= 0 && y <= vh) stations.push({ station, point, lines, service, open, x, y, marker });
    }
  }
  routeLayer.replaceChildren();
  for (const leg of route?.legs || []) {
    stroke(routeLayer, leg.points, dark && !leg.line ? "#09192e" : "white", 8);
    const ink = leg.estimate ? (dark ? "#cba9ff" : "#7752a5") : leg.line?.color || (dark ? "#479aff" : "#1467dc");
    stroke(routeLayer, leg.points, ink, leg.estimate ? 4 : 5, leg.estimate ? "1 7" : leg.line ? "" : "6 5");
  }
  if (route?.gap) stroke(routeLayer, route.gap, "#ce3857", 3, "2 7");
  for (const c of cityEls) {
    const center = [c.m.x0 + c.bw / 2, c.m.z0 + c.bh / 2];
    if (!countryOverview && !districtOverview && scale < .55) label(center, c.name, "city", 1, () => goCity(c.name));
    if (!worldOverview && paper && scale < .5) {
      const rect = svg("rect");
      rect.setAttribute("x", toX(c.m.x0)); rect.setAttribute("y", toY(c.m.z0));
      rect.setAttribute("width", c.bw * scale); rect.setAttribute("height", c.bh * scale);
      rect.setAttribute("fill", "#78978522"); rect.setAttribute("rx", "6");
      railLayer.prepend(rect);
    }
  }
  for (const { field, marker } of endpoints) {
    const point = stationDestinations.get($(field).value) || parsePoint($(field).value);
    marker.hidden = !point;
    if (point) {
      const [x, z] = pin(point);
      marker.style.left = toX(x) + "px";
      marker.style.top = toY(z) + "px";
    }
  }
  const places = [], pinBoxes = [];
  const linkedAddressPins = new Set(stations.flatMap(({ station }) => (station.doors || []).map(door => door.address).filter(Boolean)));
  const stationDoors = new Map(stations.filter(({ station }) => !station.doors?.some(door => door.address)).map(({ station, point, lines }) => [station.id, [
    point, ...(station.doors || []).map(door => door.point),
    ...lines.flatMap(line => line.stops.filter(stop => stop.st === station.id && stop.entrance).map(stop => stop.entrance))
  ]]));
  for (const { a, el, symbol, minZoom } of pinEls) {
    const endpoint = route?.start === a ? "Start" : route?.end === a ? "Destination" : "";
    if (endpoint) label(pin(a), endpoint, "selected", 0, () => openPop(a), a);
    const focus = chosen === a || a.plot === chosen?.id && chosen?.type === "plot";
    const x = toX(a.x + .5), y = toY(a.z + .5);
    if (!focus && !endpoint && (x < -pinMargin || y < -pinMargin || x > vw + pinMargin || y > vh + pinMargin)) {
      if (el.style.display !== "none") el.style.display = "none";
      continue;
    }
    const sharedDoor = stationDoors.get(a.station)?.some(([dx, dz]) => Math.hypot(dx - a.x - .5, dz - a.z - .5) <= Math.SQRT1_2);
    const visible = !linkedAddressPins.has(a.id) && (focus || endpoint || !worldOverview && !sharedDoor && enabled("pins") && scale >= Math.min(minZoom, zoom.street));
    el.style.display = visible ? "" : "none";
    el.classList.toggle("place-icon", !!symbol && !!visible && (focus || scale >= minZoom));
    if (visible) { el.style.left = x + "px"; el.style.top = y + "px"; }
    if (!visible || x < 0 || y < 0 || x > vw || y > vh) continue;
    const radius = el.classList.contains("place-icon") ? 11 : 5;
    pinBoxes.push({ x, y, half: radius, h: radius });
    if (chosen === a || endpoint || imagery) continue;
    if (scale >= minZoom || focus) {
      const text = a.name || a.nameTh;
      if (text) places.push({ a, x, y, radius, text, park: symbol?.icon === "tree", priority: focus ? 0 : minZoom === zoom.city ? 4 : minZoom === zoom.neighborhood ? 7 : minZoom === zoom.street ? 8 : 9 });
    }
  }
  labelLayer.replaceChildren();
  const boxes = [];
  const priority = s => Number(s.service === activeService) * 4 + Number(s.lines.some(l => l.kind === "intercity")) * 2 + Number(s.lines.length > 1);
  stations.sort((a, b) => priority(b) - priority(a));
  const shownStations = drawStationLabels(stations, boxes, pinBoxes);
  // Measure text in one batch, then reserve space in priority order.
  const namedStations = stations.filter(s => shownStations.has(s.station.id));
  for (const p of places) {
    if (namedStations.some(s => Math.hypot(s.x - p.x, s.y - p.y) < 140 &&
      (s.station.id === p.a.station || s.station.en === p.text))) continue;
    labels.push({ ...p, kind: p.park ? "place-name park" : "place-name", click: () => openPop(p.a), address: p.a });
  }
  for (const item of labels) {
    if (item.river || item.road) continue;
    const el = item.el = document.createElement(item.click ? "button" : "span");
    if (!item.click) el.style.pointerEvents = "none";
    el.className = "atlas-label " + item.kind;
    el.textContent = item.text; el.onclick = item.click;
    if (item.address) previewPin(el, { a: item.address });
    labelLayer.append(el);
  }
  for (const item of labels) if (item.el) {
    [item.half, item.h] = labelSize(item.el);
    if (worldOverview && item.anchors) for (const font of [15, 12]) {
      if (item.anchors.some(a => areaLabelFits(item.area, a, (item.half + 2) / scale, (item.h + 2) / scale))) break;
      item.el.style.fontSize = font + "px";
      [item.half, item.h] = labelSize(item.el);
    }
  }
  for (const item of labels.sort((a, b) => a.priority - b.priority)) {
    if (item.river) {
      riverLabel(item.river, boxes);
      continue;
    }
    if (item.road) {
      const pos = roadLabel(item.road, boxes, item.major);
      if (!pos) continue;
      boxes.push(pos);
      const el = document.createElement("span");
      el.className = "atlas-label road-name" + (item.major ? " major" : "");
      el.style.left = pos.x + "px"; el.style.top = pos.y + "px";
      el.style.transform = "translate(-50%,-50%) rotate(" + pos.angle + "rad)";
      el.style.pointerEvents = "none";
      el.textContent = item.text;
      labelLayer.append(el);
      continue;
    }
    const { el, half, h, radius, anchors } = item;
    const x = radius ? item.x : item.point && toX(item.point[0]);
    const y = radius ? item.y : item.point && toY(item.point[1]);
    const dx = radius + half + 4;
    const fitting = anchors?.filter(a => areaLabelFits(item.area, a, (half + 2) / scale, (h + 2) / scale));
    if (anchors && worldOverview && !fitting.length) fitting.push(item.kind === "country" ? anchors[0] : anchors.at(-1));
    const positions = anchors ? fitting.map(a => [toX(a.point[0]), toY(a.point[1])]) :
      radius ? [[x + dx, y], [x - dx, y]] : [[x, y - h - 12], [x, y + h + 12]];
    if (item.kind === "city" && !anchors) positions.push([x + half + 14, y], [x - half - 14, y], [x, y]);
    const pos = positions.find(([cx, cy]) => cx >= half && cx + half <= vw && cy >= h && cy + h <= vh &&
      !boxes.some(b => Math.abs(cx - b.x) < half + b.half + 2 && Math.abs(cy - b.y) < h + b.h + 2));
    if (!pos) { el.remove(); continue; }
    el.style.left = pos[0] + "px"; el.style.top = pos[1] + "px";
    if (radius) el.style.textAlign = pos[0] > x ? "left" : "right";
    boxes.push({ x: pos[0], y: pos[1], half: half + 2, h: h + 2 });
  }
  if (!worldOverview && !imagery) drawBorderLabels(boxes, paper && !dark);
}
function drawBorderLabels(boxes, lightMap) {
  const borders = adminBorders.filter(({ positive }) => enabled(positive.type) && view.s >= featureZoom[positive.type]);
  for (const { x, y, angle, font, names, offset: [dx, dy] } of boundaryLabels(borders, p => [toX(p[0]), toY(p[1])], vw, vh, boxes)) {
    names.forEach((name, i) => {
      const side = i ? -1 : 1;
      const text = svg("text");
      text.textContent = name;
      text.setAttribute("transform", `translate(${x + side * dx} ${y + side * dy}) rotate(${angle * 180 / Math.PI})`);
      text.setAttribute("font-family", "Roboto, system-ui, sans-serif");
      text.setAttribute("font-size", font);
      text.setAttribute("font-weight", "650");
      text.setAttribute("letter-spacing", ".55");
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("dominant-baseline", "central");
      text.setAttribute("paint-order", "stroke fill");
      text.setAttribute("stroke-linejoin", "round");
      text.setAttribute("stroke-width", "3");
      text.setAttribute("fill", lightMap ? "#263044" : "#fff");
      text.setAttribute("stroke", lightMap ? "#fafaf5" : "#263044");
      borderNames.append(text);
    });
  }
}
// Apply every input to the camera immediately, then draw its latest state once
// per frame. A full map update also covers any pending font or theme refresh.
let pendingDraw = null;
function requestDraw(draw) {
  if (!pendingDraw) {
    requestAnimationFrame(() => {
      const next = pendingDraw;
      pendingDraw = null;
      next();
    });
  }
  if (!pendingDraw || draw === drawMap) pendingDraw = draw;
}
function render() {
  requestDraw(drawMap);
}
function drawMap() {
  hidePreview();
  viewer.classList.toggle("hybrid", mode === "hybrid");
  const unit = 10 ** Math.floor(Math.log10(120 / view.s));
  const blocks = [5, 2, 1].find(n => n * unit * view.s <= 120) * unit;
  $("scaleBar").style.width = blocks * view.s + "px";
  $("scaleBar").textContent = blocks + (blocks === 1 ? " block" : " blocks");
  tilesEl.hidden = mode === "map";
  viewer.classList.toggle("paper", tilesEl.hidden);
  if (!tilesEl.hidden) drawTiles(vw, vh);
  drawFeatures();
  for (const { exit, marker } of exitMarkers) {
    const [x, z] = exit.point;
    const px = toX(x), py = toY(z);
    marker.hidden = px < 0 || px > vw || py < 0 || py > vh || exit !== selectedExit.door && view.s < zoom.street;
    marker.style.left = px + "px";
    marker.style.top = py + "px";
  }
  pushHash();
}
function resize() {
  labelMetrics.clear();
  const r = viewer.getBoundingClientRect(); vw = r.width; vh = r.height;
  sMin = Math.min(vw / wB, vh / hB) * 0.98;
  // Keep the current camera when the viewport or the directions panel changes size.
  render();
}
function clampView() {
  const mx = Math.max(0, wB - vw / view.s) / 2 + 200, mz = Math.max(0, hB - vh / view.s) / 2 + 200;
  const cx0 = W.x0 + wB / 2, cz0 = W.z0 + hB / 2;
  view.cx = Math.max(cx0 - mx - (vw / view.s) / 2 + 200, Math.min(cx0 + mx + (vw / view.s) / 2 - 200, view.cx));
  view.cz = Math.max(cz0 - mz - (vh / view.s) / 2 + 200, Math.min(cz0 + mz + (vh / view.s) / 2 - 200, view.cz));
}
function zoomAt(px, py, factor) {
  const bx = fromX(px), bz = fromZ(py);
  view.s = Math.max(Math.min(sMin, view.s), Math.min(sMax, view.s * factor));
  view.cx = bx - (px - vw / 2) / view.s; view.cz = bz - (py - vh / 2) / view.s;
  clampView(); render();
}
function fitBox(x0, z0, bw, bh, pad = 0.9) {
  view.s = Math.max(sMin, Math.min(sMax, Math.min(vw / bw, vh / bh) * pad));
  view.cx = x0 + bw / 2; view.cz = z0 + bh / 2;
  clampView(); render();
}
function goCity(name) {
  const c = cityEls.find((x) => x.name === name); if (!c) return;
  closePop(); fitBox(c.m.x0, c.m.z0, c.bw, c.bh, 0.96);
}
function goWorld() { closePop(); view.cx = W.x0 + wB / 2; view.cz = W.z0 + hB / 2; view.s = sMin; clampView(); render(); }

/* ---------- docked info panel ---------- */
function clearService() {
  clearExitSelection();
  activeService = activeStation = serviceBackStation = null;
  pop.classList.remove("service-card");
  pop.style.removeProperty("--rail");
  pop.style.removeProperty("--ink");
}
function resetPlaceCard() {
  pop.classList.remove("place-card", "road-card", "is-expanded");
  pop.removeAttribute("aria-labelledby");
  pop.removeAttribute("role");
}
function cardIdentity(title, translation, icon, closeLabel) {
  return `<div class="place-identity">
    <span class="place-symbol">${ic(icon)}</span>
    <div><h2 id="placeTitle">${esc(title)}</h2>
      ${translation && translation !== title ? `<p lang="th">${esc(translation)}</p>` : ""}
    </div>
  </div>
  <button type="button" class="pclose" aria-label="${esc(closeLabel)}">${ic("xmark")}</button>`;
}
function labelCard(...classes) {
  pop.classList.add("place-card", ...classes);
  pop.setAttribute("role", "region");
  pop.setAttribute("aria-labelledby", "placeTitle");
}
function openRoadCard(road) {
  const details = (road.detail || "").split(" · ");
  const thai = details.find(text => /\p{Script=Thai}/u.test(text));
  const status = road.status || details.find(text => ["Open", "Closed", "Planned", "Under construction"].includes(text));
  const wiki = wikiLinks(road.id);
  labelCard("road-card");
  pop.innerHTML = `<div class="place-card-head">${cardIdentity(road.name, thai, "road", "Close road")}</div>
    <div class="place-details">
      <dl class="place-facts">
        ${road.roadType ? `<div><dt>${ic("road")} <span>Road type</span></dt><dd>${esc(road.roadType)}</dd></div>` : ""}
        <div><dt>${ic(road.oneWay ? "arrow-right" : "arrows-left-right")} <span>Direction</span></dt><dd>${road.oneWay ? "One-way" : "Two-way"}</dd></div>
        ${status ? `<div><dt>${ic(status === "Open" ? "circle-check" : "circle-info")} <span>Status</span></dt><dd>${esc(status)}</dd></div>` : ""}
      </dl>
      ${wiki ? `<div class="place-links">${wiki}</div>` : ""}
    </div>`;
}
function expandPlaceCard(expand) {
  const handle = pop.querySelector("[data-place-handle]");
  if (!handle) return;
  pop.classList.toggle("is-expanded", expand);
  handle.setAttribute("aria-expanded", String(expand));
  handle.setAttribute("aria-label", expand ? "Hide place details" : "Show place details");
  if (expand && pop._a) revealBox(addressBounds(pop._a));
}
function openStationCard(station) {
  const doors = station.doors || [];
  const main = doors.find(door => door.id === station.mainDoor);
  const address = addressById.get(main?.address) || doors.map(door => addressById.get(door.address)).find(Boolean) || station.entrances[0];
  openPop(address, { frame: false, stationCard: station });
  showOnlyExit(station);
}
function openPop(a, { frame = true, stationCard = null } = {}) {
  hidePreview();
  clearService();
  resetPlaceCard();
  chosen = a || null;
  pop._a = a;
  const station = stationCard || stationFor(a);
  const address = [[a?.no, a?.street || a?.streetTh].filter(Boolean).join(" "), a?.city].filter(Boolean).join(", ");
  const title = stationCard?.en || a?.name || a?.nameTh || address;
  const road = byId.get(a?.road);
  const coords = a ? [["X", a.x], ["Y", a.y], ["Z", a.z]].filter(([, value]) => Number.isFinite(value)) : [];
  const owner = a?.owner || a?.ownerTh;
  const internationalZone = byId.get(a?.internationalZone);
  const wiki = a ? wikiLinks(a.id) : "";
  const lineHeading = [...new Set(stationCard?.lines.map(line => line.kind === "intercity" ? "Intercity" : "FMRT"))].sort().join(" & ");
  const lines = stationCard ? `<section class="place-lines" aria-labelledby="stationLines">
    <h3 id="stationLines">${ic("train")} ${esc(lineHeading)}</h3>
    ${stationCard.lines.map(line => {
    const stop = line.stops.find(s => s.st === stationCard.id && s.status === "open");
    return `<button type="button" data-service="${esc(line.code)}" data-stop="${esc(stationCard.id)}" data-station-line style="${serviceStyle(line)}"><span>${esc(line.name)}</span><span>${esc(line.code + stop.n)}</span></button>`;
  }).join("")}
  </section>`: "";
  labelCard();
  pop.innerHTML = `<div class="place-card-head">
      ${a ? `<button type="button" class="place-sheet-handle" data-place-handle aria-controls="placeDetails" aria-expanded="false" aria-label="Show place details"><span></span></button>` : ""}
      ${cardIdentity(title, stationCard?.th || a?.nameTh, stationCard ? "train" : placeIcon(a)?.icon || "location-dot", stationCard ? "Close station" : "Close place")}
      ${address ? `<div class="place-address" ${road ? `data-road="${esc(road.id)}"` : ""}>${ic("location-dot")} <span>${esc(address)}</span>
        ${road ? `<button type="button" aria-label="View ${esc(road.name)}" title="View linked street">${ic("chevron-right")}</button>` : ""}
      </div>`: ""}
    </div>
    ${lines}
    ${stationCard ? exitList(stationCard) : ""}
    ${a ? `<div class="place-actions">
      <button type="button" class="primary" data-trip="endPlace">${ic("diamond-turn-right")} <span>Directions</span></button>
      <button type="button" data-trip="originPlace">${ic("location-arrow")} <span>Start here</span></button>
      ${coords.length === 3 ? `<button type="button" class="tp" data-tp="/tp @s ${a.x} ${a.y} ${a.z}">${ic("copy")} <span aria-live="polite">Copy /tp</span></button>` : ""}
    </div>
    <div id="placeDetails" class="place-details">
      <dl class="place-facts">
        ${internationalZone ? `<div><dt>${ic("globe")} <span>International zone</span></dt><dd>${esc([internationalZone.name, byId.get(internationalZone.country)?.name].filter(Boolean).join(" · "))}</dd></div>` : ""}
        ${owner ? `<div><dt>${ic("building")} <span>Owner</span></dt><dd>${esc(owner)}</dd></div>` : ""}
        <div><dt>${ic("crosshairs")} <span>Coordinates</span></dt><dd>${coords.map(([axis, value]) => axis + " " + value).join(" · ")}</dd></div>
      </dl>
      ${wiki || !stationCard && station?.lines.length ? `<div class="place-links">
        ${wiki}
        ${stationCard ? "" : station?.lines.map(line => `<button type="button" data-service="${esc(line.code)}" data-stop="${esc(station.id)}">${serviceBadge(line)} ${esc(line.name)}</button>`).join("") || ""}
      </div>`: ""}
    </div>`: ""}`;
  pop.hidden = false;
  pop.scrollTop = 0;
  pinEls.forEach(({ a: o, el }) => el.classList.toggle("on", o === a));
  render();
  if (frame) revealBox(addressBounds(a));
}
function closePop() { clearService(); resetPlaceCard(); chosen = null; pop.hidden = true; pop._a = null; pinEls.forEach(({ el }) => el.classList.remove("on")); render(); }
let sheetDrag, roadPress, sheetSwiped = false;
pop.addEventListener("pointerdown", e => {
  roadPress = e.button === 0 && e.target.closest("[data-road]") ? [e.clientX, e.clientY] : null;
  const handle = e.target.closest("[data-place-handle]");
  if (!handle || e.button !== 0) return;
  sheetSwiped = false;
  sheetDrag = { id: e.pointerId, y: e.clientY };
  handle.setPointerCapture(e.pointerId);
});
pop.addEventListener("pointerup", e => {
  if (sheetDrag?.id !== e.pointerId) return;
  const distance = e.clientY - sheetDrag.y;
  sheetDrag = null;
  if (Math.abs(distance) < 20) return;
  sheetSwiped = true;
  expandPlaceCard(distance < 0);
});
pop.addEventListener("pointercancel", () => { sheetDrag = null; });
pop.addEventListener("click", async (e) => {
  e.stopPropagation();
  if (e.target.closest(".pclose")) return closePop();
  if (e.target.closest("[data-place-handle]")) {
    if (!sheetSwiped || e.detail === 0) expandPlaceCard(!pop.classList.contains("is-expanded"));
    sheetSwiped = false;
    return;
  }
  const service = e.target.closest("[data-service]");
  if (service) {
    const { service: code, stop } = service.dataset;
    const fromPlace = service.hasAttribute("data-station-line");
    showService(atlas.lines.find(l => l.code === code), stop, {
      fitLine: !fromPlace && !service.classList.contains("same-station"),
      backStation: fromPlace ? rail.stops.get(stop) : serviceBackStation
    });
    if (fromPlace) pop.querySelector("[data-back-station]").focus({ preventScroll: true });
    return;
  }
  if (e.target.closest("[data-back-station]") && serviceBackStation) {
    const code = activeService.code;
    openStationCard(serviceBackStation);
    pop.querySelector(`[data-station-line][data-service="${CSS.escape(code)}"]`)?.focus({ preventScroll: true });
    return;
  }
  if (e.target.closest("[data-fit-line]")) return showService(activeService, activeStation, { backStation: serviceBackStation, focusExit: false });
  const loopJump = e.target.closest("[data-loop-jump]");
  if (loopJump) {
    const toEnd = loopJump.dataset.loopJump === "end";
    const list = pop.querySelector(".service-stops");
    const target = list.querySelector(`[data-loop-jump="${toEnd ? "start" : "end"}"]`);
    if (target) {
      if (toEnd) {
        const row = target.closest("li");
        const paddingBottom = parseFloat(getComputedStyle(list).paddingBottom);
        list.scrollTop += row.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom + paddingBottom;
      } else list.scrollTop = 0;
      target.focus({ preventScroll: true });
    }
    return;
  }
  const doorButton = e.target.closest("[data-door]");
  if (doorButton) {
    const station = rail.stops.get(doorButton.dataset.doorStation);
    const door = station?.doors?.find(door => door.id === doorButton.dataset.door);
    if (door) selectStationExit(station, door);
    return;
  }
  const row = e.target.closest("[data-station]");
  if (row && activeService) {
    clearExitSelection();
    activeStation = row.dataset.station;
    for (const button of pop.querySelectorAll("[data-station]")) button.setAttribute("aria-current", String(button === row));
    const stop = activeService.stops.find(s => s.st === activeStation);
    if (stop.status === "open" && showOnlyExit(rail.stops.get(activeStation), activeService)) return;
    return frameService([stopPosition(stop)], true);
  }
  const action = e.target.closest("[data-trip],[data-road],[data-address]");
  const { trip: field, road, address } = action?.dataset || {};
  if (field) {
    const a = pop._a;
    chooseEndpoint(field, addressName(a) + " · " + a.city);
    return;
  }
  if (road) {
    if (e.detail && roadPress && Math.hypot(e.clientX - roadPress[0], e.clientY - roadPress[1]) > 5) return;
    return locate(byId.get(road));
  }
  if (address !== undefined) return locate(ADDR[address]);
  const b = e.target.closest(".tp"); if (!b) return;
  const status = b.querySelector("[aria-live]");
  try {
    await navigator.clipboard.writeText(b.dataset.tp);
    status.textContent = "Copied";
  } catch {
    status.textContent = "Copy failed";
  }
  clearTimeout(b.copyTimer);
  b.copyTimer = setTimeout(() => { status.textContent = "Copy /tp"; }, 1600);
});

/* ---------- pan, zoom, keyboard ---------- */
const DRAG_THRESHOLD = 4;
const ptr = new Map(); let drag = null, pinch = null, moved = 0, suppressClick = false;
let holdTimer, holdStart, held = false;
document.addEventListener("pointerdown", e => {
  held = false;
  if (!pointMenu.contains(e.target)) pointMenu.hidePopover();
}, true);
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && pointMenu.matches(":popover-open")) {
    e.preventDefault();
    pointMenu.hidePopover();
    viewer.focus({ preventScroll: true });
  }
});
pointMenu.addEventListener("focusout", e => {
  if (!held && e.relatedTarget && !pointMenu.contains(e.relatedTarget)) pointMenu.hidePopover();
});
viewer.addEventListener("click", e => {
  if (!held && !suppressClick) return;
  e.preventDefault();
  e.stopPropagation();
  held = false;
  suppressClick = false;
}, true);
function cancelHold() {
  clearTimeout(holdTimer);
  holdStart = null;
}
let pointMenuDestination;
function openPointMenu(x, y, exit) {
  cancelHold();
  const rect = viewer.getBoundingClientRect();
  const blockX = Math.floor(fromX(x - rect.left)), blockZ = Math.floor(fromZ(y - rect.top));
  $("pointCoords").textContent = exit?.label || "X " + blockX + ", Z " + blockZ;
  pointMenuDestination = exit?.destination || $("pointCoords").textContent;
  pointMenu.showPopover();
  pointMenu.style.left = Math.max(4, Math.min(x, innerWidth - pointMenu.offsetWidth - 5)) + "px";
  pointMenu.style.top = Math.max(4, Math.min(y, innerHeight - pointMenu.offsetHeight - 5)) + "px";
  pointMenu.querySelector("button").focus({ preventScroll: true });
}
viewer.addEventListener("contextmenu", e => {
  if (e.target.closest(".vcontrols,.vpop,.station-exit-marker")) return;
  e.preventDefault();
  if (holdStart) held = true;
  openPointMenu(e.clientX, e.clientY);
});
pointMenu.onclick = e => {
  const button = e.target.closest("button");
  if (!button) return;
  pointMenu.hidePopover();
  chooseEndpoint(button.dataset.field, pointMenuDestination);
};
viewer.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || e.target.closest(".vcontrols,.vpop,.station-exit-marker")) return;
  cancelHold();
  suppressClick = false;
  if (e.pointerType === "touch" && e.isPrimary && !ptr.size) {
    holdStart = [e.clientX, e.clientY];
    holdTimer = setTimeout(() => {
      held = true;
      openPointMenu(...holdStart);
    }, 550);
  }
  ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved = 0;
  if (ptr.size === 1) drag = { x: e.clientX, y: e.clientY, cx: view.cx, cz: view.cz };
  else if (ptr.size === 2) {
    cancelHold();
    for (const id of ptr.keys()) { try { viewer.setPointerCapture(id); } catch { } }
    const [p, q] = [...ptr.values()];
    pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), s: view.s }; drag = null; moved = DRAG_THRESHOLD;
  }
});
viewer.addEventListener("pointermove", (e) => {
  const r = viewer.getBoundingClientRect();
  if (holdStart && Math.hypot(e.clientX - holdStart[0], e.clientY - holdStart[1]) > 6) cancelHold();
  read.textContent = `X ${Math.floor(fromX(e.clientX - r.left))}, Z ${Math.floor(fromZ(e.clientY - r.top))}`;
  if (!ptr.has(e.pointerId)) return;
  ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptr.size === 2 && pinch) {
    const [p, q] = [...ptr.values()]; const mid = { x: (p.x + q.x) / 2 - r.left, y: (p.y + q.y) / 2 - r.top };
    const target = pinch.s * (Math.hypot(p.x - q.x, p.y - q.y) / pinch.d);
    zoomAt(mid.x, mid.y, target / view.s); return;
  }
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (moved < DRAG_THRESHOLD && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!viewer.hasPointerCapture(e.pointerId)) {
      cancelHold();
      try { viewer.setPointerCapture(e.pointerId); } catch { }
      moved = DRAG_THRESHOLD;
    }
    moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
    view.cx = drag.cx - dx / view.s; view.cz = drag.cz - dy / view.s; clampView(); render();
  }
});
const endPtr = (e) => {
  if (!ptr.delete(e.pointerId)) return false;
  cancelHold();
  if (ptr.size < 2) pinch = null;
  if (!ptr.size) {
    if (moved >= DRAG_THRESHOLD) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
    }
    drag = null;
  } else if (ptr.size === 1) {
    const [p] = [...ptr.values()];
    drag = { x: p.x, y: p.y, cx: view.cx, cz: view.cz };
  }
  return true;
};
viewer.addEventListener("pointerup", (e) => {
  if (!endPtr(e)) return;
  if (e.button === 0 && moved < DRAG_THRESHOLD && !e.target.closest(".vcontrols, .vpop, .mpin, .atlas-label, path, circle")) closePop();
});
viewer.addEventListener("pointercancel", endPtr);
viewer.addEventListener("wheel", (e) => {
  pointMenu.hidePopover();
  if (e.target.closest(".vpop")) return;
  e.preventDefault(); const r = viewer.getBoundingClientRect();
  zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0018));
}, { passive: false });
viewer.addEventListener("dblclick", (e) => { if (e.target.closest(".vcontrols, .vpop, .mpin, .atlas-label")) return; const r = viewer.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, 2); });
viewer.addEventListener("keydown", (e) => {
  if (e.key === "ContextMenu" || e.shiftKey && e.key === "F10") {
    e.preventDefault();
    const rect = viewer.getBoundingClientRect();
    return openPointMenu(rect.left + vw / 2, rect.top + vh / 2);
  }
  if (e.target.closest(".vpop") && e.key !== "Escape") return;
  const step = 120 / view.s;
  if (e.key === "+" || e.key === "=") zoomAt(vw / 2, vh / 2, 1.5);
  else if (e.key === "-" || e.key === "_") zoomAt(vw / 2, vh / 2, 1 / 1.5);
  else if (e.key === "ArrowLeft") { view.cx -= step; clampView(); render(); }
  else if (e.key === "ArrowRight") { view.cx += step; clampView(); render(); }
  else if (e.key === "ArrowUp") { view.cz -= step; clampView(); render(); }
  else if (e.key === "ArrowDown") { view.cz += step; clampView(); render(); }
  else if (e.key === "Escape" && !pop.hidden && !document.querySelector(":popover-open")) closePop(); else return;
  e.preventDefault();
});
$("zin").addEventListener("click", () => zoomAt(vw / 2, vh / 2, 1.6));
$("zout").addEventListener("click", () => zoomAt(vw / 2, vh / 2, 1 / 1.6));
$("zfit").addEventListener("click", goWorld);
let mapPageScroll = 0;
function setFullMap(on) {
  if (on) mapPageScroll = scrollY;
  layerPanel.hidePopover();
  pointMenu.hidePopover();
  document.body.classList.toggle("map-full", on);
  exitFullMap.hidden = !on;
  if (!on) window.scrollTo({ top: mapPageScroll, behavior: "instant" });
  (on ? exitFullMap : fullMapButton).focus({ preventScroll: true });
}
fullMapButton.addEventListener("click", () => setFullMap(true));
exitFullMap.addEventListener("click", () => setFullMap(false));
/* district outlines on or off (remembered on this device) */
try { toggle("district", localStorage.getItem("fs2-outlines") !== "off"); } catch { }

const q = $("q"), results = $("results");
const cityEntries = cityEls.map(c => ({ title: c.name, detail: "City", open: () => goCity(c.name) }));
const entries = [
  ...cityEntries,
  ...land.features.filter(f => !f.unnamed && f.type !== "plot")
    .map(f => ({ title: f.name, detail: f.roadType || f.type, open: () => locate(f) })),
  ...ADDR.map(a => ({
    title: addressName(a), detail: [a.city, stationFor(a)?.en, a.nameTh].filter(Boolean).join(" · "),
    extra: [a.owner, a.ownerTh, a.streetTh, stationFor(a)?.th].join(" "), open: () => locate(a)
  }))
];
function locate(item) {
  if (!item.points) {
    openPop(item, { frame: false });
    framePoints(addressPoints(item), { usePanel: true, pad: .84 });
    return;
  }
  if (item.type === "plot") return framePoints(item.points, { pad: .9 });
  showFeature(item);
  framePoints(item.points, { usePanel: true, pad: .84 });
}
function fitPoints(points) {
  const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  fitBox(Math.min(...xs) - 20, Math.min(...zs) - 20, Math.max(...xs) - Math.min(...xs) + 40, Math.max(...zs) - Math.min(...zs) + 40);
}
function showResults() {
  const query = q.value.trim().toLowerCase();
  const hits = query ? entries.filter(e => [e.title, e.detail, e.extra].join(" ").toLowerCase().includes(query)).slice(0, 12) : cityEntries;
  results.hidden = !query && !hits.length;
  results.innerHTML = hits.map(e => `<li><button data-i="${entries.indexOf(e)}"><b>${esc(e.title)}</b><span>${esc(e.detail)}</span></button></li>`).join("") || '<li class="none">No place found</li>';
}
q.oninput = q.onfocus = showResults;
results.onclick = e => {
  const button = e.target.closest("button");
  if (!button) return;
  entries[button.dataset.i].open();
  results.hidden = true; q.value = "";
};
document.addEventListener("click", e => { if (!e.target.closest(".mapsearch")) results.hidden = true; });
const trip = $("trip");
const travelModes = [...$("travel").querySelectorAll("input")];
const selectedTravel = () => trip.elements.travel.value;
let routeChoices = null;
function formatDuration(seconds) {
  const total = Math.ceil(seconds);
  const hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60, remainder = total % 60;
  return hours ? `${hours}h ${minutes}m` : minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}
function showModeEstimates() {
  for (const input of travelModes) {
    const choice = routeChoices?.get(input.value);
    input.closest("label").querySelector(".mode-time").textContent = !choice ? "—" :
      choice.error ? "No route" : choice.gap ? "Partial route" : formatDuration(choice.seconds);
  }
}
const destinations = new Map(ADDR.map(a => [addressName(a) + " · " + a.city, a]));
function doorDestination(station, door) {
  return station.en + " · " + door.name + " (" + door.point.join(", ") + ")";
}
const stationDestinations = new Map([...rail.stops.values()].filter(s => s.lines.length).flatMap(station =>
  (station.doors || []).map(door => [doorDestination(station, door), addressById.get(door.address) || {
    id: "rail:" + station.id + ":" + door.point.join(), x: door.point[0] - .5, z: door.point[1] - .5, name: door.name
  }])
));
$("destinations").innerHTML = [...destinations.keys(), ...stationDestinations.keys()].map(name => `<option value="${esc(name)}"></option>`).join("");
function parsePoint(value) {
  const match = /^\s*(?:x\s*)?(-?\d+)\s*,\s*(?:z\s*)?(-?\d+)\s*$/i.exec(value);
  if (!match) return;
  const x = Number(match[1]), z = Number(match[2]);
  if (Math.abs(x) > 30000000 || Math.abs(z) > 30000000) return;
  return { id: "point:" + x + "," + z, x, z, mapPoint: true };
}
function clearRoute() {
  route = null;
  routeChoices = null;
  showModeEstimates();
  $("steps").replaceChildren();
  render();
}
function chooseEndpoint(field, value) {
  $(field).value = value;
  showTrip(true);
  closePop();
  clearRoute();
  trip.scrollTop = 0;
  const other = $(field === "originPlace" ? "endPlace" : "originPlace");
  if (other.value.trim()) trip.requestSubmit();
  else if (!matchMedia("(pointer:coarse)").matches) other.focus({ preventScroll: true });
}
function showTrip(on) {
  if (trip.hidden === !on) return;
  trip.hidden = !on;
  resize();
  if (on && exitFullMap.hidden && matchMedia("(max-width:700px)").matches) trip.parentElement.scrollIntoView({ block: "nearest" });
  $("directions").setAttribute("aria-expanded", String(on));
}
$("directions").onclick = () => {
  showTrip(trip.hidden);
  if (!trip.hidden && !$("steps").textContent && !matchMedia("(pointer:coarse)").matches) $("originPlace").focus({ preventScroll: true });
};
$("closeTrip").onclick = () => {
  showTrip(false);
  $("directions").focus({ preventScroll: true });
};
trip.onkeydown = e => {
  if (e.key !== "Escape" || document.querySelector(":popover-open")) return;
  e.preventDefault();
  $("closeTrip").click();
};
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || e.defaultPrevented || exitFullMap.hidden || layerPanel.matches(":popover-open")) return;
  if (!results.hidden) {
    q.focus({ preventScroll: true });
    results.hidden = true;
  } else {
    setFullMap(false);
  }
  e.preventDefault();
});
function describeTravel() {
  $("modeNote").textContent = selectedTravel() === "drive"
    ? "Driving follows one-way arrows. Purple dots show estimated walks to and from the road."
    : "You can walk in either direction on one-way streets. Choose Driving to follow traffic arrows.";
}
trip.oninput = e => { if (e.target === $("originPlace") || e.target === $("endPlace")) clearRoute(); };
$("travel").onchange = () => {
  describeTravel();
  if ($("originPlace").value.trim() && $("endPlace").value.trim()) trip.requestSubmit();
  else clearRoute();
};
trip.onreset = () => queueMicrotask(() => { clearRoute(); describeTravel(); });
trip.onsubmit = e => {
  e.preventDefault();
  const resolve = id => {
    const name = $(id).value.trim();
    if (destinations.has(name)) return destinations.get(name);
    if (stationDestinations.has(name)) return stationDestinations.get(name);
    const point = parsePoint(name);
    if (point) return point;
    const matches = [...destinations].filter(([text]) => text.toLowerCase().includes(name.toLowerCase()));
    return matches.length === 1 ? matches[0][1] : null;
  };
  const start = resolve("originPlace"), end = resolve("endPlace");
  closePop();
  const travel = selectedTravel(), drive = travel === "drive";
  if (start && end && start.id !== end.id) {
    routeChoices ??= new Map(travelModes.map(input => [input.value,
      directions(roads, rail, start, end, input.value === "train", input.value === "drive", atlas.routingSpeeds)]));
    route = routeChoices.get(travel);
  } else {
    routeChoices = null;
    route = { error: "Choose two different addresses or map points." };
  }
  showModeEstimates();
  if (route.error) {
    $("steps").textContent = route.error;
    render();
    return;
  }
  route.start = start;
  route.end = end;
  const step = (icon, text, angle = 0) => `<li><div class="step-row"><span class="step-icon" style="transform:rotate(${angle}deg)">${ic(icon)}</span><span>${esc(text)}</span></div></li>`;
  let boarded = false;
  const approachBlocks = drive ? route.legs.reduce((sum, leg) => sum + (leg.estimate ? leg.blocks : 0), 0) : 0;
  const mainBlocks = Math.round(route.blocks - approachBlocks);
  const instructions = route.legs.filter(leg => leg.line || leg.blocks > 0).map(leg => {
    if (!leg.line) {
      const [first, last] = [leg.points[0], leg.points.at(-1)];
      const angle = Math.atan2(last[1] - first[1], last[0] - first[0]);
      const heading = (Math.round(4 * angle / Math.PI) + 8) % 8;
      const direction = ["east", "southeast", "south", "southwest", "west", "northwest", "north", "northeast"][heading];
      const blocks = Math.ceil(leg.blocks);
      const icon = leg.estimate ? "compass" : drive ? "car" : leg.name === "Entrance connection" || leg.name === "Station transfer" ? "person-walking" : "arrow-right";
      return step(icon, `${leg.estimate || !drive ? "Walk" : "Drive"} ${direction} for ${leg.estimate ? "about " : ""}${blocks} ${blocks === 1 ? "block" : "blocks"} · ${leg.name}`, icon === "arrow-right" ? heading * 45 : 0);
    }
    const icon = boarded ? "right-left" : "train";
    const action = boarded ? "Transfer to" : "Board";
    boarded = true;
    return step(icon, `${action} ${leg.line.code} · ${leg.name} at ${leg.board} toward ${leg.toward}. Ride ${leg.stops} ${leg.stops === 1 ? "stop" : "stops"} to ${leg.exit}.`);
  });
  $("steps").innerHTML = `${route.gap ? "" : `<b>Estimated ${formatDuration(route.seconds)}</b><br>`}<b>${mainBlocks} ${mainBlocks === 1 ? "block" : "blocks"} ${drive ? "driving" : "on foot"}${approachBlocks ? " · " + Math.ceil(approachBlocks) + (Math.ceil(approachBlocks) === 1 ? " block" : " blocks") + " on foot" : ""}${route.stops ? " · " + route.stops + (route.stops === 1 ? " train stop" : " train stops") : ""}</b>
    ${!drive && roads.some(r => r.oneWay) ? "<div>Walking routes can go against traffic arrows.</div>" : ""}
    <ol>${instructions.join("")}${route.gap ? step("triangle-exclamation", "The pink dotted gap to the destination has no mapped connection.") : step("flag-checkered", "Arrive at your destination.")}</ol>
    ${route.legs.some(leg => leg.estimate && leg.blocks > 0) ? "Purple dots show straight-line estimates between map points and roads. Check the terrain." : ""}`;
  fitPoints([pin(start), pin(end), ...route.legs.flatMap(leg => leg.points)]);
  trip.scrollTop = 0;
};
$("mapStatus").textContent = [privateMap && atlas.features ? "Private preview · Includes saved private features." : "",
$("mapStatus").textContent].filter(Boolean).join(" ");
$("mapStatus").hidden = !$("mapStatus").textContent;
$("mapNote").textContent = [roads.length ? "" : "Walking routes need published roads. Choose stations for train directions.",
  "Dashed rail lines show station connections. Track alignments are approximate."].filter(Boolean).join(" ");
/* ---------- deep link: map.html#city=Hanyang ---------- */
let hashTimer;
function pushHash() { /* the address bar follows the view without adding history entries */
  clearTimeout(hashTimer);
  hashTimer = setTimeout(() => history.replaceState(null, "", `#x=${Math.round(view.cx)}&z=${Math.round(view.cz)}&s=${view.s.toFixed(2)}`), 300);
}
function readHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith("place=")) {
    const id = h.slice(6), address = ALL.find(a => a.id === id);
    if (address?.x !== undefined) {
      openPop(address, { frame: false });
      framePoints(addressPoints(address), { usePanel: true, pad: .84 });
    }
    const shape = byId.get(id);
    if (shape) locate(shape);
    return;
  }
  const city = /^city=(.+)$/.exec(h); if (city) return goCity(city[1]);
  const m = /^x=(-?\d+)&z=(-?\d+)&s=([\d.]+)$/.exec(h);
  if (m) { view.cx = +m[1]; view.cz = +m[2]; view.s = Math.max(sMin, Math.min(sMax, +m[3])); clampView(); render(); }
}

new ResizeObserver(resize).observe(viewer);
// Follow the site header toggle without resetting the camera or active layers.
new MutationObserver(() => {
  labelMetrics.clear();
  if (mode !== "map") return;
  roadLegend($("roadLegend"), mapPalette());
  requestDraw(drawFeatures);
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
resize(); goWorld(); readHash();
// Thai labels and additional font weights can load long after the first draw.
function refreshLabelFonts() {
  labelMetrics.clear();
  requestDraw(drawFeatures);
}
document.fonts.ready.then(refreshLabelFonts);
document.fonts.addEventListener("loadingdone", refreshLabelFonts);
