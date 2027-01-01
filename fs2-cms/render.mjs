import { LAW_TYPES, lawIdentity } from "../frozenserver2/js/law-register.mjs";

const TAGS = {
  version: { label: "Version", th: "เวอร์ชั่น" },
  law: { label: "Law", th: "กฎหมาย" },
  world: { label: "World", th: "โลก" },
  gov: { label: "Government", th: "รัฐบาล" },
  court: { label: "Court", th: "ศาล" },
  build: { label: "Build", th: "สิ่งก่อสร้าง" },
};

const q = (s) => JSON.stringify(s);

function entryText(e) {
  const url = e.url ? q(e.url) : "";
  const parts = [`    th: ${q(e.th)}`, `    en: ${q(e.en)}`];
  if (e.x) parts.push(`    x: ${q(e.x)}`);
  if (url) parts.push(`    url: ${url}`);
  const head = `  { d: ${q(e.d)},${e.fs2 ? ` fs2: ${q(e.fs2)},` : ""} tag: ${q(e.tag)},`;
  return head + "\n" + parts.join(",\n") + " }";
}

export function render(entries) {
  // newest first; entries on the same day keep the order they have in the admin
  const sorted = entries.map((e, i) => [e, i]).sort((a, b) => (a[0].d < b[0].d ? 1 : a[0].d > b[0].d ? -1 : a[1] - b[1])).map((x) => x[0]);
  const tags = Object.entries(TAGS)
    .map(([k, v]) => `  ${k}: { label: ${q(v.label)}, th: ${q(v.th)} }`)
    .join(",\n");
  return `/*
  Frozen Server 2 - news and ledger.
  One list feeds both the home page ("latest dispatches") and news.html.

  THIS FILE IS GENERATED from _admin/news.json by _admin/build.mjs.
  Do not edit it by hand. Run admin.bat in the _admin folder, change the news there,
  and upload this file again.

  Fields
    d    ISO date (yyyy-mm-dd), used for sorting and grouping
    fs2  date in the FS2 calendar, as DD.MM.YYYY (optional)
    tag  version | law | world | gov | build
    th   headline in Thai
    en   headline in English
    x    one-line excerpt (optional)
    url  link to the full article (optional)
*/
window.FS2_NEWS = [
${sorted.map(entryText).join(",\n")}
];

window.FS2_TAGS = {
${tags}
};

/* catch typos if the list is ever edited by hand */
window.FS2_NEWS.forEach((n, i) => {
  const problems = [];
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(n.d || "")) problems.push('"d" must look like 2026-12-01');
  if (!window.FS2_TAGS[n.tag]) problems.push('"tag" must be one of: ' + Object.keys(window.FS2_TAGS).join(", "));
  if (!n.th) problems.push('"th" (Thai headline) is missing');
  if (!n.en) problems.push('"en" (English headline) is missing');
  if (problems.length) console.warn(\`FS2 news item #\${i + 1} (\${n.en || n.th || "untitled"}): \` + problems.join("; "));
});

window.FS2_NEWS.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
`;
}

export function renderAnnouncements(entries) {
  const sorted = entries.map((e, i) => [e, i]).sort((a, b) => (a[0].d < b[0].d ? 1 : a[0].d > b[0].d ? -1 : a[1] - b[1])).map((x) => x[0]);
  const NL = String.fromCharCode(10);
  const rows = sorted.map((e) => `  { d: ${q(e.d)}, fs2: ${q(e.fs2 || "")}, by: ${q(e.by)}, file: ${q(e.file)},
    th: ${q(e.th)},
    en: ${q(e.en)} }`).join("," + NL);
  return `/*
  Frozen Server 2 - government announcements.
  THIS FILE IS GENERATED from _admin/announcements.json by _admin/build.mjs.
  Do not edit it by hand.

    d     date printed and published (yyyy-mm-dd)
    fs2   date in the FS2 calendar (DD.MM.YYYY)
    by    the issuing body (a key in data/departments.js)
    file  Google Drive file id of the PDF
    th    title in Thai
    en    title in English
*/
window.FS2_ANN = [
${rows}
];
`;
}

export function renderDepartments(data) {
  const NL = String.fromCharCode(10);
  const branches = data.branches.map((b) => `  { id: ${q(b.id)}, no: ${q(b.no)}, en: ${q(b.en)}, th: ${q(b.th)} }`).join("," + NL);
  const rows = data.entries.map((e) => `  ${q(e.key)}: { name: ${q(e.name || e.en)}, en: ${q(e.en)}, th: ${q(e.th)}, abbr: ${q(e.abbr)}, short: ${q(e.short || e.abbr)}, logo: ${q(e.logo)}, branch: ${q(e.branch)}, color: ${q(e.color)}${e.colorDark ? `, colorDark: ${q(e.colorDark)}` : ""} }`).join("," + NL);
  return `/*
  Frozen Server 2 - departments and courts.
  THIS FILE IS GENERATED from _admin/departments.json by _admin/build.mjs.
  Do not edit it by hand: use the Departments tab of the admin.
*/
window.FS2_BRANCHES = [
${branches}
];

window.FS2_DEPTS = {
${rows}
};
`;
}

export function renderWiki(data,places=[]) {
  const cards = new Map(places.map(p => [p.id,p]));
  const NL = String.fromCharCode(10);
  const cats = data.categories.map((c) => `  { id: ${q(c.id)}, en: ${q(c.en)}, th: ${q(c.th)} }`).join("," + NL);
  const arts = data.articles.map((a) => "  " + JSON.stringify({ id: a.id, th: a.th, en: a.en || "", cats: a.cats || [], aliases: a.aliases || [], summary: a.summary || "", notice: a.notice || "", updated: a.updated || "", hero: a.hero || "", infobox: a.infobox || { images: [], rows: [] }, seealso: a.seealso || [], links: a.links || [], body: a.body || "", place: cards.get(a.place) })).join("," + NL);
  const main = JSON.stringify({ featured: (data.main && data.main.featured) || "", dyk: (data.main && data.main.dyk) || [] });
  return `/*
  Frozen Server 2 - the wiki.
  THIS FILE IS GENERATED from _admin/wiki.json by _admin/build.mjs.
  Do not edit it by hand: use the Wiki tab of the admin.
*/
window.FS2_WIKI = {
main: ${main},
categories: [
${cats}
],
articles: [
${arts}
]
};
`;
}

export function renderElections(data) {
  const NL = String.fromCharCode(10);
  const rows = data.entries.map((e) => {
    const outcome = [e.winner && `winner: ${q(e.winner)}`, e.resultNote && `resultNote: ${q(e.resultNote)}`].filter(Boolean);
    return `  { no: ${q(e.no)}, year: ${q(e.year)}, d: ${q(e.d || "")}, fs2: ${q(e.fs2 || "")}, results: ${JSON.stringify(e.results)}${outcome.length ? ", " + outcome.join(", ") : ""} }`;
  }).join("," + NL);
  return `/*
  Frozen Server 2 - presidential election results.
  THIS FILE IS GENERATED from _admin/elections.json by _admin/build.mjs.
  Do not edit it by hand.
*/
window.FS2_CANDIDATES = ${JSON.stringify(data.candidates)};

window.FS2_ELECTIONS = [
${rows}
];
`;
}

export function renderLaws(entries, wikiIds) {
  const NL = String.fromCharCode(10);
  const types = Object.entries(LAW_TYPES).map(([k, v]) => `  ${q(k)}: ${JSON.stringify(v)}`).join("," + NL);
  const rows = entries.filter((e) => e.status && e.status !== "draft").map((e) => {
    const identity = lawIdentity(e);
    const fields = { ...identity, type: e.type, status: e.status, d: e.d, fs2: e.fs2 || "", file: e.file };
    for (const k of ["effective", "effectiveFs2", "jurisdiction", "replaces", "repeals"]) {
      if (e[k]?.length) fields[k] = e[k];
    }
    if (wikiIds?.has("law-" + identity.id)) fields.wiki = "law-" + identity.id;
    const metadata = Object.entries(fields).map(([k, v]) => `${k}: ${q(v)}`).join(", ");
    return `  { ${metadata},${NL}    th: ${q(e.th)},${NL}    en: ${q(e.en)} }`;
  }).join("," + NL);
  return `/*
  Frozen Server 2 - laws.
  THIS FILE IS GENERATED from _admin/laws.json by _admin/build.mjs.
  Do not edit it by hand.

    type    legal instrument category
    status  declared legal status, resolved by the register using effective dates and relationships
    id, family, edition, ver  stable document identity and edition history
    d       date it was promulgated (yyyy-mm-dd)
    fs2     date in the FS2 calendar (DD.MM.YYYY)
    file    Google Drive file id of the document
*/
window.FS2_LAW_TYPES = {
${types}
};

window.FS2_LAWS = [
${rows}
];
`;
}

export function renderAddresses(data) {
  const NL = String.fromCharCode(10);
  const cities = data.cities.map((c) => `  ${JSON.stringify(c)}`).join("," + NL);
  const rows = data.entries.map((e) => `  ${JSON.stringify({ city: e.city, no: e.no, street: e.street, streetTh: e.streetTh, name: e.name, nameTh: e.nameTh, owner: e.owner, ownerTh: e.ownerTh, x: e.x, y: e.y, z: e.z })}`).join("," + NL);
  return `/*
  Frozen Server 2 - addresses.
  THIS FILE IS GENERATED from _admin/addresses.json by _admin/build.mjs.
  Do not edit it by hand.
*/
window.FS2_CITIES = [
${cities}
];

${data.atlas ? `window.FS2_ATLAS = ${JSON.stringify(data.atlas)};${NL}` : ""}window.FS2_ADDR = [
${rows}
];
`;
}

export function mapMetadata(data) {
  const cityMaps=Object.fromEntries(data.maps.map(m=>[m.city,{
    img:m.img,x0:m.x0,z0:m.z0,s:m.scale,w:m.w,h:m.h,detail:m.detail || undefined
  }]));
  const w=data.world;
  return {cityMaps,world:w && {img:w.img,x0:w.x0,z0:w.z0,s:w.scale,w:w.w,h:w.h,
    tile:w.tile,levels:w.levels,minLevel:w.minLevel,tiles:w.tiles}};
}

export function renderMaps(data) {
  const {cityMaps,world}=mapMetadata(data);
  const NL = String.fromCharCode(10);
  const rows = data.maps.map(m=>"  "+JSON.stringify(m.city)+": "+JSON.stringify(cityMaps[m.city])).join(","+NL);
  return `/*
  Frozen Server 2 - where each city map picture sits in the world.
  THIS FILE IS GENERATED from _admin/maps.json by _admin/build.mjs.
  Do not edit it by hand.

    x0, z0  world X and Z of the picture's top-left block
    s       pixels per block
    w, h    picture size in pixels
*/
window.FS2_MAPS = {
${rows}
};
${data.world ? `
window.FS2_WORLD = ${JSON.stringify(world)};
` : ""}`;
}

// returns the list of generated files that changed, e.g. ["data/news.js"]
