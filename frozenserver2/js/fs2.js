/* Frozen Server 2 - shared script.
   Injects the official strip, sticky navigation, breadcrumbs, and footer,
   and renders the news list. */
(function () {
  const GS = "https://sites.google.com/view/frozenserver2/";
  const NAV = [
    { id: "home", label: "Home", icon: "house", href: "index.html" },
    { id: "news", label: "News", icon: "newspaper", href: "news.html" },
    { id: "gov", label: "Government", icon: "landmark", href: "government.html", children: [
      { label: "Announcements", icon: "bullhorn", href: "announcements.html" },
      { label: "Elections", icon: "check-to-slot", href: "elections.html" },
      { label: "Laws", icon: "gavel", href: "laws.html" },
      { label: "Addresses", icon: "location-dot", href: "addresses.html" },
    ] },
    { id: "map", label: "Map", icon: "map", href: "map.html" },
    { id: "wiki", label: "Wiki", icon: "book-open", href: GS + "wiki", ext: true },
  ];
  const ic = (n, c = "") => `<i class="fa-solid fa-${n} ${c}" aria-hidden="true"></i>`;
  const EXT = ic("arrow-up-right-from-square", "ext-i");
  const page = document.body.dataset.page;
  /* The world's name is never split across lines. "Frozen Server 2" stays together and
     wraps as one unit. Large titles may still break as "Frozen" / "Server 2". */
  const NB = " ";
  const NAME = /Frozen[  ]Server[  ]2/g;
  const glue = (s) => String(s).replace(NAME, `Frozen${NB}Server${NB}2`);
  const esc = (s) => glue(String(s)).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmt = (iso) => { const [y, m, d] = iso.split("-"); return `${MONTHS[+m - 1]} ${+d}, ${y}`; };
  /* FS2 dates are stored as DD.MM.YYYY and shown the way the recaps write them: "Jun 15, 5" */
  const fmtFs = (s) => { const m = /^(\d{1,2})\.(\d{1,2})\.(\d{1,4})$/.exec(String(s).trim()); return m ? `${MONTHS[+m[2] - 1]} ${+m[1]}, ${+m[3]}` : s; };
  const news = window.FS2_NEWS || [];
  const tags = window.FS2_TAGS || {};
  const TAG_ICON = { version: "code-branch", law: "scale-balanced", world: "earth-asia", gov: "landmark", court: "gavel", build: "cube" };

  /* ---------- chrome ---------- */
  const top = document.getElementById("top");
  if (top) {
    top.innerHTML = `
      <div class="gov-strip"><div class="wrap">
        <span>${ic("flag")}An official website of the <b>Federal Government of Frozen Server 2</b></span>
        <span>Run by players, for players</span>
      </div></div>
      <div class="masthead"><div class="wrap">
        <a class="brand" href="index.html">
          <span class="seal"><img src="img/dept/fed.png" alt="Symbol of the Federal Government of Frozen Server 2"></span>
          <span><strong>Frozen Server 2</strong><small>Federal Government · รัฐบาลกลางแห่ง Frozen Server 2</small></span>
        </a>
        <button class="theme" type="button" id="theme" aria-label="Switch theme"></button>
      </div></div>
      <div class="navbar"><div class="wrap bar">
        <nav class="nav" aria-label="Main">${NAV.map((n) => {
          const link = `<a href="${n.href}"${n.id === page ? ' aria-current="page"' : ""}${n.ext ? ' target="_blank" rel="noopener"' : ""}>${ic(n.icon)}${n.label}${n.ext ? EXT : ""}</a>`;
          if (!n.children) return link;
          return `<div class="nav-dd">${link}<button type="button" class="dd-btn" aria-expanded="false" aria-haspopup="true" aria-label="${n.label} menu">${ic("chevron-down")}</button>
            <ul class="dd-menu" hidden>${n.children.map((c) => `<li><a href="${c.href}"${c.ext ? ' target="_blank" rel="noopener"' : ""}>${ic(c.icon)}${c.label}${c.ext ? EXT : ""}</a></li>`).join("")}</ul></div>`;
        }).join("")}</nav>
        <div class="bar-cta"><a class="btn sm primary" href="news.html">Latest news</a></div>
      </div></div>`;

    /* theme toggle: light by default, dark only when chosen */
    const root = document.documentElement;
    const btn = document.getElementById("theme");
    const current = () => root.dataset.theme || "light";
    const paint = () => {
      const t = current();
      btn.innerHTML = ic(t === "dark" ? "sun" : "moon");
      btn.setAttribute("aria-label", t === "dark" ? "Switch to light theme" : "Switch to dark theme");
    };
    btn.addEventListener("click", () => {
      const next = current() === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      try { localStorage.setItem("fs2-theme", next); } catch (e) {}
      paint();
    });
    paint();

    /* dropdown menus in the navbar: hover or tap the arrow; Escape or a click elsewhere closes them */
    const canHover = matchMedia("(hover: hover)").matches;
    top.querySelectorAll(".nav-dd").forEach((dd) => {
      const btn = dd.querySelector(".dd-btn"), menu = dd.querySelector(".dd-menu");
      let timer;
      const place = () => { const r = dd.getBoundingClientRect(); menu.style.top = r.bottom + "px"; menu.style.left = Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + "px"; };
      const open = () => { clearTimeout(timer); menu.hidden = false; btn.setAttribute("aria-expanded", "true"); place(); };
      const close = () => { clearTimeout(timer); menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };
      btn.addEventListener("click", () => (menu.hidden ? open() : close()));
      if (canHover) {
        dd.addEventListener("mouseenter", open);
        dd.addEventListener("mouseleave", () => { timer = setTimeout(close, 160); });
      }
      dd.addEventListener("keydown", (e) => { if (e.key === "Escape") { close(); btn.focus(); } });
      document.addEventListener("click", (e) => { if (!dd.contains(e.target)) close(); });
      addEventListener("scroll", close, { passive: true });
      addEventListener("resize", close);
    });

    /* the news filter bar sticks right under the navbar, whatever height the navbar has */
    const navbar = top.querySelector(".navbar");
    const setNavHeight = () => root.style.setProperty("--nav-h", navbar.offsetHeight + "px");
    setNavHeight();
    addEventListener("resize", setNavHeight);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(setNavHeight);
  }

  const crumbs = document.getElementById("crumbs");
  if (crumbs) {
    crumbs.innerHTML = `<nav class="wrap" aria-label="Breadcrumb"><ol>
      <li><a href="index.html">Home</a></li>${crumbs.dataset.parent ? `<li><a href="${crumbs.dataset.parent}">${esc(crumbs.dataset.parentLabel || "")}</a></li>` : ""}<li aria-current="page">${esc(crumbs.dataset.here)}</li></ol></nav>`;
    crumbs.className = "crumbs";
  }

  const upd = document.getElementById("updated");
  if (upd && news.length) upd.innerHTML = `${ic("clock")}Latest entry: ${fmt(news[0].d)}`;

  const foot = document.getElementById("foot");
  if (foot) {
    const L = (label, href, ext) => `<a href="${href}"${ext ? ' target="_blank" rel="noopener"' : ""}>${label}${ext ? EXT : ""}</a>`;
    foot.innerHTML = `<div class="wrap">
      <div class="foot-grid">
        <div class="foot-id"><span class="seal"><img src="img/dept/fed.png" alt=""></span><div><strong>Frozen Server 2</strong><strong>Federal Government</strong></div></div>
        <div class="foot-col"><h4>Government</h4>
          ${L("Overview", "government.html")}${L("Announcements", "announcements.html")}${L("Laws", "laws.html")}${L("Elections", "elections.html")}</div>
        <div class="foot-col"><h4>Services</h4>
          ${L("Addresses", "addresses.html")}${L("World map", "map.html")}${L("Wiki", GS + "wiki", 1)}</div>
        <div class="foot-col"><h4>This site</h4>
          ${L("Home", "index.html")}${L("News", "news.html")}</div>
      </div>
      <div class="foot-base">Copyright © 2017-${new Date().getFullYear()} Frozen Server 2, under the license to Triangle. All rights reserved.<br>
        BLACKPINK House. 8 BLACKPINK Street, BLACKPINK City, Republic of BLACKPINK.<br>
        Resources: <a href="https://fontawesome.com/" target="_blank" rel="noopener">Font Awesome</a>,
        <a href="https://fonts.google.com/" target="_blank" rel="noopener">Google Fonts</a>,
        <a href="https://apple.com/" target="_blank" rel="noopener">Apple</a>.</div>
    </div>`;
  }

  /* department strip: duplicate the logos once so the scroll loops seamlessly */
  const strip = document.querySelector(".marquee ul");
  if (strip) {
    [...strip.children].forEach((li) => {
      const copy = li.cloneNode(true);
      copy.setAttribute("aria-hidden", "true");
      strip.appendChild(copy);
    });
  }

  const ttt = document.createElement("a");
  ttt.href = "#"; ttt.className = "ttt"; ttt.setAttribute("aria-label", "Back to top"); ttt.innerHTML = ic("arrow-up");
  document.body.appendChild(ttt);
  addEventListener("scroll", () => ttt.classList.toggle("show", scrollY > 600), { passive: true });

  /* ---------- entries ---------- */
  const entryHTML = (n) => `
    <li class="entry" data-tag="${n.tag}">
      <div class="entry-meta">
        <span class="tag" data-tag="${n.tag}">${(tags[n.tag] || { label: n.tag }).label}</span>
        <b>${fmt(n.d)}</b>${n.fs2 ? `<span class="fs">FS2 ${esc(fmtFs(n.fs2))}</span>` : ""}
      </div>
      <div class="entry-body">
        <h3>${n.url ? `<a href="${n.url}" target="_blank" rel="noopener">${esc(n.th)}</a>` : esc(n.th)}</h3>
        <p class="en">${esc(n.en)}</p>
        ${n.x ? `<p class="x">${esc(n.x)}</p>` : ""}
        ${n.url ? `<a class="read" href="${n.url}" target="_blank" rel="noopener">Read full article${EXT}</a>` : ""}
      </div>
    </li>`;

  /* shared with the post composer so its preview matches the real list exactly */
  /* a city's flag, from img/flag/<city-name>.webp (a city with no flag file simply shows none) */
  const flag = (city) => `<img class="flag" src="img/flag/${String(city).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.webp" alt="" width="24" height="16" loading="lazy" onerror="this.remove()">`;
  document.querySelectorAll('.cities a[href*="#city="]').forEach((a) => a.insertAdjacentHTML("afterbegin", flag(decodeURIComponent(a.getAttribute("href").split("#city=")[1]))));

  window.FS2 = { entryHTML, fmt, fmtFs, MONTHS, tags, esc, ic, EXT, flag };

  const latest = document.getElementById("latest");
  if (latest) latest.innerHTML = news.slice(0, 5).map(entryHTML).join("");

  /* news page: one year at a time, as compact rows that open for the details */
  const rowHTML = (n) => {
    const id = "r" + news.indexOf(n);
    return `
    <li class="row" data-tag="${n.tag}">
      <button type="button" class="row-btn" aria-expanded="false" aria-controls="${id}">
        <span class="r-date">${fmt(n.d)}</span>
        <span class="tag" data-tag="${n.tag}">${(tags[n.tag] || { label: n.tag }).label}</span>
        <span class="r-title" lang="th">${esc(n.th)}</span>
        ${ic("chevron-down", "r-chev")}
      </button>
      <div class="row-body" id="${id}" hidden>
        <h3 lang="en">${n.url ? `<a href="${n.url}" target="_blank" rel="noopener">${esc(n.en)}</a>` : esc(n.en)}</h3>
        ${n.x ? `<p class="x">${esc(n.x)}</p>` : ""}
        ${n.fs2 || n.url ? `<p class="row-meta">${n.fs2 ? `<span>FS2 ${esc(fmtFs(n.fs2))}</span>` : ""}${n.url ? `<a class="read" href="${n.url}" target="_blank" rel="noopener">Read full article${EXT}</a>` : ""}</p>` : ""}
      </div>
    </li>`;
  };

  const list = document.getElementById("years");
  if (list) {
    const filters = document.getElementById("filters");
    const yearTabs = document.getElementById("yeartabs");
    const search = document.getElementById("q");
    const empty = document.getElementById("empty");
    const count = document.getElementById("count");
    const allYears = [...new Set(news.map((n) => n.d.slice(0, 4)))].sort().reverse();
    let tag = "all";
    let year = allYears[0] || "all";   // opens on the newest year

    const counts = { all: news.length };
    news.forEach((n) => (counts[n.tag] = (counts[n.tag] || 0) + 1));
    filters.innerHTML = [["all", "All"], ...Object.entries(tags).map(([k, v]) => [k, v.label])]
      .map(([k, l]) => `<button type="button" data-tag="${k}" aria-pressed="${k === "all"}">${TAG_ICON[k] ? ic(TAG_ICON[k]) : ""}${l}<sup>${counts[k] || 0}</sup></button>`).join("");

    function render() {
      const q = search.value.trim().toLowerCase();
      const base = news.filter((n) =>
        (tag === "all" || n.tag === tag) &&
        (!q || (n.th + " " + n.en + " " + (n.x || "")).toLowerCase().includes(q)));
      const perYear = {};
      base.forEach((n) => (perYear[n.d.slice(0, 4)] = (perYear[n.d.slice(0, 4)] || 0) + 1));
      if (year !== "all" && !perYear[year] && base.length) year = "all";   // nothing here, so show every year
      yearTabs.innerHTML = [["all", "All years", base.length], ...allYears.map((y) => [y, y, perYear[y] || 0])]
        .map(([k, l, c]) => `<button type="button" data-year="${k}" aria-pressed="${k === year}"${c ? "" : " disabled"}>${l}<sup>${c}</sup></button>`).join("");
      const rows = year === "all" ? base : base.filter((n) => n.d.startsWith(year));
      const byYear = {};
      rows.forEach((n) => (byYear[n.d.slice(0, 4)] ||= []).push(n));
      list.innerHTML = Object.keys(byYear).sort().reverse().map((y) => `
        <section class="year-group" aria-label="${y}">
          <div class="year-label">${y}<small>${byYear[y].length} ${byYear[y].length === 1 ? "ENTRY" : "ENTRIES"}</small></div>
          <ul class="entries rows">${byYear[y].map(rowHTML).join("")}</ul>
        </section>`).join("");
      empty.style.display = rows.length ? "none" : "block";
      count.textContent = `${rows.length} / ${news.length} entries`;
    }
    filters.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      tag = b.dataset.tag;
      filters.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      render();
    });
    yearTabs.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-year]"); if (!b || b.disabled) return;
      year = b.dataset.year; render();
    });
    list.addEventListener("click", (e) => {
      const b = e.target.closest(".row-btn"); if (!b) return;
      const open = b.getAttribute("aria-expanded") !== "true";
      b.setAttribute("aria-expanded", open);
      document.getElementById(b.getAttribute("aria-controls")).hidden = !open;
    });
    search.addEventListener("input", () => { if (search.value.trim()) year = "all"; render(); });   // a search looks at every year
    render();
  }
  /* apply the rule to all static text on the page */
  const SPLIT_OK = "h1, .brand, .foot-id";   // big titles may wrap as "Frozen" / "Server 2"
  const HAS_NAME = /Frozen[  ]Server[  ]2/;   // not global, so .test() keeps no state
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement.tagName) || !HAS_NAME.test(n.nodeValue) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach((n) => {
    n.nodeValue = n.parentElement.closest(SPLIT_OK)
      ? n.nodeValue.replace(NAME, `Frozen Server${NB}2`)
      : n.nodeValue.replace(NAME, `Frozen${NB}Server${NB}2`);
  });
})();
