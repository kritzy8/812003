import http from "node:http";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Store, source } from "./store.mjs";

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"fs2-test-"));
const pass=randomUUID(),origin="http://127.0.0.1:4174";
Object.assign(process.env,{CMS_DATA:tmp,ADMIN_ORIGIN:origin,ADMIN_PASSWORD:pass,SITE_ORIGIN:"http://localhost:8081"});
const {server,web,store}=await import("./server.mjs");
after(()=>{
  server.close(); web.close();
  if (store.db.isOpen) store.db.close();
  fs.rmSync(tmp,{recursive:true,force:true});
});
for (const app of [server,web]) await new Promise(resolve=>app.listen(0,"127.0.0.1",resolve));
let cookie="";
const base="/frozenserver2/_admin", api=base+"/api/";
function call(url,payload,headers={},app=server) {
  const post=payload!==undefined;
  return new Promise((resolve,reject)=>{
    const req=http.request({hostname:"127.0.0.1",port:app.address().port,path:url,
      method:post?"POST":"GET",
      headers:{host:new URL(origin).host,cookie,origin,"x-admin":"1","if-match":String(store.id),...headers}
    },async res=>{
      const chunks=[];
      for await (const chunk of res) chunks.push(chunk);
      resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers}));
    });
    req.on("error",reject);
    req.end(post && typeof payload!=="string" && !Buffer.isBuffer(payload)?JSON.stringify(payload):payload);
  });
}
const live=url=>call(url,undefined,{},web);
async function ok(url,data) {
  const r=await call(url,data);
  if (!r.ok) assert.fail(url+" "+await r.text());
  return r.json();
}
test("migration matches all public data",async()=>{
  for (const [rel,text] of store.live) {
    const file=rel==="network"?"../webapp/transit/fs2-network.json":rel;
    assert.equal(text,fs.readFileSync(path.join(source,file),"utf8").replaceAll("\r",""));
    assert.equal(await (await live(rel==="network"?"/webapp/transit/fs2-network.json":"/frozenserver2/"+rel)).text(),text);
  }
});
test("login, isolation and editor dependencies",async()=>{
  assert.equal((await live(base)).status,404);
  assert.equal((await live("/frozenserver2/_originals/test.jpg")).status,404);
  assert.equal((await call(api+"news")).status,401);
  assert.equal((await call(api+"login",pass,{origin:"https://example.com"})).status,403);
  assert.equal((await call(api+"login","incorrect")).status,401);
  const r=await call(api+"login",pass);
  assert.equal(r.status,200);
  cookie=r.headers.get("set-cookie").split(";")[0];
  for (const page of [base,base+"/data",base+"/transit"]) {
    const html=await (await call(page)).text();
    assert.match(html,/workspace.js/);
    for (const [,src] of html.matchAll(/(?:src|href)="(\/[^"]+)"/g))
      assert.equal((await call(src)).status,200,src);
  }
});
test("draft isolation, stale writes, publish and recovery",async()=>{
  const news=await ok(api+"news"), url="/frozenserver2/data/news.js";
  const before=store.id;
  news.entries[0].en="Private editor test";
  await ok(api+"save",news);
  assert.equal((await call(api+"publish",{},{"if-match":String(before)})).status,409);
  assert.match(await (await call(url)).text(),/Private editor test/);
  assert.doesNotMatch(await (await live(url)).text(),/Private editor test/);
  await ok(api+"publish",{});
  await ok(api+"restore",{id:before});
  assert.match(await (await live(url)).text(),/Private editor test/);
  assert.doesNotMatch(await (await call(url)).text(),/Private editor test/);
  await ok(api+"publish",{});
  assert.doesNotMatch(await (await live(url)).text(),/Private editor test/);
  assert.equal((await call(api+"save",{entries:[]})).status,400);
});
test("all sections save, plans stay private, uploaded media follows publishing",async()=>{
  for (const name of Object.keys(store.work)) await ok(api+"set",{name,data:store.work[name]});
  const plan={...store.work.transit,plan:{name:"Private plan"}};
  await ok(api+"set",{name:"transit:sample",data:plan});
  assert.equal((await ok(api+"transit-plans"))[0].name,"Private plan");
  await ok(api+"transit-plan-delete?id=sample","");
  assert.equal((await ok(api+"transit-plans")).length,0);
  const bytes=fs.readFileSync(path.join(source,"img/dept/fed.png"));
  const {img}=await ok(api+"dept-logo?name=test",bytes);
  const url="/frozenserver2/"+img;
  assert.equal((await live(url)).status,404);
  assert.equal((await call(url)).status,200);
  const data=structuredClone(store.work.departments);
  data.entries[0].logo=img;
  await ok(api+"set",{name:"departments",data});
  await ok(api+"publish",{});
  assert.equal((await live(url)).status,200);
  await ok(api+"logout",{});
  assert.equal((await call(api+"history")).status,401);
});
test("online backup, restore and restart",()=>{
  const target=path.join(tmp,"restore");
  fs.mkdirSync(target);
  const run=(mode,dir,input)=>spawnSync(process.execPath,[path.join(import.meta.dirname,"backup.mjs"),mode],
    {env:{...process.env,CMS_DATA:dir},input,maxBuffer:100e6});
  const backup=run("export",tmp);
  assert.equal(backup.status,0,backup.stderr.toString());
  const restore=run("restore",target,backup.stdout);
  assert.equal(restore.status,0,restore.stderr.toString());
  const copy=new Store(target);
  try {
    assert.equal(copy.id,store.id);
    assert.equal(copy.live.get("data/departments.js"),store.live.get("data/departments.js"));
    assert.ok(copy.exists(copy.work.departments.entries[0].logo));
  } finally { copy.db.close(); }
});
