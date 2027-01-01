import {createHash} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {Problem,source} from "./store.mjs";
import {mediaWriter,unpack} from "./storage.mjs";

export const archiveLimit=200e6;
const hash=data=>createHash("sha256").update(data).digest("hex");
const groupPattern=/^(img\/map\/[\w-]+-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})(?:\/\d+\/\d+_\d+|-city-\d+)\.webp$/;

// Look inside article markup as well as ordinary fields. Tile URLs are built
// dynamically from the world directory, which may be the only stored reference.
function references(data) {
  const paths=new Set(),tiles=new Set();
  function collect(text) {
    // Index URL prefixes once even for wiki articles with many embedded images.
    for (const match of text.matchAll(/img\//g)) {
      const start=match.index;
      for (const ext of text.slice(start,start+512).matchAll(/\.(?:webp|png|jpe?g|gif|svg|avif)/gi)) {
        paths.add(text.slice(start,start+ext.index+ext[0].length));
      }
    }
  }
  function visit(v) {
    if (typeof v==="string") {
      if (v.includes("img/")) collect(v);
      if (v.includes("%")) {
        try { collect(decodeURIComponent(v)); } catch { /* Keep literal text. */ }
      }
    } else if (v && typeof v==="object") {
      if (typeof v.tiles==="string") tiles.add(v.tiles.replace(/\/+$/,"")+"/");
      for (const item of Object.values(v)) visit(item);
    }
  }
  visit(data);
  return src=>paths.has(src) || [...tiles].some(prefix=>src.startsWith(prefix));
}

// Cache one byte per ordered media path per historical snapshot. Never keep
// revision JSON, article text or image bytes alive between reports.
const historyCache=new WeakMap();
const maxCachedBytes=8*1024*1024;

function inventory(db,cacheHistory) {
  // Keep image BLOBs out of sorting and window-function temporary tables.
  const rows=db.prepare(`SELECT src,public,blob_id,length(bytes) AS size
    FROM media JOIN blobs ON blobs.id=media.blob_id ORDER BY src`).all();
  const groups=new Map(),copies=new Map();
  for (const row of rows) {
    copies.set(row.blob_id,(copies.get(row.blob_id)||0)+1);
    const id=groupPattern.exec(row.src)?.[1] || row.src;
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(row);
  }
  for (const row of rows) row.copies=copies.get(row.blob_id);
  function mark(data,status) {
    const used=references(data);
    for (const row of rows) if (!row.status && used(row.src)) row.status=status;
  }
  const paths=cacheHistory ? hash(JSON.stringify(rows.map(row=>row.src))) : null;
  const previous=historyCache.get(db);
  const next=new Map();
  let current=true;
  for (const revision of db.prepare("SELECT content FROM revisions ORDER BY id DESC").iterate()) {
    if (current) {
      const state=JSON.parse(unpack(revision.content));
      mark(state.live,"Active");
      mark(state.drafts,"Draft");
      const {live,drafts,...privateData}=state;
      mark(privateData,"Protected");
      current=false;
    } else if (!cacheHistory || next.size>=50 || (next.size+1)*rows.length>maxCachedBytes) {
      mark(JSON.parse(unpack(revision.content)),"Protected");
    } else {
      const key=hash(revision.content);
      let matches=next.get(key) ?? (previous?.paths===paths ? previous.entries.get(key) : undefined);
      if (!matches) {
        const used=references(JSON.parse(unpack(revision.content)));
        // Include even currently active paths. They may be history-only after a save.
        matches=Uint8Array.from(rows,row=>used(row.src));
      }
      next.set(key,matches);
      for (let i=0;i<rows.length;i++) if (matches[i]) rows[i].status ??= "Protected";
    }
  }
  if (current) throw new Problem("History is unavailable. Media cleanup is disabled.");
  // Replace only after a complete scan, dropping revisions no longer retained.
  if (cacheHistory) historyCache.set(db,{paths,entries:next});
  return {groups,rows};
}

function summary(id,items) {
  const tiles=items.filter(r=>r.src.startsWith(id+"/")).length;
  const cities=items.filter(r=>r.src.startsWith(id+"-city-")).length;
  const unique=new Map();
  for (const row of items) {
    if (!unique.has(row.blob_id)) unique.set(row.blob_id,{remaining:row.copies,size:row.size});
    unique.get(row.blob_id).remaining--;
  }
  const payload=[...unique.values()];
  const size=payload.reduce((n,r)=>n+r.size,0);
  const reclaim=payload.reduce((n,r)=>n+(r.remaining?0:r.size),0);
  return {id,tiles,cities,paths:items.length,size,reclaim};
}

function analyze(db,{cacheHistory=false}={}) {
  const {groups,rows}=inventory(db,cacheHistory);
  const candidates=[],held=[];
  for (const [id,items] of groups) {
    const unused=items.filter(r=>!r.status);
    if (!unused.length) continue;
    const info=summary(id,items);
    const reason=unused.length!==items.length ? "Part of a referenced import" :
      items.some(r=>!r.public) ? "Private upload" :
      items.some(r=>r.src.length>512 || r.src.includes("..") || !/^img\/[\w./-]+\.(?:webp|png|jpe?g|gif|svg|avif)$/i.test(r.src)) ? "Nonstandard path" :
      items.some(r=>fs.existsSync(path.join(source,r.src))) ? "Bundled site file" :
      info.size>archiveLimit-1e6 ? "Too large for browser transfer" : null;
    if (reason) {
      for (const r of unused) r.status="Protected";
      held.push({id,reason,paths:unused.length});
    } else {
      for (const r of items) r.status=info.tiles||info.cities?"Superseded":"Unreferenced";
      candidates.push(info);
    }
  }
  const counts={Active:0,Draft:0,Protected:0,Superseded:0,Unreferenced:0};
  for (const row of rows) counts[row.status]++;
  return {groups,counts,held,candidates,shared:rows.filter(r=>r.copies>1).length};
}

export function mediaUsage(db) {
  // Only the report uses cached references. Export and removal always rescan.
  const {groups, ...report}=analyze(db,{cacheHistory:true});
  const exists=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='media_archives'").get();
  report.archives=exists?db.prepare("SELECT * FROM media_archives ORDER BY saved DESC").all():[];
  return report;
}

// A deterministic JSON header followed by one binary payload per distinct image.
// A complete copy of shared bytes travels with the archive for independent recovery.
export function exportMedia(db,id) {
  const {groups,candidates}=analyze(db);
  if (!candidates.some(c=>c.id===id)) throw new Problem("This media is protected or unavailable. Scan again.",409);
  const data=[],indexes=new Map(),entries=[];
  const read=db.prepare("SELECT bytes FROM blobs WHERE id=?");
  for (const row of groups.get(id)) {
    if (!indexes.has(row.blob_id)) {
      indexes.set(row.blob_id,data.length);
      data.push(read.get(row.blob_id).bytes);
    }
    entries.push([row.src,row.public,indexes.get(row.blob_id)]);
  }
  const header=JSON.stringify({format:"fs2-media-1",id,entries,sizes:data.map(b=>b.length)});
  const packed=Buffer.concat([Buffer.from(header+"\n"),...data]);
  if (packed.length>archiveLimit) throw new Problem("Archive exceeds the transfer limit.",413);
  return packed;
}

function remove(db,id,bytes) {
  // Recompute eligibility AND compare every byte while holding the write lock.
  if (!exportMedia(db,id).equals(bytes)) throw new Problem("Select the exact archive downloaded for this group.");
  const meta=JSON.parse(bytes.toString("utf8",0,bytes.indexOf(10)));
  db.exec(`CREATE TABLE IF NOT EXISTS media_archives(
    digest TEXT PRIMARY KEY, id TEXT NOT NULL, saved TEXT NOT NULL, paths INTEGER NOT NULL)`);
  db.prepare("INSERT INTO media_archives VALUES(?,?,?,?)").run(hash(bytes),id,new Date().toISOString(),meta.entries.length);
  const unlink=db.prepare("DELETE FROM media WHERE src=? RETURNING blob_id");
  const ids=new Set(meta.entries.map(([src])=>unlink.get(src).blob_id));
  db.exec("CREATE INDEX IF NOT EXISTS media_by_blob ON media(blob_id)");
  const prune=db.prepare("DELETE FROM blobs WHERE id=? AND NOT EXISTS(SELECT 1 FROM media WHERE blob_id=?)");
  for (const key of ids) prune.run(key,key);
}

function restore(db,id,bytes) {
  // Only previously verified archives from this database can recreate public URLs.
  const key=hash(bytes);
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='media_archives'").get() ||
      !db.prepare("SELECT 1 FROM media_archives WHERE digest=? AND id=?").get(key,id))
    throw new Problem("This file does not match the archived group.");
  const end=bytes.indexOf(10);
  const {format,entries,sizes}=JSON.parse(bytes.toString("utf8",0,end));
  if (format!=="fs2-media-1") throw new Problem("Unknown archive format.");
  let offset=end+1;
  const data=sizes.map(n=>{
    const start=offset;
    offset+=n;
    return bytes.subarray(start,offset);
  });
  const put=mediaWriter(db);
  const exists=db.prepare("SELECT 1 FROM media WHERE src=?");
  for (const [src,visible,index] of entries) {
    if (exists.get(src)) throw new Problem("A URL is already in use. No files were restored.",409);
    put(src,data[index],visible);
  }
  db.prepare("DELETE FROM media_archives WHERE digest=?").run(key);
}

export function changeMedia(db,action,id,bytes) {
  db.exec("BEGIN IMMEDIATE");
  try {
    if (action==="media-remove") remove(db,id,bytes);
    else if (action==="media-restore") restore(db,id,bytes);
    else throw new Problem("Unknown media action.");
    db.exec("COMMIT");
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
  // Compaction is separate from the committed archive. A busy disk must
  // never make a completed removal appear to have failed.
  let compacted=false;
  if (action==="media-remove") {
    try {
      db.exec("VACUUM");
      compacted=db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get().busy===0;
    } catch { /* SQLite can reuse the pages on subsequent writes. */ }
  }
  return {ok:true,compacted};
}
