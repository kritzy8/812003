
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) n.append(k);
  return n;
};
const SECTIONS = [
  ["experience", "Experiences", "briefcase"], ["projects", "Personal projects", "lightbulb"],
  ["contributions", "Contributions", "people-group"], ["works", "Previous works", "images"],
];
const state = { entries: [], subpages: [], section: "experience", dirty: false, editing: null, view: "lists" };
const sub = { name: null, data: null, dirty: false, newImages: [] };
const open = new WeakSet();
const ic = (name) => el("i", { className: "fa-solid fa-" + name });
const iconBtn = (icon, label, props = {}) => {
  const b = el("button", { type: "button", ...props });
  if (icon) b.append(ic(icon));
  if (label) b.append(el("span", { textContent: label }));
  return b;
};

// Dashed boxes get the same four corner handles as on the website.
const corners = (n) => {
  for (const pos of ["tl", "tr", "bl", "br"]) n.append(el("i", { className: "corner " + pos }));
  return n;
};
document.querySelectorAll(".box").forEach(corners);
document.addEventListener("click", (ev) => { const d = $("pv"); if (d.open && !d.contains(ev.target)) d.open = false; });

// Light / dark: same saved setting as the website (it is served from this same address).
try { if (localStorage.getItem("lightMode") === "enable") document.body.classList.add("light-theme"); } catch {}
$("theme").onclick = () => {
  const on = document.body.classList.toggle("light-theme");
  try { localStorage.setItem("lightMode", on ? "enable" : null); } catch {}
};

function banner(kind, title, lines) {
  const b = $("banner"); b.replaceChildren();
  const box = corners(el("div", { className: "banner " + kind }, el("h2", {}, ic(kind === "ok" ? "circle-check" : "circle-exclamation"), title)));
  if (lines?.length) box.append(el("ul", {}, ...lines.map((l) => el("li", { textContent: l }))));
  b.append(box);
  scrollTo({ top: 0, behavior: "smooth" });
}
$("toTop").onclick = () => scrollTo({top:0});
let revision;
async function request(url, opts = {}) {
  const write = opts.method === "POST";
  if (write) opts.headers = {...opts.headers, "If-Match": String(revision)};
  const response = await fetch(url, opts);
  const id = response.headers.get("X-Revision");
  if (response.ok && id && (write || url === "/admin/api/content")) revision = id;
  if (!response.ok && !write) {
    const message = (await response.json()).errors[0];
    banner("err", message);
    throw Error(message);
  }
  return response;
}
const post = (url, body, opts = {}) => request(url, {
  method: "POST", headers: { "Content-Type": "application/json", "X-Admin": "1" },
  body: JSON.stringify(body), ...opts,
}).then((r) => r.json());

let bioDirty = false;
const pg = { data: null, dirty: false, newImages: [] };
window.addEventListener("beforeunload", (ev) => { if (state.dirty || sub.dirty || pg.dirty || bioDirty) { ev.preventDefault(); ev.returnValue = ""; } });
const leaveOk = () => !((sub.dirty && view() === "edit") || (pg.dirty && view() === "pages")) || confirm("This page has changes you haven't saved. Leave without saving?");
const view = () => state.view;

function showView(v) {
  $("banner").replaceChildren();
  state.view = v;
  $("navBio").setAttribute("aria-current",v === "bio" ? "page" : "false");
  $("navHistory").setAttribute("aria-current",v === "history" ? "page" : "false");
  for (const id of ["lists", "subs", "edit", "pages", "files", "bio", "history"]) $("view-" + id).classList.toggle("on", id === v);
  $("navFiles").setAttribute("aria-current", v === "files" ? "page" : "false");
  $("navLists").setAttribute("aria-current", v === "lists" ? "page" : "false");
  $("navSubs").setAttribute("aria-current", v === "subs" || v === "edit" ? "page" : "false");
  $("navPages").setAttribute("aria-current", v === "pages" ? "page" : "false");
  $("save").classList.toggle("hide", v !== "lists");
  $("dirty").classList.toggle("hide", v !== "lists");
}
$("navLists").onclick = () => { if (leaveOk()) { sub.dirty = false; pg.dirty = false; showView("lists"); } };
$("navSubs").onclick = () => { if (leaveOk()) { sub.dirty = false; pg.dirty = false; loadSubs(); } };
$("navPages").onclick = () => { if (leaveOk()) { sub.dirty = false; pg.dirty = false; loadPages(); } };

/* =========================================================
   LISTS (home page and Me page entries)
   ========================================================= */
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function showDate(e) {
  const f = (s) => { const [y, m, d] = s.split("-"); return `${d ? Number(d) + " " : ""}${MONTHS[m - 1]} ${y}`; };
  if (!e.end) return f(e.start);
  return `${f(e.start)} – ${e.end === "now" ? "present" : f(e.end)}`;
}
function setDirty(v) {
  state.dirty = v;
  $("save").disabled = !v;
  $("dirty").textContent = v ? "Unsaved changes" : "";
}
function renderTabs() {
  const tabs = $("tabs"); tabs.replaceChildren();
  for (const [id, label, icon] of SECTIONS) {
    const n = state.entries.filter((e) => e.section === id).length;
    const b = el("button", { className: "tab", type: "button" }, ic(icon), label, el("span", { className: "n", textContent: n }));
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(id === state.section));
    b.onclick = () => { state.section = id; render(); };
    tabs.append(b);
  }
}
function render() {
  renderTabs();
  const list = $("list"); list.replaceChildren();
  const items = state.entries.map((e, i) => ({ e, i })).filter((x) => x.e.section === state.section);
  $("hint").textContent = "Order here = order on the website.";
  const at = SECTIONS.findIndex(([id]) => id === state.section);
  $("vNum").textContent = String(at + 1).padStart(2, "0");
  $("vTitle").replaceChildren(ic(SECTIONS[at][2]), " " + SECTIONS[at][1]);
  $("vSlug").textContent = "/ " + state.section;
  $("vCount").textContent = String(items.length).padStart(2, "0") + " ENTRIES";
  if (!items.length) list.append(el("div", { className: "empty", textContent: "Nothing here yet." }));
  items.forEach(({ e, i }, pos) => {
    const meta = el("div", { className: "m" });
    for (const p of e.pages) meta.append(el("span", { className: "chip", textContent: p === "index" ? "Home" : "Me" }));
    if (e.subpage) meta.append(el("span", { className: "chip" }, ic("link"), "subpage"));
    const up = iconBtn("arrow-up", "", { className: "small", title: "Move up", disabled: pos === 0 });
    const down = iconBtn("arrow-down", "", { className: "small", title: "Move down", disabled: pos === items.length - 1 });
    up.onclick = () => move(i, items[pos - 1].i);
    down.onclick = () => move(i, items[pos + 1].i);
    const edit = iconBtn("pen", "Edit", { className: "small" });
    edit.onclick = () => openForm(i);
    const del = iconBtn("trash", "Delete", { className: "small danger" });
    del.onclick = () => {
      if (confirm(`Delete “${e.title.en}”? It is removed when you press Save.`)) {
        state.entries.splice(i, 1); setDirty(true); render();
      }
    };
    list.append(el("div", { className: "row" },
      el("div", { className: "mono when", textContent: showDate(e) }),
      el("div", {}, el("h3", { textContent: e.title.en }), meta),
      el("div", { className: "acts" }, up, down, edit, del)));
  });
}
function move(a, b) {
  [state.entries[a], state.entries[b]] = [state.entries[b], state.entries[a]];
  setDirty(true); render();
}

function conv(v, prec) {
  if (!v) return "";
  if (prec === "day") return v.length === 7 ? v + "-01" : v;
  return v.slice(0, 7);
}
function setDateInputs(prec) {
  const type = prec === "day" ? "date" : "month";
  for (const id of ["f-start", "f-end"]) { const v = $(id).value; $(id).type = type; $(id).value = conv(v, prec); }
}
function syncEnd() { $("endWrap").classList.toggle("hide", $("f-endmode").value !== "date"); }
function syncSubWarn() {
  const msgs = [];
  for (const l of ["en", "th"]) {
    const v = $("f-sub-" + l).value.trim();
    if (v && !state.subpages.includes(v)) msgs.push(`There is no subpage called “${v}” yet. Create it in the Subpages tab first.`);
  }
  $("subWarn").textContent = msgs.join(" ");
}
$("f-prec").onchange = () => setDateInputs($("f-prec").value);
$("f-endmode").onchange = syncEnd;
$("f-sub-en").oninput = $("f-sub-th").oninput = syncSubWarn;

function syncPlacement() {
  const works = $("f-section").value === "works";
  $("f-p-index").disabled = works;
  if (works) { $("f-p-index").checked = false; $("f-p-me").checked = true; }
}
$("f-section").onchange = syncPlacement;
function openForm(index) {
  state.editing = index;
  const e = index === null ? null : state.entries[index];
  $("dlgTitle").textContent = e ? "Edit entry" : "New entry";
  $("formErr").textContent = "";
  $("f-section").value = e ? e.section : state.section;
  $("f-p-index").checked = e ? e.pages.includes("index") : true;
  $("f-p-me").checked = e ? e.pages.includes("me") : true;
  syncPlacement();
  $("f-title-en").value = e?.title.en || ""; $("f-title-th").value = e?.title.th || "";
  $("f-desc-en").value = e?.desc?.en || ""; $("f-desc-th").value = e?.desc?.th || "";
  const prec = e && e.start.length === 10 ? "day" : "month";
  $("f-prec").value = prec;
  $("f-start").type = $("f-end").type = prec === "day" ? "date" : "month";
  $("f-start").value = e?.start || "";
  $("f-endmode").value = !e || !e.end ? (e ? "none" : "date") : e.end === "now" ? "now" : "date";
  $("f-end").value = e && e.end && e.end !== "now" ? e.end : "";
  syncEnd();
  $("f-link").value = e?.link || "";
  $("f-sub-en").value = e?.subpage?.en || ""; $("f-sub-th").value = e?.subpage?.th || "";
  $("f-m-title-en").value = e?.me?.title?.en || ""; $("f-m-title-th").value = e?.me?.title?.th || "";
  $("f-m-link").value = e?.me?.link || "";
  document.querySelector("#dlg details").open = !!(e?.me && (e.me.title || e.me.link));
  syncSubWarn();
  $("dlg").showModal();
  $("f-title-en").focus();
}
$("add").onclick = () => openForm(null);
$("cancel").onclick = () => $("dlg").close();

function makeId(title) {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 24) || "entry";
  let id = base, n = 2;
  while (state.entries.some((x, i) => x.id === id && i !== state.editing)) id = base + n++;
  return id;
}

$("form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const orig = state.editing === null ? {} : state.entries[state.editing];
  const v = (id) => $(id).value.trim();
  const pages = ["index", "me"].filter((p) => $("f-p-" + p).checked);
  const err = [];
  if (!pages.length) err.push("Choose at least one page to show it on.");
  if (!v("f-title-en") || !v("f-title-th")) err.push("Fill in the title in both English and Thai.");
  if (!v("f-start")) err.push("Set a start date.");
  const mode = $("f-endmode").value;
  if (mode === "date" && !v("f-end")) err.push("Set an end date, or choose another option.");
  if (mode === "date" && v("f-end") && v("f-start") && v("f-end") < v("f-start")) err.push("The end date is before the start date.");
  if ((v("f-sub-en") && !v("f-sub-th")) || (!v("f-sub-en") && v("f-sub-th"))) err.push("Fill both subpage names, or leave both empty.");
  for (const id of ["f-link", "f-m-link"]) if (v(id) && !/^https?:\/\/\S+$/.test(v(id))) err.push("Links must start with http:// or https://");
  if (err.length) { $("formErr").textContent = err.join(" "); return; }

  const entry = { ...orig };
  entry.id = orig.id || makeId(v("f-title-en"));
  entry.section = $("f-section").value;
  entry.pages = pages;
  entry.start = v("f-start");
  if (mode === "none") delete entry.end; else entry.end = mode === "now" ? "now" : v("f-end");
  entry.title = { en: v("f-title-en"), th: v("f-title-th") };
  if (v("f-desc-en") || v("f-desc-th")) entry.desc = { en: v("f-desc-en"), th: v("f-desc-th") }; else delete entry.desc;
  if (v("f-link")) entry.link = v("f-link"); else delete entry.link;
  if (v("f-sub-en")) entry.subpage = { en: v("f-sub-en"), th: v("f-sub-th") }; else delete entry.subpage;
  const me = { ...(orig.me || {}) };
  const mt = {};
  if (v("f-m-title-en")) mt.en = v("f-m-title-en");
  if (v("f-m-title-th")) mt.th = v("f-m-title-th");
  if (Object.keys(mt).length) me.title = mt; else delete me.title;
  if (v("f-m-link")) me.link = v("f-m-link"); else delete me.link;
  if (Object.keys(me).length) entry.me = me; else delete entry.me;

  if (state.editing === null) state.entries.push(entry); else state.entries[state.editing] = entry;
  state.section = entry.section;
  setDirty(true);
  $("dlg").close();
  render();
});

$("save").onclick = async () => {
  $("save").disabled = true;
  try {
    const snapshot = JSON.stringify(state.entries);
    const j = await post("/admin/api/save", { entries: state.entries });
    if (!j.ok) { banner("err", "Not saved", j.errors || [j.log || "Something went wrong."]); $("save").disabled = false; return; }
    setDirty(snapshot !== JSON.stringify(state.entries));
    if (j.changed.length) banner("ok", "Published", j.changed);
    else banner("ok", "Saved. The live pages are up to date.");
  } catch {
    banner("err", "Could not reach the admin server", ["Check your connection and try again."]);
    $("save").disabled = false;
  }
};

/* =========================================================
   SUBPAGES
   ========================================================= */
async function loadSubs() {
  const d = await request("/admin/api/subpages").then((r) => r.json());
  const list = $("subList"); list.replaceChildren();
  state.subpages = d.pages.filter(p=>p.published).map((p) => p.name);
  $("subCount").textContent = String(d.pages.length).padStart(2, "0") + " PAGES";
  fillSubNames();
  for (const p of d.pages) {
    const meta = el("div", { className: "m" },
      el("span", { className: "chip", textContent: p.lang === "th" ? "Thai" : "English" }),
      el("span", { textContent: `${p.sections} section${p.sections === 1 ? "" : "s"}, ${p.blocks} block${p.blocks === 1 ? "" : "s"}` }));
    const edit = iconBtn("pen", "Edit", { className: "small primary" });
    edit.onclick = () => openSub(p.name);
    meta.append(el("span", {className:"chip",textContent:p.draft ? (p.published ? "Unpublished edits" : "Draft") : "Live"}));
    const remove = iconBtn("trash","Delete",{className:"small danger"});
    remove.onclick = async () => {
      if (!confirm("Remove “" + p.title + "” and its draft from the site?")) return;
      const result = await post("/admin/api/subpage/delete", {name:p.name});
      if (!result.ok) return banner("err","Could not remove page",result.errors);
      await loadSubs();
    };
    list.append(el("div", { className: "row" }, el("div", { className: "mono when", textContent: `me/${p.name}.html` }), el("div", {}, el("h3", { textContent: p.title }), meta), el("div", { className: "acts" }, edit, remove)));
  }
  showView("subs");
}
function fillSubNames() {
  const dl = $("subNames"); dl.replaceChildren();
  for (const n of state.subpages) dl.append(el("option", { value: n }));
}

$("newSub").onclick = () => { $("newErr").textContent = ""; $("newForm").reset(); $("newDlg").showModal(); $("n-name").focus(); };
$("newCancel").onclick = () => $("newDlg").close();
$("newForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const name = $("n-name").value.trim().toLowerCase();
  const tEn = $("n-title-en").value.trim(), tTh = $("n-title-th").value.trim();
  const both = $("n-th").checked;
  if (!name || !tEn || (both && !tTh)) { $("newErr").textContent = "Fill in the file name and the title" + (both ? " in both languages." : "."); return; }
  const r = await post("/admin/api/subpage/create", { name, title:tEn, thai:both ? tTh : undefined });
  if (!r.ok) { $("newErr").textContent = r.errors.join(" "); return; }
  $("newDlg").close();
  await openSub(name);
  banner("ok", both ? "English and Thai drafts created. Publish each when ready." : "Draft created.");
});

async function openSub(name) {
  const d = await request("/admin/api/subpage?name=" + encodeURIComponent(name)).then((r) => r.json());
  sub.name = name; sub.data = d.data; sub.draft = d.draft; sub.published = d.published; sub.dirty = false; sub.newImages = [];
  showView("edit");
  renderEdit();
}
$("back").onclick = () => { if (leaveOk()) { sub.dirty = false; loadSubs(); } };
function markSub() { sub.dirty = true; $("draft").disabled = false; $("eSave").disabled = false; $("eDirty").textContent = "Unsaved changes"; }

const field = (label, input, note) => el("label", {}, el("span", { className: "l", textContent: label }), input, ...(note ? [el("span", { className: "note", textContent: note })] : []));
const text = (value, oninput, props = {}) => { const i = el("input", { type: "text", value: value ?? "", ...props }); i.oninput = () => { oninput(i.value); markSub(); }; return i; };
const area = (value, oninput, props = {}) => {
  const t = el("textarea", { value: value ?? "", ...props });
  const fit = () => { t.rows = Math.max(3, Math.min(14, Math.ceil(t.value.length / 85) + t.value.split("\n").length)); };
  t.oninput = () => { oninput(t.value); markSub(); fit(); };
  fit();
  return t;
};
const ibtn = (label, title, fn, props = {}) => { const b = iconBtn(props.icon, label, { className: "small " + (props.cls || ""), title, disabled: !!props.disabled }); b.onclick = fn; return b; };
const swap = (arr, i, j) => { [arr[i], arr[j]] = [arr[j], arr[i]]; markSub(); renderEdit(); };

const SIZE_LABELS = { "s-small": "Small", "s-small-sq": "Small square", "s-medium": "Medium", "s-medium-sq": "Medium square", "s-medium-t": "Medium tall", "s-large": "Large", "s-large-sq": "Large square", "s-xlarge": "Extra large" };
const imgUrl = (src) => (/^https?:/.test(src) ? src : "/" + src);

function ytId(v) {
  v = v.trim();
  const m = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([\w-]{11})/.exec(v);
  if (m) return m[1];
  return /^[\w-]{11}$/.test(v) ? v : null;
}

function renderEdit() {
  const d = sub.data;
  const scrollY = window.scrollY;
  $("eName").textContent = `me/${sub.name}.html`;
  $("ePrev").href = $("ePrev").dataset.site + "/me/" + sub.name;
  $("ePrev").classList.toggle("hide",!sub.published);
  $("draft").disabled = !sub.dirty;
  $("eSave").disabled = !sub.dirty && !sub.draft;
  $("eDirty").textContent = sub.dirty ? "Unsaved changes" : sub.draft ? "Draft" : "Live";
  const root = $("editor"); root.replaceChildren();

  // page info
  const prefix = el("select", {});
  for (const [v, l] of [["PRJ", "PRJ_01, PRJ_02…"], ["POST", "POST_01, POST_02…"], ["SEC", "SEC_01, SEC_02…"]]) prefix.append(el("option", { value: v, textContent: l, selected: d.prefix === v }));
  prefix.onchange = () => { d.prefix = prefix.value; markSub(); };
  root.append(corners(el("div", { className: "card box" },
    el("div", { className: "two" },
      field("Small label above the title", text(d.kicker, (v) => (d.kicker = v))),
      field("Section label style", prefix)),
    field("Page title", text(d.title, (v) => (d.title = v))),
    el("div", { className: "two" },
      field("Line under the title (dates)", text(d.subtitle, (v) => (d.subtitle = v))),
      field("Counter word (optional)", text(d.countUnit, (v) => (d.countUnit = v)), "e.g. “projects” adds “· 17 projects” after the line.")),
    el("div", { className: "lblcol" },
      el("span", { className: "lbl-m", textContent: "Link preview image (shown when this page is shared)" }),
      thumbPicker(() => d.thumbnail || "img/preview/me.webp", (src) => { d.thumbnail = src; markSub(); }, (src) => sub.newImages.push(src),
        () => ({ title: d.title.split(",")[0].replace(/\[|\]/g, ""), left: d.kicker, right: d.lang === "th" ? "TH" : "", footer: "812003.xyz/me/" + sub.name, theme: "dark" }))),
  )));

  // sections
  d.sections.forEach((s, si) => root.append(sectionEl(d, s, si)));
  const addSec = iconBtn("plus", "Add section");
  addSec.onclick = () => { const s = { heading: "", blocks: [{ type: "text", text: "" }] }; d.sections.push(s); open.add(s); markSub(); renderEdit(); scrollTo(0, document.body.scrollHeight); };
  root.append(addSec);
  window.scrollTo(0, scrollY);
}

function sectionEl(d, s, si) {
  const det = el("details", { className: "sec" });
  det.open = open.has(s) || d.sections.length <= 2;
  det.ontoggle = () => (det.open ? open.add(s) : open.delete(s));
  const title = el("span", { className: "st", textContent: s.heading || "(no heading yet)" });
  det.append(el("summary", {},
    el("span", { className: "sn", textContent: `${d.prefix}_${String(si + 1).padStart(2, "0")}` }), title,
    el("span", { className: "chip", textContent: `${s.blocks.length} block${s.blocks.length === 1 ? "" : "s"}` })));
  const body = el("div", { className: "secbody" });

  const whenIn = el("input", { type: s.when && s.when.length === 7 ? "month" : "date", value: s.when || "" });
  whenIn.oninput = () => { if (whenIn.value) s.when = whenIn.value; else delete s.when; markSub(); };
  const heading = text(s.heading, (v) => { s.heading = v; title.textContent = v || "(no heading yet)"; });
  const link = el("input", { type: "url", value: s.headingLink || "", placeholder: "https://" });
  link.oninput = () => { if (link.value.trim()) s.headingLink = link.value.trim(); else delete s.headingLink; markSub(); };

  body.append(
    el("div", { className: "two" }, field("Heading", heading), field("Date (optional)", whenIn)),
    field("Small link icon after the heading (optional)", link),
  );
  s.blocks.forEach((b, bi) => body.append(blockEl(s, b, bi)));

  const add = (b) => () => { s.blocks.push(b()); open.add(s); markSub(); renderEdit(); };
  body.append(el("div", { className: "addrow" },
    el("span", { className: "lbl", textContent: "Add:" }),
    ibtn("Text", "Add a paragraph", add(() => ({ type: "text", text: "" })), { icon: "align-left" }),
    ibtn("Video", "Add a YouTube video", add(() => ({ type: "video", id: "", title: "" })), { icon: "circle-play" }),
    ibtn("Photos", "Add a group of photos", add(() => ({ type: "gallery", images: [] })), { icon: "image" }),
    ibtn("Embed", "Add a Facebook or TikTok post", add(() => ({ type: "embed", html: "" })), { icon: "code" }),
    el("span", { className: "grow" }),
    ibtn("Section", "Move section up", () => swap(d.sections, si, si - 1), { disabled: si === 0, icon: "arrow-up" }),
    ibtn("Section", "Move section down", () => swap(d.sections, si, si + 1), { disabled: si === d.sections.length - 1, icon: "arrow-down" }),
    ibtn("Delete section", "Delete this section", () => { if (confirm("Delete this whole section?")) { d.sections.splice(si, 1); markSub(); renderEdit(); } }, { cls: "danger", icon: "trash" }),
  ));
  det.append(body);
  return corners(el("div", { className: "box sec-wrap" }, det)); // corners can't live inside <details>
}

function blockEl(s, b, bi) {
  const names = { text: "Text", video: "YouTube video", gallery: "Photos", embed: "Pasted embed code", html: "Raw HTML (advanced)" };
  const head = el("div", { className: "bh" }, el("span", { className: "bt" }, ic({ text: "align-left", video: "circle-play", gallery: "image", embed: "code", html: "file-code" }[b.type] || "square"), names[b.type] || b.type),
    ibtn("", "Move up", () => swap(s.blocks, bi, bi - 1), { disabled: bi === 0, icon: "arrow-up" }),
    ibtn("", "Move down", () => swap(s.blocks, bi, bi + 1), { disabled: bi === s.blocks.length - 1, icon: "arrow-down" }),
    ibtn("", "Delete block", () => { s.blocks.splice(bi, 1); markSub(); renderEdit(); }, { cls: "danger", icon: "trash" }));
  const card = el("div", { className: "blk" }, head);

  if (b.type === "text") {
    card.append(area(b.text, (v) => (b.text = v), { placeholder: "Write a paragraph. Use **bold** or [text](https://link)." }));
  } else if (b.type === "video") {
    const note = el("span", { className: "note", textContent: b.id ? "Video: youtu.be/" + b.id : "Paste a YouTube link." });
    const url = el("input", { type: "text", placeholder: "https://www.youtube.com/watch?v=…", value: b.id ? "https://youtu.be/" + b.id : "" });
    url.oninput = () => {
      const id = ytId(url.value);
      if (id) { if (id !== b.id) delete b.query; b.id = id; note.textContent = "Video: youtu.be/" + id; note.style.color = ""; }
      else { b.id = ""; note.textContent = "That doesn't look like a YouTube link."; note.style.color = "var(--danger)"; }
      markSub();
    };
    card.append(field("YouTube link", url), note, field("Video title (for screen readers)", text(b.title, (v) => (b.title = v))));
  } else if (b.type === "gallery") {
    card.append(el("div", { className: "note", textContent: "Photos in one group sit side by side." }));
    b.images.forEach((im, ii) => {
      const size = el("select", {});
      for (const [v, l] of Object.entries(SIZE_LABELS)) size.append(el("option", { value: v, textContent: l, selected: im.size === v }));
      size.onchange = () => { im.size = size.value; markSub(); };
      card.append(el("div", { className: "img" },
        el("img", { src: imgUrl(im.src), alt: "" }),
        el("div", {}, text(im.alt, (v) => (im.alt = v), { placeholder: "Describe the photo (optional)" }), el("div", { className: "path", textContent: im.src })),
        size,
        el("div", { className: "acts" },
          ibtn("", "Move earlier", () => swap(b.images, ii, ii - 1), { disabled: ii === 0, icon: "arrow-left" }),
          ibtn("", "Move later", () => swap(b.images, ii, ii + 1), { disabled: ii === b.images.length - 1, icon: "arrow-right" }),
          ibtn("", "Remove photo", () => { b.images.splice(ii, 1); markSub(); renderEdit(); }, { cls: "danger", icon: "xmark" }))));
    });
    const up = el("input", { type: "file", accept: "image/*", multiple: true, className: "hide" });
    up.onchange = () => uploadInto(b, [...up.files]);
    card.append(el("div", { className: "addrow" }, ibtn("Upload photos", "Add photos from this computer", () => up.click(), { icon: "upload" }), ibtn("Choose from site", "Reuse a photo already on the site", () => pickInto(b), { icon: "images" }), up));
  } else {
    card.append(
      el("div", { className: "note", textContent: b.type === "embed" ? "Paste a Facebook post or TikTok video URL." : "Imported flipbook. The original markup is read-only." }),
      area(b.html, (v) => (b.html = v), { className: "code", readOnly:b.type === "html" }));
  }
  return card;
}

async function uploadInto(block, files) {
  const failed = [];
  for (const f of files) {
    try {
      const r = await request("/admin/api/upload?name=" + encodeURIComponent(f.name), { method: "POST", headers: { "X-Admin": "1" }, body: f }).then((x) => x.json());
      if (!r.ok) { failed.push(f.name + ": " + (r.errors || []).join(" ")); continue; }
      block.images.push({ src: r.src, size: "s-medium", alt: "" });
      sub.newImages.push(r.src);
    } catch { failed.push(f.name + ": upload failed"); }
  }
  markSub(); renderEdit();
  if (failed.length) banner("err", "Some photos were not added", failed);
}

// Photo picker. kind: "me" (photos inside subpages) or "preview" (link-preview images). multi: pick several.
let pickDone = null, pickMulti = true; const picked = new Set();
async function openPicker(kind, multi, done) {
  pickDone = done; pickMulti = multi; picked.clear();
  const d = await request("/admin/api/images?kind=" + kind).then((r) => r.json());
  const grid = $("pickGrid"); grid.replaceChildren();
  const upd = () => ($("pickCount").textContent = picked.size ? picked.size + " selected" : "");
  for (const im of d.images) {
    const b = el("button", { type: "button", title: im.name }, el("img", { src: "/" + im.src, loading: "lazy", alt: "" }), el("span", { textContent: im.name }));
    b.onclick = () => {
      if (picked.has(im.src)) { picked.delete(im.src); b.classList.remove("sel"); }
      else {
        if (!pickMulti) { picked.clear(); grid.querySelectorAll(".sel").forEach((x) => x.classList.remove("sel")); }
        picked.add(im.src); b.classList.add("sel");
      }
      upd();
    };
    grid.append(b);
  }
  $("pickTitle").textContent = multi ? "Choose photos already on your site" : "Choose an image already on your site";
  upd(); $("pickDlg").showModal();
}
const pickInto = (block) => openPicker("me", true, (srcs) => {
  for (const src of srcs) block.images.push({ src, size: "s-medium", alt: "" });
  markSub(); renderEdit();
});
$("pickCancel").onclick = () => $("pickDlg").close();
$("pickAdd").onclick = () => { const srcs = [...picked]; $("pickDlg").close(); if (srcs.length) pickDone(srcs); };

// Recommended link-preview image: 1200 x 630 (about 1.91:1), under 300 KB. Returns a list of problems (empty = fine).
const THUMB = { ratio: [1.8, 2.0], maxW: 1600, minW: 600, maxKB: 300 };
function checkThumb(dim, bytes, name) {
  const issues = [];
  if (dim) {
    const r = dim.w / dim.h;
    if (r < THUMB.ratio[0] || r > THUMB.ratio[1]) issues.push(`Shape is ${r.toFixed(2)}:1. Link previews are 1.91:1 (wide), so this will be cropped.`);
    if (dim.w > THUMB.maxW) issues.push(`${dim.w} px wide is more than needed. 1200 px is enough.`);
    if (dim.w < THUMB.minW) issues.push(`${dim.w} px wide is small and may look blurry. Aim for 1200 px.`);
  }
  if (bytes != null && bytes > THUMB.maxKB * 1024) issues.push(`${Math.round(bytes / 1024)} KB is heavy. Keep it under ${THUMB.maxKB} KB.`);
  if (name && /\.(avif|gif)$/i.test(name)) issues.push("This format is not shown by every app. Use .webp, .jpg or .png.");
  return issues;
}
const imageSize = async (f) => { try { const b = await createImageBitmap(f); const d = { w: b.width, h: b.height }; b.close(); return d; } catch { return null; } };

/* =========================================================
   THUMBNAIL GENERATOR: blueprint-style link-preview images, drawn on a canvas (1200 x 630)
   ========================================================= */
let thumbSpecs = {};
const loadSpecs = () => request("/admin/api/thumbspecs").then((r) => r.json()).then((d) => { thumbSpecs = d; }).catch(() => {});

const THEME = {
  dark: { bg: "#08090a", panel: "#0c0d0f", line: "#24262b", line2: "#33363d", dot: "#23252a", txt: "#f4f4f5", faint: "#9a9ca3", accent: "#56ccff" },
  light: { bg: "#eeeeea", panel: "#f9f9f7", line: "#cfcfc8", line2: "#b9b9b1", dot: "#d3d3cb", txt: "#101113", faint: "#55575c", accent: "#0699d9" },
};
const F_SANS = 'Inter, "Noto Sans Thai", Arial, sans-serif';
const F_MONO = '"JetBrains Mono", "Noto Sans Thai", ui-monospace, Consolas, monospace';

async function loadFonts(text) {
  try {
    await Promise.all([
      document.fonts.load("600 100px Inter", text), document.fonts.load('600 100px "Noto Sans Thai"', text),
      document.fonts.load('500 24px "JetBrains Mono"', text), document.fonts.load('500 24px "Noto Sans Thai"', text),
    ]);
  } catch {}
}

// [text] inside the title is drawn in the accent color
function segments(line) {
  const out = []; let last = 0; const re = /\[([^\]]*)\]/g; let m;
  while ((m = re.exec(line))) { if (m.index > last) out.push({ t: line.slice(last, m.index) }); out.push({ t: m[1], accent: true }); last = m.index + m[0].length; }
  if (last < line.length) out.push({ t: line.slice(last) });
  return out;
}

function drawThumb(cv, s) {
  const W = 1200, H = 630;
  cv.width = W; cv.height = H;
  const x = cv.getContext("2d");
  const c = THEME[s.theme === "light" ? "light" : "dark"];
  const spacing = (px) => { if ("letterSpacing" in x) x.letterSpacing = px + "px"; };

  x.fillStyle = c.bg; x.fillRect(0, 0, W, H);
  x.fillStyle = c.panel; x.fillRect(80, 0, 1040, H);                      // the framed column
  x.fillStyle = c.dot;                                                      // dotted spacer strip
  for (let gy = 96 + 6; gy < 144; gy += 12) for (let gx = 6; gx < W; gx += 12) { x.beginPath(); x.arc(gx, gy, 1, 0, 6.2832); x.fill(); }
  x.fillStyle = c.line;                                                     // full-width lines and the frame sides
  for (const y of [96, 144, 574]) x.fillRect(0, y, W, 1);
  x.fillRect(80, 0, 1, H); x.fillRect(1119, 0, 1, H);

  // header labels (small mono, uppercase)
  const label = (txt, px, xx, yy, align) => {
    x.font = `500 ${px}px ${F_MONO}`; spacing(2); x.fillStyle = c.faint; x.textAlign = align; x.textBaseline = "middle";
    x.fillText((txt || "").replace(/\s*\n\s*/g, " ").toUpperCase(), xx, yy); spacing(0);
  };
  label(s.left, 26, 128, 49, "left");
  label(s.right, 26, 1072, 49, "right");
  label(s.footer, 24, 128, 603, "left");

  // dashed box with corner handles
  const bx = 128, by = 188, bw = 944, bh = 352;
  x.strokeStyle = c.line2; x.lineWidth = 1; x.setLineDash([6, 6]);
  x.strokeRect(bx + 0.5, by + 0.5, bw, bh); x.setLineDash([]);
  for (const [cx, cy] of [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]]) {
    x.fillStyle = c.panel; x.fillRect(cx - 4, cy - 4, 9, 9); x.strokeRect(cx - 3.5, cy - 3.5, 8, 8);
  }

  // title: bottom-left inside the box, as large as fits (max 3 lines)
  const lines = (s.title || "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 3);
  const areaW = bw - 96, areaH = bh - 96, bottom = by + bh - 48;
  let size = 150;
  const widthOf = (segs, px) => { x.font = `600 ${px}px ${F_SANS}`; spacing(-0.02 * px); const w = segs.reduce((a, g) => a + x.measureText(g.t).width, 0); spacing(0); return w; };
  const parsed = lines.map(segments);
  while (size > 36 && (parsed.some((p) => widthOf(p, size) > areaW) || lines.length * size * 1.06 > areaH)) size -= 2;
  x.textAlign = "left"; x.textBaseline = "alphabetic";
  parsed.forEach((segs, i) => {
    const y = bottom - size * 0.2 - (parsed.length - 1 - i) * size * 1.06;
    let xx = bx + 48;
    x.font = `600 ${size}px ${F_SANS}`; spacing(-0.02 * size);
    for (const g of segs) { x.fillStyle = g.accent ? c.accent : c.txt; x.fillText(g.t, xx, y); xx += x.measureText(g.t).width; }
    spacing(0);
  });
}

const thumbBlob = (cv) => new Promise((res) => cv.toBlob(res, "image/webp", 0.92));
const slug = (s) => (s || "").toLowerCase().replace(/\[|\]/g, "").split("\n")[0].replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "thumbnail";

let gen = null, genToken = 0;
const genSpec = () => ({ title: $("g-title").value, left: $("g-left").value, right: $("g-right").value, footer: $("g-foot").value, theme: $("g-theme").value });

async function genRender() {
  const token = ++genToken, s = genSpec();
  await loadFonts(s.title + s.left + s.right + s.footer);
  if (token === genToken) drawThumb($("genCanvas"), s);
}

function openGenerator({ src, spec, track, done }) {
  gen = { src: src || null, track, done };
  const s = spec || { title: "", left: "", right: "", footer: "812003.xyz", theme: "dark" };
  $("g-title").value = s.title || ""; $("g-left").value = s.left || ""; $("g-right").value = s.right || "";
  $("g-foot").value = s.footer ?? ""; $("g-theme").value = s.theme || "dark";
  const editing = !!(src && thumbSpecs[src]);
  gen.src = editing ? src : null;
  $("g-name").value = editing ? src.split("/").pop().replace(/\.\w+$/, "") : "thumb-" + slug(s.title);
  $("g-name").disabled = editing;
  $("g-nameNote").textContent = editing ? "This replaces the existing image on the live site." : "Saved as a 1200 × 630 .webp in img/preview.";
  $("genErr").textContent = "";
  $("genDlg").showModal();
  genRender();
  $("g-title").focus();
}
for (const id of ["g-title", "g-left", "g-right", "g-foot", "g-theme"]) $(id).addEventListener("input", () => { genRender(); if (!gen?.src && id === "g-title") $("g-name").value = "thumb-" + slug($("g-title").value); });
$("genCancel").onclick = () => $("genDlg").close();

async function uploadGenerated(spec, name, replace) {
  const cv = document.createElement("canvas");
  await loadFonts(spec.title + spec.left + spec.right + spec.footer);
  drawThumb(cv, spec);
  const blob = await thumbBlob(cv);
  if (!blob) throw new Error("This browser can't save .webp images.");
  const r = await request(`/admin/api/upload?kind=preview&name=${encodeURIComponent(name)}${replace ? "&overwrite=1" : ""}`, { method: "POST", headers: { "X-Admin": "1" }, body: blob }).then((x) => x.json());
  if (!r.ok) throw new Error((r.errors || ["Upload failed."]).join(" "));
  const j = await post("/admin/api/thumbspec", { src: r.src, spec });
  if (!j.ok) throw new Error((j.errors || ["Could not save the text."]).join(" "));
  thumbSpecs[r.src] = spec;
  return r.src;
}

$("genForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const spec = genSpec();
  if (!spec.title.trim()) { $("genErr").textContent = "Write a title first."; return; }
  const base = (gen.src ? gen.src.split("/").pop() : (($("g-name").value || "thumbnail").trim().replace(/\.\w+$/, "") + ".webp"));
  $("genUse").disabled = true;
  try {
    const src = await uploadGenerated(spec, base, !!gen.src);
    gen.track?.(src);
    $("genDlg").close();
    gen.done?.(src);
  } catch (e) { $("genErr").textContent = e.message || "Could not save the image."; }
  $("genUse").disabled = false;
});

async function regenerateAll() {
  const entries = Object.entries(thumbSpecs);
  if (!entries.length) { banner("err", "Nothing to regenerate", ["Make an image with the generator first."]); return; }
  if (!confirm(`Redraw ${entries.length} generated image${entries.length === 1 ? "" : "s"} with the current design? Their files are replaced.`)) return;
  const done = [], failed = [];
  for (const [src, spec] of entries) {
    try { done.push(await uploadGenerated(spec, src.split("/").pop(), true)); } catch (e) { failed.push(src + ": " + e.message); }
  }
  if (failed.length) banner("err", "Some images were not redrawn", failed);
  else banner("ok", "Images updated", done);
  if (view() === "pages") loadPages();
}

// Link-preview (thumbnail) control: shows the picture, lets you upload a new one or pick an existing one.
function thumbPicker(get, set, track, defaults) {
  const img = el("img", { alt: "" });
  const path = el("div", { className: "path" });
  const dims = el("div", { className: "dims" });
  const editBtn = ibtn("Edit text", "Change the text of this generated image", () => openGenerator({ src: get(), spec: thumbSpecs[get()], track, done: apply }), { icon: "pen" });
  const show = () => {
    const src = get();
    if (src) img.src = imgUrl(src) + "?v=" + Date.now();
    else img.removeAttribute("src");
    path.textContent = src || "No thumbnail selected";
    dims.textContent = ""; dims.classList.remove("bad");
    editBtn.classList.toggle("hide", !src || !thumbSpecs[src]);
  };
  img.onload = () => {
    const issues = checkThumb({ w: img.naturalWidth, h: img.naturalHeight });
    dims.textContent = `${img.naturalWidth} × ${img.naturalHeight} · ${(img.naturalWidth / img.naturalHeight).toFixed(2)}:1` + (issues.length ? " · " + issues[0] : " · good size");
    dims.classList.toggle("bad", issues.length > 0);
  };
  const apply = (src) => { set(src); show(); };
  const file = el("input", { type: "file", accept: "image/*", className: "hide" });
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    const dim = await imageSize(f);
    const issues = checkThumb(dim, f.size, f.name);
    const info = `${f.name}${dim ? ` (${dim.w} × ${dim.h}, ${Math.round(f.size / 1024)} KB)` : ""}`;
    if (issues.length && !confirm(`${info}\n\n• ${issues.join("\n• ")}\n\nRecommended: 1200 × 630, under ${THUMB.maxKB} KB.\n\nUse this image anyway?`)) { file.value = ""; return; }
    try {
      const r = await request("/admin/api/upload?kind=preview&name=" + encodeURIComponent(f.name), { method: "POST", headers: { "X-Admin": "1" }, body: f }).then((x) => x.json());
      if (!r.ok) { banner("err", "Image not added", r.errors || ["Upload failed."]); return; }
      track(r.src); apply(r.src);
    } catch { banner("err", "Image not added", ["Upload failed."]); }
  };
  show();
  return el("div", { className: "thumb" }, img,
    el("div", {}, path, dims, el("div", { className: "addrow" },
      ibtn("Upload image", "Upload a new preview image from this computer", () => file.click(), { icon: "upload" }),
      ibtn("Choose from site", "Use an image already in img/preview", () => openPicker("preview", false, ([src]) => apply(src)), { icon: "images" }),
      ibtn("Make image", "Make a blueprint-style image from text", () => openGenerator({ spec: defaults ? defaults() : null, track, done: apply }), { icon: "wand-magic-sparkles", cls: "primary" }),
      editBtn,
      file)));
}

// ---------- Thumbnails view (Home and Me pages) ----------
// ---------- Thumbnails view: every page on the site ----------
const pgs = { pages: [], pending: new Map(), selected: new Set(), filter: "", open: new Set() };
const pageThumb = (p) => pgs.pending.get(p.file) ?? p.thumbnail;
const pageFiles = (p) => pgs.pages.filter((q) => p.managed && q.managed === p.managed);   // pages that share one image setting
const groupLabel = (g) => (g === "(main)" ? "Main pages" : g);
const syncPending = () => { pg.dirty = pgs.pending.size > 0; $("pSave").disabled = !pg.dirty; };

function setPending(p, thumb) {
  for (const q of p.managed && !p.managed.startsWith("sub:") ? pageFiles(p) : [p]) {
    if (q.thumbnail === thumb) pgs.pending.delete(q.file); else pgs.pending.set(q.file, thumb);
  }
  syncPending();
}

function pageDefaults(p) {
  const title = (p.title || "").replace(/\[|\]/g, "").split(/\s[-–|·]\s|,/)[0].trim();
  const sub = p.file.replace(/(?:^|\/)index\.html$/, "").replace(/\.html$/, "");
  return { title, left: groupLabel(p.group) === "Main pages" ? "kritzy_8" : groupLabel(p.group), right: "", footer: sub ? "812003.xyz/" + sub : "812003.xyz", theme: "dark" };
}

function renderPages() {
  const box = $("pagesBox"); box.replaceChildren();
  const q = pgs.filter.trim().toLowerCase();
  const shown = pgs.pages.filter((p) => !q || p.file.toLowerCase().includes(q) || p.title.toLowerCase().includes(q));
  $("pgCount").textContent = String(pgs.pages.length).padStart(2, "0") + " PAGES";
  $("pSet").disabled = pgs.selected.size === 0;
  $("pSetN").textContent = pgs.selected.size ? ` (${pgs.selected.size})` : "";
  if (!shown.length) { box.append(el("div", { className: "empty", textContent: "No page matches that." })); return; }

  const groups = new Map();
  for (const p of shown) { if (!groups.has(p.group)) groups.set(p.group, []); groups.get(p.group).push(p); }
  for (const [group, items] of groups) {
    const det = el("details", { className: "sec" });
    det.open = pgs.open.has(group) || !!q || (!pgs.open.size && items.length <= 8);
    det.ontoggle = () => (det.open ? pgs.open.add(group) : pgs.open.delete(group));
    const all = el("input", { type: "checkbox", title: "Select every page in this folder" });
    all.checked = items.every((p) => pgs.selected.has(p.file));
    all.onclick = (ev) => ev.stopPropagation();
    all.onchange = () => { for (const p of items) all.checked ? pgs.selected.add(p.file) : pgs.selected.delete(p.file); renderPages(); };
    det.append(el("summary", {}, all, el("span", { className: "st", textContent: groupLabel(group) }), el("span", { className: "chip", textContent: items.length + (items.length === 1 ? " page" : " pages") })));
    const body = el("div", { className: "pgbody" });
    for (const p of items) {
      const cur = pageThumb(p);
      const cb = el("input", { type: "checkbox", checked: pgs.selected.has(p.file), "aria-label": "Select " + p.file });
      cb.onchange = () => { cb.checked ? pgs.selected.add(p.file) : pgs.selected.delete(p.file); renderPages(); };
      const note = el("div", { className: "f" }, cur || el("span", { className: "chip warnchip", textContent: "no thumbnail" }));
      if (pgs.pending.has(p.file)) note.append(el("span", { className: "chip warnchip", textContent: "unsaved" }));
      const sibs = p.managed && !p.managed.startsWith("sub:") ? pageFiles(p).filter((x) => x.file !== p.file) : [];
      if (sibs.length) note.append(el("span", { className: "chip", textContent: "also changes " + sibs.map((x) => x.file).join(", ") }));
      const change = iconBtn("image", "Change", { className: "small", title: "Choose the link-preview image for this page" });
      change.onclick = () => openSetDialog([p.file]);
      const thumbImg = cur ? el("img", { src: imgUrl(cur) + "?v=" + pgs.stamp, alt: "", loading: "lazy" }) : el("img", { alt: "" });
      body.append(el("div", { className: "pgrow" + (pgs.selected.has(p.file) ? " sel" : "") },
        cb,
        thumbImg,
        el("div", {}, el("h3", { textContent: p.title }), el("div", { className: "f", textContent: p.file }), note),
        change));
    }
    det.append(body);
    box.append(corners(el("div", { className: "box sec-wrap" }, det)));
  }
}

let setFiles = [], setChosen = "";
function openSetDialog(files) {
  setFiles = files;
  const pages = files.map((f) => pgs.pages.find((p) => p.file === f));
  setChosen = pageThumb(pages[0]);
  $("setApply").disabled = !setChosen;
  $("setTitle").textContent = files.length === 1 ? pages[0].title : `${files.length} pages`;
  $("setList").textContent = files.length <= 6 ? files.join(" · ") : files.slice(0, 5).join(" · ") + ` · and ${files.length - 5} more`;
  const holder = $("setPicker"); holder.replaceChildren(
    thumbPicker(() => setChosen, (src) => { setChosen = src; $("setApply").disabled = !src; }, (src) => pg.newImages.push(src), () => pageDefaults(pages[0])));
  $("setDlg").showModal();
}
$("setCancel").onclick = () => $("setDlg").close();
$("setApply").onclick = () => {
  if (!setChosen) return;
  for (const f of setFiles) setPending(pgs.pages.find((p) => p.file === f), setChosen);
  $("setDlg").close(); renderPages();
};
$("pSet").onclick = () => openSetDialog([...pgs.selected]);
$("pgFilter").oninput = () => { pgs.filter = $("pgFilter").value; renderPages(); };
$("pMake").onclick = () => openGenerator({
  done: (src) => banner("ok", "Image saved. Choose it for a page.", [src]),
});
$("pRegen").onclick = regenerateAll;

async function loadPages() {
  await loadSpecs();
  const d = await request("/admin/api/allpages").then((r) => r.json());
  pgs.pages = d.pages; pgs.pending.clear(); pgs.selected.clear(); pgs.stamp = Date.now();
  pg.newImages = []; syncPending();
  renderPages();
  showView("pages");
}

// ---------- Image files view: everything in img/preview ----------
const fl = { files: [], filter: "", sort: "new", unused: false };
const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

function renderFiles() {
  const grid = $("fileGrid"); grid.replaceChildren();
  const q = fl.filter.trim().toLowerCase();
  let list = fl.files.filter((f) => (!q || f.name.toLowerCase().includes(q) || f.usedBy.some((u) => u.toLowerCase().includes(q))) && (!fl.unused || !f.usedBy.length));
  const by = { new: (a, b) => b.mtime - a.mtime, name: (a, b) => a.name.localeCompare(b.name, "en", { numeric: true }), used: (a, b) => b.usedBy.length - a.usedBy.length, size: (a, b) => b.bytes - a.bytes };
  list = list.sort(by[fl.sort]);
  $("flCount").textContent = String(fl.files.length).padStart(2, "0") + " FILES";
  if (!list.length) { grid.append(el("div", { className: "empty", textContent: "No image matches that." })); return; }
  for (const f of list) {
    const chips = el("div", { className: "chips" });
    chips.append(el("span", { className: "chip", textContent: f.usedBy.length ? `used by ${f.usedBy.length} ${f.usedBy.length === 1 ? "page" : "pages"}` : "unused" }));
    if (!f.usedBy.length) chips.lastChild.classList.add("warnchip");
    if (f.generated) chips.append(el("span", { className: "chip", textContent: "generated" }));
    const off = !f.dims || f.dims.w / f.dims.h < THUMB.ratio[0] || f.dims.w / f.dims.h > THUMB.ratio[1] || f.dims.w > THUMB.maxW || f.dims.w < THUMB.minW;
    if (off) chips.append(el("span", { className: "chip warnchip", textContent: "odd size" }));
    if (f.bytes > THUMB.maxKB * 1024) chips.append(el("span", { className: "chip warnchip", textContent: "heavy" }));
    const open = iconBtn("up-right-from-square", "Open", { className: "small", title: "Open the full image in a new tab" });
    open.onclick = () => window.open(imgUrl(f.src) + "?v=" + fl.stamp, "_blank");
    const copy = iconBtn("copy", "Copy path", { className: "small", title: "Copy the file path" });
    copy.onclick = () => navigator.clipboard?.writeText(f.src).then(() => { copy.lastChild.textContent = "Copied"; setTimeout(() => (copy.lastChild.textContent = "Copy path"), 1200); });
    const acts = el("div", { className: "acts" }, open, copy);
    if (f.generated && thumbSpecs[f.src]) {
      const edit = iconBtn("pen", "Edit text", { className: "small", title: "Change the text and redraw this image" });
      edit.onclick = () => openGenerator({ src: f.src, spec: thumbSpecs[f.src], track: (s) => pg.newImages.push(s), done: (s) => { banner("ok", "Image updated", [s]); loadFiles(); } });
      acts.append(edit);
    }
    grid.append(corners(el("div", { className: "box fcard" },
      el("img", { src: imgUrl(f.src) + "?v=" + fl.stamp, alt: "", loading: "lazy" }),
      el("h3", { textContent: f.name }),
      el("div", { className: "meta", textContent: `${f.dims ? f.dims.w + " × " + f.dims.h : "unknown size"} · ${kb(f.bytes)} · ${new Date(f.mtime).toLocaleDateString()}` }),
      chips,
      f.usedBy.length ? el("div", { className: "uses", textContent: f.usedBy.join(" · ") }) : "",
      acts)));
  }
}
$("flFilter").oninput = () => { fl.filter = $("flFilter").value; renderFiles(); };
$("flSort").onchange = () => { fl.sort = $("flSort").value; renderFiles(); };
$("flUnused").onchange = () => { fl.unused = $("flUnused").checked; renderFiles(); };
$("flMake").onclick = () => openGenerator({ done: (src) => { banner("ok", "Image saved", [src]); loadFiles(); } });
async function loadFiles() {
  await loadSpecs();
  const d = await request("/admin/api/thumbfiles").then((r) => r.json());
  fl.files = d.files; fl.stamp = Date.now();
  renderFiles();
  showView("files");
}
$("navFiles").onclick = () => { if (leaveOk()) { sub.dirty = false; pg.dirty = false; loadFiles(); } };

$("pSave").onclick = async () => {
  $("pSave").disabled = true;
  try {
    const changes = [...pgs.pending].map(([file, thumbnail]) => ({ file, thumbnail }));
    const j = await post("/admin/api/setthumbs", { changes });
    if (!j.ok) { banner("err", "Not saved", j.errors || [j.log || "Something went wrong."]); $("pSave").disabled = false; return; }
    const files = [...new Set([...j.changed, ...new Set(pg.newImages)])];
    pg.dirty = false;
    await loadPages();
    if (files.length) banner("ok", "Published", files);
    else banner("ok", "Saved. The live pages are up to date.");
  } catch { banner("err", "Could not reach the admin server", ["Check your connection and try again."]); $("pSave").disabled = false; }
};

async function saveSub(draft) {
  $("eSave").disabled = $("draft").disabled = true;
  const name = sub.name;
  const snapshot = JSON.stringify(sub.data);
  try {
    const result = await post("/admin/api/subpage", {name, data:sub.data, draft});
    if (name !== sub.name || view() !== "edit") return;
    if (!result.ok) return banner("err","Page not saved",result.errors);
    sub.draft = draft;
    if (!draft) {
      sub.published = true;
      if (!state.subpages.includes(name)) { state.subpages.push(name); fillSubNames(); }
    }
    sub.dirty = snapshot !== JSON.stringify(sub.data);
    renderEdit();
    banner("ok", draft ? "Draft saved. The live page is unchanged." : "Page published", result.changed);
  } catch {
    banner("err","Could not reach the editor. Try again.");
  } finally {
    $("draft").disabled = !sub.dirty;
    $("eSave").disabled = !sub.dirty && !sub.draft;
  }
}
$("eSave").onclick = () => saveSub(false);
$("draft").onclick = () => saveSub(true);

function switchView(v) {
  if (!leaveOk()) return false;
  sub.dirty = pg.dirty = false;
  showView(v);
  return true;
}
$("navBio").onclick = () => switchView("bio");
for (const lang of ["en","th"]) $("bio-"+lang).oninput = () => {
  bioDirty = true;
  $("bioSave").disabled = false;
};
$("bioSave").onclick = async () => {
  const en = $("bio-en").value, th = $("bio-th").value;
  const result = await post("/admin/api/bio", {en,th});
  if (!result.ok) return banner("err","Bio not saved",result.errors);
  bioDirty = en !== $("bio-en").value || th !== $("bio-th").value;
  $("bioSave").disabled = !bioDirty;
  banner("ok","Bio published",result.changed);
};
$("navHistory").onclick = async () => {
  if (!switchView("history")) return;
  const list = $("historyList");
  list.replaceChildren();
  const rows = await request("/admin/api/history").then(r=>r.json());
  for (const [i,row] of rows.entries()) {
    const btn = iconBtn("rotate-left", i ? "Restore" : "Current", {disabled:!i, className:"small"});
    btn.onclick = async () => {
      if (!confirm("Restore all content and drafts to revision " + row.id + "? Unsaved edits will be lost.")) return;
      const result = await post("/admin/api/restore",{id:row.id});
      if (!result.ok) return banner("err","Could not restore",result.errors);
      state.dirty = sub.dirty = pg.dirty = bioDirty = false;
      location.reload();
    };
    list.append(el("div",{className:"row"},el("span",{className:"mono when",textContent:"#"+row.id}),
      el("div",{},el("h3",{textContent:row.action}),el("span",{className:"hint",textContent:new Date(row.saved).toLocaleString()})),btn));
  }
};
$("logout").onclick = async () => {
  if ((state.dirty || bioDirty || sub.dirty || pg.dirty) && !confirm("Discard unsaved changes and sign out?")) return;
  await post("/admin/api/logout",{});
  state.dirty = sub.dirty = pg.dirty = bioDirty = false;
  location.reload();
};

window.addEventListener("unhandledrejection", event => banner("err",event.reason?.message || "Request failed. Try again."));
request("/admin/api/content").then(r=>r.json()).then(d => {
  state.entries = d.entries;
  state.subpages = d.subpages;
  for (const lang of ["en","th"]) $("bio-"+lang).value = d.bio[lang];
  fillSubNames();
  showView("lists");
  render();
  loadSpecs();
}).catch(() => banner("err","Could not load your content. Reload to sign in again."));
