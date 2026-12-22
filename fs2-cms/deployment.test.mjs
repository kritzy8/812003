import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {createHash,randomUUID} from "node:crypto";
import {test,after} from "node:test";
import {mediaWriter} from "./storage.mjs";
import {StaticDeployment} from "./deployment.mjs";
import {source} from "./store.mjs";

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"fs2-deployment-test-"));
const password=randomUUID(), origin="http://127.0.0.1:4174";
Object.assign(process.env,{CMS_DATA:path.join(tmp,"db"),STATIC_EXPORT_DIR:path.join(tmp,"exports"),
  ADMIN_ORIGIN:origin,ADMIN_PASSWORD:password,SITE_ORIGIN:"http://localhost:8081"});
const {server,web,store}=await import("./server.mjs");
for (const app of [server,web]) await new Promise(resolve=>app.listen(0,"127.0.0.1",resolve));
after(()=>{
  server.close(); web.close(); store.db.close();
  fs.rmSync(tmp,{recursive:true,force:true});
});

const api="/frozenserver2/_admin/api/";
let cookie="";
function request(url,payload,app=server) {
  return new Promise((resolve,reject)=>{
    const req=http.request({hostname:"127.0.0.1",port:app.address().port,path:url,
      method:payload===undefined?"GET":"POST",headers:{host:new URL(origin).host,cookie,origin,"x-admin":"1","if-match":String(store.id)}},async res=>{
      const chunks=[];
      for await (const chunk of res) chunks.push(chunk);
      resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers}));
    });
    req.on("error",reject);
    req.end(typeof payload==="string"?payload:payload!==undefined?JSON.stringify(payload):undefined);
  });
}
async function ok(key,payload) {
  const res=await request(api+key,payload);
  assert.equal(res.status,200,await res.clone().text());
  return res.json();
}
const read=(release,file)=>fs.readFileSync(path.join(release.folder,file),"utf8");
const hash=text=>createHash("sha256").update(text).digest("hex").slice(0,12);

test("static deployment exports published files, versions assets and preserves the last good release",async()=>{
  assert.equal((await request(api+"deployment")).status,401);
  assert.equal((await request(api+"deployment",undefined,web)).status,404);
  assert.equal((await request(api+"deployment",{},web)).status,405);
  const login=await request(api+"login",password);
  assert.equal(login.status,200);
  cookie=login.headers.get("set-cookie").split(";")[0];
  const initial=await ok("deployment");
  assert.equal(initial.error,null);
  assert.ok(initial.latest.files>300);
  const first=initial.latest;
  assert.deepEqual(fs.readdirSync(first.folder).sort(),["frozenserver2","webapp"]);
  assert.equal(fs.existsSync(path.join(first.folder,"frozenserver2","_admin")),false);
  assert.equal(fs.existsSync(path.join(first.folder,"frozenserver2","_originals")),false);
  assert.equal(fs.existsSync(path.join(first.folder,"frozenserver2","DESIGN.md")),false);
  for (const [name,content] of store.live) {
    const rel=name==="network"?"webapp/transit/fs2-network.json":"frozenserver2/"+name;
    assert.equal(read(first,rel),content);
  }
  const firstMap=read(first,"frozenserver2/map.html");
  assert.match(firstMap,/datetime="[\dT:.Z-]+"/);
  assert.match(firstMap,/js\/map\.js\?v=[a-f0-9]{12}/);
  assert.match(read(first,"frozenserver2/js/map.js"),/from "\.\/transit-topology\.mjs\?v=[a-f0-9]{12}"/);
  assert.ok(read(first,"frozenserver2/js/map.js").includes("data/atlas.json?v="+hash(read(first,"frozenserver2/data/atlas.json"))));

  const maps=structuredClone(store.state.live.maps), old=maps.world.tiles, tiles="img/map/export-test-world";
  const media=store.db.prepare("SELECT src,bytes FROM media JOIN blobs ON blobs.id=media.blob_id WHERE src LIKE ?").all(old+"/%");
  const put=mediaWriter(store.db);
  for (const {src,bytes} of media) put(tiles+src.slice(old.length),bytes,0);
  const privatePath="img/wiki/deployment-private.webp";
  put(privatePath,media[0].bytes,0);
  const city=maps.maps[0],cityImage="img/map/deployment-city.webp";
  put(cityImage,store.db.prepare("SELECT bytes FROM media JOIN blobs ON blobs.id=media.blob_id WHERE src=?").get(city.img).bytes,0);
  city.img=cityImage; maps.world.tiles=tiles;
  await ok("set",{name:"maps",data:maps});
  const draft=await ok("deployment",{});
  assert.equal(draft.latest.folder,first.folder);
  assert.equal(fs.existsSync(path.join(first.folder,"frozenserver2",tiles)),false);
  const published=await ok("publish",{});
  assert.equal(published.deployment.error,null);
  const second=published.deployment.latest;
  assert.notEqual(second.folder,first.folder);
  assert.equal(published.deployment.previous.folder,first.folder);
  assert.notEqual(read(second,"frozenserver2/map.html"),firstMap);
  assert.notEqual(read(second,"frozenserver2/js/tiles.js"),read(first,"frozenserver2/js/tiles.js"));
  assert.ok(read(second,"frozenserver2/data/maps.js").includes(tiles));
  for (const {src,bytes} of media)
    assert.deepEqual(fs.readFileSync(path.join(second.folder,"frozenserver2",tiles+src.slice(old.length))),Buffer.from(bytes));
  assert.ok(fs.existsSync(path.join(second.folder,"frozenserver2",cityImage)));
  assert.equal(fs.existsSync(path.join(second.folder,"frozenserver2",privatePath)),false);
  // An incomplete managed image set must fail without replacing the previous complete release.
  const missing=tiles+media[0].src.slice(old.length);
  store.db.prepare("DELETE FROM media WHERE src=?").run(missing);
  const failure=await ok("deployment",{});
  assert.match(failure.error,/Missing 1 published image file/);
  assert.equal(failure.latest.folder,second.folder);
  assert.ok(fs.existsSync(path.join(second.folder,"frozenserver2",missing)));
  put(missing,media[0].bytes,1);
  const retry=await ok("deployment",{});
  assert.equal(retry.error,null);
  assert.equal(retry.latest.folder,second.folder);
  assert.equal(retry.previous.folder,first.folder);
  assert.equal(JSON.parse(fs.readFileSync(path.join(path.dirname(second.folder),"manifest.json"),"utf8")).files,second.files);
});

test("frontend-only rebuild produces a new cache version without publishing drafts",()=>{
  const fixture=path.join(tmp,"frontend");
  fs.mkdirSync(fixture);
  for (const entry of fs.readdirSync(source,{withFileTypes:true})) {
    if (entry.isDirectory() && ["css","js","img","html"].includes(entry.name))
      fs.cpSync(path.join(source,entry.name),path.join(fixture,entry.name),{recursive:true});
    else if (entry.isFile() && entry.name.endsWith(".html"))
      fs.copyFileSync(path.join(source,entry.name),path.join(fixture,entry.name));
  }
  const exporter=new StaticDeployment(path.join(tmp,"frontend-exports"),fixture);
  const first=exporter.build(store);
  assert.equal(first.error,null);
  const rev=store.id;
  const css=path.join(fixture,"css/fs2.css");
  fs.appendFileSync(css,"\n/* Frontend deployment test */\n");
  const updated=exporter.build(store);
  assert.equal(updated.error,null);
  assert.equal(store.id,rev);
  assert.notEqual(updated.latest.folder,first.latest.folder);
  assert.equal(updated.previous.folder,first.latest.folder);
  assert.notEqual(read(updated.latest,"frozenserver2/map.html").match(/css\/fs2\.css\?v=[a-f0-9]+/)[0],
    read(first.latest,"frozenserver2/map.html").match(/css\/fs2\.css\?v=[a-f0-9]+/)[0]);
  assert.match(read(updated.latest,"frozenserver2/css/fs2.css"),/Frontend deployment test/);
});
