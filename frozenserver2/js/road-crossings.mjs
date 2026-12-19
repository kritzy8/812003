// Zebra stripes are laid across a road node in world coordinates.
function samePoint(a,b) {
  return a[0]===b[0] && a[1]===b[1];
}

export function roadCrossingColor(road,palette="map") {
  if (palette==="dark") return "#cbd8e5";
  // Light streets need blue-gray paint for the stripes to read against their surface.
  if (palette==="map" && (road.roadType==="Local street" || road.roadType==="Service road")) return "#8c9fb2";
  return "#edf2f7";
}

// Return the stripe quadrilaterals for every node marked in road.crossings.
// getSides(segmentIndex) should return [left,right] widths, or undefined to
// fall back to the road's default width.
export function roadCrossingStripes(road,getSides) {
  if (!Array.isArray(road?.points) || !Array.isArray(road?.crossings)) return [];
  const points=road.points,n=points.length;
  if (n<2) return [];
  const closed=n>3 && samePoint(points[0],points[n-1]);
  const seen=new Set(),stripes=[];
  for (let index=0;index<n;index++) {
    if (road.crossings[index]!==true) continue;
    const i=closed && index===n-1 ? 0 : index;
    if (seen.has(i)) continue;
    seen.add(i);
    const p=points[i];
    const prev=i>0 ? points[i-1] : closed ? points[n-2] : null;
    const next=i<n-1 ? points[i+1] : closed ? points[1] : null;
    let dx=0,dz=0;
    if (prev) {
      const x=p[0]-prev[0],z=p[1]-prev[1],length=Math.hypot(x,z);
      if (length) { dx+=x/length; dz+=z/length; }
    }
    if (next) {
      const x=next[0]-p[0],z=next[1]-p[1],length=Math.hypot(x,z);
      if (length) { dx+=x/length; dz+=z/length; }
    }
    let length=Math.hypot(dx,dz);
    if (!length) {
      const other=next || prev;
      if (!other) continue;
      dx=other[0]-p[0]; dz=other[1]-p[1];
      length=Math.hypot(dx,dz);
      if (!length) continue;
    }
    const tx=dx/length,tz=dz/length;
    // Left of travel matches roadSurface(): (dz,-dx).
    const nx=tz,nz=-tx;
    const segments=[];
    if (i>0) segments.push(i-1); else if (closed) segments.push(n-2);
    if (i<n-1) segments.push(i); else if (closed) segments.push(0);
    let left=0,right=0;
    for (const segment of new Set(segments)) {
      const sides=getSides?.(segment);
      if (!Array.isArray(sides)) continue;
      left=Math.max(left,Number(sides[0])||0);
      right=Math.max(right,Number(sides[1])||0);
    }
    if (!(left+right>0)) {
      const half=(Number(road.width)||1)/2;
      left=right=half;
    }
    const width=left+right;
    const band=Math.max(1,Math.min(6,width*.55));
    const count=Math.min(24,Math.max(2,Math.round(width/.85)));
    const pitch=width/count;
    const stripeWidth=pitch*.56;
    for (let k=0;k<count;k++) {
      const a=-right+(k+.5)*pitch-stripeWidth/2;
      const b=a+stripeWidth;
      stripes.push([
        [p[0]+tx*(-band/2)+nx*a,p[1]+tz*(-band/2)+nz*a],
        [p[0]+tx*(band/2)+nx*a,p[1]+tz*(band/2)+nz*a],
        [p[0]+tx*(band/2)+nx*b,p[1]+tz*(band/2)+nz*b],
        [p[0]+tx*(-band/2)+nx*b,p[1]+tz*(-band/2)+nz*b]
      ]);
    }
  }
  return stripes;
}
