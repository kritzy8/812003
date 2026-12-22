import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { imageDims, slug } from "./validate.mjs";
import { Problem } from "./store.mjs";
import { mediaWriter } from "./storage.mjs";

export const limits=new Map([["map-picture",60e6],["city-flag",5e6],["dept-logo",5e6],["wiki-image",40e6],["world-tiles",200e6]]);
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
      const {x0,z0,bw,bh,scale,keepSharpest,worldScale=keepSharpest?scale:1}=JSON.parse(params.get("options"));
      if (![x0,z0,bw,bh].every(Number.isSafeInteger) || ![1,2,4].includes(scale) ||
          bw*scale!==dims.w || bh*scale!==dims.h) throw new Problem("Picture dimensions do not match the rendered area and zoom.");
      if (![1,2,4].includes(worldScale) || worldScale>scale)
        throw new Problem("Choose a world resolution within the source image's zoom.");
      const data=structuredClone(store.work.maps);
      const crops=[], skipped=[], files=new Map();
      for (const city of data.maps) {
        const left=(city.x0-x0)*scale, top=(city.z0-z0)*scale;
        const w=(city.blocksW ?? city.w/city.scale)*scale;
        const h=(city.blocksH ?? city.h/city.scale)*scale;
        delete city.detail;
        if (![w,h].every(Number.isInteger) || w<1 || h<1 || w>16383 || h>16383 ||
            left<0 || top<0 || left+w>dims.w || top+h>dims.h) {
          skipped.push(city.city);
          continue;
        }
        const filename="city-"+crops.length+".webp";
        const img="img/map/"+id+"-"+filename;
        files.set(img,path.join(dir,filename));
        crops.push([left,top,left+w,top+h]);
        Object.assign(city,{img,scale,w,h,blocksW:w/scale,blocksH:h/scale,detail:scale>worldScale});
      }
      const config=path.join(dir,"settings.json");
      fs.writeFileSync(config,JSON.stringify({crops,minLevel:Math.log2(scale/worldScale)}));
      const info=JSON.parse(await run("maptiles.py",config));
      const tiles="img/map/"+id;
      for (const f of fs.readdirSync(out,{recursive:true})) {
        if (f.endsWith(".webp")) files.set(tiles+"/"+f.replaceAll("\\","/"),path.join(out,f));
      }
      check();
      const {w,h,tile,levels,minLevel}=info;
      data.world={...data.world,x0,z0,scale,w,h,tile,levels,minLevel,tiles};
      return {...store.change("set",{name:"maps",data},files),tiles:info.count,megabytes:info.megabytes,
        cities:crops.length,skipped};
    }
    if (key==="wiki-image" || key==="city-flag") {
      await run("imgconv.py",...(key==="city-flag"?["384","92"]:["1600","82"]));
      bytes=fs.readFileSync(out);
      ext="webp";
    }
    check();
    const folder={"wiki-image":"wiki","dept-logo":"dept","city-flag":"flag","map-picture":"map"}[key];
    const img="img/"+folder+"/"+id+"."+ext;
    store.db.exec("BEGIN IMMEDIATE");
    try {
      mediaWriter(store.db)(img,bytes,0);
      store.db.exec("COMMIT");
    } catch (error) {
      if (store.db.isTransaction) store.db.exec("ROLLBACK");
      throw error;
    }
    return {ok:true,img,...dims};
  } finally {
    processing=false;
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
