import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Store, Problem } from "./store.mjs";

const port = Number(process.env.PORT || 4173);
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
const site = origin(process.env.SITE_ORIGIN || "http://localhost:8080");
if (site.origin === admin.origin) throw Error("Use separate origins for the editor and public site.");
const secure = admin.protocol === "https:";
const cookie = secure ? "__Host-portfolio" : "portfolio";
const hash = s => createHash("sha256").update(s).digest();
if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 16) {
  throw Error("Set ADMIN_PASSWORD to a unique password of at least 16 characters.");
}
const password = hash(process.env.ADMIN_PASSWORD);
delete process.env.ADMIN_PASSWORD;
const source = path.resolve(import.meta.dirname, "..");
if (!process.env.CMS_DATA) throw Error("Set CMS_DATA to a private data directory.");
const data = path.resolve(process.env.CMS_DATA);
const root = path.resolve(process.env.CMS_PUBLIC || path.join(data,"public"));
function contains(a,b) {
  const rel = path.relative(a,b);
  return !rel || (!rel.startsWith("..") && !path.isAbsolute(rel));
}
if (contains(source,root) || contains(root,source) || contains(root,data) || contains(source,data)) {
  throw Error("Use a dedicated output directory, separate from the source and database.");
}
fs.mkdirSync(data, {recursive:true});
const store = new Store(source,root,path.join(data,"portfolio.sqlite"));
const sessions = new Map();
const hours = 8;
let attempts = [];
const file = name => fs.readFileSync(path.join(import.meta.dirname,name),"utf8");
const editor = file("editor.html").replaceAll("PUBLIC_ORIGIN",site.origin);
const types = {".webp":"image/webp",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",
  ".gif":"image/gif",".avif":"image/avif",".svg":"image/svg+xml",".ico":"image/x-icon"};
const html = "text/html; charset=utf-8";
const json = "application/json; charset=utf-8";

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
    const route = url.pathname.replace(/^\/_admin(?=\/|$)/,"/admin");
    const get = req.method === "GET";
    if (!get && req.method !== "POST") throw new Problem("Method not allowed.",405);
    if (!get && (req.headers.origin !== admin.origin || req.headers["x-admin"] !== "1")) throw new Problem("Invalid origin.",403);
    if (get && route === "/healthz") return send(200,{ok:true});
    const token = req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(cookie+"="))?.slice(cookie.length+1);
    const now = Date.now();
    for (const [key,expires] of sessions) if (expires <= now) sessions.delete(key);
    const signedIn = sessions.has(token);
    if (get && ["/","/admin","/admin/"].includes(route)) return send(200,signedIn ? editor : file("login.html"),html);
    if (get && route === "/login.js") return send(200,file("login.js"),"text/javascript; charset=utf-8");
    const setCookie = (value,seconds) => res.setHeader("Set-Cookie",
      cookie+"="+value+"; HttpOnly; SameSite=Strict; Path=/; Max-Age="+seconds+(secure ? "; Secure" : ""));
    if (!get && route === "/admin/api/login") {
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
    if (get && route === "/editor.js") return send(200,file("editor.js"),"text/javascript; charset=utf-8");
    if (get && route.startsWith("/img/")) {
      const src = decodeURIComponent(route).slice(1);
      const mime = types[path.extname(src).toLowerCase()];
      if (!mime || !/^img\/[\w. /()-]+$/.test(src) || src.includes("..")) throw new Problem("Unknown image.",404);
      const target = path.join(root,src);
      if (!fs.existsSync(target)) throw new Problem("Image missing.",404);
      return send(200,fs.readFileSync(target),mime);
    }
    if (!route.startsWith("/admin/api/")) throw new Problem("Unknown page.",404);
    const key = route.slice("/admin/api/".length);
    if (get) {
      res.setHeader("X-Revision",store.id);
      return send(200,store.get(key,url.searchParams));
    }
    if (key === "logout") {
      sessions.delete(token);
      setCookie("",0);
      return send(200,{ok:true});
    }
    const upload = key === "upload";
    const raw = await body(req,upload ? 15000000 : 2000000);
    if (!sessions.has(token)) throw new Problem("Session expired.",401);
    if (req.headers["if-match"] !== String(store.id)) throw new Problem("Content changed in another tab. Copy your edits and reload before publishing.",409);
    const result = upload ? store.upload(url.searchParams,raw) : store.change(key,JSON.parse(raw));
    res.setHeader("X-Revision",store.id);
    send(200,result);
  } catch (err) {
    const bad = err instanceof SyntaxError || err instanceof TypeError || err instanceof URIError;
    if (!(err instanceof Problem) && !bad) console.error(err);
    send(err.status || (bad ? 400 : 500), {ok:false, errors:[err instanceof Problem ? err.message :
      bad ? "Check the submitted fields." : "The server could not complete the change. Check the server logs."]});
  }
});
export {server, store};
if (import.meta.main) server.listen(port,host,()=>console.log("kritzy_8 ready at "+admin.origin+"/_admin"));
