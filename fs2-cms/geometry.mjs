export const roadTypes=["Unclassified","Primary road","Secondary road","Local street","Service road",
  "Track","Pedestrian street","Footpath","Cycleway","Steps"];
export const structures=["Ground","Bridge","Tunnel"];
export const waterTypes=["Water","Ocean","Sea","River","Canal","Lake","Reservoir","Pond","Stream","Swimming pool"];
export const zones = {
  Residential: "#eaba38", Commercial: "#398bf0", Office: "#7771eb",
  Industrial: "#b77850", "Mixed Use": "#d85bb1", "Civic & Institutional": "#f16c65",
  "Park & Recreation": "#69c747", "Transport & Utilities": "#8495a8",
  Conservation: "#128465", Agriculture: "#abb936", "Special Use": "#a25bdd"
};

export function area(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x,z] = points[i], [u,v] = points[(i+1)%points.length];
    sum += x*v - z*u;
  }
  return Math.abs(sum)/2;
}

export function edges(points, closed = true) {
  return points.slice(closed ? 0 : 1).map((_,i) => [points[i], points[(i+1)%points.length]]);
}

function side([x,z], [u,v], [a,b]) {
  return Math.sign((u-x)*(b-z) - (v-z)*(a-x));
}

export function onEdge(p,a,b) {
  return !side(a,b,p) && p.every((v,i) => v >= Math.min(a[i],b[i]) && v <= Math.max(a[i],b[i]));
}

function crosses(a,b,c,d) {
  return side(a,b,c)*side(a,b,d) < 0 && side(c,d,a)*side(c,d,b) < 0;
}

// Keep intersection checks local even on a coastline with thousands of islands.
function edgeIndex(lines) {
  function build(ids) {
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for (const i of ids) for (const [x,z] of lines[i]) {
      left=Math.min(left,x);right=Math.max(right,x);
      top=Math.min(top,z);bottom=Math.max(bottom,z);
    }
    const node={left,top,right,bottom};
    if (ids.length<=12) return {...node,ids};
    const k=right-left>bottom-top?0:1;
    ids.sort((i,j)=>lines[i][0][k]-lines[j][0][k]);
    const mid=ids.length>>1;
    return {...node,a:build(ids.slice(0,mid)),b:build(ids.slice(mid))};
  }
  const root=build([...lines.keys()]);
  return ([x,z],[u,v])=>{
    const out=[];
    function visit(n) {
      if (n.left>Math.max(x,u) || n.right<Math.min(x,u) || n.top>Math.max(z,v) || n.bottom<Math.min(z,v)) return;
      if (n.ids) out.push(...n.ids);
      else {visit(n.a);visit(n.b);}
    }
    visit(root);
    return out;
  };
}

export function simple(points) {
  if (!area(points)) return false;
  const lines = edges(points);
  const nearby=lines.length>32 && edgeIndex(lines);
  return lines.every(([a,b],i) => {
    const prev = points[(i+points.length-1)%points.length];
    if (onEdge(prev,a,b) || onEdge(b,prev,a)) return false;
    // Segment intersection is symmetric. Earlier edges already checked this pair.
    function valid([c,d],j) {return j <= i+1 ||
      Math.abs(i-j) === points.length-1 ||
      !(crosses(a,b,c,d) || onEdge(a,c,d) || onEdge(b,c,d) || onEdge(c,a,b) || onEdge(d,a,b));}
    return nearby ? nearby(a,b).every(j=>valid(lines[j],j)) : lines.every(valid);
  });
}

// One checker per store or editor worker. Only successful single-ring checks
// are reusable. The exact ordered coordinates also catch in-place edits and undo.
export function createOutlineChecker() {
  const valid=new Set();
  let chars=0;
  const limit=8*1024*1024;
  return points=>{
    if (points.length<16 || !points.every(p=>Array.isArray(p) && p.length===2 &&
        Number.isSafeInteger(p[0]) && Number.isSafeInteger(p[1]))) return simple(points);
    const key=JSON.stringify(points);
    if (valid.has(key)) return true;
    if (!simple(points)) return false;
    if (key.length>limit) return true;
    while (valid.size>=8192 || chars+key.length>limit) {
      const oldest=valid.values().next().value;
      valid.delete(oldest);
      chars-=oldest.length;
    }
    valid.add(key);
    chars+=key.length;
    return true;
  };
}

// Return zero on the boundary, allowing adjacent lots to touch.
export function locationIn(p, polygon) {
  return locate(p,edges(polygon));
}
function locate(p,lines) {
  let inside = false;
  const [x,z] = p;
  for (const [a,b] of lines) {
    if (onEdge(p,a,b)) return 0;
    if ((a[1]>z) !== (b[1]>z) && x < (b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0]) inside = !inside;
  }
  return inside ? 1 : -1;
}

export function shoreline(points) {
  const lines=edges(points),index=edgeIndex(lines);
  const near=(a,b)=>index(a,b).map(i=>lines[i]);
  const location=p=>locate(p,near(p,[Infinity,p[1]]));
  function contains(ring) {
    if (ring.some(p=>location(p)<0)) return false;
    return edges(ring).every(([a,b])=>{
      const boundary=near(a,b);
      if (boundary.some(([c,d])=>crosses(a,b,c,d))) return false;
      const cuts=[a,b,...boundary.flat().filter(p=>onEdge(p,a,b))].sort((p,q)=>p[0]-q[0] || p[1]-q[1]);
      return cuts.slice(1).every(([x,z],i)=>location([(x+cuts[i][0])/2,(z+cuts[i][1])/2])>=0);
    });
  }
  return {location,contains};
}

// Split at touching vertices to handle collinear edges and concave boundaries.
function checkSegments(points,polygon,closed,match) {
  const boundary = edges(polygon);
  if (points.some(p => locationIn(p,polygon) === match)) return true;
  return edges(points,closed).some(([a,b]) => {
    if (boundary.some(([c,d]) => crosses(a,b,c,d))) return true;
    const cuts = [a,b,...polygon.filter(p => onEdge(p,a,b))].sort((p,q)=>p[0]-q[0] || p[1]-q[1]);
    return cuts.slice(1).some(([x,z],i) => locationIn([(x+cuts[i][0])/2,(z+cuts[i][1])/2],polygon) === match);
  });
}
export function within(points,polygon,closed=true) {
  return !checkSegments(points,polygon,closed,-1);
}
export function overlaps(a,b) {
  return checkSegments(a,b,true,1) || checkSegments(b,a,true,1) || within(a,b) || within(b,a);
}

export function distanceTo(p,a,b) {
  const dx = b[0]-a[0], dz = b[1]-a[1];
  const dot = (p[0]-a[0])*dx + (p[1]-a[1])*dz;
  const t = Math.min(1,Math.max(0,dot/(dx*dx+dz*dz || 1)));
  return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz);
}

export function roadSides(road,i) {
  const segment=road.segments?.[i];
  const width=segment?.width ?? road.width ?? 1;
  const left=segment?.left ?? width/2;
  return [left,width-left];
}

// X points east and Z points south. Left and right follow the drawing direction.
// Keep a consistent winding so overlapping pieces fill as a union in SVG.
export function roadSurface(road) {
  const pieces=[];
  let previous;
  for (const [i,[a,b]] of edges(road.points,false).entries()) {
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    if (!length) continue;
    const offset=([x,z],d)=>[x+d*dz/length,z-d*dx/length];
    const end=roadSides(road,i);
    const start=i && road.segments?.[i]?.gradual ? roadSides(road,i-1) : end;
    const left=offset(a,start[0]),right=offset(a,-start[1]);
    const endLeft=offset(b,end[0]),endRight=offset(b,-end[1]);
    pieces.push({index:i,points:[left,endLeft,endRight,right]});
    if (previous) {
      const turn=side(previous.a,a,b);
      const join=turn>0 ? [a,previous.endLeft,left] : [a,right,previous.endRight];
      if (turn && area(join)>0) pieces.push({index:i,points:join});
    }
    previous={a,endLeft,endRight};
  }
  return pieces;
}

export function nearSurface(p,polygon,margin=0) {
  return locationIn(p,polygon)>=0 || edges(polygon).some(([a,b])=>distanceTo(p,a,b)<=margin);
}

export function splitRoad(road,i,p) {
  const a=road.points[i],b=road.points[i+1];
  const dx=b[0]-a[0],dz=b[1]-a[1];
  const t=((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz);
  if (!(t>0 && t<1) || road.points.length>=1000) return false;
  const point=[Math.round(a[0]+dx*t),Math.round(a[1]+dz*t)];
  if ([a,b].some(v=>v[0]===point[0] && v[1]===point[1])) return false;
  if (road.segments) {
    const segment=road.segments[i];
    let first=segment && {...segment};
    if (segment?.gradual) {
      const start=roadSides(road,i-1),end=roadSides(road,i);
      const fraction=((point[0]-a[0])*dx+(point[1]-a[1])*dz)/(dx*dx+dz*dz);
      const [left,right]=start.map((v,k)=>v+(end[k]-v)*fraction);
      first={...segment,width:left+right,gradual:true};
      delete first.left;
      if (left!==right) first.left=left;
    }
    road.segments.splice(i,0,first);
  }
  if (road.junctions) road.junctions.splice(i+1,0,null);
  if (road.crossings) road.crossings.splice(i+1,0,false);
  road.points.splice(i+1,0,point);
  return true;
}

export function boundsOf(rings,pad=0) {
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for (const ring of rings) for (const [x,z] of ring) {
    left=Math.min(left,x); right=Math.max(right,x);
    top=Math.min(top,z); bottom=Math.max(bottom,z);
  }
  return {left:left-pad,right:right+pad,top:top-pad,bottom:bottom+pad};
}

// Static bounding volume tree. Large coastlines occupy one leaf regardless of
// size. Restore input order so overlapping hits and equal-distance snaps agree
// with a linear scan. Empty bounds (e.g. unplaced pins) never match.
export function spatialIndex(values,getBounds) {
  const entries=[];
  values.forEach((value,i)=>{
    const {left,right,top,bottom}=getBounds(value,i);
    if (left<=right && top<=bottom) entries.push({left,right,top,bottom,i});
  });
  function build(rows) {
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for (const r of rows) {
      left=Math.min(left,r.left); right=Math.max(right,r.right);
      top=Math.min(top,r.top); bottom=Math.max(bottom,r.bottom);
    }
    if (rows.length<=12) return {left,right,top,bottom,rows};
    rows.sort(right-left>=bottom-top ?
      (a,b)=>a.left+a.right-b.left-b.right : (a,b)=>a.top+a.bottom-b.top-b.bottom);
    const half=rows.length>>1;
    return {left,right,top,bottom,a:build(rows.slice(0,half)),b:build(rows.slice(half))};
  }
  const root=build(entries);
  return function query(box,pad=0) {
    const left=box.left-pad,right=box.right+pad,top=box.top-pad,bottom=box.bottom+pad;
    const hits=[];
    const touches=r=>r.right>=left && r.left<=right && r.bottom>=top && r.top<=bottom;
    function visit(node) {
      if (!touches(node)) return;
      if (node.rows) {
        for (const r of node.rows) if (touches(r)) hits.push(r.i);
      } else {
        visit(node.a);
        visit(node.b);
      }
    }
    visit(root);
    return hits.sort((a,b)=>a-b).map(i=>values[i]);
  };
}

// Review each ground-level crossing or near miss before creating a shared vertex.
export function roadConnections(roads,focus) {
  const candidates=new Map();
  const bounds=roads.map(road=>boundsOf([road.points]));
  const query=spatialIndex(roads.map((_,i)=>i),i=>bounds[i]);
  function offer(a,i,b,j,p,near=false) {
    const point=p.map(Math.round);
    const vertex=(road,index)=>[index,index+1].find(k=>distanceTo(point,road.points[k],road.points[k])===0);
    const ai=vertex(a,i),bi=vertex(b,j);
    const linked=a.junctions?.[ai];
    if (linked && linked===b.junctions?.[bi]) return;
    const key=[a.id,b.id,point.join()].join("/");
    if (!candidates.has(key) || !near) candidates.set(key,{a,i,b,j,point,near});
  }
  // Endpoints up to three blocks away are near misses, including at the cutoff.
  for (const [n,a] of roads.entries()) for (const m of query(bounds[n],3)) {
    const b=roads[m];
    if (m<=n || (focus && a!==focus && b!==focus)) continue;
    for (const [i,[p,q]] of edges(a.points,false).entries()) {
      for (const [j,[r,s]] of edges(b.points,false).entries()) {
        if (Math.max(p[0],q[0])+3<Math.min(r[0],s[0]) || Math.max(r[0],s[0])+3<Math.min(p[0],q[0]) ||
            Math.max(p[1],q[1])+3<Math.min(r[1],s[1]) || Math.max(r[1],s[1])+3<Math.min(p[1],q[1])) continue;
        if ([a.segments?.[i],b.segments?.[j]].some(v=>v?.structure && v.structure!=="Ground")) continue;
        const dx=q[0]-p[0],dz=q[1]-p[1],ux=s[0]-r[0],uz=s[1]-r[1];
        const det=dx*uz-dz*ux;
        if (det) {
          const t=((r[0]-p[0])*uz-(r[1]-p[1])*ux)/det;
          const u=((r[0]-p[0])*dz-(r[1]-p[1])*dx)/det;
          if (t>=0 && t<=1 && u>=0 && u<=1) {
            offer(a,i,b,j,[p[0]+t*dx,p[1]+t*dz]);
            continue;
          }
        }
        function endpoint(first,k,second,l) {
          const from=second.points[l],to=second.points[l+1];
          for (const index of [k,k+1]) {
            const v=first.points[index],d=distanceTo(v,from,to);
            if (d===0) offer(first,k,second,l,v);
            else if (d<=3 && (index===0 || index===first.points.length-1) && !first.junctions?.[index]) {
              const x=to[0]-from[0],z=to[1]-from[1];
              const t=Math.min(1,Math.max(0,((v[0]-from[0])*x+(v[1]-from[1])*z)/(x*x+z*z || 1)));
              offer(first,k,second,l,[from[0]+t*x,from[1]+t*z],true);
            }
          }
        }
        endpoint(a,i,b,j);
        endpoint(b,j,a,i);
      }
    }
  }
  return [...candidates.values()];
}

const ground=(road,i)=>!road.segments?.[i]?.structure || road.segments[i].structure==="Ground";
const samePoint=(a,b)=>a[0]===b[0] && a[1]===b[1];
const closedRoad=r=>samePoint(r.points[0],r.points.at(-1));
const junctionList=r=>r.junctions || Array(r.points.length).fill(null);

export function divideRoad(road,index) {
  if (index<=0 || index>=road.points.length-1) return;
  const a=structuredClone(road),b=structuredClone(road);
  b.id=crypto.randomUUID();
  delete b.original;
  const ids=[...junctionList(road)];
  ids[index] ??= crypto.randomUUID();
  if (closedRoad(road)) ids[0]=ids[ids.length-1]=ids[0] || ids.at(-1) || crypto.randomUUID();
  a.points=a.points.slice(0,index+1);
  b.points=b.points.slice(index);
  a.junctions=ids.slice(0,index+1);
  b.junctions=ids.slice(index);
  if (road.segments) {
    a.segments=a.segments.slice(0,index);
    b.segments=b.segments.slice(index);
    if (b.segments[0]?.gradual) delete b.segments[0].gradual;
  }
  if (road.crossings) {
    a.crossings=road.crossings.slice(0,index+1);
    b.crossings=road.crossings.slice(index);
  }
  return [a,b];
}

// Keep the selected road's drawing direction and defaults. Materialize the
// other road's widths when needed, swapping left and right if reversed.
export function mergeRoads(a,i,b,j) {
  if (a.id===b.id || !a.junctions?.[i] || a.junctions[i]!==b.junctions?.[j] ||
      !samePoint(a.points[i],b.points[j]) || ![0,a.points.length-1].includes(i) ||
      ![0,b.points.length-1].includes(j) || a.points.length+b.points.length>1001) return;
  const result=structuredClone(a),other=structuredClone(b);
  const reverse=!!i===!!j;
  if (!!a.oneWay!==!!b.oneWay || a.oneWay && (a.oneWay===b.oneWay)===reverse) return;
  const segments=r=>r.segments || Array(r.points.length-1).fill(null);
  other.segments=segments(b).map((s,k)=>{
    const [left,right]=roadSides(b,reverse && s?.gradual?k-1:k);
    const width=s?.width===undefined ? b.width??1 : left+right;
    const entry={...s};
    if (s?.width!==undefined || width!==(a.width??1)) entry.width=width;
    if (reverse && s?.width!==undefined) entry.left=right;
    return Object.keys(entry).length?entry:null;
  });
  if (reverse) {
    other.points.reverse();
    other.junctions.reverse();
    other.segments.reverse();
    other.crossings?.reverse();
  }
  const hasCrossings=!!(result.crossings || other.crossings);
  const [first,last]=i?[result,other]:[other,result];
  const firstCrossings=hasCrossings ? first.crossings || Array(first.points.length).fill(false) : null;
  const lastCrossings=hasCrossings ? last.crossings || Array(last.points.length).fill(false) : null;
  result.segments=[...segments(first),...segments(last)];
  if (result.segments[0]?.gradual) delete result.segments[0].gradual;
  result.points=[...first.points,...last.points.slice(1)];
  result.junctions=[...first.junctions,...last.junctions.slice(1)];
  if (hasCrossings) {
    const crossings=[...firstCrossings,...lastCrossings.slice(1)];
    const shared=firstCrossings.length-1;
    crossings[shared]=crossings[shared] || lastCrossings[0];
    if (crossings.some(Boolean)) result.crossings=crossings;
    else delete result.crossings;
  }
  return result;
}

export function withoutRoadNode(road,index) {
  const r=structuredClone(road),loop=closedRoad(r);
  if (index<0 || index>=r.points.length || r.points.length<=(loop?4:2)) return;
  if (loop && index===r.points.length-1) index=0;
  for (const list of [r.points,r.junctions,r.crossings].filter(Boolean)) {
    list.splice(index,1);
    if (loop && !index) list[list.length-1]=structuredClone(list[0]);
  }
  r.segments?.splice(Math.min(index,r.points.length-1),1);
  if (r.segments?.[0]?.gradual) delete r.segments[0].gradual;
  if (r.crossings && !r.crossings.some(Boolean)) delete r.crossings;
  if (r.points.some((v,i)=>i && samePoint(v,r.points[i-1]))) return;
  return r;
}

// A self junction appears twice along the same path. Both visits share
// the graph key, just as independent roads do at an intersection.
export function connectSelf(road,index,{j,point}) {
  const r=structuredClone(road);
  if (j===index || j+1===index || !ground(r,j)) return;
  r.points[index]=[...point];
  if (r.points.some((v,i)=>i && samePoint(v,r.points[i-1]))) return;
  if (![j,j+1].some(k=>samePoint(r.points[k],point))) {
    if (!splitRoad(r,j,point)) return;
    r.points[j+1]=[...point];
  }
  r.junctions=junctionList(r);
  const visits=r.points.flatMap((v,i)=>samePoint(v,point)?[i]:[]);
  const ids=new Set(visits.map(i=>r.junctions[i]).filter(Boolean));
  if (ids.size>1 || visits.length<2) return;
  const id=[...ids][0] || crypto.randomUUID();
  for (const i of visits) r.junctions[i]=id;
  return r;
}

// Prefer existing nodes over introducing a tiny segment next to one.
export function roadSnap(roads,p,radius,source,index,self=false) {
  if (source && index<source.points.length && (source.junctions?.[index] ||
      ![index-1,index].some(i=>i>=0 && i<source.points.length-1 && ground(source,i)))) return;
  let best;
  for (const road of roads) {
    if (road.type!=="road" || road.removed || (!self && road.id===source?.id)) continue;
    for (let j=0;j<road.points.length-1;j++) {
      if (!ground(road,j) || self && (j===index || j+1===index || index===road.points.length && j===index-2)) continue;
      const ends=road.points.slice(j,j+2);
      const hit=closestEdge(ends,p);
      if (!hit || hit.distance>radius) continue;
      const node=ends.filter(v=>distanceTo(p,v,v)<=radius)
        .sort((a,b)=>distanceTo(p,a,a)-distanceTo(p,b,b))[0];
      const point=node || hit.point.map(Math.round);
      if (self && [index-1,index+1].some(k=>road.points[k] && samePoint(road.points[k],point))) continue;
      const distance=distanceTo(p,point,point);
      if (distance>radius+.71 || !node && road.points.length>=1000) continue;
      if (best && (best.node && !node || best.node===!!node && best.distance<=distance)) continue;
      best={road,j,point:[...point],node:!!node,distance};
    }
  }
  return best;
}

export function connectNode(source,index,{road,j,point}) {
  const a=structuredClone(source);
  const last=a.points.length-1;
  const loop=(index===0 || index===last) && distanceTo(a.points[0],a.points[last],a.points[last])===0;
  if (a.junctions?.[index]) return;
  a.points[index]=[...point];
  if (loop) a.points[last-index]=[...point];
  if (a.points.some((v,i)=>i && distanceTo(v,a.points[i-1],a.points[i-1])===0)) return;
  return joinRoads({a,i:Math.min(index,last-1),b:road,j,point});
}

export function joinRoads({a,i,b,j,point,near}) {
  const copies=[structuredClone(a),structuredClone(b)];
  const vertices=copies.map((road,n)=>{
    const k=n?j:i;
    let index=[k,k+1].find(v=>distanceTo(point,road.points[v],road.points[v])===0);
    if (index===undefined && near && !n) {
      index=[k,k+1].filter(v=>v===0 || v===road.points.length-1)
        .sort((u,v)=>distanceTo(point,road.points[u],road.points[u])-distanceTo(point,road.points[v],road.points[v]))[0];
      if (road.junctions?.[index]) return;
      road.points[index]=[...point];
    } else if (index===undefined) {
      if (!splitRoad(road,k,point)) return;
      index=k+1;
      road.points[index]=[...point];
    }
    road.junctions ??= Array(road.points.length).fill(null);
    return index;
  });
  if (vertices.includes(undefined)) return;
  const ids=copies.map((road,n)=>road.junctions[vertices[n]]).filter(Boolean);
  if (new Set(ids).size>1) return;
  const id=ids[0] || crypto.randomUUID();
  copies.forEach((road,n)=>{
    road.points.forEach((p,k)=>{if (p[0]===point[0] && p[1]===point[1]) road.junctions[k]=id;});
  });
  return copies;
}

// Group names only in the picker. The saved link still identifies one physical road.
export function addressRoadGroups(features,address) {
  const groups=new Map();
  const point=[address.x+.5,address.z+.5];
  const placed=point.every(Number.isFinite);
  for (const road of features) {
    if (road.type!=="road" || road.removed) continue;
    const name=road.name?.trim() || road.nameTh?.trim();
    const key=name?"name:"+name.normalize().replace(/\s+/g," ").toLowerCase():"id:"+road.id;
    if (!groups.has(key)) groups.set(key,[]);
    const nearest=placed && closestEdge(road.points,point);
    groups.get(key).push({road,distance:nearest?nearest.distance:null});
  }
  return [...groups.values()].map(group=>group.sort((a,b)=>a.distance-b.distance));
}

// Project onto the nearest edge. A closed ring includes the last-to-first edge.
export function closestEdge(points,p,closed=false) {
  let best;
  for (const [i,[a,b]] of edges(points,closed).entries()) {
    const dx=b[0]-a[0],dz=b[1]-a[1];
    const length=dx*dx+dz*dz;
    if (!length) continue;
    const t=Math.min(1,Math.max(0,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/length));
    const point=[a[0]+t*dx,a[1]+t*dz];
    const distance=Math.hypot(p[0]-point[0],p[1]-point[1]);
    if (!best || distance<best.distance) best={index:i,distance,point};
  }
  return best;
}

export function roundaboutPoints(center,edge) {
  const radius=Math.round(Math.hypot(edge[0]-center[0],edge[1]-center[1]));
  if (radius<2) return [];
  const count=Math.min(128,Math.max(8,4*Math.ceil(Math.sqrt(radius))));
  const points=[];
  for (let i=0;i<count;i++) {
    const angle=2*Math.PI*i/count;
    const p=[center[0]+Math.round(radius*Math.cos(angle)),center[1]+Math.round(radius*Math.sin(angle))];
    const last=points.at(-1);
    if (!last || p[0]!==last[0] || p[1]!==last[1]) points.push(p);
  }
  points.push([...points[0]]);
  return points;
}

export const polygons=["district","country","plot","zone","water","plan"];
export function rings(f) {
  if (!f.type || f.type==="address")
    return Number.isFinite(f.x) && Number.isFinite(f.z) ? [[[f.x+.5,f.z+.5]]] : [];
  return [f.points,...(f.islands || [])];
}

export function plotChoices(address,plots) {
  const pin=rings(address)[0]?.[0];
  return plots.map(plot=>{
    const name=plot.name?.trim() || plot.nameTh?.trim() || plot.category || "Plot "+plot.id.slice(0,6);
    const inside=pin && locationIn(pin,plot.points)>=0;
    const distance=inside ? 0 : pin ? closestEdge(plot.points,pin,true)?.distance : undefined;
    const suffix=inside ? "Inside" : distance==null ? "" :
      distance<0.1 ? "<0.1 blocks" : Number(distance.toFixed(1))+" blocks";
    return {id:plot.id,name,distance,label:[name,suffix].filter(Boolean).join(" · "),
      search:[plot.id,name,plot.nameTh,plot.city].filter(Boolean).join(" ").toLowerCase()};
  }).sort((a,b)=>(a.distance??Infinity)-(b.distance??Infinity) ||
    a.name.localeCompare(b.name, "en", {numeric:true}) || a.id.localeCompare(b.id));
}

// Pins use the center of the Minecraft block. A plot must fit entirely in
// one district. Leave ambiguous boundaries and unknown directory names to the editor.
export function districtFor(feature,features,cities) {
  const plot=feature.type==="plot";
  const point=plot ? null : rings(feature)[0]?.[0];
  if (plot ? !feature.points?.length : !point) return "";
  let match;
  for (const d of features) {
    if (d.type!=="district" || d.removed) continue;
    if (plot ? !within(feature.points,d.points) : locationIn(point,d.points)<0) continue;
    if (match) return "";
    match=d;
  }
  return match?.name && (!cities || cities.some(c=>c.name===match.name)) ? match.name : "";
}

// Advisory editor checks only. The server validates the complete save separately.
export function checkLand({features,boundary},outline=simple) {
  const warnings=[],byId=new Map(),linkedPins=new Map(),junctions=new Map();
  const roads=features.filter(f=>f.type==="road" && !f.removed);
  const surfaces=new Map(roads.map(r=>[r,roadSurface(r).map(piece=>piece.points)]));
  const boxes=new Map(),order=new Map();
  for (const [i,f] of features.entries()) {
    byId.set(f.id,f);
    order.set(f,i);
    boxes.set(f,boundsOf([...rings(f),...(surfaces.get(f) || [])]));
    if (f.type==="address" && f.plot) {
      if (!linkedPins.has(f.plot)) linkedPins.set(f.plot,[]);
      linkedPins.get(f.plot).push(f);
    }
  }
  for (const r of roads) for (const id of r.junctions || []) {
    if (id) junctions.set(id,(junctions.get(id) || 0)+1);
  }
  const query=spatialIndex(features,f=>boxes.get(f));
  const access=new Map();
  function hasAccess(pin) {
    if (access.has(pin)) return access.get(pin);
    const point=rings(pin)[0]?.[0],link=pin.approach || pin.road;
    const found=!!point && (link ? [byId.get(link)] : query(boxes.get(pin),2))
      .some(r=>surfaces.get(r)?.some(ring=>nearSurface(point,ring,2)));
    access.set(pin,found);
    return found;
  }
  for (const f of features) {
    if (f.removed) continue;
    const warn=text=>warnings.push(f.label+" · "+text);
    const type=f.type;
    if (type==="address" && rings(f).length) {
      const district=districtFor(f,query(boxes.get(f)));
      if (district && district!==f.city) warn("Check district · Pin lies in "+district);
      else if (f.city==="") warn("Select district");
    }
    if (polygons.includes(type) && rings(f).some(r=>!outline(r))) warn("Invalid outline");
    if (f.proposed && (surfaces.get(f) || rings(f)).some(r=>!within(r,boundary))) warn("Extends outside plan");
    if (type==="road" && f.junctions?.some(id=>id && junctions.get(id)===1)) warn("Junction has no connecting road");
    if (type==="address" && rings(f).length && f.access!=="Private" && !hasAccess(f))
      warn("Entrance has no nearby access");
    if (type==="country" && f.international) {
      const host=byId.get(f.country);
      if (host?.type!=="country" || host.international || !rings(f).every(r=>rings(host).some(h=>within(r,h))))
        warn("Check host country and international zone boundary");
      continue;
    }
    if (type!=="district" && type!=="plot") continue;
    const nearby=query(boxes.get(f));
    for (const other of nearby) {
      if (order.get(other)>order.get(f) && other.type===type && other.country===f.country && overlaps(f.points,other.points))
        warn("Overlaps "+other.label);
    }
    if (type==="district") {
      const country=byId.get(f.country);
      if (!country || !rings(country).some(r=>within(f.points,r))) warn("Check parent country and border");
      continue;
    }
    for (const zone of nearby) {
      if (zone.type==="zone" && zone.proposed && !zone.removed &&
          !within(f.points,zone.points) && overlaps(f.points,zone.points))
        warn("Crosses proposed "+zone.category+" zone");
    }
    const {left,right,top,bottom}=boxes.get(f);
    for (const road of nearby) {
      if (surfaces.get(road)?.some(r=>{
        if (r.every(([x])=>x<=left) || r.every(([x])=>x>=right) ||
            r.every(([,z])=>z<=top) || r.every(([,z])=>z>=bottom)) return false;
        return overlaps(f.points,r);
      })) warn("Overlaps "+road.label);
    }
    for (const d of nearby) {
      if (d.type==="district" && !within(f.points,d.points) && overlaps(f.points,d.points))
        warn("Crosses "+d.label);
    }
    // An explicitly linked entrance may be outside the property boundary.
    if (!linkedPins.get(f.id)?.some(hasAccess) && !nearby.some(a=>a.type==="address" && !a.plot &&
        locationIn(rings(a)[0][0],f.points)>=0 && hasAccess(a))) warn("No entrance near a road or path");
  }
  const connections=roadConnections(roads).map(({a,b,...hit})=>({...hit,a:a.id,b:b.id}));
  return {warnings,connections};
}

// This module is also imported by the water worker. Handle messages only
// when started directly as the Land & Roads diagnostics worker.
if (typeof WorkerGlobalScope!=="undefined" && self instanceof WorkerGlobalScope && self.location.href===import.meta.url) {
  const outline=createOutlineChecker();
  self.onmessage=({data})=>{
    const {revision,input}=data;
    self.postMessage({revision,result:checkLand(input,outline)});
  };
}
