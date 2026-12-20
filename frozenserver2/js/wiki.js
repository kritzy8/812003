/* Frozen Server 2 wiki page. Built like Wikipedia, in the site's own style.
   Articles come from data/wiki.js (made by the admin). One page shows everything:
     wiki.html               the main page                wiki.html?a=ID          an article (wiki.html?a=ID#section for a section)
     wiki.html?c=ID          a category                   wiki.html?q=words       search results
     wiki.html?all           all articles, A to Z         wiki.html?recent        recently updated
     wiki.html?links=ID      what links to an article     wiki.html?random        a random article */
(function () {
  const { esc, fmt } = window.FS2;
  const R = window.FS2Wiki;
  const DATA = window.FS2_WIKI || { categories: [], articles: [], main: {} };
  const A = DATA.articles, C = DATA.categories, MAIN = DATA.main || {};
  const NEWS = window.FS2_NEWS || [];
  const root = document.getElementById("wiki");
  const input = document.getElementById("wq"), results = document.getElementById("wresults");

  const byId = Object.fromEntries(A.map((a) => [a.id, a]));
  const catOf = (id) => C.find((c) => c.id === id);
  const norm = (s) => String(s || "").toLowerCase().trim();
  const find = (name) => {
    const n = norm(name);
    return byId[name] || A.find((a) => norm(a.th) === n || norm(a.en) === n || a.id === n || (a.aliases || []).some((x) => norm(x) === n)) || null;
  };
  const ctx = { resolve: find, href: (id) => "wiki.html?a=" + encodeURIComponent(id) };
  const url = {
    a: (id) => "wiki.html?a=" + encodeURIComponent(id), c: (id) => "wiki.html?c=" + encodeURIComponent(id),
    q: (q) => "wiki.html?q=" + encodeURIComponent(q), links: (id) => "wiki.html?links=" + encodeURIComponent(id),
    all: "wiki.html?all", recent: "wiki.html?recent", random: "wiki.html?random",
  };
  const bodyImages = (a) => [...String(a.body || "").matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)].map((m) => ({ cap: m[1], src: m[2] }));
  const thumb = (a) => a.hero || ((a.infobox && a.infobox.images && a.infobox.images[0]) || {}).src || (bodyImages(a)[0] || {}).src || "";
  const catsOf = (a) => (a.cats || []).map(catOf).filter(Boolean);
  const words = (a) => R.plain(a.body).length;
  const lead = (a) => { const p = String(a.body || "").split(/\n\s*\n/).map((x) => x.trim()).find((x) => x && !/^(#|:::|!\[|[-*]\s|>|\||\d+[.)]\s)/.test(x)); return p ? R.plain(p) : a.summary; };

  /* links between articles (for "What links here") */
  const linksTo = {};
  A.forEach((a) => {
    const seen = new Set();
    [...String(a.body || "").matchAll(/\[\[([^\]|]+)/g)].forEach((m) => { const t = find(m[1].trim()); if (t && t.id !== a.id) seen.add(t.id); });
    (a.seealso || []).forEach((id) => { if (byId[id] && id !== a.id) seen.add(id); });
    seen.forEach((id) => (linksTo[id] = (linksTo[id] || new Set()).add(a.id)));
  });

  /* ---------- search ---------- */
  const index = A.map((a) => ({ a, t: [norm(a.th), norm(a.en), a.id, ...(a.aliases || []).map(norm)], s: norm(a.summary), b: norm(R.plain(a.body)), raw: R.plain(a.body) }));
  function search(q) {
    const ws = norm(q).split(/\s+/).filter(Boolean);
    if (!ws.length) return [];
    return index.map((x) => {
      let score = 0;
      for (const w of ws) {
        if (x.t.some((t) => t === w)) score += 100;
        else if (x.t.some((t) => t.startsWith(w))) score += 80;
        else if (x.t.some((t) => t.includes(w))) score += 60;
        else if (x.s.includes(w)) score += 30;
        else if (x.b.includes(w)) score += 10 + Math.min(10, x.b.split(w).length - 1);
        else return { x, score: -1 };
      }
      return { x, score };
    }).filter((r) => r.score > 0).sort((p, q2) => q2.score - p.score);
  }
  function snippet(x, q) {
    const w = norm(q).split(/\s+/).filter(Boolean)[0];
    const at = w ? x.b.indexOf(w) : -1;
    let text = x.a.summary || x.raw.slice(0, 160);
    if (at >= 0 && !norm(x.a.summary).includes(w)) { const s = Math.max(0, at - 50); text = (s ? "… " : "") + x.raw.slice(s, s + 170) + " …"; }
    let h = esc(text);
    norm(q).split(/\s+/).filter(Boolean).forEach((word) => { h = h.replace(new RegExp("(" + word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi"), "<mark>$1</mark>"); });
    return h;
  }
  const img = (src, cls) => (src ? `<img class="${cls || ""}" src="${esc(src)}" alt="" loading="lazy" />` : "");
  const card = (a, q) => `<a class="acard${thumb(a) ? " has-img" : ""}" href="${url.a(a.id)}">${thumb(a) ? `<span class="athumb">${img(thumb(a))}</span>` : ""}<span class="abody"><span class="acat">${esc(catsOf(a).map((c) => c.en).join(" · "))}</span><b lang="th">${esc(a.th)}</b>${a.en && a.en !== a.th ? `<span class="aen">${esc(a.en)}</span>` : ""}<span class="asum">${q ? snippet(index.find((x) => x.a === a), q) : esc(a.summary)}</span></span></a>`;

  function liveResults() {
    const q = input.value.trim();
    if (!q) { results.hidden = true; return; }
    const hits = search(q).slice(0, 6);
    results.innerHTML = hits.length
      ? hits.map(({ x }) => `<li><a href="${url.a(x.a.id)}">${thumb(x.a) ? `<span class="rth">${img(thumb(x.a))}</span>` : '<span class="rth"></span>'}<span class="rtx"><b lang="th">${esc(x.a.th)}</b><span>${esc(x.a.summary || (x.a.en && x.a.en !== x.a.th ? x.a.en : ""))}</span></span></a></li>`).join("") + `<li class="all"><a href="${url.q(q)}"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i> Search for pages containing “${esc(q)}”</a></li>`
      : `<li class="all"><a href="${url.q(q)}"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i> Search for pages containing “${esc(q)}”</a></li><li class="none">No matching articles found.</li>`;
    results.hidden = false;
  }
  input.addEventListener("input", liveResults);
  input.addEventListener("focus", liveResults);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && input.value.trim()) {
      e.preventDefault(); results.hidden = true;
      const exact = find(input.value.trim());
      go(exact ? url.a(exact.id) : url.q(input.value.trim()));
    }
    if (e.key === "Escape") results.hidden = true;
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".wsearch")) results.hidden = true; if (!e.target.closest(".tools")) closeTools(); });

  /* ---------- page heading (the title sits in the page, like Wikipedia) ---------- */
  let HEAD = {};
  function head(o) {
    HEAD = o;
    document.title = (o.title === "Wiki" ? "Wiki" : o.title + " — Wiki") + " — Frozen Server 2";
  }
  const headHTML = () => `<header class="wh"><h1 lang="${HEAD.lang || "en"}">${esc(HEAD.title)}</h1>${HEAD.sub ? `<p class="wsub">${esc(HEAD.sub)}</p>` : ""}${HEAD.th ? `<p class="wsubth" lang="th">${esc(HEAD.th)}</p>` : ""}</header>`;

  /* ---------- the main page ---------- */
  const today = new Date();
  const mmdd = String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
  const dayOfYear = Math.floor((today - new Date(today.getFullYear(), 0, 0)) / 864e5);

  function mainView() {
    head({ title: "Wiki", here: "Wiki" });
    const featured = byId[MAIN.featured] || A.find((a) => a.hero) || A[0];
    const dyk = MAIN.dyk || [];
    const news = [...NEWS].sort((a, b) => (a.d < b.d ? 1 : -1));
    const sameDay = NEWS.filter((n) => n.d.slice(5) === mmdd).sort((a, b) => (a.d < b.d ? 1 : -1));
    const sameMonth = NEWS.filter((n) => n.d.slice(5, 7) === mmdd.slice(0, 2)).sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 5);
    const otd = sameDay.length ? sameDay.slice(0, 6) : sameMonth;
    const pics = A.flatMap((a) => bodyImages(a).filter((x) => x.cap).map((x) => ({ ...x, a })));
    const pic = pics.length ? pics[dayOfYear % pics.length] : null;
    const cats = C.filter((c) => A.some((a) => (a.cats || []).includes(c.id)));
    const recent = [...A].sort((a, b) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : 0)).slice(0, 6);
    const box = (cls, head2, thHead, body) => `<section class="mp-box ${cls}"><h2><span>${head2}</span><small lang="th">${thHead}</small></h2><div class="mp-in">${body}</div></section>`;
    root.innerHTML = `
      <div class="wrap">
        <section class="welcome">
          <div>
            <h1>Welcome to the <a href="wiki.html">Frozen Server 2 Wiki</a></h1>
            <p class="w-sub">The world's encyclopedia, written by its players.</p>
            <p class="w-th" lang="th">สารานุกรมของโลก Frozen Server 2 รวมข้อมูลทั้งหมดของโลก</p>
          </div>
          <div class="w-count"><b>${A.length}</b><span>${A.length === 1 ? "article" : "articles"}</span></div>
        </section>
        <div class="mp-tools"><a class="btn sm" href="${url.all}"><i class="fa-solid fa-list" aria-hidden="true"></i> All articles</a><a class="btn sm" href="${url.recent}"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> Recent changes</a></div>
        <div class="mp-grid">
          <div class="mp-col">
            ${featured ? box("ftd", "From the featured article", "บทความแนะนำ", `
              ${thumb(featured) ? `<a class="mp-fimg" href="${url.a(featured.id)}">${img(thumb(featured))}</a>` : ""}
              <h3><a href="${url.a(featured.id)}" lang="th">${esc(featured.th)}</a></h3>
              <p class="mp-lead" lang="th">${esc(lead(featured).slice(0, 360))}${lead(featured).length > 360 ? "…" : ""}</p>
              <p><a class="go" href="${url.a(featured.id)}">Read the full article <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a></p>`) : ""}
            ${dyk.length ? box("dyk", "Did you know…", "คุณรู้หรือไม่", `<ul>${dyk.map((d) => `<li>…<span lang="th">${R.inline(d.text, ctx)}</span></li>`).join("")}</ul>`) : ""}
          </div>
          <div class="mp-col">
            ${box("news", "In the news", "ข่าวล่าสุด", `<ul class="mp-list">${news.slice(0, 5).map((n) => `<li><span class="mp-date">${esc(fmt(n.d))}</span><a href="news.html" lang="th">${esc(n.th)}</a></li>`).join("")}</ul><p><a class="go" href="news.html">More news <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a></p>`)}
            ${box("otd", sameDay.length ? "On this day" : "This month in history", sameDay.length ? "ในวันนี้" : "เดือนนี้ในอดีต", otd.length ? `<ul class="mp-list">${otd.map((n) => `<li><span class="mp-date">${esc(sameDay.length ? n.d.slice(0, 4) : fmt(n.d))}</span><a href="news.html" lang="th">${esc(n.th)}</a></li>`).join("")}</ul>` : '<p class="empty">Nothing recorded yet.</p>')}
            ${pic ? box("pic", "Picture of the day", "ภาพประจำวัน", `<figure><a href="${url.a(pic.a.id)}">${img(pic.src)}</a><figcaption>${R.inline(pic.cap, ctx)} <a href="${url.a(pic.a.id)}">· ${esc(pic.a.th)}</a></figcaption></figure>`) : ""}
          </div>
        </div>
        <div class="mp-grid one">
          ${box("topics", "Browse by topic", "หมวดหมู่", `<div class="cats">${cats.map((c) => { const n = A.filter((a) => (a.cats || []).includes(c.id)).length; return `<a class="ccard" href="${url.c(c.id)}"><b>${esc(c.en)}</b><span lang="th">${esc(c.th)}</span><small>${n} ${n === 1 ? "article" : "articles"}</small></a>`; }).join("")}</div>`)}
          ${box("recent", "Recently updated", "อัปเดตล่าสุด", `<div class="agrid">${recent.map((a) => card(a)).join("")}</div>`)}
        </div>
      </div>`;
  }

  /* ---------- special pages ---------- */
  const letter = (a) => { const c = (a.th || a.en || "?").trim()[0] || "?"; return /[a-z]/i.test(c) ? c.toUpperCase() : c; };
  function allView() {
    head({ title: "All articles", sub: "", th: "บทความทั้งหมด", here: "All articles" });
    const groups = {};
    [...A].sort((a, b) => a.th.localeCompare(b.th, "th")).forEach((a) => (groups[letter(a)] = groups[letter(a)] || []).push(a));
    const keys = Object.keys(groups);
    root.innerHTML = `<div class="wrap">${headHTML()}<section class="wsec"><p class="mono">${A.length} article${A.length === 1 ? "" : "s"}</p>
      <p class="azbar">${keys.map((k) => `<a href="#az-${esc(k)}">${esc(k)}</a>`).join("")}</p>
      ${keys.map((k) => `<h2 class="sub azh" id="az-${esc(k)}">${esc(k)}</h2><ul class="alist">${groups[k].map((a) => `<li><a href="${url.a(a.id)}"><span lang="th">${esc(a.th)}</span>${a.en && a.en !== a.th ? `<small>${esc(a.en)}</small>` : ""}</a></li>`).join("")}</ul>`).join("")}
    </section></div>`;
  }
  function recentView() {
    head({ title: "Recent changes", sub: "", th: "บทความที่อัปเดตล่าสุด", here: "Recent changes" });
    const days = {};
    [...A].sort((a, b) => (a.updated < b.updated ? 1 : -1)).forEach((a) => (days[a.updated || "—"] = days[a.updated || "—"] || []).push(a));
    root.innerHTML = `<div class="wrap">${headHTML()}<section class="wsec">${Object.entries(days).map(([d, list]) => `<h2 class="sub">${d === "—" ? "Earlier" : esc(fmt(d))}</h2><ul class="alist one">${list.map((a) => `<li><a href="${url.a(a.id)}"><span lang="th">${esc(a.th)}</span><small>${esc(catsOf(a).map((c) => c.en).join(" · "))}</small></a></li>`).join("")}</ul>`).join("")}</section></div>`;
  }
  function linksView(id) {
    const a = byId[id];
    if (!a) return missingView(id);
    const from = [...(linksTo[id] || [])].map((x) => byId[x]);
    head({ title: "What links here", sub: a.th, th: "", here: "What links here", trail: [[url.a(a.id), a.th]] });
    root.innerHTML = `<div class="wrap">${headHTML()}<section class="wsec"><p class="mono">${from.length} ${from.length === 1 ? "page links" : "pages link"} to “${esc(a.th)}”</p>${from.length ? `<div class="agrid">${from.map((x) => card(x)).join("")}</div>` : '<p class="empty">No other article links here yet.</p>'}<p><a class="go" href="${url.a(a.id)}"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Back to the article</a></p></section></div>`;
  }
  function categoryView(id) {
    const c = catOf(id);
    if (!c) return missingView(id);
    const list = A.filter((a) => (a.cats || []).includes(c.id)).sort((a, b) => a.th.localeCompare(b.th, "th"));
    head({ title: c.en, sub: "Category", th: c.th, here: c.en, lang: "en" });
    root.innerHTML = `<div class="wrap">${headHTML()}<section class="wsec"><p class="mono">${list.length} ${list.length === 1 ? "article" : "articles"} in this category</p><div class="agrid">${list.map((a) => card(a)).join("") || '<p class="empty">No articles here yet.</p>'}</div></section></div>`;
  }
  function searchView(q) {
    const hits = search(q);
    head({ title: "Search results", sub: "", th: "", here: "Search" });
    input.value = q;
    const exact = find(q);
    root.innerHTML = `<div class="wrap">${headHTML()}<section class="wsec">
      ${exact ? `<p class="didyou">There is an article named <a href="${url.a(exact.id)}" lang="th">${esc(exact.th)}</a>.</p>` : ""}
      <p class="mono">${hits.length} ${hits.length === 1 ? "result" : "results"} for “${esc(q)}”</p>${hits.length ? `<div class="agrid">${hits.map(({ x }) => card(x.a, q)).join("")}</div>` : '<p class="empty">No articles match your search. Try fewer words or check the spelling.</p>'}</section></div>`;
  }
  function missingView(id) {
    head({ title: "No such article", sub: "", th: "ยังไม่มีบทความนี้", here: "Not found" });
    root.innerHTML = `<div class="wrap">${headHTML()}<section class="wsec"><p class="empty">There is no article called “${esc(id)}” yet. It may have been renamed. Try the search above, or <a href="wiki.html">go to the main page</a>.</p></section></div>`;
  }

  /* ---------- an article ---------- */
  function infobox(a) {
    const ib = a.infobox || {};
    const imgs = (ib.images || []).filter((x) => x.src), rows = (ib.rows || []).filter((r) => r.k || r.v);
    if (!imgs.length && !rows.length) return "";
    return `<aside class="winfo" aria-label="Summary of ${esc(a.th)}"><div class="infobox">
      <h2 lang="th">${esc(a.th)}</h2>${a.en && a.en !== a.th ? `<p class="ib-en">${esc(a.en)}</p>` : ""}
      ${imgs.length ? `<div class="ib-imgs ${ib.layout === "stack" ? "stack" : "n" + Math.min(imgs.length, 3)}">${imgs.map((x) => `<figure><img src="${esc(x.src)}" alt="${esc(x.cap || "")}" loading="${ib.layout === "stack" ? "eager" : "lazy"}" />${x.cap ? `<figcaption>${esc(x.cap)}</figcaption>` : ""}</figure>`).join("")}</div>` : ""}
      ${rows.length ? `<dl>${rows.map((r) => (/^#\s*/.test(r.k) && !r.v ? `<div class="ibh"><dt>${esc(r.k.replace(/^#\s*/, ""))}</dt></div>` : `<div><dt>${esc(r.k)}</dt><dd>${R.inline(r.v, ctx)}</dd></div>`)).join("")}</dl>` : ""}
    </div></aside>`;
  }

  /* a long category shows only a few links and then a link to the whole list */
  function navList(g, a) {
    const link = (x) => (x.id === a.id ? `<b lang="th">${esc(x.th)}</b>` : `<a class="wl" href="${url.a(x.id)}" lang="th">${esc(x.th)}</a>`);
    if (g.list.length <= 12) return g.list.map(link).join("<i>·</i>");
    const first = g.list.filter((x) => !/^law-.+-/.test(x.id) || x.id === a.id).slice(0, 8);
    const shown = first.length ? first : g.list.slice(0, 8);
    return shown.map(link).join("<i>·</i>") + `<i>·</i><a class="wl" href="${url.c(g.c.id)}">all ${g.list.length} articles</a>`;
  }

  function navbox(a) {
    const groups = C.map((c) => ({ c, list: A.filter((x) => (x.cats || []).includes(c.id)) })).filter((g) => g.list.length);
    if (A.length < 3) return "";
    return `<details class="navbox" open><summary>Frozen Server 2 · <span lang="th">สารานุกรมโลก</span></summary>${groups.map((g) => `<div class="nb-row"><a class="nb-h" href="${url.c(g.c.id)}">${esc(g.c.en)}</a><span>${navList(g, a)}</span></div>`).join("")}</details>`;
  }

  let current = null;
  function articleView(id, from) {
    const a = byId[id];
    if (!a) return missingView(id);
    current = a;
    const cs = catsOf(a);
    const { html, toc, notes } = R.render(a.body, ctx);
    head({ title: a.th, sub: a.en && a.en !== a.th ? a.en : "", th: "", here: a.th, lang: "th", trail: cs[0] ? [[url.c(cs[0].id), cs[0].en]] : [] });
    const seealso = (a.seealso || []).map((x) => byId[x]).filter(Boolean);
    const links = (a.links || []).filter((l) => l.url);
    const extra = [];
    if (seealso.length) extra.push({ id: "see-also", text: "See also · ดูเพิ่ม" });
    if (notes.length) extra.push({ id: "references", text: "References · อ้างอิง" });
    if (links.length) extra.push({ id: "external-links", text: "External links · แหล่งข้อมูลอื่น" });
    const next = toc.filter((t) => t.level === 2).length;
    const allToc = [...toc, ...extra.map((e, i) => ({ level: 2, id: e.id, text: e.text, num: String(next + i + 1) }))];
    const tocHtml = allToc.length > 1 ? `<nav class="wtoc" aria-label="Contents"><div class="toc-in"><h2>Contents · สารบัญ</h2><ol><li class="l2"><a href="#top-of-article"><i>↑</i>Top</a></li>${allToc.map((t) => `<li class="l${t.level}"><a href="#${esc(t.id)}"><i>${esc(t.num)}</i>${esc(t.text)}</a></li>`).join("")}</ol></div></nav>` : "<div></div>";
    const ib = infobox(a);
    const size = getSize();
    root.innerHTML = `
      <div class="wrap wiki-grid">
        ${tocHtml}
        <article class="wart" id="top-of-article">
          <div class="wtabs">
            <div class="wtab-l"><span class="wtab on" aria-current="page">Article</span><a class="wtab" href="${url.links(a.id)}">What links here</a></div>
            <div class="wtab-r"><span class="wtab on">Read</span><button type="button" class="wtab" data-tool="cite">Cite</button>
              <span class="tools"><button type="button" class="tbtn" id="toolsbtn" aria-haspopup="true" aria-expanded="false"><i class="fa-solid fa-gear" aria-hidden="true"></i> Tools</button>
                <ul class="tmenu" id="toolsmenu" hidden>
                  <li><a href="${url.links(a.id)}"><i class="fa-solid fa-link" aria-hidden="true"></i> What links here</a></li>
                  <li><button type="button" data-tool="cite"><i class="fa-solid fa-quote-right" aria-hidden="true"></i> Cite this page</button></li>
                  <li><button type="button" data-tool="info"><i class="fa-solid fa-circle-info" aria-hidden="true"></i> Page information</button></li>
                  <li><button type="button" data-tool="copy"><i class="fa-regular fa-copy" aria-hidden="true"></i> Copy link</button></li>
                  <li><button type="button" data-tool="print"><i class="fa-solid fa-print" aria-hidden="true"></i> Print</button></li>
                  <li><a href="${url.random}"><i class="fa-solid fa-shuffle" aria-hidden="true"></i> Random article</a></li>
                  <li class="tsize"><span><i class="fa-solid fa-text-height" aria-hidden="true"></i> Text size</span><span class="seg" role="group" aria-label="Text size">${SIZES.map(([k, l]) => `<button type="button" data-size="${k}" aria-pressed="${k === size}">${l}</button>`).join("")}</span></li>
                </ul></span>
            </div>
          </div>
          <h1 class="wtitle" lang="th">${esc(a.th)}</h1>
          ${a.en && a.en !== a.th ? `<p class="wen">${esc(a.en)}</p>` : ""}
          <p class="tagline">From the Frozen Server 2 Wiki, the world's encyclopedia${from ? ` <em class="redir">(Redirected from ${esc(from)})</em>` : ""}</p>
          ${a.notice ? `<div class="ambox"><i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i><div>${R.inline(a.notice, ctx)}</div></div>` : ""}
          ${a.place ? `<div class="ambox"><div><b>${esc(a.place.name)}</b><br>${esc(a.place.detail)}
            ${a.place.x !== undefined ? `<br>X ${esc(String(a.place.x))} · Y ${esc(String(a.place.y))} · Z ${esc(String(a.place.z))}` : ""}
            ${a.place.points || a.place.x !== undefined ? `<br><a href="map.html#place=${encodeURIComponent(a.place.id)}">Show on map</a>` : ""}</div></div>` : ""}
          ${ib}
          <div class="wbody">${html}
            ${seealso.length ? `<h2 id="see-also">See also · ดูเพิ่ม</h2><ul class="cols">${seealso.map((x) => `<li><a class="wl" href="${url.a(x.id)}" lang="th">${esc(x.th)}</a></li>`).join("")}</ul>` : ""}
            ${notes.length ? `<h2 id="references">References · อ้างอิง</h2><ol class="refs">${notes.map((n, i) => `<li id="cite-${i + 1}"><a class="back" href="#ref-${i + 1}" aria-label="Back to the text">↑</a> <span>${n}</span></li>`).join("")}</ol>` : ""}
            ${links.length ? `<h2 id="external-links">External links · แหล่งข้อมูลอื่น</h2><ul>${links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a></li>`).join("")}</ul>` : ""}
          </div>
          ${navbox(a)}
          ${cs.length ? `<div class="catbar"><b>${cs.length === 1 ? "Category" : "Categories"}:</b> ${cs.map((c) => `<a href="${url.c(c.id)}">${esc(c.en)}</a>`).join("")}</div>` : ""}
          <p class="wfoot">This page was last edited on ${esc(fmt(a.updated || "2017-11-25"))}. · <button type="button" class="linkbtn" data-tool="info">Page information</button> · <button type="button" class="linkbtn" data-tool="cite">Cite this page</button></p>
        </article>
      </div>`;
    wireArticle(a);
    watchToc();
    fitStack();
  }

  /* an infobox with layout "stack": every picture on its own row, as wide as its pixels allow compared with the widest one */
  function fitStack() {
    document.querySelectorAll(".ib-imgs.stack").forEach((box) => {
      const imgs = [...box.querySelectorAll("img")];
      const run = () => {
        const w = imgs.map((i) => i.naturalWidth || 0), max = Math.max(...w, 1);
        imgs.forEach((i, k) => { i.style.width = (w[k] ? (w[k] / max) * 100 : 100) + "%"; });
      };
      let left = imgs.filter((i) => !i.complete).length;
      if (!left) return run();
      imgs.forEach((i) => { if (!i.complete) { const done = () => { if (--left === 0) run(); }; i.addEventListener("load", done, { once: true }); i.addEventListener("error", done, { once: true }); } });
    });
  }

  /* text size (like Wikipedia's appearance menu) */
  const SIZES = [["small", "Small"], ["standard", "Standard"], ["large", "Large"]];
  const SIZE_PX = { small: 15.5, standard: 17, large: 19.5 };
  const getSize = () => { try { return localStorage.getItem("fs2-wsize") || "standard"; } catch (e) { return "standard"; } };
  const applySize = (k) => document.documentElement.style.setProperty("--wfs", (SIZE_PX[k] || 17) + "px");
  applySize(getSize());

  /* tools menu, cite and page information */
  function closeTools() { const m = document.getElementById("toolsmenu"), b = document.getElementById("toolsbtn"); if (m) { m.hidden = true; b.setAttribute("aria-expanded", "false"); } }
  function dialog(htmlBody, label) {
    let d = document.getElementById("wdlg");
    if (!d) { d = document.createElement("dialog"); d.id = "wdlg"; d.className = "wdlg"; document.body.appendChild(d); d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); }
    d.setAttribute("aria-label", label);
    d.innerHTML = `<form method="dialog"><button class="x" aria-label="Close">&times;</button></form>${htmlBody}`;
    d.showModal();
    return d;
  }
  function wireArticle(a) {
    const btn = document.getElementById("toolsbtn"), menu = document.getElementById("toolsmenu");
    btn.addEventListener("click", () => { const open = menu.hidden; menu.hidden = !open; btn.setAttribute("aria-expanded", open); });
    root.querySelectorAll("[data-size]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.size;
      try { localStorage.setItem("fs2-wsize", k); } catch (e) {}
      applySize(k);
      root.querySelectorAll("[data-size]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    }));
    root.querySelectorAll("[data-tool]").forEach((b) => b.addEventListener("click", async () => {
      closeTools();
      const t = b.dataset.tool;
      const full = new URL(url.a(a.id), location.href).href;
      if (t === "print") window.print();
      else if (t === "copy") { try { await navigator.clipboard.writeText(full); } catch {} b.blur(); toast("Link copied"); }
      else if (t === "cite") {
        const d = new Date(), stamp = fmt(d.toISOString().slice(0, 10));
        const plain = `Frozen Server 2 Wiki contributors. “${a.th}${a.en && a.en !== a.th ? " (" + a.en + ")" : ""}.” Frozen Server 2 Wiki. Last edited ${fmt(a.updated || "2017-11-25")}. ${full}. Accessed ${stamp}.`;
        const dl = dialog(`<h2>Cite this page</h2><p class="hint">Copy this text into your document.</p><textarea readonly rows="5" id="citetext">${esc(plain)}</textarea><p><button type="button" class="btn primary" id="citecopy"><i class="fa-regular fa-copy" aria-hidden="true"></i> Copy citation</button></p>`, "Cite this page");
        dl.querySelector("#citecopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(plain); } catch { dl.querySelector("#citetext").select(); } toast("Citation copied"); });
      } else if (t === "info") {
        const n = words(a), pics = bodyImages(a).length + ((a.infobox || {}).images || []).length;
        dialog(`<h2>Page information</h2><dl class="pinfo"><div><dt>Title</dt><dd lang="th">${esc(a.th)}</dd></div>${a.en ? `<div><dt>English title</dt><dd>${esc(a.en)}</dd></div>` : ""}<div><dt>Web name</dt><dd><code>${esc(a.id)}</code></dd></div><div><dt>Categories</dt><dd>${esc(catsOf(a).map((c) => c.en).join(", ")) || "—"}</dd></div>${(a.aliases || []).length ? `<div><dt>Also known as</dt><dd>${esc(a.aliases.join(", "))}</dd></div>` : ""}<div><dt>Last edited</dt><dd>${esc(fmt(a.updated || "2017-11-25"))}</dd></div><div><dt>Length</dt><dd>${n.toLocaleString("en-US")} character${n === 1 ? "" : "s"}</dd></div><div><dt>Pictures</dt><dd>${pics}</dd></div><div><dt>Pages that link here</dt><dd><a href="${url.links(a.id)}">${(linksTo[a.id] || new Set()).size}</a></dd></div></dl>`, "Page information");
      }
    }));
  }
  let toastEl;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement("div"); toastEl.className = "wtoast"; toastEl.setAttribute("role", "status"); document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.add("show");
    clearTimeout(toastEl._t); toastEl._t = setTimeout(() => toastEl.classList.remove("show"), 1800);
  }

  /* highlight the section being read in the contents list */
  let io;
  function watchToc() {
    if (io) io.disconnect();
    const links = [...root.querySelectorAll(".wtoc a")];
    if (!links.length || !("IntersectionObserver" in window)) return;
    const map = new Map(links.map((l) => [l.getAttribute("href").slice(1), l]));
    io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { links.forEach((l) => l.removeAttribute("aria-current")); const l = map.get(en.target.id); if (l) l.setAttribute("aria-current", "true"); } });
    }, { rootMargin: "-90px 0px -70% 0px" });
    root.querySelectorAll(".wbody h2, .wbody h3, .wbody h4").forEach((h) => io.observe(h));
  }

  /* ---------- page previews (hover a link to a wiki article) ---------- */
  const canHover = window.matchMedia && matchMedia("(hover: hover)").matches;
  let pv, pvTimer;
  function showPreview(link) {
    const m = /[?&]a=([^&#]+)/.exec(link.getAttribute("href") || "");
    const a = m && byId[decodeURIComponent(m[1])];
    if (!a || (current && a === current)) return;
    if (!pv) { pv = document.createElement("div"); pv.className = "wpv"; pv.setAttribute("role", "tooltip"); document.body.appendChild(pv); }
    pv.innerHTML = `${thumb(a) ? `<span class="pvimg">${img(thumb(a))}</span>` : ""}<span class="pvtx"><b lang="th">${esc(a.th)}</b>${a.en && a.en !== a.th ? `<small>${esc(a.en)}</small>` : ""}<span lang="th">${esc((a.summary || lead(a)).slice(0, 170))}</span></span>`;
    pv.style.display = "flex";
    const r = link.getBoundingClientRect(), w = pv.offsetWidth, h = pv.offsetHeight;
    let left = Math.min(Math.max(8, r.left), innerWidth - w - 8), top = r.bottom + 8;
    if (top + h > innerHeight - 8 && r.top - h - 8 > 8) top = r.top - h - 8;
    pv.style.left = left + "px"; pv.style.top = top + "px";
  }
  function hidePreview() { clearTimeout(pvTimer); if (pv) pv.style.display = "none"; }
  if (canHover) {
    root.addEventListener("mouseover", (e) => { const l = e.target.closest("a.wl:not(.missing), .navbox a.wl"); if (l) { clearTimeout(pvTimer); pvTimer = setTimeout(() => showPreview(l), 380); } });
    root.addEventListener("mouseout", (e) => { if (e.target.closest("a.wl")) hidePreview(); });
    addEventListener("scroll", hidePreview, { passive: true });
  }

  /* ---------- routing ---------- */
  function route(scroll) {
    const p = new URLSearchParams(location.search);
    input.value = ""; results.hidden = true; hidePreview(); current = null;
    let from = "";
    if (p.has("random")) {
      const pool = A.filter((a) => !current || a !== current);
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick) { history.replaceState(null, "", url.a(pick.id)); return route(true); }
    }
    if (p.get("a")) {
      let id = p.get("a");
      if (!byId[id]) { const f = find(id); if (f) { from = id; id = f.id; history.replaceState(null, "", url.a(id) + location.hash); } }
      articleView(id, from);
    } else if (p.get("c")) categoryView(p.get("c"));
    else if (p.get("q")) searchView(p.get("q"));
    else if (p.has("all")) allView();
    else if (p.has("recent")) recentView();
    else if (p.get("links")) linksView(p.get("links"));
    else mainView();
    if (location.hash) {
      const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (el) requestAnimationFrame(() => el.scrollIntoView());
    } else if (scroll) window.scrollTo(0, 0);
  }
  function go(href) { history.pushState(null, "", href); route(true); }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target === "_blank") return;
    const h = a.getAttribute("href");
    if (/^wiki\.html(\?|$)/.test(h)) { e.preventDefault(); go(h); }
  });
  addEventListener("popstate", () => route(false));
  route(false);
})();
