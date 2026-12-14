import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { DatabaseSync, backup } from "node:sqlite";

const dir = process.env.CMS_DATA;
if (!dir) throw Error("Missing CMS_DATA.");
const live = path.join(dir, "portfolio.sqlite");
const tmp = path.join(dir, randomUUID() + ".sqlite");
const mode = process.argv[2];
function verify(db) {
  const row = db.prepare("SELECT content FROM revisions ORDER BY id DESC LIMIT 1").get();
  if (!row || !Array.isArray(JSON.parse(row.content).entries) ||
      !db.prepare("SELECT src,mtime,bytes FROM media LIMIT 1").get() ||
      db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") {
    throw Error("Invalid portfolio database.");
  }
}

try {
  if (mode === "export") {
    const db = new DatabaseSync(live, {readOnly:true});
    try {
      verify(db);
      await backup(db, tmp);
    } finally { db.close(); }
    await pipeline(fs.createReadStream(tmp), process.stdout);
  } else if (mode === "restore") {
    // Run with the editor stopped. SQLite's backup API replaces the target transactionally.
    await pipeline(process.stdin, fs.createWriteStream(tmp, {flags:"wx",mode:0o600}));
    const db = new DatabaseSync(tmp, {readOnly:true});
    try {
      verify(db);
      await backup(db, live);
    } finally { db.close(); }
    console.error("Portfolio database restored.");
  } else throw Error("Use export or restore.");
} finally {
  for (const suffix of ["","-shm","-wal"]) fs.rmSync(tmp+suffix, {force:true});
}
