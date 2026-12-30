/* Frozen Server 2 - shared script.
   Injects the official strip, sticky navigation, breadcrumbs, and footer,
   and renders the news list. */
(function () {
  const NAV = [
    { id: "home", label: "Home", icon: "house", href: "index.html" },
    { id: "news", label: "News", icon: "newspaper", href: "news.html" },
    { id: "gov", label: "Government", icon: "landmark", href: "government.html", children: [
      { label: "Announcements", icon: "bullhorn", href: "announcements.html" },
      { label: "Elections", icon: "check-to-slot", href: "elections.html" },
      { label: "Laws", icon: "copy", href: "laws.html" },
      { label: "Addresses", icon: "location-dot", href: "addresses.html" },
    ] },
    { id: "map", label: "Map", icon: "map", href: "map.html" },
    { id: "wiki", label: "Wiki", icon: "book-open", href: "wiki.html" },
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
  if (upd && news.length) upd.innerHTML = `${ic("clock")}Latest update: ${fmt(news[0].d)}`;

  const foot = document.getElementById("foot");
  if (foot) {
    const L = (label, href, ext) => `<a href="${href}"${ext ? ' target="_blank" rel="noopener"' : ""}>${label}${ext ? EXT : ""}</a>`;
    foot.innerHTML = `<div class="wrap">
      <div class="foot-grid">
        <div class="foot-id"><span class="seal"><img src="img/dept/fed.png" alt=""></span><div><strong>Frozen Server 2</strong><strong>Federal Government</strong></div></div>
        <div class="foot-col"><h4>Government</h4>
          ${L("Overview", "government.html")}${L("Announcements", "announcements.html")}${L("Laws", "laws.html")}${L("Elections", "elections.html")}</div>
        <div class="foot-col"><h4>Services</h4>
          ${L("Addresses", "addresses.html")}${L("World map", "map.html")}${L("Wiki", "wiki.html")}</div>
        <div class="foot-col"><h4>This site</h4>
          ${L("Home", "index.html")}${L("News", "news.html")}${L("Mod Tracker", "mod-tracker.html")}</div>
      </div>
      <div class="foot-base">Copyright © 2017-${new Date().getFullYear()} Frozen Server 2, licensed to Triangle. All rights reserved.<br>
        Frozen Server 2 World Archives, 1F World Museum, 29 Longgonoy Avenue, Hanyang, Republic of BLACKPINK.<br>
        Resources: <a href="https://fontawesome.com/" target="_blank" rel="noopener">Font Awesome</a> and
        <a href="https://fonts.google.com/" target="_blank" rel="noopener">Google Fonts</a>.</div>
    </div>`;
  }

  /* ---------- departments, from data/departments.js ---------- */
  const DEPTS = window.FS2_DEPTS, BRANCHES = window.FS2_BRANCHES;
  if (DEPTS) {
    const light = [], dark = [];
    Object.entries(DEPTS).forEach(([k, d]) => { light.push(`--d-${k}: ${d.color}`); if (d.colorDark) dark.push(`--d-${k}: ${d.colorDark}`); });
    const st = document.createElement("style");
    st.textContent = `:root { ${light.join("; ")} } :root[data-theme="dark"] { ${dark.join("; ")} }`;
    document.head.appendChild(st);

    const strip0 = document.querySelector(".marquee ul");
    if (strip0) strip0.innerHTML = Object.values(DEPTS).map((d) => `<li><img src="${esc(d.logo)}" alt="" width="30" height="30"><span>${esc(d.abbr)}</span></li>`).join("");

    document.querySelectorAll("[data-branches]").forEach((box) => {
      box.innerHTML = (BRANCHES || []).map((b) => `
        <div class="card branch" data-branch="${esc(b.id)}">
          <h3>${esc(b.en)}</h3>
          <p class="th">${esc(b.th)}</p>
          <ul>${Object.entries(DEPTS).filter(([, d]) => d.branch === b.id).map(([k, d]) => `
            <li><img class="dl" src="${esc(d.logo)}" alt="" width="34" height="34" loading="lazy"><div>${esc(d.en)}<small>${esc(d.th)}</small></div><span class="abbr" data-d="${esc(k)}" style="--c: var(--d-${esc(k)})">${esc(d.abbr)}</span></li>`).join("")}</ul>
        </div>`).join("");
    });
  }

  /* ---------- numbers that count themselves ---------- */
  const LAWS = window.FS2_LAWS || [];
  if (LAWS.length) {
    const n = {};
    LAWS.forEach((l) => (n[l.type] = (n[l.type] || 0) + 1));
    const NAMES = { constitution: ["constitution", "constitutions"], organic: ["organic act", "organic acts"], act: ["act", "acts"], code: ["code", "codes"], "parliamentary-rules": ["set of parliamentary rules", "sets of parliamentary rules"], "presidential-order": ["presidential order", "presidential orders"], "executive-regulation": ["executive regulation", "executive regulations"], "state-law": ["member-state law", "member-state laws"], decree: ["decree", "decrees"], other: ["other", "others"] };
    const label = (t) => `${n[t]} ${NAMES[t][n[t] === 1 ? 0 : 1]}`;
    document.querySelectorAll('[data-count="laws"]').forEach((el) => (el.textContent = LAWS.length));
    document.querySelectorAll('[data-laws="chips"]').forEach((el) => (el.innerHTML = ["constitution", "organic", "act", "code"].filter((t) => n[t]).map((t) => `<span>${label(t)}</span>`).join("")));
    document.querySelectorAll('[data-laws="sentence"]').forEach((el) => {
      const parts = Object.keys(NAMES).filter((t) => n[t]).map(label);
      el.textContent = new Intl.ListFormat("en-US").format(parts);
    });
  }
  /* years since founding: 25 November 2017, counted in whole years */
  document.querySelectorAll('[data-count="years"]').forEach((el) => {
    const now = new Date(), y = now.getFullYear() - 2017;
    el.textContent = now.getMonth() > 10 || (now.getMonth() === 10 && now.getDate() >= 25) ? y : y - 1;
  });
  const atlas = document.getElementById("atlas");
  if (atlas && Array.isArray(window.FS2_ATLAS)) {
    const cards = atlas.querySelector(".nations");
    const track = atlas.querySelector(".track");
    cards.replaceChildren();
    track.replaceChildren();
    function append(parent, tag, content, className) {
      const node = document.createElement(tag);
      node.textContent = content;
      if (className) node.className = className;
      parent.append(node);
      return node;
    }
    for (const nation of window.FS2_ATLAS) {
      const card = append(cards, "div", "", "card nation");
      append(card, "h3", nation.name);
      append(card, "p", nation.th, "th");
      const cities = append(card, "div", "", "cities");
      for (const city of nation.cities) {
        const href = city.future ? "map.html" : "map.html#city=" + encodeURIComponent(city.name);
        if (!city.future) {
          const link = append(cities, "a", city.name + " ");
          link.href = href;
          if (city.capital) append(link, "small", "Capital");
        }
        if (!city.image) continue;
        const slide = append(track, "li", "", "slide");
        const link = append(slide, "a", "");
        link.href = href;
        const image = append(link, "img", "");
        image.loading = "lazy";
        image.alt = city.alt || city.name;
        image.src = city.image;
        const caption = append(link, "span", city.name, "cap");
        append(caption, "small", (city.future ? "Future district · " : "") + nation.name);
      }
    }
    atlas.querySelector(".carousel").hidden = !track.children.length;
    atlas.querySelectorAll(".car-btn").forEach(button => button.hidden = track.children.length < 2);
  }
  document.querySelectorAll('[data-count="cities"]').forEach((el) => (el.textContent = document.querySelectorAll('.cities a[href*="#city="]').length));
  document.querySelectorAll('[data-count="nations"]').forEach((el) => (el.textContent = document.querySelectorAll(".nation").length));
  if (Array.isArray(window.FS2_ADDR)) {
    document.querySelectorAll('[data-count="buildings"]').forEach((el) => (el.textContent = window.FS2_ADDR.length));
  }

  /* Home stats: roll each digit upwards, carrying into the next place like an odometer. */
  if (page === "home" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const counters = [...document.querySelectorAll(".stats-wrap .stat > b")].map((el) => {
      const target = Number(el.textContent);
      const digits = String(target).length;
      const finalValue = document.createElement("span");
      finalValue.className = "stat-count-final";
      finalValue.textContent = target;

      const reels = document.createElement("span");
      reels.className = "stat-reels is-rolling";
      reels.setAttribute("aria-hidden", "true");
      const tracks = Array.from({ length: digits }, (_, i) => {
        const reel = document.createElement("span");
        reel.className = "stat-reel";
        const track = document.createElement("span");
        track.className = "stat-reel-track";
        track.innerHTML = Array.from({ length: 11 }, (_, digit) => `<span>${digit % 10}</span>`).join("");
        reel.appendChild(track);
        reels.appendChild(reel);
        return { track, place: 10 ** (digits - i - 1) };
      });
      reels.style.setProperty("--edge-color", "transparent");
      reels.style.setProperty("--edge-opacity", "1");
      el.replaceChildren(finalValue, reels);
      return { target, tracks, reels };
    });

    let start;
    function roll(now) {
      start ??= now;
      const progress = Math.min((now - start) / 1300, 1);
      const eased = 1 - (1 - progress) ** 3;
      counters.forEach(({ target, tracks, reels }) => {
        if (progress > 0.7) {
          const t = (progress - 0.7) / 0.3;
          const clarity = t * t * (3 - 2 * t);
          reels.style.setProperty("--edge-color", "rgba(0, 0, 0, " + clarity + ")");
          reels.style.setProperty("--edge-opacity", 1 - clarity);
        }
        if (progress === 1) reels.classList.remove("is-rolling");
        const value = target * eased;
        tracks.forEach(({ track, place }) => {
          const whole = Math.floor(value / place);
          const carry = Math.max(0, value % place - place + 1);
          track.style.transform = `translateY(-${(whole % 10) + carry}em)`;
        });
      });
      if (progress < 1) requestAnimationFrame(roll);
    }
    requestAnimationFrame(roll);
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
  const flag = (city) => {
    const saved = window.FS2_CITIES?.find(c=>c.name===city)?.flag;
    const slug = String(city).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (saved === "" || (!saved && !slug)) return "";
    return `<img class="flag" src="${esc(saved || "img/flag/"+slug+".webp")}" alt="" width="24" height="16" loading="lazy">`;
  };
  document.addEventListener("error", e=>{
    if (e.target.matches?.("img.flag")) e.target.remove();
  },true);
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
      count.textContent = `${rows.length} / ${news.length} ${news.length === 1 ? "entry" : "entries"}`;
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

/* atlas carousel: centered card, looping */
(function () {
  document.querySelectorAll("[data-carousel]").forEach((car) => {
    const track = car.querySelector(".track"), prev = car.querySelector(".prev"), next = car.querySelector(".next");
    const slides = [...car.querySelectorAll(".slide")];
    const n = slides.length;
    if (n === 1) slides[0].dataset.pos = "0";
    if (!track || n < 2) return;
    let cur = 0;
    const dots = document.createElement("div");
    dots.className = "car-dots";
    slides.forEach((s, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-label", "Show " + (s.querySelector(".cap").firstChild.textContent.trim()));
      b.addEventListener("click", () => go(i));
      dots.appendChild(b);
    });
    car.appendChild(dots);
    function render() {
      slides.forEach((s, i) => {
        let o = ((i - cur) % n + n) % n;
        if (o > n / 2) o -= n;
        s.style.setProperty("--o", o);
        s.dataset.pos = Math.abs(o) <= 1 ? o : "far";
        const a = s.querySelector("a");
        a.tabIndex = o === 0 ? 0 : -1;
        s.setAttribute("aria-hidden", o === 0 ? "false" : "true");
      });
      [...dots.children].forEach((b, i) => (i === cur ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    }
    function go(i) { cur = ((i % n) + n) % n; render(); }
    prev.addEventListener("click", () => go(cur - 1));
    next.addEventListener("click", () => go(cur + 1));
    slides.forEach((s, i) => s.querySelector("a").addEventListener("click", (e) => {
      if (swiped) { e.preventDefault(); swiped = false; return; }
      if (i !== cur) { e.preventDefault(); go(i); }
    }));
    car.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { e.preventDefault(); go(cur + 1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); go(cur - 1); }
    });
    let x0 = null, swiped = false;
    track.addEventListener("pointerdown", (e) => { x0 = e.clientX; });
    track.addEventListener("pointerup", (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) { swiped = true; setTimeout(() => (swiped = false), 50); go(cur + (dx < 0 ? 1 : -1)); }
    });
    track.addEventListener("pointercancel", () => { x0 = null; });
    car.setAttribute("tabindex", "0");
    render();
  });
})();
