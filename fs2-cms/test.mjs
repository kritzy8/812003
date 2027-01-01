import http from "node:http";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { initializeStorage,unpack,verifyStorage,pack,mediaWriter } from "./storage.mjs";
import {mediaUsage,exportMedia,changeMedia} from "./media-archive.mjs";
import { spawnSync } from "node:child_process";
import {area, simple, overlaps, within, zones, roadSurface, splitRoad, nearSurface, roadConnections, joinRoads} from "./geometry.mjs";
import {validateLand, mapOutput, atlasData, places} from "./land.mjs";
import {boundaryStyle,sharedBoundaries} from "../frozenserver2/js/admin-boundaries.mjs";
import {traceWater,surfacePixel,biomePixel,bridgeGaps} from "./water.mjs";
import {boundsOf,spatialIndex,checkLand,createOutlineChecker,districtFor,plotChoices} from "./geometry.mjs";

import {railNetwork,directions,trackSegments,stationLocations,stationMarkers,trackSplit,defaultRoutingSpeeds} from "../frozenserver2/js/navigation.mjs";
import {extensionsOf,trackPairs,mainLineDisplayStops} from "../frozenserver2/js/transit-topology.mjs";
import {exitServesLine, reuseEntrances, mergeEntrances, stationStops} from "../frozenserver2/js/station-entrances.mjs";
import {addressRoadGroups,closestEdge,roundaboutPoints,roadSnap,connectNode,connectSelf,divideRoad,mergeRoads,withoutRoadNode} from "./geometry.mjs";
import { Store, source } from "./store.mjs";
import {syncPlots} from "./linked-plots.mjs";
import {placeIcons,placeIcon} from "../frozenserver2/js/place-icons.mjs";
import {glyphs} from "../frozenserver2/js/place-glyphs.mjs";
import {roadCrossingStripes} from "../frozenserver2/js/road-crossings.mjs";
import { LAW_TYPES, LAW_HIERARCHY, resolveLaws, registerDate, usesFourTierRegister } from "../frozenserver2/js/law-register.mjs";
import { rules } from "./validate.mjs";
import { runInNewContext } from "node:vm";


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
test("address pins resolve by name, allow an override or plain dot and validate published choices",()=>{
  const a={id:"test",name:"BLACKPINK School",zoning:"Industrial"};
  const data={addresses:{entries:[a]},land:[],wiki:{articles:[]},transit:{lines:[],stations:[]}};
  for (const key of placeIcons.keys()) assert.ok(glyphs[key]?.[2]);
  assert.equal(placeIcon(a).icon,"school");
  a.placeIcon="book-open";
  assert.deepEqual(validateLand(data,[]),[]);
  assert.equal(placeIcon(atlasData(data).addresses[0]).icon,"book-open");
  a.placeIcon="dot";
  assert.equal(placeIcon(a),null);
  a.placeIcon="invalid";
  assert.ok(validateLand(data,[]).some(s=>s.includes("place icon")));
});
test("international zones belong to a host and keep the original address and district",()=>{
  const host={type:"country",id:"host",name:"Host",visible:true,color:"#ffffff",islands:[],points:[[0,0],[100,0],[100,100],[0,100]]};
  const zone={...host,id:"un",name:"UN Headquarters",international:true,country:host.id,points:[[10,10],[50,10],[50,50],[10,50]]};
  const district={type:"district",id:"city",name:"City",country:host.id,points:host.points};
  const pin={id:"pin",name:"United Nations",city:"City",x:20,y:70,z:20};
  const data={land:[host,zone,district],addresses:{entries:[pin,{...pin,id:"other",x:60}]},wiki:{articles:[]},transit:{lines:[],stations:[]}};
  assert.deepEqual(validateLand(data,[]),[]);
  assert.deepEqual(atlasData(data).addresses.map(a=>a.internationalZone),["un",undefined]);
  assert.equal(places(data).find(f=>f.id===zone.id).country,host.id);
  assert.equal(pin.city,"City");
  assert.ok(boundaryStyle("international","map").dash.length);
  assert.deepEqual(sharedBoundaries([zone,{...host,points:[[50,10],[70,10],[70,50],[50,50]]}]),[]);
  zone.visible=false;
  assert.equal(atlasData(data).addresses[0].internationalZone,undefined);
  assert.equal(atlasData(data,true).addresses[0].internationalZone,zone.id);
  zone.country=zone.id;
  assert.ok(validateLand(data,[]).some(e=>e.includes("host country")));
  zone.country=host.id;
  zone.points=[[10,10],[101,10],[101,50],[10,50]];
  assert.ok(validateLand(data,[]).some(e=>e.includes("inside its host")));
});
test("plot picker ranks by pin containment and nearest edge without changing links",()=>{
  const plots=["Zulu","Beta","Alpha"].map((name,i)=>{
    const x=i*5;
    return {id:name,name,points:[[x,0],[x+4,0],[x+4,4],[x,4]]};
  });
  const pin={x:1,z:1,plot:"Alpha"};
  assert.deepEqual(plotChoices(pin,plots).map(p=>p.label),["Zulu · Inside","Beta · 3.5 blocks","Alpha · 8.5 blocks"]);
  assert.equal(plotChoices({...pin,x:11},plots)[0].id,"Alpha");
  assert.deepEqual(plotChoices({},plots).map(p=>p.label),["Alpha","Beta","Zulu"]);
  assert.equal(pin.plot,"Alpha");
  assert.equal(plots[0].name,"Zulu");
});

test("district detection uses mapped block centers and flags conflicting addresses without editing them",()=>{
  const district={type:"district",name:"Hanyang",id:"h",points:[[-10,-10],[10,-10],[10,10],[-10,10]]};
  const cities=[{name:"BLACKPINK City"},{name:district.name}];
  const address={id:"a",type:"address",x:-10,z:-2,label:"Shop",city:cities[0].name};
  const features=[district,address];
  assert.equal(districtFor(address,features,cities),"Hanyang");
  assert.ok(checkLand({features}).warnings.some(w=>w.includes("Pin lies in Hanyang")));
  assert.equal(address.city,cities[0].name);
  assert.equal(districtFor({...address,x:10},features,cities),"");
  assert.equal(districtFor({...address,z:undefined},features,cities),"");
  assert.equal(districtFor(address,[district,{...district,id:"b",name:"Other"}],cities),"");
  assert.equal(districtFor(address,[{...district,removed:true}],cities),"");
  assert.equal(districtFor(address,[{...district,type:"country",international:true}],cities),"");
  assert.equal(districtFor(address,features,[]),"");
  const plot={type:"plot",points:[[0,0],[10,0],[10,8],[0,8]]};
  assert.equal(districtFor(plot,features,cities),"Hanyang");
  assert.equal(districtFor({...plot,points:[[0,0],[12,0],[10,8]]},features,cities),"");
});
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
test("surface export joins water and ice while keeping snow, terrain and islands dry",()=>{
  assert.ok(surfacePixel(255,0,255,255));
  assert.ok(surfacePixel(0,225,225,255));
  assert.ok(!surfacePixel(0,255,255,255,false));
  assert.ok(!surfacePixel(255,255,255,255));
  assert.ok(!surfacePixel(255,0,255,0));
  const rows=["1111100","1000100","1000100","1000100","1111100","0000010"];
  const {features,small}=traceWater(Uint8Array.from(rows.join(""),Number),{bw:7,bh:6,x0:-12,z0:6});
  assert.equal(small,1);
  assert.equal(features.length,1);
  const [f]=features;
  assert.deepEqual(f.points,[[-12,6],[-7,6],[-7,11],[-12,11]]);
  assert.equal(area(f.islands[0]),9);
  f.id="lake";
  const work={land:features,addresses:{entries:[]},wiki:{articles:[]}};
  assert.deepEqual(validateLand(work,[]),[]);
  assert.equal(places(work).length,0);
  f.visible=true;
  assert.deepEqual(places(work)[0].islands,f.islands);
  assert.match(mapOutput(work),/"type":"water"/);
  f.islands=[[[1,1]]];
  assert.ok(validateLand(work,[]).length);
});
test("manual rivers are open lines with a width, optional name and explicit visibility",()=>{
  const river={type:"river",id:"canal",points:[[0,0],[12,4]],width:8};
  const work={land:[river],addresses:{entries:[]},wiki:{articles:[]}};
  assert.deepEqual(validateLand(work,[]),[]);
  assert.equal(places(work).length,0);
  river.visible=true;
  assert.equal(places(work)[0].width,8);
  assert.equal(places(work)[0].name,"River");
  river.width=0;
  assert.ok(validateLand(work,[]).length);
  river.width=12;
  river.points.pop();
  assert.ok(validateLand(work,[]).length);
});

test("ocean shorelines above 1,000 corners retain exact area and survive validation",()=>{
  const bw=1200,bh=12,mask=new Uint8Array(bw*bh).fill(1);
  for(let x=0;x<bw;x+=2) mask[x]=0;
  mask[bw*6+82]=0;
  const {features,skipped}=traceWater(mask,{bw,bh,x0:-300,z0:-120});
  assert.equal(skipped,0);
  assert.equal(features.length,1);
  const [ocean]=features;
  assert.ok(ocean.points.length>1000);
  assert.equal(area(ocean.points)-area(ocean.islands[0]),bw*bh-bw/2-1);
  ocean.category="Ocean";
  ocean.id="ocean";
  const work={land:features,addresses:{entries:[]},wiki:{articles:[]}};
  assert.deepEqual(validateLand(work,[]),[]);
  ocean.islands[0]=ocean.islands[0].map(([x,z])=>[x,z+200]);
  assert.ok(validateLand(work,[]).length);
});

test("default uNmINeD Java river and ocean colors include frozen and deep variants",()=>{
  for (const rgb of [[0,0,255],[160,160,255]]) assert.equal(biomePixel(...rgb,255),1);
  for (const rgb of [[32,32,112],[32,32,56],[64,64,144],[112,112,214],
    ...[48,64,80,112,144,172].map(b=>[0,0,b])]) assert.equal(biomePixel(...rgb,255),2);
  for (const rgb of [[180,220,220],[255,255,255],[250,240,192],[0,0,0],[250,148,24]])
    assert.equal(biomePixel(...rgb,255),0);
  assert.equal(biomePixel(0,0,112,0),0);
});

test("biome gap repair respects biome edges and maximum width",()=>{
  assert.equal(biomePixel(0,255,128,255),1);
  assert.equal(biomePixel(255,128,0,255),2);
  assert.equal(biomePixel(255,0,255,255),0);
  const surface=Uint8Array.of(1,0,0,1, 1,0,0,1);
  const river=Uint8Array.of(1,1,1,1, 1,0,1,1);
  assert.deepEqual([...bridgeGaps(river,surface,4,2,2)],[1,1,1,1,1,0,0,1]);
  assert.deepEqual(bridgeGaps(river,surface,4,2,1),surface);
  assert.deepEqual([...bridgeGaps(river,surface,1,8,2)],[1,1,1,1,1,0,0,1]);
});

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
  assert.equal((await call(api+"land-editor")).status,401);
  assert.equal((await live(api+"land-editor")).status,404);
  assert.equal((await call(api+"login",pass,{origin:"https://example.com"})).status,403);
  assert.equal((await call(api+"login","incorrect")).status,401);
  const r=await call(api+"login",pass);
  assert.equal(r.status,200);
  cookie=r.headers.get("set-cookie").split(";")[0];
  for (const page of [base,base+"/data",base+"/transit",base+"/land",base+"/mods"]) {
    const html=await (await call(page)).text();
    assert.match(html,/workspace.js/);
    if (page===base+"/land") assert.doesNotMatch(html,/data\/maps\.js/);
    for (const [,src] of html.matchAll(/(?:src|href)="(\/[^"]+)"/g))
      assert.equal((await call(src)).status,200,src);
  }
  const crossingModule="/frozenserver2/js/road-crossings.mjs";
  for (const response of [await call(crossingModule),await live(crossingModule+"?v=2")]) {
    assert.equal(response.status,200);
    assert.match(response.headers.get("content-type"),/^text\/javascript/);
  }
});
test("mod overrides are validated and only visible in preview before publishing",async()=>{
  const data=await ok(api+"set?name=mods");
  const mod=data.entries[0];
  mod.status="Fork";
  mod.fork="javascript:bad()";
  assert.equal((await call(api+"set",{name:"mods",data})).status,400);
  mod.fork="https://example.org/mod-fork";
  await ok(api+"set",{name:"mods",data});
  const url="/frozenserver2/data/mods.js";
  assert.match(await (await call(url)).text(),/example.org\/mod-fork/);
  assert.doesNotMatch(await (await live(url)).text(),/example.org\/mod-fork/);
  await ok(api+"discard",{});
});
test("recommended files stay pinned and testing releases stay private across publishing",async()=>{
  const data=await ok(api+"set?name=mods");
  const original=data.releases[0];
  const copy=structuredClone(original);
  copy.id="testing-copy";
  copy.version="26.3-2";
  copy.state="Testing";
  copy.notes="Unpublished pack notes";
  data.releases.push(copy);
  const set=()=>call(api+"set",{name:"mods",data});
  const url="/frozenserver2/data/mods.js";
  assert.equal((await set()).status,200);
  assert.match(await (await call(url)).text(),/Unpublished pack notes/);
  await ok(api+"publish",{});
  assert.doesNotMatch(await (await live(url)).text(),/Unpublished pack notes/);
  original.state="Archived";
  copy.state="Recommended";
  copy.pins[0].filename="../bad.jar";
  assert.equal((await set()).status,400);
  copy.pins[0].filename=original.pins[0].filename;
  assert.equal((await set()).status,200);
  original.pins.pop();
  assert.equal((await set()).status,400);
  await ok(api+"discard",{});
  data.releases=[structuredClone(store.get("mods").releases[0])];
  await ok(api+"set",{name:"mods",data});
  await ok(api+"publish",{});
});
test("draft isolation, stale writes, publish and recovery",async()=>{
  const news=await ok(api+"news"), url="/frozenserver2/data/news.js";
  const times=store.state.mapTimes;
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
  assert.deepEqual(store.state.mapTimes,times);
});

test("navigation speeds validate, preview and publish with the map settings",async()=>{
  const before=store.id, maps=await ok(api+"set?name=maps"), url="/frozenserver2/data/atlas.json";
  assert.deepEqual((await (await live(url)).json()).routingSpeeds,defaultRoutingSpeeds);
  const speeds={walk:5,drive:12.5,train:32};
  for (const train of [0,-2,"32",null]) {
    const response=await call(api+"set",{name:"maps",data:{...maps,routingSpeeds:{...speeds,train}}});
    assert.equal(response.status,400);
  }
  await ok(api+"set",{name:"maps",data:{...maps,routingSpeeds:speeds}});
  assert.deepEqual((await ok(api+"set?name=maps")).routingSpeeds,speeds);
  assert.deepEqual((await ok(api+"atlas")).routingSpeeds,speeds);
  assert.deepEqual((await ok(url)).routingSpeeds,speeds);
  assert.deepEqual((await (await live(url)).json()).routingSpeeds,defaultRoutingSpeeds);
  await ok(api+"publish",{});
  assert.deepEqual((await (await live(url)).json()).routingSpeeds,speeds);
  await ok(api+"restore",{id:before});
  await ok(api+"publish",{});
  assert.deepEqual((await (await live(url)).json()).routingSpeeds,defaultRoutingSpeeds);
});
test("block boundaries allow shared edges and catch overlaps and invalid outlines",()=>{
  const square=[[0,0],[20,0],[20,20],[0,20]];
  const shifted=x=>square.map(([a,b])=>[a+x,b]);
  assert.equal(area(square),400);
  assert.equal(simple(square),true);
  assert.equal(simple([[0,0],[10,20],[0,16],[20,0]]),false);
  assert.equal(overlaps(square,shifted(20)),false);
  assert.equal(overlaps(square,shifted(10)),true);
  assert.equal(overlaps(square,square),true);
  assert.equal(within([[1,1],[5,5]],square,false),true);
  assert.equal(within([[1,9],[9,9]],[[0,0],[10,0],[10,10],[5,5],[0,10]],false),false);
  assert.equal(Object.keys(zones).length,11);
});

test("indexed outlines reject nonadjacent touches, crossings and retraced edges",()=>{
  for (const n of [32,33,100,128,129]) {
    const ring=[...Array.from({length:n-3},(_,i)=>[i,0]),[1000,0],[1000,100],[0,100]];
    assert.equal(simple(ring),true);
    for (const p of [[500,0],[500,-5],[1000,0],[0,0]]) {
      const invalid=[...ring.slice(0,-1),p,ring.at(-1)];
      assert.equal(simple(invalid),false);
      assert.equal(simple(invalid.reverse()),false);
    }
  }
});

test("cached checks follow edits, undo, islands and changing plan boundaries",()=>{
  const outline=createOutlineChecker();
  const points=Array.from({length:64},(_,i)=>[Math.round(100*Math.cos(i*Math.PI/32)),Math.round(100*Math.sin(i*Math.PI/32))]);
  const lake={id:"lake",label:"Lake",type:"water",category:"Lake",points,islands:[[[0,0],[3,0],[3,3]]]};
  const work={land:[lake],addresses:{entries:[]},wiki:{articles:[]}};
  function verify(valid) {
    const errors=validateLand(work,[],outline);
    assert.deepEqual(errors,validateLand(work,[]));
    assert.equal(errors.length===0,valid);
    const input={features:[lake]};
    assert.deepEqual(checkLand(structuredClone(input),outline),checkLand(input));
  }
  verify(true);
  points[0][0]=-110;
  verify(false);
  points[0][0]=100;
  verify(true);
  lake.islands[0][1][0]=200;
  verify(false);
  lake.islands=[];
  lake.proposed=true;
  const input={features:[lake],boundary:[[-200,-200],[200,-200],[200,200],[-200,200]]};
  assert.deepEqual(checkLand(input,outline).warnings,[]);
  input.boundary[0]=[0,0];
  assert.deepEqual(checkLand(input,outline).warnings,["Lake · Extends outside plan"]);
});

test("road footprint, asymmetric taper, splitting and publication",()=>{
  const r={id:"r",name:"Main",type:"road",width:4,points:[[0,0],[10,0],[20,0]],visible:true};
  const data={land:[r],addresses:{entries:[]},wiki:{articles:[]}};
  assert.deepEqual(roadSurface(r)[0].points,[[0,-2],[10,-2],[10,2],[0,2]]);
  r.segments=[null,{width:10,left:7}];
  const wide=roadSurface(r)[1].points;
  assert.ok(overlaps(wide,[[12,-8],[14,-8],[14,-5],[12,-5]]));
  assert.ok(nearSurface([15,-9],wide,2));
  assert.ok(!nearSurface([15,6],wide,2));
  r.segments[1].gradual=true;
  assert.deepEqual(roadSurface(r)[1].points,[[10,-2],[20,-7],[20,3],[10,2]]);
  assert.equal(splitRoad(r,1,[10,0]),false);
  assert.ok(splitRoad(r,1,[15,1]));
  assert.deepEqual(r.segments[1],{width:7,left:4.5,gradual:true});
  assert.deepEqual(roadSurface(r)[2].points,[[15,-4.5],[20,-7],[20,3],[15,2.5]]);
  assert.deepEqual(validateLand(data,[]),[]);
  assert.ok(mapOutput(data).includes(JSON.stringify(roadSurface(r).map(s=>s.points))));
  r.segments[1].left=8;
  assert.ok(validateLand(data,[]).length);
  r.segments.pop();
  assert.ok(validateLand(data,[]).length);
  r.visible=false;
  assert.equal(mapOutput(data),"");
});

test("road nodes default to normal and can be marked as zebra crossings",()=>{
  const road={type:"road",id:"zebra",name:"Main",width:4,points:[[0,0],[10,0],[20,0]],visible:true};
  const data={land:[road],addresses:{entries:[]},wiki:{articles:[]},transit:{lines:[],stations:[]}};
  assert.deepEqual(validateLand(data,[]),[]);
  assert.equal(places(data)[0].crossings,undefined);
  road.crossings=[false,true,false];
  assert.deepEqual(validateLand(data,[]),[]);
  assert.deepEqual(places(data)[0].crossings,[false,true,false]);
  assert.match(mapOutput(data),/"crossings":\[false,true,false\]/);
  assert.equal(atlasData(data,true).features[0].crossings[1],true);
  assert.ok(roadCrossingStripes(road,()=>[2,2]).length>0);
  road.crossings=[true];
  assert.ok(validateLand(data,[]).length);
  road.crossings=[0,true,false];
  assert.ok(validateLand(data,[]).length);
  road.crossings=[false,true,false];
  const split=structuredClone(road);
  assert.ok(splitRoad(split,0,[5,0]));
  assert.deepEqual(split.crossings,[false,false,true,false]);
  assert.deepEqual(withoutRoadNode(road,0).crossings,[true,false]);
  assert.equal(withoutRoadNode(road,1).crossings,undefined);
  const [left,right]=divideRoad(road,1);
  assert.deepEqual(left.crossings,[false,true]);
  assert.deepEqual(right.crossings,[true,false]);
  road.crossings=[false,false,false];
  assert.deepEqual(validateLand(data,[]),[]);
  assert.equal(places(data)[0].crossings,undefined);
  assert.doesNotMatch(mapOutput(data),/crossings/);
  road.crossings=[false,true,false];
  const ring={type:"road",id:"loop",points:[[0,0],[10,0],[10,10],[0,10],[0,0]],width:2,junctions:["j",null,null,null,"j"],crossings:[true,false,false,false,true]};
  assert.deepEqual(withoutRoadNode(ring,1).crossings,[true,false,false,true]);
  const stripeRoad={type:"road",id:"stripes",points:[[0,0],[20,0]],width:4,crossings:[false,true]};
  const stripes=roadCrossingStripes(stripeRoad,()=>[1,3]);
  assert.equal(stripes.length,5);
  const zs=stripes.flat().map(p=>p[1]);
  assert.ok(Math.min(...zs)>= -1 && Math.max(...zs)<=3);
  const loopRoad={...ring};
  assert.equal(roadCrossingStripes(loopRoad,()=>[1,1]).length,2);
  assert.equal(roadCrossingStripes(loopRoad,()=>[1,1]).flat().length,8);
  const a={type:"road",id:"a",points:[[0,0],[10,0]],width:2,junctions:[null,"j"],crossings:[false,true]};
  const b={type:"road",id:"b",points:[[10,0],[20,0]],width:2,junctions:["j",null],crossings:[true,false]};
  assert.deepEqual(mergeRoads(a,1,b,0).crossings,[false,true,false]);
  assert.equal(mergeRoads({...a,crossings:undefined},1,{...b,crossings:undefined},0).crossings,undefined);
  const reversed={...b,id:"c",points:[[20,0],[10,0]],junctions:[null,"j"],crossings:[false,true]};
  assert.deepEqual(mergeRoads(a,1,reversed,1).crossings,[false,true,false]);
  const startA={type:"road",id:"sa",points:[[0,0],[10,0]],width:2,junctions:["j",null],crossings:[true,false]};
  const startB={type:"road",id:"sb",points:[[0,0],[0,-10]],width:2,junctions:["j",null],crossings:[true,false]};
  const startMerged=mergeRoads(startA,0,startB,0);
  assert.deepEqual(startMerged.points,[[0,-10],[0,0],[10,0]]);
  assert.deepEqual(startMerged.crossings,[false,true,false]);
});

test("spatial queries match ordered scans across negative coordinates, wide areas and missing pins",()=>{
  const boxes=Array.from({length:300},(_,i)=>{
    const x=i*89%503-240,z=i*31%397-250;
    return boundsOf([[[x,z],[x+i%23,z+i%17]]]);
  });
  boxes.push(boundsOf([]),boundsOf([[[-30000000,-30000000],[30000000,30000000]]]),boxes[0]);
  const query=spatialIndex(boxes,b=>b);
  for (const pad of [0,3,12.5]) for (const q of boxes.slice(0,80)) {
    assert.deepEqual(query(q,pad),boxes.filter(b=>b.right>=q.left-pad && b.left<=q.right+pad &&
      b.bottom>=q.top-pad && b.top<=q.bottom+pad));
  }
  assert.deepEqual(spatialIndex([],b=>b)(boxes[0]),[]);
});

test("land diagnostics preserve linked entrances, wide roads, proposed zones and crossing IDs",()=>{
  const box=(x,z,w,h)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
  const features=[
    {id:"p",label:"Lot",type:"plot",points:box(0,0,5,5)},
    {id:"p2",label:"Other",type:"plot",points:box(4,4,6,6)},
    {id:"z",label:"Zone",type:"zone",category:"Office",proposed:true,points:box(-2,1,5,3)},
    {id:"a",label:"Gate",type:"address",x:30,z:0,plot:"p",road:"r"},
    {id:"r",label:"Wide",type:"road",points:[[20,-10],[20,20]],width:32},
    {id:"c",label:"East",type:"road",points:[[15,12],[25,12]],junctions:["missing",null]},
    {id:"absent",label:"Missing",type:"address",plot:"p2"},
    {id:"d",label:"District",type:"district",points:box(50,50,20,20)}
  ];
  const result=checkLand({features,boundary:box(0,0,40,40)});
  assert.deepEqual(result.warnings,[
    "Lot · Overlaps Other","Lot · Crosses proposed Office zone","Lot · Overlaps Wide",
    "Other · Overlaps Wide","Other · No entrance near a road or path","Zone · Extends outside plan",
    "East · Junction has no connecting road","District · Check parent country and border"
  ]);
  assert.deepEqual(result.connections,[{a:"r",b:"c",i:0,j:0,point:[20,12],near:false}]);
});

test("road bounds preserve three-block near misses, crossings and their order",()=>{
  const main={id:"main",points:[[-20,-10],[20,-10]]};
  const near={id:"near",points:[[15,-7],[15,20]]};
  const cross={id:"cross",points:[[0,-20],[0,0]]};
  const far={id:"far",points:[[24,-10],[100,-10]]};
  const pairs=roadConnections([main,near,cross,far]);
  assert.deepEqual(pairs.map(p=>[p.a.id,p.b.id,p.near,p.point]),[
    ["near","main",true,[15,-10]],["main","cross",false,[0,-10]]
  ]);
  assert.equal(roadConnections([near,main]).length,1);
  assert.deepEqual(roadConnections([main,near,cross,far],near),[pairs[0]]);
  assert.deepEqual(roadConnections([main,near,cross,far],cross),[pairs[1]]);
  assert.equal(roadConnections([main,{...near,segments:[{structure:"Tunnel"}]}]).length,0);
});

test("walking connects explicit junctions, respects structures and excludes private routes",()=>{
  const a={type:"road",id:"main",name:"Main",width:4,points:[[0,0],[20,0]],visible:true};
  const b={type:"road",id:"path",roadType:"Footpath",name:"Path",points:[[10,-10],[10,10]],visible:true};
  const start={id:"a",x:0,y:64,z:0,road:a.id},end={id:"b",x:10,y:64,z:9,approach:b.id};
  const walk=roads=>directions(roads,null,start,end,false);
  assert.ok(walk([a,b]).gap || walk([a,b]).error);
  b.segments=[{structure:"Bridge"}];
  assert.equal(roadConnections([a,b]).length,0);
  delete b.segments;
  const roads=joinRoads(roadConnections([a,b])[0]);
  const data={land:roads,addresses:{entries:[start,end]},wiki:{articles:[]},transit:{lines:[],stations:[]}};
  assert.deepEqual(validateLand(data,[]),[]);
  const route=walk(places(data).filter(f=>f.type==="road"));
  assert.equal(route.blocks,20);
  assert.ok(Math.abs(route.seconds-20/4.3)<1e-9);
  assert.equal(route.gap,null);
  roads[1].access="Private";
  assert.ok(walk(roads).gap);
  roads[1].visible=false;
  assert.equal(atlasData(data).addresses[1].approach,undefined);
  assert.equal(atlasData(data,true).addresses[1].approach,b.id);
});

test("BLACKPINK transfer uses open stops and handles a missing final connection",()=>{
  const data=store.work;
  const atlas=atlasData(data);
  const entries=data.addresses.entries.map((a,i)=>({...a,...atlas.addresses[i]})).filter(a=>Number.isFinite(a.x));
  const rail=railNetwork(atlas.stations,atlas.lines,entries);
  const start=entries.find(a=>a.station==="forestland");
  const end=entries.find(a=>a.station==="mumu-hall");
  const route=directions([],rail,start,end,true);
  assert.deepEqual(route.legs.filter(l=>l.line).map(l=>l.line.code),["IT1","RD"]);
  assert.equal(route.stops,2);
  assert.ok(directions([],rail,start,{...end,station:"",x:end.x+1},true).gap);
  assert.ok(directions([],rail,start,end,false).error);
});

test("transit routing prefers shorter journey time over fewer train stops",()=>{
  const stations=[{id:"a",en:"A",world:[0,0]},
    {id:"mid",en:"Mid",world:[60,0]}, {id:"b",en:"B",world:[120,0]}];
  const stop=(st,via)=>({st,status:"open",via});
  const lines=[{code:"PP",name:"Purple Line",stops:[stop("a"),stop("b",[[0,100],[120,100]])]},
    {code:"LM",name:"Lime Line",stops:[stop("a"),stop("mid"),stop("b")]}];
  const start={id:"start",station:"a",x:-.5,z:-.5},end={id:"end",station:"b",x:119.5,z:-.5};
  const rail=railNetwork(stations,lines,[start,end]);
  for (const [from,to] of [[start,end],[end,start]]) {
    const trip=directions([],rail,from,to,true);
    assert.deepEqual(trip.legs.filter(l=>l.line).map(l=>l.line.code),["LM"]);
    assert.equal(trip.stops,2);
    assert.equal(trip.blocks,0);
    assert.equal(trip.seconds,27);
    assert.equal(trip.gap,null);
  }
});

test("configured travel speeds affect journey cost and mode selection",()=>{
  const road={id:"road",name:"Road",width:4,points:[[0,0],[120,0]]};
  const stations=[{id:"a",en:"A",world:[0,0]},{id:"b",en:"B",world:[120,0]}];
  const line={code:"LM",name:"Lime",stops:stations.map(s=>({st:s.id,status:"open"}))};
  const start={id:"start",station:"a",road:road.id,x:-.5,z:-.5},end={id:"end",station:"b",road:road.id,x:119.5,z:-.5};
  const rail=railNetwork(stations,[line],[start,end]);
  const speeds={walk:6,drive:15,train:32};
  assert.equal(directions([road],rail,start,end,false,false,speeds).seconds,20);
  assert.equal(directions([road],rail,start,end,false,true,speeds).seconds,8);
  const fast=directions([road],rail,start,end,true,false,speeds);
  assert.equal(fast.stops,1);
  assert.equal(fast.seconds,12.75);
  const slow=directions([road],rail,start,end,true,false,{...speeds,train:2});
  assert.equal(slow.stops,0);
  assert.equal(slow.seconds,20);
});

test("transit routing chooses the fastest eligible door for each platform",()=>{
  const stations=[{id:"a",en:"A",world:[0,0]}, {id:"mid",en:"Mid",world:[100,0],doors:[
    {id:"blue",point:[100,0],lineCodes:["BL"]},
    {id:"canal",point:[100,50],lineCodes:["LM"]},
    {id:"hub",point:[110,0],lineCodes:["LM"]},
    {id:"private",point:[105,5],address:"private",lineCodes:["LM"]}
  ]}, {id:"b",en:"B",world:[200,10]}];
  const stop=(st,properties)=>({st,status:"open",...properties});
  const lines=[{code:"BL",name:"Blue Line",stops:[stop("a"),stop("mid",{door:"blue",entrance:[100,0]})]},
    {code:"LM",name:"Lime Line",stops:[stop("mid",{door:"canal",entrance:[100,50],track:[110,10]}),stop("b")]}];
  const start={id:"start",station:"a",x:-.5,z:-.5},end={id:"end",station:"b",x:199.5,z:9.5};
  const privateDoor={id:"private",station:"mid",x:104.5,z:4.5,access:"Private"};
  const rail=railNetwork(stations,lines,[start,end,privateDoor]);
  for (const [from,to] of [[start,end],[end,start]]) {
    const trip=directions([],rail,from,to,true);
    assert.equal(trip.stops,2);
    assert.equal(trip.blocks,20);
    assert.equal(trip.gap,null);
    const transfer=trip.legs.find(l=>l.name==="Station transfer");
    assert.ok(transfer.points.some(p=>p[0]===110 && p[1]===0));
  }
});

test("all public plots include zoning even with the old checkbox off",()=>{
  const plot={type:"plot",visible:true,zoning:"Commercial"};
  const data={addresses:{entries:[]},wiki:{articles:[]},land:[
    {...plot,id:"new"}, {...plot,id:"old",publishZoning:false},
    {...plot,id:"private",visible:false}, {...plot,id:"empty",zoning:""}
  ]};
  assert.deepEqual(places(data).map(f=>[f.id,f.zoneColor]),[
    ["new",zones.Commercial],["old",zones.Commercial],["empty",undefined]
  ]);
  assert.doesNotMatch(mapOutput(data),/private/);
});

test("multiple entrances share zoning and city while keeping separate identities",()=>{
  const lot={id:"lot",type:"plot",zoning:"Mixed Use",use:"Market",status:"Open"};
  const a={id:"a",plot:"lot",city:"City",name:"Market",owner:"A"};
  const b={id:"b",plot:"lot",name:"Shop",owner:"B"};
  syncPlots([lot],[a,b]);
  assert.equal(b.city,"City");
  assert.equal(a.zoning,"Mixed Use");
  const previous=structuredClone([a,b]);
  b.zoning="Commercial";
  syncPlots([lot],[a,b],previous);
  assert.equal(lot.zoning,"Commercial");
  assert.equal(a.zoning,"Commercial");
  assert.equal(lot.owner,"A");
  assert.equal(b.owner,"B");
  const prior={...b};
  b.zoning="";
  syncPlots([lot],[a,b],[prior]);
  assert.equal(lot.zoning,"");
  delete a.plot;
  syncPlots([lot],[a,b]);
  assert.equal(lot.name,"Shop");
  assert.equal(lot.owner,"B");
  assert.equal(lot.use,"Market");
  assert.equal(lot.status,"Open");
});

test("area plans, linked drafts, publication and restoration",async()=>{
  const start=store.id;
  const map="/frozenserver2/map.html";
  const stamp=async response=>(await response.text()).match(/id="mapUpdated" datetime="([^"]+)"/)[1];
  const original=await stamp(await live(map));
  const land=await ok(api+"land");
  const points=[[0,0],[5,0],[5,10],[0,10]];
  const zone={id:"orchard",type:"zone",category:"Agriculture",points,notes:"Private farm note"};
  land.plans.push({id:"private",type:"plan",name:"Future orchard",points,items:[zone]});
  assert.deepEqual((await ok(api+"land",land)).drafts,[]);
  assert.equal(await stamp(await call(map)),original);
  assert.equal((await ok(api+"transit-plans")).length,0);
  const address=land.addresses[0];
  address.name="Test entrance";
  address.plot="lot";
  land.features.push({id:"lot",type:"plot",points,visible:true,name:"Test parcel",owner:"Private owner"},
    {...zone,visible:false},
    {id:"blank-road",type:"road",name:"",points:[[0,0],[10,0]],visible:true},
    {id:"blank-lot",type:"plot",points:[[6,0],[10,0],[10,5],[6,5]],visible:true});
  const before=store.id;
  assert.equal((await call(api+"land",{...land,features:[zone]})).status,400);
  address.zoning="Unknown";
  assert.equal((await call(api+"land",land)).status,400);
  address.zoning="Office";
  land.features[0].zoning="Mixed Use";
  assert.equal(store.id,before);
  await ok(api+"land",land);
  const reopened=await ok(api+"land");
  const editor=await ok(api+"land-editor");
  const atlas=await ok(api+"atlas");
  assert.deepEqual(editor.land,{...reopened,transit:{lines:atlas.lines,stations:atlas.stations}});
  assert.deepEqual(Object.keys(editor).sort(),["cityMaps","land","stationDefaults","world"]);
  assert.equal(editor.world.s,store.work.maps.world.scale);
  for (const map of store.work.maps.maps) assert.equal(editor.cityMaps[map.city].s,map.scale);
  const defaults=new Map(editor.stationDefaults);
  assert.ok(defaults.size);
  for (const a of atlas.addresses) assert.equal(defaults.get(a.id),a.station);
  assert.equal(reopened.features.find(f=>f.id==="blank-road").name,"");
  assert.equal(reopened.features.find(f=>f.id==="blank-lot").name,undefined);
  assert.equal(reopened.features[0].zoning,"Office");
  for (const key of ["name","nameTh","owner","ownerTh","city"])
    assert.equal(reopened.features[0][key],address[key]);
  assert.equal(reopened.addresses[0].zoning,"Office");
  const saved=store.history()[0].saved;
  assert.equal(await stamp(await call(map)),saved);
  assert.equal(await stamp(await call(base+"/land")),saved);
  assert.equal(await stamp(await call(base+"/data")),saved);
  assert.equal(await stamp(await live(map)),original);
  const wiki=await ok(api+"set?name=wiki");
  wiki.articles[0].place=address.id;
  wiki.articles[1].place="lot";
  wiki.articles[2].place="orchard";
  await ok(api+"set",{name:"wiki",data:wiki});
  const maps="data/maps.js", cards="data/wiki.js";
  assert.doesNotMatch(store.live.get(maps),/Test entrance/);
  assert.match(store.preview.get(cards),/Test entrance/);
  assert.match(store.preview.get(maps),/Test entrance/);
  const directory=await ok(api+"set?name=addresses");
  directory.entries[0].name="Renamed entrance";
  directory.entries[0].zoning="Commercial";
  await ok(api+"set",{name:"addresses",data:directory});
  await ok(api+"publish",{});
  assert.equal(store.state.live.addresses.entries[0].zoning,"Commercial");
  assert.equal(store.state.live.land[0].zoning,"Commercial");
  assert.equal(store.state.live.land[0].name,"Renamed entrance");
  assert.match(store.live.get(maps),/Unnamed road/);
  assert.match(store.live.get(maps),/Land plot/);
  assert.equal(await stamp(await live(map)),store.history()[0].saved);
  assert.match(store.live.get(cards),/Renamed entrance/);
  assert.match(store.live.get("data/addresses.js"),/Renamed entrance/);
  assert.match(store.live.get(maps),/Renamed entrance/);
  for (const content of [store.live.get(cards),store.live.get(maps)])
    assert.doesNotMatch(content,/Future orchard|Private farm note|Private owner|"orchard"/);
  await ok(api+"restore",{id:start});
  assert.equal((await ok(api+"land")).plans.length,0);
  assert.doesNotMatch(store.preview.get(maps),/Renamed entrance/);
  await ok(api+"publish",{});
  assert.doesNotMatch(store.live.get(maps),/Renamed entrance/);
});

test("world imports update covered cities and the lower-resolution world atomically",async t=>{
  const python=process.platform==="win32"?"python":"python3";
  if (spawnSync(python,["-c","from PIL import Image"]).status!==0) return t.skip("Requires Pillow");
  const before=store.id;
  const [city,neighbor]=store.work.maps.maps;
  const bytes=fs.readFileSync(path.join(source,city.img));
  const options={x0:city.x0,z0:city.z0,bw:city.blocksW,bh:city.blocksH,scale:city.scale,worldScale:1};
  const url=api+"world-tiles?options="+encodeURIComponent(JSON.stringify(options));
  const result=await ok(url,bytes);
  assert.equal(result.cities,1);
  assert.ok(result.skipped.includes(neighbor.city));
  const {world,maps}=store.work.maps;
  assert.equal(world.minLevel,1);
  assert.equal(maps[0].detail,true);
  assert.equal(maps[0].w,city.w);
  assert.notEqual(maps[0].img,city.img);
  assert.equal(maps[1].img,neighbor.img);
  assert.equal(store.exists(world.tiles+"/0/0_0.webp"),false);
  const assets=[maps[0].img,world.tiles+"/1/0_0.webp"].map(src=>"/frozenserver2/"+src);
  for (const asset of assets) {
    assert.equal((await call(asset)).status,200);
    assert.equal((await live(asset)).status,404);
  }
  await ok(api+"publish",{});
  for (const asset of assets) assert.equal((await live(asset)).status,200);
  await ok(api+"restore",{id:before});
  assert.deepEqual(store.work.maps.maps[0],city);
  await ok(api+"publish",{});
});

test("new city, flag and map share a draft and survive resizing",async t=>{
  const python=process.platform==="win32"?"python":"python3";
  if (spawnSync(python,["-c","from PIL import Image"]).status!==0) return t.skip("Requires Pillow");
  const before=store.id;
  const flag=await ok(api+"city-flag",fs.readFileSync(path.join(source,"img/flag/nord.webp")));
  const image=await ok(api+"map-picture",fs.readFileSync(path.join(source,store.work.maps.maps[0].img)));
  const city={name:"Example",th:"ตัวอย่าง",flag:flag.img,create:true,
    map:{img:image.img,x0:-100,z0:-200,blocksW:image.w/2,blocksH:image.h/2,scale:2}};
  const result=await ok(api+"city",city);
  assert.deepEqual(result.drafts.sort(),["addresses","maps"]);
  assert.equal((await ok(api+"land")).cities.at(-1).flag,flag.img);
  assert.equal((await live("/frozenserver2/"+flag.img)).status,404);
  assert.equal((await call(api+"city",city)).status,400);
  const updated={...city,create:false,th:"แก้ไข",map:{...city.map,blocksW:10}};
  assert.equal((await call(api+"city",updated)).status,400);
  assert.equal(store.work.addresses.cities.at(-1).th,city.th);
  const larger=await ok(api+"map-picture",fs.readFileSync(path.join(source,"img/map/nord.webp")));
  updated.map={...city.map,img:larger.img,blocksW:larger.w/2,blocksH:larger.h/2};
  delete updated.flag;
  await ok(api+"city",updated);
  assert.equal(store.work.maps.maps.at(-1).w,larger.w);
  await ok(api+"publish",{});
  assert.equal((await live("/frozenserver2/"+flag.img)).status,200);
  assert.ok(store.live.get("data/addresses.js").includes(flag.img));
  assert.ok(store.live.get("data/maps.js").includes(larger.img));
  await ok(api+"restore",{id:before});
  await ok(api+"publish",{});
});

test("inline transit editor stages valid positions and bends with the map draft",async()=>{
  const land=await ok(api+"land");
  const {lines,stations}=await ok(api+"atlas");
  const previous=store.state.live.transit;
  const before=store.id;
  stations[0].world=[100,200];
  lines[0].stops[1].via=[[123,456]];
  lines[0].stops[1].entrance=[88,92];
  lines[0].stops[1].track=[90,95];
  land.transit={lines,stations};
  await ok(api+"land",land);
  assert.deepEqual(store.state.live.transit,previous);
  assert.deepEqual(store.work.transit.stations[0].world,[100,200]);
  assert.deepEqual(store.work.transit.lines[0].stops[1].via,[[123,456]]);
  assert.deepEqual(store.work.transit.lines[0].stops[1].entrance,[88,92]);
  assert.deepEqual(store.work.transit.lines[0].stops[1].track,[90,95]);
  const detached=lines[0].stops[2];
  detached.pendingTrack=true;
  detached.status="open";
  assert.equal((await call(api+"land",land)).status,400);
  delete detached.pendingTrack;
  lines[0].stops[1].track=[1.5,2];
  assert.equal((await call(api+"land",land)).status,400);
  delete lines[0].stops[1].track;
  stations[0].world=[NaN,1];
  assert.equal((await call(api+"land",land)).status,400);
  assert.equal(store.id,before+1);
  stations[0].world=[100,200];
  detached.pendingTrack=true;
  for (const status of ["planned","construction","closed"]) {
    detached.status=status;
    await ok(api+"land",land);
    assert.equal(store.work.transit.lines[0].stops[2].pendingTrack,true);
  }
  const transit=await ok(api+"set?name=transit");
  transit.lines[0].stops[2].status="open";
  assert.equal((await call(api+"set",{name:"transit",data:transit})).status,400);
  await ok(api+"discard",{});
});

test("reusable station doors persist in drafts, merge references and preserve separate routes",async()=>{
  const land=await ok(api+"land");
  const transit=await ok(api+"atlas");
  const station={id:"station-door-test",en:"Door test",th:"",world:[100,0]};
  const far={id:"station-door-far",en:"Far station",th:"",world:[200,0]};
  const stop=(n,entrance)=>({st:station.id,n,status:"open",entrance});
  const lines=[
    {code:"T1",name:"First line",color:"#112233",stops:[stop("01",[101,0]),{st:far.id,n:"02",status:"open"}]},
    {code:"T2",name:"Second line",color:"#224466",stops:[stop("11",[110,0])]}
  ];
  const stops=stationStops(lines,station);
  let next=0;
  reuseEntrances(station,stops,station.world,()=>String(++next));
  const [main,duplicate,side]=station.doors;
  assert.equal(exitServesLine(side,"T1"),true);
  main.lineCodes=["T2"];
  duplicate.lineCodes=["T1"];
  side.lineCodes=["T2"];
  mergeEntrances(station,stops,duplicate,main);
  land.transit={stations:[...transit.stations,station,far],lines:[...transit.lines,...lines]};
  const saved=await ok(api+"land",land);
  const draftStation=saved.transit.stations.find(s=>s.id===station.id);
  const draftLines=saved.transit.lines.slice(-2);
  assert.deepEqual(draftStation.doors,[main,side]);
  assert.deepEqual(draftStation.doors.filter(door=>exitServesLine(door,"T1")).map(door=>door.id),[main.id]);
  assert.deepEqual(draftStation.doors.filter(door=>exitServesLine(door,"T2")).map(door=>door.id),[main.id,side.id]);
  assert.equal(draftLines[0].stops[0].door,main.id);
  assert.deepEqual(draftLines[0].stops[0].entrance,main.point);
  assert.deepEqual(draftLines[0].stops[0].track,[101,0]);
  assert.equal(draftLines[1].stops[0].door,side.id);
  assert.equal(store.state.live.transit.stations.some(s=>s.id===station.id),false);
  const position=id=>id===station.id?main.point:far.world;
  const markers=stationMarkers(draftLines,position,id=>id===station.id?main.point:null).filter(m=>m.id===station.id);
  assert.equal(markers.length,1);
  assert.deepEqual(markers[0].lines.map(l=>l.code),["T1","T2"]);
  assert.deepEqual(markers[0].point,main.point);
  const network=railNetwork([draftStation,far],draftLines,[{id:"far",x:199.5,z:-.5,station:far.id}]);
  for (const door of [main,side]) {
    const origin={id:"rail:"+station.id+":"+door.point.join(),x:door.point[0]-.5,z:door.point[1]-.5};
    const trip=directions([],network,origin,network.stops.get(far.id).entrances[0],true);
    assert.equal(trip.error,undefined);
    assert.deepEqual(trip.legs[0].points[0],door.point);
  }
  land.transit.lines.at(-1).stops[0].door=duplicate.id;
  assert.equal((await call(api+"land",land)).status,400);
  land.transit.lines.at(-1).stops[0].door=side.id;
  const address={...land.addresses[0],id:"station-address-test",no:"Station test",x:104,y:64,z:2};
  delete address.plot;
  land.addresses.push(address);
  main.address=address.id;
  const linked=await ok(api+"land",land);
  assert.deepEqual(linked.addresses.find(a=>a.id===address.id),address);
  assert.deepEqual(linked.transit.stations.find(s=>s.id===station.id).doors[0].point,[104.5,2.5]);
  assert.deepEqual(linked.transit.lines.at(-2).stops[0].track,[101,0]);
  assert.deepEqual(linked.transit.lines.at(-1).stops[0].entrance,side.point);
  const atlas=await ok(api+"atlas");
  assert.deepEqual(atlas.stations.find(s=>s.id===station.id).doors.map(door=>door.lineCodes),[["T2","T1"],["T2"]]);
  assert.equal(atlas.addresses.find(a=>a.id===address.id).station,station.id);
  const editor=await ok(api+"land-editor");
  const defaults=new Map(editor.stationDefaults);
  for (const a of atlas.addresses) {
    assert.equal(defaults.get(a.id),Object.hasOwn(a,"legacyStation")?a.legacyStation ?? undefined:a.station);
  }
  const linkedNetwork=railNetwork(atlas.stations,atlas.lines,[
    {...address,station:station.id},{id:"far",x:199.5,z:-.5,station:far.id}
  ]);
  const linkedTrip=directions([],linkedNetwork,linkedNetwork.stops.get(station.id).entrances[0],linkedNetwork.stops.get(far.id).entrances[0],true);
  assert.equal(linkedTrip.error,undefined);
  assert.deepEqual(linkedTrip.legs[0].points[0],[104.5,2.5]);
  const directory=await ok(api+"set?name=addresses");
  directory.entries.find(a=>a.id===address.id).x=105;
  await ok(api+"set",{name:"addresses",data:directory});
  assert.deepEqual(store.work.transit.lines.at(-2).stops[0].entrance,[105.5,2.5]);
  assert.deepEqual(store.work.transit.lines.at(-2).stops[0].track,[101,0]);
  directory.entries=directory.entries.filter(a=>a.id!==address.id);
  assert.equal((await call(api+"set",{name:"addresses",data:directory})).status,400);
  await ok(api+"discard",{});
});

test("media review tracks historical references across saves, path changes and pruning",()=>{
  const db=new DatabaseSync(":memory:");
  try {
    initializeStorage(db);
    const put=mediaWriter(db);
    const a="img/wiki/m1-a.webp", b="img/wiki/m1-b.webp", c="img/wiki/m1-c.webp";
    const tile="img/map/m1/0/0_0.webp";
    for (const src of [a,b,tile]) put(src,Buffer.from(src),1);
    const snapshot=live=>pack(JSON.stringify({live,drafts:{}}));
    const insert=db.prepare("INSERT INTO revisions(content) VALUES(?)");
    const update=db.prepare("UPDATE revisions SET content=? WHERE id=?");
    insert.run(snapshot({body:encodeURIComponent(a),tiles:"img/map/m1"}));
    insert.run(snapshot({img:a}));
    const first=mediaUsage(db);
    assert.deepEqual(first.counts,{Active:1,Draft:0,Protected:1,Superseded:0,Unreferenced:1});
    assert.deepEqual(mediaUsage(db),first);
    const unused=()=>mediaUsage(db).candidates.map(item=>item.id);
    update.run(snapshot({}),2);
    assert.deepEqual(unused(),[b]); // a is now protected solely by history.
    const archive=exportMedia(db,b);
    update.run(snapshot({img:b}),1);
    assert.throws(()=>changeMedia(db,"media-remove",b,archive),/protected/);
    assert.deepEqual(unused(),[tile,a]);
    // Same number of paths, with a different URL at the same index.
    db.prepare("UPDATE media SET src=? WHERE src=?").run(c,b);
    assert.deepEqual(unused(),[tile,a,c]);
    insert.run(snapshot({img:c}));
    assert.deepEqual(unused(),[tile,a]);
    insert.run(snapshot({}));
    assert.deepEqual(unused(),[tile,a]);
    db.exec("DELETE FROM revisions WHERE id=3");
    assert.deepEqual(unused(),[tile,a,c]);
    update.run(Buffer.from("corrupt"),1);
    assert.throws(()=>mediaUsage(db));
    db.exec("DELETE FROM revisions");
    assert.throws(()=>mediaUsage(db),/History is unavailable/);
  } finally { db.close(); }
});

test("media review protects plans, drafts, history, article images, private paths and whole imports",()=>{
  const db=new DatabaseSync(":memory:");
  try {
    initializeStorage(db);
    const put=mediaWriter(db);
    const group="img/map/image-"+randomUUID();
    const tile=group+"/0/0_0.webp",city=group+"-city-0.webp";
    const wiki="img/wiki/article.webp",draft="img/dept/test.png",plan="img/flag/new.webp";
    const old="img/wiki/old.webp",privatePath="img/map/pending.png";
    for (const src of [tile,city,wiki,draft,plan,old,privatePath])
      put(src,Buffer.from(src===tile?wiki:src),Number(src!==privatePath));
    const add=db.prepare("INSERT INTO revisions(content) VALUES(?)");
    add.run(pack(JSON.stringify({live:{img:old}})));
    add.run(pack(JSON.stringify({live:{body:"![caption]("+wiki+")",world:{tiles:group}},drafts:{logo:draft},plans:[plan]})));
    const report=mediaUsage(db);
    assert.deepEqual(report.counts,{Active:2,Draft:1,Protected:4,Superseded:0,Unreferenced:0});
    for (const id of [group,tile,city,draft,plan,old,privatePath,wiki])
      assert.throws(()=>exportMedia(db,id),/protected/);
    db.prepare("UPDATE revisions SET content=? WHERE id=2").run(pack(JSON.stringify({live:{img:wiki}})));
    const info=mediaUsage(db).candidates.find(c=>c.id===group);
    assert.equal(info.reclaim,Buffer.byteLength(city));
    const archive=exportMedia(db,group);
    const bad=Buffer.from(archive);
    bad[bad.length-1]^=1;
    const change=(key,bytes)=>changeMedia(db,"media-"+key,group,bytes);
    assert.throws(()=>change("remove",bad),/exact archive/);
    add.run(pack(JSON.stringify({live:{img:city}})));
    assert.throws(()=>change("remove",archive),/protected/);
    db.exec("DELETE FROM revisions WHERE id=3");
    change("remove",archive);
    assert.equal(mediaUsage(db).archives.length,1);
    assert.equal(db.prepare("SELECT count(*) AS n FROM blobs").get().n,5);
    assert.throws(()=>change("restore",bad),/does not match/);
    put(city,Buffer.from("replacement"),0);
    assert.throws(()=>change("restore",archive),/already in use/);
    assert.equal(db.prepare("SELECT 1 FROM media WHERE src=?").get(tile),undefined);
    db.prepare("DELETE FROM media WHERE src=?").run(city);
    change("restore",archive);
    assert.deepEqual(archive,exportMedia(db,group));
    assert.equal(mediaUsage(db).archives.length,0);
    assert.throws(()=>change("restore",archive),/does not match/);
  } finally { db.close(); }
});
test("law editions preserve existing law and schedule explicit replacements and repeals", async () => {
  const before = store.id;
  const data = await ok(api + "set?name=laws");
  const original = structuredClone(data.entries);
  const rule = rules().laws;
  const source = data.entries.find((law) => law.id === "const-am13");
  data.entries.push(
    { ...source, id: undefined, edition: 2, ver: "orig", en: "Test Constitution No. 2", status: "upcoming", effective: "2099-01-01", replaces: ["const-am13"], repeals: ["rename-orig"] },
    { ...source, id: undefined, edition: 3, ver: "orig", en: "Private constitution draft", status: "draft", d: "", fs2: "", file: "" },
  );
  const prepared = rule.prepare(data);
  assert.deepEqual(rule.validate(prepared), []);
  const second = prepared.entries.find((law) => law.id === "const-2-orig");
  assert.ok(second);
  assert.equal(usesFourTierRegister(resolveLaws(original)), false);
  assert.equal(usesFourTierRegister(resolveLaws(prepared.entries, "2098-12-31")), false);
  assert.equal(usesFourTierRegister(resolveLaws(prepared.entries, "2099-01-01")), true);
  assert.equal(usesFourTierRegister(resolveLaws([{ ...second, status: "draft" }], "2099-02-01")), false);
  assert.equal(usesFourTierRegister(resolveLaws([{ ...second, status: "current", form: "amendment" }], "2099-02-01")), false);
  assert.equal(usesFourTierRegister(resolveLaws([{ ...second, effective: undefined, effectiveFs2: "06.11.0006" }], "2099-02-01")), false);
  assert.equal(usesFourTierRegister(resolveLaws([{ ...second, status: "current", effective: undefined, effectiveFs2: "06.11.0006" }], "2099-02-01")), true);
  assert.equal(usesFourTierRegister(resolveLaws([{ ...second, id: "const-2-am1", ver: "am1", status: "current" }], "2099-02-01")), true);
  assert.deepEqual(LAW_HIERARCHY.map((group) => group.title), ["Constitution", "Federal legislation", "Executive instruments", "Member-state legislation"]);
  assert.deepEqual(LAW_HIERARCHY.flatMap((group) => group.types).sort(), Object.keys(LAW_TYPES).sort());
  assert.ok(LAW_HIERARCHY[1].types.includes("parliamentary-rules"));
  assert.ok(LAW_HIERARCHY[1].types.includes("organic"));
  for (const entry of original) assert.equal(prepared.entries.find((law) => law.id === entry.id).status, entry.status);
  const statusAt = (date) => Object.fromEntries(resolveLaws(prepared.entries, date).map((law) => [law.id, law.effectiveStatus]));
  assert.equal(registerDate(new Date("2098-12-31T17:00:00Z")), "2099-01-01");
  const beforeEffect = statusAt("2098-12-31");
  assert.equal(beforeEffect["const-am13"], "current");
  assert.equal(beforeEffect["rename-orig"], "current");
  assert.equal(beforeEffect["const-2-orig"], "upcoming");
  assert.equal(Object.values(beforeEffect).filter((s) => s === "current").length, 8);
  const afterEffect = statusAt("2099-01-01");
  assert.equal(afterEffect["const-am13"], "replaced");
  assert.equal(afterEffect["rename-orig"], "repealed");
  assert.equal(afterEffect["const-2-orig"], "current");
  assert.equal(afterEffect["land-am4"], "current");
  assert.equal(afterEffect["const-3-orig"], "draft");
  const unscheduled = resolveLaws([{ id: "fs2-only", status: "upcoming", effectiveFs2: "06.11.0006" }], "2099-01-01");
  assert.equal(unscheduled[0].effectiveStatus, "upcoming");
  const amended = resolveLaws([...prepared.entries, { id: "const-2-am1", family: "const", edition: 2, ver: "am1", status: "current", form: "amendment" }], "2099-02-01");
  assert.equal(amended.find((law) => law.id === "const-2-orig").effectiveStatus, "current");
  assert.equal(amended.find((law) => law.id === "const-2-am1").effectiveStatus, "current");
  const invalid = structuredClone(prepared);
  invalid.entries.find((law) => law.id === "const-2-orig").replaces = ["missing-law"];
  assert.ok(rule.validate(invalid).some((error) => error.includes("relationship")));
  const cycle = structuredClone(prepared);
  cycle.entries.find((law) => law.id === "const-am13").replaces = ["const-2-orig"];
  assert.ok(rule.validate(cycle).some((error) => error.includes("cycle")));
  const payload = (response) => {
    const window = {};
    runInNewContext(response, { window });
    return window.FS2_LAWS;
  };
  await ok(api + "set", { name: "laws", data: prepared });
  assert.equal(payload(store.live.get("data/laws.js")).length, original.length);
  const preview = payload(store.preview.get("data/laws.js"));
  assert.ok(preview.some((law) => law.id === "const-2-orig" && law.status === "upcoming"));
  assert.ok(!preview.some((law) => law.id === "const-3-orig"));
  await ok(api + "publish", {});
  const published = payload(await (await live("/frozenserver2/data/laws.js")).text());
  assert.ok(published.some((law) => law.id === "const-2-orig"));
  assert.ok(!published.some((law) => law.id === "const-3-orig"));
  assert.equal(store.state.live.laws.entries.find((law) => law.id === "const-3-orig").status, "draft");
  await ok(api + "restore", { id: before });
  await ok(api + "publish", {});
});
test("all sections save, plans stay private, uploaded media follows publishing",async()=>{
  for (const name of Object.keys(store.work).filter(name=>name!=="land")) await ok(api+"set",{name,data:store.work[name]});
  const plan={...store.work.transit,plan:{name:"Private plan"}};
  await ok(api+"set",{name:"transit:sample",data:plan});
  assert.equal((await ok(api+"transit-plans"))[0].name,"Private plan");
  await ok(api+"transit-plan-delete?id=sample","");
  assert.equal((await ok(api+"transit-plans")).length,0);
  const bytes=fs.readFileSync(path.join(source,"img/dept/fed.png"));
  const before=await ok(api+"storage");
  const {img}=await ok(api+"dept-logo?name=test",bytes);
  const afterUpload=await ok(api+"storage");
  assert.deepEqual(afterUpload.media,before.media);
  // Two URLs share the same image. Category totals still count both URLs.
  const dept=report=>report.categories.find(c=>c.label==="Departments");
  assert.equal(dept(afterUpload).paths,dept(before).paths+1);
  assert.equal(dept(afterUpload).size,dept(before).size+bytes.length);
  assert.equal(afterUpload.privatePaths,before.privatePaths+1);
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
  assert.equal((await call(api+"storage")).status,401);
  assert.equal((await call(api+"media-usage")).status,401);
  for (const key of ["export","remove","restore"])
    assert.equal((await call(api+"media-"+key,"")).status,401);
});
test("legacy upgrade preserves revision bytes and separate permissions on shared images",()=>{
  const db=new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE revisions(id INTEGER PRIMARY KEY,saved TEXT,action TEXT,content TEXT);
      CREATE TABLE media(src TEXT PRIMARY KEY,bytes BLOB NOT NULL,public INTEGER NOT NULL);
      INSERT INTO media VALUES('public',x'0102',1),('private',x'0102',0);
      INSERT INTO revisions VALUES(32,'then','Saved','{}')`);
    assert.throws(()=>initializeStorage(db),/Invalid FS2 revision/);
    assert.equal(db.prepare("PRAGMA user_version").get().user_version,0);
    const original=JSON.stringify(store.state);
    db.prepare("UPDATE revisions SET content=?").run(original);
    initializeStorage(db);
    initializeStorage(db);
    verifyStorage(db);
    const row=db.prepare("SELECT * FROM revisions").get();
    assert.deepEqual([row.id,row.saved,row.action,unpack(row.content)],[32,"then","Saved",original]);
    assert.equal(db.prepare("SELECT count(*) AS n FROM blobs").get().n,1);
    assert.deepEqual(db.prepare("SELECT public FROM media ORDER BY src").all().map(r=>r.public),[0,1]);
    db.exec("UPDATE blobs SET bytes=x'00'");
    assert.throws(()=>verifyStorage(db),/Damaged FS2 media/);
  } finally { db.close(); }
});
test("online backup, restore and restart",()=>{
  const target=path.join(tmp,"restore");
  fs.mkdirSync(target);
  const run=(mode,dir,input)=>spawnSync(process.execPath,[path.join(import.meta.dirname,"backup.mjs"),...mode.split(" ")],
    {env:{...process.env,CMS_DATA:dir},input,maxBuffer:100e6});
  const backup=run("export",tmp);
  assert.equal(backup.status,0,backup.stderr.toString());
  const restore=run("restore",target,backup.stdout);
  assert.equal(restore.status,0,restore.stderr.toString());
  const gzip=run("export --gzip",tmp);
  assert.equal(gzip.status,0,gzip.stderr.toString());
  assert.equal(gzip.stdout.readUInt16BE(),0x1f8b);
  assert.equal(run("restore",target,gzip.stdout).status,0);
  assert.notEqual(run("restore",target,gzip.stdout.subarray(0,-10)).status,0);
  const copy=new Store(target);
  try {
    assert.equal(copy.id,store.id);
    assert.deepEqual(copy.state.mapTimes,store.state.mapTimes);
    assert.equal(copy.live.get("data/departments.js"),store.live.get("data/departments.js"));
    assert.ok(copy.exists(copy.work.departments.entries[0].logo));
  } finally { copy.db.close(); }
});
test("same-name address choices keep distinct sections and prioritize the closest carriageway",()=>{
  const section=(id,x,name)=>({id,type:"road",points:[[x,0],[x,100]],name});
  const roads=[section("north",0,"North Democracy Avenue"),section("south",10,"north  democracy avenue "),section("a",3),section("b",4)];
  const groups=addressRoadGroups(roads,{x:13,z:25});
  assert.deepEqual(groups.map(g=>g.map(s=>s.road.id)),[["south","north"],["a"],["b"]]);
  assert.equal(roads[0].junctions,undefined);
});
test("driving approaches a dropped pin from the permitted direction with a short final walk",()=>{
  const roads=[{id:"s",name:"Avenue",points:[[0,0],[0,100]],oneWay:"forward",width:6}];
  const a={id:"a",x:0,z:10,mapPoint:true},b={id:"b",x:11,z:50,mapPoint:true};
  const trip=directions(roads,null,a,b,false,true);
  assert.equal(trip.legs.at(-1).estimate,true);
  assert.ok(Math.abs(trip.seconds-(40/10+12/4.3))<1e-9);
  assert.ok(directions(roads,null,b,a,false,true).error);
  assert.ok(!directions(roads,null,b,a,false).error);
  assert.ok(directions(roads,null,a,{...b,x:24},false,true).error);
});

test("driving follows the mapped U-turn instead of crossing a median",()=>{
  const road=(id,points,oneWay,junctions)=>({id,name:id,type:"road",points,oneWay,junctions,visible:true});
  const roads=[road("East",[[0,0],[80,0]],"forward",[null,"e"]),
    road("West",[[0,8],[20,8],[80,8]],"reverse",[null,"alley","w"]),
    road("Turn",[[80,0],[80,8]],"forward",["e","w"]),
    road("Alley",[[20,8],[20,25]],"",["alley",null])];
  const a={id:"a",road:"East",x:10,z:0},b={id:"b",road:"Alley",x:20,z:24};
  const data={land:roads,addresses:{entries:[]},wiki:{articles:[]}};
  assert.deepEqual(validateLand(data,[]),[]);
  const pub=places(data);
  assert.deepEqual(directions(pub,null,a,b,false,true).legs.map(l=>l.name),
    ["Entrance connection","East","Turn","West","Alley","Entrance connection"]);
  assert.ok(directions(pub,null,b,a,false,true).error);
  assert.ok(!directions(pub,null,b,a,false).error);
  assert.ok(directions(pub.filter(r=>r.id!=="Turn"),null,a,b,false,true).error);
  roads[0].oneWay="invalid";
  assert.ok(validateLand(data,[]).length);
});

test("interchanges group entrances and keep platform geometry in both ride directions",()=>{
  const stations=["a","mid","b"].map((id,i)=>({id,en:id,world:[i*100,0]}));
  const stop=(st,properties)=>({st,status:"open",...properties});
  const lines=[
    {code:"PP",name:"Purple",stops:[stop("a"),stop("mid",{track:[100,5]})]},
    {code:"PK",name:"Pink",stops:[stop("mid")]},
    {code:"LM",name:"Lime",stops:[stop("mid",{entrance:[110,0],track:[110,6]}),stop("b")]}
  ];
  const point=id=>stations.find(s=>s.id===id).world;
  const groups=stationLocations(lines,point).filter(g=>g.id==="mid");
  assert.deepEqual(groups.map(g=>g.lines.map(l=>l.code)),[["PP","PK"],["LM"]]);
  assert.deepEqual(trackSegments(lines[2],point)[0].points,[[110,6],[200,0]]);
  const [a,b]=["a","b"].map((station,i)=>({id:station,x:200*i-.5,z:-.5,station}));
  const network=railNetwork(stations,lines,[a,b]);
  for (const [start,end] of [[a,b],[b,a]]) {
    const trip=directions([],network,start,end,true);
    assert.equal(trip.stops,2);
    assert.equal(trip.blocks,21);
    assert.ok(trip.legs.find(l=>l.line===lines[0]).points.some(p=>p[0]===100 && p[1]===5));
    assert.ok(trip.legs.find(l=>l.line===lines[2]).points.some(p=>p[0]===110 && p[1]===6));
  }
});

test("rail extensions branch from their configured junction without interrupting the main loop",()=>{
  const points={a:[0,0],junction:[10,0],branchA:[10,10],branchB:[10,20],c:[20,0],d:[20,-10]};
  const stations=Object.entries(points).map(([id,world])=>({id,en:id,world}));
  const stops=Object.keys(points).map(st=>({st,n:st,status:"open",...(/branch/.test(st)?{ext:"Shuttle extension"}:{})}));
  const line={code:"PP",name:"Purple Line",loop:true,stops,exts:{"Shuttle extension":{from:"junction",shuttle:true}}};
  const [extension]=extensionsOf(line);
  assert.equal(extension.junction,"junction");
  assert.deepEqual(extension.stops.map(s=>s.st),["branchA","branchB"]);
  const expected=[["a","junction"],["junction","c"],["c","d"],["d","a"],["junction","branchA"],["branchA","branchB"]];
  assert.deepEqual(trackPairs(line).map(pair=>pair.map(s=>s.st)),expected);
  const segmentPairs=editing=>trackSegments(line,id=>points[id],editing).map(t=>[t.from.st,t.to.st]);
  for (const stop of extension.stops) stop.status="planned";
  assert.deepEqual(segmentPairs(false),expected.slice(0,4));
  assert.deepEqual(segmentPairs(true),expected);
  const planned=railNetwork(stations,[line],[]);
  assert.deepEqual(planned.tracks.map(t=>[t.from.id,t.to.id]),expected.slice(0,4));
  for (const stop of extension.stops) stop.status="open";
  const entries=Object.entries(points).map(([station,[x,z]])=>({id:station,station,x:x-.5,z:z-.5}));
  const network=railNetwork(stations,[line],entries);
  assert.deepEqual(network.tracks.map(t=>[t.from.id,t.to.id]),expected);
  assert.deepEqual(segmentPairs(false),expected);
  assert.equal(directions([],network,entries[1],entries[4],true).stops,1);
  for (const [start,end,names] of [[entries[0],entries[3],["Purple Line","Shuttle extension"]],[entries[3],entries[0],["Shuttle extension","Purple Line"]]]) {
    const trip=directions([],network,start,end,true);
    assert.equal(trip.error,undefined);
    assert.equal(trip.stops,3);
    const legs=trip.legs.filter(l=>l.line);
    assert.deepEqual(legs.map(l=>l.name),names);
    assert.equal(legs[0].exit,"junction");
    assert.equal(legs[1].board,"junction");
  }
  extension.stops[0].status="construction";
  assert.deepEqual(railNetwork(stations,[line],entries).tracks.map(t=>[t.from.id,t.to.id]),expected.slice(0,4));
  assert.deepEqual(segmentPairs(false),expected.slice(0,4));
});

test("loop overview starts at 01 without changing the main-line or extension topology",()=>{
  const stops=["12","13","14","01","02","03","04","05","05a","06","07","08","09","10","11"]
    .map(n=>({n,st:n,...(n==="05a"?{ext:"United Nations Extension"}:{})}));
  const line={loop:true,stops,exts:{"United Nations Extension":{from:"05",shuttle:true}}};
  const original=structuredClone(line);
  assert.deepEqual(mainLineDisplayStops(line).map(s=>s.n),["01","02","03","04","05","06","07","08","09","10","11","12","13","14"]);
  assert.equal(extensionsOf(line)[0].junctionStop,stops[7]);
  assert.deepEqual(line,original);
  assert.deepEqual(mainLineDisplayStops({...line,loop:false}).map(s=>s.n),stops.filter(s=>!s.ext).map(s=>s.n));
  assert.deepEqual(mainLineDisplayStops({loop:true,stops:[{n:"12"},{n:"13"}]}).map(s=>s.n),["12","13"]);
});

test("dropped pins use estimated links to open ground roads without changing address routing",()=>{
  const main={id:"main",name:"Main",points:[[0,0],[100,0]]};
  const nearby={...main,points:[[0,20],[100,20]]};
  const roads=[{...nearby,id:"bridge",structures:["Bridge"]},{...nearby,id:"private",access:"Private"},main];
  const a={id:"point:10,20",x:10,z:20,mapPoint:true};
  const b={id:"point:90,20",x:90,z:20,mapPoint:true};
  const route=directions(roads,null,a,b,false);
  assert.equal(route.gap,null);
  assert.deepEqual(route.legs.map(l=>!!l.estimate),[true,false,true]);
  assert.equal(route.legs[1].name,"Main");
  assert.equal(route.blocks,121);
  assert.ok(directions(roads,null,{...a,mapPoint:false},b,false).error);
  assert.ok(directions(roads,null,a,{...b,mapPoint:false},false).gap);
});

test("legacy road cities are omitted from public and preview details",()=>{
  const road={type:"road",id:"crosscity",name:"Main",city:"Old city",status:"Open",points:[[0,0],[10,0]],visible:true};
  const data={land:[road],addresses:{entries:[]},transit:{lines:[],stations:[]},wiki:{articles:[]}};
  assert.equal(atlasData(data,true).features[0].detail,"Open");
  assert.doesNotMatch(mapOutput(data),/Old city/);
});

test("self junction shortcuts a walk and stays connected after splitting",()=>{
  const road={type:"road",id:"ring",name:"Ring",points:[[0,0],[40,0],[40,40],[20,40],[20,2]]};
  const snap=roadSnap([road],[20,2],3,road,4,true);
  const loop=connectSelf(road,4,snap);
  assert.deepEqual(loop.points[1],[20,0]);
  assert.ok(loop.junctions[1]);
  assert.equal(loop.junctions[1],loop.junctions.at(-1));
  const route=roads=>directions(roads,null,{id:"a",road:roads[0].id,x:1,z:0},
    {id:"b",road:roads.at(-1).id,x:20,z:5},false);
  assert.ok(route([road]).blocks>90);
  assert.ok(route([loop]).blocks<30);
  const split=divideRoad(loop,3);
  assert.equal(split[0].junctions.at(-1),split[1].junctions[0]);
  assert.ok(route(split).blocks<30);
  assert.deepEqual(mergeRoads(split[0],3,split[1],0).points,loop.points);
});

test("road edits preserve segment alignment, asymmetric widths and loop closure",()=>{
  const a={type:"road",id:"a",points:[[0,0],[10,0]],width:2,junctions:[null,"join"]};
  const b={type:"road",id:"b",points:[[30,0],[20,0],[10,0]],width:6,junctions:[null,null,"join"],
    segments:[null,{width:9,left:2,structure:"Bridge"}]};
  const result=mergeRoads(a,1,b,2);
  assert.deepEqual(result.points,[[0,0],[10,0],[20,0],[30,0]]);
  assert.deepEqual(result.segments,[null,{width:9,left:7,structure:"Bridge"},{width:6}]);
  assert.equal(mergeRoads(a,0,b,2),undefined);
  const shorter=withoutRoadNode(result,2);
  assert.equal(shorter.segments.length,2);
  assert.equal(shorter.junctions.length,3);
  assert.equal(withoutRoadNode(a,1),undefined);
  const ring={points:[[0,0],[5,0],[5,5],[0,5],[0,0]],type:"road",id:"square"};
  const [first,last]=divideRoad(ring,2);
  assert.ok(first.junctions[0]);
  assert.equal(first.junctions[0],last.junctions.at(-1));
  const triangle=withoutRoadNode(ring,0);
  assert.deepEqual(triangle.points[0],triangle.points.at(-1));
  assert.equal(withoutRoadNode(triangle,1),undefined);
});

test("snapping creates a walkable junction, reuses it and skips bridges",()=>{
  const main={type:"road",id:"main",name:"Main",points:[[0,0],[20,0]],segments:[{width:5}]};
  const side={type:"road",id:"side",name:"Side",points:[[10,1],[10,20]]};
  const hit=roadSnap([main,side],[10,.4],1,side,0);
  const [branch,street]=connectNode(side,0,hit);
  assert.equal(street.segments.length,2);
  assert.equal(street.segments[1].width,5);
  assert.equal(street.junctions[1],branch.junctions[0]);
  assert.equal(main.points.length,2);
  const route=directions([street,branch],null,{id:"a",road:"main",x:0,z:0},{id:"b",road:"side",x:10,z:18},false);
  assert.equal(route.gap,null);
  assert.ok(route.blocks>20);
  const third={...side,id:"third",points:[[10,-20],[10,-1]]};
  const node=roadSnap([street],[10.2,0],1,third,1);
  assert.ok(node.node);
  assert.equal(connectNode(third,1,node)[0].junctions[1],branch.junctions[0]);
  main.segments[0].structure="Bridge";
  assert.equal(roadSnap([main],[10,0],1),undefined);
  assert.equal(roadSnap([side],[10,1],1,main,0),undefined);
});

test("outline insertion includes the closing edge and roundabouts close cleanly",()=>{
  const square=[[0,0],[20,0],[20,20],[0,20]];
  assert.deepEqual(closestEdge(square,[-1,10],true),{index:3,distance:1,point:[0,10]});
  assert.deepEqual(roundaboutPoints([0,0],[1,0]),[]);
  for (const radius of [2,9,50]) {
    const ring=roundaboutPoints([0,0],[radius,0]);
    assert.deepEqual(ring[0],ring.at(-1));
    assert.ok(simple(ring.slice(0,-1)));
  }
});

test("LM14 placement divides the loop without replaying the approach to LM01",()=>{
  const bends=[[625,-1012],[306,-1012],[-93,-1012],[-93,-853],[-93,-348],[43,-348]];
  const amph={st:"amph",status:"open"},hall={st:"hall",status:"open",via:structuredClone(bends)};
  const mid={st:"mid",status:"open",track:[625,-860]};
  const line={loop:true,stops:[{st:"stadium",status:"construction"},amph,hall,mid,{st:"future",status:"planned"}]};
  const pos=id=>id==="hall"?[227,-348]:undefined;
  for (const point of [[43,-348],[12,-348]]) {
    delete amph.via;
    hall.via=structuredClone(bends);
    amph.entrance=point;
    const split=trackSplit(line,amph,pos);
    assert.equal(split.distance,0);
    split.apply();
    const parts=trackSegments(line,pos,true);
    assert.deepEqual(parts.find(t=>t.to===amph).points,[mid.track,...bends.slice(0,-1),point]);
    const remaining=point[0]===43?[]:[[43,-348]];
    assert.deepEqual(trackSegments(line,pos).find(t=>t.to===hall).points,[point,...remaining,pos("hall")]);
    assert.equal(trackSplit(line,amph,pos),undefined);
  }
});

test("loop tracks use the first stop's bends on the last-to-first segment",()=>{
  const positions={a:[0,0],b:[10,0],c:[10,10]};
  const line={loop:true,stops:["a","b","c"].map(st=>({st,status:"open"}))};
  line.stops[0].via=[[3,2]];
  for (const editing of [true,false]) {
    const segments=trackSegments(line,st=>positions[st],editing);
    assert.deepEqual(segments.map(s=>s.index),[1,2,0]);
    assert.deepEqual(segments.at(-1).points,[positions.c,[3,2],positions.a]);
  }
});
