import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { rules, imageDims } from "./validate.mjs";
import { validateLand, validateEntranceAddresses, places, mapOutput, atlasData, landStationDefaults } from "./land.mjs";
import { syncEntranceAddresses } from "../frozenserver2/js/station-entrances.mjs";
import { syncPlots } from "./linked-plots.mjs";
import * as render from "./render.mjs";

export const source = path.resolve(import.meta.dirname, "../frozenserver2");
const seed = JSON.parse(fs.readFileSync(path.join(import.meta.dirname,"seed.json")));
const planKey = /^transit:[a-z0-9]+(?:-[a-z0-9]+)*$/;
export class Problem extends Error {
  constructor(message,status=400) { super(message); this.status=status; }
}

// Only changes to the published layers, pins, flags or imagery affect the public time.
function mapContent(data) {
  return render.renderMaps(data.maps)+mapOutput(data)+render.renderAddresses(data.addresses)+JSON.stringify(atlasData(data));
}

function mapTimes(previous,next,saved) {
  if (!previous) return {live:saved,preview:saved,admin:saved};
  const before={...previous.live,...previous.drafts};
  const after={...next.live,...next.drafts};
  const liveContent=mapContent(next.live);
  const previewContent=mapContent(after);
  const live=liveContent===mapContent(previous.live) ? previous.mapTimes.live : saved;
  const changed=previewContent!==mapContent(before);
  const preview=previewContent===liveContent ? live : changed ? saved : previous.mapTimes.preview;
  const landChanged=JSON.stringify(before.land || [])!==JSON.stringify(after.land || []);
  const zoningChanged=after.addresses.entries.some((a,i)=>a.zoning!==before.addresses.entries[i]?.zoning);
  const admin=changed || landChanged || zoningChanged ? saved : previous.mapTimes.admin;
  return {live,preview,admin};
}

function output(data) {
  const { _readme, plan, ...net } = data.transit;
  return new Map([
    ["data/news.js",render.render(data.news.entries)],
    ["data/announcements.js",render.renderAnnouncements(data.announcements.entries)],
    ["data/departments.js",render.renderDepartments(data.departments)],
    ["data/addresses.js",render.renderAddresses(data.addresses)],
    ["data/elections.js",render.renderElections(data.elections)],
    ["data/wiki.js",render.renderWiki(data.wiki,places(data))],
    ["data/laws.js",render.renderLaws(data.laws.entries,new Set(data.wiki.articles.map(a=>a.id)))],
    ["data/maps.js",render.renderMaps(data.maps)+mapOutput(data)],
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
      if (!this.state.mapTimes) {
        // Recover timestamps for pre-existing databases from retained revisions.
        let previous;
        for (const revision of db.prepare("SELECT id,saved,content FROM revisions ORDER BY id").iterate()) {
          const state=JSON.parse(revision.content);
          const baseline=!previous && revision.id!==1;
          state.mapTimes=mapTimes(previous,state,baseline ? null : revision.saved);
          previous=state;
        }
        this.state.mapTimes=previous.mapTimes;
      }
    }
    this.refresh();
  }
  refresh() {
    this.work={...this.state.live,...this.state.drafts};
    this.live=output(this.state.live);
    this.preview=output(this.work);
  }
  record(action,next) {
    const saved=new Date().toISOString();
    next.mapTimes=mapTimes(this.state,next,saved);
    this.id=this.db.prepare("INSERT INTO revisions(saved,action,content) VALUES(?,?,?)")
      .run(saved,action,JSON.stringify(next)).lastInsertRowid;
    this.db.prepare("DELETE FROM revisions WHERE id<=?").run(this.id-50);
    this.state=next;
  }
  check(version) {
    if (version!==String(this.id)) throw new Problem("Another tab saved changes. Copy your edits and reload before trying again.",409);
  }
  info() { return {revision:this.id,drafts:Object.keys(this.state.drafts),mapUpdated:this.state.mapTimes.admin}; }
  get(name) {
    if (name==="addresses") return {...this.work.addresses,entries:this.land().addresses};
    if (Object.hasOwn(this.work,name)) return this.work[name];
    if (Object.hasOwn(this.state.plans,name)) return this.state.plans[name];
    throw new Problem("Unknown section.",404);
  }
  land() {
    const features=structuredClone(this.work.land || []),addresses=structuredClone(this.work.addresses.entries);
    syncPlots(features,addresses);
    return {features,addresses, cities:this.work.addresses.cities,
      plans:this.state.areaPlans || []};
  }
  places() { return places(this.work,true); }
  landEditor() {
    const {lines,stations}=this.work.transit;
    return {land:{...this.land(),transit:{lines,stations}},stationDefaults:landStationDefaults(this.work),
      ...render.mapMetadata(this.work.maps)};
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
      for (const [src,filename] of media) insert.run(src,fs.readFileSync(filename));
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
  change(key,p,media=new Map()) {
    const next=structuredClone(this.state);
    if (key==="restore") {
      const row=this.db.prepare("SELECT content FROM revisions WHERE id=?").get(p.id);
      if (!row) throw new Problem("Revision unavailable.",404);
      const old=JSON.parse(row.content);
      next.plans=old.plans;
      next.areaPlans=old.areaPlans || [];
      if (next.live.land && !old.live.land) old.live.land=[];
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
    if (key==="city") {
      const maps=structuredClone(this.work.maps);
      const addresses=structuredClone(this.work.addresses);
      const name=p.name.trim(), th=p.th.trim();
      if (!name || name==="__proto__") throw new Problem("Enter a city name.");
      const matches=value=>value.toLowerCase()===name.toLowerCase();
      const previous=maps.maps.find(m=>matches(m.city));
      const record=addresses.cities.find(c=>matches(c.name));
      const city=record?.name || previous?.city || name;
      if (p.create && (previous || record)) throw new Problem("This city exists. Select it to edit its map.");
      if (th || record || !previous || p.flag) {
        if (!th) throw new Problem("Enter the Thai city name.");
        const entry=record || {name:city};
        if (!record && !previous) entry.flag="";
        entry.th=th;
        if (p.flag) entry.flag=p.flag;
        if (!record) addresses.cities.push(entry);
      }
      if (p.map) {
        const {img,x0,z0,blocksW,blocksH,scale}=p.map;
        if (![1,2,4].includes(scale) || ![x0,z0,blocksW,blocksH].every(Number.isSafeInteger) ||
            blocksW<1 || blocksH<1) throw new Problem("Check the city bounds and zoom.");
        const w=blocksW*scale,h=blocksH*scale;
        const row=this.db.prepare("SELECT bytes FROM media WHERE src=?").get(img);
        const dims=row && imageDims(Buffer.from(row.bytes));
        if (!dims || dims.w!==w || dims.h!==h) throw new Problem("The city image must match its bounds and zoom.");
        const world=maps.world;
        const detail=!!world && scale>world.scale/2**(world.minLevel || 0);
        const entry={city,img,x0,z0,blocksW,blocksH,scale,w,h,detail};
        if (previous) maps.maps[maps.maps.indexOf(previous)]=entry;
        else maps.maps.push(entry);
      }
      const checks=rules(this.exists,this.work);
      const errors=[...checks.maps.validate(maps),...checks.addresses.validate(addresses)];
      if (errors.length) return {ok:false,errors};
      if (p.map) next.drafts.maps=maps;
      if (JSON.stringify(addresses.cities)!==JSON.stringify(this.work.addresses.cities))
        next.drafts.addresses=addresses;
      return this.commit("Saved city "+city,next);
    }
    if (key==="land") {
      if (!Array.isArray(p.features) || !Array.isArray(p.plans) || !Array.isArray(p.addresses))
        throw new Problem("Invalid map data.");
      const addresses={...this.work.addresses, entries:p.addresses};
      const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
      const before=this.land();
      const mapChanged=!same(p.addresses,before.addresses) || !same(p.features,before.features);
      // Saving only a private plan must not stage older linked records for publication.
      if (mapChanged) {
        const rule=rules(this.exists,this.work).addresses;
        if (!same(p.addresses,before.addresses)) rule.prepare(addresses);
        syncPlots(p.features,addresses.entries,before.addresses);
        if (!same(p.addresses,this.work.addresses.entries)) {
          const errors=rule.validate(addresses);
          if (errors.length) return {ok:false,errors};
          next.drafts.addresses=addresses;
        }
        if (!same(p.features,this.work.land || [])) next.drafts.land=p.features;
      }
      const errors=validateLand({...this.work,land:p.features,addresses},p.plans);
      if (errors.length) return {ok:false,errors};
      if (p.transit || next.drafts.addresses) {
        const rule=rules(this.exists,this.work).transit;
        const network=structuredClone(this.work.transit);
        if (p.transit) rule.prepare(Object.assign(network,{lines:p.transit.lines,stations:p.transit.stations}));
        const issues=rule.validate(network);
        if (issues.length) return {ok:false,errors:issues};
        issues.push(...validateEntranceAddresses(network,addresses.entries));
        if (issues.length) return {ok:false,errors:issues};
        syncEntranceAddresses(network,addresses.entries);
        if (!same(network,this.work.transit)) next.drafts.transit=network;
      }
      next.areaPlans=p.plans;
      const updated=next.drafts.transit;
      return {...this.commit("Saved Land & Roads",next), addresses:addresses.entries,features:p.features,
        transit:updated && {lines:updated.lines,stations:updated.stations}};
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
    const rule=rules(src=>media.has(src) || this.exists(src),this.work)[plan?"transit":name];
    const data=rule.prepare(key==="save"?p:p.data);
    if (name==="addresses") {
      const features=structuredClone(this.work.land || []);
      syncPlots(features,data.entries,this.land().addresses);
      if (JSON.stringify(features)!==JSON.stringify(this.work.land || [])) next.drafts.land=features;
    }
    const errors=rule.validate(data);
    if (errors.length) return {ok:false,errors};
    if (name==="addresses" || name==="transit") {
      const network=name==="transit" ? data : structuredClone(this.work.transit);
      const addresses=name==="addresses" ? data.entries : this.work.addresses.entries;
      const issues=validateEntranceAddresses(network,addresses);
      if (issues.length) return {ok:false,errors:issues};
      syncEntranceAddresses(network,addresses);
      if (name==="addresses" && JSON.stringify(network)!==JSON.stringify(this.work.transit)) next.drafts.transit=network;
    }
    if (name==="addresses" || name==="wiki") {
      const issues=validateLand({...this.work,...next.drafts,[name]:data},[]);
      if (issues.length) return {ok:false,errors:issues};
    }
    if (plan) next.plans[name]=data;
    else next.drafts[name]=data;
    return {...this.commit("Saved "+name,next,media),count:data.entries?.length};
  }
}
