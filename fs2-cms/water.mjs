import {area, simple, shoreline} from "./geometry.mjs";

// Special export colors, allowing for modest shading without matching ordinary snow.
export function surfacePixel(r,g,b,a,ice=true) {
  return a>=220 && b>=115 && (g<36 && Math.abs(r-b)<=28 || ice && r<36 && Math.abs(g-b)<=28);
}

// Follow block edges clockwise with water on the right. Keep the mask intact
// and mark visited horizontal edges in its spare bits. Diagonal cells stay separate.
export function traceWater(mask,{bw:w,bh:h,x0,z0,min=16}) {
  const dx=[1,0,-1,0],dz=[0,1,0,-1];
  const wet=(x,z)=>x>=0 && z>=0 && x<w && z<h && (mask[z*w+x]&1);
  const bodies=[],holes=[];
  let skipped=0,small=0,vertices=0;
  function record(points) {
    let signed=0;
    const corners=points.filter(([x,z],i)=>{
      const [a,b]=points.at(i-1),[u,v]=points[(i+1)%points.length];
      signed+=x*v-z*u;
      return (a!==x || x!==u) && (b!==z || z!==v);
    });
    if (signed>0 && signed<2*min) {small++;return;}
    vertices+=corners.length;
    if (vertices>500000 || bodies.length+holes.length>12000)
      throw Error("Too many shorelines. Export a smaller area or increase the minimum size.");
    const ring=corners.map(([x,z])=>[x+x0,z+z0]);
    if (signed>0) bodies.push({points:ring,islands:[],size:signed/2});
    else holes.push(ring);
  }
  function follow(x,z,d) {
    const stack=[],seen=new Map();
    for (;;) {
      const key=z*(w+1)+x;
      if (seen.has(key)) {
        const loop=stack.splice(seen.get(key));
        record(loop);
        if (!stack.length) return;
        for (const [u,v] of loop) seen.delete(v*(w+1)+u);
      }
      seen.set(key,stack.length);
      stack.push([x,z]);
      if (stack.length>500000) throw Error("Shoreline too long. Export a smaller area.");
      if (d===0) mask[z*w+x]|=2;
      if (d===2) mask[(z-1)*w+x-1]|=4;
      x+=dx[d]; z+=dz[d];
      const right=(d+1)%4,left=(d+3)%4;
      const u=x+(dx[d]+dx[right]-1)/2,v=z+(dz[d]+dz[right]-1)/2;
      if (!wet(u,v)) d=right;
      else if (wet(u+dx[left],v+dz[left])) d=left;
    }
  }
  for (let z=0;z<h;z++) for (let x=0;x<w;x++) {
    const i=z*w+x;
    if (!(mask[i]&1)) continue;
    if (!(mask[i]&2) && !wet(x,z-1)) follow(x,z,0);
    if (!(mask[i]&4) && !wet(x,z+1)) follow(x+1,z+1,2);
  }
  bodies.sort((a,b)=>a.size-b.size);
  for (const hole of holes) {
    const size=area(hole);
    // Sample the water side of the edge. Separate bodies can share a corner.
    const [[x,z],[u,v]]=hole,dx=Math.sign(u-x),dz=Math.sign(v-z);
    const p=[x+(dx-dz)/2,z+(dz+dx)/2];
    const body=bodies.find(b=>b.size>size && (b.coast??=shoreline(b.points)).location(p)>0);
    if (body) body.islands.push(hole);
  }
  const features=[];
  for (const body of bodies.reverse()) {
    const size=body.size-body.islands.reduce((n,r)=>n+area(r),0);
    if (size<min) {small++;continue;}
    const {points,islands}=body;
    if ([points,...islands].some(r=>r.length>100000 || !simple(r)) ||
        islands.some(r=>!body.coast.contains(r))) {skipped++;continue;}
    features.push({points,islands,type:"water",category:"Water"});
  }
  return {features,small,skipped};
}


// uNmINeD 0.20.11 config/default/cubiomes.biomecolors.java.txt.
// Exact matches keep other biomes (including ice spikes) out of the water.
const rivers=new Set([0x0000ff,0xa0a0ff,0x00ff80]);
const oceans=new Set([
  0x000070,0x000030, // ocean, deep
  0x202070,0x202038, // cold, deep cold
  0x7070d6,0x404090, // frozen, deep frozen
  0x000090,0x000040, // lukewarm, deep lukewarm
  0x0000ac,0x000050, // warm, deep warm
  0xff8000 // earlier FS2 preset
]);
export function biomePixel(r,g,b,a) {
  if (a<220) return 0;
  const rgb=(r<<16)|(g<<8)|b;
  return rivers.has(rgb)?1:oceans.has(rgb)?2:0;
}

// Fill only between original wet samples in the same biome. Never propagate
// inferred pixels into the next scan or cross a dry biome boundary.
export function bridgeGaps(mask,surface,w,h,gap) {
  const result=new Uint8Array(mask.length);
  function scan(start,stride,count) {
    let last=-1;
    for (let j=0,i=start;j<count;j++,i+=stride) {
      if (!mask[i]) {last=-1;continue;}
      if (!surface[i]) continue;
      result[i]=1;
      if (last>=0 && j-last<=gap+1)
        for (let k=last+1;k<j;k++) result[start+k*stride]=1;
      last=j;
    }
  }
  for (let z=0;z<h;z++) scan(z*w,1,w);
  for (let x=0;x<w;x++) scan(x,w,h);
  return result;
}

async function detect({file,biome,box,ice,gap,kind}) {
  const {bw,bh}=box;
  if (bw*bh>80000000 || Math.max(bw,bh)>16384) throw Error("Export a smaller area at 1:1.");
  const surface=file && await readPixels(file,bw,bh,(r,g,b,a)=>surfacePixel(r,g,b,a,ice));
  if (!biome) return traceWater(surface,box);
  const regions=await readPixels(biome,bw,bh,biomePixel);
  if (!regions.some(Boolean)) throw Error("No river or ocean biome colors found. Open the saved PNG and check for the flat blue biome colors. Export the biome view at 1:1 without shading or resizing.");
  const result={features:[],small:0,skipped:0};
  for (const [id,category] of [[1,"River"],[2,"Ocean"]]) {
    if (kind!=="both" && kind!==category) continue;
    const mask=regions.map(v=>Number(v===id));
    const part=traceWater(surface?bridgeGaps(mask,surface,bw,bh,gap):mask,box);
    for (const f of part.features) result.features.push({...f,category});
    result.small+=part.small;
    result.skipped+=part.skipped;
  }
  return result;
}

async function readPixels(file,bw,bh,classify) {
  const bitmap=await createImageBitmap(file);
  try {
    if (bitmap.width!==bw || bitmap.height!==bh)
      throw Error("Expected "+bw+" × "+bh+" pixels at 1:1. This image is "+bitmap.width+" × "+bitmap.height+". Check both corners and zoom.");
    const mask=new Uint8Array(bw*bh);
    const ctx=new OffscreenCanvas(bw,256).getContext("2d",{willReadFrequently:true});
    for (let z=0;z<bh;z+=256) {
      const rows=Math.min(256,bh-z);
      ctx.clearRect(0,0,bw,rows);
      ctx.drawImage(bitmap,0,z,bw,rows,0,0,bw,rows);
      const {data}=ctx.getImageData(0,0,bw,rows);
      for (let i=0;i<data.length;i+=4)
        mask[z*bw+i/4]=classify(data[i],data[i+1],data[i+2],data[i+3]);
    }
    return mask;
  } finally {bitmap.close();}
}

if (typeof WorkerGlobalScope!=="undefined" && self instanceof WorkerGlobalScope) {
  self.onmessage=async e=>{
    try {self.postMessage(await detect(e.data));}
    catch (err) {self.postMessage({error:err.message});}
  };
}
