export function boundaryStyle(type,palette) {
  if (type==="international") return {color:palette==="light" || palette==="map"?"#287bc4":"#56ccff",width:1.6,dash:[8,4,2,4]};
  const country=type==="country";
  return {
    color:palette==="hybrid"?(country?"#f4f5f3":"#d0d4d2"):palette==="dark"?(country?"#c2ccd6":"#8c9bab"):(country?"#596273":"#77838e"),
    width:country?1.8:1,
    dash:country?[]:[3,4]
  };
}

// Index collinear edges so a border still matches when one side adds vertices.
function boundaryEdges(features) {
  const lines=new Map();
  for (const f of features) for (const ring of [f.points,...(f.islands || [])]) {
    const winding=Math.sign(ring.reduce((area,a,i)=>{
      const b=ring[(i+1)%ring.length];
      return area+a[0]*b[1]-a[1]*b[0];
    },0));
    if (!winding) continue;
    for (let i=0;i<ring.length;i++) {
      const a=ring[i],b=ring[(i+1)%ring.length];
      let dx=b[0]-a[0],dz=b[1]-a[1];
      if (!dx && !dz) continue;
      let u=Math.abs(dx),v=Math.abs(dz);
      while (v) [u,v]=[v,u%v];
      const direction=Math.sign(dx || dz);
      dx/=u*direction;
      dz/=u*direction;
      const axis=Math.abs(dx)>=Math.abs(dz)?0:1;
      const key=[f.type,dx,dz,dx*a[1]-dz*a[0]].join(":");
      if (!lines.has(key)) lines.set(key,[]);
      lines.get(key).push({f,a,b,axis,side:winding*direction,start:Math.min(a[axis],b[axis]),end:Math.max(a[axis],b[axis])});
    }
  }
  return lines.values();
}

function mergeRanges(ranges) {
  const merged=[];
  for (const [start,end] of ranges.sort((x,y)=>x[0]-y[0])) {
    const last=merged.at(-1);
    if (last && start<=last[1]) last[1]=Math.max(last[1],end);
    else merged.push([start,end]);
  }
  return merged;
}

function edgeSpan({a,b,axis},start,end) {
  const at=value=>{
    const t=(value-a[axis])/(b[axis]-a[axis]);
    return [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
  };
  const ascending=b[0]>a[0] || b[0]===a[0] && b[1]>a[1];
  const forward=ascending===(b[axis]>a[axis]);
  return [at(forward?start:end),at(forward?end:start)];
}

export function districtBorderSpans(features) {
  return Array.from(boundaryEdges(features)).flatMap(edges=>mergeRanges(edges.map(e=>[e.start,e.end]))
    .map(([start,end])=>edgeSpan(edges[0],start,end)));
}

export function areaLabelAnchors(points) {
  const edges=points.map((a,i)=>[a,points[(i+1)%points.length]]);
  const [ox,oz]=points[0];
  let minX=ox,maxX=ox,minZ=oz,maxZ=oz,area=0,sumX=0,sumZ=0;
  for (const [[x,z],[u,v]] of edges) {
    minX=Math.min(minX,x); maxX=Math.max(maxX,x);
    minZ=Math.min(minZ,z); maxZ=Math.max(maxZ,z);
    const cross=(x-ox)*(v-oz)-(u-ox)*(z-oz);
    sumX+=(x+u-2*ox)*cross;
    sumZ+=(z+v-2*oz)*cross;
    area+=cross;
  }
  if (!area) return [];

  function clearance(x,z) {
    let inside=false,nearest=Infinity;
    for (const [[a,b],[c,d]] of edges) {
      const dx=c-a,dz=d-b;
      if ((b>z)!==(d>z) && x<a+dx*(z-b)/dz) inside=!inside;
      const lengthSquared=dx*dx+dz*dz;
      const t=lengthSquared?Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/lengthSquared)):0;
      nearest=Math.min(nearest,(x-a-t*dx)**2+(z-b-t*dz)**2);
    }
    return Math.sqrt(nearest)*(inside?1:-1);
  }

  const anchor=(x,z)=>({point:[x,z],clearance:clearance(x,z)});
  const center=anchor(ox+sumX/(3*area),oz+sumZ/(3*area));
  const halfX=(maxX-minX)/2,halfZ=(maxZ-minZ)/2;
  const middle=anchor(minX+halfX,minZ+halfZ);
  let best=center.clearance>=middle.clearance?center:middle;
  const precision=Math.max(.5,Math.min(halfX,halfZ)/200);
  // Search for a roomier position when the polygon's center is near or outside its edge.
  function visit(cell,hx,hz) {
    if (cell.clearance>best.clearance) best=cell;
    if (Math.max(hx,hz)<=precision || cell.clearance+Math.hypot(hx,hz)<=Math.max(best.clearance+precision,0)) return;
    const [x,z]=cell.point;
    const splitX=hx>=hz;
    const children=splitX?[anchor(x-hx/2,z),anchor(x+hx/2,z)]:[anchor(x,z-hz/2),anchor(x,z+hz/2)];
    children.sort((a,b)=>b.clearance-a.clearance);
    for (const child of children) visit(child,splitX?hx/2:hx,splitX?hz:hz/2);
  }
  visit(middle,halfX,halfZ);
  return (best===center?[center]:[center,best]).filter(a=>a.clearance>0);
}

export function areaLabelFits(points,anchor,halfX,halfZ) {
  if (anchor.clearance>=Math.hypot(halfX,halfZ)) return true;
  const [x,z]=anchor.point;
  // An interior anchor keeps its whole label inside unless an edge crosses the label rectangle.
  return points.every(([a,b],i)=>{
    const [c,d]=points[(i+1)%points.length];
    if (Math.max(a,c)<x-halfX || Math.min(a,c)>x+halfX || Math.max(b,d)<z-halfZ || Math.min(b,d)>z+halfZ) return true;
    return Math.abs((c-a)*(z-b)-(d-b)*(x-a))>Math.abs(c-a)*halfZ+Math.abs(d-b)*halfX;
  });
}

export function sharedBoundaries(features) {
  const shared=[];
  for (const edges of boundaryEdges(features.filter(f=>!f.international))) {
    const pairs=new Map();
    const negative=edges.filter(edge=>edge.side<0);
    for (const a of edges) if (a.side>0) for (const b of negative) {
      if (a.f.id===b.f.id) continue;
      const start=Math.max(a.start,b.start),end=Math.min(a.end,b.end);
      if (start>=end) continue;
      const key=JSON.stringify([a.f.id,b.f.id]);
      if (!pairs.has(key)) pairs.set(key,{edge:a,positive:a.f,negative:b.f,ranges:[]});
      pairs.get(key).ranges.push([start,end]);
    }
    for (const {edge,positive,negative,ranges} of pairs.values()) {
      for (const [start,end] of mergeRanges(ranges)) {
        const [from,to]=edgeSpan(edge,start,end);
        shared.push({from,to,positive,negative});
      }
    }
  }
  return shared;
}

export function boundaryLabels(boundaries,project,width,height,occupied=[]) {
  const candidates=[];
  for (const {from,to,positive,negative} of boundaries) {
    const [x,y]=project(from),[ex,ey]=project(to);
    const dx=ex-x,dy=ey-y,length=Math.hypot(dx,dy);
    const names=[positive,negative].map(f=>(f.name || f.nameTh || "").toUpperCase());
    const font=positive.type==="country"?13:11;
    const textWidth=Math.max(...names.map(name=>name.length))*font*.77;
    const pad=Math.max(36,textWidth/2+18);
    if (!names.every(Boolean) || length<pad*2) continue;
    let start=pad/length,end=1-start;
    for (const [origin,delta,limit] of [[x,dx,width],[y,dy,height]]) {
      if (!delta) {
        if (origin<20 || origin>limit-20) end=-1;
        continue;
      }
      const s=(20-origin)/delta,e=(limit-20-origin)/delta;
      start=Math.max(start,Math.min(s,e));
      end=Math.min(end,Math.max(s,e));
    }
    if (start>end) continue;
    const spacing=positive.type==="country"?620:440;
    const pair=JSON.stringify([positive.id,negative.id].sort());
    const count=Math.max(1,Math.floor((end-start)*length/spacing));
    let angle=Math.atan2(dy,dx);
    if (angle>Math.PI/2 || angle< -Math.PI/2) angle+=Math.PI;
    const offset=font/2+2.5;
    const nx=-dy/length*offset,ny=dx/length*offset;
    for (let i=0;i<count;i++) {
      const t=start+(end-start)*(i+.5)/count,cx=x+t*dx,cy=y+t*dy;
      const half=Math.abs(Math.cos(angle))*textWidth/2+Math.abs(nx)+9;
      const h=Math.abs(Math.sin(angle))*textWidth/2+Math.abs(ny)+9;
      if (cx-half<0 || cx+half>width || cy-h<0 || cy+h>height) continue;
      candidates.push({x:cx,y:cy,half,h,angle,font,names,offset:[nx,ny],pair,spacing});
    }
  }
  const centerDistance=({x,y})=>Math.hypot(x-width/2,y-height/2);
  const labels=[];
  for (const label of candidates.sort((a,b)=>centerDistance(a)-centerDistance(b))) {
    const {x,y,half,h,pair,spacing}=label;
    if (occupied.some(b=>Math.abs(x-b.x)<half+b.half && Math.abs(y-b.y)<h+b.h)) continue;
    if (labels.some(b=>{
      const dx=Math.abs(x-b.x),dy=Math.abs(y-b.y);
      return dx<half+b.half && dy<h+b.h || b.pair===pair && Math.hypot(dx,dy)<spacing;
    })) continue;
    labels.push(label);
  }
  return labels;
}
