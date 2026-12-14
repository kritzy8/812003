import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { rules } from "./validate.mjs";
import * as render from "./render.mjs";

export const source = path.resolve(import.meta.dirname, "../frozenserver2");
const seed = JSON.parse(fs.readFileSync(path.join(import.meta.dirname,"seed.json")));
const planKey = /^transit:[a-z0-9]+(?:-[a-z0-9]+)*$/;
export class Problem extends Error {
  constructor(message,status=400) { super(message); this.status=status; }
}

function output(data) {
  const { _readme, plan, ...net } = data.transit;
  return new Map([
    ["data/news.js",render.render(data.news.entries)],
    ["data/announcements.js",render.renderAnnouncements(data.announcements.entries)],
    ["data/departments.js",render.renderDepartments(data.departments)],
    ["data/addresses.js",render.renderAddresses(data.addresses)],
    ["data/elections.js",render.renderElections(data.elections)],
    ["data/wiki.js",render.renderWiki(data.wiki)],
    ["data/laws.js",render.renderLaws(data.laws.entries,new Set(data.wiki.articles.map(a=>a.id)))],
    ["data/maps.js",render.renderMaps(data.maps)],
    ["network",JSON.stringify(net)+"\n"]
  ]);
}

export class Store {
  constructor(dir) {
    fs.mkdirSync(dir,{recursive:true});
    const db=this.db=new DatabaseSync(path.join(dir,"fs2.sqlite"));
    db.exec(`PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS revisions(
        id INTEGER PRIMARY KEY, saved TEXT, action TEXT, content TEXT CHECK(json_valid(content)));
      CREATE TABLE IF NOT EXISTS media(src TEXT PRIMARY KEY, bytes BLOB NOT NULL, public INTEGER NOT NULL);`);
    const row=db.prepare("SELECT * FROM revisions ORDER BY id DESC LIMIT 1").get();
    if (!row) {
      db.exec("BEGIN IMMEDIATE");
      const insert=db.prepare("INSERT INTO media VALUES(?,?,1)");
      for (const sub of ["wiki","map","dept"]) {
        const base=path.join(source,"img",sub);
        for (const f of fs.readdirSync(base,{recursive:true})) {
          if (/\.(webp|png|jpe?g|svg|gif)$/i.test(f))
            insert.run("img/"+sub+"/"+f.replaceAll("\\","/"),fs.readFileSync(path.join(base,f)));
        }
      }
      this.record("Imported Frozen Server 2",{live:seed,drafts:{},plans:{}});
      db.exec("COMMIT");
    } else {
      this.state=JSON.parse(row.content);
      this.id=row.id;
    }
    this.refresh();
  }
  refresh() {
    this.work={...this.state.live,...this.state.drafts};
    this.live=output(this.state.live);
    this.preview=output(this.work);
  }
  record(action,next) {
    this.id=this.db.prepare("INSERT INTO revisions(saved,action,content) VALUES(?,?,?)")
      .run(new Date().toISOString(),action,JSON.stringify(next)).lastInsertRowid;
    this.db.prepare("DELETE FROM revisions WHERE id<=?").run(this.id-50);
    this.state=next;
  }
  check(version) {
    if (version!==String(this.id)) throw new Problem("Another tab saved changes. Copy your edits and reload before trying again.",409);
  }
  info() { return {revision:this.id,drafts:Object.keys(this.state.drafts)}; }
  get(name) {
    if (Object.hasOwn(this.work,name)) return this.work[name];
    if (Object.hasOwn(this.state.plans,name)) return this.state.plans[name];
    throw new Problem("Unknown section.",404);
  }
  history() { return this.db.prepare("SELECT id,action,saved FROM revisions ORDER BY id DESC").all(); }
  exists = src => !!this.db.prepare("SELECT 1 FROM media WHERE src=?").get(src) ||
    (/^img\/[\w./ -]+$/.test(src) && !src.includes("..") && fs.existsSync(path.join(source,src)));
  commit(action,next,media=[],publish=false) {
    // Render first. Failed validation or rendering must never replace the active site.
    const work={...next.live,...next.drafts};
    const live=output(next.live), preview=output(work);
    const db=this.db, previous=this.id, state=this.state;
    db.exec("BEGIN IMMEDIATE");
    try {
      const insert=db.prepare("INSERT INTO media VALUES(?,?,0)");
      for (const [src,bytes] of media) insert.run(src,bytes);
      if (publish) {
        const content=JSON.stringify(next.live);
        const expose=db.prepare("UPDATE media SET public=1 WHERE src=?");
        for (const {src} of db.prepare("SELECT src FROM media WHERE public=0").all()) {
          if (content.includes(src) || src.startsWith(next.live.maps.world?.tiles+"/")) expose.run(src);
        }
      }
      this.record(action,next);
      db.exec("COMMIT");
      Object.assign(this,{live,preview,work});
    } catch (err) {
      this.state=state; this.id=previous;
      db.exec("ROLLBACK");
      throw err;
    }
    return {ok:true,...this.info()};
  }
  change(key,p,media=[]) {
    const next=structuredClone(this.state);
    if (key==="restore") {
      const row=this.db.prepare("SELECT content FROM revisions WHERE id=?").get(p.id);
      if (!row) throw new Problem("Revision unavailable.",404);
      const old=JSON.parse(row.content);
      next.plans=old.plans;
      next.drafts={};
      for (const [name,data] of Object.entries({...old.live,...old.drafts}))
        if (JSON.stringify(data)!==JSON.stringify(next.live[name])) next.drafts[name]=data;
      return this.commit("Restored workspace #"+p.id,next);
    }
    if (key==="publish" || key==="discard") {
      const names=Object.keys(next.drafts);
      if (!names.length) throw new Problem("No saved drafts.");
      if (key==="publish") next.live=this.work;
      next.drafts={};
      return this.commit((key==="publish"?"Published ":"Discarded ")+names.join(", "),next,[],key==="publish");
    }
    if (key==="transit-plan-delete") {
      const name="transit:"+p.id;
      if (!Object.hasOwn(next.plans,name)) throw new Problem("Unknown plan.",404);
      delete next.plans[name];
      return this.commit("Removed "+name,next);
    }
    if (key!=="save" && key!=="set") throw new Problem("Unknown action.",404);
    const name=key==="save"?"news":p.name;
    const plan=typeof name==="string" && name.length<=100 && planKey.test(name);
    if (!plan && (typeof name!=="string" || !Object.hasOwn(seed,name))) throw new Problem("Invalid section.");
    const rule=rules(this.exists,this.work)[plan?"transit":name];
    const data=rule.prepare(key==="save"?p:p.data);
    const errors=rule.validate(data);
    if (errors.length) return {ok:false,errors};
    if (plan) next.plans[name]=data;
    else next.drafts[name]=data;
    return {...this.commit("Saved "+name,next,media),count:data.entries?.length};
  }
}
