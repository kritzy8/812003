import {extensionsOf,trackPairs} from "./transit-topology.mjs?v=bc73f64a837b";
import {exitServesLine} from "./station-entrances.mjs?v=bc73f64a837b";
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
// Estimated Minecraft journey times, in blocks per second and seconds.
export const defaultRoutingSpeeds=Object.freeze({walk:4.3,drive:10,train:8});
export const validRoutingSpeed=value=>Number.isFinite(value) && value>0;
export function routingSpeeds(settings) {
  return Object.fromEntries(Object.entries(defaultRoutingSpeeds).map(([mode,speed])=>
    [mode,validRoutingSpeed(settings?.[mode])?settings[mode]:speed]));
}
const stopDelay=3, boardingDelay=6;
export const pin=a=>[a.x+.5,a.z+.5];
const accessible=a=>!["Private","Closed"].includes(a.access);
export function stationLocations(lines,position,editing=false) {
  const groups=new Map();
  for (const line of lines) for (const stop of line.stops) {
    if (!editing && stop.status!=="open") continue;
    const point=stop.entrance || position(stop.st);
    if (!point) continue;
    const key=stop.st+"@"+point.join();
    if (!groups.has(key)) groups.set(key,{id:stop.st,point,lines:[],tracks:[]});
    const group=groups.get(key);
    group.lines.push(line);
    if (stop.track) group.tracks.push({line,point:stop.track,entrance:point});
  }
  return [...groups.values()];
}
export function stationMarkers(lines,position,mainEntrance) {
  const stations=new Map();
  for (const entrance of stationLocations(lines,position)) {
    let group=stations.get(entrance.id);
    if (!group) {
      group={id:entrance.id,point:mainEntrance(entrance.id) || entrance.point,lines:[],tracks:[]};
      stations.set(entrance.id,group);
    }
    for (const line of entrance.lines) if (!group.lines.includes(line)) group.lines.push(line);
    group.tracks.push(...entrance.tracks);
  }
  return [...stations.values()];
}
export function railNetwork(stations,lines,addresses) {
  const stops=new Map(stations.map(s=>[s.id,{...s,entrances:[],lines:[]}]));
  for (const a of addresses) stops.get(a.station)?.entrances.push(a);
  const tracks=[];
  for (const line of lines) {
    const sequence=line.stops.filter(s=>s.status==="open" && stops.has(s.st));
    for (const s of sequence) stops.get(s.st).lines.push(line);
    // A closed section interrupts service. Never shortcut across unopened stops.
    for (const [a,b] of trackPairs(line)) {
      if (a.status!=="open" || b.status!=="open") continue;
      const from=stops.get(a.st),to=stops.get(b.st);
      const shuttle=b.ext && line.exts?.[b.ext]?.shuttle ? b.ext : undefined;
      if (from && to) tracks.push({from,to,line,via:b.via,shuttle});
    }
  }
  return {stops,tracks};
}

function projection(p,a,b) {
  const dx=b[0]-a[0],dz=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz || 1)));
  const point=[a[0]+t*dx,a[1]+t*dz];
  const side=dx*(p[1]-a[1])-dz*(p[0]-a[0])<0?0:1;
  return {point,t,d:distance(point,p),side};
}

// Only deliberately joined road vertices share a graph node.
export function directions(roads,rail,start,end,ride,drive=false,speeds) {
  if (!accessible(start) || !accessible(end)) return {error:"This entrance is private or closed."};
  const {walk:walkingSpeed,drive:drivingSpeed,train:trainSpeed}=routingSpeeds(speeds);
  const graph=new Map(), positions=new Map(),segments=[];
  function connect(a,b,info,blocks,direction,delay=0) {
    const pairs=direction==="forward"?[[a,b]]:direction==="reverse"?[[b,a]]:[[a,b],[b,a]];
    const speed=info.line?trainSpeed:drive && !info.estimate?drivingSpeed:walkingSpeed;
    const cost=blocks/speed+delay;
    for (const [from,to] of pairs) {
      if (!graph.has(from)) graph.set(from,[]);
      graph.get(from).push({from,to,cost,blocks,...info});
    }
  }
  for (const road of roads) {
    if (drive && ["Footpath","Pedestrian street","Cycleway","Steps"].includes(road.roadType)) continue;
    if (!accessible(road) || road.status && road.status!=="Open") continue;
    const vertices=road.points.map((p,i)=>{
      const junction=road.junctions?.[i];
      const index=i===road.points.length-1 && !distance(p,road.points[0]) ? 0 : i;
      const key=junction ? "j:"+junction+":"+p.join() : "r:"+road.id+":"+index;
      positions.set(key,p);
      return key;
    });
    for (let i=1;i<vertices.length;i++) {
      const a=vertices[i-1],b=vertices[i];
      segments.push({a,b,road,index:i-1,cuts:[{id:a,t:0},{id:b,t:1}]});
    }
  }
  const entries=new Set([start,end]);
  const platforms=new Map();
  if (ride) for (const station of rail.stops.values()) {
    const key="s:"+station.id;
    if (station.world) positions.set(key,station.world);
    const linkedAddresses=new Map(station.entrances.map(a=>[a.id,a]));
    const doorAddresses=new Map((station.doors || []).filter(d=>linkedAddresses.has(d.address))
      .map(d=>[d.point.join(),linkedAddresses.get(d.address)]));
    for (const a of station.entrances.filter(a=>accessible(a) && doorAddresses.get(pin(a).join())!==a)) {
      entries.add(a);
      if (!positions.has(key)) positions.set(key,pin(a));
      const walk=distance(pin(a),positions.get(key));
      connect(a,key,walk?{walk:station.en+" entrance"}:{station},walk);
    }
    // Keep one interchange identity while routing each service through its own platform.
    const doors=new Map();
    function addDoor(point) {
      const coord=point.join();
      if (!doors.has(coord)) {
        const [x,z]=point;
        const id="rail:"+station.id+":"+coord;
        const entry=doorAddresses.get(coord) ||
          [start,end].find(a=>a.id===id && distance(pin(a),point)===0) || {id,x:x-.5,z:z-.5};
        positions.set(entry,point);
        if (!positions.has(key)) positions.set(key,point);
        if (accessible(entry)) {
          entries.add(entry);
          for (const other of [key,...doors.values()].filter(accessible))
            connect(entry,other,{walk:"Station transfer"},distance(point,positions.get(other)));
        }
        doors.set(coord,entry);
      }
      return doors.get(coord);
    }
    const stationDoors=station.doors || [];
    for (const door of stationDoors) addDoor(door.point);
    for (const line of station.lines) {
      const stop=line.stops.find(s=>s.st===station.id);
      const platform=line.code+":"+station.id;
      const assigned=stop.entrance ? addDoor(stop.entrance) : key;
      const point=stop.track || positions.get(assigned);
      const eligible=stationDoors.filter(door=>exitServesLine(door,line.code)).map(door=>addDoor(door.point));
      // Legacy stops may have a mapped entrance without a reusable door record.
      if (!stationDoors.length || stop.entrance && !stationDoors.some(door=>door.point.join()===stop.entrance.join()))
        eligible.push(assigned);
      platforms.set(platform,{doors:[...new Set(eligible)].filter(accessible),point});
    }
  }
  for (const a of entries) {
    positions.set(a,pin(a));
    if (a.blockedRoad) continue;
    const link=a.approach || a.road;
    let best;
    for (const s of segments) {
      if (link && link!==s.road.id) continue;
      if (!link && ["Bridge","Tunnel"].includes(s.road.structures?.[s.index])) continue;
      const hit=projection(pin(a),positions.get(s.a),positions.get(s.b));
      const width=s.road.widths?.[s.index];
      let reach=width?.sides[hit.side] ?? (s.road.width || 1)/2;
      if (width?.gradual) {
        const previous=s.road.widths[s.index-1].sides[hit.side];
        reach=previous+(reach-previous)*hit.t;
      }
      // A dropped pin has no surveyed entrance. Show its approach separately.
      if (!link && !a.mapPoint && hit.d>reach+2) continue;
      if (!best || hit.d<best.d) best={...hit,s,reach};
    }
    if (!best) continue;
    if (drive && a.mapPoint && best.d>best.reach+16)
      return {error:"Choose a point closer to a drivable road."};
    const id="door:"+a.id;
    positions.set(id,best.point);
    best.s.cuts.push({id,t:best.t});
    connect(a,id,a.mapPoint ? {walk:a===start?"To "+best.s.road.name:"To destination",estimate:true} :
      {walk:"Entrance connection",estimate:drive || undefined},best.d);
  }
  for (const {road,cuts} of segments) {
    cuts.sort((a,b)=>a.t-b.t);
    for (let i=1;i<cuts.length;i++) {
      const a=cuts[i-1].id,b=cuts[i].id;
      connect(a,b,{walk:road.name},distance(positions.get(a),positions.get(b)),drive && road.oneWay);
    }
  }
  if (ride) {
    for (const {line,from,to,via,shuttle} of rail.tracks) {
      const platformKey=stop=>line.code+(shuttle?":"+encodeURIComponent(shuttle):"")+":"+stop.id;
      // Account for time getting onto the train each time a service is boarded.
      for (const stop of [from,to]) {
        const main=line.code+":"+stop.id;
        const platform=platformKey(stop);
        if (graph.has(platform)) continue;
        const {doors,point}=platforms.get(main);
        positions.set(platform,point);
        for (const door of doors) {
          const walk=point && positions.get(door)?distance(point,positions.get(door)):0;
          const access=walk?{walk:stop.en+" platform",platform:stop}:{platform:stop};
          connect(door,platform,access,walk,"forward",boardingDelay);
          connect(door,platform,access,walk,"reverse");
        }
        // A shuttle requires a change at its junction. With no separate
        // platform geometry, the transfer uses the existing station point.
        if (shuttle && graph.has(main)) connect(main,platform,{platform:stop},0,undefined,boardingDelay);
      }
      const forward=platformKey(from);
      const next=platformKey(to),startPoint=positions.get(forward),endPoint=positions.get(next);
      const points=[startPoint,...(via || []),endPoint].filter(Boolean);
      let length=0;
      for (let i=1;i<points.length;i++) length+=distance(points[i-1],points[i]);
      // Older stops can lack mapped coordinates; allow for an estimated span.
      if (!startPoint || !endPoint) length=Math.max(length,100);
      connect(forward,next,{line,via,forward,shuttle,fromStation:from,toStation:to},length,undefined,stopDelay);
    }
    for (const s of rail.stops.values()) for (const id of s.walk || []) {
      const a="s:"+s.id,b="s:"+id;
      if (positions.get(a) && positions.get(b)) connect(a,b,{walk:"Station transfer"},distance(positions.get(a),positions.get(b)));
    }
  }
  const costs=new Map([[start,0]]),previous=new Map(),pending=new Set([start]);
  while (pending.size) {
    let node;
    for (const id of pending) if (node===undefined || costs.get(id)<costs.get(node)) node=id;
    pending.delete(node);
    if (node===end) break;
    for (const edge of graph.get(node) || []) {
      const total=costs.get(node)+edge.cost;
      if (total>=(costs.get(edge.to) ?? Infinity)) continue;
      costs.set(edge.to,total);
      previous.set(edge.to,edge);
      pending.add(edge.to);
    }
  }
  let last=end;
  if (!previous.has(end)) {
    if (drive) return {error:"No connected driving route. Check one-way directions, junctions and access."};
    const reachable=[...previous.keys()].filter(k=>positions.get(k) && (typeof k!=="string" || /^(r|j|door|s):/.test(k)));
    reachable.sort((a,b)=>distance(positions.get(a),pin(end))-distance(positions.get(b),pin(end)));
    last=reachable[0];
    if (!last || !positions.get(last) || distance(positions.get(last),pin(end))>=distance(pin(start),pin(end)))
      return {error:"No connected route here. Check entrance links, junctions and open services."};
  }
  const path=[];
  for (let at=last;at!==start;) {
    const edge=previous.get(at);
    path.unshift(edge);
    at=edge.from;
  }
  const legs=[];
  let blocks=0,stops=0;
  for (const edge of path) {
    if (!edge.line && !edge.walk) continue;
    const a=positions.get(edge.from),b=positions.get(edge.to);
    const name=edge.shuttle || edge.line?.name || edge.walk;
    let leg=legs.at(-1);
    if (!leg || leg.name!==name || leg.line!==edge.line || leg.estimate!==edge.estimate || edge.walk && leg.points.length>1 && turns(leg.points,b)) {
      leg={name,line:edge.line,estimate:edge.estimate,points:[],blocks:0,stops:0};
      legs.push(leg);
    }
    if (a && leg.points.length===0) leg.points.push(a);
    if (edge.via) leg.points.push(...(edge.from===edge.forward?edge.via:[...edge.via].reverse()));
    if (b) leg.points.push(b);
    if (edge.line) {
      const [from,to]=edge.from===edge.forward ? [edge.fromStation,edge.toStation] : [edge.toStation,edge.fromStation];
      leg.board ??=from.en;
      leg.toward ??=to.en;
      leg.exit=to.en;
      leg.stops++;
      stops++;
    } else {
      const length=edge.blocks;
      leg.blocks+=length;
      blocks+=length;
    }
  }
  const gap=last!==end ? [positions.get(last),pin(end)] : null;
  return {legs,blocks,stops,gap,seconds:costs.get(last)};
}

function turns(points,next) {
  const [a,b]=points.slice(-2);
  const product=distance(a,b)*distance(b,next);
  return product>0 && ((b[0]-a[0])*(next[0]-b[0])+(b[1]-a[1])*(next[1]-b[1])) < .8*product;
}

// Only snap to the span that contains this stop in service order. Never
// substitute a neighboring loop section just because it is geographically close.
export function stationSnap(line,stop,position,point,tolerance) {
  const existing=trackSegments(line,position,true);
  let spans=existing.filter(t=>t.from===stop || t.to===stop);
  if (!spans.length) {
    const candidate={...stop,pendingTrack:false,track:point};
    const trial=trackSegments({...line,stops:line.stops.map(s=>s===stop?candidate:s)},position,true);
    const from=trial.find(t=>t.to===candidate)?.from;
    const to=trial.find(t=>t.from===candidate)?.to;
    spans=existing.filter(t=>t.from===from && t.to===to);
  }
  let best;
  for (const {points} of spans) for (let i=1;i<points.length;i++) {
    const hit=projection(point,points[i-1],points[i]);
    if (hit.d<=tolerance && (!best || hit.d<best.d)) best=hit;
  }
  return best?.point.map(Math.round);
}

// Placing a previously unmapped stop splits the existing path. Only consider
// its neighbors in service order, even when a different track crosses here.
export function trackSplit(line,stop,position) {
  const parts=trackSegments(line,position,true);
  const incoming=parts.find(t=>t.to===stop);
  const outgoing=parts.find(t=>t.from===stop);
  if (!incoming || !outgoing) return;
  const point=incoming.points.at(-1);
  const next=outgoing.to;
  const bends=[...(stop.via || []),...(next.via || [])];
  if (!bends.length) return;
  const path=[incoming.points[0],...bends,outgoing.points.at(-1)];
  let best;
  for (let i=1;i<path.length;i++) {
    const hit=projection(point,path[i-1],path[i]);
    if (!best || hit.d<best.d) best={index:i-1,d:hit.d};
  }
  const before=bends.slice(0,best.index),after=bends.slice(best.index);
  while (before.length && !distance(before.at(-1),point)) before.pop();
  while (after.length && !distance(after[0],point)) after.shift();
  if (before.length>1000 || after.length>1000 ||
      before.length===(stop.via?.length || 0) && after.length===(next.via?.length || 0)) return;
  return {distance:best.d,apply(){
    if (before.length) stop.via=before; else delete stop.via;
    if (after.length) next.via=after; else delete next.via;
  }};
}

// Each stop owns the approach to it, including the final approach on loop lines.
export function trackSegments(line,position,editing=false) {
  const result=[];
  const indexes=new Map(line.stops.map((stop,index)=>[stop,index]));
  function append(sequence,loop=false) {
    let previous=null;
    const mapped=sequence.map(stop=>({stop,index:indexes.get(stop),point:stop.pendingTrack?null:stop.track || stop.entrance || position(stop.st)}));
    if (loop && mapped.length>2) {
      const first=mapped.findIndex(s=>s.point && (editing || s.stop.status==="open"));
      if (first>=0) {
        mapped.push(...mapped.splice(0,first));
        mapped.push(mapped[0]);
      }
    }
    for (const current of mapped) {
      if (!editing && current.stop.status!=="open") {
        previous=null;
        continue;
      }
      if (!current.point) continue;
      if (previous && previous.index!==current.index) {
        result.push({line,index:current.index,from:previous.stop,to:current.stop,
          points:[previous.point,...(current.stop.via || []),current.point]});
      }
      previous=current;
    }
  }
  append(line.stops.filter(stop=>!stop.ext),line.loop);
  for (const extension of extensionsOf(line)) {
    append(extension.junctionStop ? [extension.junctionStop,...extension.stops] : extension.stops);
  }
  return result;
}
