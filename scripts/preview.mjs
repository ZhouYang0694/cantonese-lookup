// Node 24+. Listen on loopback only, never mount the repository or .dev.vars.
import {createServer} from "node:http";
import {readFile,realpath} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {join,extname,sep} from "node:path";
import {api} from "../gateway/service.mjs";
import {localDB} from "./local-db.mjs";

const root=await realpath(fileURLToPath(new URL("../docs",import.meta.url)));
const port=Number(process.env.PORT || 8470);
const host="127.0.0.1:"+port, origin="http://"+host;
const types={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",
  ".json":"application/json",".svg":"image/svg+xml",".woff2":"font/woff2",".wav":"audio/wav",".txt":"text/plain; charset=utf-8",".md":"text/plain; charset=utf-8",".gz":"application/gzip"};
const demo=process.argv.includes("--demo"), live=process.argv.includes("--live");
const fixtures=process.argv.includes("--fixtures");
if ([demo,live,fixtures].filter(Boolean).length!==1) throw Error("Choose --demo for local preview or --live for billable queries.");
// Synthetic answers belong to the browser regression suite only. A local
// replay requires an exact match, including all evidence and sense IDs.
let provider=null,examples=[];
if (fixtures) {
  const test=await import("../tests/fixtures.mjs");
  provider=test.demoAnswer;
  examples=test.demoQueries;
} else if (demo) {
  const data=await readFile(new URL("../local/replay.jsonl",import.meta.url),"utf8").catch(e=>{
    if (e.code!=="ENOENT") throw e;
    return "";
  });
  const records=new Map();
  for (const line of data.split("\n").filter(Boolean)) {
    const {task,material,draft,usage}=JSON.parse(line);
    if (!["expand","analyze"].includes(task)) continue;
    records.set(JSON.stringify([task,material]),{draft,usage});
    examples.push(material.context || material.query);
  }
  provider=(task,material)=>records.get(JSON.stringify([task,material])) || {draft:null,usage:null};
}
if (live && !process.env.DEEPSEEK_API_KEY) throw Error("Missing DEEPSEEK_API_KEY.");
const env={DB:localDB(),QUOTA_SECRET:crypto.randomUUID(),DEEPSEEK_API_KEY:live?process.env.DEEPSEEK_API_KEY:null};
const server=createServer(async (req,res)=>{
  res.setHeader("X-Content-Type-Options","nosniff");
  const stop=status=>{res.writeHead(status);res.end();};
  try {
    if (req.headers.host!==host || !req.url.startsWith("/") || req.url.startsWith("//")) return stop(403);
    const url=new URL(req.url,origin);
    if (url.origin!==origin) return stop(403);
    if (url.pathname.startsWith("/api/")) {
      if (!["POST","OPTIONS"].includes(req.method)) return stop(405);
      const headers=new Headers();
      for (const name of ["origin","content-type","x-yue-visitor"]) if (req.headers[name]) headers.set(name,req.headers[name]);
      headers.set("CF-Connecting-IP",req.socket.remoteAddress);
      const request=new Request(url,{method:req.method,headers,body:req,duplex:"half"});
      const response=await api(request,env,origin,provider);
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());
      return;
    }
    if (!["GET","HEAD"].includes(req.method)) return stop(405);
    const route=decodeURIComponent(url.pathname);
    const filename=await realpath(join(root,route,route.endsWith("/")?"index.html":""));
    const mime=types[extname(filename)];
    if (!filename.startsWith(root+sep) || !mime) return stop(404);
    let data=await readFile(filename);
    if (filename===join(root,"index.html")) {
      // Never contact a production Worker when serving a release build locally.
      const html=data.toString().replace(/<meta name="dictionary-api"[^>]*>/gu,"");
      const tags=[...new Set(examples)].map(encodeURIComponent).join(",");
      const mode=live?"":' data-examples="'+tags+'"'+(demo?' data-replay="true"':'');
      data=Buffer.from(live || examples.length ? html.replace("<head>",'<head><meta name="dictionary-local" content="1"'+mode+'>') : html);
    }
    let status=200, part=data;
    const headers={"Content-Type":mime,"Cache-Control":"no-cache"};
    if (mime==="audio/wav") {
      headers["Accept-Ranges"]="bytes";
      const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
      if (range) {
        const start=Number(range[1]), end=range[2]?Math.min(Number(range[2]),data.length-1):data.length-1;
        if (start>end) {res.setHeader("Content-Range","bytes */"+data.length);return stop(416);}
        part=data.subarray(start,end+1);status=206;
        headers["Content-Range"]="bytes "+start+"-"+end+"/"+data.length;
      }
    }
    res.writeHead(status,{...headers,"Content-Length":part.length});
    res.end(req.method==="HEAD"?null:part);
  } catch {stop(404);}
});
server.listen(port,"127.0.0.1",()=>console.log(origin+"/",live?"Billing enabled":fixtures?"Synthetic test fixtures":examples.length?"Recorded API replay":"Dictionary only"));
