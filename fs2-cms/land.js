import {placeIcons,placeIcon} from "/frozenserver2/js/place-icons.mjs";
import {glyphs} from "/frozenserver2/js/place-glyphs.mjs";
import {
  boundsOf, spatialIndex, polygons, rings, checkLand, createOutlineChecker, districtFor, plotChoices,
  zones, waterTypes, shoreline, area, simple, edges, onEdge, distanceTo, locationIn, within, overlaps,
  roadSurface, roadSides, nearSurface, splitRoad, roadTypes, structures, roadConnections, joinRoads, roadSnap, connectNode, connectSelf, addressRoadGroups, divideRoad, mergeRoads, withoutRoadNode, closestEdge, roundaboutPoints
} from "./geometry.mjs";
import {trackSegments,stationLocations,trackSplit,stationSnap} from "/frozenserver2/js/navigation.mjs";
import {addressPoint, assignEntrance, entranceLabel, exitServesLine, mergeEntrances, moveEntrance, reuseEntrances, stationStops, syncEntranceAddresses} from "/frozenserver2/js/station-entrances.mjs?v=20261217-6";
import {syncPlots} from "./linked-plots.mjs";
import {roadStyle,roadLegend} from "/frozenserver2/js/road-styles.mjs";
import {roadCrossingColor,roadCrossingStripes} from "/frozenserver2/js/road-crossings.mjs";
import {areaLabelAnchors,areaLabelFits,boundaryLabels,boundaryStyle,districtBorderSpans,sharedBoundaries} from "/frozenserver2/js/admin-boundaries.mjs?v=6ae1b1c60238";
roadLegend(document.getElementById("roadLegend"));

const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
const layout=$("landWorkspace"),divider=$("divider"),sidebarToggle=$("sidebarToggle");
const dimRoads=$("dimRoads"),dimRoadsKey="fs2.land.dimRoads";
try { dimRoads.checked=localStorage.getItem(dimRoadsKey)==="true"; } catch {}
let preferredWidth=420;
try { preferredWidth=Number(localStorage.getItem("fs2.land.sidebarWidth")) || 420; } catch {}
function sizeSidebar(width=preferredWidth,remember=false) {
  const limit=Math.max(320,Math.min(650,layout.clientWidth-465));
  const actual=Math.round(Math.max(320,Math.min(width,limit)));
  layout.style.setProperty("--sidebar-width",actual+"px");
  divider.setAttribute("aria-valuemax",limit);
  divider.setAttribute("aria-valuenow",actual);
  if (remember) {
    preferredWidth=actual;
    try { localStorage.setItem("fs2.land.sidebarWidth",String(actual)); } catch {}
  }
}
sizeSidebar();
window.addEventListener("resize",()=>{
  sizeSidebar();
  $("previewOptions").hidePopover();
});
sidebarToggle.onclick=()=>{
  const collapsed=layout.classList.toggle("collapsed");
  sidebarToggle.setAttribute("aria-expanded",String(!collapsed));
  sidebarToggle.title=collapsed?"Show sidebar":"Hide sidebar";
};
let grabOffset=0;
divider.onpointerdown=e=>{
  if (e.button!==0) return;
  grabOffset=e.clientX-divider.getBoundingClientRect().left;
  divider.setPointerCapture(e.pointerId);
};
divider.onpointermove=e=>{
  if (divider.hasPointerCapture(e.pointerId)) sizeSidebar(e.clientX-grabOffset-layout.getBoundingClientRect().left);
};
divider.onpointerup=e=>{
  if (divider.hasPointerCapture(e.pointerId)) sizeSidebar(Number(divider.getAttribute("aria-valuenow")),true);
};
divider.onpointercancel=()=>sizeSidebar();
divider.ondblclick=()=>sizeSidebar(420,true);
divider.onkeydown=e=>{
  const width=Number(divider.getAttribute("aria-valuenow"));
  const target={ArrowLeft:width-10,ArrowRight:width+10,Home:320,End:650}[e.key];
  if (target!==undefined) {e.preventDefault();sizeSidebar(target,true);}
};
function showControlTitle(e) {
  const field=e.target.closest("input,textarea,select");
  if (field) field.title=field.selectedOptions?.[0]?.textContent || field.value || "";
}
$("sidebar").addEventListener("keydown",e=>{
  if (e.target.matches(".long-text") && e.key==="Enter" && !e.isComposing) {
    e.preventDefault();
    e.target.blur();
  }
});
$("sidebar").addEventListener("input",e=>{
  if (e.target.matches(".long-text") && /[\r\n]/.test(e.target.value))
    e.target.value=e.target.value.replace(/[\r\n]+/g," ");
},true);
$("sidebar").addEventListener("mouseover",showControlTitle);
$("sidebar").addEventListener("input",showControlTitle);
const api = "/frozenserver2/_admin/api/";
const response = await workspaceFetch(api+"land-editor");
function message(text,kind="error") {
  ui.toast(text,{kind});
}
if (!response.ok) {
  await ui.alert("Sign in and reload the page.",{title:"Could not load the map",error:true});
  throw Error("Unavailable map workspace");
}
let {land:data,stationDefaults:defaults,world,cityMaps:maps}=await response.json();
// Retire old city assignments without invalidating otherwise unchanged plan baselines.
for (const road of data.features) {
  if (road.type!=="road" || !("city" in road)) continue;
  const previous=fingerprint(road);
  delete road.city;
  for (const area of data.plans) {
    if (area.baseline?.[road.id]===previous) area.baseline[road.id]=fingerprint(road);
    const proposal=area.items.find(item=>item.id===road.id);
    if (proposal?.original===previous) proposal.original=fingerprint(road);
  }
}
for (const area of data.plans) for (const item of area.items) if (item.type==="road") delete item.city;
let savedTransit=JSON.stringify(data.transit);
const stationDefaults=new Map(defaults);
function addressDoor(id) {
  if (scene) return scene.doors.get(id);
  for (const station of data.transit.stations) {
    const door=station.doors?.find(door=>door.address===id);
    if (door) return {station,door};
  }
}
const stationId=a=>addressDoor(a.id)?.station.id ?? a.station ?? stationDefaults.get(a.id);
const comparison=()=>plan() ? $("comparison").value : "proposed";
const types = {address:"Address",road:"Road",plot:"Plot",country:"Country",district:"District",zone:"Zone",water:"Water area",river:"River line"};
const colors = {river:"#aad3df",water:"#aad3df",road:"#ffd05d",plot:"#56ccff",district:"#ff91ed",country:"#ffffff",address:"#ff5949",plan:"#7cfbd4"};
const borders = ["district","country"];
const uid = () => crypto.randomUUID();
let planId = "", selected = "", drawing = null, drag = null, dirty = false;
let viewing = true;
const wholeRoad=-1;
let segment=wholeRoad;
let roadNode=0;
let paused = null;
function setMode(readOnly) {
  if (document.querySelector("main").inert || imageOptions) return;
  drag=null;
  if (readOnly && drawing) {
    paused={drawing,selected,planId,segment};
    drawing=null;
  } else if (!readOnly && paused) {
    if (planId!==paused.planId) invalidate();
    ({drawing,selected,planId,segment}=paused);
    paused=null;
    cursor=null;
  }
  viewing=readOnly;
  if (!viewing && comparison()==="current") {
    $("comparison").value="proposed";
    invalidate();
  }
  document.body.classList.toggle("viewing",viewing);
  $("viewMode").setAttribute("aria-pressed",viewing);
  $("editMode").setAttribute("aria-pressed",!viewing);
  $("pending").hidden=!viewing || !(dirty || paused);
  $("pending").textContent=paused?"Drawing paused":"Unsaved edits";
  refresh();
}
$("viewMode").onclick=()=>setMode(true);
$("editMode").onclick=()=>setMode(false);
const undo = [];
const plan = () => data.plans.find(p=>p.id===planId);
const base = () => [...data.features,...data.addresses];
const kind = f => f.type || "address";
const plotLabel = f => "Plot "+f.id.slice(0,6);
const unnamed = f => !f.name?.trim() || f.name.trim()===plotLabel(f);
const title = f => kind(f)==="address" ? [[f.no,f.street || f.streetTh].filter(Boolean).join(" "),f.name || f.nameTh].filter(Boolean).join(" · ") || "New address" :
  f.name?.trim() || f.nameTh?.trim() || f.category || (f.type==="river"?"River "+f.id.slice(0,6):f.type==="plot"?plotLabel(f):f.type==="road"?"Road "+f.id.slice(0,6):f.id);
const size = f => rings(f).reduce((sum,r,i)=>sum+(i && f.type==="water"?-1:1)*area(r),0).toLocaleString()+" blocks²";
// Only build the index at render time. Mid-edit callers must see additions,
// removals and copy-on-write proposals before the next frame.
let scene, diagnostics, listed=false, checkRevision=0;
function invalidate() {
  checkRevision++;
  scene=diagnostics=null;
  listed=false;
  borderFeatures=[];
  borderPairs=[];
  districtSpans=[];
  scheduleChecks();
}
function items() {
  if (scene) return scene.all;
  const combined = new Map(base().map(f=>[f.id,f]));
  if (plan() && comparison()!=="current") {
    for (const f of plan().items) {
      if (f.removed && comparison()!=="changes") combined.delete(f.id);
      else combined.set(f.id,f);
    }
    combined.set(planId,plan());
  }
  return [...combined.values()];
}
function indexScene() {
  if (!plan()) syncEntranceAddresses(data.transit,data.addresses);
  const all=items();
  const doors=new Map();
  for (const station of data.transit.stations) for (const door of station.doors || []) {
    if (door.address && !doors.has(door.address)) doors.set(door.address,{station,door});
  }
  scene={all,doors,proposals:new Set(plan()?.items),byId:new Map(all.map(f=>[f.id,f])),
    borders:all.filter(f=>borders.includes(f.type)),query:spatialIndex(all,shapeOf)};
}
const byId=id=>scene ? scene.byId.get(id) : items().find(f=>f.id===id);
const current = () => byId(selected);
const proposed = f => scene ? scene.proposals.has(f) : plan()?.items.includes(f);
// Only keep a comparison value in the private plan. Never copy it into a draft.
function fingerprint(item) {
  let value=2166136261;
  for (const ch of JSON.stringify(item)) value=Math.imul(value ^ ch.charCodeAt(0),16777619);
  return value.toString(36);
}
function editable(f) {
  placeText.delete(f);
  geometry.delete(f);
  if (f.type==="water") waterPaths.delete(f);
  if (!plan() || proposed(f) || f===plan()) return f;
  const copy = structuredClone(f);
  copy.original=plan().baseline?.[f.id] ?? fingerprint(f);
  copy.type = kind(f);
  plan().items.push(copy);
  return copy;
}
function changed() {
  invalidate();
  dirty = true;
  $("save").disabled = false;
  $("save").textContent = "Save changes •";
}
function checkpoint() {
  undo.push({data:structuredClone(data),planId,selected,dirty,segment});
  if (undo.length>40) undo.shift();
  changed();
  $("undo").disabled=false;
}
function syncRoads(features,addresses) {
  const roads = new Map(features.filter(f=>f.type==="road").map(f=>[f.id,f]));
  for (const a of addresses) {
    const road = roads.get(a.road);
    if (road) {
      if (road.name?.trim() && a.street!==road.name) {
        a.street=road.name;
        placeText.delete(a);
      }
      if (road.nameTh?.trim() && a.streetTh!==road.nameTh) {
        a.streetTh=road.nameTh;
        placeText.delete(a);
      }
    }
  }
}
async function save() {
  if (viewing) return;
  if (drawing || railAction) return message("Finish or cancel the drawing before saving.");
  if (!plan()) syncEntranceAddresses(data.transit,data.addresses);
  const missing=data.transit.lines.flatMap(line=>line.stops.filter(stop=>stop.pendingTrack && stop.status==="open")
    .map(stop=>line.code+stop.n+" · "+data.transit.stations.find(s=>s.id===stop.st)?.en));
  if (missing.length) return ui.alert(missing.join("\n")+"\n\nPlace each station on its track or choose Connect track in the transit editor.",
    {title:"No track connected to station",error:true});
  const payload = structuredClone(data);
  delete payload.cities;
  syncRoads(payload.features,payload.addresses);
  $("save").disabled=true;
  document.querySelector("main").inert=true;
  $("workspace").inert=true;
  try {
    const transit=JSON.stringify(payload.transit)===savedTransit ? undefined : payload.transit;
    const res=await workspaceFetch(api+"land",{method:"POST",body:JSON.stringify({...payload,transit})});
    const result=await res.json();
    if (!result.ok) return ui.alert(result.errors.join("\n"),{title:"Could not save changes",error:true});
    data={...payload,cities:data.cities,addresses:result.addresses,features:result.features};
    invalidate();
    if (result.transit) data.transit=result.transit;
    savedTransit=JSON.stringify(data.transit);
    dirty=false;
    undo.length=0;
    $("save").textContent="Save changes";
    refresh();
    const count=privateWater().length;
    message(count ? "Saved. "+count+" private water "+(count===1?"feature stays":"features stay")+" off the live map." : "Changes saved. Area Plans stay private.","ok");
  } catch {
    message("Could not confirm the save. Check your connection and workspace history.");
  } finally {
    $("save").disabled=!dirty;
    document.querySelector("main").inert=false;
    $("workspace").inert=false;
  }
}
$("save").onclick=save;
ui.guard(()=>dirty || drawing?.points.length || paused?.drawing.points.length);
window.onbeforeunload=e=>{
  if (!ui.leaving && ui.hasUnsavedChanges()) { e.preventDefault(); e.returnValue=""; }
};
const viewer=$("viewer"), canvas=$("canvas"), overlay=$("overlay");
const background=canvas.getContext("2d"), foreground=overlay.getContext("2d");
let ctx=background;
window.FS2_MAPS=maps; // createWorldTiles reads city detail layers from here.
const cityMaps=Object.entries(maps).map(([city,map])=>({city,...map}));
const worldImport=mapImport.bind({
  source:$("scale"),terrain:$("detail"),line:$("line"),file:$("image"),
  current:$("worldnow"),check:$("imageCheck")
});
worldImport.showCurrent(world,cityMaps);
if (world) $("resolution").textContent=mapImport.resolution(world,cityMaps);
const currentResolution=$("resolution").textContent;
const view={cx:0,cz:0,s:1};
let frameWidth,frameHeight;
const width=()=>frameWidth ?? viewer.clientWidth, height=()=>frameHeight ?? viewer.clientHeight;
const X=x=>(x-view.cx)*view.s+width()/2, Z=z=>(z-view.cz)*view.s+height()/2;
const worldX=x=>(x-width()/2)/view.s+view.cx, worldZ=z=>(z-height()/2)/view.s+view.cz;
const tiles=world && createWorldTiles(world,$("tiles"),view,X,Z,worldX,worldZ,"/frozenserver2/");
let imageOptions=null;
function fit(points) {
  if (!points.length) return;
  const xs=points.map(p=>p[0]), zs=points.map(p=>p[1]);
  const x=Math.min(...xs),z=Math.min(...zs),w=Math.max(...xs)-x,h=Math.max(...zs)-z;
  view.cx=x+w/2;
  view.cz=z+h/2;
  view.s=Math.min(12,.85*width()/Math.max(16,w),.85*height()/Math.max(16,h));
  paint();
}
function fitWorld() {
  if (imageOptions) {
    const {x0,z0,bw,bh}=imageOptions;
    fit([[x0,z0],[x0+bw,z0+bh]]);
  } else if (plan()) fit(plan().points);
  else if (world) fit([[world.x0,world.z0],[world.x0+world.w/world.s,world.z0+world.h/world.s]]);
  else fit([[-200,-200],[200,200]]);
}
function zoom(x,z,factor) {
  const a=worldX(x),b=worldZ(z);
  view.s=Math.max(.01,Math.min(50,view.s*factor));
  view.cx+=a-worldX(x);
  view.cz+=b-worldZ(z);
  paint();
}
$("plus").onclick=()=>zoom(width()/2,height()/2,1.7);
$("minus").onclick=()=>zoom(width()/2,height()/2,1/1.7);
$("fit").onclick=fitWorld;
viewer.onwheel=e=>{
  e.preventDefault();
  const box=viewer.getBoundingClientRect();
  zoom(e.clientX-box.left,e.clientY-box.top,Math.exp(-e.deltaY*.002));
};
$("jump").onsubmit=e=>{
  e.preventDefault();
  if (!$("jump").checkValidity()) return message("Enter whole block coordinates for X and Z.");
  view.cx=+$("jumpX").value;
  view.cz=+$("jumpZ").value;
  view.s=8;
  paint();
};
const layerNames={terrain:"Terrain",grid:"Block grid",...types,zone:"Zoning"};
const mapDetail=$("mapDetail"),detailKey="fs2.land.mapDetail";
try {
  const saved=localStorage.getItem(detailKey);
  if ([...mapDetail.options].some(o=>o.value===saved)) mapDetail.value=saved;
} catch {}
let detailMode=mapDetail.value;
// Pixels per Minecraft block. Region, city and street match the public map.
const scales={region:.2,city:.55,street:2,block:8};
const fullDetail=()=>detailMode==="full" || !!imageOptions;
const streetDetail=()=>detailMode==="auto" && view.s>=scales.street;
const active=new Set(["plan",...Object.keys(layerNames)]);
const manualLayers=new Set();
if (detailMode==="full") for (const type of borders) active.delete(type);
$("layers").innerHTML=Object.entries(layerNames).map(([k,v])=>`<label><input type="checkbox" ${active.has(k)?"checked":""} value="${k}"> ${v}</label>`).join("");
$("layers").onchange=e=>{
  manualLayers.add(e.target.value);
  if (e.target.checked) active.add(e.target.value);
  else active.delete(e.target.value);
  paint();
};
mapDetail.onchange=()=>{
  detailMode=mapDetail.value;
  try { localStorage.setItem(detailKey,detailMode); } catch {}
  // Full detail originally had borders off. Never reset a user's layer choice.
  for (const type of borders) if (!manualLayers.has(type)) {
    if (detailMode==="full") active.delete(type);
    else active.add(type);
    $("layers").querySelector('[value="'+type+'"]').checked=active.has(type);
  }
  paint();
};
$("legend").innerHTML=Object.entries(zones).map(([label,color])=>`<span><i style="background:${color}"></i>${esc(label)}</span>`).join("");
function layerEnabled(f) {
  if (comparison()==="changes" && !proposed(f) && f!==plan()) return false;
  const type=kind(f);
  // A border hidden by the legacy default can still be edited from the
  // sidebar. An explicit layer switch always wins over selection.
  return active.has(type) || (!manualLayers.has(type) && borders.includes(type) &&
    (f.id===selected || proposed(f) || drawing?.type===type));
}
function visible(f) {
  if (!layerEnabled(f)) return false;
  const type=kind(f);
  if (f.id===selected || proposed(f) || type==="plan") return true;
  if (type==="plot" && selected && current()?.plot===f.id && active.has("address")) return true;
  if (type==="address" && railAction==="linkDoorAddress") return true;
  if (type==="district" && drawing?.type==="district") return true;
  if (f.international && view.s<scales.city && !drawing) return false;
  if (fullDetail()) {
    if (type==="district") return view.s>=.25;
    if (type==="address") return !!imageOptions || view.s>=.32;
    return true;
  }
  const overview=detailMode==="overview";
  const regional=overview || view.s>=scales.region;
  const city=!overview && view.s>=scales.city;
  switch (type) {
    case "district": case "zone": return regional;
    case "road":
      switch (f.roadType || (f.path?"Footpath":"Unclassified")) {
        case "Primary road": return true;
        case "Secondary road": return regional;
        case "Local street": case "Unclassified": return city;
        default: return streetDetail();
      }
    case "address": return streetDetail();
    case "plot": return city;
    case "river": return city || f.width>=8;
    case "water": {
      if (city || drawing?.type==="water" || ["Ocean","Sea"].includes(f.category)) return true;
      const b=shapeOf(f);
      return Math.max(b.right-b.left,b.bottom-b.top)>=96;
    }
    default: return true;
  }
}
function line(points,closed) {
  ctx.beginPath();
  for (const [x,z] of points) ctx.lineTo(X(x),Z(z));
  if (closed) ctx.closePath();
}
function dot([x,z],radius,color) {
  ctx.beginPath();
  ctx.arc(X(x),Z(z),radius,0,Math.PI*2);
  ctx.fillStyle=color;
  ctx.fill();
  ctx.strokeStyle="#102441";
  ctx.lineWidth=1.5;
  ctx.stroke();
}
const geometry=new WeakMap();
function shapeOf(f) {
  if (geometry.has(f)) return geometry.get(f);
  const pieces=f.type==="road" ? roadSurface(f) : [];
  const stripes=f.type==="road" && f.crossings?.some(Boolean) ? roadCrossingStripes(f,i=>roadSides(f,i)) : null;
  const pad=f.type==="river" ? Math.max(0,f.width || 1)/2 : 0;
  const shape={pieces,stripes,...boundsOf([...rings(f),...pieces.map(p=>p.points),...(stripes || [])],pad)};
  if (polygons.includes(f.type) && f.type!=="water") {
    shape.paths=rings(f).map(r=>{
      const path=new Path2D();
      for (const p of r) path.lineTo(...p);
      path.closePath();
      return path;
    });
  }
  geometry.set(f,shape);
  return shape;
}
function nearbyFeatures(box,pad=0) {
  if (scene) return scene.query(box,pad);
  // An edit can query the map before its first frame. Never use an old index.
  return items().filter(f=>{
    const b=shapeOf(f);
    return b.right>=box.left-pad && b.left<=box.right+pad && b.bottom>=box.top-pad && b.top<=box.bottom+pad;
  });
}
function around([x,z],radius) {
  return nearbyFeatures({left:x,right:x,top:z,bottom:z},radius);
}
const waterPaths=new WeakMap();
let waterFrame;
function waterPath(f) {
  if (!waterPaths.has(f)) {
    const path=new Path2D();
    for (const r of rings(f)) {
      path.moveTo(...r[0]);
      for (let i=1;i<r.length;i++) path.lineTo(...r[i]);
      path.closePath();
    }
    waterPaths.set(f,path);
  }
  return waterPaths.get(f);
}
// Reuse the padded background for pointer previews and short pans.
function paintWater(areas,style) {
  if (!areas.length) return;
  const w=width(),h=height(),margin=192;
  const paths=areas.map(waterPath);
  const old=waterFrame;
  if (!old || old.w!==w || old.h!==h || old.style!==style || old.s!==view.s ||
      Math.abs(old.cx-view.cx)*view.s>margin || Math.abs(old.cz-view.cz)*view.s>margin ||
      old.paths.length!==paths.length || paths.some((p,i)=>old.paths[i]!==p)) {
    const image=new OffscreenCanvas(w+2*margin,h+2*margin);
    const c=image.getContext("2d");
    c.translate(X(0)+margin,Z(0)+margin);
    c.scale(view.s,view.s);
    c.lineWidth=1/view.s;
    c.strokeStyle="#65a9c1";
    paths.forEach((path,i)=>{
      c.fillStyle=(areas[i].removed?"#d72145":colors.water)+(style==="map"?"ff":"66");
      c.fill(path,"evenodd");
      c.stroke(path);
    });
    waterFrame={...view,w,h,paths,style,image};
  }
  ctx.drawImage(waterFrame.image,(waterFrame.cx-view.cx)*view.s-margin,(waterFrame.cz-view.cz)*view.s-margin);
}
const iconPaths=new Map();
function paintFeature(f,linked=false) {
  const type=kind(f),focus=f.id===selected || linked;
  const zoning=type==="zone" ? zones[f.category] :
    active.has("zone") && (type==="plot" || type==="address") ? zones[f.zoning] : undefined;
  const color=f.removed?"#d72145":zoning || f.color || colors[type];
  if (type==="river") {
    ctx.save();
    line(f.points,false);
    ctx.lineCap=ctx.lineJoin="round";
    ctx.lineWidth=Math.max(1.5,(f.width || 1)*view.s);
    ctx.strokeStyle=color;
    ctx.stroke();
    if (focus) {
      ctx.strokeStyle="#07588e";
      ctx.lineWidth=1.5;
      ctx.stroke();
      if (!viewing && !drawing) for (const p of f.points) dot(p,5,"white");
    }
    ctx.restore();
    return;
  }
  if (type==="water") {
    ctx.save();
    ctx.translate(X(0),Z(0));
    ctx.scale(view.s,view.s);
    ctx.strokeStyle="#07588e";
    ctx.lineWidth=2/view.s;
    ctx.stroke(waterPath(f));
    ctx.restore();
    if (focus && !viewing && !drawing && (f.points.length<500 || view.s>=2))
      for (const r of rings(f)) for (const p of r)
        if (Math.abs(X(p[0])-width()/2)<=width()/2+5 && Math.abs(Z(p[1])-height()/2)<=height()/2+5) dot(p,5,"white");
    return;
  }
  if (type==="road") {
    ctx.save();
    const style=roadStyle(f);
    const {pieces,stripes}=shapeOf(f);
    const fillOpacity=dimRoads.checked ? 0.4 : 1;
    ctx.lineJoin="round";
    ctx.strokeStyle=style.edge;
    ctx.lineWidth=Math.max(2,style.width+1-view.s);
    for (const {points} of pieces) {
      line(points,true);
      ctx.stroke();
    }
    if (proposed(f)) ctx.setLineDash([9,4]);
    for (const {index,points} of pieces) {
      line(points,true);
      ctx.fillStyle=f.removed?color:style.color;
      ctx.save();
      ctx.globalAlpha*=fillOpacity;
      ctx.fill();
      ctx.restore();
      ctx.lineWidth=Math.max(0.5,style.width-1-view.s);
      ctx.strokeStyle=ctx.fillStyle;
      ctx.stroke();
      if (focus && (segment===wholeRoad || segment===index)) {
        ctx.strokeStyle="#008eaf";
        ctx.lineWidth=2;
        ctx.stroke();
      }
    }
    const detailed=focus || !fullDetail() && (proposed(f) || streetDetail());
    if ((detailed || fullDetail() && view.s>=.6) && stripes) {
      ctx.save();
      ctx.fillStyle=f.removed?"#ffd6dd":roadCrossingColor(f);
      for (const poly of stripes) {
        line(poly,true);
        ctx.fill();
      }
      ctx.restore();
    }
    if (focus || proposed(f)) {
      line(f.points,false);
      ctx.lineWidth=1.5;
      ctx.strokeStyle="#102441";
      ctx.stroke();
      ctx.setLineDash([]);
      if (focus && !viewing && !drawing) for (const p of f.points) dot(p,5,"white");
    }
    if (f.oneWay && (detailed || fullDetail() && view.s>=.5)) {
      ctx.setLineDash([]);
      ctx.fillStyle="#102441";
      ctx.strokeStyle="#fff";
      ctx.lineWidth=2;
      for (const [a,b] of edges(f.points,false)) {
        if (distanceTo(a,b,b)*view.s<20) continue;
        ctx.save();
        ctx.translate(X((a[0]+b[0])/2),Z((a[1]+b[1])/2));
        ctx.rotate(Math.atan2(b[1]-a[1],b[0]-a[0])+(f.oneWay==="reverse"?Math.PI:0));
        ctx.beginPath();ctx.moveTo(8,0);ctx.lineTo(-6,-5);ctx.lineTo(-3,0);ctx.lineTo(-6,5);ctx.closePath();
        ctx.stroke();ctx.fill();ctx.restore();
      }
    }
    if (fullDetail() ? view.s>.5 : detailed) f.junctions?.forEach((id,i)=>{if (id) dot(f.points[i],4,"#19d594");});
    ctx.restore();
    return;
  }
  for (const [index,ring] of rings(f).entries()) {
    if (type==="address") {
      if (visible(f)) {
        const symbol=(focus || view.s>=1.5) && placeIcon(f);
        if (symbol) {
          const [w,h,d]=glyphs[symbol.icon];
          if (!iconPaths.has(d)) iconPaths.set(d,new Path2D(d));
          dot(ring[0],focus?14:11,focus?"#ff276c":"white");
          dot(ring[0],focus?11:9,symbol.color);
          ctx.save();
          ctx.translate(X(ring[0][0]),Z(ring[0][1]));
          const scale=(focus?14:11)/Math.max(w,h);
          ctx.scale(scale,scale);
          ctx.translate(-w/2,-h/2);
          ctx.fillStyle="white";
          ctx.fill(iconPaths.get(d));
          ctx.restore();
        } else {
          if (focus && zoning) dot(ring[0],11,"white");
          dot(ring[0],focus?8:5,focus && !zoning?"white":color);
        }
      }
      continue;
    }
    const path=shapeOf(f).paths[index];
    ctx.save();
    ctx.translate(X(0),Z(0));
    ctx.scale(view.s,view.s);
    const border=borders.includes(type)?boundaryStyle(f.international?"international":type,$("basemap").value):null;
    if (type!=="plan" && (!border || focus || proposed(f))) {
      const opacity=zoning ? (focus?"99":"70") : (focus?"44":"19");
      ctx.fillStyle=color+opacity;
      ctx.fill(path);
    }
    ctx.lineWidth=(border && !focus?border.width:2)/view.s;
    ctx.strokeStyle=focus?"white":border && !f.removed && (!f.color || f.color.toLowerCase()==="#ffffff")?border.color:color;
    ctx.setLineDash((proposed(f) || type==="plan"?[9,4]:border?.dash || []).map(n=>n/view.s));
    if (type!=="district" || focus || proposed(f)) ctx.stroke(path);
    ctx.restore();
    if (focus && !viewing && !drawing) for (const p of ring) dot(p,5,"white");
  }
}
let cursor=null;
let railCode="",stopIndex=0,railAction="";
let railDoorId="";
const railLine=()=>data.transit.lines.find(line=>line.code===railCode);
const railStop=()=>railLine()?.stops[stopIndex];
let railSelection=null;
function railPieces(service,editing=true) {
  const positions=new Map(data.transit.stations.map(s=>[s.id,stationPoint(s)]));
  return trackSegments(service,id=>positions.get(id),editing);
}
function attachment(service,stop,point) {
  const positions=new Map(data.transit.stations.map(s=>[s.id,stationPoint(s)]));
  return stationSnap(service,stop,id=>positions.get(id),point,Math.min(5,10/view.s));
}
function splitAtStation(service,stop) {
  const positions=new Map(data.transit.stations.map(s=>[s.id,stationPoint(s)]));
  return trackSplit(service,stop,id=>positions.get(id));
}
function selectedTrack() {
  if (!railSelection || railSelection.index<0 || !railLine()) return;
  return railPieces(railLine()).find(t=>t.index===railSelection.index);
}
function pickTrack(p,direct=false) {
  if (!$("showRail").checked || plan()) return false;
  let best;
  for (const service of data.transit.lines) {
    for (const track of railPieces(service,!$("railEditor").hidden)) {
      const hit=closestEdge(track.points,p);
      if (!hit || hit.distance*view.s>8) continue;
      if (!best || hit.distance<best.distance || hit.distance===best.distance && service.code===railSelection?.code)
        best={...track,distance:hit.distance};
    }
  }
  if (!best) return false;
  const code=best.line.code;
  const index=direct || railSelection?.code===code ? best.index : -1;
  if (!viewing && $("railEditor").hidden) openRail();
  railCode=code;
  stopIndex=index<0?0:index;
  railSelection={code,index};
  select("");
  return true;
}
function drawTracks(stops) {
  const editing=!$("railEditor").hidden;
  const tracks=data.transit.lines.flatMap(service=>trackSegments(service,id=>stops.get(id),editing));
  const active=t=>t.line.code===railSelection?.code && (railSelection.index<0 || t.index===railSelection.index);
  tracks.sort((a,b)=>Number(active(a))-Number(active(b)));
  ctx.lineCap="round";
  ctx.lineJoin="round";
  for (const track of tracks) {
    const highlight=active(track);
    line(track.points,false);
    ctx.setLineDash([]);
    if (highlight) {
      ctx.strokeStyle="#fff";
      ctx.lineWidth=9;
      ctx.stroke();
    }
    ctx.strokeStyle=track.line.color;
    ctx.lineWidth=highlight?5:3;
    if (!highlight) ctx.setLineDash([7,4]);
    ctx.stroke();
    if (highlight && editing && railSelection.index>=0) {
      for (const p of track.to.via || []) dot(p,6,"#56e4ff");
    }
  }
}
function stationPoint(station) {
  const entrance=data.addresses.find(a=>stationId(a)===station.id && Number.isFinite(a.x));
  return station.world || (entrance && [entrance.x+.5,entrance.z+.5]) ||
    station.doors?.find(door=>door.id===station.mainDoor)?.point;
}
function railChange(edit) {
  checkpoint();
  edit();
  refresh();
}
function openRail() {
  if (plan() || drawing || imageOptions) return message("Switch to Map draft and finish drawing first.");
  setMode(false);
  if (drawing || plan()) return message("Finish the current edit before editing transit.");
  $("railEditor").hidden=false;
  $("showRail").checked=true;
  $("editRail").setAttribute("aria-expanded","true");
  select("");
}
$("editRail").onclick=()=> {
  if ($("railEditor").hidden) openRail();
  else closeRail();
};
function closeRail() {
  railSelection=null;
  railAction="";
  $("railEditor").hidden=true;
  $("editRail").setAttribute("aria-expanded","false");
  tools();
  paint();
}
function renderRailEditor() {
  const panel=$("railEditor");
  if (panel.hidden) return;
  if (viewing || plan()) return closeRail();
  const expanded=[...panel.querySelectorAll("details[open]")].map(d=>d.id);
  const {lines,stations}=data.transit;
  const line=railLine() || lines[0];
  railCode=line?.code || "";
  stopIndex=Math.max(0,Math.min(stopIndex,(line?.stops.length || 1)-1));
  const stop=railStop();
  const station=stations.find(s=>s.id===stop?.st);
  const shared=station && stationPoint(station);
  const point=stop?.entrance || shared;
  const doors=station?.doors || [];
  const door=doors.find(d=>d.id===railDoorId) || doors.find(d=>d.id===(stop?.door || station?.mainDoor)) || doors[0];
  const linkedAddress=door?.address && data.addresses.find(a=>a.id===door.address);
  const doorOptions=doors.map(d=>[d.id,d.name+(d.id===station.mainDoor?" · Main":"")]);
  const stationLines=station?lines.filter(l=>l.stops.some(s=>s.st===station.id)):[];
  const preferredDoors=doorOptions.filter(([id],i)=>id===stop?.door || exitServesLine(doors[i],line.code));
  const repair=stop && splitAtStation(line,stop);
  const coords=p=>p?"X "+p[0]+" · Z "+p[1]:"Not placed";
  const names=new Map(stations.map(s=>[s.id,s.en]));
  panel.innerHTML=`<div class="spread"><h2>Transit</h2><button id="railDone">Done</button></div>
    <div class="row"><select id="railLine" aria-label="Transit line">${options(lines.map(l=>[l.code,l.code+" · "+l.name]),railCode)}</select><button id="newLine">+ Line</button></div>`;
  const updateLine=previewPicker($("railLine"),"Transit line",code=>({color:lines.find(l=>l.code===code)?.color,width:3}));
  $("railDone").onclick=closeRail;
  $("newLine").onclick=async()=>{
    const code=(await ui.prompt("Use 1–4 letters or digits.",{title:"New line code",required:true}))?.trim().toUpperCase();
    if (!code) return;
    if (!/^[A-Z0-9]{1,4}$/.test(code) || lines.some(l=>l.code===code)) return message("Choose a valid, unused code.");
    railChange(()=>{
      railCode=code;
      railSelection=null;
      lines.push({code,name:code+" Line",color:"#345daa",kind:"fmrt",stops:[],level:"ground"});
    });
  };
  if (!line) return;
  const pieces=railPieces(line);
  const track=selectedTrack();
  const segmentChoices=pieces.map(t=>[t.index,names.get(t.from.st)+" → "+names.get(t.to.st)]);
  panel.insertAdjacentHTML("beforeend",`
    <label>Track segment<select id="railSegment">${options([[-1,"Entire line"],...segmentChoices],track?.index ?? -1)}</select></label>
    ${track?`<details><summary>Track actions</summary><div class="row"><button id="bendTrack">Add point</button><button id="straighten">Straighten</button>
    <button id="removeBend" ${track.to.via?.length?"":"disabled"}>Remove point</button></div>
    <p class="muted">Drag blue points to adjust the track. ${track.to.via?.length || 0} bend${track.to.via?.length===1?"":"s"}</p></details>`:
    '<p class="muted">Click a line, then click between stations to edit that stretch.</p>'}
    <details id="lineSettings"><summary>Line settings</summary>
    <label>Line name<input id="lineName" value="${esc(line.name)}"></label>
    <div class="grid"><label>Network<select id="railKind">${options([["fmrt","FMRT"],["intercity","Intercity"]],line.kind)}</select></label>
    <label>Color<input id="railColor" type="color" value="${esc(line.color)}"></label></div></details>
    <label>Stop order<select id="railStop">${options(line.stops.map((s,i)=>[i,s.n+" · "+names.get(s.st)]),stopIndex)}</select></label>
    ${station?`<div class="row"><button id="earlier" ${!stopIndex?"disabled":""}>↑ Earlier</button><button id="later" ${stopIndex===line.stops.length-1?"disabled":""}>↓ Later</button><button id="dropStop">Remove stop</button></div>
      <div class="grid"><label>Number<input id="stopNumber" value="${esc(stop.n)}"></label>
      <label>Service<select id="stopStatus">${options([["open","Open"],["planned","Planned"],["construction","Construction"],["closed","Closed"]],stop.status)}</select></label>
      <label>Station name<textarea class="long-text" rows="1" id="stationName">${esc(station.en)}</textarea></label>
      <label>Thai name<textarea class="long-text" rows="1" id="stationThai">${esc(station.th)}</textarea></label></div>
      ${station.doors ? `<details class="rail-location" id="stationDoors" open>
        <summary>Station entrances</summary>
        <label>Preferred entrance for ${esc(line.code)}<select id="stopDoor">${options([["","Choose entrance…"],...preferredDoors],stop.door || "")}</select></label>
        <small>${coords(point)}</small>
        <div class="row"><button id="locateStop" ${point?"":"disabled"}>Locate</button><button id="addDoor">Add entrance</button></div>
        ${door?`<label>Manage entrance<select id="manageDoor">${options(doorOptions,door.id)}</select></label>
        <label>Name<input id="doorName" value="${esc(door.name)}"></label>
        <fieldset class="exit-line-picker" id="exitLines"><legend>Lines served</legend>
          ${stationLines.map(l=>`<label><input type="checkbox" value="${esc(l.code)}" ${exitServesLine(door,l.code)?"checked":""}> ${esc(l.code+" · "+l.name)}</label>`).join("")}
          ${door.lineCodes?'<button type="button" id="resetExitLines">Use all station lines</button>':'<small>Applies to all station lines until customized.</small>'}
        </fieldset>
        <small>${coords(door.point)}</small>
        <div class="row"><button id="locateDoor">Locate</button>${linkedAddress?"":'<button id="moveDoor">Move on map</button>'}
        <button id="mainDoor" ${station.mainDoor===door.id?"disabled":""}>Set as main</button></div>
        ${linkedAddress?`<small>Linked address · ${esc(title(linkedAddress))}</small>
          <div class="row"><button id="editDoorAddress">Edit address</button><button id="unlinkDoorAddress">Unlink address</button></div>`
          :'<button id="linkDoorAddress">Use existing address</button>'}
        ${doors.length>1?`<label>Merge selected entrance into<select id="mergeTarget">${options([["","Choose entrance to keep…"],...doorOptions.filter(([id])=>id!==door.id)],"")}</select></label>
        <button id="mergeDoor" disabled>Merge entrances</button>`:""}`:""}
      </details>` : `<div class="rail-location">
        <strong>Entrance · ${esc(line.code)}</strong>
        <small>${coords(point)} · ${stop.entrance?"This line only":"Shared"}</small>
        <div class="row"><button id="locateStop" ${point?"":"disabled"}>Locate</button><button id="lineEntrance">Place for ${esc(line.code)}</button></div>
        ${stop.entrance?'<button id="resetEntrance">Use shared entrance</button>':""}
        <small>Shared entrance · ${coords(shared)}</small>
        <button id="placeStop">${shared?"Move":"Place"} shared entrance</button>
        <button id="enableDoors">Manage reusable entrances</button>
      </div>`}
      <div class="rail-location">
        <strong>Track · ${esc(line.code)}</strong>
        <button id="snapStation">Place station on line</button>
        ${stop.pendingTrack?'<small>No connected track. Only open stops require a connection.</small><button id="connectTrack">Connect track</button>':""}
        ${repair?'<button id="repairTrack" title="Divide the existing bends between the incoming and outgoing tracks at this stop">Split track at this stop</button>':""}
        <small>${stop.track?coords(stop.track):stop.pendingTrack?"Awaiting track":"Follows entrance until placed"}</small>
        <div class="row"><button id="placeTrack">${stop.track?"Move":"Place"} track point</button>
        ${stop.track?'<button id="locateTrack">Locate</button><button id="resetTrack">Follow entrance</button>':""}</div>
      </div>
      `:""}
    <details id="stationSettings" ${line.stops.length?"":"open"}><summary>Add stations</summary>
    <label>Insert after selected stop<select id="insertStation">${options(stations.map(s=>[s.id,s.en]),"")}</select></label>
    <div class="row"><button id="addStop">Add stop</button><button id="newStation">+ New station</button></div></details>
    <small>Use Save changes to stage the network and map together.</small>`);
  for (const id of expanded) if ($(id)) $(id).open=true;
  function bind(id,object,key) {
    const control=$(id);
    let recorded=false;
    control.oninput=()=>{
      if (!recorded) checkpoint();
      recorded=true;
      object[key]=control.value;
      paint();
    };
    control.onblur=()=>{recorded=false;};
    control.onchange=()=>{
      $("railLine").selectedOptions[0].textContent=line.code+" · "+line.name;
      updateLine();
      line.stops.forEach((s,i)=>$("railStop").options[i].textContent=s.n+" · "+stations.find(v=>v.id===s.st).en);
      $("railStop").updatePreview();
    };
  }
  bind("lineName",line,"name");
  bind("railKind",line,"kind");
  bind("railColor",line,"color");
  $("railLine").onchange=e=>{
    railCode=e.target.value;
    railSelection={code:railCode,index:-1};
    stopIndex=0;
    railAction="";
    const ids=new Set(railLine().stops.map(s=>s.st));
    const points=stations.filter(s=>ids.has(s.id)).map(stationPoint).filter(Boolean);
    for (const stop of railLine().stops) points.push(...[stop.entrance,stop.track].filter(Boolean));
    if (points.length) fit(points);
    refresh();
  };
  function chooseTrack(index) {
    railSelection={code:railCode,index};
    if (index>=0) stopIndex=index;
    railAction="";
    refresh();
  }
  previewPicker($("railSegment"),"Track segment",()=>({color:line.color,width:3}));
  previewPicker($("railStop"),"Stop order",()=>"●");
  $("railSegment").onchange=e=>chooseTrack(Number(e.target.value));
  $("railStop").onchange=e=>{
    stopIndex=Number(e.target.value);
    chooseTrack(pieces.some(t=>t.index===stopIndex)?stopIndex:-1);
  };
  function insert(id,created) {
    if (line.stops.some(s=>s.st===id)) return message("This station already serves the line.");
    railChange(()=>{
      railSelection=null;
      if (created) stations.push(created);
      stopIndex=stop?stopIndex+1:0;
      let n=1;
      while(line.stops.some(s=>Number(s.n)===n)) n++;
      const added={st:id,n:String(n).padStart(2,"0"),status:"planned",pendingTrack:true};
      line.stops.splice(stopIndex,0,added);
      const selectedStation=stations.find(s=>s.id===id);
      const main=selectedStation.doors?.find(d=>d.id===selectedStation.mainDoor);
      if (main) assignEntrance(added,main);
      const location=main?.point || stationPoint(selectedStation);
      const snapped=location && attachment(line,added,location);
      if (snapped) {
        delete added.pendingTrack;
        added.track=snapped;
        splitAtStation(line,added)?.apply();
      }
      railAction=created?"station":"";
    });
  }
  $("addStop").onclick=()=>{if ($("insertStation").value) insert($("insertStation").value);};
  $("newStation").onclick=async()=>{
    const en=(await ui.prompt("The new stop starts as planned.",{title:"Station name",required:true}))?.trim();
    if (!en) return;
    const id=uid();
    insert(id,{id,en,th:""});
  };
  if (!station) return;
  bind("stationName",station,"en");
  bind("stationThai",station,"th");
  bind("stopNumber",stop,"n");
  bind("stopStatus",stop,"status");
  $("locateStop").onclick=()=>fit([point]);
  if ($("enableDoors")) $("enableDoors").onclick=()=>railChange(()=>{
    reuseEntrances(station,stationStops(lines,station),shared,uid);
  });
  if (station.doors) {
    $("stopDoor").onchange=e=>{
      const chosen=doors.find(d=>d.id===e.target.value);
      if (!chosen) return refresh();
      railChange(()=>{ assignEntrance(stop,chosen,point); railDoorId=chosen.id; });
    };
    $("addDoor").onclick=()=>{railAction="addDoor";tools();};
    if (door) {
      $("manageDoor").onchange=e=>{railDoorId=e.target.value;refresh();};
      bind("doorName",door,"name");
      $("exitLines").onchange=e=>{
        const code=e.target.value;
        const checked=e.target.checked;
        railChange(()=>{
          door.lineCodes=stationLines.filter(l=>l.code===code?checked:exitServesLine(door,l.code)).map(l=>l.code);
        });
        $("exitLines").querySelector(`input[value="${CSS.escape(code)}"]`)?.focus({preventScroll:true});
      };
      if ($("resetExitLines")) $("resetExitLines").onclick=()=>railChange(()=>{delete door.lineCodes;});
      $("locateDoor").onclick=()=>fit([door.point]);
      if ($("moveDoor")) $("moveDoor").onclick=()=>{railDoorId=door.id;railAction="moveDoor";tools();};
      if ($("linkDoorAddress")) $("linkDoorAddress").onclick=()=>{
        railDoorId=door.id;
        railAction="linkDoorAddress";
        tools();
        paint();
      };
      if (linkedAddress) {
        $("editDoorAddress").onclick=()=>{closeRail();select(linkedAddress.id);};
        $("unlinkDoorAddress").onclick=()=>railChange(()=>{delete door.address;});
      }
      $("mainDoor").onclick=()=>railChange(()=>{station.mainDoor=door.id;});
      if ($("mergeTarget")) {
        $("mergeTarget").onchange=e=>{$("mergeDoor").disabled=!e.target.value;};
        $("mergeDoor").onclick=async()=>{
          const target=doors.find(d=>d.id===$("mergeTarget").value);
          if (door.address && target?.address && door.address!==target.address)
            return message("Unlink one address before merging these entrances.");
          if (!target || !await ui.confirm("Move all stops using “"+door.name+"” to “"+target.name+"” and remove the merged entrance?",{title:"Merge station entrances",ok:"Merge entrances"})) return;
          railChange(()=>{
            mergeEntrances(station,stationStops(lines,station),door,target);
            railDoorId=target.id;
          });
        };
      }
    }
  }
  if (repair) $("repairTrack").onclick=()=>railChange(()=>{
    repair.apply();
    railAction="";
    railSelection={code:line.code,index:stopIndex};
  });
  if (stop.pendingTrack) $("connectTrack").onclick=()=>{
    if (!point && !stop.track) return message("Place the station first.");
    const other=line.stops.find(s=>s!==stop && (s.track || s.entrance || stationPoint(stations.find(st=>st.id===s.st))));
    if (!other) return message("Place another stop on this line first.");
    railChange(()=>{
      delete stop.pendingTrack;
      if (!railPieces(line).length) delete other.pendingTrack;
      splitAtStation(line,stop)?.apply();
      railAction="";
    });
  };
  for (const [id,action] of [["snapStation","snap"],["placeStop","station"],["lineEntrance","entrance"],["placeTrack","track"]]) {
    if ($(id)) $(id).onclick=()=>{railAction=action;tools();};
  }
  if ($("resetEntrance")) $("resetEntrance").onclick=()=>railChange(()=>{delete stop.entrance;railAction="";});
  if (stop.track) {
    $("locateTrack").onclick=()=>fit([stop.track]);
    $("resetTrack").onclick=()=>railChange(()=>{delete stop.track;railAction="";});
  }
  if (track) {
    $("removeBend").onclick=()=>{railAction="remove";tools();};
    $("bendTrack").onclick=()=>{railAction="bend";tools();};
    $("straighten").onclick=()=>railChange(()=>{delete track.to.via;railAction="";});
  }
  function reorder(offset) {
    railChange(()=>{
      railAction="";
      railSelection=null;
      const first=Math.min(stopIndex,stopIndex+offset);
      line.stops.splice(stopIndex,1);
      if (offset) {
        stopIndex+=offset;
        line.stops.splice(stopIndex,0,stop);
      }
      for (const s of line.stops.slice(first,first+(offset?3:1))) delete s.via;
    });
  }
  $("earlier").onclick=()=>reorder(-1);
  $("later").onclick=()=>reorder(1);
  $("dropStop").onclick=async()=>{
    if (await ui.confirm("The station stays in the station directory.",{title:"Remove "+station.en+" from "+line.code+"?",ok:"Remove"})) reorder(0);
  };
}
function drawTransit(all) {
  const stops=new Map();
  for (const a of all) {
    const id=stationId(a);
    if (id && Number.isFinite(a.x) && !stops.has(id)) stops.set(id,[a.x+.5,a.z+.5]);
  }
  for (const station of data.transit.stations) if (station.world) stops.set(station.id,station.world);
  for (const station of data.transit.stations) if (!stops.has(station.id)) {
    const point=stationPoint(station);
    if (point) stops.set(station.id,point);
  }
  ctx.save();
  drawTracks(stops);
  ctx.setLineDash([]);
  const editing=!$("railEditor").hidden;
  const groups=stationLocations(data.transit.lines,id=>stops.get(id),editing);
  const visibleStations=new Set(groups.map(g=>g.id));
  for (const station of data.transit.stations) if (visibleStations.has(station.id)) {
    for (const door of station.doors || []) if (door.address) {
      if (!groups.some(g=>g.id===station.id && g.point.join()===door.point.join()))
        dot(door.point,6,"white");
    }
  }
  for (const {id,point:p,lines,tracks} of groups) {
    const station=data.transit.stations.find(s=>s.id===id);
    if (!station) continue;
    const selected=editing && railStop()?.st===id && lines.includes(railLine());
    if (editing) for (const track of tracks) {
      ctx.setLineDash([2,4]);
      ctx.lineWidth=2;
      ctx.strokeStyle="#31435d";
      line([p,track.point],false);
      ctx.stroke();
      ctx.setLineDash([]);
      dot(track.point,selected && track.line===railLine()?7:4,track.line.color);
    }
    const pending=lines.some(l=>l.stops.some(s=>s.st===id && s.status==="open" && s.pendingTrack));
    dot(p,selected?9:6,pending?"#ff8369":"white");
    if (view.s>.4) {
      const text=station.en+" · "+lines.map(l=>l.code).join(" ");
      ctx.font="bold 12px system-ui";ctx.lineWidth=3;
      ctx.strokeStyle="white";ctx.fillStyle="#102441";
      ctx.strokeText(text,X(p[0])+11,Z(p[1]));
      ctx.fillText(text,X(p[0])+11,Z(p[1]));
    }
  }
  ctx.restore();
}
$("showRail").onchange=()=>{
  if (!$("showRail").checked) closeRail();
  else paint();
};
$("basemap").onchange=paint;
dimRoads.onchange=()=>{
  try { localStorage.setItem(dimRoadsKey,String(dimRoads.checked)); } catch {}
  paint();
};
let borderFeatures=[],borderPairs=[],districtSpans=[];
function paintBorderNames(style) {
  if (style==="imagery" || imageOptions) return;
  // Shared boundaries need both neighbors, including ones outside the viewport.
  const visibleBorders=scene.borders.filter(f=>visible(f) && !f.removed);
  if (visibleBorders.length!==borderFeatures.length || visibleBorders.some((f,i)=>f!==borderFeatures[i])) {
    borderFeatures=visibleBorders;
    borderPairs=sharedBoundaries(visibleBorders);
    districtSpans=districtBorderSpans(visibleBorders.filter(f=>f.type==="district" && !proposed(f)));
  }
  ctx.save();
  const district=boundaryStyle("district",style);
  ctx.beginPath();
  for (const [[x,z],[u,v]] of districtSpans) {
    ctx.moveTo(X(x),Z(z));
    ctx.lineTo(X(u),Z(v));
  }
  ctx.strokeStyle=district.color;
  ctx.lineWidth=district.width;
  ctx.setLineDash(district.dash);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  ctx.lineJoin="round";
  ctx.lineWidth=3;
  ctx.fillStyle=style==="map"?"#263044":"#fff";
  ctx.strokeStyle=style==="map"?"#fafaf5":"#263044";
  for (const f of visibleBorders) if (f.international && f.name && view.s>=scales.city) {
    const shape=shapeOf(f);
    shape.zoneAnchors ??=areaLabelAnchors(f.points);
    ctx.font="650 13px system-ui";
    const half=(ctx.measureText(f.name).width/2+3)/view.s;
    const anchor=shape.zoneAnchors.find(a=>areaLabelFits(f.points,a,half,10/view.s));
    if (!anchor) continue;
    const [x,z]=anchor.point;
    ctx.strokeText(f.name,X(x),Z(z));
    ctx.fillText(f.name,X(x),Z(z));
  }
  for (const {x,y,angle,font,names,offset:[dx,dy]} of boundaryLabels(borderPairs,([x,z])=>[X(x),Z(z)],width(),height())) {
    ctx.font=`650 ${font}px system-ui`;
    names.forEach((name,i)=>{
      const side=i?-1:1;
      ctx.save();
      ctx.translate(x+side*dx,y+side*dy);
      ctx.rotate(angle);
      ctx.strokeText(name,0,0);
      ctx.fillText(name,0,0);
      ctx.restore();
    });
  }
  ctx.restore();
}
let frame,baseDirty=true,previewPoint,tileView,highlights;
function paint() {
  baseDirty=true;
  previewPoint=null;
  $("read").textContent=`X ${Math.floor(view.cx)} · Z ${Math.floor(view.cz)}`;
  frame ??= requestAnimationFrame(renderFrame);
}
function previewAt(p) {
  previewPoint=p;
  frame ??= requestAnimationFrame(renderFrame);
}
function renderFrame() {
  frame=null;
  const start=performance.now();
  frameWidth=viewer.clientWidth;
  frameHeight=viewer.clientHeight;
  try {
    const ratio=window.devicePixelRatio;
    for (const layer of [canvas,overlay]) {
      const w=Math.floor(frameWidth*ratio),h=Math.floor(frameHeight*ratio);
      if (layer.width===w && layer.height===h) continue;
      layer.width=w;
      layer.height=h;
      layer.getContext("2d").scale(ratio,ratio);
      baseDirty=true;
    }
    if (!scene) indexScene();
    if (baseDirty) {
      highlights=paintMap();
      baseDirty=false;
    }
    ctx=foreground;
    ctx.clearRect(0,0,width(),height());
    paintOverlay(highlights);
    performance.clearMeasures("land:frame");
    performance.measure("land:frame",{start});
    if (!performance.getEntriesByName("land:first-map").length) performance.mark("land:first-map");
  } finally {
    ctx=background;
    frameWidth=frameHeight=undefined;
  }
}
function paintMap() {
  const style=$("basemap").value;
  $("tiles").hidden=!imageOptions && (!active.has("terrain") || style==="map");
  viewer.style.background=style==="map"?"#eef0e9":"#122744";
  if (tiles && !$("tiles").hidden) {
    const key=[view.cx,view.cz,view.s,width(),height()].join("/");
    if (tileView!==key) tiles(width(),height());
    tileView=key;
  }
  if (imageOptions) {
    const {x0,z0,bw,bh}=imageOptions;
    $("photo").style.cssText=`left:${X(x0)}px;top:${Z(z0)}px;width:${bw*view.s}px;height:${bh*view.s}px;image-rendering:pixelated`;
  }
  ctx.clearRect(0,0,width(),height());
  if (active.has("grid") && (fullDetail() || detailMode==="auto" && view.s>=scales.block)) {
    const step=view.s>=scales.block?1:16*Math.max(1,2**Math.ceil(Math.log2(24/(16*view.s))));
    ctx.strokeStyle="#a3cfee55";
    ctx.lineWidth=1;
    ctx.beginPath();
    for (let x=Math.ceil(worldX(0)/step)*step;x<worldX(width());x+=step) {
      ctx.moveTo(X(x),0); ctx.lineTo(X(x),height());
    }
    for (let z=Math.ceil(worldZ(0)/step)*step;z<worldZ(height());z+=step) {
      ctx.moveTo(0,Z(z)); ctx.lineTo(width(),Z(z));
    }
    ctx.stroke();
  }
  const all=items();
  const pickingAddress=railAction==="linkDoorAddress";
  const railVisible=$("showRail").checked;
  const visibleStations=railVisible && railAction!=="linkDoorAddress" && !plan() && !imageOptions
    ? new Set(data.transit.lines.flatMap(l=>l.stops.filter(s=>s.status==="open" || !$("railEditor").hidden).map(s=>s.st)))
    : new Set();
  const linkedPins=new Set(data.transit.stations.filter(s=>visibleStations.has(s.id))
    .flatMap(s=>(s.doors || []).map(d=>d.address).filter(Boolean)));
  const dx=(width()/2+24)/view.s,dz=(height()/2+24)/view.s;
  const order=f=>f.type==="water"?0:f.type==="river"?1:2;
  const features=scene.query({left:view.cx-dx,right:view.cx+dx,top:view.cz-dz,bottom:view.cz+dz})
    .filter(visible).sort((a,b)=>order(a)-order(b));
  const selectedFeature=current();
  const focus=selectedFeature && visible(selectedFeature) ? selectedFeature : null;
  const linked=focus?.plot && features.find(f=>f.id===focus.plot);
  paintWater(features.filter(f=>f.type==="water" && (style!=="imagery" || proposed(f) || f===focus)),style);
  for (const f of features) {
    if (f.type==="water" || f===focus || f===linked || (linkedPins.has(f.id) && !proposed(f)) ||
        style==="imagery" && !proposed(f) && !(pickingAddress && kind(f)==="address")) continue;
    paintFeature(f);
  }
  if (railVisible) drawTransit(all);
  paintBorderNames(style);
  return {focus,linked,features,style};
}
// Reveal minor roads only near the edit. Keep already connected roads on
// the overlay until the drawing ends, without repainting the base map.
function previewRoads() {
  if (fullDetail() || streetDetail() || !active.has("road")) return;
  const nearby=new Set();
  for (const id of drawing?.links || []) {
    if (typeof id==="string") nearby.add(byId(id));
  }
  const point=previewPoint || drawing?.points.at(-1);
  if (point) {
    const radius=Math.min(64,40/view.s);
    for (const road of around(point,radius)) {
      if (road.type==="road" && !road.removed && layerEnabled(road) && !visible(road) &&
          closestEdge(road.points,point)?.distance<=radius)
        nearby.add(road);
    }
  }
  for (const r of nearby) {
    if (r && !r.removed && layerEnabled(r) && !visible(r)) paintFeature(r);
  }
}
function paintOverlay({focus,linked,features,style}) {
  const editingRoad=drawing?.type==="road" || drag?.vertex?.f?.type==="road";
  if (editingRoad && style!=="imagery") previewRoads();
  if (linked) paintFeature(linked,true);
  if (focus) paintFeature(focus);
  const showNodes=fullDetail() ? view.s>=2 : streetDetail();
  if (!viewing && !imageOptions && style!=="imagery" && (showNodes || editingRoad || focus?.type==="road")) {
    for (const road of features) if (road.type==="road" && !road.removed) {
      for (const [i,v] of road.points.entries()) {
        const joined=road.junctions?.[i];
        if (joined || showNodes || road===focus) dot(v,joined || road===focus?5:3,joined?"#31e6aa":"white");
      }
    }
  }
  let snap;
  if (previewPoint && drag?.vertex) {
    dot(previewPoint,7,"#56ccff");
    if (drag.vertex.f?.type==="road") {
      tools();
      snap=snapTarget(previewPoint,drag.vertex.f,drag.vertex.index);
    }
  } else if (previewPoint && drawing) {
    snap=drawing.links && snapTarget(previewPoint);
    cursor=snap?snap.point:snapped(previewPoint,drawing.type);
    if (drawing.links) tools();
  }
  if (drawing) {
    const points=drawing.extend?drawing.points.slice(drawing.fixed-1):drawing.points;
    let preview=points;
    if (cursor && points.length) {
      preview=drawing.rect?rectangle(points[0],cursor):[...points,cursor];
      if (drawing.circle) {
        preview=roundaboutPoints(points[0],cursor);
        const radius=Math.round(Math.hypot(cursor[0]-points[0][0],cursor[1]-points[0][1]));
        $("hint").textContent="Roundabout radius · "+radius+" blocks · Click to finish";
      }
    }
    line(preview,drawing.rect);
    if (drawing.type==="river") {
      ctx.save();ctx.lineCap=ctx.lineJoin="round";ctx.strokeStyle=colors.river;
      ctx.lineWidth=Math.max(3,(drawing.width || 8)*view.s);ctx.stroke();ctx.restore();
    }
    ctx.lineWidth=3;
    ctx.strokeStyle="#fff";
    ctx.stroke();
    for (const p of points) dot(p,5,"#56ccff");
  }
  previewSnap(snap);
}
new ResizeObserver(()=>{
  const ratio=window.devicePixelRatio;
  if (canvas.width!==Math.floor(width()*ratio) || canvas.height!==Math.floor(height()*ratio)) paint();
}).observe(viewer);

function findAt(p) {
  const tolerance=7/view.s;
  const sorted=around(p,tolerance).filter(visible).reverse();
  for (const f of sorted) {
    if (f.type==="water") continue;
    if (f.type==="river") {
      if (closestEdge(f.points,p)?.distance<=Math.max(tolerance,f.width/2)) return f;
      continue;
    }
    if (f.type==="road") {
      if (shapeOf(f).pieces.some(piece=>nearSurface(p,piece.points,tolerance))) return f;
      continue;
    }
    for (const r of rings(f)) {
      if (r.length===1 && distanceTo(p,r[0],r[0])<tolerance) return f;
      if (edges(r).some(([a,b])=>distanceTo(p,a,b)<=tolerance)) return f;
    }
  }
  const inside=sorted.filter(f=>f.type!=="water" && polygons.includes(f.type) && rings(f).some(r=>locationIn(p,r)>=0))
    .sort((a,b)=>area(a.points)-area(b.points))[0];
  ctx.save();
  ctx.resetTransform();
  ctx.lineWidth=2*tolerance;
  const coast=sorted.find(f=>f.type==="water" && ctx.isPointInStroke(waterPath(f),...p));
  const water=coast || sorted.find(f=>f.type==="water" && ctx.isPointInPath(waterPath(f),...p,"evenodd"));
  ctx.restore();
  return coast || (water && (!inside || borders.includes(inside.type)) ? water : inside);
}
function snapTarget(p,source,index) {
  if (!$("snapRoads").checked || !active.has("road") || $("basemap").value==="imagery") return;
  const radius=Math.min(3,10/view.s);
  // previewRoads reveals these candidates even in Overview.
  const roads=around(p,radius).filter(r=>r.type==="road" && layerEnabled(r) && r.id!==drawing?.extend);
  const other=roadSnap(roads,p,radius,source,index);
  const road=source || {type:"road",name:"this road",points:drawing.points,segments:drawing.originalSegments};
  const self=selfTarget(road,index ?? road.points.length,p,radius);
  return self && (!other || self.distance<other.distance)?self:other;
}
function selfTarget(road,index,p,radius) {
  const n=road.points.length;
  if (n<3 || road.junctions?.[index] || index<n && (index===0 || index===n-1) &&
      onEdge(road.points[0],road.points[n-1],road.points[n-1])) return;
  const hit=roadSnap([road],p,radius,road,index,true);
  if (hit) return {...hit,self:true};
}
function previewSnap(target) {
  if (!target) return;
  dot(target.point,8,"#31e6aa");
  $("hint").textContent="Connect to "+title(target.road)+(target.node?" · Existing node":" · New junction");
}
function snapped(p,type,skip) {
  const point=p.map(Math.round);
  if (!$("snap").checked || !borders.includes(type)) return point;
  let best=8/view.s, target=point;
  for (const f of around(p,best)) {
    if (f.type!==type || !visible(f)) continue;
    for (const r of rings(f)) for (const v of r) {
      if (skip && v[0]===skip[0] && v[1]===skip[1]) continue;
      const dist=distanceTo(p,v,v);
      if (dist<best) { target=v; best=dist; }
    }
  }
  return [...target];
}
function detectDistrict(feature) {
  const all=items();
  const city=districtFor(feature,all,data.cities);
  // A single moved entrance must not silently reassign a whole building.
  if (feature.plot && all.some(a=>a.plot===feature.plot && a.id!==feature.id)) return;
  const before={...feature};
  feature.city=city;
  if (feature.plot && city) {
    const group=all.filter(x=>x.id===feature.plot || x.id===feature.id);
    syncPlots(group,[feature],[before],editable);
  }
}
function moveVertex(f,ring,index,p) {
  const old=rings(f)[ring][index];
  if (kind(f)==="address") {
    const target=editable(f);
    [target.x,target.z]=p.map(Math.floor);
    detectDistrict(target);
    return;
  }
  const snap=f.type==="road" && snapTarget(p,f,index);
  if (snap?.self) {
    const joined=connectSelf(f,index,snap);
    if (!joined) return message("Choose a nonadjacent segment to connect this road.");
    Object.assign(editable(f),joined);
    return;
  }
  if (snap) {
    const joined=connectNode(f,index,snap);
    if (!joined) return message("Cannot connect here without collapsing a road segment.");
    Object.assign(editable(f),joined[0]);
    Object.assign(editable(snap.road),joined[1]);
    return;
  }
  const point=snapped(p,f.type,old);
  if (f.type==="road" && !f.junctions?.[index] && (index===0 || index===f.points.length-1) &&
      f.points[0].every((n,k)=>n===f.points.at(-1)[k])) {
    const target=editable(f);
    target.points[0]=point;
    target.points[target.points.length-1]=[...point];
    return;
  }
  const junction=f.junctions?.[index];
  if (junction) {
    for (const road of items().filter(x=>x.type==="road" && x.junctions?.includes(junction))) {
      const target=editable(road);
      target.junctions.forEach((id,i)=>{if (id===junction) target.points[i]=[...point];});
    }
    return;
  }
  const affected=[f];
  if (borders.includes(f.type) && $("snap").checked) {
    for (const other of items()) {
      if (other===f || other.type!==f.type) continue;
      if (rings(other).some(r=>edges(r).some(([a,b])=>onEdge(old,a,b)))) affected.push(other);
    }
  }
  for (const item of affected) {
    const copy=editable(item);
    if (item===f) rings(copy)[ring][index]=point;
    else for (const r of rings(copy)) {
      const i=r.findIndex(v=>onEdge(v,old,old));
      if (i>=0) r[i]=[...point];
      else {
        const edge=edges(r).findIndex(([a,b])=>onEdge(old,a,b));
        if (edge>=0) r.splice(edge+1,0,[...point]);
      }
    }
  }
}
function pointAt(e) {
  const box=viewer.getBoundingClientRect();
  return [worldX(e.clientX-box.left),worldZ(e.clientY-box.top)];
}
viewer.onpointerdown=e=>{
  if (e.target.closest("button") || drag || e.button!==0) return;
  viewer.setPointerCapture(e.pointerId);
  const p=pointAt(e),focus=current();
  drag={x:e.clientX,y:e.clientY,cx:view.cx,cz:view.cz,id:e.pointerId};
  if (viewing || drawing || railAction || imageOptions) return;
  const track=selectedTrack();
  if (track && !$("railEditor").hidden) {
    const index=(track.to.via || []).findIndex(v=>distanceTo(p,v,v)*view.s<10);
    if (index>=0) {
      drag.vertex={track,index};
      return;
    }
  }
  if (!focus) return;
  const lot=focus.plot && byId(focus.plot);
  for (const f of [lot,focus]) {
    if (!f || !visible(f)) continue;
    rings(f).forEach((r,ring)=>{
      const index=r.findIndex(v=>distanceTo(p,v,v)*view.s<9);
      if (index>=0) drag.vertex={f,ring,index};
    });
  }
};
viewer.onpointermove=e=>{
  const p=pointAt(e);
  if (drag && drag.id===e.pointerId) {
    const dx=e.clientX-drag.x,dz=e.clientY-drag.y;
    if (Math.hypot(dx,dz)>4) drag.moved=true;
    if (drag.moved && !drag.vertex) {
      view.cx=drag.cx-dx/view.s;
      view.cz=drag.cz-dz/view.s;
      paint();
    } else if (drag.moved) previewAt(p);
  } else if (drawing) previewAt(p);
  $("read").textContent=`X ${Math.floor(p[0])} · Z ${Math.floor(p[1])}`;
};
viewer.onpointercancel=()=>{drag=null;paint();};
viewer.onpointerup=e=>{
  if (!drag || drag.id!==e.pointerId) return;
  const {moved,vertex}=drag,p=pointAt(e);
  drag=null;
  if (imageOptions) return;
  if (moved) {
    if (vertex) {
      checkpoint();
      if (vertex.track) vertex.track.to.via[vertex.index]=p.map(Math.round);
      else moveVertex(vertex.f,vertex.ring,vertex.index,p);
      refresh();
    }
    return;
  }
  mapClick(p);
};
async function mapClick(p) {
  if (railAction && railStop() && !viewing) {
    const point=p.map(Math.round);
    const stop=railStop();
    if (railAction==="linkDoorAddress") {
      const station=data.transit.stations.find(s=>s.id===stop.st);
      const door=station.doors?.find(d=>d.id===railDoorId);
      const nearest=data.addresses.filter(a=>visible(a) && [a.x,a.y,a.z].every(Number.isSafeInteger))
        .map(a=>({a,distance:distanceTo(p,addressPoint(a),addressPoint(a))*view.s}))
        .filter(hit=>hit.distance<=15).sort((a,b)=>a.distance-b.distance)[0]?.a;
      if (!nearest || !door) return message("Click an existing address pin on the map.");
      if (addressDoor(nearest.id)) return message("This address is already linked to a station entrance.");
      if (!await ui.confirm("Use the pin for “"+title(nearest)+"” as the location of “"+door.name+"”?",
        {title:"Use existing address",ok:"Link address"})) return;
      railChange(()=>{
        door.address=nearest.id;
        moveEntrance(stationStops(data.transit.lines,station),door,addressPoint(nearest));
        railAction="";
      });
      return;
    }
    if (railAction==="addDoor" || railAction==="moveDoor") {
      const station=data.transit.stations.find(s=>s.id===stop.st);
      const door=station.doors?.find(d=>d.id===railDoorId);
      const existing=station.doors?.find(d=>d.point[0]===point[0] && d.point[1]===point[1]);
      if (existing && (railAction==="addDoor" || existing!==door)) return message("An entrance already uses this point. Select it or merge the entrances.");
      railChange(()=>{
        if (railAction==="addDoor") {
          const previous=stop.entrance || stationPoint(station);
          const newDoor={id:uid(),name:entranceLabel(station.doors.length),point};
          station.doors.push(newDoor);
          station.mainDoor ??= newDoor.id;
          assignEntrance(stop,newDoor,previous);
          railDoorId=newDoor.id;
        } else if (door) moveEntrance(stationStops(data.transit.lines,station),door,point);
        railAction="";
      });
      return;
    }
    const track=selectedTrack();
    const hit=track && closestEdge(track.points,p);
    const bend=stop.via?.findIndex(v=>distanceTo(p,v,v)*view.s<10) ?? -1;
    if (railAction==="remove" && bend<0) return message("Click a blue track point to remove it.");
    if (railAction==="bend" && (!hit || (stop.via?.length || 0)>=1000)) return message("Choose a segment with fewer than 1,000 points.");
    railChange(()=>{
      if (["station","track","entrance","snap"].includes(railAction)) {
        const station=data.transit.stations.find(s=>s.id===stop.st);
        const affected=railAction==="station"
          ? data.transit.lines.flatMap(service=>service.stops.filter(s=>s.st===stop.st && !s.track && !s.entrance).map(s=>[service,s]))
          : railAction==="entrance" && stop.track?[]:[[railLine(),stop]];
        const targets=affected.map(([service,s])=>[service,s,attachment(service,s,p)]);
        if (railAction==="station") station.world=targets.find(([l])=>l===railLine())?.[2] || point;
        else if (railAction==="entrance" || railAction==="snap" && !station.doors) stop.entrance=targets[0]?.[2] || point;
        for (const [service,s,snap] of targets) {
          if (railAction==="track" || railAction==="snap") s.track=snap || point;
          if (!snap) {s.pendingTrack=true;continue;}
          delete s.pendingTrack;
          splitAtStation(service,s)?.apply();
        }
      }
      else if (railAction==="remove") stop.via.splice(bend,1);
      else (stop.via ??= []).splice(hit.index,0,point);
      railAction="";
    });
    return;
  }
  if (!$("railEditor").hidden && !drawing) {
    const positions=new Map(data.transit.stations.map(s=>[s.id,stationPoint(s)]));
    const group=stationLocations(data.transit.lines,id=>positions.get(id),true)
      .find(g=>distanceTo(p,g.point,g.point)*view.s<=9);
    if (group) {
      const service=group.lines.includes(railLine())?railLine():group.lines[0];
      railCode=service.code;
      railSelection=null;
      stopIndex=service.stops.findIndex(s=>s.st===group.id);
      return select("");
    }
  }
  if (!drawing && pickTrack(p)) return;
  if (drawing?.outline) {
    const target=byId(drawing.outline);
    if (!target) return select("");
    const nearest=rings(target).map((r,ring)=>({...closestEdge(r,p,target.type!=="river"),ring}))
      .sort((a,b)=>a.distance-b.distance)[0];
    if (!nearest || nearest.distance*view.s>12) return message("Click on the outline to insert a point.");
    const {ring,index}=nearest;
    const point=nearest.point.map(Math.round);
    const next=[...rings(target)[ring]];
    next.splice(index+1,0,point);
    if (next.length>(target.type==="water"?100000:1000)) return message("This shape has reached its point limit.");
    if (target.type!=="river" && !simple(next)) return message("Choose a spot between two corners without crossing the outline.");
    checkpoint();
    rings(editable(target))[ring].splice(index+1,0,point);
    drawing=null;
    refresh();
    return;
  }
  if (drawing?.split) {
    const copy=structuredClone(current());
    if (!nearSurface(p,roadSurface(copy).find(s=>s.index===segment)?.points || [],7/view.s) ||
        !splitRoad(copy,segment,p)) return message("Click inside the highlighted segment, at least one block from its ends.");
    checkpoint();
    Object.assign(editable(current()),copy);
    drawing=null;
    segment++;
    refresh();
    return;
  }
  if (!drawing) return selectAt(p);
  const snap=drawing.links && snapTarget(p);
  const v=snap?snap.point:drawing.type==="address"?p.map(Math.floor):snapped(p,drawing.type);
  const points=drawing.points;
  if (drawing.circle && points.length) {
    const circle=roundaboutPoints(points[0],v);
    if (!circle.length) return message("Use a radius of at least two blocks.");
    drawing.points=circle;
    return finish();
  }
  if (points.length>=3 && polygons.includes(drawing.type) && distanceTo(p,points[0],points[0])*view.s<7)
    return finish();
  if (points.length && onEdge(v,points.at(-1),points.at(-1))) return;
  if (["road","river"].includes(drawing.type) && points.length>=1000) return message("A "+drawing.type+" can have at most 1,000 nodes.");
  drawing.links?.push(snap?.self ? {j:snap.j} : snap?.road.id);
  points.push(v);
  cursor=null;
  if (drawing.type==="address" || (drawing.rect && points.length===2)) finish();
  else { tools(); paint(); }
}
function selectAt(p,direct=false) {
    railSelection=null;
    const hit=findAt(p);
    if (hit?.type==="road" && (direct || hit.id===selected)) {
      const nearest=shapeOf(hit).pieces.filter(s=>nearSurface(p,s.points,7/view.s))
        .sort((a,b)=>distanceTo(p,hit.points[a.index],hit.points[a.index+1])-distanceTo(p,hit.points[b.index],hit.points[b.index+1]))[0];
      return select(hit.id,false,nearest.index);
    }
    return select(hit?.id || "");
}
const menu=$("mapMenu");
const icons={
  river:"M3 5C8 0 16 10 21 5M3 12C8 7 16 17 21 12M3 19C8 14 16 24 21 19",
  extend:"M2 10h4v4H2zM6 12h15m-6-6 6 6-6 6",
  divide:"M4 4l16 16M4 20 20 4M6 6a3 3 0 1 0-6 0 3 3 0 1 0 6 0M6 18a3 3 0 1 0-6 0 3 3 0 1 0 6 0",
  merge:"M3 4h4l7 8h7M3 20h4l7-8m3-4 4 4-4 4",
  point:"M2 12h5m10 0h5M12 7a5 5 0 1 0 .01 0M12 10v4m-2-2h4",
  join:"M2 12h6m8 0h6M12 2v6m0 8v6M8 8h8v8H8z",
  unlink:"M2 12h6m8 0h6M8 8v8m8-8v8M12 4v2m0 12v2",
  select:"M2 12h20M2 10v4m20-4v4M7 8l-4 4 4 4m10-8 4 4-4 4",
  zoom:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6M7 10h6m-3-3v6",
  done:"M6 6l12 12M18 6 6 18",
  finish:"M3 12l6 6L21 5",
  undo:"M9 4 3 10l6 6M4 10h10a6 6 0 0 1 0 12",
  remove:"M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  crossing:"M4 5h16M4 9h16M4 13h16M4 17h16",
  move:"M12 2v20M2 12h20M9 5l3-3 3 3m0 14-3 3-3-3M5 9l-3 3 3 3m14-6 3 3-3 3",
  resetWidth:"M7 3v18m10-18v18M1 12h4m-2-2 2 2-2 2m20-2h-4m2-2-2 2 2 2",
  straighten:"M2 10h4v4H2zM6 12h12m0-2h4v4h-4z",
  removeBend:"M2 12h4m12 0h4M12 6a6 6 0 1 0 .01 0M9 12h6",
  road:"M3 17h4v4H3zM17 3h4v4h-4zM7 17 17 7M5 4v8m-4-4h8",
  plot:"M4 4h16v16H4zM8 12h8m-4-4v8",
  circle:"M12 3a9 9 0 1 0 9 9M12 3h6m-3-3 3 3-3 3M8 12h8m-4-4v8",
  address:"M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13M12 6a3 3 0 1 0 .01 0"
};
function remapRoadLinks(from,to,retain) {
  for (const item of items()) {
    if (kind(item)!=="address" || item.removed || item.road!==from && item.approach!==from) continue;
    if (retain) {
      if (![item.x,item.z].every(Number.isFinite)) continue;
      const pin=[item.x+.5,item.z+.5];
      if (closestEdge(retain.points,pin).distance<=closestEdge(to.points,pin).distance) continue;
    }
    const target=editable(item);
    for (const key of ["road","approach"]) if (target[key]===from) target[key]=to.id;
  }
}
function splitAtNode(f,index) {
  const [a,b]=divideRoad(f,index);
  checkpoint();
  Object.assign(editable(f),a);
  (plan()?.items || data.features).push(b);
  remapRoadLinks(a.id,b,a);
  select(b.id);
  message("Road split. The second road is selected for renaming.","ok");
}
function cleanJunction(id) {
  if (!id) return;
  const roads=items().filter(r=>r.type==="road" && !r.removed && r.junctions?.includes(id));
  if (roads.length!==1) return;
  const road=roads[0];
  const visits=road.junctions.flatMap((v,i)=>v===id?[i]:[]);
  if (visits.length>1 && !(visits.length===2 && !visits[0] && visits[1]===road.points.length-1)) return;
  editable(road).junctions=road.junctions.map(v=>v===id?null:v);
}
async function mergeAtNode(f,i,other,j) {
  const merged=mergeRoads(f,i,other,j);
  if (!merged) return message("Check that driving directions are compatible and the merged road has at most 1,000 nodes.");
  if (!await ui.confirm("Keep the name, type, access and publication settings of “"+title(f)+"”. Linked addresses will follow this road.",
    {title:"Merge “"+title(other)+"” into “"+title(f)+"”?",ok:"Merge"})) return;
  checkpoint();
  Object.assign(editable(f),merged);
  remapRoadLinks(other.id,merged);
  if (!plan()) data.features=data.features.filter(r=>r!==other);
  else if (base().some(r=>r.id===other.id)) editable(other).removed=true;
  else plan().items=plan().items.filter(r=>r!==other);
  cleanJunction(other.junctions[j]);
  select(f.id);
}
async function deleteNode(f,i) {
  const next=withoutRoadNode(f,i);
  if (!next) return message("Keep at least two distinct nodes or three corners on a loop.");
  const joint=f.junctions?.[i];
  if (joint && !await ui.confirm("This removes the node from “"+title(f)+"” and can disconnect walking routes. Other roads keep their points.",
    {title:"Delete junction node?",ok:"Delete node",danger:true})) return;
  checkpoint();
  Object.assign(editable(f),next);
  cleanJunction(joint);
  select(f.id);
}
function deleteCorner(f,ring,i) {
  const next=rings(f)[ring].filter((_,k)=>k!==i);
  if (f.type==="river" ? next.length<2 : next.length<3 || !simple(next)) return message(f.type==="river"?"Keep at least two river points.":"Keep at least three corners and a valid outline.");
  checkpoint();
  rings(editable(f))[ring].splice(i,1);
  refresh();
}
function disconnectRoad(f,index) {
  checkpoint();
  const junction=f.junctions[index];
  editable(f).junctions=f.junctions.map(id=>id===junction?null:id);
  cleanJunction(junction);
  refresh();
}
function nearestNode(points,p) {
  let index=-1,best=8;
  points.forEach((v,i)=>{
    const d=distanceTo(p,v,v)*view.s;
    if (d<best) { best=d; index=i; }
  });
  return index;
}
function nodeAt(p) {
  const focus=current();
  const roads=around(p,8/view.s).filter(r=>r.type==="road" && !r.removed && visible(r));
  if (focus && polygons.includes(focus.type) && rings(focus).some(r=>nearestNode(r,p)>=0)) return;
  return roads.map(road=>({road,index:nearestNode(road.points,p)})).filter(t=>t.index>=0)
    .sort((a,b)=>Number(b.road===focus)-Number(a.road===focus) ||
      distanceTo(p,a.road.points[a.index],a.road.points[a.index])-distanceTo(p,b.road.points[b.index],b.road.points[b.index]))[0];
}
function showActions(p,x,y) {
  if (imageOptions || drag) return;
  if (document.activeElement.matches("#segmentWidth,#segmentLeft")) document.activeElement.blur();
  const focus=current();
  const editing=p && !drawing && !railAction && !viewing && $("basemap").value!=="imagery";
  const vertex=editing && nodeAt(p);
  if (editing && focus?.type==="river" && nearestNode(focus.points,p)>=0) {
    select(focus.id);
  } else if (vertex) {
    closeRail();
    roadNode=vertex.index;
    select(vertex.road.id,false,Math.min(vertex.index,vertex.road.points.length-2),vertex.index);
  } else if (p && !drawing && !railAction && !pickTrack(p,true)) {
    if (!$("railEditor").hidden) closeRail();
    selectAt(p,true);
  }
  const f=current(),track=railSelection && !f;
  const heading=document.createElement("strong");
  heading.textContent=drawing || railAction ? "Drawing tools" : f ? title(f) :
    track ? railLine().name : p ? "X "+Math.floor(p[0])+" · Z "+Math.floor(p[1]) : "Map actions";
  menu.setAttribute("aria-label",heading.textContent || "Map actions");
  menu.replaceChildren();
  function action(label,run,icon="select",danger=false) {
    const button=document.createElement("button");
    button.setAttribute("aria-label",label);
    button.innerHTML='<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[icon]+'"/></svg><span></span>';
    const tip=button.querySelector("span");
    tip.textContent=label;
    button.onfocus=button.onmouseenter=()=>{
      const rect=button.getBoundingClientRect();
      if (rect.right+245<innerWidth) tip.style.left=rect.right+10+"px";
      else tip.style.right=innerWidth-rect.left+10+"px";
      tip.style.top=Math.min(innerHeight-42,rect.top+3)+"px";
    };
    if (danger) button.className="danger";
    button.onclick=()=>{
      menu.hidePopover();
      viewer.focus({preventScroll:true});
      run();
    };
    menu.append(button);
  }
  function command(id,label,here=false) {
    const control=$(id);
    if (!control || control.disabled || control.closest("[hidden]")) return;
    action(label || control.textContent,()=>{
      control.click();
      if (here) mapClick(p);
    },({addVertex:"point",splitRoad:"point",bendTrack:"point",cancel:"done",placeStop:"move",
      relocate:"move",island:"plot",proposeRemoval:"remove"})[id] || id,control.classList.contains("danger"));
  }
  if (drawing || railAction) {
    command("finish");
    if (drawing) command("undo","Undo last point");
    command("cancel");
  } else if (track) {
    if (!viewing && selectedTrack() && !$("railEditor").hidden) {
      command("bendTrack",p?"Add track point here":"Add track point",!!p);
      const bend=p && nearestNode(selectedTrack().to.via || [],p);
      if (Number.isInteger(bend) && bend>=0) action("Delete track point",()=>railChange(()=>selectedTrack().to.via.splice(bend,1)),"removeBend",true);
      else command("removeBend");
      command("straighten","Straighten segment");
      action("Select entire line",()=>{
        $("railSegment").value="-1";
        $("railSegment").dispatchEvent(new Event("change"));
      });
    }
    action("Zoom to line",()=>fit(railPieces(railLine(),!viewing).flatMap(t=>t.points)),"zoom");
    if (!viewing && !$("railEditor").hidden) command("placeStop");
    action("Clear selection",closeRail,"done");
  } else if (f) {
    if (!viewing) {
      const outline=f.plot ? byId(f.plot) : f;
      const edge=p && outline && (polygons.includes(outline.type) || outline.type==="river") &&
        rings(outline).some(r=>closestEdge(r,p,outline.type!=="river")?.distance*view.s<=12);
      const ring=edge?rings(outline).findIndex(r=>nearestNode(r,p)>=0):-1;
      if (ring>=0) action("Delete outline point",()=>deleteCorner(outline,ring,nearestNode(rings(outline)[ring],p)),"removeBend",true);
      else command("addVertex",edge?"Add point here":"Add outline point",edge);
      const node=p && ["river","road"].includes(f.type)?nearestNode(f.points,p):-1;
      if (node>=0 && !f.removed && (node===0 || node===f.points.length-1) &&
          !onEdge(f.points[0],f.points.at(-1),f.points.at(-1))) {
        action("Extend "+f.type,()=>{
          $("type").value=f.type;
          start(f.type);
          drawing.extend=f.id;
          drawing.prepend=node===0;
          drawing.fixed=f.points.length;
          drawing.points=structuredClone(f.points);
          if (drawing.prepend) drawing.points.reverse();
          if (f.type==="road") {
            drawing.links=Array(drawing.fixed).fill(null);
            drawing.originalSegments=structuredClone(f.segments || []);
            if (drawing.prepend) drawing.originalSegments.reverse();
          } else drawing.width=f.width;
          tools();
          paint();
        },"extend");
      }
      if (f.type==="road") {
        const joint=node>=0 && f.junctions?.[node];
        if (node>=0 && !f.removed) {
          if (node>0 && node<f.points.length-1) action("Split road at node",()=>splitAtNode(f,node),"divide");
          else if (joint) for (const other of items()) {
            if (other===f || other.type!=="road" || other.removed) continue;
            const end=[0,other.points.length-1].find(k=>other.junctions?.[k]===joint && onEdge(f.points[node],other.points[k],other.points[k]));
            if (end!==undefined) action("Merge with "+title(other),()=>mergeAtNode(f,node,other,end),"merge");
          }
          const self=selfTarget(f,node,f.points[node],3);
          if (self) action("Connect to this road",()=>{
            const loop=connectSelf(f,node,self);
            if (!loop) return message("Choose another node to close this loop.");
            checkpoint();
            Object.assign(editable(f),loop);
            select(f.id);
          },"join");
          if (joint) action("Disconnect this road",()=>disconnectRoad(f,node),"unlink");
          if (f.points.length>2) action("Delete road node",()=>deleteNode(f,node),"removeBend",true);
          const marked=f.crossings?.[node]===true;
          action(marked?"Remove zebra crossing":"Mark node as zebra crossing",()=>{
            checkpoint();
            const target=editable(f);
            const crossings=Array.from({length:target.points.length},(_,i)=>target.crossings?.[i]===true);
            crossings[node]=!marked;
            if (crossings.some(Boolean)) target.crossings=crossings;
            else delete target.crossings;
            roadNode=node;
            refresh();
          },"crossing");
        }
        const revision=checkRevision;
        const pair=crossingsFor(f).filter(c=>(c.a===f || c.b===f) && visible(c.a) && visible(c.b) &&
          (p?distanceTo(p,c.point,c.point)*view.s<=12:(c.a===f?c.i:c.j)===segment))
          .sort((a,b)=>p?distanceTo(p,a.point,a.point)-distanceTo(p,b.point,b.point):0)[0];
        if (pair) action("Connect to "+title(pair.a===f?pair.b:pair.a),()=>{
          if (revision===checkRevision) joinCrossing(pair);
        },"join");
        if (p && segment>=0 && (!f.segments?.[segment]?.structure || f.segments[segment].structure==="Ground")) {
          const snap=roadSnap([f],p,Math.max(10/view.s,distanceTo(p,f.points[segment],f.points[segment+1])));
          if (snap) action("Start connected road",()=>{
            $("type").value="road";
            start("road");
            drawing.points.push(snap.point);
            drawing.links.push(f.id);
            tools();
            paint();
          },"road");
        }
        if (node<0) command("splitRoad",p?"Add road point here":"Add road point",!!p);
      }
      command("resetWidth");
      command("relocate");
      command("island");
    }
    if (f.type==="road" && segment!==wholeRoad) action("Select entire road",()=>select(f.id));
    action("Zoom to selection",()=>select(f.id,true,segment),"zoom");
    command("done","Clear selection");
    if (!viewing) {
      command("proposeRemoval");
      command("remove",f.type==="road"?"Remove entire road":undefined);
    }
  } else if (!viewing) {
    for (const type of ["address","plot","road","river","circle"]) {
      const label={address:"Place address",plot:"Draw plot",road:"Draw road",river:"Draw river",circle:"Create roundabout"}[type];
      action(label+(p?" here":""),()=>{
        $("type").value=type==="circle"?"road":type;
        $(type==="circle"?"roundabout":"draw").click();
        if (p) mapClick(p);
      },type);
    }
    command("undo");
  }
  if (!menu.childElementCount) {
    menu.hidePopover();
    return;
  }
  menu.showPopover();
  menu.style.left=Math.max(4,Math.min(x,innerWidth-menu.offsetWidth-6))+"px";
  menu.style.top=Math.max(4,Math.min(y,innerHeight-menu.offsetHeight-6))+"px";
  menu.querySelector("button").focus({preventScroll:true});
}
viewer.oncontextmenu=e=>{
  if (imageOptions || e.target.closest("button")) return;
  e.preventDefault();
  showActions(pointAt(e),e.clientX,e.clientY);
};
$("mapActions").onclick=()=>{
  const rect=$("mapActions").getBoundingClientRect();
  showActions(null,rect.left,rect.bottom+4);
};
viewer.onkeydown=e=>{
  if (e.key==="ContextMenu" || (e.shiftKey && e.key==="F10")) {
    e.preventDefault();
    $("mapActions").click();
  }
};
menu.ontoggle=()=>$("mapActions").setAttribute("aria-expanded",menu.matches(":popover-open"));
menu.onfocusout=e=>{
  if (e.relatedTarget && !menu.contains(e.relatedTarget)) menu.hidePopover();
};
menu.onkeydown=e=>{
  e.stopPropagation();
  const buttons=[...menu.querySelectorAll("button")];
  const step=e.key==="ArrowUp"?-1:e.key==="ArrowDown"?1:0;
  if (step) {
    e.preventDefault();
    buttons[(buttons.indexOf(document.activeElement)+step+buttons.length)%buttons.length].focus();
  }
};
function rectangle([x,z],[a,b]) { return [[x,z],[a,z],[a,b],[x,b]]; }
function start(type,rect=false,island=false) {
  if (type==="island") return start("water",rect,"auto");
  if (!$("railEditor").hidden) closeRail();
  drawing={type,rect,island,points:[]};
  if (type==="road") drawing.links=[];
  if (!active.has(type)) {
    if (manualLayers.has(type)) {
      message("The "+types[type]+" layer is off. Enable it in Layers to see existing features and the finished drawing.","ok");
    } else {
      active.add(type);
      $("layers").querySelector('input[value="'+type+'"]').checked=true;
    }
  }
  cursor=null;
  tools();
  paint();
}
async function finish() {
  const {type,rect,island,points}=drawing;
  if (points.length<(type==="address"?1:type==="road" || type==="river" || rect?2:3)) return message("Add more points first.");
  const shape=rect?rectangle(...points):points;
  if (polygons.includes(type) && !simple(shape)) return message("Check the outline for crossing edges or zero area. Undo removes the last point.");
  const id=uid();
  let parent=island && current();
  if (island && type==="water") {
    const candidates=island==="auto"?items().filter(f=>f.type==="water" && visible(f)):[parent];
    const matches=candidates.filter(f=>f && !f.removed && shoreline(f.points).contains(shape) &&
      !f.islands.some(r=>overlaps(shape,r)));
    if (!matches.length) return message("Draw inside a water area, clear of existing islands. River lines cannot contain islands.");
    if (matches.length>1) return message("Several water areas overlap. Cancel, select one and choose Add island.");
    parent=matches[0];
  }
  const original=drawing.extend && byId(drawing.extend);
  let links=drawing.links || [];
  const f=original?structuredClone(original):{id,type,points:shape};
  if (drawing.extend) {
    const count=points.length-drawing.fixed;
    if (!original || count<1) return message("Click the map to add a new "+type+" node first.");
    const prepend=drawing.prepend;
    f.points=prepend?[...points].reverse():points;
    if (prepend) links=[...links].reverse().map(link=>link && typeof link==="object"?{j:points.length-2-link.j}:link);
    if (f.junctions) f.junctions.splice(prepend?0:f.junctions.length,0,...Array(count).fill(null));
    if (f.crossings) f.crossings.splice(prepend?0:f.crossings.length,0,...Array(count).fill(false));
    if (f.segments) {
      const adjacent=f.segments.at(prepend?0:-1);
      const extra=Array.from({length:count},()=>{
        if (!adjacent?.width) return null;
        const {width,left}=adjacent;
        return left===undefined?{width}:{width,left};
      });
      f.segments.splice(prepend?0:f.segments.length,0,...extra);
    }
  }
  if (type==="plan") {
    f.name=(await ui.prompt("Give this private area plan a name.",{
      title:"New area plan",placeholder:"Plan name",ok:"Create plan",required:true
    }))?.trim();
    if (!f.name) return;
    f.items=[];
    f.baseline=Object.fromEntries(base().map(item=>[item.id,fingerprint(item)]));
  }
  // Resolve all splits against staged copies so Cancel and Undo affect the whole operation.
  const changes=new Map();
  for (const [i,id] of links.entries()) {
    if (!id || typeof id==="object") continue;
    const road=changes.get(id) || byId(id);
    const point=f.points[i];
    const target=road && roadSnap([road],point,.72);
    const joined=target && connectNode(f,i,{...target,point});
    if (!joined) return message("Cannot create this junction. Undo the last point and try again.");
    Object.assign(f,joined[0]);
    changes.set(id,joined[1]);
  }
  const positions=points.map((_,i)=>i);
  for (const [i,link] of links.entries()) {
    if (!link || typeof link!=="object") continue;
    const start=positions[link.j],end=positions[link.j+1];
    const point=f.points[positions[i]];
    const j=start+closestEdge(f.points.slice(start,end+1),point).index;
    const loop=connectSelf(f,positions[i],{j,point});
    if (!loop) return message("Could not close the loop. Undo the last point and try again.");
    if (loop.points.length>f.points.length) positions.forEach((k,n)=>{if (k>j) positions[n]++;});
    Object.assign(f,loop);
  }
  checkpoint();
  for (const road of items()) if (changes.has(road.id)) Object.assign(editable(road),changes.get(road.id));
  if (original) {
    Object.assign(editable(original),f);
    return select(original.id);
  }
  if (drawing.relocate) {
    const address=editable(byId(drawing.relocate));
    [address.x,address.z]=points[0];
    detectDistrict(address);
    drawing=null;
    return select(selected);
  }
  if (island) editable(parent).islands.push(shape);
  else if (type==="plan") {
    data.plans.push(f);
    planId=id;
  } else {
    if (type==="country") Object.assign(f,{islands:[],color:"#ffffff"});
    if (type==="water") Object.assign(f,{islands:[],category:"Water",visible:!plan()});
    if (type==="river") Object.assign(f,{width:8,visible:!plan()});
    if (type==="zone") f.category="Residential";
    if (type==="road") {
      f.status=plan()?"Planned":"Open";
      f.visible=!plan();
      f.width=1;
      if (drawing.circle) f.roadType="Local street";
    }
    if (type==="address") {
      delete f.points;
      [f.x,f.z]=points[0];
      if (!plan()) delete f.type;
    }
    if (["address","plot"].includes(type)) f.city=districtFor(f,items(),data.cities);
    if (plan()) plan().items.push(f);
    else if (type==="address") data.addresses.push(f);
    else data.features.push(f);
  }
  drawing=null;
  select(island?parent.id:id);
  if (type==="plan") message("Area plan created. Save changes to keep it.","ok");
}
function tools() {
  $("mapActions").hidden=viewing && !current() && !railSelection;
  const type=$("type").value;
  $("rect").disabled=type!=="island" && !polygons.includes(type);
  $("roundabout").hidden=type!=="road";
  $("draw").textContent=type==="address"?"Place pin":"Draw";
  $("select").setAttribute("aria-pressed",!drawing);
  $("finish").hidden=!drawing || drawing.circle || drawing.outline || drawing.split || drawing.rect || drawing.type==="address";
  $("cancel").hidden=!drawing;
  $("undo").disabled=drawing ? drawing.points.length<=(drawing.fixed || 0) : !undo.length;
  $("finish").disabled=!!drawing?.extend && drawing.points.length===drawing.fixed;
  if (drawing?.extend) {
    $("hint").textContent="Extend "+drawing.type+" · Click to add nodes · Enter to finish · Esc to cancel";
    return;
  }
  viewer.style.cursor=drawing?"crosshair":"grab";
  if (viewing) {
    $("hint").textContent="Drag to pan · Scroll to zoom · Click a feature for details";
    return;
  }
  if (railAction) {
    $("hint").textContent=railAction==="linkDoorAddress"?"Click the existing address pin · Esc to cancel":railAction==="remove"?"Click a blue point to remove it":"Click the map to place the "+({station:"shared entrance",snap:"station on its line",entrance:"line entrance",addDoor:"new entrance",moveDoor:"entrance",track:"track point"}[railAction] || "track bend")+" · Esc to cancel";
    viewer.style.cursor="crosshair";
    $("cancel").hidden=false;
    return;
  }
  if (drawing?.island) {
    $("hint").textContent="Island · "+(drawing.rect?"Click opposite corners":"Draw the outline · Enter to finish")+" · Esc to cancel";
    return;
  }
  if (drawing?.circle || drawing?.outline) {
    $("hint").textContent=drawing.circle?"Click the center, then the edge of the roundabout":"Click an outline edge to add a point";
    return;
  }
  $("hint").textContent=drawing?.split ? "Click the highlighted segment to split it · Esc to cancel" : drawing ? (drawing.rect?"Click opposite corners":drawing.type==="address"?"Click the entrance":
    "Click to add vertices · Enter to finish")+" · Esc to cancel" :
    selected?"Drag a vertex or pin to move it · Right-click for actions":"Click to edit · Right-click for actions · Scroll to zoom";
}
$("type").innerHTML=Object.entries({...types,island:"Island"}).map(([k,v])=>`<option value="${k}">${v}</option>`).join("");
$("type").onchange=tools;
$("draw").onclick=()=>start($("type").value);
$("rect").onclick=()=>start($("type").value,true);
$("roundabout").onclick=()=>{
  start("road");
  delete drawing.links;
  drawing.circle=true;
  tools();
};
$("newPlan").onclick=()=>start("plan");
$("finish").onclick=finish;
$("select").onclick=$("cancel").onclick=()=>{drawing=null;railAction="";tools();paint();};
$("undo").onclick=()=>{
  if (drawing) {
    if (drawing.points.length<=(drawing.fixed || 0)) return;
    drawing.points.pop();
    drawing.links?.pop();
    tools(); paint();
    return;
  }
  railAction="";
  railSelection=null;
  const last=undo.pop();
  if (!last) return;
  ({data,planId,selected,dirty,segment}=last);
  invalidate();
  $("save").disabled=!dirty;
  $("save").textContent=dirty?"Save changes •":"Save changes";
  refresh();
};
document.addEventListener("keydown",e=>{
  if ($("mapMenu").matches(":popover-open") || document.querySelector("dialog[open]") || document.querySelector("main").inert) return;
  if (viewing) {
    if (e.key==="Escape" && !e.target.matches("input,select")) select("");
    if ((e.metaKey || e.ctrlKey) && e.key==="s") e.preventDefault();
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key==="s") {
    e.preventDefault();
    if (e.target.matches("#segmentWidth,#segmentLeft")) e.target.blur();
    $("save").click();
  }
  if (e.target.matches("input,select,textarea")) return;
  if (e.key==="Escape") $("cancel").click();
  if (e.key==="Enter" && drawing && !drawing.circle && !drawing.outline) { e.preventDefault(); finish(); }
  if ((e.ctrlKey || e.metaKey) && e.key==="z") { e.preventDefault(); $("undo").click(); }
});

function select(id,center=false,index=wholeRoad,node) {
  segment=index;
  const next=items().find(x=>x.plot && x.plot===id)?.id || id;
  if (node!==undefined) roadNode=node;
  else if (next!==selected) roadNode=0;
  selected=next;
  drawing=null;
  if (!listed || !$("railEditor").hidden) refresh();
  else {
    inspector();
    highlightPlace();
    tools();
    paint();
  }
  const f=current();
  if (center && f) {
    const plot=f.plot && byId(f.plot);
    fit(f.type==="water" ? f.points : f.type==="road" ? shapeOf(f).pieces.flatMap(s=>s.points) : [...rings(f).flat(),...(plot?.points || [])]);
  }
  document.querySelector("aside").scrollTop=0;
  if (f?.type==="road" && index!==wholeRoad) {
    const geometry=$("inspector").querySelector('[data-section="road-geometry"]');
    geometry.open=true;
    if (node!==undefined) geometry.querySelector(".node-crossing").scrollIntoView({block:"nearest"});
  }
}
// Keep buttons by ID across undo/plan changes. Search text belongs to the
// actual record, so a proposal and its original never share a cached label.
const placeList=$("list"), placeRows=new Map(), placeText=new WeakMap();
let placeIndex,pressedRow,searchFrame;
function indexPlaces() {
  const all=items();
  const proposals=new Set(plan()?.items);
  const ordered=proposals.size ? [...all].sort((a,b)=>Number(proposals.has(b))-Number(proposals.has(a))) : all;
  const groups=new Map(),ids=new Set();
  for (const f of ordered) {
    ids.add(f.id);
    if (f.type==="plot") groups.set(f.id,[]);
  }
  for (const f of ordered) if (kind(f)==="address") groups.get(f.plot)?.push(f);
  for (const id of placeRows.keys()) if (!ids.has(id)) placeRows.delete(id);
  placeIndex={ordered,groups,proposals};
}
function textForPlace(f) {
  let text=placeText.get(f);
  if (!text) {
    const label=title(f);
    const search=[f.id,f.name,f.nameTh,f.category,f.zoning,f.city,f.code,f.no,f.street,f.streetTh,f.owner,f.ownerTh,kind(f),label]
      .join(" ").toLowerCase();
    const suffix=f.city || f.code;
    const detail=f.type==="water" ? [f.category,size(f),"X "+f.points[0][0]+" · Z "+f.points[0][1]].join(" · ") :
      [f.international?"International zone":types[kind(f)] || "Area plan",suffix].filter(Boolean).join(" · ");
    text={label,search,detail,merged:suffix?"Address & plot · "+suffix:"Address & plot"};
    placeText.set(f,text);
  }
  return text;
}
function highlightPlace() {
  const id=$("filter").value==="assigned" ? current()?.plot || selected : selected;
  const button=placeRows.get(id)?.button;
  if (pressedRow===button) return;
  pressedRow?.setAttribute("aria-pressed",false);
  button?.setAttribute("aria-pressed",true);
  pressedRow=button;
}
function list() {
  if (searchFrame!=null) cancelAnimationFrame(searchFrame);
  searchFrame=null;
  if (!listed) indexPlaces();
  const {ordered,groups,proposals}=placeIndex;
  const q=$("search").value.toLowerCase().trim();
  const filter=$("filter").value;
  const matches=f=>!q || textForPlace(f).search.includes(q);
  const buttons=[];
  function row(f,label) {
    const text=textForPlace(f);
    label ??= text.label;
    let entry=placeRows.get(f.id);
    if (!entry) {
      const button=document.createElement("button");
      button.dataset.id=f.id;
      button.setAttribute("aria-pressed",false);
      button.append(document.createTextNode(""),document.createElement("small"));
      entry={button};
      placeRows.set(f.id,entry);
    }
    const detail=(proposals.has(f)?"Proposed · ":"")+(f.plot && groups.has(f.plot)?text.merged:text.detail);
    if (entry.label!==label) {
      entry.button.firstChild.data=label;
      entry.label=label;
    }
    if (entry.detail!==detail) {
      entry.button.lastChild.textContent=detail;
      entry.detail=detail;
    }
    buttons.push(entry.button);
  }
  for (const f of ordered) {
    if (kind(f)==="address" && groups.has(f.plot)) continue;
    const children=groups.get(f.id);
    if (filter==="assigned") {
      if (!children?.length) continue;
      const address=children.find(matches);
      if (!address && !matches(f)) continue;
      const label=textForPlace(unnamed(f) ? address || children[0] : f).label;
      row(f,children.length>1 ? label+" · "+children.length+" addresses" : label);
    } else if (filter!=="all") {
      const include=filter==="unassigned" ? kind(f)==="address" :
        filter==="empty" ? children?.length===0 :
        filter==="borders" ? borders.includes(f.type) : f.type===filter;
      if (include && matches(f)) row(f);
    } else if (children?.length) {
      const wholePlot=matches(f);
      for (const address of children) if (wholePlot || matches(address)) row(address);
    } else if (matches(f)) row(f);
  }
  // Preserve the scroll container, focus and unchanged rows across edits.
  if (!buttons.length) {
    if (placeList.firstElementChild || !placeList.firstChild) placeList.textContent="No matches";
  } else {
    let next=placeList.firstChild;
    for (const button of buttons) {
      if (button===next) next=next.nextSibling;
      else placeList.insertBefore(button,next);
    }
    while (next) {
      const extra=next;
      next=next.nextSibling;
      extra.remove();
    }
  }
  highlightPlace();
  listed=true;
}
$("search").oninput=()=>{
  searchFrame ??= requestAnimationFrame(list);
};
$("filter").onchange=list;
placeList.onclick=e=>{
  const button=e.target.closest("button");
  if (button) select(button.dataset.id,true);
};
function options(choices,value) {
  return choices.map(([id,name])=>`<option value="${esc(id)}"${id===value?" selected":""}>${esc(name)}</option>`).join("");
}
function roadControls(road,panel) {
  segment=Math.min(segment,road.points.length-2);
  const box=document.createElement("div");
  box.className="road-segment";
  panel.querySelector(".road-geometry-controls").append(box);
  const number=n=>Number(n.toFixed(3));
  function render() {
    const f=current(),s=f.segments?.[segment];
    roadNode=Math.max(0,Math.min(roadNode,f.points.length-1));
    const choices=edges(f.points,false).map(([a,b],i)=>[i,`${i+1} · (${a.join(", ")}) → (${b.join(", ")})`]);
    choices.unshift([wholeRoad,"Entire road"]);
    const nodeChoices=f.points.map((p,i)=>[i,`${i+1} · (${p.join(", ")})`+(f.crossings?.[i]?" · Zebra crossing":"")]);
    const marked=f.crossings?.[roadNode]===true;
    const levels=structures.map(v=>[v,{Ground:"Ground · at surface",Bridge:"Bridge · above ground",Tunnel:"Tunnel · below ground"}[v]]);
    box.innerHTML=`<label>Road segment<select id="segment">${options(choices,segment)}</select></label>
      <p class="muted" id="dimensions"></p>`+(viewing || segment===wholeRoad?"":`
      <div class="grid">
        <label>Width (blocks)<input id="segmentWidth" type="number" step="any" min="0" max="10000" placeholder="Default" value="${s?.width ?? ""}"></label>
        <label>Left of center<input id="segmentLeft" type="number" min="0" step="any" placeholder="Half" value="${s?.left ?? ""}"></label>
      </div>
      <label>Transition<select id="transition" ${segment===0?"disabled":""}>
        <option value="step">Immediate</option><option value="gradual" ${s?.gradual?"selected":""}>Gradual from previous width</option>
      </select></label>
      <label>Road level<select id="structure">${options(levels,s?.structure || "Ground")}</select></label>
      <p class="muted">Road level sets this whole segment above or below ground. Zebra crossings are set on a road node below.</p>
      <details><summary>Segment actions</summary><div class="row"><button id="splitRoad">Add point</button><button id="resetWidth">Reset width</button></div>
      <p class="muted">Left and right follow the arrow above. Leave left blank to center the road. Gradual changes run the length of this segment.</p></details>`)+`
      <div class="node-crossing">
        <label>Road node<select id="roadNode">${options(nodeChoices,roadNode)}</select></label>
        ${viewing?`<p class="muted">${marked?"Zebra crossing":"Normal road node"}</p>`:
          `<label class="check"><input id="nodeCrossing" type="checkbox" ${marked?"checked":""}> Road crossing (zebra crossing)</label>
           <p class="muted">Leave unchecked for a normal road node.</p>`}
      </div>`;
    previewPicker($("segment"),"Road segment",()=>roadStyle(f));
    $("segment").onchange=e=>{
      segment=Number(e.target.value);
      if (drawing?.split) drawing=null;
      render();
      tools();
      paint();
    };
    $("roadNode").onchange=e=>{
      roadNode=Number(e.target.value);
      render();
      paint();
    };
    if (!viewing) $("nodeCrossing").onchange=e=>{
      checkpoint();
      const target=editable(current());
      const crossings=Array.from({length:target.points.length},(_,i)=>target.crossings?.[i]===true);
      crossings[roadNode]=e.target.checked;
      if (crossings.some(Boolean)) target.crossings=crossings;
      else delete target.crossings;
      render();
      paint();
      tools();
    };
    describe();
    if (viewing || segment===wholeRoad) return;
    for (const index of [segment,segment+1]) {
      if (!f.junctions?.[index]) continue;
      const button=document.createElement("button");
      button.textContent="Disconnect at "+f.points[index].join(", ");
      button.onclick=()=>disconnectRoad(current(),index);
      box.append(button);
    }
    $("splitRoad").disabled=f.points.length>=1000;
    $("splitRoad").onclick=()=>{
      start("road");
      delete drawing.links;
      drawing.split=true;
      tools();
    };
    function update(value) {
      checkpoint();
      const target=editable(current());
      target.segments ??= Array(target.points.length-1).fill(null);
      target.segments[segment]=value;
      if (!target.segments.some(Boolean)) delete target.segments;
      describe();
      paint();
      scheduleChecks();
      planControls();
      tools();
    }
    $("resetWidth").onclick=()=>{
      const structure=$("structure").value;
      update(structure==="Ground"?null:{structure});
      render();
    };
    function apply() {
      const width=$("segmentWidth").value==="" ? current().width ?? 1 : $("segmentWidth").valueAsNumber;
      const left=$("segmentLeft").valueAsNumber;
      const gradual=$("transition").value==="gradual";
      if (!(width>0 && width<=10000) || left<0 || left>width) {
        message("Width must be positive and at most 10,000. Left must be between zero and the total width.");
        return render();
      }
      const value={width};
      if ($("structure").value!=="Ground") value.structure=$("structure").value;
      if (Number.isFinite(left)) value.left=left;
      if (gradual) value.gradual=true;
      const reset=!$("segmentWidth").value && !Number.isFinite(left) && !gradual;
      if (reset) delete value.width;
      else $("segmentWidth").value=width;
      update(reset && !value.structure?null:value);
    }
    for (const id of ["segmentWidth","segmentLeft","transition","structure"]) {
      $(id).onchange=apply;
      if ($(id).type==="number") $(id).oninput=()=>{$("save").disabled=false;};
    }
  }
  function describe() {
    const f=current(),s=f.segments?.[segment];
    if (segment===wholeRoad) {
      $("dimensions").textContent="Click the road again or choose a segment above to see its width.";
      return;
    }
    const [left,right]=roadSides(f,segment);
    const prefix=s?.gradual ? "Gradual from "+number(roadSides(f,segment-1).reduce((a,b)=>a+b))+" to " : s?"":"Default · ";
    $("dimensions").textContent=prefix+number(left+right)+" blocks · "+number(left)+" left · "+number(right)+" right · "+(s?.structure || "Ground");
  }
  render();
  const field=panel.querySelector('[data-key="width"]');
  if (field) {
    field.placeholder="1";
    field.addEventListener("input",()=>queueMicrotask(describe));
  }
}
// Keep the original form controls as the source of values and change events.
function previewPicker(control,label,sample,values,searchText) {
  const custom=control.tagName==="INPUT";
  const wrap=document.createElement("span"),trigger=document.createElement("button");
  wrap.className="preview-picker";
  control.before(wrap);
  wrap.append(control,trigger);
  control.hidden=!custom;
  trigger.type="button";
  trigger.className="preview-option";
  trigger.setAttribute("aria-controls","previewOptions");
  const options=()=>custom?values.map(value=>({value,textContent:value})):Array.from(control.options);
  function decorate(button,value,text) {
    const swatch=document.createElement("span");
    swatch.className="preview-sample";
    swatch.setAttribute("aria-hidden","true");
    const style=sample?.(value);
    if (!style) swatch.hidden=true;
    else if (typeof style==="string") swatch.textContent=style;
    else if (style.icon) {
      const [w,h,d]=glyphs[style.icon];
      swatch.innerHTML=`<svg width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="${style.color}"/><svg x="5" y="5" width="14" height="14" viewBox="0 0 ${w} ${h}"><path fill="white" d="${d}"/></svg></svg>`;
    }
    else {
      const bar=document.createElement("i");
      bar.style.backgroundColor=style.color || "#edf2fa";
      bar.style.borderColor=style.edge || "#12274944";
      bar.style.height=(style.width?style.width*2+2:16)+"px";
      swatch.append(bar);
    }
    button.replaceChildren(swatch);
    if (text) {
      const name=document.createElement("span");
      const count=["road","approach"].includes(control.dataset.key) && text.match(/ · (\d+) sections$/);
      name.className="choice-label";
      name.textContent=count?text.slice(0,count.index):text;
      button.title=text;
      button.append(name);
      if (count) {
        const badge=document.createElement("span");
        badge.className="section-count";
        badge.textContent=count[1];
        badge.title=count[1]+(Number(count[1])===1?" section":" sections");
        badge.setAttribute("aria-label",badge.title);
        button.append(badge);
      }
    }
  }
  function update() {
    const text=custom?"":control.selectedOptions[0]?.textContent;
    decorate(trigger,control.value,text);
    trigger.setAttribute("aria-label",label+(text?" · "+text:" choices"));
  }
  update();
  control.updatePreview=update;
  control.addEventListener("input",update);
  trigger.onclick=()=>{
    const menu=$("previewOptions");
    if (menu.matches(":popover-open")) return menu.hidePopover();
    menu.replaceChildren();
    menu.setAttribute("aria-label",label);
    const normalizeSearch=text=>text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    const results=document.createElement("div");
    const search=searchText && document.createElement("input");
    if (search) {
      search.type="search";
      search.placeholder="Search "+label.toLowerCase();
      search.setAttribute("aria-label",search.placeholder);
      const header=document.createElement("div");
      header.className="preview-search";
      header.append(search);
      menu.append(header);
    }
    menu.append(results);
    let active;
    const rows=[];
    for (const {value,textContent} of options()) {
      const button=document.createElement("button");
      button.type="button";
      button.className="preview-option";
      decorate(button,value,textContent);
      if (control.value===value) active=button;
      button.setAttribute("aria-pressed",String(control.value===value));
      button.onclick=()=>{
        menu.hidePopover();
        if (control.value===value) return trigger.focus();
        control.value=value;
        control.dispatchEvent(new Event("input",{bubbles:true}));
        control.dispatchEvent(new Event("change",{bubbles:true}));
        (trigger.isConnected?trigger:document.querySelector(control.id?"#"+control.id+" + button":'[data-key="'+control.dataset.key+'"] + button'))?.focus({preventScroll:true});
      };
      rows.push({button,text:search && normalizeSearch([textContent,searchText(value)].join(" "))});
      results.append(button);
    }
    if (search) {
      const empty=document.createElement("small");
      empty.className="preview-no-results";
      empty.textContent="No matches";
      empty.setAttribute("role","status");
      empty.hidden=true;
      results.append(empty);
      search.oninput=()=>{
        const words=normalizeSearch(search.value).trim().split(/\s+/);
        for (const row of rows) row.button.hidden=!words.every(word=>row.text.includes(word));
        empty.hidden=rows.some(row=>!row.button.hidden);
        menu.scrollTop=0;
      };
    }
    const rect=wrap.getBoundingClientRect();
    menu.style.width=Math.min(innerWidth-12,Math.max(425,rect.width))+"px";
    const above=innerHeight-rect.bottom<Math.min(rows.length*38+(search?54:10),400) && rect.top>innerHeight-rect.bottom;
    menu.style.maxHeight=Math.min(410,(above?rect.top:innerHeight-rect.bottom)-10)+"px";
    menu.showPopover();
    menu.style.left=Math.max(5,Math.min(rect.left,innerWidth-menu.offsetWidth-6))+"px";
    menu.style.top=(above?rect.top-menu.offsetHeight-4:rect.bottom+4)+"px";
    menu.onkeydown=e=>{
      e.stopPropagation();
      if (e.key==="Escape") {menu.hidePopover();trigger.focus();}
      const buttons=rows.map(row=>row.button).filter(button=>!button.hidden);
      if (e.target===search) {
        if (e.key==="ArrowDown" || e.key==="ArrowUp" || e.key==="Enter") {
          e.preventDefault();
          if (e.key==="Enter") buttons[0]?.click();
          else buttons[e.key==="ArrowDown"?0:buttons.length-1]?.focus();
        }
        return;
      }
      if (["ArrowDown","ArrowUp","Home","End"].includes(e.key)) {
        e.preventDefault();
        const index=buttons.indexOf(e.target);
        const next=e.key==="Home"?buttons[0]:e.key==="End"?buttons.at(-1):
          e.key==="ArrowDown"?buttons[index+1] || buttons[0]:buttons[index-1] || search || buttons.at(-1);
        next?.focus();
      }
    };
    (search || active || rows[0]?.button)?.focus();
  };
  return update;
}
function inspector() {
  const focus=current(),panel=$("inspector");
  panel.hidden=!focus;
  if (!focus) return;
  const all=items();
  const lot=focus.type==="plot" ? focus : all.find(x=>x.type==="plot" && x.id===focus.plot);
  const entrances=lot ? all.filter(x=>kind(x)==="address" && x.plot===lot.id) : [];
  const combined=entrances.length>0;
  const f=focus;
  const type=kind(f);
  const heading=combined ? "Address & plot" : f.international ? "International zone" : types[type] || "Area plan";
  const previousSections=new Map(panel.dataset.feature===f.id
    ? [...panel.querySelectorAll("details[data-section]")].map(section=>[section.dataset.section,section.open])
    : []);
  panel.dataset.feature=f.id;
  const sections=[];
  let fields=[];
  function section(id,label,{open=false,summary="",extra=""}={}) {
    if (fields.length || extra) {
      const content=fields.length ? (viewing?`<dl>${fields.join("")}</dl>`:`<div class="grid">${fields.join("")}</div>`) : "";
      sections.push(`<details data-section="${id}" ${(previousSections.get(id) ?? open)?"open":""}>
        <summary>${esc(label)}${summary?`<span class="section-summary">${esc(summary)}</span>`:""}</summary>${content}${extra}</details>`);
    }
    fields=[];
  }
  function field(key,label,control="text",wide=false,record=f) {
    if (viewing) {
      const value=record[key];
      if (value===undefined || value===null || value==="") return;
      let display=value;
      if (Array.isArray(control)) display=control.find(([id])=>id===value)?.[1] ?? value;
      if (control==="checkbox") display=value?"Yes":"No";
      fields.push(`<dt>${esc(label)}</dt><dd>${esc(display)}</dd>`);
      return;
    }
    let html;
    if (Array.isArray(control)) html=`<select data-key="${key}">${options(control,record[key])}</select>`;
    else if (control==="checkbox") html=`<input type="checkbox" data-key="${key}" ${record[key]?"checked":""}>`;
    else if (["name","nameTh","street","streetTh","owner","ownerTh"].includes(key))
      html=`<textarea class="long-text" rows="1" data-key="${key}">${esc(record[key])}</textarea>`;
    else html=`<input type="${control}" data-key="${key}" value="${esc(record[key])}">`;
    fields.push(`<label class="${wide?"wide":""}">${label}${html}</label>`);
  }
  let plots;
  const choices=names=>names.map(n=>[n,n]);
  function districtField() {
    field("city","District",[["","Select district"],...choices(data.cities.map(c=>c.name))]);
    const district=districtFor(f,all,data.cities);
    if (district && district!==f.city)
      fields.push(`<small class="wide">Mapped district · ${esc(district)}. Check the selected district.</small>`);
  }
  const roadSearch=new Map();
  let roadLink;
  if (type==="address") {
    const groups=addressRoadGroups(all,f);
    roadLink=(key,label,empty)=>{
      const choices=[["",empty]];
      let sections;
      for (const group of groups) {
        const current=group.find(entry=>entry.road.id===f[key]);
        if (current) sections=group;
        const road=(current || group[0]).road;
        roadSearch.set(road.id,group.flatMap(({road})=>[road.id,road.name,road.nameTh]).filter(Boolean).join(" "));
        choices.push([road.id,title(road)+(group.length>1?" · "+group.length+" sections":"")]);
      }
      field(key,label,choices,true);
      if (sections?.length>1) {
        const rows=sections.map(({road,distance},i)=>{
          const a=road.points[0],b=road.points.at(-1);
          const flow=road.oneWay==="forward"?"→":road.oneWay==="reverse"?"←":"↔";
          const near=distance===null?"":(i===0?"Nearest · ":"")+Math.round(distance)+(Math.round(distance)===1?" block · ":" blocks · ");
          return [road.id,near+a.join(", ")+" "+flow+" "+b.join(", ")+" · "+road.id.slice(0,6)];
        });
        field(key+"Section",key==="road"?"Street segment":"Approach segment",rows,true,{[key+"Section"]:f[key]});
      }
    };
    field("no","House number");
    districtField();
    roadLink("road","Linked street or soi","Choose…");
    field("street","Street or soi","text",true);
    field("streetTh","Street or soi (Thai)","text",true);
    section("addressing","Addressing",{open:true});
  }
  if (type==="road") field("roadType","Road type",choices(roadTypes),true,{roadType:f.roadType || (f.path?"Footpath":"Unclassified")});
  field("name",type==="plan"?"Plan name":!viewing && ["road","plot","water","river"].includes(type)?"Name (optional)":"Name","text",["plan","zone","plot"].includes(type));
  if (["address","road","country","district","water","river"].includes(type)) field("nameTh","Name (Thai)");
  if (type==="address" || type==="plot") {
    field("owner","Owner");
    field("ownerTh","Owner (Thai)");
    if (!viewing) fields.push(`<label class="wide">Owner preset<select id="ownerPreset">
      <option value="">Choose owner…</option>
      <option value="government" lang="en">Frozen Server 2 Federal Government</option>
    </select></label>`);
  }
  if (type==="address") {
    field("placeIcon","Map icon",[["","Automatic · by place name"],["dot","Plain dot"],
      ...Array.from(placeIcons.values(),v=>[v.icon,v.label]).sort((a,b)=>a[1].localeCompare(b[1]))],true);
    field("landmark","Landmark","checkbox",true);
  }
  if (["address","plot","road"].includes(type)) section("identity",type==="road"?"Road type and name":"Place details",{open:true});
  if (type==="road") {
    field("oneWay","Driving direction",[["","Two-way"],["forward","One-way · start to end"],["reverse","One-way · end to start"]],true,{oneWay:f.oneWay || ""});
    field("access","Access rules",choices(["Public","Private","Closed"]),true,{access:f.access || "Public"});
    field("status","Status",choices(["Planned","Under construction","Open","Closed"]));
    if (!plan()) field("visible","Show publicly after publishing","checkbox",true);
    section("road-access","Direction, access and status",{open:true});
    field("width","Default width (blocks)","number");
    section("road-geometry","Segments and nodes",{open:segment!==wholeRoad,extra:'<div class="road-geometry-controls"></div>'});
  }
  if (type==="address") {
    plots=plotChoices(f,all.filter(x=>x.type==="plot"));
    field("plot","Land plot",[["","Choose…"],...plots.map(p=>[p.id,p.label])],true);
  }
  if (type==="plot") districtField();
  if (["plot","address"].includes(type)) field("zoning","Zoning",[["","Not set"],...choices(Object.keys(zones))],true);
  if (lot) {
    field("use","Land use","text",true,lot);
    field("status","Plot status","text",false,lot);
    if (!plan()) field("visible","Show plot publicly after publishing","checkbox",true,lot);
    if (!plan() && !viewing) fields.push('<small class="wide">Public plots automatically show their zoning in Map view.</small>');
  }
  if (["plot","address"].includes(type)) {
    const plotSummary=lot?[title(lot),lot.visible?"Public plot":"Private plot"].filter(Boolean).join(" · "):"";
    const sharedPlot=entrances.length>1?`<p class="muted">City and zoning are shared. Plot name and owner follow ${esc(title(entrances[0]))}.</p>`:"";
    const unlink=combined && !viewing?'<p class="muted">Clear Land plot to separate the address and plot.</p>':"";
    section("plot","Plot",{open:true,summary:plotSummary,
      extra:sharedPlot+unlink});
  }
  if (type==="address") {
    const stationLink=addressDoor(f.id);
    roadLink("approach","Approach road","Use linked street");
    if (stationLink) fields.push(`<small class="wide">Station entrance · ${esc(stationLink.station.en)} · ${esc(stationLink.door.name)}</small>`);
    else field("station","Station entrance",[["","None"],...data.transit.stations.map(s=>[s.id,s.en])],true,{station:stationId(f)});
    field("access","Access rules",choices(["Public","Private","Closed"]),true,{access:f.access || "Public"});
    if (!viewing) fields.push('<div class="wide address-coordinates">');
    for (const k of ["x","y","z"]) field(k,k.toUpperCase(),"number");
    if (!viewing) fields.push("</div>");
    section("routing","Routing and location",{extra:viewing?"":'<button id="relocate">Place entrance</button>'+
      (stationLink && !plan()?'<button id="editLinkedEntrance">Edit station entrance</button>':"")});
  }
  if (type==="plan") field("purpose","Purpose","text",true);
  if (borders.includes(type)) field("code","Code");
  if (type==="river") field("width","River width in blocks","number",true);
  if (type==="water") field("category","Water type",choices(waterTypes),true);
  if (type==="country") {
    field("international","International zone","checkbox",true);
    field("color","Border color","color");
  }
  if (type==="district" || f.international)
    field("country",f.international?"Host country":"Parent country",[["","Choose…"],...all.filter(x=>x.type==="country" && !x.international && x.id!==f.id).map(x=>[x.id,title(x)])],true);
  if (type==="zone") {
    field("category","Zoning",choices(Object.keys(zones)),true);
    field("reserved","Reserved for future use","checkbox",true);
    if (viewing) field("notes","Planning notes");
    else fields.push(`<label class="wide">Planning notes<textarea data-key="notes">${esc(f.notes)}</textarea></label>`);
  }
  if (!plan() && !["address","plot","road"].includes(type)) field("visible","Show publicly after publishing","checkbox",true);
  section("details","Details",{open:true});
  const info=[];
  if (type==="road" && f.oneWay) info.push("For a median, draw each side separately. Connect only at openings and turns.");
  if (combined) info.push(plotLabel(lot),size(lot));
  if (polygons.includes(type)) info.push(size(f));
  if (type==="plot" || type==="address") {
    const points=rings(lot || f)[0];
    if (points) for (const d of all.filter(x=>x.type==="district")) {
      if (within(points,d.points)) info.push("District · "+title(d));
    }
  }
  const related=entrances.filter(a=>a!==f);
  const links=related.length ? `<div class="related">${related.map(x=>
    `<button data-related="${esc(x.id)}">${viewing?"View":"Edit"} ${x.type==="plot"?"plot":"address"} · ${esc(title(x))}</button>`
  ).join("")}</div>` : "";
  panel.onclick=e=>{
    const button=e.target.closest("[data-related]");
    if (button) select(button.dataset.related,true);
  };
  if (type==="zone") info.push(...all.filter(x=>x.type==="plot" && within(x.points,f.points)).map(title));
  if (viewing && !plan() && type!=="address") info.push(f.visible?"Public after publishing":"Private");
  const featureName=record=>record.name?.trim() || record.nameTh?.trim() || heading;
  const addressLine=record=>[[record.no,record.street || record.streetTh].filter(Boolean).join(" "),record.city].filter(Boolean).join(", ");
  const relatedHeading=links?"Related features":viewing?"Record details":"Record details and actions";
  panel.innerHTML=`<div class="inspector-heading"><div class="spread"><div><h2 id="featureName">${esc(featureName(f))}</h2>
    <small id="featureType" ${featureName(f)===heading && !proposed(f)?"hidden":""}>${esc(proposed(f)?"Proposed · "+heading:heading)}</small></div><button id="done">${viewing?"Close":"Done"}</button></div>
    ${type==="address"?`<p id="addressLine" ${addressLine(f)?"":"hidden"}>${esc(addressLine(f))}</p>`:""}</div>
    ${plan() && type!=="plan" && !viewing ? `<p class="muted">${proposed(f)?"Private proposal":"Editing creates a private proposal."}</p>`:""}
    ${sections.join("")}
    <details data-section="related" ${previousSections.get("related") || (!previousSections.has("related") && related.length)?"open":""}>
    <summary>${relatedHeading}</summary>
    ${links}<small>${esc(f.id)}</small>
    ${info.length?`<p class="muted">${info.map(esc).join(" · ")}</p>`:""}
    ${viewing?"":`<div class="row" id="featureActions">${["country","water"].includes(type)?'<button id="island">Add island</button>':""}
    ${plan() && f!==plan() && base().some(x=>x.id===f.id) && !f.removed?'<button id="proposeRemoval" class="danger">Propose removal</button>':""}
    ${!plan() || proposed(f) || f===plan()?`<button id="remove" class="danger">${combined?"Remove address":"Remove"}</button>`:""}</div>`}</details>`;
  $("done").onclick=()=>select("");
  if (type==="road") roadControls(f,panel);
  if (viewing) return;
  const samples={
    placeIcon:value=>placeIcon({name:current().name,placeIcon:value}) || "●",
    roadType:roadType=>roadStyle({roadType}),
    oneWay:value=>({forward:"→",reverse:"←"})[value] || "↔",
    zoning:value=>({color:zones[value]}),
    category:value=>({color:type==="water"?colors.water:zones[value]}),
    use:value=>({color:zones[value]}),
    status:value=>({color:({"Planned":"#abbbcf","Under construction":"#f1b24b","Open":"#28ae80","Closed":"#bd455c"})[value]}),
    access:value=>({Public:"○",Private:"◆",Closed:"⛔"})[value],
    country:value=>({color:all.find(x=>x.id===value)?.color}),
    road:value=>value?roadStyle(all.find(x=>x.id===value) || {}):"–",
    approach:value=>value?roadStyle(all.find(x=>x.id===value) || {}):"–"
  };
  const search={
    road:value=>roadSearch.get(value),
    approach:value=>roadSearch.get(value),
    placeIcon:value=>value,
    station:value=>[
      data.transit.stations.find(s=>s.id===value)?.th,
      ...data.transit.lines.flatMap(line=>line.stops.filter(stop=>stop.st===value)
        .flatMap(stop=>[line.name,line.code,line.code+stop.n]))
    ].filter(Boolean).join(" "),
    plot:value=>plots?.find(p=>p.id===value)?.search
  };
  for (const el of panel.querySelectorAll("select[data-key],input[data-key=use]")) {
    const key=el.dataset.key;
    if (key.endsWith("Section")) previewPicker(el,el.closest("label").firstChild.textContent,samples.road);
    if (Object.hasOwn(samples,key) || Object.hasOwn(search,key))
      previewPicker(el,el.closest("label").firstChild.textContent,samples[key],Object.keys(zones),search[key]);
  }
  if ($("ownerPreset")) $("ownerPreset").onchange=e=>{
    if (e.target.value!=="government") return;
    const record=type==="plot" ? entrances[0] || f : f;
    checkpoint();
    const target=editable(record);
    const before={...target};
    target.owner="Frozen Server 2 Federal Government";
    target.ownerTh="รัฐบาลกลาง Frozen Server 2";
    if (target.plot) {
      const group=items().filter(x=>x.id===target.plot || x.plot===target.plot);
      syncPlots(group,group.filter(x=>kind(x)==="address"),[before],editable);
    }
    refresh();
  }
  if ($("relocate")) $("relocate").onclick=()=>{
    start("address");
    drawing.relocate=f.id;
  };
  if ($("editLinkedEntrance")) $("editLinkedEntrance").onclick=()=>{
    const {station,door}=addressDoor(f.id);
    const line=data.transit.lines.find(l=>l.stops.some(s=>s.st===station.id && s.door===door.id)) ||
      data.transit.lines.find(l=>l.stops.some(s=>s.st===station.id));
    if (!line) return message("Add this station to a line before editing its entrance.");
    railCode=line.code;
    stopIndex=line.stops.findIndex(s=>s.st===station.id);
    railDoorId=door.id;
    openRail();
  };
  if ($("island")) $("island").onclick=()=>start(type,false,true);
  const outline=lot || f;
  if (polygons.includes(outline.type) || outline.type==="river") {
    const add=document.createElement("button");
    add.id="addVertex";
    add.textContent="Add point";
    add.onclick=()=>{
      start(outline.type);
      drawing.outline=outline.id;
      tools();
    };
    $("featureActions").prepend(add);
  }
  if (lot && !combined && !lot.removed) {
    const available=all.filter(a=>kind(a)==="address");
    const label=document.createElement("label");
    label.innerHTML="Assign existing address<select>"+options([["","Choose an address"],...available.map(a=>[a.id,title(a)+" · "+(a.city || "")])],"")+"</select>";
    panel.querySelector('[data-section="plot"]').append(label);
    label.querySelector("select").onchange=e=>{
      const address=available.find(a=>a.id===e.target.value);
      if (!address) return;
      checkpoint();
      const target=editable(address);
      const before={...target};
      target.plot=lot.id;
      const group=items().filter(x=>x.id===lot.id || x.id===before.plot || x.plot && [lot.id,before.plot].includes(x.plot));
      syncPlots(group,group.filter(x=>kind(x)==="address"),[before],editable);
      select(target.id);
    };
  }
  if ($("proposeRemoval")) $("proposeRemoval").onclick=()=>{
    checkpoint();
    editable(f).removed=true;
    select("");
  };
  if ($("remove")) $("remove").onclick=async()=>{
    const description=f===plan()?"This removes the plan and all its proposals.":"You can undo this until you save.";
    if (!await ui.confirm(description,{title:"Remove “"+title(f)+"”?",ok:"Remove",danger:true})) return;
    checkpoint();
    if (f===plan()) {
      data.plans=data.plans.filter(p=>p!==f);
      planId="";
    } else if (plan()) plan().items=plan().items.filter(x=>x!==f);
    else if (type==="address") data.addresses=data.addresses.filter(x=>x!==f);
    else data.features=data.features.filter(x=>x!==f);
    select("");
    message("Removed “"+title(f)+"”.","ok");
  };
  for (const el of panel.querySelectorAll("[data-key]")) {
    let recorded=false;
    el.oninput=()=>{
      if (!recorded) { checkpoint(); recorded=true; }
      changed();
      const key=el.dataset.key.replace(/Section$/,"");
      const record=combined && ["use","status","visible"].includes(key) ? lot : f;
      const target=editable(byId(record.id));
      const before={...target};
      if (el.type==="number" && !el.value) delete target[key];
      else target[key]=el.type==="number"?Number(el.value):el.type==="checkbox"?el.checked:el.value;
      if (key==="international" && !target.international) {
        delete target.international;
        delete target.country;
      }
      if (key==="name" && type==="address") panel.querySelector("[data-key=placeIcon]").updatePreview();
      if (key==="road" && target.road) {
        const road=all.find(x=>x.id===target.road);
        if (road.name?.trim()) target.street=road.name;
        if (road.nameTh?.trim()) target.streetTh=road.nameTh;
      }
      if (["street","streetTh"].includes(key) && all.find(x=>x.id===target.road)?.[key==="street"?"name":"nameTh"]?.trim()) {
        delete target.road;
        const linked=panel.querySelector('[data-key="road"]');
        linked.value="";
        linked.updatePreview();
        panel.querySelector("[data-key=roadSection]")?.closest("label").remove();
      }
      if (kind(target)==="address" && (target.plot || before.plot)) {
        const group=items().filter(x=>x.id===target.plot || x.id===before.plot || x.plot && [target.plot,before.plot].includes(x.plot));
        syncPlots(group,group.filter(x=>kind(x)==="address"),[before],editable);
        if (key==="plot") selected=target.id;
      }
      if (key==="name" || key==="nameTh") {
        $("featureName").textContent=featureName(target);
        $("featureType").hidden=featureName(target)===heading && !proposed(target);
      }
      if (type==="address") {
        $("addressLine").textContent=addressLine(target);
        $("addressLine").hidden=!$("addressLine").textContent;
      }
      list();
      paint();
    };
    el.onblur=()=>{recorded=false;};
    el.onchange=()=>{
      if (type==="address" && ["x","z"].includes(el.dataset.key)) {
        detectDistrict(editable(byId(f.id)));
        list();
        inspector();
      }
      if (type==="road" && !plan()) {
        syncRoads(data.features,data.addresses);
        list();
      }
      if (el.tagName==="SELECT" || el.type==="checkbox") inspector();
      scheduleChecks();
      planControls();
    };
  }
}
function crossingsFor(road) {
  if (diagnostics) return diagnostics.connections;
  // Right-click can precede the worker response. Only inspect this road and
  // its neighbors, in their original order, so Join is immediately available.
  const local=nearbyFeatures(shapeOf(road),3).filter(f=>f.type==="road" && !f.removed);
  return roadConnections(local,road);
}

let checkFrame,checkTimer,checkWorker,pendingCheck,workerFailed=false;
function scheduleChecks() {
  if (diagnostics) {
    if (diagnostics.viewing!==viewing) showChecks();
    return;
  }
  if (pendingCheck?.revision===checkRevision) return;
  $("count").textContent="Checks · Updating…";
  $("errors").replaceChildren();
  $("errors").onclick=null;
  clearTimeout(checkTimer);
  checkFrame ??= requestAnimationFrame(()=>{
    checkFrame=null;
    checkTimer=setTimeout(runChecks,80);
  });
}
function checkInput() {
  // Do not send undo history, plan baselines or the transit network.
  const features=items().map(f=>({
    id:f.id,type:kind(f),label:title(f),removed:f.removed,proposed:proposed(f),
    points:f.points,islands:f.islands,x:f.x,z:f.z,segments:f.segments,width:f.width,
    junctions:f.junctions,access:f.access,approach:f.approach,road:f.road,plot:f.plot,
    country:f.country,international:f.international,category:f.category,city:f.city,name:f.type==="district"?f.name:undefined
  }));
  return {features,boundary:plan()?.points};
}
function finishChecks({revision,result}) {
  if (pendingCheck?.revision!==revision) return;
  const {start}=pendingCheck;
  pendingCheck=null;
  if (revision!==checkRevision) return;
  // Workers return IDs. Join must edit the current objects, never worker copies.
  const records=scene?.byId ?? new Map(items().map(f=>[f.id,f]));
  const connections=result.connections.map(c=>({...c,a:records.get(c.a),b:records.get(c.b)}));
  diagnostics={connections,warnings:result.warnings};
  showChecks();
  performance.clearMeasures("land:checks");
  performance.measure("land:checks",{start});
}
const fallbackOutline=createOutlineChecker();
function fallbackChecks(error) {
  checkWorker?.terminate();
  checkWorker=null;
  workerFailed=true;
  console.warn("Land checks worker unavailable. Running checks locally.",error);
  if (pendingCheck?.revision===checkRevision)
    finishChecks({revision:checkRevision,result:checkLand(checkInput(),fallbackOutline)});
  else pendingCheck=null;
}
function runChecks() {
  const revision=checkRevision;
  if (diagnostics || pendingCheck?.revision===revision) return;
  // A long-running obsolete job must not delay the newest revision.
  if (pendingCheck) {
    checkWorker?.terminate();
    checkWorker=null;
  }
  pendingCheck={revision,start:performance.now()};
  const input=checkInput();
  if (workerFailed) return finishChecks({revision,result:checkLand(input,fallbackOutline)});
  try {
    if (!checkWorker) {
      const worker=checkWorker=new Worker(new URL("./geometry.mjs",import.meta.url),{type:"module"});
      worker.onmessage=e=>finishChecks(e.data);
      worker.onerror=worker.onmessageerror=e=>{
        if (worker===checkWorker) fallbackChecks(e);
      };
    }
    checkWorker.postMessage({revision,input});
  } catch (error) {
    fallbackChecks(error);
  }
}
function showChecks() {
  const {warnings,connections}=diagnostics;
  diagnostics.viewing=viewing;
  $("count").textContent="Checks · "+(warnings.length+connections.length);
  const buttons=connections.map(({a,b,point,near},i)=>`<p>${near?"Near miss":"Crossing"} · ${esc(title(a))} / ${esc(title(b))} at ${point.join(", ")}
    <button data-locate="${i}">Locate</button> ${viewing?"":`<button data-join="${i}">${near?"Snap & join":"Join"}</button>`}</p>`);
  $("errors").innerHTML=buttons.join("")+warnings.map(w=>`<p>${esc(w)}</p>`).join("") || "No issues found.";
  $("errors").onclick=e=>{
    const {locate,join}=e.target.dataset;
    const pair=connections[locate ?? join];
    if (!pair) return;
    if (locate!==undefined) {
      fit([pair.point]);
      return select(pair.a.id,false,pair.i);
    }
    if (viewing) return;
    joinCrossing(pair);
  };
}
function joinCrossing(pair) {
    const copies=joinRoads(pair);
    if (!copies) return message("Move the endpoints closer before joining these roads.");
    checkpoint();
    for (const [i,road] of [pair.a,pair.b].entries()) Object.assign(editable(road),copies[i]);
    select(pair.a.id);
    message("Junction added. Save to keep the connection.","ok");
}
function planControls() {
  $("plans").innerHTML=options([["","Map draft"],...data.plans.map(p=>[p.id,"Private · "+p.name])],planId);
  $("planActions").hidden=!plan();
  $("comparisonHint").textContent=plan()?$("comparison").selectedOptions[0].textContent+" · "+plan().name:"";
  if (plan()) $("total").textContent=size(plan())+" · "+plan().items.length+(plan().items.length===1?" proposal":" proposals");
}
function privateWater() {
  return data.features.filter(f=>["river","water"].includes(f.type) && !f.visible);
}
$("showWater").onclick=()=>{
  const hidden=privateWater();
  if (viewing || plan() || !hidden.length) return;
  checkpoint();
  for (const f of hidden) f.visible=true;
  refresh();
  message("Water marked public. Save changes, then publish drafts to update the live map.","ok");
};
function refresh() {
  const hidden=privateWater();
  $("privateWater").hidden=viewing || !!plan() || !hidden.length;
  $("waterVisibility").textContent=hidden.length+" private water "+(hidden.length===1?"feature":"features");
  renderRailEditor();
  planControls();
  inspector();
  list();
  scheduleChecks();
  tools();
  paint();
}
$("comparison").onchange=()=>{
  invalidate();
  if (comparison()==="current") setMode(true);
  select("");
};
$("plans").onchange=()=>{
  invalidate();
  $("comparison").value="proposed";
  planId=$("plans").value;
  select("");
  fitWorld();
};
$("boundary").onclick=()=>select(planId,true);
$("duplicate").onclick=async()=>{
  const copy=structuredClone(plan());
  const name=(await ui.prompt("Choose a name for the copy.",{
    title:"Duplicate area plan",value:copy.name+" copy",ok:"Duplicate",required:true
  }))?.trim();
  if (!name) return;
  checkpoint();
  copy.name=name;
  copy.id=uid();
  const existing=new Set(base().map(f=>f.id));
  const replacements=new Map(copy.items.filter(f=>!existing.has(f.id)).map(f=>[f.id,uid()]));
  for (const f of copy.items) {
    const generated=f.type==="plot" && f.name===plotLabel(f);
    for (const key of ["id","plot","road","approach","country"]) {
      if (replacements.has(f[key])) f[key]=replacements.get(f[key]);
    }
    if (generated) delete f.name;
  }
  data.plans.push(copy);
  planId=copy.id;
  select(planId);
  message("Created “"+name+"”. Save changes to keep it.","ok");
};
function reviewPlan() {
  const existing=new Map(base().map(f=>[f.id,f]));
  const proposals=new Map(plan().items.map(f=>[f.id,f]));
  const plotName=id=> {
    const plot=proposals.get(id) || existing.get(id);
    return plot ? title(plot)+" ("+plotLabel(plot)+")" : "Unassigned";
  };
  const groups=new Map();
  for (const f of plan().items) {
    const before=existing.get(f.id);
    const action=f.removed?"Remove":before?"Change":"Add";
    const record=structuredClone(f);
    delete record.original;
    delete record.removed;
    if (record.type==="address") delete record.type;
    const alreadyApplied=f.removed ? !before : JSON.stringify(record)===JSON.stringify(before);
    const changed=f.original && (!before || fingerprint(before)!==f.original) && !alreadyApplied;
    let detail="";
    if (f.type==="address" && before?.plot!==f.plot && !f.removed) {
      detail=plotName(before?.plot)+" → "+plotName(f.plot);
    }
    groups.set(f.id,{f,record,action,detail,changed,alreadyApplied});
  }
  return groups;
}
function dependencies(groups,ids) {
  for (const id of ids) {
    const {f}=groups.get(id);
    if (f.removed) continue;
    for (const key of ["road","approach","plot","country"]) if (groups.has(f[key])) ids.add(f[key]);
    for (const {f:other} of groups.values()) {
      if (other.removed) continue;
      if (other.plot===id) ids.add(other.id);
      if (f.junctions?.some(j=>j && other.junctions?.includes(j))) ids.add(other.id);
    }
  }
}
$("apply").onclick=()=>{
  const groups=reviewPlan();
  const list=$("reviewList");
  list.innerHTML=[...groups.values()].map(({f,action,detail,changed,alreadyApplied})=>
    `<label><input type="checkbox" value="${esc(f.id)}" ${alreadyApplied?"disabled":""}>
    ${action} ${types[f.type]} · ${esc(title(f))}
    ${detail?"<br>"+esc(detail):""}
    ${alreadyApplied?" · Already applied":changed?" · Draft changed since proposal":""}</label>`
  ).join("") || "Draw a proposal first.";
  const checked=()=>new Set([...list.querySelectorAll(":checked")].map(el=>el.value));
  list.onchange=()=>{
    const ids=checked();
    dependencies(groups,ids);
    for (const el of list.querySelectorAll("input")) el.indeterminate=ids.has(el.value) && !el.checked && !el.disabled;
  };
  $("accept").onclick=async()=>{
    const ids=checked();
    dependencies(groups,ids);
    for (const id of ids) if (groups.get(id).alreadyApplied) ids.delete(id);
    if (!ids.size) return;
    const selectedChanges=[...ids].map(id=>groups.get(id));
    const conflicts=selectedChanges.filter(c=>c.changed);
    if (conflicts.length && !await ui.confirm(conflicts.map(c=>title(c.f)).join(", "),
      {title:"Replace newer draft changes?",ok:"Replace",danger:true})) return;
    const next=structuredClone(data);
    for (const {f,record} of selectedChanges) {
      const records=f.type==="address"?next.addresses:next.features;
      const i=records.findIndex(x=>x.id===f.id);
      if (f.removed) {
        if (i>=0) records.splice(i,1);
      } else if (i<0) records.push(record);
      else records[i]=record;
    }
    const present=new Set(next.features.map(f=>f.id));
    for (const item of [...next.addresses,...next.features]) {
      if (["plot","road","country","approach"].some(k=>item[k] && !present.has(item[k]))) {
        return ui.alert("Relink "+title(item)+" before applying this selection.",{title:"Missing linked feature",error:true});
      }
    }
    checkpoint();
    syncRoads(next.features,next.addresses);
    syncPlots(next.features,next.addresses,data.addresses);
    const applied=next.plans.find(p=>p.id===planId);
    for (const proposal of applied.items) {
      if (!ids.has(proposal.id)) continue;
      const draft=[...next.features,...next.addresses].find(f=>f.id===proposal.id);
      if (draft) proposal.original=fingerprint(draft);
    }
    data=next;
    $("review").close();
    planId="";
    $("comparison").value="proposed";
    select(selectedChanges.find(c=>!c.f.removed)?.f.id || "",true);
    message("Applied "+ids.size+(ids.size===1?" change.":" changes.")+" Review and save the draft.","ok");
  };
  $("review").showModal();
};
$("back").onclick=()=>$("review").close();

$("import").onclick=()=>$("importer").showModal();

const waterDialog=$("waterDialog"), waterCanvas=$("waterCanvas");
const preset=new Blob([$("waterPreset").textContent+"\n"],{type:"text/plain"});
$("waterDownload").href=URL.createObjectURL(preset);
let waterWorker,waterPreview;
function resetWater() {
  waterWorker?.terminate();
  waterWorker=null;
  waterPreview=null;
  $("waterDetect").disabled=false;
  $("waterStatus").textContent="";
  waterCanvas.hidden=$("waterOptions").hidden=$("waterAll").hidden=$("waterNone").hidden=true;
}
$("openWater").onclick=()=>{
  if (plan() || drawing || railAction) {
    $("importer").close();
    return message("Switch to Map draft and finish drawing or placing stations first.");
  }
  $("importer").close();
  if (!$("waterLine").value && world) $("waterLine").value=mapImport.bounds(world).line;
  waterDialog.showModal();
};
$("waterCancel").onclick=()=>waterDialog.close();
waterDialog.onclose=resetWater;
function waterMethod() {
  resetWater();
  const method=$("waterMethod").value;
  $("biomeSettings").hidden=method==="surface";
  $("waterGuide").hidden=$("surfaceLabel").hidden=$("iceLabel").hidden=method==="biome";
  $("gapLabel").hidden=method!=="combined";
  $("biomeNote").textContent=method==="biome"
    ?"Biome boundaries continue under bridges but can include dry banks and reclaimed land. Man-made canals may be missing."
    :"Keep visible water in river and ocean biomes. Fill short horizontal or vertical breaks between wet blocks in the same biome. Reduce the gap to protect narrow islands.";
}
$("waterMethod").onchange=waterMethod;
waterMethod();
for (const id of ["waterFile","waterLine","waterMin","waterIce","biomeFile","waterGap","waterKind"]) $(id).oninput=resetWater;
function drawWaterPreview() {
  const {features,chosen,paths,small,skipped,duplicates}=waterPreview;
  const c=waterCanvas.getContext("2d");
  c.clearRect(0,0,waterCanvas.width,waterCanvas.height);
  paths.forEach((path,i)=>{
    c.fillStyle=!chosen.has(i)?"#aab5c2":features[i].category==="River"?"#55c5ed":features[i].category==="Ocean"?"#11548f":"#248ac6";
    c.fill(path,"evenodd");
  });
  const counts=$("waterMethod").value==="surface"?"":["River","Ocean"].map(category=>{
    const n=features.filter(f=>f.category===category).length;
    return n+" "+category.toLowerCase()+(n===1?"":"s")+" · ";
  }).join("");
  $("waterStatus").textContent=counts+chosen.size+" of "+features.length+" selected · "+small+" below minimum · "+duplicates+" exact duplicates"+
    (skipped?" · "+skipped+" complex outlines skipped. Export smaller sections.":"");
  $("waterApply").disabled=!chosen.size;
  $("waterApply").textContent="Add "+chosen.size+" to map draft";
}
$("waterAll").onclick=()=>{
  waterPreview.chosen=new Set(waterPreview.features.keys());
  drawWaterPreview();
};
$("waterNone").onclick=()=>{waterPreview.chosen.clear();drawWaterPreview();};
waterCanvas.onclick=e=>{
  const {paths,chosen}=waterPreview;
  const rect=waterCanvas.getBoundingClientRect();
  const c=waterCanvas.getContext("2d");
  const i=paths.findLastIndex(p=>c.isPointInPath(p,(e.clientX-rect.left)*waterCanvas.width/rect.width,
    (e.clientY-rect.top)*waterCanvas.height/rect.height,"evenodd"));
  if (i<0) return;
  if (chosen.has(i)) chosen.delete(i); else chosen.add(i);
  drawWaterPreview();
};
$("waterDetect").onclick=()=>{
  resetWater();
  const status=$("waterStatus"),method=$("waterMethod").value;
  const file=method!=="biome" && $("waterFile").files[0];
  const biome=method!=="surface" && $("biomeFile").files[0];
  const gap=Number($("waterGap").value),kind=$("waterKind").value;
  const box=mapImport.parseLine($("waterLine").value);
  const min=Number($("waterMin").value);
  if ([file,biome].some(f=>f!==false && (!f || f.type!=="image/png" || f.size>200*1024*1024)))
    return status.textContent="Choose each required PNG up to 200 MB.";
  if (method==="combined" && (!Number.isInteger(gap) || gap<0 || gap>64)) return status.textContent="Use a gap of 0 to 64 blocks.";
  if (!box) return status.textContent="Enter both corners from the Rendered line, with minimums first.";
  if (!Number.isSafeInteger(min) || min<1) return status.textContent="Enter a whole number of at least 1 block².";
  box.min=min;
  const worker=waterWorker=new Worker(new URL("./water.mjs",import.meta.url),{type:"module"});
  $("waterDetect").disabled=true;
  status.textContent="Tracing shorelines…";
  worker.onerror=()=>{
    resetWater();
    status.textContent="Could not process the image. Try a smaller PNG in a current browser.";
  };
  worker.onmessage=({data:result})=>{
    resetWater();
    if (result.error) return status.textContent=result.error;
    const key=f=>JSON.stringify([f.points,f.islands]);
    const existing=new Set(data.features.filter(f=>f.type==="water").map(key));
    const features=result.features.filter(f=>!existing.has(key(f)));
    const duplicates=result.features.length-features.length;
    if (!features.length) {
      status.textContent="No new water. "+duplicates+" exact duplicates, "+result.small+" below minimum, "+result.skipped+" too complex. Check the export colors or try a smaller area.";
      return;
    }
    waterCanvas.width=1200;
    waterCanvas.height=540;
    const {x0,z0,bw,bh}=box;
    const scale=Math.min(1180/bw,520/bh);
    const paths=features.map(f=>{
      const path=new Path2D();
      for (const ring of rings(f)) {
        ring.forEach(([x,z],i)=>path[i?"lineTo":"moveTo"](600+(x-x0-bw/2)*scale,270+(z-z0-bh/2)*scale));
        path.closePath();
      }
      return path;
    });
    waterPreview={...result,features,paths,duplicates};
    $("waterGuide").open=false;
    waterCanvas.hidden=$("waterOptions").hidden=$("waterAll").hidden=$("waterNone").hidden=false;
    $("waterAll").click();
    $("waterApply").scrollIntoView({block:"nearest"});
  };
  worker.postMessage({file,biome,kind,gap,box,ice:$("waterIce").checked});
};
$("waterApply").onclick=()=>{
  const {features,chosen}=waterPreview;
  const added=features.filter((f,i)=>chosen.has(i)).map(f=>({...f,id:uid(),visible:$("waterPublic").checked}));
  if (!added.length) return;
  if (new Blob([JSON.stringify({...data,features:[...data.features,...added]})]).size>7900000)
    return $("waterStatus").textContent="Too much geometry for a draft. Select fewer areas.";
  checkpoint();
  data.features.push(...added);
  active.add("water");
  $("layers").querySelector('[value="water"]').checked=true;
  if ($("basemap").value==="imagery") $("basemap").value="hybrid";
  waterDialog.close();
  select("");
  fit(added[0].points);
  message("Added "+added.length+(added.length===1?" water feature.":" water features.")+" Review the map and use Save changes to keep your edits.","ok");
};
$("dismiss").onclick=()=>$("importer").close();
$("preview").onclick=async()=>{
  const file=$("image").files[0];
  const error=$("imageError");
  error.textContent="";
  if (!file) return error.textContent="Choose an image first.";
  if (!worldImport.validate()) return;
  const {x0,z0,bw,bh}=mapImport.parseLine($("line").value);
  const scale=+$("scale").value;
  const photo=$("photo");
  const url=URL.createObjectURL(file);
  photo.src=url;
  try { await photo.decode(); }
  catch { return error.textContent="Unable to read this image."; }
  finally { URL.revokeObjectURL(url); }
  if (photo.naturalWidth!==bw*scale || photo.naturalHeight!==bh*scale)
    return error.textContent="Expected "+bw*scale+" × "+bh*scale+" pixels. Check the scale and corners.";
  imageOptions={x0,z0,bw,bh,scale,worldScale:Number($("detail").value)};
  error.textContent="";
  $("importer").close();
  $("previewBar").hidden=photo.hidden=false;
  $("import").disabled=true;
  $("viewMode").disabled=true;
  $("compare").textContent="Show current";
  $("resolution").textContent="Preview "+scale+":1";
  fitWorld();
};
$("compare").onclick=()=>{
  const photo=$("photo");
  photo.hidden=!photo.hidden;
  $("resolution").textContent=photo.hidden?currentResolution:"Preview "+imageOptions.scale+":1";
  $("compare").textContent=photo.hidden?"Show replacement":"Show current";
};
$("closeImage").onclick=()=>{
  imageOptions=null;
  $("resolution").textContent=currentResolution;
  $("photo").removeAttribute("src");
  $("previewBar").hidden=$("photo").hidden=true;
  $("import").disabled=false;
  $("viewMode").disabled=false;
  paint();
};
$("upload").onclick=async()=>{
  if (dirty || drawing) return message("Save your changes and finish drawing before replacing the world.");
  document.querySelector("main").inert=true;
  $("workspace").inert=true;
  $("save").disabled=true;
  const dismissProgress=ui.toast("Generating world tiles. Keep this page open.",{ms:0});
  try {
    const res=await workspaceFetch(api+"world-tiles?options="+encodeURIComponent(JSON.stringify(imageOptions)),
      {method:"POST",body:$("image").files[0]});
    const result=await res.json();
    if (!res.ok) return message(result.errors.join(" "));
    if (result.skipped.length) await ui.alert(mapImport.summary(result),{title:"Check skipped city maps"});
    ui.reload(mapImport.summary(result));
  } catch { message("Could not confirm the world import. Check workspace history."); }
  finally {
    dismissProgress();
    document.querySelector("main").inert=false;
    $("workspace").inert=false;
  }
};
fitWorld();
const initialId=new URLSearchParams(location.search).get("id");
if (initialId) setMode(false);
select(initialId || "",true);
