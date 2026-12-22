import {createHash} from "node:crypto";
import {gzipSync,gunzipSync} from "node:zlib";
import fs from "node:fs";

const digest=bytes=>createHash("sha256").update(bytes).digest();
export const pack=json=>gzipSync(json,{level:1});
export const unpack=bytes=>gunzipSync(bytes).toString("utf8");

export function mediaWriter(db) {
  const add=db.prepare("INSERT INTO blobs(digest,bytes) VALUES(?,?) ON CONFLICT(digest) DO NOTHING");
  const find=db.prepare("SELECT id,bytes FROM blobs WHERE digest=?");
  const link=db.prepare("INSERT INTO media(src,blob_id,public) VALUES(?,?,?)");
  return (src,bytes,visible)=>{
    const key=digest(bytes);
    const result=add.run(key,bytes);
    let id=result.lastInsertRowid;
    if (!result.changes) {
      const existing=find.get(key);
      if (!Buffer.from(existing.bytes).equals(bytes)) throw Error("Image content mismatch");
      id=existing.id;
    }
    link.run(src,id,visible);
  };
}

export function verifyStorage(db) {
  const version=db.prepare("PRAGMA user_version").get().user_version;
  if (version!==0 && version!==1) throw Error("Unsupported FS2 database version");
  if (db.prepare("PRAGMA integrity_check").get().integrity_check!=="ok" ||
      db.prepare("PRAGMA foreign_key_check").get() ||
      !db.prepare("SELECT 1 FROM media LIMIT 1").get()) throw Error("Invalid FS2 database");
  let last;
  for (const row of db.prepare("SELECT id,saved,action,content FROM revisions ORDER BY id").iterate()) {
    last=JSON.parse(version ? unpack(row.content) : row.content);
    if (!Array.isArray(last?.live?.news?.entries) || !last.drafts || !last.plans)
      throw Error("Invalid FS2 revision");
  }
  if (!last) throw Error("Missing FS2 revision");
  if (version) {
    for (const row of db.prepare("SELECT digest,bytes FROM blobs").iterate())
      if (!digest(row.bytes).equals(row.digest)) throw Error("Damaged FS2 media");
    if (db.prepare("SELECT 1 FROM media m LEFT JOIN blobs b ON b.id=m.blob_id WHERE b.id IS NULL").get())
      throw Error("Missing FS2 media");
  } else db.prepare("SELECT src,bytes,public FROM media LIMIT 1").get();
}

// Upgrade once, before either listener opens. All old tables survive a failed transaction.
export function initializeStorage(db) {
  db.exec("PRAGMA foreign_keys=ON");
  const version=db.prepare("PRAGMA user_version").get().user_version;
  if (version===1) return;
  if (version!==0) throw Error("Unsupported FS2 database version");
  db.exec("BEGIN IMMEDIATE");
  let legacy;
  try {
    legacy=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='revisions'").get();
    if (legacy) {
      verifyStorage(db);
      db.exec("ALTER TABLE revisions RENAME TO old_revisions; ALTER TABLE media RENAME TO old_media");
    }
    db.exec(`
      CREATE TABLE revisions(id INTEGER PRIMARY KEY, saved TEXT, action TEXT, content BLOB NOT NULL);
      CREATE TABLE blobs(id INTEGER PRIMARY KEY, digest BLOB NOT NULL UNIQUE, bytes BLOB NOT NULL);
      CREATE TABLE media(src TEXT PRIMARY KEY, blob_id INTEGER NOT NULL REFERENCES blobs(id), public INTEGER NOT NULL);
      PRAGMA user_version=1;`);
    if (legacy) {
      const insert=db.prepare("INSERT INTO revisions VALUES(?,?,?,?)");
      for (const r of db.prepare("SELECT * FROM old_revisions").iterate()) {
        const compressed=pack(r.content);
        if (unpack(compressed)!==r.content) throw Error("Revision compression failed");
        insert.run(r.id,r.saved,r.action,compressed);
      }
      const put=mediaWriter(db);
      for (const row of db.prepare("SELECT * FROM old_media").iterate()) put(row.src,row.bytes,row.public);
      if (db.prepare(`SELECT 1 FROM old_media o LEFT JOIN media m ON m.src=o.src
        LEFT JOIN blobs b ON b.id=m.blob_id WHERE o.bytes IS NOT b.bytes OR o.public IS NOT m.public`).get())
        throw Error("Media migration failed");
      db.exec("DROP TABLE old_revisions; DROP TABLE old_media");
      verifyStorage(db);
    }
    db.exec("COMMIT");
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
  if (legacy) db.exec("VACUUM; PRAGMA wal_checkpoint(TRUNCATE)");
}

export function storageReport(db) {
  const one=sql=>db.prepare(sql).get();
  const page=one("PRAGMA page_size").page_size;
  // Group only numeric lengths, keeping image bytes out of SQLite's temporary sort.
  const categories=db.prepare(`WITH lengths AS MATERIALIZED (SELECT id,length(bytes) AS n FROM blobs)
    SELECT CASE WHEN src LIKE 'img/map/%' THEN 'Maps'
    WHEN src LIKE 'img/wiki/%' THEN 'Wiki' WHEN src LIKE 'img/dept/%' THEN 'Departments'
    ELSE 'Other' END AS label, count(*) AS paths, sum(n) AS size
    FROM media JOIN lengths ON lengths.id=media.blob_id GROUP BY label ORDER BY size DESC`).all();
  return {
    database:page*one("PRAGMA page_count").page_count,
    reusable:page*one("PRAGMA freelist_count").freelist_count,
    wal:fs.statSync(db.location()+"-wal",{throwIfNoEntry:false})?.size || 0,
    history:one("SELECT count(*) AS entries, sum(length(content)) AS size FROM revisions"),
    media:one("SELECT count(*) AS entries, sum(length(bytes)) AS size FROM blobs"),
    privatePaths:one("SELECT count(*) AS n FROM media WHERE public=0").n,
    categories
  };
}
