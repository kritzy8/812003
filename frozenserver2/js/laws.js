/* The public law register, including editions and their amendment histories. */
import { LAW_TYPES, LAW_STATUS, LAW_HIERARCHY, resolveLaws, archivedLaw, usesFourTierRegister } from "./law-register.mjs?v=195a04c01350";

const { esc, fmt, fmtFs } = window.FS2;
const laws = resolveLaws(window.FS2_LAWS || []).filter((law) => law.effectiveStatus !== "draft");
const fourTier = usesFourTierRegister(laws);
const byId = new Map(laws.map((law) => [law.id, law]));
const views = {
  current: { label: "In force", title: "Laws in force", matches: (law) => law.effectiveStatus === "current" },
  upcoming: { label: "Upcoming", title: "Upcoming legislation", matches: (law) => law.effectiveStatus === "upcoming" },
  archive: { label: "Archive", title: "Historical archive", matches: archivedLaw },
  all: { label: "All documents", title: "All legal documents", matches: () => true },
};
const viewFor = (law) => archivedLaw(law) ? "archive" : law.effectiveStatus === "upcoming" ? "upcoming" : "current";
const search = document.getElementById("q");
const types = document.getElementById("law-type");
const tabs = document.getElementById("law-views");
const rows = document.getElementById("rows");
const count = document.getElementById("count");
const dateOrder = (a, b) => (b.d || "").localeCompare(a.d || "");
const familyKey = (law) => JSON.stringify([law.family, law.jurisdiction || ""]);
const normalize = (value) => String(value || "").normalize("NFKC").toLowerCase();
const documentCount = (n) => `${n} ${n === 1 ? "document" : "documents"}`;
const typeName = (law) => LAW_TYPES[law.type]?.label || law.type;
const anchor = (law) => `law-${law.id}`;
const linkTo = (law) => `<a class="link" href="#${esc(anchor(law))}">${esc(law.en)}</a>`;
const categoryMarker = (type) => `<span class="law-type law-category-marker" data-t="${esc(type)}" aria-hidden="true"></span>`;

let view = "current";

function groupBy(list, key) {
  const groups = new Map();
  for (const item of list) {
    const k = key(item);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(item);
  }
  return groups;
}

function matchesQuery(law, query) {
  const version = /^am(\d+)$/.exec(law.ver);
  const haystack = normalize([
    law.th, law.en, law.family, law.id, law.ver, law.edition, law.jurisdiction,
    version && `amendment ${version[1]} แก้ไขครั้งที่ ${version[1]}`,
    typeName(law), LAW_TYPES[law.type]?.th, LAW_STATUS[law.effectiveStatus],
    law.d, law.d && fmt(law.d), law.fs2, law.fs2 && fmtFs(law.fs2),
    law.effective, law.effective && fmt(law.effective), law.effectiveFs2, law.effectiveFs2 && fmtFs(law.effectiveFs2),
  ].filter(Boolean).join(" "));
  return query.every((word) => haystack.includes(word));
}

function dateGroup(label, date, fs2) {
  if (!date && !fs2) return "";
  return `<div class="law-date"><span class="law-date-label">${label}</span>
    ${date ? `<time datetime="${esc(date)}">${esc(fmt(date))}</time>` : ""}
    ${fs2 ? `<span class="law-fs-date">FS2 ${esc(fs2)}</span>` : ""}
  </div>`;
}

function relationships(law) {
  const items = [];
  if (law.endedBy && byId.has(law.endedBy)) {
    const label = law.effectiveStatus === "repealed" ? "Repealed by" : "Superseded by";
    items.push(`${label} ${linkTo(byId.get(law.endedBy))}`);
  }
  const upcoming = law.effectiveStatus === "upcoming";
  for (const [key, label] of [["replaces", upcoming ? "Will supersede" : "Supersedes"], ["repeals", upcoming ? "Will repeal" : "Repeals"]]) {
    const related = (law[key] || []).map((id) => byId.get(id)).filter(Boolean);
    if (related.length) items.push(`${label} ${related.map(linkTo).join(", ")}`);
  }
  return items.length ? `<div class="law-relationships">${items.map((item) => `<p>${item}</p>`).join("")}</div>` : "";
}

function record(law, { showType = true, showStatus = true } = {}) {
  const title = `<span class="law-th" lang="th">${esc(law.th)}</span><span class="law-en">${esc(law.en)}</span>`;
  return `<article class="law-record" id="${esc(anchor(law))}" tabindex="-1">
    <div class="law-record-title">
      ${law.wiki ? `<a class="law-title-link" href="wiki.html?a=${encodeURIComponent(law.wiki)}" title="Read the law's wiki article">${title}</a>` : title}
      <div class="law-record-tags">
        ${showType ? `<span class="dept law-type" data-t="${esc(law.type)}">${esc(typeName(law))}</span>` : ""}
        ${showStatus ? `<span class="status-chip" data-s="${esc(law.effectiveStatus)}">${esc(LAW_STATUS[law.effectiveStatus] || law.effectiveStatus)}</span>` : ""}
        ${law.form === "amendment" ? '<span class="law-form">Amendment instrument</span>' : ""}
        ${law.jurisdiction ? `<span class="law-form">${esc(law.jurisdiction)}</span>` : ""}
      </div>
    </div>
    <div class="law-record-dates">
      ${dateGroup("Promulgated", law.d, law.fs2)}
      ${dateGroup("Effective", law.effective, law.effectiveFs2)}
      ${law.effectiveStatus === "upcoming" && !law.effective && !law.effectiveFs2 ? '<span class="law-date-label">Effective date pending</span>' : ""}
    </div>
    <div class="law-record-actions">
      <a class="btn sm" href="https://drive.google.com/file/d/${encodeURIComponent(law.file)}/view" target="_blank" rel="noopener" aria-label="Open PDF: ${esc(law.en)}"><i class="fa-solid fa-file-pdf" aria-hidden="true"></i> Open PDF <i class="fa-solid fa-arrow-up-right-from-square ext-i" aria-hidden="true"></i></a>
    </div>
    ${relationships(law)}
  </article>`;
}

function editions(list, showEdition, recordOptions, editionHeading = "h4") {
  return [...groupBy(list.slice().sort(dateOrder), (law) => law.edition)]
    .sort(([a], [b]) => Number(b) - Number(a))
    .map(([edition, documents]) => `
      ${showEdition ? `<${editionHeading} class="law-edition">Edition ${esc(edition)}</${editionHeading}>` : ""}
      ${documents.map((law) => record(law, recordOptions)).join("")}
    `).join("");
}

function currentRegister(list) {
  const history = groupBy(laws.filter(archivedLaw), familyKey);
  const families = [...groupBy(list, familyKey).values()];
  families.forEach((family) => family.sort(dateOrder));
  const byType = groupBy(families, (family) => family[0].type);
  function category(type, heading = "h3") {
    const cards = byType.get(type).map((family) => {
      const earlier = history.get(familyKey(family[0])) || [];
      const showEdition = new Set([...family, ...earlier].map((law) => law.edition)).size > 1;
      const editionHeading = heading === "h4" ? "h5" : "h4";
      return `<div class="law-family">
        ${editions(family, showEdition, { showType: false, showStatus: false }, editionHeading)}
        ${earlier.length ? `
          <details class="law-history">
            <summary><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> Previous versions <span class="mono">(${earlier.length})</span></summary>
            <div class="law-history-list">${editions(earlier, showEdition, { showType: true, showStatus: true }, editionHeading)}</div>
          </details>` : ""}
      </div>`;
    }).join("");
    if (!heading) return cards;
    const title = esc(LAW_TYPES[type].plural);
    return `<section class="law-category" aria-label="${title}"><${heading}>${categoryMarker(type)}${title}</${heading}>${cards}</section>`;
  }

  if (!fourTier) {
    return Object.keys(LAW_TYPES).filter((type) => byType.has(type)).map((type) => category(type)).join("");
  }
  return LAW_HIERARCHY.map(({ title, types }) => {
    const present = types.filter((type) => byType.has(type));
    if (!present.length) return "";
    const content = present.map((type) => category(type, types.length === 1 ? null : "h4")).join("");
    return `<section class="law-hierarchy" aria-label="${esc(title)}"><h3 class="law-hierarchy-title">${types.length === 1 ? categoryMarker(types[0]) : ""}${esc(title)}</h3>${content}</section>`;
  }).join("");
}

function chronological(list) {
  const ordered = list.slice().sort(dateOrder);
  if (view === "upcoming") {
    ordered.sort((a, b) => (a.effective || "9999").localeCompare(b.effective || "9999"));
    return `<div class="law-family">${ordered.map((law) => record(law)).join("")}</div>`;
  }
  return [...groupBy(ordered, (law) => law.d?.slice(0, 4) || "Undated")].map(([year, documents]) =>
    `<section class="law-category"><h3>${esc(year)}</h3><div class="law-family law-chronological-list">${documents.map((law) => record(law)).join("")}</div></section>`
  ).join("");
}

function updateViews() {
  for (const button of tabs.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  }
  document.getElementById("register-title").textContent = views[view].title;
}

function updateTypes() {
  const currentType = types.value;
  const base = laws.filter(views[view].matches);
  const present = new Set(base.map((law) => law.type));
  types.innerHTML = '<option value="all">All types</option>' + Object.entries(LAW_TYPES)
    .filter(([key]) => present.has(key))
    .map(([key, value]) => `<option value="${esc(key)}">${esc(value.label)}</option>`).join("");
  if (present.has(currentType)) types.value = currentType;
}

function render() {
  const query = normalize(search.value).trim().split(/\s+/).filter(Boolean);
  const base = laws.filter(views[view].matches);
  const list = base.filter((law) => (types.value === "all" || law.type === types.value) && matchesQuery(law, query));
  const filtered = query.length || types.value !== "all";
  count.textContent = filtered ? `${list.length} of ${documentCount(base.length)}` : documentCount(list.length);
  if (list.length) {
    rows.innerHTML = view === "current" ? currentRegister(list) : chronological(list);
  } else {
    const message = filtered ? "No matching documents." : view === "upcoming" ? "No upcoming legislation has been promulgated." : "No documents in this register.";
    rows.innerHTML = `<div class="law-empty"><p>${message}</p>
      ${filtered ? '<button class="btn sm" type="button" data-clear>Clear filters</button>' : ""}
      ${view !== "all" && filtered ? '<button class="btn sm" type="button" data-all>Search all documents</button>' : ""}
    </div>`;
  }
}

function showView(next, updateHash = true) {
  view = next;
  if (updateHash) {
    const hash = view === "current" ? "" : "#" + view;
    if (location.hash !== hash) history.pushState(null, "", location.pathname + location.search + hash);
  }
  updateViews();
  updateTypes();
  render();
}

function readLocation() {
  const hash = location.hash.slice(1);
  const target = hash.startsWith("law-") ? byId.get(hash.slice(4)) : null;
  if (target) {
    search.value = "";
    types.value = "all";
    showView(viewFor(target), false);
    const element = document.getElementById(anchor(target));
    if (element) {
      element.closest("details")?.setAttribute("open", "");
      element.focus({ preventScroll: true });
      element.scrollIntoView({ block: "start" });
    }
  } else {
    showView(Object.hasOwn(views, hash) ? hash : "current", false);
  }
}

tabs.innerHTML = Object.entries(views).map(([key, value]) =>
  `<button type="button" data-view="${key}" aria-pressed="false">${value.label}<span>${laws.filter(value.matches).length}</span></button>`
).join("");
tabs.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-view]");
  if (button) showView(button.dataset.view);
});
types.addEventListener("change", render);
search.addEventListener("input", render);
rows.addEventListener("click", (event) => {
  if (event.target.closest("[data-clear]")) {
    search.value = "";
    types.value = "all";
    render();
    search.focus();
  } else if (event.target.closest("[data-all]")) {
    types.value = "all";
    showView("all");
    search.focus();
  }
});
window.addEventListener("hashchange", readLocation);
readLocation();
