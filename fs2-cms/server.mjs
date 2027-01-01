import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Store, Problem, source } from "./store.mjs";
import {storageReport} from "./storage.mjs";
import {archiveLimit,mediaUsage,exportMedia,changeMedia} from "./media-archive.mjs";
import { atlasData } from "./land.mjs";
import { limits, upload } from "./media.mjs";
import { StaticDeployment } from "./deployment.mjs";
import { ModSync } from "./mod-sync.mjs";

const port = Number(process.env.PORT || 4174);
const host = process.env.BIND || "127.0.0.1";
function origin(value) {
  const url = new URL(value);
  if (url.origin !== value || !(url.protocol === "https:" ||
    (url.protocol === "http:" && ["localhost","127.0.0.1"].includes(url.hostname)))) {
    throw Error("Use an HTTPS origin or localhost without a trailing slash.");
  }
  return url;
}
const admin = origin(process.env.ADMIN_ORIGIN || "http://localhost:" + port);
const site = origin(process.env.SITE_ORIGIN || "http://localhost:8081");
if (site.origin === admin.origin) throw Error("Use separate origins for the editor and public site.");
const secure = admin.protocol === "https:";
const cookie = secure ? "__Host-fs2" : "fs2";
const hash = s => createHash("sha256").update(s).digest();
if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 16) {
  throw Error("Set ADMIN_PASSWORD to a unique password of at least 16 characters.");
}
const password = hash(process.env.ADMIN_PASSWORD);
delete process.env.ADMIN_PASSWORD;
if (!process.env.CMS_DATA) throw Error("Set CMS_DATA to a private directory.");
const store = new Store(process.env.CMS_DATA);
const deployment = new StaticDeployment(process.env.STATIC_EXPORT_DIR,source);
export const modSync = new ModSync(store);
const buildExport = () => deployment.build(store,modSync.snapshot());
if (!import.meta.main && deployment.root) buildExport();
const base = "/frozenserver2/_admin";
const sessions = new Map();
const hours = 8;
let attempts = [];
const file = name => fs.readFileSync(path.join(import.meta.dirname,name),"utf8");
const types = {".webp":"image/webp",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",
  ".gif":"image/gif",".avif":"image/avif",".svg":"image/svg+xml",".ico":"image/x-icon"};
const html = "text/html; charset=utf-8";
const json = "application/json; charset=utf-8";
function mapPage(html,version) {
  const updated=store.state.mapTimes[version];
  return html.replace('id="mapUpdated"',()=>`id="mapUpdated" datetime="${updated || ""}"`);
}

async function body(req, limit) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw new Problem("Request too large.",413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const server = http.createServer(async (req,res) => {
  const send = (code, value, type = json) => {
    res.writeHead(code, {"Content-Type":type});
    res.end(type === json ? JSON.stringify(value) : value);
  };
  res.setHeader("Cache-Control","private, no-store");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("X-Robots-Tag","noindex, nofollow");
  res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; font-src https://fonts.gstatic.com https://cdnjs.cloudflare.com; img-src 'self' data: blob: https:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  try {
    if (req.headers.host !== admin.host) throw new Problem("Wrong host.",403);
    const url = new URL(req.url, admin);
    const route = url.pathname;
    const get = req.method === "GET";
    if (!get && req.method !== "POST") throw new Problem("Method not allowed.",405);
    if (!get && (req.headers.origin !== admin.origin || req.headers["x-admin"] !== "1")) throw new Problem("Invalid origin.",403);
    if (get && route === "/healthz") return send(200,{ok:true});
    const token = req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(cookie+"="))?.slice(cookie.length+1);
    const now = Date.now();
    for (const [key,expires] of sessions) if (expires <= now) sessions.delete(key);
    const signedIn = sessions.has(token);
    const page=route.replace(/\/$/,"");
    if (get && !signedIn && ["",base,base+"/data",base+"/transit",base+"/land",base+"/mods"].includes(page)) return send(200,file("login.html"),html);
    if (get && route === "/login.js") return send(200,file("login.js"),"text/javascript; charset=utf-8");
    if (get && route === base+"/ui.js") return send(200,file("../webapp/transit/ui.js"),js);
    const setCookie = (value,seconds) => res.setHeader("Set-Cookie",
      cookie+"="+value+"; HttpOnly; SameSite=Strict; Path=/; Max-Age="+seconds+(secure ? "; Secure" : ""));
    if (!get && route === base+"/api/login") {
      const input = await body(req,1024);
      attempts = attempts.filter(t => now-t < 60000);
      if (attempts.length >= 10) throw new Problem("Too many attempts. Try again in a minute.",429);
      if (!timingSafeEqual(password,hash(input))) {
        attempts.push(now);
        throw new Problem("Incorrect password.",401);
      }
      const id = randomBytes(32).toString("hex");
      sessions.delete(token);
      sessions.set(id,now+hours*3600000);
      setCookie(id,hours*3600);
      return send(200,{ok:true});
    }
    if (!signedIn) throw new Problem("Sign in again in a new tab, then retry your changes.",401);
    const pages=new Map([["","admin"],[base,"admin"],[base+"/data","data"],[base+"/transit","transit"],[base+"/land","land"]]);
    pages.set(base+"/mods","mods");
    if (get && [base+"/mods","/frozenserver2/mod-tracker","/frozenserver2/mod-tracker.html"].includes(page)) {
      const policy=res.getHeader("Content-Security-Policy");
      const cdn=page===base+"/mods" ? "" : " https://cdn.modrinth.com";
      res.setHeader("Content-Security-Policy",policy.replace("connect-src 'self'","connect-src 'self' https://api.modrinth.com"+cdn));
    }
    if (get && pages.has(page)) {
      const template=file(pages.get(page)+".html")
        .replace("CURRENT_REVISION",String(store.id)).replace("PUBLIC_ORIGIN",site.origin);
      return send(200,mapPage(template,"admin"),html);
    }
    const asset=route.slice(base.length+1);
    if (get && route.startsWith(base+"/")) {
      if (asset==="editor.css") return send(200,file(asset),types[".css"]);
      if (asset==="water.mjs" || asset==="geometry.mjs" || asset==="linked-plots.mjs") return send(200,file(asset),js);
      if (/^(admin|data|transit|land|map-import|workspace|mods|releases)\.js$/.test(asset)) return send(200,file(asset),js);
      if (/^(transit-(render|overview|editor|map)\.js|fa-icons\.json)$/.test(asset))
        return send(200,file("../webapp/transit/"+asset),asset.endsWith(".json")?"application/json":js);
    }
    if (!route.startsWith(base+"/api/")) {
      if (get) return serve(res,route,true);
      throw new Problem("Unknown page.",404);
    }
    const key=route.slice((base+"/api/").length), params=url.searchParams;
    if (get) {
      switch(key) {
        case "land": return send(200,store.land());
        case "land-editor": return send(200,store.landEditor());
        case "atlas": return send(200,atlasData(store.work,true));
        case "places": return send(200,store.places());
        case "status": return send(200,store.info());
        case "mod-sync": return send(200,modSync.status());
        case "deployment": return send(200,deployment.status());
        case "history": return send(200,store.history());
        case "storage": return send(200,storageReport(store.db));
        case "media-usage": return send(200,mediaUsage(store.db));
        case "news": return send(200,store.get("news"));
        case "set": return send(200,store.get(params.get("name")));
        case "transit-plans": return send(200,Object.entries(store.state.plans).map(([k,v])=>
          ({id:k.slice(8),name:v.plan?.name||k.slice(8)})));
        default: throw new Problem("Unknown section.",404);
      }
    }
    if (key==="logout") {
      sessions.delete(token);
      setCookie("",0);
      return send(200,{ok:true});
    }
    const check=()=>{
      if (!(sessions.get(token)>Date.now())) throw new Problem("Session expired.",401);
      store.check(req.headers["if-match"]);
    };
    check();
    const archiveUpload=key==="media-remove" || key==="media-restore";
    const bytes=await body(req,archiveUpload?archiveLimit:limits.get(key)||8e6);
    check();
    if (key==="mod-sync") {
      const status=modSync.status();
      if (status.running || status.manual>Date.now()) throw new Problem("Please wait until the next manual check is available.",429);
      await modSync.refresh(true);
      return send(200,modSync.status());
    }
    if (key==="deployment") {
      if (!deployment.root) throw new Problem("Static deployment export is disabled.",409);
      if (import.meta.main) await modSync.refresh();
      check();
      return send(200,buildExport());
    }
    if (key==="media-export") {
      const file=exportMedia(store.db,params.get("id"));
      res.setHeader("Content-Disposition",'attachment; filename="archive.fs2media"');
      return send(200,file,"application/octet-stream");
    }
    if (archiveUpload) {
      const result=changeMedia(store.db,key,params.get("id"),bytes);
      if (result.ok && deployment.root) result.deployment=buildExport();
      return send(200,result);
    }
    const result=limits.has(key)?await upload(store,key,params,bytes,check):
      store.change(key,key==="transit-plan-delete"?{id:params.get("id")}:JSON.parse(bytes));
    if (key==="publish" && result.ok) {
      if (import.meta.main) await modSync.refresh().catch(error=>console.error("Mod refresh failed",error.message));
      if (deployment.root) result.deployment=buildExport();
    }
    send(result.ok?200:400,result);
  } catch (err) {
    const bad = err instanceof SyntaxError || err instanceof TypeError || err instanceof URIError;
    if (!(err instanceof Problem) && !bad) console.error(err);
    send(err.status || (bad ? 400 : 500), {ok:false, errors:[err instanceof Problem ? err.message :
      bad ? "Check the submitted fields." : "The server could not complete the change. Check the server logs."]});
  }
});
export {server, store};

const js="text/javascript; charset=utf-8";
Object.assign(types,{".html":html,".css":"text/css; charset=utf-8",".js":js,".mjs":js,".woff2":"font/woff2"});
function serve(res,route,preview) {
  const reply=(type,value)=>{
    res.writeHead(200,{"Content-Type":type});
    res.end(value);
  };
  const content=preview?store.preview:store.live;
  if (route==="/frozenserver2/data/atlas.json") return reply(json,JSON.stringify(atlasData(preview?store.work:store.state.live)));
  if (route==="/webapp/transit/fs2-network.json") return reply(json,content.get("network"));
  if (["/","/frozenserver2","/fs2","/fs2/"].includes(route)) {
    res.writeHead(302,{Location:"/frozenserver2/"});
    return res.end();
  }
  if (!route.startsWith("/frozenserver2/")) throw new Problem("Not found",404);
  let rel=decodeURIComponent(route.slice("/frozenserver2/".length))||"index.html";
  if (rel==="data/mod-snapshot.js") {
    const mode=preview?"preview":"live";
    return reply(js,`window.FS2_MOD_MODE = "${mode}"; window.FS2_MOD_SNAPSHOT = ${JSON.stringify(modSync.snapshot())};`);
  }
  if (rel==="data/mod-cache.json") return reply(json,JSON.stringify(modSync.snapshot()));
  if (rel.startsWith("data/") && content.has(rel)) return reply(js,content.get(rel));
  if (!path.extname(rel)) rel+=".html";
  if (rel.startsWith("img/")) {
    const row=store.db.prepare("SELECT bytes FROM media JOIN blobs ON blobs.id=media.blob_id WHERE src=? AND (public OR ?)").get(rel,Number(preview));
    if (row) return reply(types[path.extname(rel)],row.bytes);
  }
  if (!/^(?:[a-z0-9-]+\.html|(?:css|js|img|html)\/[\p{L}\p{M}\d_ .()/-]+)$/u.test(rel) ||
      rel.includes("..") || rel.includes("/.") || !Object.hasOwn(types,path.extname(rel)))
    throw new Problem("Not found",404);
  const target=path.join(source,rel);
  if (!fs.statSync(target,{throwIfNoEntry:false})?.isFile()) throw new Problem("Not found",404);
  if (rel==="map.html") return reply(html,mapPage(fs.readFileSync(target,"utf8"),preview?"preview":"live"));
  reply(types[path.extname(rel)],fs.readFileSync(target));
}

export const web=http.createServer((req,res)=>{
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Cache-Control","no-cache");
  try {
    if (!["GET","HEAD"].includes(req.method)) throw new Problem("Method not allowed",405);
    serve(res,new URL(req.url,site).pathname,false);
  } catch (e) {
    res.writeHead(e.status||404,{"Content-Type":"text/plain"});
    res.end("Not found");
  }
});
if (import.meta.main) {
  server.listen(port,host,()=>console.log("FS2 editor "+admin.origin+base));
  web.listen(Number(process.env.WEB_PORT||8081),host,()=>console.log("FS2 site "+site.origin+"/frozenserver2/"));
  modSync.start().then(()=>{ if (deployment.root) buildExport(); });
}
