import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { DatabaseSync, backup } from "node:sqlite";
import {createGzip,createGunzip} from "node:zlib";
import {verifyStorage} from "./storage.mjs";

const dir = process.env.CMS_DATA;
if (!dir) throw Error("Missing CMS_DATA.");
const live = path.join(dir, "fs2.sqlite");
const tmp = path.join(dir, randomUUID() + ".sqlite");
const mode = process.argv[2];
const archive=tmp+".gz";
const output=file=>fs.createWriteStream(file,{flags:"wx",mode:0o600});

try {
  if (mode === "export") {
    const db = new DatabaseSync(live, {readOnly:true});
    try {
      await backup(db, tmp);
    } finally { db.close(); }
    const snapshot=new DatabaseSync(tmp,{readOnly:true});
    try { verifyStorage(snapshot); } finally { snapshot.close(); }
    const filters=process.argv[3]==="--gzip" ? [createGzip({level:1})] : [];
    await pipeline(fs.createReadStream(tmp), ...filters, process.stdout);
  } else if (mode === "restore") {
    // Run with the editor stopped. SQLite's backup API replaces the target transactionally.
    await pipeline(process.stdin,output(archive));
    const header=Buffer.alloc(2), fd=fs.openSync(archive,"r");
    try { fs.readSync(fd,header); } finally { fs.closeSync(fd); }
    if (header.readUInt16BE()===0x1f8b)
      await pipeline(fs.createReadStream(archive),createGunzip(),output(tmp));
    else fs.renameSync(archive,tmp);
    const db = new DatabaseSync(tmp, {readOnly:true});
    try {
      verifyStorage(db);
      await backup(db, live);
    } finally { db.close(); }
    console.error("FS2 database restored.");
  } else throw Error("Use export or restore.");
} finally {
  for (const suffix of ["","-shm","-wal",".gz"]) fs.rmSync(tmp+suffix, {force:true});
}
