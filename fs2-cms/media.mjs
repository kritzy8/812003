import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { imageDims, slug } from "./validate.mjs";
import { Problem } from "./store.mjs";

export const limits=new Map([["map-picture",60e6],["dept-logo",5e6],["wiki-image",40e6],["world-tiles",200e6]]);
let processing=false;
export async function upload(store,key,params,bytes,check) {
  const dims=imageDims(bytes);
  if (!dims?.w || !dims.h) throw new Problem("Choose a valid PNG, JPEG or WebP image.");
  const png=bytes.subarray(0,8).toString("hex")==="89504e470d0a1a0a";
  const jpg=bytes.subarray(0,3).toString("hex")==="ffd8ff";
  const webp=bytes.toString("latin1",0,4)==="RIFF" && bytes.toString("latin1",8,12)==="WEBP";
  if (!png && !jpg && !webp) throw new Problem("Invalid image format.");
  let ext=png?"png":jpg?"jpg":"webp";
  const id=(slug(params.get("name")||"image").slice(0,55)||"image")+"-"+randomUUID();
  const world=key==="world-tiles";
  if (dims.w*dims.h>(world?300e6:80e6)) throw new Problem("Image dimensions are too large.");
  if (processing) throw new Problem("Image conversion in progress. Try again shortly.",409);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"fs2-"));
  processing=true;
  try {
    const input=path.join(dir,"source."+ext), out=path.join(dir,world?"tiles":"wiki.webp");
    const run=async (script,...args)=>{
      fs.writeFileSync(input,bytes);
      try {
        return (await promisify(execFile)(process.platform==="win32"?"python":"python3",
          [path.join(import.meta.dirname,script),input,out,...args],{timeout:1200000})).stdout;
      } catch { throw new Problem("Conversion failed. Check the image, available memory and Pillow installation."); }
    };
    if (world) {
      const {x0,z0,bw,bh,scale,keepSharpest}=JSON.parse(params.get("options"));
      if (![x0,z0,bw,bh].every(Number.isInteger) || !(scale>0) ||
          bw*scale!==dims.w || bh*scale!==dims.h) throw new Problem("Picture dimensions do not match the rendered area and zoom.");
      const info=JSON.parse(await run("maptiles.py",keepSharpest?"0":"1"));
      const tiles="img/map/"+id;
      function* files() {
        for (const f of fs.readdirSync(out,{recursive:true}))
          if (f.endsWith(".webp")) yield [tiles+"/"+f.replaceAll("\\","/"),fs.readFileSync(path.join(out,f))];
      }
      check();
      const data=structuredClone(store.work.maps);
      const {w,h,tile,levels,minLevel}=info;
      data.world={...data.world,x0,z0,scale,w,h,tile,levels,minLevel,tiles};
      return {...store.change("set",{name:"maps",data},files()),tiles:info.count,megabytes:info.megabytes};
    }
    if (key==="wiki-image") {
      await run("imgconv.py","1600","82");
      bytes=fs.readFileSync(out);
      ext="webp";
    }
    check();
    const folder=key==="wiki-image"?"wiki":key==="dept-logo"?"dept":"map";
    const img="img/"+folder+"/"+id+"."+ext;
    store.db.prepare("INSERT INTO media VALUES(?,?,0)").run(img,bytes);
    return {ok:true,img,...dims};
  } finally {
    processing=false;
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
