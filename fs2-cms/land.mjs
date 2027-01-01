import {placeIcons} from "../frozenserver2/js/place-icons.mjs";
import {routingSpeeds} from "../frozenserver2/js/navigation.mjs";
import { simple, shoreline, waterTypes, zones, roadSurface, roadTypes, structures, roadSides, within, locationIn } from "./geometry.mjs";

const idOK = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(id);
const filled = value => typeof value === "string" && value.trim();
const coordinate = n => Number.isSafeInteger(n) && Math.abs(n) <= 30000000;

function checkShape(points,type,outline) {
  const road = type === "road" || type === "river";
  return Array.isArray(points) && points.length >= (road ? 2 : 3) && points.length <= (type==="water"?100000:1000) &&
    points.every(p => Array.isArray(p) && p.length === 2 && p.every(coordinate)) &&
    (road ? points.some(p => p[0] !== points[0][0] || p[1] !== points[0][1]) : outline(points));
}

function index(items, errors) {
  const byId = new Map();
  for (const item of items) {
    if (!idOK(item.id) || byId.has(item.id)) errors.push("Invalid or duplicate map ID.");
    byId.set(item.id,item);
  }
  return byId;
}

function checkItem(item, byId, errors, planning, outline) {
  const {type,points,name,id} = item;
  const label = name || id;
  if (item.access && !["Public","Private","Closed"].includes(item.access)) errors.push(label+" has invalid access.");
  if (item.station && !idOK(item.station)) errors.push(label+" has an invalid station.");
  if (type==="road") {
    if (item.oneWay!==undefined && !["","forward","reverse"].includes(item.oneWay)) errors.push(label+" has an invalid driving direction.");
    if (item.roadType && !roadTypes.includes(item.roadType)) errors.push(label+" has an unknown road type.");
    if (item.junctions && (!Array.isArray(item.junctions) || item.junctions.length!==points?.length ||
        item.junctions.some(id=>id!==null && !idOK(id)))) errors.push(label+" has invalid junctions.");
    if (item.crossings!==undefined && (!Array.isArray(item.crossings) || item.crossings.length!==points?.length ||
        item.crossings.some(v=>typeof v!=="boolean"))) errors.push(label+" has invalid road crossings.");
  }
  if (item.zoning !== undefined && item.zoning !== "" &&
      (typeof item.zoning !== "string" || !Object.hasOwn(zones,item.zoning)))
    errors.push(label+" needs a valid zoning category.");
  if (Object.values(item).some(v => typeof v === "string" && v.length > 4000))
    errors.push(id+" has a field longer than 4,000 characters.");
  if (type === "address" || !type) {
    if (item.placeIcon!==undefined && item.placeIcon!=="" && item.placeIcon!=="dot" && !placeIcons.has(item.placeIcon))
      errors.push(label+" has an unknown place icon.");
    for (const key of ["road","plot","approach"]) {
      const expected=key==="plot"?"plot":"road";
      if (!planning && item[key] && byId.get(item[key])?.type !== expected) errors.push(label+" needs an existing "+key+".");
    }
    if (planning && (item.x!==undefined || item.z!==undefined) && ![item.x,item.z].every(coordinate)) errors.push(label+" needs X and Z.");
    return;
  }
  if (!["plot","country","district","road","zone","water","river"].includes(type) || !checkShape(points,type,outline))
    errors.push(label+" needs valid geometry. Check crossing edges and duplicate points.");
  else if (type==="water") {
    let coast;
    if (!waterTypes.includes(item.category) || !Array.isArray(item.islands) ||
      !item.islands.every(r=>checkShape(r,type,outline) && (coast??=shoreline(points)).contains(r))) errors.push(label+" needs a water type and valid island outlines.");
  }
  if (type==="river" && !(Number.isFinite(item.width) && item.width>0 && item.width<=10000))
    errors.push(label+" needs a river width above zero and up to 10,000 blocks.");
  if (["road","plot","water","river"].includes(type) && name!=null && typeof name!=="string") errors.push(id+" has an invalid name.");
  if (["country","district"].includes(type) && !filled(name)) errors.push(id+" needs a name.");
  if (type === "country" && (!/^#[0-9a-f]{6}$/i.test(item.color) ||
      !Array.isArray(item.islands) || !item.islands.every(p => checkShape(p,type,outline))))
    errors.push(label+" needs a color and valid island boundaries.");
  if (item.international!==undefined && (type!=="country" || typeof item.international!=="boolean"))
    errors.push(label+" has an invalid international zone designation.");
  if (!planning && item.international===true) {
    const host=byId.get(item.country);
    if (host?.type!=="country" || host.international)
      errors.push(label+" needs a sovereign host country.");
    else if (checkShape(points,type,outline) && Array.isArray(item.islands) &&
      ![points,...item.islands].every(r=>checkShape(r,type,outline) && [host.points,...(Array.isArray(host.islands)?host.islands:[])]
        .some(h=>Array.isArray(h) && h.length>=3 && h.every(p=>Array.isArray(p) && p.length===2 && p.every(coordinate)) && within(r,h))))
      errors.push(label+" must lie inside its host country.");
  }
  if (!planning && type === "district" && (byId.get(item.country)?.type !== "country" || byId.get(item.country)?.international))
    errors.push(label+" needs a parent country.");
  if (type === "zone" && !Object.hasOwn(zones,item.category)) errors.push(label+" needs a zoning category.");
  if (type === "road" && item.width !== undefined && !(Number.isFinite(item.width) && item.width > 0 && item.width <= 10000))
    errors.push(label+" needs a positive width up to 10,000 blocks.");
  if (type==="road" && item.segments!==undefined) {
    if (!Array.isArray(item.segments) || item.segments.length!==points?.length-1 ||
        item.segments.some((s,i)=>s!==null && (!(s.structure && s.width===undefined && s.left===undefined && !s.gradual) &&
          (!Number.isFinite(s?.width) || s.width<=0 || s.width>10000) ||
          (s.structure && !structures.includes(s.structure)) ||
          (s.left!==undefined && (!Number.isFinite(s.left) || s.left<0 || s.left>s.width)) ||
          (s.gradual!==undefined && (typeof s.gradual!=="boolean" || (!i && s.gradual)))))) {
      errors.push(label+" needs one valid width per segment. Check the left and right widths and transitions.");
    }
  }
}

export function validateLand(work,plans,outline=simple) {
  const errors = [];
  const features = work.land || [];
  const base = index([...features,...work.addresses.entries],errors);
  for (const f of features) {
    if (!f.type || f.type === "address") errors.push("Use the address directory for entrances.");
    checkItem(f,base,errors,false,outline);
  }
  for (const a of work.addresses.entries) {
    if (a.type || (a.x !== undefined && ![a.x,a.y,a.z].every(coordinate)))
      errors.push("Check the coordinates of "+a.id);
    checkItem(a,base,errors,false,outline);
  }
  for (const article of work.wiki.articles) {
    if (article.place && !base.has(article.place)) errors.push("Remove or replace the map card in "+article.id+" first.");
  }
  index(plans,errors);
  for (const plan of plans) {
    if (plan.type !== "plan" || base.has(plan.id) || !filled(plan.name) || !checkShape(plan.points,"plan",outline)) errors.push("Give each plan a name and valid boundary.");
    const items = index(plan.items,errors);
    const combined = new Map([...base,...items]);
    for (const f of plan.items) {
      if (plan.id===f.id || !f.type || (base.has(f.id) && (base.get(f.id).type || "address") !== f.type))
        errors.push("Conflicting feature type in "+plan.name);
      checkItem(f,combined,errors,true,outline);
    }
  }
  return errors;
}

// Only fields used by the public map and wiki are projected here.
export function places(data,editor=false) {
  const items = data.addresses.entries.map(a => ({
    id:a.id, type:"address", name:[[a.no,a.street || a.streetTh].filter(Boolean).join(" "),a.city].filter(Boolean).join(", "),
    detail:[a.name,a.nameTh,a.streetTh,a.owner,a.ownerTh].filter(Boolean).join(" · "),
    x:a.x,y:a.y,z:a.z
  }));
  for (const f of data.land || []) {
    if (!editor && f.visible !== true) continue;
    const optional=f.type==="river" || f.type==="water" || f.type==="road" || f.type==="plot";
    const generated=f.type==="plot" && f.name==="Plot "+f.id.slice(0,6);
    const name=optional ? (!generated && filled(f.name) && f.name.trim()) || (filled(f.nameTh) && f.nameTh.trim()) : f.name;
    const unnamed=optional && !name;
    items.push({id:f.id,type:f.type,name:unnamed?(f.type==="road"?"Unnamed road":f.type==="river"?"River":f.type==="water"?f.category:"Land plot"):name || f.category || f.id,
      ...(unnamed && {unnamed:true}),
      ...(f.international && {international:true,country:f.country}),
      detail:[f.nameTh!==name && f.nameTh,f.international && "International zone",f.international && data.land.find(h=>h.id===f.country && (editor || h.visible))?.name,f.type!=="road" && f.city,f.code,f.name && f.category,f.use,f.status].filter(Boolean).join(" · "),
      points:f.points,islands:f.type==="country" || f.type==="water"?f.islands:undefined,
      color:f.type==="zone"?zones[f.category]:f.type==="country"?f.color:undefined,
      width:f.type==="road" || f.type==="river"?f.width:undefined,
      ...(f.type==="road" && {roadType:f.roadType || (f.path?"Footpath":"Unclassified"),status:f.status,
        access:f.access,oneWay:f.oneWay,junctions:f.junctions,structures:f.segments?.map(s=>s?.structure || "Ground"),
        crossings:f.crossings?.some(Boolean) ? f.crossings : undefined,
        widths:f.segments?.map((s,i)=>({sides:roadSides(f,i),gradual:!!s?.gradual}))}),
      ...(f.type==="plot" && Object.hasOwn(zones,f.zoning) && {zoneColor:zones[f.zoning]}),
      surface:f.type==="road"?roadSurface(f).map(piece=>piece.points):undefined,visible:f.visible === true});
  }
  return items;
}

const stationLinks={
  "blackpink-city-16":"mumu-hall","blackpink-city-17":"blackpink","blackpink-city-18":"blackpink","blackpink-city-22":"blackpink",
  "forestland-3":"forestland","mumu-university-12":"faculty-of-political-science",
  "mumu-university-16":"faculty-of-science-and-engineering","mumu-university-17":"faculty-of-agriculture",
  "ban-phai-40":"democracy-monument","ban-phai-41":"ban-phai","ban-phai-42":"igloo",
  "hanyang-4":"cheonggyecheon","hanyang-19":"cheonggyecheon","hanyang-20":"government-office-complex",
  "hanyang-37":"midtown","hanyang-40":"hanyang","hanyang-41":"itaewon","hanyang-42":"midtown",
  "san-longgonia-3":"san-longgonia","san-longgonia-6":"longgosberg","nord-3":"nord"
};

export function validateEntranceAddresses(transit, addresses) {
  const byId=new Map(addresses.map(a=>[a.id,a]));
  const linked=new Set();
  const errors=[];
  for (const station of transit.stations) for (const door of station.doors || []) {
    if (!door.address) continue;
    const a=byId.get(door.address);
    const label=station.en+" · "+door.name;
    if (!a || ![a.x,a.y,a.z].every(coordinate)) errors.push(label+": keep the linked address on the map or unlink it first.");
    if (linked.has(door.address)) errors.push(label+": this address is already linked to another station entrance.");
    linked.add(door.address);
  }
  return errors;
}

// Keep the original station fallback when an editor unlinks a station door.
export function landStationDefaults(data) {
  const linked=new Set(data.transit.stations.flatMap(s=>(s.doors || []).map(d=>d.address)));
  return data.addresses.entries.map(a=>[a.id,linked.has(a.id)?stationLinks[a.id]:a.station ?? stationLinks[a.id]])
    .filter(([,station])=>station!=null);
}

export function atlasData(data,editor=false) {
  const {lines,stations}=data.transit;
  const addressStations=new Map(stations.flatMap(s=>(s.doors || []).filter(d=>d.address).map(d=>[d.address,s.id])));
  const visible=new Set((data.land || []).filter(f=>editor || f.visible===true).map(f=>f.id));
  const internationalZones=(data.land || []).filter(f=>f.type==="country" && f.international && visible.has(f.id));
  const addresses=data.addresses.entries.map(a=>({
    internationalZone:Number.isFinite(a.x) && Number.isFinite(a.z) ? internationalZones.find(f=>
      [f.points,...f.islands].some(r=>locationIn([a.x+.5,a.z+.5],r)>=0))?.id : undefined,
    id:a.id, station:addressStations.get(a.id) ?? a.station ?? stationLinks[a.id], access:a.access, landmark:a.landmark, placeIcon:a.placeIcon || undefined,
    ...(editor && addressStations.has(a.id) && {legacyStation:stationLinks[a.id] ?? null}),
    road:visible.has(a.road)?a.road:undefined, plot:visible.has(a.plot)?a.plot:undefined,
    approach:visible.has(a.approach)?a.approach:undefined,
    blockedRoad:!!(a.approach || a.road) && !visible.has(a.approach || a.road)
  }));
  return {addresses,stations,lines,routingSpeeds:routingSpeeds(data.maps?.routingSpeeds),
    features:editor ? places(data,true).filter(f=>f.type!=="address") : undefined};
}

export function mapOutput(data) {
  if (!data.land?.some(f=>f.visible) && !data.wiki.articles.some(a=>a.place)) return "";
  const publicPlaces=places(data);
  const idsShown=new Set(publicPlaces.map(f=>f.id));
  const articles = data.wiki.articles.filter(a=>idsShown.has(a.place)).map(a=>({place:a.place,id:a.id,title:a.en || a.th}));
  const features = publicPlaces.filter(f=>f.type !== "address");
  const ids = data.addresses.entries.map(a=>a.id);
  return "\nwindow.FS2_LAND = "+JSON.stringify({articles,features,ids})+";\n";
}
