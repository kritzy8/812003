import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { Store } from "./store.mjs";
import { seed, validate, validateSub } from "./validation.mjs";

const source = path.resolve(import.meta.dirname,"..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),"portfolio-test-"));
const root = path.join(tmp,"site");
const db = path.join(tmp,"portfolio.sqlite");
const read = f => fs.readFileSync(path.join(root,f),"utf8");
const exists = f => fs.existsSync(path.join(root,f));
const pass = randomUUID();
const origin = "https://editor.example.org";
Object.assign(process.env,{ADMIN_PASSWORD:pass, CMS_DATA:tmp, CMS_PUBLIC:root, ADMIN_ORIGIN:origin, SITE_ORIGIN:"https://812003.xyz"});
const { server, store } = await import("./server.mjs");
after(()=>{
  if (store.db.isOpen) store.db.close();
  fs.rmSync(tmp,{recursive:true,force:true});
});

// Exercise the real HTTP listener with isolated request streams, without binding a port.
let cookie = "";
async function request(url, payload, override = {}) {
  const req = Readable.from(payload === undefined ? [] : [Buffer.from(
    typeof payload === "string" || Buffer.isBuffer(payload) ? payload : JSON.stringify(payload))]);
  req.url = url;
  req.method = payload === undefined ? "GET" : "POST";
  req.headers = {host:"editor.example.org",origin,cookie,"x-admin":"1","if-match":String(store.id),...override};
  const headers = {};
  return new Promise(resolve=>server.emit("request",req,{
    setHeader(key,value) { headers[key] = value; },
    writeHead(status,values) { this.status=status; Object.assign(headers,values); },
    end(body) {
      const data = headers["Content-Type"].startsWith("application/json") ? JSON.parse(body) : body;
      resolve({status:this.status,headers,data});
    }
  }));
}
const api = (name,...args) => request("/_admin/api/"+name,...args);

test("migration keeps bilingual content, copy and galleries",()=>{
  assert.equal(store.data.entries.length,22);
  assert.equal(Object.keys(store.data.subs).length,14);
  assert.equal(store.rendered.size,20);
  assert.deepEqual(validate(seed.entries),[]);
  for (const d of Object.values(seed.subs)) assert.deepEqual(validateSub(d),[]);
  const normalize = s => s.split("<body>").at(-1).replace(/<[^>]*>/g,"")
    .replaceAll("&nbsp;","").replaceAll("&amp;","&").replaceAll("&middot;","·")
    .replaceAll("&lt;","<").replaceAll("&#39;","'").replace(/\s+/g,"");
  for (const [file] of store.rendered) {
    const old = fs.readFileSync(path.join(source,file),"utf8");
    assert.equal(normalize(read(file)),normalize(old),file);
    assert.equal(read(file).match(/<img\b/g)?.length,old.match(/<img\b/g)?.length,file);
  }
  for (const f of ["_admin","cms",".git","frozenserver2/_admin","frozenserver2/_originals","api/config.php"]) assert(!exists(f));
  assert(exists(".htaccess") && exists("footer/footer.html") && exists("frozenserver2/index.html"));
});

test("session, origin, stale writes and private files",async()=>{
  assert.match((await request("/_admin")).data,/Sign in/);
  assert.equal((await api("content")).status,401);
  assert.equal((await api("login","invalid")).status,401);
  assert.equal((await api("login",pass,{origin:"https://other.example.org"})).status,403);
  const result = await api("login",pass);
  assert.equal(result.status,200);
  assert.match(result.headers["Set-Cookie"],/HttpOnly; SameSite=Strict;.+ Secure/);
  cookie = result.headers["Set-Cookie"].split(";")[0];
  assert.match((await request("/admin")).data,/Publish bio/);
  assert.equal((await request("/api/config.php")).status,404);
  assert.equal((await request("/_admin/seed.json")).status,404);
  assert.equal((await api("content")).data.entries.length,22);
  assert.equal((await api("save",{},{"if-match":"0"})).status,409);
  assert.equal((await api("save",{},{"x-admin":""})).status,403);
  assert.equal((await api("save",{entries:[{}]})).status,400);
  assert.equal((await api("subpage/create",{name:"../bad",title:"Invalid"})).status,400);
  assert.equal(store.id,1);
});

test("draft, publish, edit, delete, restore and atomic bilingual creation",async()=>{
  const name="sample";
  const create = {name,title:"New page",thai:"เรื่องใหม่"};
  assert.equal((await api("subpage/create",create)).status,200);
  assert.equal((await api("subpage/create",create)).status,400);
  const {data} = (await api("subpage?name=sample")).data;
  assert.equal((await api("subpage?name=sample_th")).data.data.lang,"th");
  data.sections=[{heading:"First",blocks:[{type:"text",text:"Test **bold** <script>alert(1)</script>"}]}];
  assert.equal((await api("subpage",{name,data,draft:true})).status,200);
  assert(!exists("me/sample.html"));
  assert.equal((await api("subpage",{name,data})).status,200);
  const live = read("me/sample.html");
  assert.match(live,/<strong>bold<\/strong> &lt;script&gt;/);
  assert(!live.includes("metro-coop") && !live.includes("/me/sample_th"));
  data.title="Revised";
  assert.equal((await api("subpage",{name,data,draft:true})).status,200);
  assert.equal(read("me/sample.html"),live);
  assert.equal((await api("subpage",{name,data})).status,200);
  const id=store.id;
  assert.match(read("me/sample.html"),/Revised/);
  assert.equal((await api("subpage/delete",{name:"msccoop"})).status,400);
  assert.equal((await api("subpage/delete",{name})).status,200);
  assert(!exists("me/sample.html"));
  assert.equal((await api("restore",{id})).status,200);
  assert.match(read("me/sample.html"),/Revised/);
  data.sections[0].blocks=[{type:"html",html:"<svg onload='bad()'>"}];
  assert.equal((await api("subpage",{name,data})).status,400);
});

test("live list updates, thumbnails, uploads, bio and logout",async()=>{
  const entries = structuredClone(seed.entries);
  entries[0].title.en="Example & Co.";
  assert.equal((await api("save",{entries})).status,200);
  assert.match(read("index.html"),/Example &amp; Co\./);
  const changes = ["index.html","pages/card.html"].map(file=>({file,thumbnail:"img/preview/404-thumbnail.webp"}));
  assert.equal((await api("setthumbs",{changes})).status,200);
  for (const f of ["index.html","index-th.html","pages/card.html"]) assert.match(read(f),/404-thumbnail\.webp/);
  assert((await api("thumbfiles")).data.files.length > 1);
  assert.equal((await api("upload?name=bad.png","not an image")).status,400);
  const buf = fs.readFileSync(path.join(source,"img/preview/main-thumbnail.webp"));
  const result = await api("upload?name=test.webp",buf);
  assert.equal(result.status,200);
  assert.deepEqual((await request("/"+result.data.src)).data,buf);
  assert.equal((await api("bio",{en:"Testing",th:"ทดสอบ"})).status,200);
  assert.match(read("fragments/bio-th.html"),/ทดสอบ/);
  assert.equal((await api("logout",{})).status,200);
  assert.equal((await api("content")).status,401);
});

test("online backup restores the complete database into a separate directory",()=>{
  const run = (mode, dir, input) => spawnSync(process.execPath,[path.join(import.meta.dirname,"backup.mjs"),mode],{
    env:{...process.env,CMS_DATA:dir},input,maxBuffer:128*1024*1024
  });
  const copy = run("export",tmp);
  assert.equal(copy.status,0,copy.stderr.toString());
  const dir = path.join(tmp,"restore");
  fs.mkdirSync(dir);
  const result = run("restore",dir,copy.stdout);
  assert.equal(result.status,0,result.stderr.toString());
  const check = new DatabaseSync(path.join(dir,"portfolio.sqlite"),{readOnly:true});
  try {
    assert.equal(check.prepare("SELECT max(id) AS id FROM revisions").get().id,store.id);
    assert.deepEqual(check.prepare("SELECT src,length(bytes) FROM media ORDER BY src").all(),
      store.db.prepare("SELECT src,length(bytes) FROM media ORDER BY src").all());
  } finally { check.close(); }
});

test("restart recovers published HTML and media without overwriting edits",()=>{
  store.db.close();
  fs.unlinkSync(path.join(root,"img/elements/me/test.webp"));
  fs.unlinkSync(path.join(root,"me/sample.html"));
  const restored = new Store(source,root,db);
  try {
    assert.match(read("me/sample.html"),/Revised/);
    assert(exists("img/elements/me/test.webp"));
    assert.equal(restored.data.bio.th,"ทดสอบ");
    assert.deepEqual(restored.change("save",{entries:restored.data.entries}).changed,[]);
    assert.equal(restored.db.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
  } finally { restored.db.close(); }
});
