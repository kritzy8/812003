/*
  webapp/parliament: the Thai House of Representatives app.
  Reads window.PARLIAMENT (data.js) and renders one snapshot at a time: a semicircular
  dot chart, the party table with changes, and the changelog. No build step.
*/

(() => {
  "use strict";

  const D = window.PARLIAMENT;
  if (!D) return;

  const $ = (sel) => document.querySelector(sel);
  const SVG_NS = "http://www.w3.org/2000/svg";

  const state = {
    index: D.snapshots.length - 1,
    order: "spectrum", // spectrum | seats
    basis: "election", // election | previous
  };
  let hoverId = null;
  let hoverClearTimer = 0;

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */

  const THAI_MONTHS = [
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
  ];
  const nf = new Intl.NumberFormat("th-TH");

  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));

  function fmtDate(iso) {
    if (!iso) return "—";
    const [y, m, d] = iso.split("-").map(Number);
    return `${d} ${THAI_MONTHS[m - 1]} ${y + 543}`;
  }
  function fmtYear(iso) {
    return iso ? Number(iso.slice(0, 4)) + 543 : "—";
  }
  function fmtPct(v) {
    if (v == null || Number.isNaN(v)) return "ไม่ทราบ";
    return `${v.toFixed(2)}%`;
  }
  function fmtDelta(v) {
    if (!v) return "–";
    const n = Math.abs(v);
    return `${v > 0 ? "+" : "−"}${nf.format(n)}`;
  }
  function fmtTurnout(v) {
    return v == null ? "ไม่ทราบ" : `${v.toFixed(2)}%`;
  }

  const COVERAGE = {
    full: { label: "ข้อมูลละเอียด", note: "ช่วงนี้มีข้อมูลองค์ประกอบสภาต่อเนื่องและเหตุการณ์ระหว่างวาระครบถ้วนตามเอกสารที่มี" },
    major: { label: "ข้อมูลหลัก", note: "ช่วงนี้มีผลเลือกตั้งครบและเหตุการณ์สำคัญระหว่างวาระ แต่ไม่ครบทุกการย้ายพรรค" },
    basic: { label: "ข้อมูลพื้นฐาน", note: "ช่วงนี้มีผลเลือกตั้งและเหตุการณ์ระดับชาติเป็นหลัก รายละเอียดระหว่างวาระไม่ครบ" },
  };

  const EVENT_TYPE = {
    government: "รัฐบาล",
    dissolution: "ยุบพรรค",
    formation: "ก่อตั้งพรรค",
    party: "ย้ายพรรค",
    end: "สิ้นสุดสภา",
    vacancy: "ที่นั่งว่าง",
    election: "เลือกตั้ง",
  };

  const SPECIAL = new Set(["ind", "other", "appointed", "vacant"]);
  const SPECIAL_NOTE = {
    ind: "ผู้สมัครที่ไม่สังกัดพรรคการเมือง",
    other: "พรรคขนาดเล็กที่ไม่แสดงแยกในกราฟ เพื่อให้อ่านง่าย",
    appointed: "สมาชิกสภาผู้แทนราษฎรประเภทแต่งตั้ง ซึ่งมีอยู่ในบางช่วงก่อน พ.ศ. 2501",
    vacant: "ที่นั่งที่ยังไม่มีผู้ดำรงตำแหน่งในวันที่ของสแนปช็อตนี้",
  };
  const SPECIAL_EN = {
    ind: "Independents",
    other: "Other parties",
    appointed: "Appointed members",
    vacant: "Vacant seats",
  };

  function party(id) {
    const p = D.parties[id];
    if (p) return p;
    return {
      th: id,
      en: id,
      color: "#757575",
      founded: null,
      dissolved: null,
      ideology: [],
      position: 0,
      wiki: null,
      note: "",
      special: true,
    };
  }
  const partyName = (id) => party(id).th;
  const partyColor = (id) => party(id).color;

  function seatsOf(snap) {
    const out = Object.keys(snap.seats)
      .filter((id) => snap.seats[id] > 0)
      .map((id) => ({ id, seats: snap.seats[id], ...party(id) }));
    if (snap.vacant > 0) {
      out.push({ id: "vacant", seats: snap.vacant, ...party("vacant") });
    }
    return out;
  }
  const totalOf = (snap) =>
    Object.values(snap.seats).reduce((a, b) => a + b, 0) + (snap.vacant || 0);
  const electedOf = (snap) =>
    Object.entries(snap.seats).reduce(
      (a, [id, n]) => a + (id === "appointed" ? 0 : n),
      0
    );
  const seatCount = (snap, id) =>
    id === "vacant" ? snap.vacant || 0 : snap.seats[id] || 0;

  function sortForTable(list) {
    const rank = { other: 0, appointed: 1, vacant: 2 };
    return [...list].sort((a, b) => {
      const sa = a.id in rank;
      const sb = b.id in rank;
      if (sa !== sb) return sa ? 1 : -1;
      if (sa && sb) return rank[a.id] - rank[b.id];
      return b.seats - a.seats || partyName(a.id).localeCompare(partyName(b.id), "th");
    });
  }

  function sortForChart(list) {
    const tail = ["other", "appointed", "vacant"];
    const regular = list.filter((x) => !tail.includes(x.id));
    const rest = tail
      .map((id) => list.find((x) => x.id === id))
      .filter(Boolean);
    regular.sort((a, b) => {
      if (state.order === "seats") {
        return b.seats - a.seats || party(a.id).position - party(b.id).position;
      }
      const pa = party(a.id).position;
      const pb = party(b.id).position;
      return pa - pb || b.seats - a.seats;
    });
    return [...regular, ...rest];
  }

  /* ------------------------------------------------------------------ */
  /* Snapshot navigation                                                 */
  /* ------------------------------------------------------------------ */

  const current = () => D.snapshots[state.index];

  function snapshotsForHouse(no) {
    return D.snapshots.filter((s) => s.house === no);
  }

  function buildHouseSelect() {
    const sel = $("#houseSel");
    const options = [];
    for (const h of D.houses) {
      options.push(
        `<option value="${h.no}">ชุดที่ ${h.no} · ${fmtYear(h.election)}</option>`
      );
    }
    const annulled = D.snapshots.filter((s) => s.house == null);
    if (annulled.length) {
      options.push(
        `<option value="none">ไม่มีการจัดตั้งสภา (${annulled
          .map((s) => fmtYear(s.date))
          .join(", ")})</option>`
      );
    }
    sel.innerHTML = options.join("");
  }

  function buildSnapSelect() {
    const sel = $("#snapSel");
    const groups = [];
    for (const h of D.houses) {
      const snaps = snapshotsForHouse(h.no);
      if (!snaps.length) continue;
      groups.push(
        `<optgroup label="ชุดที่ ${h.no} · ${fmtYear(h.election)}">${snaps
          .map(
            (s) =>
              `<option value="${esc(s.id)}">${fmtDate(s.date)} · ${esc(s.short)}</option>`
          )
          .join("")}</optgroup>`
      );
    }
    const none = D.snapshots.filter((s) => s.house == null);
    if (none.length) {
      groups.push(
        `<optgroup label="เลือกตั้งที่ถูกเพิกถอน">${none
          .map(
            (s) =>
              `<option value="${esc(s.id)}">${fmtDate(s.date)} · ${esc(s.short)}</option>`
          )
          .join("")}</optgroup>`
      );
    }
    sel.innerHTML = groups.join("");
  }

  function buildTicks() {
    const wrap = $("#ticks");
    const n = D.snapshots.length;
    const frag = [];
    const KEY_YEARS = [1933, 1946, 1957, 1969, 1988, 2001, 2011, 2026];
    const labelled = new Set();
    D.snapshots.forEach((s, i) => {
      const left = n <= 1 ? 0 : (i / (n - 1)) * 100;
      const isElection = s.type === "election";
      frag.push(
        `<span class="${isElection ? "elected" : ""}" style="left:${left.toFixed(
          3
        )}%"></span>`
      );
      if (!isElection) return;
      const y = Number(s.date.slice(0, 4));
      if (!KEY_YEARS.includes(y) || labelled.has(y)) return;
      labelled.add(y);
      const shift = i === 0 ? "none" : i === n - 1 ? "translateX(-100%)" : "translateX(-50%)";
      frag.push(
        `<b style="left:${left.toFixed(3)}%;transform:${shift}">${y + 543}</b>`
      );
    });
    wrap.innerHTML = frag.join("");
  }

  function syncNav() {
    const snap = current();
    const houseSel = $("#houseSel");
    houseSel.value = snap.house == null ? "none" : String(snap.house);
    $("#snapSel").value = snap.id;
    $("#snapRange").value = String(state.index);
    $("#snapDate").textContent = `${fmtDate(snap.date)} · ${snap.houseLabel}`;
    const cov = COVERAGE[snap.coverage] || COVERAGE.basic;
    const badge = $("#snapCoverage");
    badge.textContent = cov.label;
    badge.className = `mono ${snap.coverage}`;
  }

  function setIndex(i, updateHash = true) {
    if (i < 0) i = 0;
    if (i >= D.snapshots.length) i = D.snapshots.length - 1;
    state.index = i;
    const snap = current();
    if (updateHash) {
      try {
        history.replaceState(null, "", `#${snap.id}`);
      } catch (e) {
        /* file:// or blocked history */
      }
    }
    syncNav();
    renderChart();
    renderTable();
    renderLog();
  }

  /* ------------------------------------------------------------------ */
  /* Chart                                                               */
  /* ------------------------------------------------------------------ */

  const CHART = {
    w: 1000,
    h: 520,
    cx: 500,
    cy: 485,
    minOuter: 300,
    maxOuter: 440,
    ringGap: 23,
    seatGap: 24,
  };

  function rowCounts(n, radii) {
    const wsum = radii.reduce((a, b) => a + b, 0);
    const raw = radii.map((r) => (n * r) / wsum);
    const counts = raw.map(Math.floor);
    let rem = n - counts.reduce((a, b) => a + b, 0);
    const order = raw
      .map((v, i) => [v - Math.floor(v), i])
      .sort((a, b) => b[0] - a[0]);
    for (let k = 0; k < rem; k++) counts[order[k % order.length][1]]++;
    return counts;
  }

  /*
    The chart adapts to the size of the house. Dot size and the gaps stay roughly the
    same in every era; the radius and the number of rings shrink for the small early
    parliaments, so 156 seats look as solid as 500 instead of three far-apart arcs.
  */
  function chartLayout(n) {
    if (n <= 0) return { positions: [], radius: 4, outer: CHART.maxOuter, inner: CHART.minOuter };
    const rows = Math.max(5, Math.min(12, Math.round(n / 33)));
    const gap = CHART.ringGap;
    const needed = (n * CHART.seatGap) / Math.PI;
    const outer = Math.max(
      CHART.minOuter,
      Math.min(CHART.maxOuter, needed / rows + (gap * (rows - 1)) / 2)
    );
    const radii = Array.from({ length: rows }, (_, i) => outer - gap * i);
    const counts = rowCounts(n, radii);
    const positions = [];
    counts.forEach((count, ri) => {
      const r = radii[ri];
      for (let k = 0; k < count; k++) {
        const t = Math.PI - (Math.PI * (k + 0.5)) / count;
        positions.push({
          x: CHART.cx + r * Math.cos(t),
          y: CHART.cy - r * Math.sin(t),
          t,
          r,
        });
      }
    });
    positions.sort((a, b) => b.t - a.t || b.r - a.r);
    const sumR = radii.reduce((a, b) => a + b, 0);
    const spacing = (Math.PI * sumR) / n;
    const radius = Math.max(3.4, Math.min(8.5, spacing * 0.34));
    return { positions, radius, outer, inner: radii[rows - 1] };
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    return el;
  }

  /* polar helper: t is the same angle used to place the seats (pi = left, 0 = right) */
  function polar(r, t) {
    return [CHART.cx + r * Math.cos(t), CHART.cy - r * Math.sin(t)];
  }

  /* one annular sector per party, from tLeft (larger angle) to tRight (smaller) */
  function wedgePath(tLeft, tRight, rIn, rOut) {
    const [ox1, oy1] = polar(rOut, tLeft);
    const [ox2, oy2] = polar(rOut, tRight);
    const [ix2, iy2] = polar(rIn, tRight);
    const [ix1, iy1] = polar(rIn, tLeft);
    return (
      `M ${ox1.toFixed(2)} ${oy1.toFixed(2)} ` +
      `A ${rOut.toFixed(2)} ${rOut.toFixed(2)} 0 0 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)} ` +
      `L ${ix2.toFixed(2)} ${iy2.toFixed(2)} ` +
      `A ${rIn.toFixed(2)} ${rIn.toFixed(2)} 0 0 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)} Z`
    );
  }

  /* the text group inside the arch: total seats normally, the hovered party on hover */
  function centerMarkup(snap, hover) {
    const total = totalOf(snap);
    if (hover) {
      const n = seatCount(snap, hover);
      const pct = total ? ((n / total) * 100).toFixed(1) : "0.0";
      return `
        <div class="big" style="color:${esc(partyColor(hover))}">${nf.format(n)}</div>
        <div class="cap">ที่นั่งในสภา · ${esc(snap.houseLabel)}</div>
        <div class="cap">${pct}% ของสภา · ${nf.format(total)} ที่นั่ง</div>
        <div class="slot">
          <div class="hoverparty">
            <span class="swatch" style="color:${esc(partyColor(hover))}"></span>
            <span class="hname">${esc(partyName(hover))}</span>
          </div>
        </div>
      `;
    }
    const elected = electedOf(snap);
    const cap = [`ส.ส. ${nf.format(elected)}`];
    if (snap.vacant > 0) cap.push(`ว่าง ${nf.format(snap.vacant)}`);
    if (snap.seats.appointed > 0) cap.push(`แต่งตั้ง ${nf.format(snap.seats.appointed)}`);
    return `
      <div class="big">${nf.format(total)}</div>
      <div class="cap">ที่นั่งในสภา · ${esc(snap.houseLabel)}</div>
      <div class="cap">${esc(cap.join(" · "))}</div>
      <div class="slot">
        ${
          snap.pm
            ? `<div class="pm">นายกรัฐมนตรี<b>${esc(snap.pm)}</b></div>`
            : ""
        }
      </div>
    `;
  }

  function renderCenter(id) {
    const c = $("#center");
    c.classList.toggle("is-hover", !!id);
    c.innerHTML = centerMarkup(current(), id);
  }

  function setHover(id) {
    clearTimeout(hoverClearTimer);
    hoverClearTimer = 0;
    if (id === hoverId) return;
    hoverId = id;
    const isOn = (el) => id && el.dataset.party === id;
    $("#chart")
      .querySelectorAll(".seat")
      .forEach((dot) => dot.classList.toggle("dim", !!id && !isOn(dot)));
    document
      .querySelectorAll("#legend [data-party], #partyTable [data-party], #bar [data-party]")
      .forEach((el) => el.classList.toggle("dim", !!id && !isOn(el)));
    renderCenter(id);
  }

  /* keep the last hovered party briefly while the cursor crosses a gap or boundary */
  function scheduleHoverClear() {
    clearTimeout(hoverClearTimer);
    hoverClearTimer = window.setTimeout(() => {
      hoverClearTimer = 0;
      setHover(null);
    }, 110);
  }

  function renderChart() {
    const snap = current();
    const svg = $("#chart");
    const groups = sortForChart(seatsOf(snap));
    const total = totalOf(snap);
    const layout = chartLayout(total);
    const positions = layout.positions;
    const radius = layout.radius;
    setHover(null);

    svg.innerHTML = "";
    svg.setAttribute("viewBox", `0 0 ${CHART.w} ${CHART.h}`);

    /* faint guide arcs at the outer, middle and inner ring */
    for (const frac of [0, 0.5, 1]) {
      const r = layout.inner + (layout.outer - layout.inner) * frac;
      const arc = svgEl("path", {
        class: "arc",
        d: `M ${CHART.cx - r} ${CHART.cy} A ${r} ${r} 0 0 1 ${CHART.cx + r} ${CHART.cy}`,
      });
      svg.appendChild(arc);
    }

    /* one dot per seat, coloured by party, in chart order */
    const ids = [];
    const spans = [];
    for (const g of groups) {
      const start = ids.length;
      for (let i = 0; i < g.seats; i++) ids.push(g.id);
      spans.push({ group: g, start, end: ids.length });
    }

    /* transparent wedges behind the dots: the whole party arc is hoverable */
    if (spans.length) {
      const angles = spans.map(({ start, end }) => ({
        hi: positions[start] ? positions[start].t : Math.PI,
        lo: positions[end - 1] ? positions[end - 1].t : 0,
      }));
      /* cover the dots themselves and the gaps along the arc, but stay out of
         the empty middle where the centre readout sits */
      const pad = 1.5;
      const rIn = Math.max(1, layout.inner - radius - pad);
      const rOut = layout.outer + radius + pad;
      const wedges = svgEl("g", { class: "party-wedges", "aria-hidden": "true" });
      spans.forEach(({ group }, i) => {
        const left = i === 0 ? Math.PI : (angles[i - 1].lo + angles[i].hi) / 2;
        const right =
          i === spans.length - 1 ? 0 : (angles[i].lo + angles[i + 1].hi) / 2;
        if (!(left > right)) return;
        wedges.appendChild(
          svgEl("path", {
            class: "party-wedge",
            d: wedgePath(left, right, rIn, rOut),
            "data-party": group.id,
            fill: "transparent",
            "pointer-events": "all",
          })
        );
      });
      svg.appendChild(wedges);
    }

    const layer = svgEl("g", { class: "seat-layer" });
    for (let i = 0; i < positions.length && i < ids.length; i++) {
      const p = positions[i];
      const id = ids[i];
      const c = svgEl("circle", {
        class: "seat",
        cx: p.x.toFixed(2),
        cy: p.y.toFixed(2),
        r: radius.toFixed(2),
        fill: partyColor(id),
        "data-party": id,
        tabindex: "0",
        role: "button",
        "aria-label": `${partyName(id)} ${snap.seats[id] ?? snap.vacant ?? ""}`.trim(),
      });
      layer.appendChild(c);
    }
    svg.appendChild(layer);

    /* center readout (default state; hover swaps it via setHover) */
    $("#center").classList.remove("is-hover");
    $("#center").innerHTML = centerMarkup(snap, null);

    /* header + legend */
    $("#chartKicker").textContent = `${snap.houseLabel} · ${fmtDate(snap.date)}`;
    $("#chartTitle").textContent = snap.label;

    const legendParties = [...seatsOf(snap)]
      .filter((x) => !x.special && x.id !== "ind" && x.seats > 0)
      .sort((a, b) => b.seats - a.seats)
      .slice(0, 12);
    $("#legend").innerHTML = legendParties
      .map(
        (p) =>
          `<button type="button" data-party="${esc(p.id)}" style="color:${esc(
            p.color
          )}"><span class="swatch"></span><span class="lname" style="color:var(--muted)">${esc(
            p.th
          )}</span><span class="n">${nf.format(p.seats)}</span></button>`
      )
      .join("");

    /* coalition blocs, only for snapshots that document them */
    const blocs = $("#blocs");
    if (snap.blocs) {
      const count = (ids) =>
        ids.reduce((a, id) => a + (snap.seats[id] || 0), 0);
      const items = [
        { key: "gov", label: "รัฐบาล", color: "var(--accent)", n: count(snap.blocs.gov) },
        { key: "supply", label: "หนุนรัฐบาล", color: "var(--warn)", n: count(snap.blocs.supply) },
        { key: "opp", label: "ฝ่ายค้าน", color: "var(--pink)", n: count(snap.blocs.opp) },
      ].filter((x) => x.n > 0);
      blocs.innerHTML = items
        .map(
          (x) =>
            `<span class="bloc"><i style="background:${x.color}"></i>${x.label} <b>${nf.format(
              x.n
            )}</b></span>`
        )
        .join("");
    } else {
      blocs.innerHTML = "";
    }

    /* segmented bar under the chart */
    $("#bar").innerHTML = groups
      .map(
        (g) =>
          `<span data-party="${esc(g.id)}" style="flex-grow:${g.seats};background-color:${esc(
            partyColor(g.id)
          )}" title="${esc(g.th)} ${nf.format(g.seats)} ที่นั่ง"></span>`
      )
      .join("");

    /* footnote */
    const cov = COVERAGE[snap.coverage] || COVERAGE.basic;
    const notes = [];
    if (snap.note) notes.push(snap.note);
    notes.push(cov.note);
    if (snap.seats.appointed > 0) {
      notes.push(
        "ที่นั่งสีเทาเข้มคือสมาชิกประเภทแต่งตั้ง ไม่ได้มาจากการเลือกตั้งโดยตรง"
      );
    }
    if (snap.type === "annulled") {
      notes.push("ผลเลือกตั้งครั้งนี้ถูกเพิกถอน จึงไม่มีการจัดตั้งสภาจากผลการเลือกตั้งครั้งนี้");
    }
    $("#chartNote").textContent = notes.join(" ");
  }

  /* ------------------------------------------------------------------ */
  /* Party table                                                         */
  /* ------------------------------------------------------------------ */

  function baseForDelta(snap) {
    if (state.basis === "previous") {
      return state.index > 0 ? D.snapshots[state.index - 1] : null;
    }
    /* previous real election (skips annulled elections that produced no House) */
    for (let i = state.index - 1; i >= 0; i--) {
      const s = D.snapshots[i];
      if (s.type === "election" && s.house != null) return s;
    }
    return null;
  }

  function renderTable() {
    const snap = current();
    const list = sortForTable(seatsOf(snap));
    const base = baseForDelta(snap);
    const baseSeats = (id) =>
      !base
        ? 0
        : id === "vacant"
        ? base.vacant || 0
        : base.seats[id] || 0;
    const total = totalOf(snap) || 1;

    $("#deltaBasis").textContent = base
      ? state.basis === "previous"
        ? `เทียบกับ ${fmtDate(base.date)}`
        : `เทียบกับผลเลือกตั้ง ${fmtYear(base.date)}`
      : "ไม่มีฐานเปรียบเทียบ";

    const rows = list.map((p) => {
      const d = base ? p.seats - baseSeats(p.id) : 0;
      const cls = d > 0 ? "up" : d < 0 ? "dn" : "";
      const pct = ((p.seats / total) * 100).toFixed(1);
      const special = SPECIAL.has(p.id) || p.id === "ind";
      return `
        <button type="button" class="prow${special ? " special" : ""}" data-party="${esc(
        p.id
      )}" style="--c:${esc(p.color)}" title="${esc(p.th)} · ${pct}%">
          <span class="pbar"></span>
          <span class="pswatch"></span>
          <span class="pname">${esc(p.th)}${
        p.id === "appointed" || p.id === "vacant" || p.id === "other"
          ? "<small>ไม่ใช่พรรค</small>"
          : ""
      }</span>
          <span class="pseats">${nf.format(p.seats)}</span>
          <span class="pdelta ${cls}">${d === 0 ? "–" : fmtDelta(d)}</span>
        </button>`;
    });

    $("#partyTable").innerHTML = `
      <div class="prow head">
        <span></span><span></span><span>พรรค</span><span class="pseats">ที่นั่ง</span><span class="pdelta">เปลี่ยน</span>
      </div>
      ${rows.join("")}
    `;
  }

  /* ------------------------------------------------------------------ */
  /* Changelog                                                           */
  /* ------------------------------------------------------------------ */

  function eventsFor(snap) {
    if (snap.house == null) return [];
    const next = D.snapshots[state.index + 1];
    const end = next && next.house === snap.house ? next.date : null;
    return D.events
      .filter((e) => {
        if (e.house !== snap.house) return false;
        if (e.snapshot === snap.id) return true;
        if (!end) return e.date >= snap.date;
        return e.date >= snap.date && e.date < end;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  function sourceLinks(ids) {
    return (ids || [])
      .map((id) => D.meta.sources[id])
      .filter(Boolean)
      .map(
        (s) =>
          `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(
            s.title
          )}</a>`
      )
      .join("");
  }

  function deltaChips(delta) {
    return Object.entries(delta || {})
      .filter(([, v]) => v)
      .map(([id, v]) => {
        const c = partyColor(id);
        return `<span class="delta ${v > 0 ? "up" : "dn"}"><i style="color:${esc(
          c
        )}">●</i>${esc(partyName(id))} ${v > 0 ? "+" : "−"}${nf.format(
          Math.abs(v)
        )}</span>`;
      })
      .join("");
  }

  function renderLog() {
    const snap = current();
    const cov = COVERAGE[snap.coverage] || COVERAGE.basic;
    const facts = [];
    facts.push(`<time>${fmtDate(snap.date)}</time>`);
    facts.push(`<span class="ltag">${esc(snap.short)}</span>`);
    facts.push(`<span class="ltag">${esc(cov.label)}</span>`);
    if (snap.turnout != null) facts.push(`<span class="ltag">ผู้ออกเสียง ${fmtTurnout(snap.turnout)}</span>`);
    facts.push(`<span class="ltag">${nf.format(totalOf(snap))} ที่นั่ง</span>`);

    const head = `
      <div class="logitem hl">
        <div class="lhead">${facts.join("")}</div>
        <h4>${esc(snap.label)}</h4>
        <p>${esc(snap.system || "")}${
      snap.note ? ` — ${esc(snap.note)}` : ""
    }</p>
        <div class="lfoot">
          <span class="srcs">${sourceLinks(snap.sources)}</span>
        </div>
      </div>`;

    const evs = eventsFor(snap);
    const items = evs.map((e) => {
      const chips = deltaChips(e.delta);
      const conf =
        e.confidence === "partial"
          ? `<span class="ltag">ข้อมูลไม่ครบ</span>`
          : "";
      return `
        <div class="logitem">
          <div class="lhead">
            <time>${fmtDate(e.date)}</time>
            <span class="ltag">${esc(EVENT_TYPE[e.type] || e.type)}</span>
            ${conf}
          </div>
          <h4>${esc(e.title)}</h4>
          <p>${esc(e.detail)}</p>
          ${
            chips || (e.sources && e.sources.length)
              ? `<div class="lfoot">${chips}${sourceLinks(e.sources)}</div>`
              : ""
          }
        </div>`;
    });

    const none =
      snap.house == null
        ? `<div class="logitem"><p class="none">ไม่มีการจัดตั้งสภาจากผลเลือกตั้งครั้งนี้ จึงไม่มีเหตุการณ์ระหว่างวาระ</p></div>`
        : `<div class="logitem"><p class="none">${
            evs.length
              ? ""
              : "ไม่มีบันทึกเหตุการณ์ระหว่างวาระที่ยืนยันได้ในช่วงเวลานี้ — ดูระดับข้อมูลด้านบน"
          }</p></div>`;

    $("#log").innerHTML = head + items.join("") + (items.length ? "" : none);
  }

  /* ------------------------------------------------------------------ */
  /* Party dialog                                                        */
  /* ------------------------------------------------------------------ */

  function openParty(id) {
    const p = party(id);
    const snap = current();
    const now = D.snapshots[D.snapshots.length - 1];
    const seatsHere = id === "vacant" ? snap.vacant || 0 : snap.seats[id] || 0;
    const seatsNow = id === "vacant" ? now.vacant || 0 : now.seats[id] || 0;
    const totalHere = totalOf(snap) || 1;
    const totalNow = totalOf(now) || 1;

    $("#pSwatch").style.setProperty("--c", p.color);
    $("#pSwatch").style.backgroundColor = p.color;
    $("#pName").textContent = p.th || SPECIAL_EN[id] || id;
    $("#pEn").textContent = p.en || SPECIAL_EN[id] || "";

    const status = p.dissolved
      ? `<span style="color:var(--bad)">ยุบพรรคแล้ว ${fmtDate(p.dissolved)}</span>`
      : p.founded
      ? "ยังดำเนินอยู่"
      : "ไม่ทราบ";
    const isSpecial = SPECIAL.has(id);
    const meta = isSpecial
      ? [
          ["ประเภท", SPECIAL_NOTE[id] || "กลุ่มพิเศษ"],
          ["สีในกราฟ", `<span class="mono">${esc(p.color.toUpperCase())}</span>`],
        ]
      : [
          ["ก่อตั้ง", p.founded ? fmtDate(p.founded) : "ไม่ทราบ"],
          ["สถานะ", status],
          ["สีประจำพรรค", `<span class="mono">${esc(p.color.toUpperCase())}</span>`],
        ];
    $("#pMeta").innerHTML = meta
      .map(
        ([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`
      )
      .join("");

    const ide = isSpecial
      ? ""
      : p.ideology.length
      ? p.ideology.map((x) => `<span>${esc(x)}</span>`).join("")
      : `<span style="color:var(--faint)">ไม่มีข้อมูลอุดมการณ์</span>`;
    $("#pIdeology").innerHTML = ide;

    if (isSpecial) {
      $("#pSpectrum").innerHTML = "";
    } else {
      const left = ((Math.max(-1, Math.min(1, p.position)) + 1) / 2) * 100;
      $("#pSpectrum").innerHTML = `
        <div class="axis"><i style="left:${left.toFixed(1)}%"></i></div>
        <div class="ends"><span>ก้าวหน้า</span><span>กลาง</span><span>อนุรักษนิยม</span></div>
      `;
    }

    $("#pNow").innerHTML = SPECIAL.has(id)
      ? `<b>${nf.format(seatsHere)}</b> ที่นั่งในสแนปช็อตนี้ (${(
          (seatsHere / totalHere) *
          100
        ).toFixed(1)}%)`
      : `<b>${nf.format(seatsHere)}</b> ที่นั่งในสแนปช็อตนี้ (${(
          (seatsHere / totalHere) *
          100
        ).toFixed(1)}%)<br><b>${nf.format(seatsNow)}</b> ที่นั่งในสภาปัจจุบัน (${(
          (seatsNow / totalNow) *
          100
        ).toFixed(1)}%)`;

    const note = p.note || "";
    $("#pNote").textContent = note;

    $("#pLinks").innerHTML = p.wiki
      ? `<a href="${esc(p.wiki)}" target="_blank" rel="noopener"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>เปิดในวิกิพีเดีย</a>`
      : "";

    const dlg = $("#partyDlg");
    if (typeof dlg.showModal === "function") dlg.showModal();
    else dlg.setAttribute("open", "");
  }

  /* ------------------------------------------------------------------ */
  /* Wiring                                                              */
  /* ------------------------------------------------------------------ */

  function init() {
    buildHouseSelect();
    buildSnapSelect();
    buildTicks();

    const range = $("#snapRange");
    range.max = String(D.snapshots.length - 1);

    $("#prevSnap").addEventListener("click", () => setIndex(state.index - 1));
    $("#nextSnap").addEventListener("click", () => setIndex(state.index + 1));
    $("#btnNow").addEventListener("click", () =>
      setIndex(D.snapshots.length - 1)
    );
    range.addEventListener("input", () => setIndex(Number(range.value)));

    $("#houseSel").addEventListener("change", (e) => {
      const v = e.target.value;
      const no = v === "none" ? null : Number(v);
      const first = D.snapshots.findIndex((s) => s.house === no);
      if (first >= 0) setIndex(first);
    });
    $("#snapSel").addEventListener("change", (e) => {
      const i = D.snapshots.findIndex((s) => s.id === e.target.value);
      if (i >= 0) setIndex(i);
    });

    $("#orderSpectrum").addEventListener("click", () => {
      state.order = "spectrum";
      $("#orderSpectrum").classList.add("on");
      $("#orderSeats").classList.remove("on");
      renderChart();
    });
    $("#orderSeats").addEventListener("click", () => {
      state.order = "seats";
      $("#orderSeats").classList.add("on");
      $("#orderSpectrum").classList.remove("on");
      renderChart();
    });

    $("#deltaElection").addEventListener("click", () => {
      state.basis = "election";
      $("#deltaElection").classList.add("on");
      $("#deltaPrevious").classList.remove("on");
      renderTable();
    });
    $("#deltaPrevious").addEventListener("click", () => {
      state.basis = "previous";
      $("#deltaPrevious").classList.add("on");
      $("#deltaElection").classList.remove("on");
      renderTable();
    });

    /* click / keyboard on dots, legend and table rows */
    const chart = $("#chart");
    chart.addEventListener("click", (e) => {
      const t = e.target.closest("[data-party]");
      if (t) openParty(t.dataset.party);
    });
    chart.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const t = e.target.closest("[data-party]");
      if (!t) return;
      e.preventDefault();
      openParty(t.dataset.party);
    });

    $("#legend").addEventListener("click", (e) => {
      const t = e.target.closest("[data-party]");
      if (t) openParty(t.dataset.party);
    });
    $("#partyTable").addEventListener("click", (e) => {
      const t = e.target.closest("[data-party]");
      if (t) openParty(t.dataset.party);
    });

    /* hovering a dot, a party arc, legend entry, table row or bar segment focuses
       that party: the rest dims and the centre readout shows the party name and count */
    const hoverRoots = ["#chart", "#legend", "#partyTable", "#bar"];
    hoverRoots.forEach((sel) => {
      const root = $(sel);
      root.addEventListener("mouseover", (e) => {
        const t = e.target.closest("[data-party]");
        if (t && root.contains(t)) setHover(t.dataset.party);
      });
      root.addEventListener("mouseout", (e) => {
        const t = e.target.closest("[data-party]");
        if (!t) return;
        const next = e.relatedTarget;
        const nt = next && next.closest ? next.closest("[data-party]") : null;
        if (nt && nt.dataset.party === t.dataset.party) return;
        scheduleHoverClear();
      });
      root.addEventListener("mouseleave", () => scheduleHoverClear());
    });

    /* method section: every source we used */
    $("#sourceList").innerHTML = Object.values(D.meta.sources)
      .sort((a, b) => a.title.localeCompare(b.title))
      .map(
        (s) =>
          `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(
            s.title
          )}</a><br><span class="mono" style="color:var(--faint)">เข้าถึง ${fmtDate(
            s.accessed
          )}</span></li>`
      )
      .join("");

    /* deep links: #h25-2019-03-24 */
    const hash = decodeURIComponent(location.hash.replace(/^#/, ""));
    const hi = D.snapshots.findIndex((s) => s.id === hash);
    setIndex(hi >= 0 ? hi : D.snapshots.length - 1, false);

    /* footer: clean URL first, then the file itself (local previews have no rewrites) */
    const footer = $("#footer");
    if (footer && !footer.dataset.loaded) {
      footer.dataset.loaded = "1";
      fetch("/footer/footer")
        .then((r) =>
          r.ok
            ? r.text()
            : fetch("/footer/footer.html").then((x) => (x.ok ? x.text() : ""))
        )
        .then((html) => {
          if (html) footer.innerHTML = html;
        })
        .catch(() => {});
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
