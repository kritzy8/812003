/* Frozen Server 2 - the world map.
   A small pan-and-zoom viewer over the tiled world picture (data/maps.js), with the
   city outlines and every address that has coordinates (data/addresses.js). */
(function () {
  const { esc } = window.FS2;
  const W = window.FS2_WORLD;
  const CITIES = window.FS2_MAPS || {};
  const ADDR = (window.FS2_ADDR || []).filter((a) => a.x !== undefined);
  const ALL = window.FS2_ADDR || [];
  const $ = (id) => document.getElementById(id);
  const viewer = $("viewer"), tilesEl = $("tiles"), overlay = $("overlay"), pop = $("pop"), read = $("read");
  if (!W || !viewer) return;

  const S0 = W.s;                        // pixels per block of the finest tile level (2)
  const wB = W.w / S0, hB = W.h / S0;    // the world picture in blocks
  const T = W.tile;
  const view = { cx: W.x0 + wB / 2, cz: W.z0 + hB / 2, s: 0.1 };
  let vw = 0, vh = 0, sMin = 0.05;
  const sMax = 4;

  const toX = (x) => (x - view.cx) * view.s + vw / 2;
  const toY = (z) => (z - view.cz) * view.s + vh / 2;
  const fromX = (px) => (px - vw / 2) / view.s + view.cx;
  const fromZ = (py) => (py - vh / 2) / view.s + view.cz;

  /* ---------- overlay: city outlines and address pins ---------- */
  const cityEls = Object.entries(CITIES).map(([name, m]) => {
    const el = document.createElement("button");
    el.type = "button"; el.className = "cbox"; el.dataset.city = name;
    el.innerHTML = `<span>${esc(name)}</span>`;
    el.addEventListener("click", (e) => { e.stopPropagation(); goCity(name); });
    overlay.appendChild(el);
    return { name, m, el, bw: m.w / m.s, bh: m.h / m.s };
  });
  const pinEls = ADDR.map((a, i) => {
    const el = document.createElement("button");
    el.type = "button"; el.className = "mpin"; el.title = `${a.no} ${a.street} · ${a.name}`;
    el.setAttribute("aria-label", `${a.no} ${a.street}, ${a.city}: ${a.name}`);
    el.addEventListener("click", (e) => { e.stopPropagation(); openPop(a); });
    overlay.appendChild(el);
    return { a, el };
  });

  /* ---------- tiles ---------- */
  const live = new Map();
  function levelFor(s) { return Math.max(W.minLevel || 0, Math.min(W.levels, Math.floor(Math.log2(S0 / s) + 1e-6))); }
  function drawTiles() {
    const L = levelFor(view.s), k = 1 << L;                     // one tile pixel covers k/S0 blocks
    const dimW = Math.ceil(W.w / k), dimH = Math.ceil(W.h / k);
    const blocksPerTile = (T * k) / S0;
    const scale = view.s / (S0 / k);                              // screen px per tile px
    const x0 = Math.max(0, Math.floor((fromX(0) - W.x0) / blocksPerTile)), x1 = Math.min(Math.ceil(dimW / T) - 1, Math.floor((fromX(vw) - W.x0) / blocksPerTile));
    const z0 = Math.max(0, Math.floor((fromZ(0) - W.z0) / blocksPerTile)), z1 = Math.min(Math.ceil(dimH / T) - 1, Math.floor((fromZ(vh) - W.z0) / blocksPerTile));
    const want = new Set();
    for (let ty = z0; ty <= z1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const key = `${L}/${tx}_${ty}`;
      want.add(key);
      let img = live.get(key);
      if (!img) {
        img = new Image(); img.decoding = "async"; img.alt = ""; img.draggable = false;
        img.src = `${W.tiles}/${key}.webp`;
        tilesEl.appendChild(img); live.set(key, img);
      }
      const tw = Math.min(T, dimW - tx * T), th = Math.min(T, dimH - ty * T);
      const wx = W.x0 + tx * blocksPerTile, wz = W.z0 + ty * blocksPerTile;
      img.style.cssText = `left:${toX(wx)}px;top:${toY(wz)}px;width:${tw * scale + 0.6}px;height:${th * scale + 0.6}px;image-rendering:${scale > 1.001 ? "pixelated" : "auto"}`;
    }
    for (const [key, img] of live) if (!want.has(key)) { img.remove(); live.delete(key); }
  }

  /* ---------- drawing ---------- */
  function render() {
    drawTiles();
    cityEls.forEach(({ m, el, bw, bh }) => {
      el.style.cssText = `left:${toX(m.x0)}px;top:${toY(m.z0)}px;width:${bw * view.s}px;height:${bh * view.s}px`;
      el.classList.toggle("big", bw * view.s > 520);
    });
    const showPins = view.s >= 0.4;
    pinEls.forEach(({ a, el }) => {
      el.style.display = showPins ? "" : "none";
      if (showPins) el.style.cssText = `left:${toX(a.x + 0.5)}px;top:${toY(a.z + 0.5)}px`;
    });
    if (!pop.hidden && pop._a) placePop();
    pushHash();
  }
  function resize() {
    const r = viewer.getBoundingClientRect(); vw = r.width; vh = r.height;
    sMin = Math.min(vw / wB, vh / hB) * 0.98;
    view.s = Math.max(sMin, Math.min(sMax, view.s));
    render();
  }
  function clampView() {
    view.s = Math.max(sMin, Math.min(sMax, view.s));
    const mx = Math.max(0, wB - vw / view.s) / 2 + 200, mz = Math.max(0, hB - vh / view.s) / 2 + 200;
    const cx0 = W.x0 + wB / 2, cz0 = W.z0 + hB / 2;
    view.cx = Math.max(cx0 - mx - (vw / view.s) / 2 + 200, Math.min(cx0 + mx + (vw / view.s) / 2 - 200, view.cx));
    view.cz = Math.max(cz0 - mz - (vh / view.s) / 2 + 200, Math.min(cz0 + mz + (vh / view.s) / 2 - 200, view.cz));
  }
  function zoomAt(px, py, factor) {
    const bx = fromX(px), bz = fromZ(py);
    view.s = Math.max(sMin, Math.min(sMax, view.s * factor));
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
    chips.forEach((b) => b.setAttribute("aria-pressed", b.dataset.go === name));
  }
  function goWorld() { closePop(); view.cx = W.x0 + wB / 2; view.cz = W.z0 + hB / 2; view.s = sMin; clampView(); render(); chips.forEach((b) => b.setAttribute("aria-pressed", b.dataset.go === "")); }

  /* ---------- popup for a pinned address ---------- */
  function placePop() {
    const a = pop._a, px = toX(a.x + 0.5), py = toY(a.z + 0.5);
    const w = pop.offsetWidth || 280, h = pop.offsetHeight || 160;
    pop.style.left = Math.max(8, Math.min(vw - w - 8, px - w / 2)) + "px";
    pop.style.top = (py - h - 18 < 8 ? py + 18 : py - h - 18) + "px";
  }
  function openPop(a) {
    pop._a = a;
    pop.innerHTML = `<div class="vp-head">
        <span class="vp-city">${FS2.flag(a.city)}${esc(a.city)}</span>
        <b class="vp-addr">${esc(a.no)} ${esc(a.street)}</b>
        <button type="button" class="pclose" aria-label="Close">&times;</button>
      </div>
      <div class="vp-body">
        <p class="vp-name">${esc(a.name)}${a.nameTh ? `<small lang="th">${esc(a.nameTh)}</small>` : ""}</p>
        ${a.owner ? `<dl class="vp-own"><dt>Owner</dt><dd>${esc(a.owner)}</dd></dl>` : ""}
      </div>
      <div class="vp-foot">
        <span class="vp-xyz">X ${a.x} · Z ${a.z}</span>
        <button type="button" class="tp" data-tp="/tp @s ${a.x} ${a.y} ${a.z}"><i class="fa-regular fa-copy" aria-hidden="true"></i> Copy /tp</button>
      </div>`;
    pop.hidden = false; placePop();
    pinEls.forEach(({ a: o, el }) => el.classList.toggle("on", o === a));
  }
  function closePop() { pop.hidden = true; pop._a = null; pinEls.forEach(({ el }) => el.classList.remove("on")); }
  pop.addEventListener("click", async (e) => {
    e.stopPropagation();
    if (e.target.closest(".pclose")) return closePop();
    const b = e.target.closest(".tp"); if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.tp); } catch (err) { return; }
    const old = b.innerHTML; b.innerHTML = '<i class="fa-solid fa-check" aria-hidden="true"></i> Copied';
    setTimeout(() => (b.innerHTML = old), 1600);
  });

  /* ---------- pan, zoom, keyboard ---------- */
  const ptr = new Map(); let drag = null, pinch = null, moved = 0;
  viewer.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".vcontrols, .vpop, .mpin, .cbox")) return;
    viewer.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0;
    if (ptr.size === 1) drag = { x: e.clientX, y: e.clientY, cx: view.cx, cz: view.cz };
    if (ptr.size === 2) { const [p, q] = [...ptr.values()]; pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), s: view.s }; drag = null; }
  });
  viewer.addEventListener("pointermove", (e) => {
    const r = viewer.getBoundingClientRect();
    read.textContent = `X ${Math.round(fromX(e.clientX - r.left))}, Z ${Math.round(fromZ(e.clientY - r.top))}`;
    if (!ptr.has(e.pointerId)) return;
    ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptr.size === 2 && pinch) {
      const [p, q] = [...ptr.values()]; const mid = { x: (p.x + q.x) / 2 - r.left, y: (p.y + q.y) / 2 - r.top };
      const target = pinch.s * (Math.hypot(p.x - q.x, p.y - q.y) / pinch.d);
      zoomAt(mid.x, mid.y, target / view.s); return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
      view.cx = drag.cx - dx / view.s; view.cz = drag.cz - dy / view.s; clampView(); render();
    }
  });
  const endPtr = (e) => { ptr.delete(e.pointerId); if (ptr.size < 2) pinch = null; if (!ptr.size) drag = null; else if (ptr.size === 1) { const [p] = [...ptr.values()]; drag = { x: p.x, y: p.y, cx: view.cx, cz: view.cz }; } };
  viewer.addEventListener("pointerup", (e) => { endPtr(e); if (moved < 4 && !e.target.closest(".vcontrols, .vpop, .mpin, .cbox")) closePop(); });
  viewer.addEventListener("pointercancel", endPtr);
  viewer.addEventListener("wheel", (e) => {
    e.preventDefault(); const r = viewer.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0018));
  }, { passive: false });
  viewer.addEventListener("dblclick", (e) => { if (e.target.closest(".vcontrols, .vpop, .mpin, .cbox")) return; const r = viewer.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, 2); });
  viewer.addEventListener("keydown", (e) => {
    const step = 120 / view.s;
    if (e.key === "+" || e.key === "=") zoomAt(vw / 2, vh / 2, 1.5);
    else if (e.key === "-" || e.key === "_") zoomAt(vw / 2, vh / 2, 1 / 1.5);
    else if (e.key === "ArrowLeft") { view.cx -= step; clampView(); render(); }
    else if (e.key === "ArrowRight") { view.cx += step; clampView(); render(); }
    else if (e.key === "ArrowUp") { view.cz -= step; clampView(); render(); }
    else if (e.key === "ArrowDown") { view.cz += step; clampView(); render(); }
    else if (e.key === "Escape") closePop(); else return;
    e.preventDefault();
  });
  $("zin").addEventListener("click", () => zoomAt(vw / 2, vh / 2, 1.6));
  $("zout").addEventListener("click", () => zoomAt(vw / 2, vh / 2, 1 / 1.6));
  $("zfit").addEventListener("click", goWorld);
  /* district outlines on or off (remembered on this device) */
  const zbox = $("zbox");
  const setBoxes = (on) => { viewer.classList.toggle("no-outlines", !on); zbox.setAttribute("aria-pressed", on); zbox.title = on ? "Hide district outlines" : "Show district outlines"; zbox.setAttribute("aria-label", zbox.title); };
  try { setBoxes(localStorage.getItem("fs2-outlines") !== "off"); } catch { setBoxes(true); }
  zbox.addEventListener("click", () => { const on = zbox.getAttribute("aria-pressed") !== "true"; setBoxes(on); try { localStorage.setItem("fs2-outlines", on ? "on" : "off"); } catch {} });

  /* ---------- city buttons and address search ---------- */
  const chipBar = $("cities");
  chipBar.innerHTML = [["", "Whole world"], ...Object.keys(CITIES).map((c) => [c, c])]
    .map(([k, l]) => `<button type="button" data-go="${esc(k)}" aria-pressed="${k === ""}">${k ? FS2.flag(k) : ""}${esc(l)}</button>`).join("");
  const chips = [...chipBar.querySelectorAll("button")];
  chipBar.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; b.dataset.go ? goCity(b.dataset.go) : goWorld(); });

  const q = $("q"), results = $("results");
  const hay = ADDR.map((a) => [a, [a.no, a.street, a.city, a.name, a.nameTh, a.owner, a.ownerTh].join(" ").toLowerCase()]);
  function showResults() {
    const t = q.value.trim().toLowerCase();
    if (!t) { results.hidden = true; return; }
    const hits = hay.filter(([, h]) => h.includes(t)).slice(0, 8).map(([a]) => a);
    results.innerHTML = hits.length ? hits.map((a, i) => `<li><button type="button" data-i="${ADDR.indexOf(a)}"><b>${esc(a.no)} ${esc(a.street)}</b><span>${esc(a.name)} · ${esc(a.city)}</span></button></li>`).join("") : `<li class="none">No address found.</li>`;
    results.hidden = false;
  }
  q.addEventListener("input", showResults);
  q.addEventListener("focus", showResults);
  results.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]"); if (!b) return;
    const a = ADDR[+b.dataset.i]; results.hidden = true; q.value = "";
    view.s = Math.max(sMin, Math.min(sMax, 3)); view.cx = a.x + 0.5; view.cz = a.z + 0.5; clampView(); render(); openPop(a);
    chips.forEach((c) => c.setAttribute("aria-pressed", false));
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".mapsearch")) results.hidden = true; });

  /* ---------- deep link: map.html#city=Hanyang ---------- */
  let hashTimer;
  function pushHash() { /* the address bar follows the view without adding history entries */
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => history.replaceState(null, "", `#x=${Math.round(view.cx)}&z=${Math.round(view.cz)}&s=${view.s.toFixed(2)}`), 300);
  }
  function readHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    const city = /^city=(.+)$/.exec(h); if (city) return goCity(city[1]);
    const m = /^x=(-?\d+)&z=(-?\d+)&s=([\d.]+)$/.exec(h);
    if (m) { view.cx = +m[1]; view.cz = +m[2]; view.s = Math.max(sMin, Math.min(sMax, +m[3])); clampView(); render(); }
  }

  new ResizeObserver(resize).observe(viewer);
  resize(); goWorld(); readHash();
})();
