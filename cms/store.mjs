import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { seed, IMG_EXT, nameOk, thumbOk, validate, validateSub } from "./validation.mjs";
import { render, imageDims, getThumbnail } from "./render.mjs";

export class Problem extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function check(condition, message, status) {
  if (!condition) throw new Problem(message, status);
}

const dirs = { me: "img/elements/me", preview: "img/preview" };
const main = new Map([["index.html", "index"], ["index-th.html", "index"],
  ["pages/me.html", "me"], ["pages/me-th.html", "me"]]);
const own = Object.hasOwn;
const text = s => typeof s === "string" && s.trim();
const read = file => fs.readFileSync(file, "utf8");
const isImage = file => IMG_EXT.includes(path.extname(file).toLowerCase());

function atomic(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + "." + randomUUID() + ".tmp";
  try {
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function validImage(ext, buf) {
  const ascii = (a,b) => buf.toString("latin1",a,b);
  if (buf.length < 16) return false;
  switch (ext) {
    case ".webp": return ascii(0,4) === "RIFF" && ascii(8,12) === "WEBP";
    case ".jpg": case ".jpeg": return buf.subarray(0,3).toString("hex") === "ffd8ff";
    case ".png": return buf.subarray(0,8).toString("hex") === "89504e470d0a1a0a";
    case ".gif": return /^GIF8[79]a/.test(ascii(0,6));
    case ".avif": return /^ftyp(avi[fs])/.test(ascii(4,12));
    default: return false;
  }
}

// Only public files are present in the image's source directory. The local
// runner also applies this allowlist when working from a development checkout.
const publicPaths = [
  ".htaccess", "index.html", "index-th.html", "robots.txt", "sitemap.txt", "sitemap.xml",
  "200yrs", "css", "error", "files", "footer", "fragments", "frozenserver2", "img", "js",
  "legacy", "lovster", "me", "mynextdoorneighbor", "pages", "ttotwkatfp", "untiltheendoftime",
  "webapp", "node_modules/bootstrap/dist", "node_modules/@popperjs/core/dist"
];
function copyPublic(source, root, managed) {
  function visit(file) {
    const src = path.join(source, file);
    const stat = fs.lstatSync(src);
    if (stat.isSymbolicLink()) return;
    if (stat.isDirectory()) {
      for (const child of fs.readdirSync(src)) {
        if (!/^(?:[._]|.*\.(?:psd|md|php|bak|tmp)$)/i.test(child)) visit(file + "/" + child);
      }
    } else if (stat.isFile() && !managed.has(file)) {
      const dest = path.join(root, file);
      if (!fs.existsSync(dest) || !fs.readFileSync(dest).equals(fs.readFileSync(src))) {
        atomic(dest, fs.readFileSync(src));
      }
    }
  }
  for (const file of publicPaths) if (fs.existsSync(path.join(source, file))) visit(file);
}

export class Store {
  constructor(source, root, database) {
    this.source = source;
    this.root = root;
    fs.mkdirSync(root, {recursive:true});
    const db = this.db = new DatabaseSync(database);
    db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS revisions (
        id INTEGER PRIMARY KEY, saved TEXT NOT NULL, action TEXT NOT NULL,
        content TEXT NOT NULL CHECK(json_valid(content))
      );
      CREATE TABLE IF NOT EXISTS media (
        src TEXT PRIMARY KEY, mtime INTEGER NOT NULL, bytes BLOB NOT NULL
      );
    `);
    let row = db.prepare("SELECT * FROM revisions ORDER BY id DESC LIMIT 1").get();
    if (!row) {
      db.exec("BEGIN IMMEDIATE");
      const insert = db.prepare("INSERT INTO media VALUES (?, ?, ?)");
      for (const dir of Object.values(dirs)) {
        for (const file of fs.readdirSync(path.join(source, dir)).filter(isImage)) {
          const src = dir + "/" + file, abs = path.join(source, src);
          insert.run(src, Math.floor(fs.statSync(abs).mtimeMs), fs.readFileSync(abs));
        }
      }
      this.snapshot("Imported website", {...seed, drafts: {}});
      db.exec("COMMIT");
      row = db.prepare("SELECT * FROM revisions ORDER BY id DESC LIMIT 1").get();
    }
    this.id = row.id;
    this.data = JSON.parse(row.content);
    const media = new Set();
    for (const {src,bytes} of db.prepare("SELECT src, bytes FROM media").iterate()) {
      media.add(src);
      const dest = path.join(root, src);
      if (!fs.existsSync(dest) || !fs.readFileSync(dest).equals(bytes)) atomic(dest, bytes);
    }
    const pages = render(source, root, this.data);
    copyPublic(source, root, new Set([...media, ...pages.keys(), ...Object.keys(seed.subs).map(name => "me/" + name + ".html")]));
    // Recover from an interrupted publish, a restore or a container replacement.
    const me = path.join(root, "me");
    fs.mkdirSync(me, {recursive:true});
    for (const name of fs.readdirSync(me)) {
      if (/^[\w-]+\.html$/.test(name) && !pages.has("me/" + name) &&
          (own(seed.subs, name.slice(0,-5)) || !fs.existsSync(path.join(source, "me", name)))) {
        fs.unlinkSync(path.join(me, name));
      }
    }
    for (const [file, html] of pages) {
      const dest = path.join(root, file);
      if (!fs.existsSync(dest) || read(dest) !== html) atomic(dest, html);
    }
    this.rendered = pages;
  }

  snapshot(action, data) {
    const {lastInsertRowid} = this.db.prepare("INSERT INTO revisions(saved, action, content) VALUES (?, ?, ?)")
      .run(new Date().toISOString(), action, JSON.stringify(data));
    this.db.prepare("DELETE FROM revisions WHERE id <= ?").run(lastInsertRowid - 50);
    return lastInsertRowid;
  }

  publish(action, next) {
    const pages = render(this.source, this.root, next);
    const updates = new Map([...pages].filter(([file, html]) => this.rendered.get(file) !== html));
    for (const file of this.rendered.keys()) {
      if (!pages.has(file)) updates.set(file, file.startsWith("me/") ? null : read(path.join(this.source,file)));
    }
    const undo = new Map();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const id = this.snapshot(action, next);
      for (const [file, html] of updates) {
        const dest = path.join(this.root, file);
        undo.set(dest, fs.existsSync(dest) ? read(dest) : null);
        if (html === null) fs.rmSync(dest, {force:true});
        else atomic(dest, html);
      }
      this.db.exec("COMMIT");
      this.id = id;
      this.data = next;
      this.rendered = pages;
      return {ok:true, changed:[...updates.keys()]};
    } catch (err) {
      this.db.exec("ROLLBACK");
      for (const [file, value] of undo) {
        if (value === null) fs.rmSync(file, {force:true});
        else atomic(file, value);
      }
      throw err;
    }
  }

  scanPages() {
    const pages = [];
    const walk = folder => {
      for (const f of fs.readdirSync(path.join(this.root, folder), {withFileTypes:true})) {
        const file = folder + f.name;
        if (f.isDirectory() && !["legacy","frozenserver2","node_modules","api","img","files"].includes(f.name)) {
          walk(file + "/");
        } else if (f.isFile() && file.endsWith(".html")) {
          const html = read(path.join(this.root, file));
          if (!/<head\b/i.test(html)) continue;
          const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] || file;
          const group = folder ? folder.split("/")[0] : "(main)";
          const sub = /^me\/([\w-]+)\.html$/.exec(file)?.[1];
          const managed = main.get(file) || (sub && own(this.data.subs, sub) ? "sub:" + sub : null);
          pages.push({file, title, group, thumbnail:getThumbnail(html), managed});
        }
      }
    };
    walk("");
    const nat = new Intl.Collator("en", {numeric:true});
    return pages.sort((a,b) => nat.compare(a.group,b.group) || nat.compare(a.file,b.file));
  }

  images(kind) {
    const dir = kind === "preview" ? dirs.preview : dirs.me;
    return this.db.prepare("SELECT src, mtime, length(bytes) AS bytes FROM media WHERE src LIKE ? ORDER BY mtime DESC")
      .all(dir + "/%").map(i => ({...i, name:path.basename(i.src)}));
  }

  get(route, params) {
    const {entries,subs,drafts,bio,specs} = this.data;
    switch (route) {
      case "content": return {entries, subpages:Object.keys(subs), bio};
      case "history": return this.db.prepare("SELECT id,saved,action FROM revisions ORDER BY id DESC").all();
      case "subpages": return {pages:Object.entries({...subs,...drafts}).sort(([a],[b])=>a.localeCompare(b)).map(([name,d]) =>
        ({name,lang:d.lang,title:d.title,sections:d.sections.length, draft:own(drafts,name), published:own(subs,name),
          blocks:d.sections.reduce((n,s)=>n+s.blocks.length,0)}))};
      case "subpage": {
        const name = params.get("name");
        check(own(subs,name) || own(drafts,name), "Unknown page", 404);
        return {data:drafts[name] ?? subs[name], draft:own(drafts,name), published:own(subs,name)};
      }
      case "images": return {images:this.images(params.get("kind"))};
      case "thumbspecs": return specs;
      case "allpages": return {pages:this.scanPages()};
      case "thumbfiles": {
        const pages = this.scanPages();
        return {files:this.images("preview").map(i => ({...i, dims:imageDims(this.root,i.src),
          generated:!!specs[i.src], spec:specs[i.src], usedBy:pages.filter(p=>p.thumbnail===i.src).map(p=>p.file)}))};
      }
      default: throw new Problem("Unknown action",404);
    }
  }

  upload(params, buf) {
    const dir = params.get("kind") === "preview" ? dirs.preview : dirs.me;
    const name = params.get("name") || "", ext = path.extname(name).toLowerCase();
    check(validImage(ext,buf), "Choose a valid WebP, JPG, PNG, GIF or AVIF image.");
    const stem = path.basename(name,path.extname(name)).toLowerCase().replace(/[^a-z0-9_-]+/g,"_").slice(0,60) || "photo";
    const base = dir + "/" + stem;
    let src = base + ext;
    if (params.get("overwrite") === "1") {
      check(dir === dirs.preview && own(this.data.specs,src), "Only generated thumbnails can be replaced.");
    } else {
      let n = 2;
      while (fs.existsSync(path.join(this.root,src))) src = base + "-" + n++ + ext;
    }
    const dest = path.join(this.root,src);
    const old = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT OR REPLACE INTO media VALUES (?, ?, ?)").run(src, Date.now(), buf);
      atomic(dest, buf);
      this.db.exec("COMMIT");
      return {ok:true, src, bytes:buf.length};
    } catch (err) {
      this.db.exec("ROLLBACK");
      if (old) atomic(dest, old);
      else fs.rmSync(dest,{force:true});
      throw err;
    }
  }

  change(route, p) {
    check(p && typeof p === "object", "Expected a JSON object.");
    const next = structuredClone(this.data);
    const {subs,drafts} = next;
    const name = p.name;
    switch (route) {
      case "save": {
        const errors = validate(p.entries);
        check(!errors.length, errors.join(" "));
        for (const entry of p.entries) {
          if (entry.subpage) for (const lang of ["en","th"]) {
            const slug = entry.subpage[lang];
            check(own(subs,slug), "Publish " + slug + " before linking to it.");
          }
        }
        next.entries = p.entries;
        return this.publish("Published lists", next);
      }
      case "bio":
        check(text(p.en) && text(p.th), "Write the bio in English and Thai.");
        next.bio = {en:p.en, th:p.th};
        return this.publish("Published bio", next);
      case "subpage/create": {
        check(nameOk(name) && name !== "constructor" && !name.endsWith("_th") && name.length <= 77, "Use a short lowercase name without the _th suffix.");
        const create = (slug, lang, title) => {
          check(text(title), "A title is required.");
          check(!own(subs,slug) && !own(drafts,slug) && !fs.existsSync(path.join(this.source,"me",slug+".html")),
            "That page name is already in use.");
          drafts[slug] = {lang, title:title.trim(), subtitle:"", countUnit:"", prefix:"SEC",
            kicker:lang === "en" ? "PORTFOLIO / EXPERIENCES" : "พอร์ตโฟลิโอ / ประสบการณ์",
            thumbnail:next.pages.me.thumbnail, sections:[]};
        };
        create(name,"en",p.title);
        if (p.thai !== undefined) create(name+"_th","th",p.thai);
        return this.publish("Created draft · " + name, next);
      }
      case "subpage":
      case "subpage/delete": {
        check(nameOk(name) && (own(subs,name) || own(drafts,name)), "Unknown page.",404);
        if (route === "subpage/delete") {
          check(!next.entries.some(e => e.subpage && Object.values(e.subpage).includes(name)),
            "Remove the link to this page from Lists first.");
          delete drafts[name];
          delete subs[name];
          return this.publish("Removed · " + name,next);
        }
        const errors = validateSub(p.data);
        check(!errors.length, errors.join(" "));
        check(p.data.lang === (subs[name] ?? drafts[name]).lang, "Language cannot change.");
        if (p.draft) {
          drafts[name] = p.data;
          return this.publish("Saved draft · " + name, next);
        }
        delete drafts[name];
        subs[name] = p.data;
        return this.publish("Published · " + name, next);
      }
      case "setthumbs": {
        check(Array.isArray(p.changes) && p.changes.length, "Select a thumbnail first.");
        const known = new Map(this.scanPages().map(page=>[page.file,page]));
        for (const {file,thumbnail} of p.changes) {
          check(known.has(file) && thumbOk(thumbnail), "Invalid page or image.");
          check(/^https?:/.test(thumbnail) || (isImage(thumbnail) && fs.existsSync(path.join(this.root,thumbnail))), "Image not found.");
          const key = known.get(file).managed;
          if (key?.startsWith("sub:")) {
            const slug = key.slice(4);
            subs[slug].thumbnail = thumbnail;
            if (drafts[slug]) drafts[slug].thumbnail = thumbnail;
          } else if (key) next.pages[key].thumbnail = thumbnail;
          else next.overrides[file] = thumbnail;
        }
        return this.publish("Published thumbnails",next);
      }
      case "thumbspec": {
        check(/^img\/preview\/[\w-]+\.webp$/.test(p.src) && this.db.prepare("SELECT 1 FROM media WHERE src=?").get(p.src),
          "Unknown thumbnail.");
        check(text(p.spec?.title), "Add a title.");
        const {title,left,right,footer,theme} = p.spec;
        next.specs[p.src] = {title,left,right,footer,theme};
        return this.publish("Saved thumbnail design",next);
      }
      case "restore": {
        const row = this.db.prepare("SELECT content FROM revisions WHERE id=?").get(p.id);
        check(row, "This revision is no longer available.",404);
        return this.publish("Restored revision " + p.id,JSON.parse(row.content));
      }
      default: throw new Problem("Unknown action",404);
    }
  }
}
