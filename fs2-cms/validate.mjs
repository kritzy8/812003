import { LAW_TYPES, LAW_STATUS, registerDate } from "../frozenserver2/js/law-register.mjs";
import { defaultRoutingSpeeds, validRoutingSpeed } from "../frozenserver2/js/navigation.mjs";

const TAGS = ["version", "law", "world", "gov", "court", "build"];

function validateReleases(releases) {
  if (!Array.isArray(releases) || releases.filter(r=>r.state==="Recommended").length!==1)
    return ["Choose one recommended modpack."];
  const ids=new Set(), versions=new Set();
  const validVersion=value=>typeof value==="string" && /^[\w][\w.+-]{0,63}$/.test(value);
  for (const pack of releases) {
    const {id,version,game,loader,date,state,notes,pins}=pack;
    if (!validVersion(id) || ids.has(id) || !validVersion(version) || versions.has(version))
      return ["Give every release a unique version."];
    ids.add(id);
    versions.add(version);
    if (!validVersion(game) || !validVersion(loader) || typeof notes!=="string" || notes.length>5000 ||
        !["Testing","Recommended","Archived"].includes(state) || !Array.isArray(pins) || pins.length>200)
      return ["Check the Minecraft and Fabric versions and release details for FS2 "+version+"."];
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0,10)!==date)) return ["Enter a valid test date."];
    if (state!=="Testing" && (!date || !pins.length)) return ["A tested release needs a test date and at least one mod."];
    const projects=new Set(), files=new Set();
    for (const pin of pins) {
      const {name,project,version:build,id:buildId,filename,url,size,sha1,sha512,note}=pin;
      if (![name,project,build,buildId,filename,url,sha1,sha512,note].every(s=>typeof s==="string" && s.length<=1000) ||
          !name.trim() || !build.trim() || !/^[\w-]+$/.test(project) || projects.has(project) ||
          !/^[\w-]+$/.test(buildId) || !validVersion(pin.game) || (state!=="Testing" && pin.game!==game) ||
          !/^[^\\/:*?"<>|\x00-\x1f]+\.jar$/i.test(filename) || files.has(filename.toLowerCase()) ||
          !/^https:\/\/cdn\.modrinth\.com\/data\/[\w-]+\/versions\/[\w-]+\/[^/?#]+$/.test(url) ||
          url.split("/")[6]!==buildId || decodeURIComponent(url.split("/").at(-1))!==filename ||
          !Number.isSafeInteger(size) || size<1 || !/^[a-f0-9]{40}$/.test(sha1) || !/^[a-f0-9]{128}$/.test(sha512))
        return ["Check the pinned file for "+name+" in FS2 "+version+"."];
      projects.add(project);
      files.add(filename.toLowerCase());
    }
  }
  return [];
}

function validate(entries) {
  const errors = [];
  if (!Array.isArray(entries)) return ["entries must be a list"];
  if (!entries.length) return ["the list cannot be empty"];
  const ids = new Set();
  const url = /^https?:\/\/\S+$/;
  entries.forEach((e, i) => {
    const name = `Post ${i + 1} (${(e?.en || e?.th || "untitled").slice(0, 40)})`;
    const bad = (m) => errors.push(`${name}: ${m}`);
    if (!e || typeof e !== "object") return bad("not an object");
    if (!/^[\w-]{3,40}$/.test(e.id || "")) bad("it has no valid id");
    else if (ids.has(e.id)) bad("duplicate id");
    ids.add(e.id);
    if (!validDate(e.d)) bad("the date is not valid");
    if (!TAGS.includes(e.tag)) bad("pick a type");
    if (typeof e.th !== "string" || !e.th.trim()) bad("the Thai headline is empty");
    if (typeof e.en !== "string" || !e.en.trim()) bad("the English headline is empty");
    if (e.fs2 !== undefined && !/^\d{2}\.\d{2}\.\d{4}$/.test(e.fs2)) bad("the FS2 date must look like 15.06.0005");
    if (e.x !== undefined && (typeof e.x !== "string" || e.x.length > 600)) bad("the summary is too long");
    if (e.url !== undefined && !url.test(e.url)) bad("the link must start with http:// or https://");
  });
  return errors;
}

function clean(e) {
  const out = { id: e.id, d: e.d };
  if (e.fs2) out.fs2 = e.fs2;
  out.tag = e.tag;
  out.th = e.th.trim();
  out.en = e.en.trim();
  if (e.x && e.x.trim()) out.x = e.x.trim();
  if (e.url && e.url.trim()) out.url = e.url.trim();
  return out;
}

function fileId(v) {   // accepts a Google Drive link or the bare id
  const s = String(v || "").trim();
  const m = /\/d\/([\w-]{20,})/.exec(s) || /[?&]id=([\w-]{20,})/.exec(s);
  return m ? m[1] : s;
}

export function imageDims(buf) {
  try {
    if (buf.toString("ascii", 8, 12) === "WEBP") {
      const t = buf.toString("ascii", 12, 16);
      if (t === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
      if (t === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
      if (t === "VP8L") { const v = buf.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
    }
    if (buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const mk = buf[i + 1];
        if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  } catch {}
  return null;
}

function validDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return mo >= 1 && mo <= 12 && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}
const text = (v) => typeof v === "string" && v.trim().length > 0;
const fs2ok = (v) => v === undefined || v === "" || /^\d{2}\.\d{2}\.\d{4}$/.test(v);
const driveId = (v) => typeof v === "string" && /^[\w-]{20,}$/.test(v);
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/* one definition per set: the file, a tidy-up step, and the checks */
export function rules(exists, live) {
const deptKeys = () => live.departments.entries.map(e=>e.key);
const SETS = {
  announcements: {
    file: "announcements.json",
    prepare(data) {
      const seen = new Map();
      data.entries.forEach((e) => {
        e.d = (e.d || "").trim(); e.th = (e.th || "").trim(); e.en = (e.en || "").trim(); e.file = fileId(e.file);
        if (!e.fs2) delete e.fs2;
        if (!e.id) { const n = (seen.get(e.d) || 0) + 1; seen.set(e.d, n); e.id = `${e.d}-${String(n).padStart(2, "0")}-${Math.random().toString(36).slice(2, 5)}`; }
      });
      return data;
    },
    validate(data) {
      const errors = [];
      if (!Array.isArray(data.entries)) return ["entries must be a list"];
      const ids = new Set();
      data.entries.forEach((e, i) => {
        const n = `Announcement ${i + 1} (${(e.th || e.en || "untitled").slice(0, 40)})`;
        if (ids.has(e.id)) errors.push(`${n}: duplicate id`); ids.add(e.id);
        if (!validDate(e.d)) errors.push(`${n}: the date is not valid`);
        if (!deptKeys().includes(e.by)) errors.push(`${n}: pick who issued it`);
        if (!text(e.th)) errors.push(`${n}: the Thai title is empty`);
        if (!text(e.en)) errors.push(`${n}: the English title is empty`);
        if (!fs2ok(e.fs2)) errors.push(`${n}: the FS2 date must look like 15.06.0005`);
        if (!driveId(e.file)) errors.push(`${n}: the Google Drive file is missing or not valid`);
      });
      return errors;
    },
  },

  laws: {
    file: "laws.json",
    prepare(data) {
      data.entries.forEach((e) => {
        ["family", "ver"].forEach((k) => (e[k] = slug(e[k] || "")));
        e.th = (e.th || "").trim(); e.en = (e.en || "").trim(); e.file = fileId(e.file);
        e.edition = Number(e.edition ?? 1);
        e.form = e.form || "full";
        e.status = e.status || "draft";
        if (!e.id) e.id = `${e.family}${e.edition === 1 ? "" : "-" + e.edition}-${e.ver}`;
        for (const k of ["fs2", "effective", "effectiveFs2", "jurisdiction"]) {
          const value = String(e[k] || "").trim();
          if (value) e[k] = value;
          else delete e[k];
        }
        for (const k of ["replaces", "repeals"]) {
          if (Array.isArray(e[k])) e[k] = [...new Set(e[k].map((id) => String(id).trim()).filter(Boolean))];
          if (!e[k]?.length) delete e[k];
        }
      });
      data.entries.sort((a, b) => (b.d || "").localeCompare(a.d || ""));
      return data;
    },
    validate(data) {
      const errors = [];
      if (!Array.isArray(data.entries)) return ["entries must be a list"];
      const ids = new Set(), versions = new Set();
      const byId = new Map(data.entries.map((e) => [e.id, e]));
      const today = registerDate();
      data.entries.forEach((e, i) => {
        const n = `Law ${i + 1} (${(e.th || e.en || "untitled").slice(0, 40)})`;
        if (!e.family) errors.push(`${n}: it needs a law name key, like penal-code`);
        if (!e.ver) errors.push(`${n}: it needs a version, like am3 or orig`);
        if (!/^[a-z0-9-]+$/.test(e.id || "")) errors.push(`${n}: the document ID is invalid`);
        if (!Number.isInteger(e.edition) || e.edition < 1) errors.push(`${n}: the edition must be a positive whole number`);
        const version = JSON.stringify([e.family, e.edition, e.ver]);
        if (versions.has(version)) errors.push(`${n}: another entry has the same law, edition and version`);
        versions.add(version);
        if (ids.has(e.id)) errors.push(`${n}: another entry has the same law and version`); ids.add(e.id);
        if (!Object.hasOwn(LAW_TYPES, e.type)) errors.push(`${n}: pick a type`);
        if (!Object.hasOwn(LAW_STATUS, e.status)) errors.push(`${n}: pick a legal status`);
        if (!["full", "amendment"].includes(e.form)) errors.push(`${n}: pick a document form`);
        if (e.type === "state-law" && !text(e.jurisdiction)) errors.push(`${n}: specify the member state`);
        if ((e.status !== "draft" || e.d) && !validDate(e.d)) errors.push(`${n}: the promulgation date is not valid`);
        if (e.status !== "draft" && e.d > today) errors.push(`${n}: future promulgation dates must remain private drafts until promulgated`);
        if (e.effective && !validDate(e.effective)) errors.push(`${n}: the effective date is not valid`);
        if (e.effective && e.d && e.effective < e.d) errors.push(`${n}: the effective date precedes promulgation`);
        if (e.status === "current" && e.effective && e.effective > today) errors.push(`${n}: use Upcoming for a future effective date`);
        if (!text(e.th)) errors.push(`${n}: the Thai name is empty`);
        if (!text(e.en)) errors.push(`${n}: the English name is empty`);
        if (!fs2ok(e.fs2)) errors.push(`${n}: the FS2 date must look like 15.06.0005`);
        if (!fs2ok(e.effectiveFs2)) errors.push(`${n}: the FS2 effective date must look like 15.06.0005`);
        if ((e.status !== "draft" || e.file) && !driveId(e.file)) errors.push(`${n}: the Google Drive file is missing or not valid`);
        const links = new Set();
        for (const field of ["replaces", "repeals"]) {
          if (e[field] !== undefined && !Array.isArray(e[field])) { errors.push(`${n}: invalid ${field} relationship`); continue; }
          for (const id of e[field] || []) {
            const target = byId.get(id);
            if (!target || id === e.id || links.has(id)) errors.push(`${n}: invalid or duplicate ${field} relationship to ${id}`);
            else if (e.status !== "draft" && target.status === "draft") errors.push(`${n}: a public law cannot reference a private draft`);
            links.add(id);
          }
        }
      });
      if (errors.length) return errors;
      const visiting = new Set(), checked = new Set();
      function hasCycle(id) {
        if (visiting.has(id)) return true;
        if (checked.has(id)) return false;
        visiting.add(id);
        const e = byId.get(id);
        if ([...(e.replaces || []), ...(e.repeals || [])].some(hasCycle)) return true;
        visiting.delete(id);
        checked.add(id);
        return false;
      }
      if ([...byId.keys()].some(hasCycle)) errors.push("Law replacement and repeal relationships cannot form a cycle");
      return errors;
    },
  },

  elections: {
    file: "elections.json",
    prepare(data) {
      data.entries.forEach((e) => {
        e.no = Number(e.no); e.year = Number(e.year);
        e.d = (e.d || "").trim(); if (!e.fs2) e.fs2 = "";
        e.id = "e" + e.no;
        e.results = (e.results || []).map((r) => ({ name: String(r.name || "").trim(), votes: Number(r.votes) })).filter((r) => r.name);
        for (const field of ["winner", "resultNote"]) {
          const value = String(e[field] || "").trim();
          if (value) e[field] = value;
          else delete e[field];
        }
        e.results.forEach((r) => { if (!data.candidates[r.name]) data.candidates[r.name] = "#bababa"; });
      });
      delete data.candidates[""];   // colors of people with no votes yet stay, so they are ready for the next election
      data.entries.sort((a, b) => a.no - b.no);
      return data;
    },
    validate(data) {
      const errors = [];
      if (!Array.isArray(data.entries)) return ["entries must be a list"];
      const nos = new Set();
      data.entries.forEach((e) => {
        const n = `Election ${e.no}`;
        if (!Number.isInteger(e.no) || e.no < 1) errors.push(`${n}: the number must be 1 or more`);
        if (nos.has(e.no)) errors.push(`${n}: two elections have this number`); nos.add(e.no);
        if (!Number.isInteger(e.year) || e.year < 0) errors.push(`${n}: the FS2 year must be a whole number`);
        if (e.d && !validDate(e.d)) errors.push(`${n}: the date is not valid`);
        if (!fs2ok(e.fs2)) errors.push(`${n}: the FS2 date must look like 06.12.0001`);
        if (!e.results.length) errors.push(`${n}: add at least one candidate`);
        const names = new Set();
        e.results.forEach((r) => {
          if (!Number.isInteger(r.votes) || r.votes < 0) errors.push(`${n}: ${r.name} needs a whole number of votes`);
          if (names.has(r.name.toLowerCase())) errors.push(`${n}: ${r.name} appears more than once`);
          names.add(r.name.toLowerCase());
        });
        if (e.winner && (e.winner.toLowerCase() === "vote no" || !e.results.some((r) => r.name === e.winner))) {
          errors.push(`${n}: the confirmed winner must match a candidate in the results`);
        }
      });
      Object.entries(data.candidates || {}).forEach(([k, v]) => { if (!/^#[0-9a-fA-F]{6}$/.test(v)) errors.push(`The color of ${k} must look like #ffbc1f`); });
      return errors;
    },
  },

  addresses: {
    file: "addresses.json",
    prepare(data) {
      data.entries.forEach((e) => {
        ["no", "street", "streetTh", "name", "nameTh", "owner", "ownerTh"].forEach((k) => (e[k] = String(e[k] ?? "").trim()));
        ["x", "y", "z"].forEach((k) => { if (e[k] === "" || e[k] === null || e[k] === undefined || Number.isNaN(Number(e[k]))) delete e[k]; else e[k] = Math.round(Number(e[k])); });
        if (!e.id) e.id = crypto.randomUUID();
      });
      return data;
    },
    validate(data) {
      const errors = [];
      if (!Array.isArray(data.entries) || !Array.isArray(data.cities)) return ["the address list is damaged"];
      if (data.atlas !== undefined) {
        if (!Array.isArray(data.atlas) || !data.atlas.length) return ["Add a nation to the homepage."];
        const nations = new Set(), listed = new Set();
        for (const nation of data.atlas) {
          if (!text(nation?.name) || !text(nation.th) || !Array.isArray(nation.cities))
            return ["Each nation needs English and Thai names and a city list."];
          const key = nation.name.trim().toLowerCase();
          if (nations.has(key)) errors.push("Nation names must be unique.");
          nations.add(key);
          let capitals = 0;
          for (const city of nation.cities) {
            if (!text(city?.name) || typeof city.image !== "string" || typeof city.alt !== "string" ||
                typeof city.future !== "boolean" || typeof city.capital !== "boolean")
              return ["Check homepage city names and details."];
            const name = city.name.trim().toLowerCase();
            if (listed.has(name)) errors.push("Duplicate homepage city: " + city.name);
            listed.add(name);
            if (city.capital) capitals++;
            if (city.future && city.capital) errors.push("A future district cannot be a capital.");
            if (city.image && (!/^img\/[\w./ -]+\.(webp|png|jpe?g)(\?v=[\w-]+)?$/i.test(city.image) ||
                city.image.includes("..") || !exists(city.image.split("?")[0])))
              errors.push("Choose an existing image for " + city.name);
          }
          if (capitals > 1) errors.push("Choose one capital for " + nation.name);
        }
      }
      const cities = new Set(data.cities.map((c) => c.name));
      if (new Set(data.cities.map(c=>c.name.trim().toLowerCase())).size!==data.cities.length)
        errors.push("City names must be unique.");
      for (const c of data.cities) {
        if (c.flag && (!/^img\/flag\/[\w.-]+\.webp$/.test(c.flag) || !exists(c.flag)))
          errors.push("Choose a valid uploaded flag for "+c.name+".");
      }
      data.cities.forEach((c) => { if (!text(c.name) || !text(c.th)) errors.push("Every city needs an English and a Thai name."); });
      const keys = new Set();
      data.entries.forEach((e, i) => {
        const n = `Address ${i + 1} (${e.no || "?"} ${e.street || "?"}, ${e.city || "?"})`;
        if (!e.city || !cities.has(e.city)) errors.push(`${n}: select a district`);
        ["no", "street", "streetTh", "name", "nameTh", "owner", "ownerTh"].forEach((k) => { if (!text(e[k])) errors.push(`${n}: ${k} is empty`); });
        const have = ["x", "y", "z"].filter((k) => e[k] !== undefined).length;
        if (have && have < 3) errors.push(`${n}: give X, Y, and Z together, or none of them`);
        const key = `${e.city}|${e.no}|${e.street}`;
        if (keys.has(key)) errors.push(`${n}: this address appears twice`); keys.add(key);
      });
      return errors;
    },
  },

  departments: {
    file: "departments.json",
    prepare(data) {
      data.entries.forEach((e) => {
        ["en", "name", "th", "abbr", "short", "logo", "color", "colorDark"].forEach((k) => (e[k] = String(e[k] ?? "").trim()));
        e.key = slug(e.key || e.abbr || e.en).replace(/-/g, "");
        if (!e.name) e.name = e.en;
        if (!e.short) e.short = e.abbr;
        if (!e.colorDark) delete e.colorDark;
      });
      return data;
    },
    validate(data) {
      const errors = [];
      if (!Array.isArray(data.entries)) return ["the department list is damaged"];
      const keys = new Set(), branches = new Set(data.branches.map((b) => b.id));
      data.entries.forEach((e, i) => {
        const n = `Department ${i + 1} (${e.en || e.key || "untitled"})`;
        if (!e.key) errors.push(`${n}: it needs a key, like dod`);
        if (keys.has(e.key)) errors.push(`${n}: another department has the same key`); keys.add(e.key);
        if (!text(e.en)) errors.push(`${n}: the English name is empty`);
        if (!text(e.th)) errors.push(`${n}: the Thai name is empty`);
        if (!text(e.abbr)) errors.push(`${n}: the abbreviation is empty`);
        if (!branches.has(e.branch)) errors.push(`${n}: pick a branch`);
        if (!/^#[0-9a-fA-F]{6}$/.test(e.color)) errors.push(`${n}: the color must look like #56ccff`);
        if (e.colorDark && !/^#[0-9a-fA-F]{6}$/.test(e.colorDark)) errors.push(`${n}: the dark-mode color must look like #56ccff`);
        if (!/^img\/dept\/[\w.-]+\.(png|webp|jpe?g|svg)$/.test(e.logo) || !exists(e.logo)) errors.push(`${n}: the logo picture is missing`);
      });
      const ann = live.announcements.entries;
      const gone = [...new Set(ann.map((a) => a.by))].filter((k) => !keys.has(k));
      gone.forEach((k) => errors.push(`Announcements still use the department "${k}", so it cannot be removed. Change those announcements first.`));
      return errors;
    },
  },

  wiki: {
    file: "wiki.json",
    prepare(data) {
      const old = Object.fromEntries(live.wiki.articles.map(a=>[a.id,a]));
      const today = new Date().toISOString().slice(0, 10);
      const used = new Set(data.articles.map((a) => a.id).filter(Boolean));
      data.categories.forEach((c) => { c.id = slug(c.id || c.en); c.en = String(c.en || "").trim(); c.th = String(c.th || "").trim(); });
      data.main = data.main || {};
      data.main.featured = String(data.main.featured || "").trim();
      data.main.dyk = (data.main.dyk || []).map((x) => ({ text: String((x && x.text) ?? x ?? "").trim() })).filter((x) => x.text);
      const list = (v) => (Array.isArray(v) ? v : String(v || "").split(/[,\n]/)).map((x) => String(x).trim()).filter(Boolean);
      data.articles.forEach((a) => {
        ["th", "en", "summary", "body", "hero", "notice"].forEach((k) => (a[k] = String(a[k] ?? "").replace(/\r/g, "").trim()));
        if (a.cat && !a.cats) a.cats = [a.cat];
        delete a.cat;
        a.cats = [...new Set(list(a.cats))];
        a.aliases = list(a.aliases);
        a.seealso = [...new Set(list(a.seealso))];
        a.links = (a.links || []).map((x) => ({ label: String(x.label || "").trim(), url: String(x.url || "").trim() })).filter((x) => x.label || x.url);
        a.infobox = a.infobox || {};
        a.infobox.images = (a.infobox.images || []).map((x) => ({ src: String(x.src || "").trim(), cap: String(x.cap || "").trim() })).filter((x) => x.src);
        a.infobox.rows = (a.infobox.rows || []).map((r) => ({ k: String(r.k || "").trim(), v: String(r.v || "").trim() })).filter((r) => r.k || r.v);
        if (!a.id) { const b = slug(a.en || a.th) || "article"; let id = b, n = 2; while (used.has(id)) id = `${b}-${n++}`; a.id = id; used.add(id); }
        const key = (x) => JSON.stringify([x.th, x.en, x.cats, x.summary, x.hero, x.infobox, x.body, x.aliases, x.seealso, x.links, x.notice, x.place]);
        const o = old[a.id];
        const oldKey = o ? key({ ...o, cats: o.cats || (o.cat ? [o.cat] : []), aliases: o.aliases || [], seealso: o.seealso || [], links: o.links || [], notice: o.notice || "" }) : "";
        a.updated = o && oldKey === key(a) ? (o.updated || today) : today;
      });
      return data;
    },
    validate(data) {
      const errors = [];
      if (!Array.isArray(data.articles) || !Array.isArray(data.categories)) return ["the wiki data is damaged"];
      const cats = new Set(data.categories.map((c) => c.id));
      data.categories.forEach((c) => { if (!c.id || !text(c.en) || !text(c.th)) errors.push("Every category needs an English and a Thai name."); });
      const ids = new Set(data.articles.map((a) => a.id));
      const seen = new Set();
      data.articles.forEach((a, i) => {
        const n = `Article ${i + 1} (${a.th || a.en || "untitled"})`;
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.id)) errors.push(`${n}: the web name must use only lowercase English letters, numbers, and dashes`);
        if (seen.has(a.id)) errors.push(`${n}: another article has the same web name`);
        seen.add(a.id);
        if (!text(a.th)) errors.push(`${n}: the Thai title is empty`);
        if (!a.cats.length) errors.push(`${n}: pick at least one category`);
        a.cats.filter((c) => !cats.has(c)).forEach(() => errors.push(`${n}: a category no longer exists`));
        a.seealso.filter((x) => !ids.has(x) || x === a.id).forEach((x) => errors.push(`${n}: "See also" points to an article that does not exist (${x})`));
        a.links.forEach((l) => { if (!text(l.label) || !/^https?:\/\/\S+$/.test(l.url)) errors.push(`${n}: every outside link needs a name and an address starting with https://`); });
        const inBody = (a.body.replace(/`[^`\n]*`/g, "").match(/!\[[^\]]*\]\([^)\s]+\)/g) || []).map((m) => /\(([^)\s]+)\)$/.exec(m)[1]);
        [...inBody, a.hero, ...a.infobox.images.map((x) => x.src)].filter(Boolean)
          .filter((pp) => !/^https?:/.test(pp) && (!/^img\//.test(pp) || pp.includes("..") || !exists(pp)))
          .forEach((pp) => errors.push(`${n}: the picture ${pp} was not found`));
      });
      if (data.main.featured && !ids.has(data.main.featured)) errors.push("The featured article does not exist.");
      return errors;
    },
  },

  maps: {
    file: "maps.json",
    prepare(data) { return data; },
    validate(data) {
      const errors = [];
      if (data.routingSpeeds !== undefined && !Object.keys(defaultRoutingSpeeds).every(mode=>validRoutingSpeed(data.routingSpeeds?.[mode])))
        errors.push("Walking, driving and minecart speeds must be positive numbers in blocks per second.");
      if (!Array.isArray(data.maps)) return ["the map list is damaged"];
      data.maps.forEach((m) => {
        const n = `Map of ${m.city || "?"}`;
        if (!text(m.city)) errors.push("A map has no city name.");
        if (!/^img\/map\/[\w.-]+\.(webp|png|jpe?g)$/.test(m.img || "") || !exists(m.img || "")) errors.push(`${n}: the picture file is missing`);
        ["x0", "z0"].forEach((k) => { if (!Number.isInteger(m[k])) errors.push(`${n}: ${k} must be a whole number`); });
        if (!(m.scale > 0) || !(m.w > 0) || !(m.h > 0)) errors.push(`${n}: the size or zoom is not valid`);
      });
      return errors;
    },
  },

  // the train network and the line-diagram signs made from it (the Transit page of the admin)
  transit: {
    file: "transit.json",
    prepare(data) {
      data.stations = (data.stations || []).map((s) => {
        const o = { id: slug(s.id || s.en), en: String(s.en || "").trim(), th: String(s.th || "").trim() };
        if (s.mapLabel && String(s.mapLabel).trim()) o.mapLabel = String(s.mapLabel).trim();
        if (s.world) o.world=s.world;
        if (s.doors !== undefined) o.doors=Array.isArray(s.doors)
          ? s.doors.map(d=>({id:d?.id,name:String(d?.name ?? "").trim(),point:d?.point,
            ...(d?.address!==undefined && {address:d.address}),...(d?.lineCodes!==undefined && {lineCodes:d.lineCodes})}))
          : s.doors;
        if (s.mainDoor !== undefined) o.mainDoor=s.mainDoor;
        const walk = (s.walk || []).filter(Boolean);
        if (walk.length) o.walk = [...new Set(walk)];
        return o;
      });
      data.lines = (data.lines || []).map((l) => {
        const used = new Set((l.stops || []).map((p) => String(p.ext || "").trim()).filter(Boolean));
        // per extension: a shuttle, and the stop it leaves the line at (only what is set, only for names in use)
        const exts = Object.fromEntries(Object.entries(l.exts || {}).filter(([k]) => used.has(k)).map(([k, v]) => [k, { ...(v?.shuttle ? { shuttle: true } : {}), ...(v?.from ? { from: String(v.from) } : {}) }]).filter(([, v]) => Object.keys(v).length));
        return {
        code: String(l.code || "").trim().toUpperCase(), name: String(l.name || "").trim(), color: String(l.color || "").toLowerCase(),
        kind: l.kind === "intercity" ? "intercity" : "fmrt", loop: !!l.loop,
        level: ["underground", "ground", "elevated"].includes(l.level) ? l.level : "ground",
        ...(Number(l.layer) ? { layer: Number(l.layer) } : {}),
        stops: (l.stops || []).map((p) => {
          const o = { st: p.st, n: String(p.n || "").trim(), status: p.status || "open" };
          if (p.via?.length) o.via=p.via;
          if (p.pendingTrack===true) o.pendingTrack=true;
          for (const key of ["entrance","track"]) if (p[key]!==undefined) o[key]=p[key];
          if (p.door!==undefined) {
            o.door=p.door;
            const door=data.stations.find(s=>s.id===p.st)?.doors;
            if (Array.isArray(door)) o.entrance=door.find(d=>d.id===p.door)?.point;
          }
          if (p.label && p.label.trim()) o.label = p.label.trim();
          if (p.bars && p.bars.trim()) o.bars = p.bars.trim().toUpperCase().split(/[\s,]+/).join(" ");
          if (p.ext && String(p.ext).trim()) o.ext = String(p.ext).trim();
          return o;
        }),
        ...(Object.keys(exts).length ? { exts } : {}),
        ...(l.overview && typeof l.overview === "object" && Object.keys(l.overview).length ? { overview: l.overview } : {}),
        };
      });
      // Stop and line removal also removes the corresponding exit assignments.
      const stationLines=new Map(data.stations.map(s=>[s.id,new Set()]));
      for (const line of data.lines) for (const stop of line.stops) stationLines.get(stop.st)?.add(line.code);
      for (const station of data.stations) if (Array.isArray(station.doors)) for (const door of station.doors) {
        if (Array.isArray(door.lineCodes) && door.lineCodes.every(code=>typeof code==="string")) {
          door.lineCodes=[...new Set(door.lineCodes.map(code=>code.trim().toUpperCase()))]
            .filter(code=>stationLines.get(station.id).has(code));
        }
      }
      data.signs = (data.signs || []).map((g) => ({ ...g, id: slug(g.id || g.name) || "sign", name: String(g.name || "").trim() }));
      if (data.map && typeof data.map === "object") {
        const ids = new Set(data.stations.map((s) => s.id));
        for (const id of Object.keys(data.map.nodes || {})) if (!ids.has(id)) delete data.map.nodes[id];
      }
      return data;
    },
    validate(data) {
      const errors = [];
      const ids = new Set(), codes = new Set(), signIds = new Set();
      const worldPoint=p=>Array.isArray(p) && p.length===2 && p.every(n=>Number.isSafeInteger(n) && Math.abs(n)<=30000000);
      const entrancePoint=p=>Array.isArray(p) && p.length===2 && p.every(n=>Number.isFinite(n) && Number.isSafeInteger(n*2) && Math.abs(n)<=30000000.5);
      const doorsByStation=new Map();
      data.stations.forEach((s) => {
        if (s.world && !worldPoint(s.world)) errors.push("Invalid station position for "+s.en);
        const doors=new Set();
        doorsByStation.set(s.id,doors);
        if (s.doors!==undefined && !Array.isArray(s.doors)) errors.push(s.en+": invalid entrances.");
        if (Array.isArray(s.doors)) for (const door of s.doors) {
          if (!door || typeof door.id!=="string" || !/^[a-z0-9-]{1,80}$/.test(door.id) || doors.has(door.id) ||
              !text(door.name) || !entrancePoint(door.point) || (door.address!==undefined && !text(door.address)))
            errors.push(s.en+": give each entrance a unique ID, name and position.");
          else doors.add(door.id);
          if (door?.lineCodes!==undefined && (!Array.isArray(door.lineCodes) || door.lineCodes.some(code=>typeof code!=="string")))
            errors.push(s.en+": choose valid lines for each entrance.");
        }
        if (s.mainDoor!==undefined && !doors.has(s.mainDoor)) errors.push(s.en+": choose an existing main entrance.");
        if (!s.id || !s.en) errors.push(`A station has no English name.`);
        else if (ids.has(s.id)) errors.push(`Two stations share the id "${s.id}".`);
        ids.add(s.id);
      });
      data.stations.forEach((s) => (s.walk || []).forEach((w) => { if (!ids.has(w)) errors.push(`${s.en}: the footpath link "${w}" is not a station.`); }));
      data.lines.forEach((l) => {
        const n = `Line ${l.code || l.name || "?"}`;
        if (!/^[A-Z0-9]{1,4}$/.test(l.code)) errors.push(`${n}: the code must be 1 to 4 letters or digits.`);
        else if (codes.has(l.code)) errors.push(`${n}: two lines share this code.`);
        codes.add(l.code);
        if (!text(l.name)) errors.push(`${n}: the name is empty.`);
        if (!/^#[0-9a-f]{6}$/.test(l.color)) errors.push(`${n}: pick a color.`);
        l.stops.forEach((p, i) => {
          const pointOK=p.door===undefined ? worldPoint : entrancePoint;
          for (const key of ["entrance","track"]) if (p[key]!==undefined && !pointOK(p[key])) errors.push(n+" has an invalid "+key+" position.");
          if (p.door!==undefined && !doorsByStation.get(p.st)?.has(p.door))
            errors.push(n+", stop "+(i+1)+": choose an entrance belonging to this station.");
          if (p.pendingTrack && p.status==="open")
            errors.push(l.code+p.n+" · "+(data.stations.find(s=>s.id===p.st)?.en || p.st)+" has no connected track. Connect it in Land & Roads before opening.");
          if (p.via && (!Array.isArray(p.via) || p.via.length>1000 || !p.via.every(worldPoint))) errors.push(n+" has invalid track points.");
          if (!ids.has(p.st)) errors.push(`${n}, stop ${i + 1}: pick a station.`);
          if (!/^[\w.-]{1,6}$/.test(p.n)) errors.push(`${n}, stop ${i + 1}: the number is missing.`);
          if (!["open", "construction", "planned", "closed"].includes(p.status)) errors.push(`${n}, stop ${i + 1}: pick a status.`);
        });
      });
      data.signs.forEach((g) => {
        if (signIds.has(g.id)) errors.push(`Two signs share the id "${g.id}".`);
        signIds.add(g.id);
        if (!text(g.name)) errors.push(`A sign has no name.`);
        if (!codes.has(g.line)) errors.push(`Sign "${g.name}": pick a line.`);
        if (!(g.bw >= 1 && g.bw <= 16 && g.bh >= 1 && g.bh <= 16)) errors.push(`Sign "${g.name}": the size must be 1 to 16 blocks.`);
      });
      return errors;
    },
  },
};

SETS.news = {validate: d=>validate(d.entries), prepare: d=>({entries:d.entries.map(clean)})};
SETS.mods = {
  prepare({current,target,entries,interval=60,releases}) {
    return {current,target,interval,releases,entries:entries.map(({name,project,installed,channel,status="",note="",fork="",hash=""}) =>
      ({name,project,installed,channel,status,note,fork,hash}))};
  },
  validate({current,target,entries,interval=60,releases}) {
    const errors=[];
    if (releases) errors.push(...validateReleases(releases));
    if (![30,60,180,360,720,1440].includes(interval)) errors.push("Choose a valid mod check interval.");
    const seen=new Set();
    if (![current,target].every(v=>typeof v==="string" && /^[\w.-]{1,40}$/.test(v)))
      errors.push("Enter both Minecraft versions.");
    if (entries.length>200) errors.push("Track up to 200 mods.");
    entries.forEach(({name,project,installed,channel,status,note,fork,hash},i)=>{
      if (![name,project,installed,note,fork,hash].every(v=>typeof v==="string" && v.length<=500) ||
          !name.trim() || !installed.trim() || !/^[\w-]*$/.test(project) ||
          !["release","beta","alpha"].includes(channel) ||
          !["","Ready","Waiting","Fork","Unavailable","Optional"].includes(status) ||
          (hash && !/^[a-f0-9]{128}$/.test(hash)) ||
          (fork && (!URL.canParse(fork) || new URL(fork).protocol!=="https:")) ||
          (status==="Fork" && !fork)) errors.push("Check mod "+(i+1)+" and use an HTTPS link for forks.");
      if (project && seen.has(project)) errors.push("Duplicate project: "+project);
      seen.add(project);
    });
    return errors;
  }
};
return SETS;
}
