// Render the original site's marked sections from a database revision.
import fs from "node:fs";
import path from "node:path";
import { seed, embedMarkup } from "./validation.mjs";

const PAGES = [
  { file: "index.html", lang: "en", page: "index" },
  { file: "index-th.html", lang: "th", page: "index" },
  { file: "pages/me.html", lang: "en", page: "me" },
  { file: "pages/me-th.html", lang: "th", page: "me" },
];
const SECTIONS = ["experience", "projects", "contributions", "works"];
const SITE = "https://812003.xyz";

const OG_IMAGE = /(<meta\b[^>]*?property="og:image"[^>]*?content=")([^"]*)(")/;
const OG_IMAGE_REV = /(<meta\b[^>]*?content=")([^"]*)("[^>]*?property="og:image")/;


export function getThumbnail(html) {
  const m = OG_IMAGE.exec(html) || OG_IMAGE_REV.exec(html);
  return m ? m[2].replace(/^https?:\/\/812003\.xyz\//, "").replace(/^(\.\.\/|\/)+/, "") : "";
}

// ---------- dates ----------
const EN = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const TH_FULL = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const TH_ABBR = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

function parseDate(s) {
  const [y, m, d] = s.split("-").map(Number);
  return { y, m: m - 1, d: d || null };
}

function formatDate(entry, lang, page) {
  const monthName = (m) => (lang === "en" ? EN[m] : page === "index" ? TH_FULL[m] : TH_ABBR[m]);
  const nowWord = lang === "th" ? "ปัจจุบัน" : page === "index" ? "NOW" : "PRESENT";
  const one = (p, withYear) => {
    const mon = monthName(p.m);
    if (lang === "en") {
      if (p.d) return `${mon} ${p.d}${withYear ? ", " + p.y : ""}`;
      return `${mon}${withYear ? " " + p.y : ""}`;
    }
    return `${p.d ? p.d + " " : ""}${mon}${withYear ? " " + p.y : ""}`;
  };
  const start = parseDate(entry.start);
  if (!entry.end) return one(start, true);
  if (entry.end === "now") return `${one(start, true)} - ${nowWord}`;
  const end = parseDate(entry.end);
  const sameYearDays = start.d && end.d && start.y === end.y;
  return `${one(start, !sameYearDays)} - ${one(end, true)}`;
}

// ---------- text ----------
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const rich = (s, cls = "data-link", external = false) =>
  esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^)\s"']+)\)|\*\*(.+?)\*\*/g, (_, label, url, bold) =>
    bold ? '<strong>' + bold + '</strong>' :
    '<a class="' + cls + '" href="' + url + '"' + (external ? ' target="_blank" rel="noopener">' + label + ' ' + EXT_ICON : '>' + label) + '</a>');

const EXT_ICON = '<i class="fa-solid fa-arrow-up-right-from-square"></i>';

// An entry as shown on a given page: me-page overrides applied.
function view(entry, page) {
  const o = page === "me" ? entry.me || {} : {};
  return {
    ...entry,
    start: o.start ?? entry.start,
    end: "end" in o ? o.end : entry.end,
    title: { ...entry.title, ...(o.title || {}) },
    link: o.link ?? entry.link,
  };
}

// ---------- templates ----------
function indexRow(e, lang, page) {
  const go = e.link
    ? `\n  <a class="go-link" href="${escAttr(e.link)}" target="_blank" rel="noopener" aria-label="Open link">${EXT_ICON}</a>`
    : "";
  const desc = e.desc?.[lang] ? `\n    <p>${rich(e.desc[lang])}</p>` : "";
  return `<article class="row${e.link ? " has-go" : ""}">
  <div class="mono when">${formatDate(e, lang, page)}</div>
  <div>
    <h3>${esc(e.title[lang])}</h3>${desc}
  </div>${go}
</article>`;
}

function indexProject(e, lang, page, n) {
  const go = e.link
    ? `\n  <a class="go-link" href="${escAttr(e.link)}" target="_blank" rel="noopener" aria-label="Open link">${EXT_ICON}</a>`
    : "";
  return `<article class="box project${e.link ? " has-go" : ""}">
  <header class="mono">
    <span>PRJ_${String(n).padStart(2, "0")}</span><span>${formatDate(e, lang, page)}</span>
  </header>
  <h3>${esc(e.title[lang])}</h3>
  <p>${rich(e.desc?.[lang] || "")}</p>${go}
</article>`;
}

function meRow(e, lang, page) {
  const title = esc(e.title[lang]);
  let h3 = title;
  let icon = "";
  let cls = "row compact";
  if (e.subpage) {
    h3 = `<a class="cover" href="/me/${e.subpage[lang]}">${title}</a>`;
    icon = `\n  <i class="fa-solid fa-arrow-right go go-icon"></i>`;
    cls += " linked";
  } else if (e.link) {
    h3 = `<a class="cover" href="${escAttr(e.link)}" target="_blank" rel="noopener">${title}</a>`;
    icon = `\n  <i class="fa-solid fa-arrow-up-right-from-square go-ext go-icon"></i>`;
    cls += " linked";
  }
  return `<article class="${cls}">
  <div class="mono when">${formatDate(e, lang, page)}</div>
  <div>
    <h3>${h3}</h3>
  </div>${icon}
</article>`;
}

const indentBlock = (s, pad) => s.split("\n").map((l) => pad + l).join("\n");


function renderList(html, data, page, lang) {
  for (const section of SECTIONS) {
    const open = `<!-- gen:${section} -->`;
    const close = `<!-- /gen:${section} -->`;
    const a = html.indexOf(open);
    const b = html.indexOf(close);
    if (section === "works" && page === "index") continue;
    if (a < 0 || b <= a) throw Error("Missing markers for " + section);

    const lineStart = html.lastIndexOf("\n", a) + 1;
    const pad = html.slice(lineStart, a);
    const entries = data.entries
      .filter((e) => e.section === section && e.pages.includes(page))
      .map((e) => view(e, page));

    const rows = entries.map((e, i) =>
      page === "index" && section === "projects"
        ? indexProject(e, lang, page, i + 1)
        : page === "index"
          ? indexRow(e, lang, page)
          : meRow(e, lang, page),
    );
    const body = rows.map((r) => indentBlock(r, pad)).join("\n");
    html = html.slice(0, a + open.length) + "\n" + body + "\n" + pad + html.slice(b);

    // "NN ENTRIES" counter of this section
    const secAt = html.indexOf(`id="${section}"`);
    const countRe = /(<span class="mono count">)[^<]*(<\/span>)/g;
    countRe.lastIndex = secAt;
    const m = countRe.exec(html);
    if (m) {
      const label = `${String(entries.length).padStart(2, "0")} ${lang === "en" ? "ENTRIES" : "รายการ"}`;
      html = html.slice(0, m.index) + m[1] + label + m[2] + html.slice(m.index + m[0].length);
    }
  }
  return html;
}

const escText = (s) => esc(s).replace(/ /g, "&nbsp;");
const escAttr = (s) => esc(s).replace(/"/g, "&quot;");
function subBlock(b) {
  if (b.type === "text") return `<p>${rich(b.text, "data-link", true)}</p>`;
  if (b.type === "video") {
    return `<div class="box media">
  <div class="ratio">
    <iframe src="https://www.youtube.com/embed/${b.id}${b.query ? "?" + b.query : ""}" title="${escAttr(b.title || "YouTube video player")}" loading="lazy" frameborder="0"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share;"
      allowfullscreen></iframe>
  </div>
</div>`;
  }
  if (b.type === "gallery") {
    const shots = b.images.map((im) => {
      const src = /^https?:\/\//.test(im.src) ? im.src : "../" + im.src;
      return `  <div class="box shot ${im.size}"><img src="${escAttr(src)}" alt="${escAttr(im.alt || "")}" loading="lazy" /></div>`;
    });
    return `<div class="gallery">\n${shots.join("\n")}\n</div>`;
  }
  if (b.type === "embed") return `<div class="box embed">\n${embedMarkup(b.html)}\n</div>`;
  return b.html; // Only exact original flipbook markup passes validation.
}

function subSections(d) {
  return d.sections
    .map((s, i) => {
      const n = String(i + 1).padStart(2, "0");
      const when = s.when ? formatDate({ start: s.when }, d.lang, "index") : s.whenText || "";
      const blocks = s.blocks.map((b) => indentBlock(subBlock(b), "          ")).join("\n");
      return `    <div class="band" id="prj-${n}">
      <div class="frame proj">
        <div class="proj-side">
          <span class="mono">${d.prefix}_${n}</span>
          <h2>${escText(s.heading)}${s.headingLink ? `<a href="${escAttr(s.headingLink)}" target="_blank">${EXT_ICON}</a>` : ""}</h2>${when ? `\n          <span class="mono when">${esc(when)}</span>` : ""}
        </div>
        <div class="proj-main${d.lang === "th" ? " th" : ""}">${blocks ? "\n" + blocks : ""}
        </div>
      </div>
    </div>`;
    })
    .join("\n\n");
}

function subHead(d) {
  const unit = d.countUnit ? ` &middot; ${d.sections.length} ${escText(d.countUnit)}` : "";
  return [
    `<span class="mono fig">SUB_01</span>`,
    `<span class="mono hero-kicker">${escText(d.kicker)}</span>`,
    `<h1 class="name"><span>${escText(d.title)}</span></h1>`,
    `<p class="hero-bio">${escText(d.subtitle || "")}${unit}</p>`,
  ]
    .map((l) => "        " + l)
    .join("\n");
}

const replaceRegion = (html, name, body, pad) => {
  const open = `<!-- gen:${name} -->`;
  const close = `<!-- /gen:${name} -->`;
  const a = html.indexOf(open);
  const b = html.indexOf(close);
  if (a < 0 || b <= a) throw Error("Missing markers for " + name);
  return html.slice(0, a + open.length) + "\n" + body + "\n" + pad + html.slice(b);
};


function renderSub(original, d) {
  let html = replaceRegion(original, "head", subHead(d), "        ");
  html = replaceRegion(html, "sections", subSections(d), "    ");
  html = html.replace(/<title>[^<]*<\/title>/, () => "<title>" + esc(d.title) + " · kz8</title>")
    .replace(/(<meta property="og:title" content=")[^"]*(")/, (_, a, b) => a + escAttr(d.title) + b);
  // Facebook / TikTok embeds need their scripts on the page
  const embeds = d.sections.flatMap((s) => s.blocks).filter((b) => b.type === "embed").map((b) => embedMarkup(b.html)).join("\n");
  if (embeds.includes("fb-post") && !html.includes("connect.facebook.net")) {
    html = html.replace(/<body>/, `<body>\n    <div id="fb-root"></div>\n    <script async defer crossorigin="anonymous" src="https://connect.facebook.net/en_US/sdk.js#xfbml=1&version=v25.0&appId=APP_ID"></script>`);
  }
  if (embeds.includes("tiktok-embed") && !html.includes("tiktok.com/embed.js")) {
    html = html.replace(/<\/body>/, `  <script async src="https://www.tiktok.com/embed.js"></script>\n  </body>`);
  }

  return html;
}

export function imageDims(root, file) {
  try {
    const b = fs.readFileSync(path.join(root, file));
    if (b.toString("ascii", 8, 12) === "WEBP") {
      const t = b.toString("ascii", 12, 16);
      if (t === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
      if (t === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
      if (t === "VP8L") { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
    }
    if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const marker = b[i + 1];
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch {}
  return null;
}

function setThumbnail(root, before, thumb) {
  if (!thumb || getThumbnail(before) === thumb) return before;
  const nl = before.includes("\r\n") ? "\r\n" : "\n";
  const url = escAttr(/^https?:\/\//.test(thumb) ? thumb : `${SITE}/${thumb}`);
  const dims = /^https?:\/\//.test(thumb) ? null : imageDims(root, thumb);
  let html = before;
  if (OG_IMAGE.test(html) || OG_IMAGE_REV.test(html)) {
    html = html.replace(OG_IMAGE, (_, a, __, b) => a + url + b).replace(OG_IMAGE_REV, (_, a, __, b) => a + url + b);
  } else {
    const tag = (indent) => `${indent}<meta property="og:image" content="${url}" />`;
    const anchor =
      /^([ \t]*)<meta\b[^>]*?property="og:title"[^>]*>[^\r\n]*/m.exec(html) ||
      /^([ \t]*)<title>[\s\S]*?<\/title>[^\r\n]*/m.exec(html);
    if (anchor) {
      const at = anchor.index + anchor[0].length;
      html = html.slice(0, at) + nl + tag(anchor[1]) + html.slice(at);
    } else {
      html = html.replace(/^([ \t]*)<\/head>/im, (_, indent) => `${tag(indent + "  ")}${nl}${indent}</head>`);
    }
  }
  html = html.replace(/(<link\b[^>]*?rel="image_src"[^>]*?href=")([^"]*)(")/, (_, a, __, b) => a + url + b);
  if (dims) {
    html = html.replace(/(<meta\b[^>]*?property="og:image:width"[^>]*?content=")([^"]*)(")/, (_, a, __, b) => a + dims.w + b);
    html = html.replace(/(<meta\b[^>]*?property="og:image:height"[^>]*?content=")([^"]*)(")/, (_, a, __, b) => a + dims.h + b);
  }
  return html;
}

export function render(source, root, data) {
  const read = file => fs.readFileSync(path.join(source, file), "utf8");
  const files = new Map();
  for (const {file, lang, page} of PAGES) {
    files.set(file, setThumbnail(root, renderList(read(file), data, page, lang), data.pages[page].thumbnail));
  }
  for (const [name, sub] of Object.entries(data.subs)) {
    const file = "me/" + name + ".html";
    const base = name.replace(/_th$/, "");
    const template = Object.hasOwn(seed.subs, name) ? read(file) :
      read(sub.lang === "th" ? "me/msccoop_th.html" : "me/msccoop.html").replaceAll("msccoop", base);
    let html = renderSub(template, sub);
    if (!Object.hasOwn(data.subs, sub.lang === "th" ? base : base + "_th")) {
      html = html.replace(/<a href="https:\/\/812003\.xyz\/me\/[\w-]+"\s*>\s*<span class="lang-[^"]+">.*?<\/span><\/a\s*>/, "");
    }
    files.set(file, setThumbnail(root, html, sub.thumbnail));
  }
  for (const [lang, value] of Object.entries(data.bio)) {
    const th = lang === "th";
    files.set(th ? "fragments/bio-th.html" : "fragments/bio.html",
      '<span class="profile-desc' + (th ? " th-txt" : "") + '">' + rich(value, "data-link-888888") + '</span>\n');
  }
  for (const [file, thumbnail] of Object.entries(data.overrides)) {
    if (fs.existsSync(path.join(source, file))) files.set(file, setThumbnail(root, read(file), thumbnail));
  }
  return files;
}
