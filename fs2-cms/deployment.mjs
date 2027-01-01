import fs from "node:fs";
import path from "node:path";
import {createHash, randomUUID} from "node:crypto";
import {atlasData} from "./land.mjs";

const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const assets=/\.(?:css|m?js|json|webp|png|jpe?g|gif|svg|avif|ico|woff2?)$/i;
const images=/\.(?:webp|png|jpe?g|gif|svg|avif|ico)$/i;
const staticTypes={css:/\.(?:css|woff2?)$/i,js:/\.m?js$/i,img:images,html:/\.html$/i};
const prefix="frozenserver2/";

function mediaPath(src) {
  if (!/^img\/[\p{L}\p{M}\d_ .()/-]+$/u.test(src) || !images.test(src) ||
      src.split("/").some(part=>!part || part.startsWith(".") || /[. ]$/.test(part)))
    throw Error("Invalid public media path: "+src);
  return prefix+src;
}

// Match the public viewer's tile calculation at every available zoom level.
function validateMedia(data,files) {
  const missing=new Set();
  const check=src=>{
    if (src && !/^https?:\/\//i.test(src) && !files.has(mediaPath(src))) missing.add(src);
  };
  for (const city of data.addresses.cities) check(city.flag);
  for (const nation of data.addresses.atlas || []) {
    for (const city of nation.cities) if (city.image) check(city.image.split("?")[0]);
  }
  for (const department of data.departments.entries) check(department.logo);
  for (const article of data.wiki.articles) {
    check(article.hero);
    for (const image of article.infobox?.images || []) check(image.src);
    const body=(article.body || "").replace(/`[^`\n]*`/g,"");
    for (const [,src] of body.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) check(src);
  }
  for (const city of data.maps.maps) check(city.img);
  const world=data.maps.world;
  if (world) {
    check(world.img);
    const {w,h,tile,tiles,levels,minLevel=0}=world;
    if (![w,h,tile].every(value=>Number.isSafeInteger(value) && value>0) ||
        !Number.isInteger(minLevel) || !Number.isInteger(levels) || minLevel<0 || levels<minLevel || levels>32 || !tiles)
      throw Error("Published world tile metadata is invalid.");
    for (let level=minLevel;level<=levels;level++) {
      const size=tile*2**level;
      for (let y=0;y<Math.ceil(h/size);y++) for (let x=0;x<Math.ceil(w/size);x++)
        check(`${tiles}/${level}/${x}_${y}.webp`);
    }
  }
  if (missing.size) throw Error(`Missing ${missing.size} published image file(s): ${[...missing].slice(0,5).join(", ")}`);
}

function localAsset(rel,value,files,codeVersion) {
  if (!value || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(value)) return value;
  const url=new URL(value,"https://export.invalid/"+rel);
  const target=decodeURIComponent(url.pathname.slice(1));
  if (!assets.test(target)) return value;
  const file=files.get(target);
  if (!file) {
    if (target.startsWith(prefix) || target==="webapp/transit/fs2-network.json")
      throw Error(`Missing asset ${target} referenced by ${rel}`);
    return value; // Shared assets outside the FS2 deployment already belong to the host site.
  }
  const version=target.startsWith(prefix+"js/") || target.startsWith(prefix+"css/")?codeVersion:file.hash.slice(0,12);
  const original=value.split(/[?#]/,1)[0];
  url.searchParams.set("v",version);
  return original+url.search+url.hash;
}

function snapshot(store,source,folder,modRecords) {
  const files=new Map();
  const write=(rel,bytes)=>{
    const target=path.join(folder,rel);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,bytes);
    files.set(rel,{hash:digest(bytes),size:Buffer.byteLength(bytes)});
  };
  // A private database URL must never be copied even if a file with that name exists in the checkout.
  const managedMedia=new Set(store.db.prepare("SELECT src FROM media").all().map(row=>prefix+row.src));
  const copy=(dirname,relative="",type=/^[a-z0-9-]+\.html$/i)=>{
    for (const entry of fs.readdirSync(dirname,{withFileTypes:true})) {
      if (entry.name.startsWith(".")) continue;
      const rel=relative+entry.name, target=path.join(dirname,entry.name);
      if (entry.isDirectory() && relative) copy(target,rel+"/",type);
      else if (entry.isFile() && type.test(rel) && !managedMedia.has(prefix+rel)) write(prefix+rel,fs.readFileSync(target));
    }
  };
  copy(source);
  for (const dir of ["css","js","img","html"]) {
    const location=path.join(source,dir);
    if (fs.existsSync(location)) copy(location,dir+"/",staticTypes[dir]);
  }
  // The CMS's public listener gives managed media precedence over static files.
  for (const {src,bytes} of store.db.prepare("SELECT src,bytes FROM media JOIN blobs ON blobs.id=media.blob_id WHERE public=1").iterate())
    write(mediaPath(src),bytes);
  for (const [rel,content] of store.live)
    write(rel==="network"?"webapp/transit/fs2-network.json":prefix+rel,content);
  write(prefix+"data/atlas.json",JSON.stringify(atlasData(store.state.live)));
  write(prefix+"data/mod-snapshot.js","window.FS2_MOD_SNAPSHOT = "+JSON.stringify(modRecords)+";\n");
  validateMedia(store.state.live,files);

  const manifestHash=filter=>digest(JSON.stringify([...files].filter(([rel])=>filter(rel)).sort(([a],[b])=>a.localeCompare(b)))).slice(0,12);
  // Module entry points share a version so imports are refreshed when any module or data dependency changes.
  const codeVersion=manifestHash(()=>true);
  const imageVersion=manifestHash(rel=>rel.startsWith(prefix+"img/map/"));
  for (const rel of [...files.keys()]) {
    if (!/\.(?:html|css|m?js)$/i.test(rel) || rel.startsWith(prefix+"data/")) continue;
    const original=fs.readFileSync(path.join(folder,rel),"utf8");
    let text=original;
    const version=value=>localAsset(rel,value,files,codeVersion);
    if (rel.endsWith(".html")) {
      text=text.replace(/\b(src|href)=(['"])([^'"]+)\2/g,(_,attr,quote,value)=>attr+"="+quote+version(value)+quote);
      if (rel===prefix+"map.html") {
        const updated=store.state.mapTimes?.live;
        if (updated) text=text.replace('id="mapUpdated"',`id="mapUpdated" datetime="${updated}"`);
      }
    } else if (rel.endsWith(".css")) {
      text=text.replace(/url\(\s*(['"]?)([^)'"\s]+)\1\s*\)/g,(_,quote,value)=>`url(${quote}${version(value)}${quote})`);
    } else {
      text=text.replace(/(\bfrom\s+|^\s*import\s*)(['"])([^'"]+\.m?js(?:\?[^'"]*)?)\2/gm,
        (_,before,quote,value)=>before+quote+version(value)+quote);
      if (rel===prefix+"js/map.js") {
        // Map data fetches are page-relative, unlike ES module imports.
        text=text.replace(/(['"])(data\/atlas\.json(?:\?[^'"]*)?|\/webapp\/transit\/fs2-network\.json(?:\?[^'"]*)?)\1/g,
          (_,quote,value)=>quote+localAsset(prefix+"map.html",value,files,codeVersion)+quote);
      }
      if (rel===prefix+"js/tiles.js")
        text=text.replace(/const imageryVersion = "\?v=[^"]*";/,`const imageryVersion = "?v=${imageVersion}";`);
    }
    if (text!==original) write(rel,text);
  }
  const entries=[...files].sort(([a],[b])=>a.localeCompare(b)).map(([file,info])=>({file,...info}));
  return {signature:digest(JSON.stringify(entries)),files:entries.length,bytes:entries.reduce((total,file)=>total+file.size,0),entries};
}

export class StaticDeployment {
  constructor(root,source) {
    this.root=root?path.resolve(root):null;
    this.source=source;
    this.state={latest:null,previous:null,error:null};
    if (!this.root) return;
    try {
      this.state=JSON.parse(fs.readFileSync(path.join(this.root,"status.json"),"utf8"));
    } catch (error) {
      if (error.code!=="ENOENT") this.state.error="Could not read previous deployment status.";
    }
  }

  status() {
    const available=release=>release && fs.existsSync(path.join(release.folder,"frozenserver2","map.html"))?release:null;
    return {enabled:!!this.root,latest:available(this.state.latest),previous:available(this.state.previous),error:this.state.error};
  }

  save(state) {
    const temp=path.join(this.root,".status-"+randomUUID()+".json");
    fs.writeFileSync(temp,JSON.stringify(state,null,2));
    fs.renameSync(temp,path.join(this.root,"status.json"));
    this.state=state;
  }

  build(store,modRecords = {}) {
    if (!this.root) return this.status();
    const relative=path.relative(this.source,this.root);
    if (!relative || (!relative.startsWith(".."+path.sep) && relative!==".." && !path.isAbsolute(relative))) {
      this.state.error="Choose a deployment directory outside the public website source.";
      return this.status();
    }
    let staging;
    try {
      fs.mkdirSync(this.root,{recursive:true});
      staging=fs.mkdtempSync(path.join(this.root,".building-"));
      const upload=path.join(staging,"upload");
      const {entries,...result}=snapshot(store,this.source,upload,modRecords);
      const latest=this.status().latest;
      if (latest?.signature===result.signature && entries.every(({file,hash,size})=>{
        const target=path.join(latest.folder,file);
        return fs.statSync(target,{throwIfNoEntry:false})?.size===size && digest(fs.readFileSync(target))===hash;
      })) {
        this.save({...this.state,error:null});
        return this.status();
      }
      const date=new Date().toISOString();
      const release=path.join(this.root,`release-${date.replace(/[:.]/g,"-")}-${randomUUID().slice(0,8)}`);
      const info={...result,date,revision:store.id,folder:path.join(release,"upload")};
      fs.writeFileSync(path.join(staging,"manifest.json"),JSON.stringify({...info,entries},null,2));
      fs.renameSync(staging,release);
      staging=null;
      this.save({latest:info,previous:latest,error:null});
    } catch (error) {
      const state={...this.state,error:error.message || "Deployment export failed."};
      this.state=state;
      try { this.save(state); } catch { /* Keep the failure visible in this session. */ }
    } finally {
      if (staging) {
        try { fs.rmSync(staging,{recursive:true,force:true}); } catch { /* An incomplete staging folder is never advertised. */ }
      }
    }
    return this.status();
  }
}
