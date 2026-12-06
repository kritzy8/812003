/*
  webapp/mc-curve (812003.xyz/mccurve): MC Curve & Circle.
  Circles, arcs and S-curves as Minecraft block grids, with a row-by-row build guide.
  The canvas takes its colors from the blueprint tokens and redraws when the theme changes.
*/
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let mode = 'circle', last = null;

  /* ---------- input helpers ---------- */
  function num(id, label, {min = -Infinity, max = Infinity, int = false} = {}) {
    const raw = $(id).value.trim(), v = Number(raw);
    if (raw === '' || !isFinite(v)) throw `Please enter a number for "${label}".`;
    if (int && !Number.isInteger(v)) throw `"${label}" must be a whole number.`;
    if (v < min || v > max) throw `"${label}" must be between ${min} and ${max}.`;
    return v;
  }
  function getDiameter() {
    const t = $('sizeType').value;
    const v = num('size', t === 'd' ? 'Diameter' : 'Radius', {min: 1, max: 300});
    let D;
    if (t === 'd') {
      if (!Number.isInteger(v)) throw 'Diameter must be a whole number.';
      D = v;
    } else {
      if (!Number.isInteger(v * 2)) throw 'Radius must be a whole number or end in .5.';
      D = $('radCenter').checked ? v * 2 + 1 : v * 2;
      if (!Number.isInteger(D)) throw 'When counting from the center block, the radius must be a whole number.';
    }
    if (D < 1 || D > 300) throw 'Diameter must be between 1 and 300 blocks.';
    return D;
  }

  /* ---------- core: region -> outline layers ---------- */
  // region(i,j) -> bool  (is the block inside the shape?)
  // Peel the shape layer by layer: thin = check 4 neighbours, thick = check 8 neighbours.
  function stroke(W, H, region, nb8, width) {
    const pad = width + 2, PW = W + 2 * pad, PH = H + 2 * pad;
    const cur = new Uint8Array(PW * PH), res = new Uint8Array(PW * PH);
    for (let y = 0; y < PH; y++)
      for (let x = 0; x < PW; x++) cur[y * PW + x] = region(x - pad, y - pad) ? 1 : 0;
    const dirs = nb8
      ? [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]
      : [[1,0],[-1,0],[0,1],[0,-1]];
    for (let k = 0; k < width; k++) {
      const layer = [];
      for (let y = 0; y < PH; y++)
        for (let x = 0; x < PW; x++) {
          if (!cur[y * PW + x]) continue;
          for (const [dx, dy] of dirs) {
            const nx = Math.min(PW - 1, Math.max(0, x + dx));
            const ny = Math.min(PH - 1, Math.max(0, y + dy));
            if (!cur[ny * PW + nx]) { layer.push(y * PW + x); break; }
          }
        }
      if (!layer.length) break;
      for (const idx of layer) { cur[idx] = 0; res[idx] = 1; }
    }
    return {res, PW, PH, pad};
  }
  function collect(st, keep) {
    const out = [];
    for (let y = 0; y < st.PH; y++)
      for (let x = 0; x < st.PW; x++)
        if (st.res[y * st.PW + x]) {
          const X = x - st.pad, Y = y - st.pad;
          if (!keep || keep(X, Y)) out.push([X, Y]);
        }
    return out;
  }
  function makeGrid(main, ghost, center) {
    const all = ghost ? main.concat(ghost) : main;
    if (!all.length) throw 'There are no blocks to display.';
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of all) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, data = new Uint8Array(w * h);
    if (ghost) for (const [x, y] of ghost) data[(y - y0) * w + (x - x0)] = 2;
    for (const [x, y] of main) data[(y - y0) * w + (x - x0)] = 1;
    return {w, h, data, count: main.length, center: center ? {x: center.x - x0, y: center.y - y0} : null};
  }
  const stacks = n => `${n.toLocaleString()} (${Math.floor(n / 64)} stacks + ${n % 64})`;

  /* ---------- calculators ---------- */
  function circleRegion(D) {
    const R = D / 2;
    return (i, j) => { const dx = i + .5 - R, dy = j + .5 - R; return dx * dx + dy * dy <= R * R + 1e-9; };
  }

  function calcCircle(nb8, width) {
    const D = getDiameter(), R = D / 2, region = circleRegion(D);
    const st = stroke(D, D, region, nb8, width);
    const cells = collect(st, (x, y) => x >= 0 && y >= 0 && x < D && y < D);
    const grid = makeGrid(cells, null, {x: R, y: R});
    let disc = 0;
    for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) if (region(x, y)) disc++;
    return {
      grid, symmetric: true, file: `circle-D${D}-${nb8 ? 'thick' : 'thin'}`,
      stats: [
        ['Diameter', D + ' blocks'], ['Radius', R + ' blocks'],
        ['Outline blocks', stacks(cells.length)], ['Filled disc', stacks(disc)],
        ['Frame size', `${grid.w} × ${grid.h}`],
        ['Center', D % 2 ? 'Single center block' : 'Shared corner of a 2×2 group']
      ],
      note: 'The circle is symmetric, so only the top half is listed. Mirror it for the bottom half (the middle row of an odd diameter is used once).'
    };
  }

  function calcArc(nb8, width) {
    const D = getDiameter(), R = D / 2, region = circleRegion(D);
    const start = num('start', 'Start angle', {min: 0, max: 359.99});
    const sweep = num('sweep', 'Sweep angle', {min: 1, max: 360});
    const st = stroke(D, D, region, nb8, width);
    const full = collect(st, (x, y) => x >= 0 && y >= 0 && x < D && y < D);
    const inArc = (x, y) => {
      const dx = x + .5 - R, dy = y + .5 - R;
      let a = Math.atan2(dx, -dy) * 180 / Math.PI; if (a < 0) a += 360;
      const t = (((a - start) % 360) + 360 + 1e-7) % 360;
      return t <= sweep + 2e-7;
    };
    const main = full.filter(([x, y]) => inArc(x, y));
    if (!main.length) throw 'There are no blocks in this angle range.';
    const grid = makeGrid(main, $('ghost').checked ? full : null, {x: R, y: R});
    return {
      grid, symmetric: false, file: `arc-D${D}-${start}-${sweep}`,
      stats: [
        ['Circle radius', R + ' blocks'], ['Angle range', `${start}° → ${(start + sweep) % 360}° (${sweep}°)`],
        ['Blocks', stacks(main.length)], ['Approx. arc length', (R * sweep * Math.PI / 180).toFixed(1) + ' blocks'],
        ['Frame size', `${grid.w} × ${grid.h}`]
      ],
      note: 'Skip counts start from the left edge of the displayed frame (with the faint full circle enabled, the frame is the full circle size).'
    };
  }

  function calcSCurve(nb8, width) {
    const spec = $('spec').value;
    const S = num('S', 'Offset (S)', {min: 1, max: 200, int: true});
    const a = num('leadIn', 'Straight before curve', {min: 0, max: 300, int: true});
    const b = num('leadOut', 'Straight after curve', {min: 0, max: 300, int: true});
    let L, R, theta;
    if (spec === 'ls') {
      L = num('L', 'Forward distance (L)', {min: 1, max: 300, int: true});
      if (S > L) throw 'Offset (S) must not exceed forward distance (L). For a larger shift, increase L.';
      R = (L * L + S * S) / (4 * S);
      theta = 2 * Math.atan(S / L);
    } else {
      R = num('R', 'Curve radius (R)', {min: 1, max: 5000});
      if (S > 2 * R) throw 'Offset (S) must not exceed twice the radius (R).';
      theta = Math.acos(1 - S / (2 * R));
      L = 2 * R * Math.sin(theta);
    }
    // g(s): sideways offset at distance s along the path (two symmetric arcs)
    const g = s => {
      if (s <= 0) return 0;
      if (s >= L) return S;
      if (s <= L / 2) return R - Math.sqrt(Math.max(0, R * R - s * s));
      const t = L - s;
      return S - (R - Math.sqrt(Math.max(0, R * R - t * t)));
    };
    const rows = a + Math.ceil(L - 1e-9) + b;
    if (rows > 800) throw 'The path is too long (maximum 800 blocks).';
    // Take the area left of the path, then peel off its right edge to get the path itself
    const region = (i, j) => (i + .5) < g(j + .5 - a) + 1 - 1e-9;
    const st = stroke(Math.ceil(S) + 1, rows, region, nb8, width);
    let cells = collect(st, (x, y) => y >= 0 && y < rows);
    const dir = $('dir').value;
    if (dir === 'vl') cells = cells.map(([x, y]) => [-x, y]);
    else if (dir === 'hd') cells = cells.map(([x, y]) => [y, x]);
    else if (dir === 'hu') cells = cells.map(([x, y]) => [y, -x]);
    const grid = makeGrid(cells, null, null);
    return {
      grid, symmetric: false, file: `scurve-L${Math.round(L)}-S${S}`,
      stats: [
        ['Radius of each arc', R.toFixed(1) + ' blocks'], ['Angle of each arc', (theta * 180 / Math.PI).toFixed(1) + '°'],
        ['Forward distance (L)', L.toFixed(1)], ['Offset (S)', S + ' blocks'],
        ['Blocks', stacks(cells.length)], ['Frame size', `${grid.w} × ${grid.h}`]
      ],
      note: 'An S-curve is two arcs of equal radius bending in opposite directions, so the start and end lines stay parallel. Rows are counted from the top of the grid.'
    };
  }

  /* ---------- rendering ---------- */
  // Colors come from the page tokens (css/pages/mc-curve.css), so both themes work.
  function palette() {
    const cs = getComputedStyle(document.body), v = n => cs.getPropertyValue(n).trim();
    return {
      bg: v('--bg'), block: v('--accent'), edge: v('--mc-edge'), ghost: v('--mc-ghost'),
      grid: v('--mc-grid'), label: v('--faint'), center: v('--mc-center'), hi: v('--hover'), mark: v('--txt')
    };
  }

  function render(r) {
    last = r;
    const g = r.grid, wrap = $('wrap'), M = 28, P = palette();
    let cs;
    if ($('auto').checked) {
      const avail = Math.max(200, wrap.clientWidth - M - 6);
      cs = Math.max(4, Math.min(32, Math.floor(avail / g.w)));
      $('cs').value = cs;
    } else cs = +$('cs').value;
    $('csv').textContent = cs + 'px';

    const cv = $('cv'), ov = $('ov'), W = g.w * cs + M, H = g.h * cs + M;
    cv.width = ov.width = W; cv.height = ov.height = H;
    const c = cv.getContext('2d');
    c.fillStyle = P.bg; c.fillRect(0, 0, W, H);

    for (let y = 0; y < g.h; y++)
      for (let x = 0; x < g.w; x++) {
        const v = g.data[y * g.w + x]; if (!v) continue;
        c.fillStyle = v === 1 ? P.block : P.ghost;
        c.fillRect(M + x * cs, M + y * cs, cs, cs);
        if (v === 1 && cs >= 7) {
          c.strokeStyle = P.edge; c.lineWidth = 1;
          c.strokeRect(M + x * cs + .5, M + y * cs + .5, cs - 1, cs - 1);
        }
      }
    if (cs >= 8) {
      c.strokeStyle = P.grid; c.lineWidth = 1; c.beginPath();
      for (let x = 0; x <= g.w; x++) { c.moveTo(M + x * cs + .5, M); c.lineTo(M + x * cs + .5, H); }
      for (let y = 0; y <= g.h; y++) { c.moveTo(M, M + y * cs + .5); c.lineTo(W, M + y * cs + .5); }
      c.stroke();
    }
    // labels
    const step = cs >= 24 ? 1 : cs >= 12 ? 5 : 10;
    c.fillStyle = P.label; c.font = `${Math.min(11, Math.max(8, cs))}px "JetBrains Mono", monospace`;
    c.textAlign = 'center';
    for (let n = 1; n <= g.w; n++) if (n === 1 || n % step === 0) c.fillText(n, M + (n - 1) * cs + cs / 2, M - 9);
    c.textAlign = 'right';
    for (let n = 1; n <= g.h; n++) if (n === 1 || n % step === 0) c.fillText(n, M - 5, M + (n - 1) * cs + cs / 2 + 4);
    // center cross
    if (g.center) {
      c.save(); c.strokeStyle = P.center; c.setLineDash([5, 4]); c.beginPath();
      const cx = M + g.center.x * cs, cy = M + g.center.y * cs;
      if (cx >= M && cx <= W) { c.moveTo(cx, M); c.lineTo(cx, H); }
      if (cy >= M && cy <= H) { c.moveTo(M, cy); c.lineTo(W, cy); }
      c.stroke(); c.restore();
    }

    $('stats').innerHTML = r.stats.map(([k, v]) => `<div class="stat"><span class="mono">${k}</span><b>${v}</b></div>`).join('');
    renderGuide(r);
  }

  function renderGuide(r) {
    const g = r.grid, rows = r.symmetric ? Math.ceil(g.h / 2) : g.h;
    let html = '';
    for (let y = 0; y < rows; y++) {
      let x = 0, cursor = 0, total = 0; const parts = [];
      while (x < g.w) {
        while (x < g.w && g.data[y * g.w + x] !== 1) x++;
        const s = x;
        while (x < g.w && g.data[y * g.w + x] === 1) x++;
        if (x > s) {
          if (s - cursor > 0) parts.push(`skip ${s - cursor}`);
          parts.push(`<b>place ${x - s}</b>`);
          cursor = x; total += x - s;
        }
      }
      html += `<tr><td class="n">${y + 1}</td><td>${parts.join(' → ') || '(empty)'}</td><td class="n">${total}</td></tr>`;
    }
    $('guide').innerHTML = html;
    $('guideNote').textContent = r.note || '';
  }

  /* ---------- hover ---------- */
  $('cv').addEventListener('mousemove', e => {
    if (!last) return;
    const cv = $('cv'), rect = cv.getBoundingClientRect(), g = last.grid, M = 28, P = palette();
    const sx = cv.width / rect.width, sy = cv.height / rect.height;
    const cs = +$('cs').value;
    const col = Math.floor(((e.clientX - rect.left) * sx - M) / cs);
    const row = Math.floor(((e.clientY - rect.top) * sy - M) / cs);
    const ov = $('ov'), o = ov.getContext('2d'); o.clearRect(0, 0, ov.width, ov.height);
    if (col < 0 || row < 0 || col >= g.w || row >= g.h) { $('status').textContent = ' '; return; }
    o.fillStyle = P.hi;
    o.fillRect(M, M + row * cs, g.w * cs, cs); o.fillRect(M + col * cs, M, cs, g.h * cs);
    o.strokeStyle = P.mark; o.lineWidth = 2; o.strokeRect(M + col * cs + 1, M + row * cs + 1, cs - 2, cs - 2);
    let t = `Column ${col + 1}, Row ${row + 1}`;
    if (g.center) {
      const dx = col + .5 - g.center.x, dz = row + .5 - g.center.y;
      t += `  |  From center: X ${dx > 0 ? '+' : ''}${dx}, Z ${dz > 0 ? '+' : ''}${dz}`;
    }
    const v = g.data[row * g.w + col];
    $('status').textContent = t + (v === 1 ? '  |  ■ place block' : '');
  });
  $('cv').addEventListener('mouseleave', () => {
    const ov = $('ov'); ov.getContext('2d').clearRect(0, 0, ov.width, ov.height);
  });

  /* ---------- update / UI wiring ---------- */
  function update() {
    try {
      $('error').classList.add('hide');
      const nb8 = document.querySelector('input[name=type]:checked').value === 'thick';
      const width = num('width', 'Line thickness', {min: 1, max: 20, int: true});
      const r = mode === 'circle' ? calcCircle(nb8, width)
              : mode === 'arc' ? calcArc(nb8, width) : calcSCurve(nb8, width);
      render(r);
    } catch (e) {
      const msg = typeof e === 'string' ? e : 'Error: ' + e.message;
      if (typeof e !== 'string') console.error(e);
      $('error').textContent = msg; $('error').classList.remove('hide');
    }
  }
  function vis() {
    const spec = $('spec').value, st = $('sizeType').value;
    document.querySelectorAll('[data-modes]').forEach(el => {
      let show = el.dataset.modes.split(' ').includes(mode);
      if (show && el.dataset.spec) show = el.dataset.spec === spec;
      if (show && el.dataset.size) show = el.dataset.size === st;
      el.classList.toggle('hide', !show);
    });
    $('size').step = st === 'r' ? '0.5' : '1';
  }
  function setMode(m) {
    mode = m;
    document.querySelectorAll('.seg [data-mode]').forEach(t => t.setAttribute('aria-selected', t.dataset.mode === m));
    vis(); update();
  }
  document.querySelectorAll('.seg [data-mode]').forEach(t => t.addEventListener('click', () => setMode(t.dataset.mode)));
  document.querySelectorAll('[data-arc]').forEach(b => b.addEventListener('click', () => {
    const [s, w] = b.dataset.arc.split(',');
    $('start').value = s; $('sweep').value = w; update();
  }));
  document.querySelectorAll('.app input, .app select').forEach(el => {
    el.addEventListener('input', () => { vis(); if (el.id === 'cs') $('auto').checked = false; update(); });
    el.addEventListener('change', () => { vis(); update(); });
  });
  window.addEventListener('resize', () => { if (last && $('auto').checked) render(last); });
  // Redraw the canvas when the theme button flips body.light-theme (after the 300ms fade).
  new MutationObserver(() => { if (last) setTimeout(() => render(last), 350); })
    .observe(document.body, {attributes: true, attributeFilter: ['class']});

  $('png').addEventListener('click', () => {
    if (!last) return;
    $('cv').toBlob(b => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = last.file + '.png'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });
  $('copy').addEventListener('click', async () => {
    if (!last) return;
    const g = last.grid; let s = '';
    for (let y = 0; y < g.h; y++) {
      for (let x = 0; x < g.w; x++) s += g.data[y * g.w + x] === 1 ? '■' : '·';
      s += '\n';
    }
    const lbl = $('copy').querySelector('span');
    try { await navigator.clipboard.writeText(s); lbl.textContent = 'Copied'; }
    catch { lbl.textContent = 'Copy failed'; }
    setTimeout(() => (lbl.textContent = 'Copy as text'), 1400);
  });

  vis(); update();
})();
