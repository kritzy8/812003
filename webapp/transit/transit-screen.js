/* Train screen: the 16:9 (or 21:9) passenger display inside a train, run along one line of the network.
   mountScreen(pane, ctx) draws it with its controls into `pane` and returns { destroy }.
   ctx: { data: () => network, line: code, changed: () => void }

   Saved with the network (data.screen, so it travels in the JSON file):
     { ticker: ["announcement", …], lines: { CODE: { th: "Thai line name", doors: { stationId: "left" | "right" | "both" } } } }
   Kept in this browser only (how this viewer likes to watch it): localStorage "kz8.transit.screen". */
import { extensionsOf, signStops } from "./transit-render.js";

const PKEY = "kz8.transit.screen";
const PDEF = {
  aspect: "16:9", screenSide: "left", frontSide: "right",
  auto: true, approach: 12, stop: 8,
  list: { enabled: true, count: 4, mainSec: 4, listSec: 6 },
  time: { mode: "real", value: "", tick: true, era: "BE" },
  tickerOn: true, speed: 110,
  part: {}, // line code -> extension name ("" = the main line)
};
const TICKER = [
  "ขอความร่วมมือผู้โดยสารให้ที่นั่งแก่ผู้สูงอายุ เด็ก สตรีมีครรภ์ และผู้พิการ",
  "Please offer your seat to the elderly, children, pregnant women and people with disabilities.",
  "โปรดระวังช่องว่างระหว่างขบวนรถและชานชาลา",
  "Please mind the gap between the train and the platform.",
];
const WD = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const MO = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const ARROWS = `<polyline points="8,20 38,60 8,100"/><polyline points="30,20 60,60 30,100"/><polyline points="52,20 82,60 52,100"/>`;

const RUN = new Map(); // where each line's train is, so it stays put when the pane is drawn again (after a save)

const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const flip = (s) => (s === "left" ? "right" : "left");
function ink(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#fff";
  const n = parseInt(m[1], 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? "#111" : "#fff";
}
function readPrefs() {
  let j = {};
  try { j = JSON.parse(localStorage.getItem(PKEY)) || {}; } catch {}
  return {
    ...PDEF, ...j,
    list: { ...PDEF.list, ...(j.list || {}) },
    time: { ...PDEF.time, ...(j.time || {}) },
    part: { ...(j.part || {}) },
  };
}
function doorSvg(open) {
  const base = '<svg viewBox="0 0 56 40" fill="none" stroke="currentColor" stroke-width="3"><rect x="2" y="2" width="52" height="36" rx="4"/>';
  return open
    ? base + '<rect x="8" y="8" width="14" height="26" fill="currentColor" stroke="none"/><rect x="34" y="8" width="14" height="26" fill="currentColor" stroke="none"/></svg>'
    : base + '<rect x="8" y="8" width="19" height="26" fill="currentColor" stroke="none" opacity=".55"/><rect x="29" y="8" width="19" height="26" fill="currentColor" stroke="none" opacity=".55"/><line x1="6" y1="36" x2="50" y2="4" stroke-width="4"/></svg>';
}
const toLocalInput = (d) => {
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function mountScreen(pane, ctx) {
  const data = ctx.data();
  const line = data.lines.find((l) => l.code === ctx.line);
  const P = readPrefs();
  let saveT = 0;
  const savePrefs = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(PKEY, JSON.stringify(P)); } catch {} }, 250); };

  if (!line) { pane.innerHTML = `<p class="hint">Pick a line on the left.</p>`; return { destroy() {} }; }

  /* ---------- what the line looks like to a passenger ---------- */
  const byId = new Map(data.stations.map((s) => [s.id, s]));
  const exts = extensionsOf(line);
  let part = exts.some((e) => e.name === P.part[line.code]) ? P.part[line.code] : "";
  const net = (write) => {
    if (!write) return data.screen?.lines?.[line.code] || {};
    data.screen ||= {}; data.screen.lines ||= {};
    return (data.screen.lines[line.code] ||= {});
  };
  const lineTh = (l) => data.screen?.lines?.[l.code]?.th || "";
  let S = [], loop = false;
  function buildStops() {
    loop = !!line.loop && !part;
    S = signStops(line, part).filter((p) => p && p.status === "open").map((p) => {
      const st = byId.get(p.st) || { id: p.st, en: p.st, th: "" };
      const near = new Set([st.id, ...(st.walk || [])]);
      data.stations.forEach((o) => { if ((o.walk || []).includes(st.id)) near.add(o.id); });
      const ic = data.lines.filter((l) => l.code !== line.code && l.stops.some((q) => near.has(q.st) && q.status === "open"));
      return { id: st.id, code: line.code + p.n, th: st.th || "", en: st.en || st.id, ic };
    });
  }
  buildStops();
  const doorOf = (s) => net().doors?.[s.id] || "left";

  /* ---------- where the train is ---------- */
  const runKey = () => `${line.code}|${part}`;
  const state = RUN.get(runKey()) || { cur: 0, phase: "approach", dir: 1 };
  state.t0 = performance.now(); state.page = "main"; state.force = null;
  RUN.set(runKey(), state);
  let simBase = new Date(), simRef = Date.now();
  const applySim = () => { const d = new Date(P.time.value); simBase = isNaN(d) ? new Date() : d; simRef = Date.now(); };
  if (!P.time.value) P.time.value = toLocalInput(new Date());
  applySim();

  /* ---------- the page ---------- */
  const partOpts = [["", exts.length ? "Main line" : "The whole line"], ...exts.map((e) => [e.name, e.name])];
  pane.innerHTML = `
    <div class="tscreen">
      <div class="ts-stage">
        <div class="ts-screen">
          <div class="ts-bar"></div>
          <div class="ts-top">
            <div class="ts-ic"><div class="ts-ic-title"></div><div class="ts-ic-list"></div></div>
            <div class="ts-door yes"><span class="ts-door-icon"></span><div><b></b><small></small></div></div>
            <div class="ts-clock"><div class="ts-date"></div><div class="ts-time"><span class="ts-hh">00</span><span class="ts-colon">:</span><span class="ts-mm">00</span></div></div>
          </div>
          <div class="ts-center">
            <div class="ts-state"><span class="ts-code"></span><span class="ts-st-th"></span><small class="ts-st-en"></small></div>
            <div class="ts-name-row">
              <svg class="ts-arrows ts-arl" viewBox="0 0 90 120">${ARROWS}</svg>
              <div class="ts-name"><div class="ts-name-th"></div><span class="ts-name-en"></span></div>
              <svg class="ts-arrows ts-arr" viewBox="0 0 90 120">${ARROWS}</svg>
            </div>
          </div>
          <div class="ts-list">
            <div class="ts-lp-title"><span>สถานีถัดไป</span><small>Upcoming stations</small></div>
            <div class="ts-lp-track"><div class="ts-lp-rail"></div><div class="ts-lp-head"></div><div class="ts-lp-nodes"></div></div>
          </div>
          <div class="ts-bottom">
            <div class="ts-badge"><b></b><span></span></div>
            <div class="ts-dest"><small></small><b></b><span></span></div>
          </div>
          <div class="ts-ticker"><div class="ts-track"></div></div>
        </div>
      </div>

      <div class="ts-tools">
        <button class="btn sm" type="button" data-act="prev"><i class="fa-solid fa-backward-step" aria-hidden="true"></i> Back</button>
        <button class="btn primary sm" type="button" data-act="auto"></button>
        <button class="btn sm" type="button" data-act="next">Next <i class="fa-solid fa-forward-step" aria-hidden="true"></i></button>
        <button class="btn sm" type="button" data-act="dir"></button>
        <button class="btn sm" type="button" data-act="page"></button>
        <select data-act="goto" aria-label="Go to a station"></select>
        <button class="btn sm" type="button" data-act="full"><i class="fa-solid fa-expand" aria-hidden="true"></i> Full screen</button>
        <div class="ts-status"><span class="mono"></span><div class="ts-progress"><i></i></div></div>
      </div>

      <h2>This line on the screen</h2>
      <div class="grid">
        ${exts.length ? `<label class="f wide"><span>Part of the line</span><select data-p="part">${partOpts.map(([v, t]) => `<option value="${esc(v)}" ${v === part ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>` : ""}
        <label class="f wide"><span>Line name in Thai</span><input type="text" data-n="th" lang="th" value="${esc(lineTh(line))}" placeholder="e.g. สายสีน้ำเงิน" spellcheck="false"/></label>
      </div>
      <p class="hint" style="margin-top:-10px">Only open stops are shown. The Thai name and the door sides below are saved with the network. Line names in Thai are set per line, so other lines' transfer chips show them too.</p>
      <table class="stops ts-doors">
        <thead><tr><th>Code</th><th>Station</th><th>Doors open on the</th></tr></thead>
        <tbody></tbody>
      </table>

      <h2>Screen</h2>
      <div class="grid">
        <label class="f"><span>Shape</span><select data-p="aspect"><option value="16:9">16:9</option><option value="21:9">21:9 (long)</option></select></label>
        <label class="f wide"><span>Screen is on the train's</span><select data-p="screenSide"><option value="left">Left side (going forward)</option><option value="right">Right side (going forward)</option></select></label>
        <label class="f wide"><span>Front of the train is on the screen's</span><select data-p="frontSide"><option value="right">Right →</option><option value="left">← Left</option></select></label>
      </div>
      <p class="hint" style="margin-top:-10px">Door sides are counted going forward, from the first stop to the last. When the doors open on the same side as the screen, it says “Doors open on this side”. On the way back, left and right swap by themselves.</p>

      <h2>Running</h2>
      <div class="grid">
        <label class="f"><span>Approaching (seconds)</span><input type="number" data-p="approach" min="2" max="300"/></label>
        <label class="f"><span>Stopped (seconds)</span><input type="number" data-p="stop" min="2" max="300"/></label>
        <label class="f check wide"><input type="checkbox" data-p="list.enabled"/> <span>Switch to the upcoming stations while approaching</span></label>
        <label class="f"><span>Stations listed</span><input type="number" data-p="list.count" min="1" max="8"/></label>
        <label class="f"><span>Next station for (s)</span><input type="number" data-p="list.mainSec" min="1" max="120"/></label>
        <label class="f"><span>Station list for (s)</span><input type="number" data-p="list.listSec" min="1" max="120"/></label>
      </div>

      <h2>Date and time</h2>
      <div class="grid">
        <label class="f"><span>Clock</span><select data-p="time.mode"><option value="real">This computer's time</option><option value="sim">A time I set</option></select></label>
        <label class="f wide"><span>Time to show</span><input type="datetime-local" data-p="time.value"/></label>
        <label class="f"><span>Year</span><select data-p="time.era"><option value="BE">Buddhist (พ.ศ.)</option><option value="CE">Christian (ค.ศ.)</option></select></label>
        <label class="f check wide"><input type="checkbox" data-p="time.tick"/> <span>The set time keeps running</span></label>
      </div>

      <h2>Announcements</h2>
      <div class="grid">
        <label class="f check wide"><input type="checkbox" data-p="tickerOn"/> <span>Show the scrolling announcements</span></label>
        <label class="f wide"><span>Speed: <b class="ts-speed"></b> px per second</span><input type="range" data-p="speed" min="40" max="320" step="10"/></label>
        <label class="f full"><span>One announcement per line (saved with the network)</span><textarea data-n="ticker" rows="4" spellcheck="false"></textarea></label>
      </div>
    </div>`;

  const root = pane.querySelector(".tscreen");
  const q = (s) => root.querySelector(s);
  const stage = q(".ts-stage"), screen = q(".ts-screen");

  /* ---------- scaling ---------- */
  let SW = 1280;
  function applyAspect() {
    const wide = P.aspect === "21:9";
    SW = wide ? 1680 : 1280;
    stage.style.setProperty("--ar", wide ? "21/9" : "16/9");
    screen.style.setProperty("--sw", SW + "px");
  }
  function fitScreen() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    const s = Math.min(w / SW, h / 720);
    screen.style.transform = `translate(${(w - SW * s) / 2}px, ${(h - 720 * s) / 2}px) scale(${s})`;
  }
  const ro = new ResizeObserver(() => { fitScreen(); tickerSoon(); });
  ro.observe(stage);
  function fit(el, base, min, maxW) {
    let s = base;
    el.style.fontSize = s + "px";
    while (el.offsetWidth > maxW && s > min) { s -= 3; el.style.fontSize = s + "px"; }
  }

  /* ---------- drawing ---------- */
  const opensHere = (s) => { const d = doorOf(s); return d === "both" || (state.dir === 1 ? d : flip(d)) === P.screenSide; };
  const chip = (l, cls) => {
    const th = lineTh(l);
    return `<span class="${cls}" style="background:${esc(l.color)};color:${ink(l.color)}"><b>${esc(l.code)}</b> ${esc(th || l.name)}${th && cls === "ts-chip" ? ` <small>${esc(l.name)}</small>` : ""}</span>`;
  };
  let lastKey = "";
  function render() {
    const n = S.length;
    screen.style.setProperty("--tline", line.color);
    screen.style.setProperty("--tink", ink(line.color));
    root.classList.toggle("ts-empty", !n);
    q(".ts-badge b").textContent = lineTh(line) || line.name;
    q(".ts-badge span").textContent = lineTh(line) ? `${line.code} · ${line.name}` : line.code;
    if (!n) {
      q(".ts-name-th").textContent = "ไม่มีสถานีที่เปิดให้บริการ";
      q(".ts-name-en").textContent = "This line has no open stations";
      ["ts-code", "ts-st-th", "ts-st-en"].forEach((c) => (q("." + c).textContent = ""));
      refreshControls();
      return;
    }
    state.cur = clamp(state.cur, 0, n - 1);
    const st = S[state.cur];
    const approach = state.phase === "approach";

    q(".ts-ic-list").innerHTML = st.ic.map((l) => chip(l, "ts-chip")).join("");
    q(".ts-ic").classList.toggle("hide", !st.ic.length);
    q(".ts-ic-title").innerHTML = approach ? "เปลี่ยนสายที่สถานีถัดไป<small>Interchange at the next station</small>" : "เปลี่ยนสายที่สถานีนี้<small>Interchange at this station</small>";

    const yes = opensHere(st);
    q(".ts-door").className = "ts-door " + (yes ? "yes" : "no");
    q(".ts-door-icon").innerHTML = doorSvg(yes);
    q(".ts-door b").textContent = approach ? (yes ? "ประตูจะเปิดฝั่งนี้" : "ประตูจะไม่เปิดฝั่งนี้") : yes ? "ประตูเปิดฝั่งนี้" : "ประตูไม่เปิดฝั่งนี้";
    q(".ts-door small").textContent = approach ? (yes ? "Doors will open on this side" : "Doors will not open on this side") : yes ? "Doors open on this side" : "Doors do not open on this side";

    q(".ts-code").textContent = st.code;
    q(".ts-st-th").textContent = approach ? "สถานีถัดไป" : "สถานีปัจจุบัน";
    q(".ts-st-en").textContent = approach ? "Next station" : "Current station";
    q(".ts-name-th").textContent = st.th || st.en;
    q(".ts-name-en").textContent = st.th ? st.en : "";
    fit(q(".ts-name-th"), 124, 44, SW - 320);
    fit(q(".ts-name-en"), 50, 24, SW - 320);
    for (const a of root.querySelectorAll(".ts-arrows")) { a.classList.toggle("flip", P.frontSide === "left"); a.classList.toggle("off", !approach); }
    const key = state.cur + state.phase + st.id;
    if (key !== lastKey && lastKey) { const nb = q(".ts-name"); nb.classList.remove("pop"); void nb.offsetWidth; nb.classList.add("pop"); }
    lastKey = key;

    if (loop) {
      q(".ts-dest small").textContent = "สายวงกลม · Loop line";
      q(".ts-dest b").textContent = state.dir === 1 ? "ตามเข็มนาฬิกา" : "ทวนเข็มนาฬิกา";
      q(".ts-dest span").textContent = state.dir === 1 ? "Clockwise" : "Counter-clockwise";
    } else {
      const d = state.dir === 1 ? S[n - 1] : S[0];
      q(".ts-dest small").textContent = "ปลายทาง · Destination";
      q(".ts-dest b").textContent = d.th || d.en;
      q(".ts-dest span").textContent = d.th ? d.en : "";
    }
    setPage(desiredPage(), true);
    refreshControls();
  }

  /* the upcoming-stations page */
  function desiredPage() {
    const L = P.list;
    if (state.phase !== "approach" || !S.length) return "main";
    if (state.force && state.forceT0 === state.t0) return state.force;
    if (!L.enabled) return "main";
    const cyc = L.mainSec + L.listSec;
    if (cyc <= 0) return "main";
    return ((performance.now() - state.t0) / 1000) % cyc >= L.mainSec ? "list" : "main";
  }
  function setPage(p, rebuild) {
    const changedPage = p !== state.page;
    state.page = p;
    screen.classList.toggle("page-list", p === "list");
    if (p === "list" && (changedPage || rebuild)) buildList();
  }
  function buildList() {
    const n = S.length, L = P.list;
    const avail = state.dir === 1 ? n - state.cur : state.cur + 1;
    const k = Math.max(1, loop ? Math.min(L.count, n) : Math.min(L.count, avail));
    q(".ts-lp-track").className = "ts-lp-track " + (P.frontSide === "left" ? "front-left" : "front-right");
    const nodes = q(".ts-lp-nodes");
    nodes.style.flexDirection = P.frontSide === "left" ? "row-reverse" : "row";
    const fs = clamp((SW - 200) / (k + 1) / 7, 18, 32);
    let html = `<div class="ts-lp-node me"><div class="ts-lp-tag"></div><div class="ts-dotbox"><div class="ts-dot"></div></div><div class="th" style="font-size:${fs * 0.8}px;color:#ffc933">ขบวนนี้</div><div class="en" style="font-size:${fs * 0.55}px">This train</div></div>`;
    for (let i = 0; i < k; i++) {
      let idx = state.cur + state.dir * i;
      if (loop) idx = ((idx % n) + n) % n;
      const st = S[idx];
      const term = !loop && idx === (state.dir === 1 ? n - 1 : 0);
      html += `<div class="ts-lp-node${i === 0 ? " next" : ""}"><div class="ts-lp-tag">${i === 0 ? "ถัดไป" : term ? "ปลายทาง" : ""}</div><div class="ts-dotbox"><div class="ts-dot"></div></div>`
        + `<div class="th" style="font-size:${fs}px">${esc(st.th || st.en)}</div><div class="en" style="font-size:${fs * 0.6}px">${st.th ? esc(st.en) : ""}</div>`
        + (st.ic.length ? `<div class="ts-lp-chips">${st.ic.map((l) => chip(l, "ts-mini")).join("")}</div>` : "") + `</div>`;
    }
    nodes.innerHTML = html;
  }

  /* the clock */
  const nowDate = () => (P.time.mode === "real" ? new Date() : P.time.tick ? new Date(simBase.getTime() + Date.now() - simRef) : simBase);
  function updateClock() {
    const d = nowDate();
    q(".ts-date").textContent = `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]} ${d.getFullYear() + (P.time.era === "BE" ? 543 : 0)}`;
    q(".ts-hh").textContent = String(d.getHours()).padStart(2, "0");
    q(".ts-mm").textContent = String(d.getMinutes()).padStart(2, "0");
    q(".ts-colon").classList.toggle("off", d.getSeconds() % 2 === 1 && (P.time.mode === "real" || P.time.tick));
  }

  /* the scrolling announcements */
  const tickerLines = () => (Array.isArray(data.screen?.ticker) ? data.screen.ticker : TICKER);
  let tAnim = null, tTimer = 0;
  function setupTicker() {
    if (tAnim) { tAnim.cancel(); tAnim = null; }
    const track = q(".ts-track"), box = q(".ts-ticker");
    const lines = tickerLines().map((s) => String(s).trim()).filter(Boolean);
    if (!P.tickerOn || !lines.length) { track.textContent = ""; return; }
    track.textContent = lines.join("      ●      ");
    const cw = box.clientWidth, tw = track.offsetWidth;
    if (!cw) return;
    tAnim = track.animate([{ transform: `translateX(${cw}px)` }, { transform: `translateX(${-tw}px)` }], { duration: ((cw + tw) / Math.max(20, P.speed)) * 1000, iterations: Infinity, easing: "linear" });
  }
  function tickerSoon() { clearTimeout(tTimer); tTimer = setTimeout(setupTicker, 300); }

  /* ---------- running the train ---------- */
  const restart = () => { state.t0 = performance.now(); };
  function advance() {
    const n = S.length; if (!n) return;
    if (state.phase === "approach") state.phase = "stopped";
    else {
      let next = state.cur + state.dir;
      if (loop) next = (next + n) % n;
      else if (next < 0 || next >= n) { state.dir = -state.dir; next = state.cur + state.dir; if (next < 0 || next >= n) next = state.cur; }
      state.cur = next; state.phase = "approach";
    }
    restart(); render();
  }
  function back() {
    const n = S.length; if (!n) return;
    if (state.phase === "stopped") state.phase = "approach";
    else {
      let prev = state.cur - state.dir;
      if (loop) prev = (prev + n) % n;
      if (prev < 0 || prev >= n) return;
      state.cur = prev; state.phase = "stopped";
    }
    restart(); render();
  }
  function tick() {
    updateClock();
    if (!S.length) return;
    const dur = (state.phase === "approach" ? P.approach : P.stop) * 1000;
    const el = performance.now() - state.t0;
    if (P.auto && el >= dur) advance();
    setPage(desiredPage());
    const door = q(".ts-door");
    door.classList.toggle("warn", P.auto && state.phase === "stopped" && door.classList.contains("yes") && dur - el <= 3000);
    const st = S[state.cur];
    q(".ts-status span").textContent = `${state.phase === "approach" ? "Approaching" : "Stopped at"} ${st.code} ${st.en}` + (P.auto ? ` · ${Math.max(0, Math.ceil((dur - el) / 1000))} s` : " · paused");
    q(".ts-progress i").style.width = P.auto ? clamp((el / dur) * 100, 0, 100) + "%" : "0";
  }

  /* ---------- controls ---------- */
  function refreshControls() {
    const a = (k) => q(`[data-act="${k}"]`);
    a("auto").innerHTML = P.auto ? `<i class="fa-solid fa-pause" aria-hidden="true"></i> Pause` : `<i class="fa-solid fa-play" aria-hidden="true"></i> Play`;
    a("dir").textContent = loop ? (state.dir === 1 ? "Direction: clockwise ↻" : "Direction: counter-clockwise ↺") : state.dir === 1 ? "Direction: outbound →" : "Direction: ← inbound";
    a("page").textContent = state.force && state.forceT0 === state.t0 ? "Back to the next station" : "Show the station list";
    const sel = a("goto");
    const opts = S.map((s, i) => `<option value="${i}">${esc(s.code)} · ${esc(s.en)}</option>`).join("");
    if (sel.dataset.sig !== opts) { sel.innerHTML = opts; sel.dataset.sig = opts; }
    sel.value = String(state.cur);
    for (const b of root.querySelectorAll(".ts-tools button:not([data-act=full])")) b.disabled = !S.length;
  }
  root.querySelector(".ts-tools").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]"); if (!b) return;
    const act = b.dataset.act;
    if (act === "next") advance();
    else if (act === "prev") back();
    else if (act === "auto") { P.auto = !P.auto; restart(); savePrefs(); refreshControls(); }
    else if (act === "dir") { state.dir = -state.dir; render(); }
    else if (act === "page") {
      if (state.phase !== "approach") { state.phase = "approach"; restart(); }
      const on = state.force && state.forceT0 === state.t0;
      state.force = on ? null : "list"; state.forceT0 = state.t0;
      render();
    } else if (act === "full") {
      if (document.fullscreenElement) document.exitFullscreen();
      else stage.requestFullscreen?.().catch(() => {});
    }
  });
  q('[data-act="goto"]').addEventListener("change", (e) => { state.cur = +e.target.value; state.phase = "approach"; restart(); render(); });
  const onFull = () => { fitScreen(); tickerSoon(); };
  document.addEventListener("fullscreenchange", onFull);

  /* door sides, saved with the network */
  function renderDoors() {
    q(".ts-doors tbody").innerHTML = S.map((s) => `<tr><td class="num mono">${esc(s.code)}</td><td>${esc(s.en)}${s.th ? ` <span class="hint" lang="th">${esc(s.th)}</span>` : ""}</td>`
      + `<td><select data-door="${esc(s.id)}" aria-label="Doors at ${esc(s.en)}">${[["left", "Left"], ["right", "Right"], ["both", "Both sides"]].map(([v, t]) => `<option value="${v}" ${doorOf(s) === v ? "selected" : ""}>${t}</option>`).join("")}</select></td></tr>`).join("")
      || `<tr><td colspan="3" class="hint">This part of the line has no open stops.</td></tr>`;
  }
  q(".ts-doors").addEventListener("change", (e) => {
    const sel = e.target.closest("[data-door]"); if (!sel) return;
    const n = net(true); n.doors ||= {}; n.doors[sel.dataset.door] = sel.value;
    ctx.changed(); render();
  });

  /* the settings */
  const getP = (path) => path.split(".").reduce((o, k) => o?.[k], P);
  const setP = (path, v) => { const ks = path.split("."), last = ks.pop(); ks.reduce((o, k) => o[k], P)[last] = v; };
  const LIM = { approach: [2, 300], stop: [2, 300], "list.count": [1, 8], "list.mainSec": [1, 120], "list.listSec": [1, 120], speed: [20, 400] };
  for (const el of root.querySelectorAll("[data-p]")) {
    const k = el.dataset.p;
    if (k === "part") continue;
    if (el.type === "checkbox") el.checked = !!getP(k); else el.value = getP(k);
    el.addEventListener(el.type === "checkbox" || el.tagName === "SELECT" ? "change" : "input", () => {
      let v = el.type === "checkbox" ? el.checked : el.value;
      if (LIM[k]) { if (el.value === "") return; v = clamp(Math.round(+el.value) || LIM[k][0], ...LIM[k]); }
      setP(k, v); savePrefs();
      if (k === "aspect") { applyAspect(); fitScreen(); render(); setupTicker(); }
      else if (k.startsWith("time.")) { applySim(); updateClock(); }
      else if (k === "speed") { q(".ts-speed").textContent = v; tickerSoon(); }
      else if (k === "tickerOn") setupTicker();
      else render();
    });
  }
  q(".ts-speed").textContent = P.speed;
  q('[data-p="part"]')?.addEventListener("change", (e) => {
    part = e.target.value; P.part[line.code] = part; savePrefs();
    const s = RUN.get(runKey()) || { cur: 0, phase: "approach", dir: 1 };
    Object.assign(state, s); RUN.set(runKey(), state);
    buildStops(); restart(); renderDoors(); render();
  });
  q('[data-n="th"]').addEventListener("input", (e) => {
    const v = e.target.value.trim();
    if (v) net(true).th = v; else if (data.screen?.lines?.[line.code]) delete data.screen.lines[line.code].th;
    ctx.changed(); render(); if (state.page === "list") buildList();
  });
  const ta = q('[data-n="ticker"]');
  ta.value = tickerLines().join("\n");
  ta.addEventListener("input", () => { data.screen ||= {}; data.screen.ticker = ta.value.split("\n"); ctx.changed(); tickerSoon(); });

  /* ---------- start ---------- */
  applyAspect();
  renderDoors();
  fitScreen();
  render();
  setupTicker();
  updateClock();
  const timer = setInterval(tick, 250);
  document.fonts?.ready.then(() => { if (root.isConnected) { render(); setupTicker(); } });

  return {
    destroy() {
      clearInterval(timer); clearTimeout(tTimer); clearTimeout(saveT);
      try { localStorage.setItem(PKEY, JSON.stringify(P)); } catch {}
      ro.disconnect();
      if (tAnim) tAnim.cancel();
      document.removeEventListener("fullscreenchange", onFull);
      if (document.fullscreenElement === stage) document.exitFullscreen();
    },
  };
}
