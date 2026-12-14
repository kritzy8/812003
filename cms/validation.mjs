import fs from "node:fs";

export const seed = JSON.parse(fs.readFileSync(new URL("./seed.json", import.meta.url)));
const originalBlocks = Object.values(seed.subs).flatMap(page => page.sections.flatMap(s => s.blocks));
const originals = type => new Set(originalBlocks.filter(b => b.type === type).map(b => b.html));
const embeds = originals("embed");
const flipbooks = originals("html");

// Preserve imported posts. New pasted embeds contribute only the provider URL.
export function embedMarkup(code) {
  if (embeds.has(code)) return code;
  const fb = code.match(/https:\/\/(?:www\.)?facebook\.com\/[\w.%-]+\/posts\/[\w-]+/);
  if (fb) return '<div class="fb-post" data-href="' + fb[0] + '" data-width="500"></div>';
  const tt = code.match(/https:\/\/www\.tiktok\.com\/@[\w.]+\/video\/(\d+)/);
  if (tt) return '<blockquote class="tiktok-embed" cite="' + tt[0] + '" data-video-id="' + tt[1] + '"><section></section></blockquote>';
  return null;
}

const SECTIONS = ["experience", "projects", "contributions", "works"];
const PAGES = ["index", "me"];

const SIZES = ["s-small", "s-small-sq", "s-medium", "s-medium-sq", "s-medium-t", "s-large", "s-large-sq", "s-xlarge"];
export const IMG_EXT = [".webp", ".jpg", ".jpeg", ".png", ".gif", ".avif"];
export const nameOk = (n) => typeof n === "string" && n.length <= 80 && /^[a-z0-9][a-z0-9_-]*$/.test(n || "");

export const thumbOk = (s) => typeof s === "string" && !s.includes("..") && (/^img\/[\w./ -]+$/.test(s) || /^https?:\/\/[^\s"<>]+$/.test(s));

function validDate(s) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(s);
  if (!m || typeof s !== "string") return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : 1];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return mo >= 1 && mo <= 12 && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}
const full = (s) => (s.length === 7 ? s + "-01" : s);

export function validate(entries) {
  const errors = [];
  if (!Array.isArray(entries)) return ["entries must be a list"];
  const ids = new Set();
  const slug = /^[a-z0-9_-]+$/;
  const url = /^https?:\/\/[^\s"<>]+$/;
  entries.forEach((e, i) => {
    const name = `Entry ${i + 1} (${e?.id ?? "?"})`;
    const bad = (m) => errors.push(`${name}: ${m}`);
    if (!e || typeof e !== "object") return bad("not an object");
    if (typeof e.id !== "string" || !slug.test(e.id)) bad("id must be lowercase letters, numbers, - or _");
    else if (ids.has(e.id)) bad("duplicate id");
    ids.add(e.id);
    if (!SECTIONS.includes(e.section)) bad("unknown section");
    if (!Array.isArray(e.pages) || !e.pages.length || e.pages.some((p) => !PAGES.includes(p))) bad("choose at least one page");
    if (!e.title?.en?.trim() || !e.title?.th?.trim()) bad("title is needed in English and Thai");
    if (!validDate(e.start || "")) bad("start date is not valid");
    if (e.end !== undefined && e.end !== "now") {
      if (!validDate(e.end)) bad("end date is not valid");
      else if (validDate(e.start || "") && full(e.end) < full(e.start)) bad("end date is before the start date");
    }
    if (e.section === "works" && e.pages?.includes("index")) bad("Previous works are only displayed on Me.");
    for (const lang of ["en", "th"]) {
      if (e.desc?.[lang] !== undefined && typeof e.desc[lang] !== "string") bad("description must be text");
      if (e.me?.title?.[lang] !== undefined && typeof e.me.title[lang] !== "string") bad("Me title must be text");
    }
    if (e.me?.start !== undefined && !validDate(e.me.start)) bad("invalid Me start date");
    if (e.me?.end && e.me.end !== "now" && !validDate(e.me.end)) bad("invalid Me end date");
    if (e.link && !url.test(e.link)) bad("link must start with http:// or https://");
    if (e.me?.link && !url.test(e.me.link)) bad("me-page link must start with http:// or https://");
    if (e.subpage) {
      for (const l of ["en", "th"]) {
        if (!nameOk(e.subpage[l])) bad(`subpage (${l}) must be a file name like msccoop_th`);
      }
    }
  });
  return errors;
}

export function validateSub(d) {
  const errors = [];
  const bad = (m) => errors.push(m);
  if (!d || typeof d !== "object") return ["bad data"];
  if (!["en", "th"].includes(d.lang)) bad("language must be en or th");
  if (typeof d.kicker !== "string" || !d.kicker.trim()) bad("the small label above the title is empty");
  if (typeof d.title !== "string" || !d.title.trim()) bad("the page title is empty");
  if (typeof d.subtitle !== "string") bad("subtitle must be text");
  if (d.countUnit !== undefined && typeof d.countUnit !== "string") bad("counter word must be text");
  if (!["PRJ", "POST", "SEC"].includes(d.prefix)) bad("unknown section label style");
  if (d.thumbnail !== undefined && !thumbOk(d.thumbnail)) bad("the link-preview image is not valid");
  if (!Array.isArray(d.sections)) return [...errors, "sections must be a list"];
  d.sections.forEach((s, i) => {
    const at = `Section ${i + 1}`;
    if (typeof s.heading !== "string" || !s.heading.trim()) bad(`${at}: heading is empty`);
    if (s.when && !validDate(s.when)) bad(`${at}: date is not valid`);
    if (s.whenText !== undefined && typeof s.whenText !== "string") bad(`${at}: date label must be text`);
    if (s.headingLink && !/^https?:\/\/[^\s"<>]+$/.test(s.headingLink)) bad(`${at}: heading link must start with http:// or https://`);
    if (!Array.isArray(s.blocks)) return bad(`${at}: blocks must be a list`);
    s.blocks.forEach((b, j) => {
      const bt = `${at}, block ${j + 1}`;
      if (b.type === "text") { if (typeof b.text !== "string" || !b.text.trim()) bad(`${bt}: text is empty`); }
      else if (b.type === "video") {
        if (b.title !== undefined && typeof b.title !== "string") bad(`${bt}: video title must be text`);
        if (!/^[\w-]{6,20}$/.test(b.id || "")) bad(`${bt}: not a valid YouTube video`);
        if (b.query && !/^si=[\w-]+$/.test(b.query)) bad(`${bt}: bad video options`);
      } else if (b.type === "gallery") {
        if (!Array.isArray(b.images) || !b.images.length) bad(`${bt}: the photo group has no photos`);
        else for (const im of b.images) {
          if (typeof im.src !== "string" || !im.src || im.src.includes("..") || !(/^https?:\/\/[^\s"<>]+$/.test(im.src) || /^img\/[\w./ -]+$/.test(im.src))) bad(`${bt}: a photo path is not valid`);
          if (!SIZES.includes(im.size)) bad(`${bt}: unknown photo size`);
          if (im.alt !== undefined && typeof im.alt !== "string") bad(`${bt}: alt text must be text`);
        }
      } else if (b.type === "embed" || b.type === "html") {
        if (typeof b.html !== "string" || !b.html.trim()) bad(`${bt}: the code is empty`);
        else if (b.type === "html" && !flipbooks.has(b.html)) bad(bt + ": only the imported flipbook HTML is supported");
        else if (b.type === "embed" && !embedMarkup(b.html)) bad(bt + ": use a Facebook post URL or a TikTok video URL");
      } else bad(`${bt}: unknown block type`);
    });
  });
  return errors;
}
