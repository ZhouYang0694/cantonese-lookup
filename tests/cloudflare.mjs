// Optional Workers runtime check. Run at the repo root with Miniflare v5.
// All outbound requests terminate in the stub below, including provider calls.
import {createRequire} from "node:module";
const {convertV4MiniflareOptions,Miniflare,Response}=createRequire(import.meta.url)("miniflare");
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const origin="https://demo.test";
const token=crypto.randomUUID();
let calls=0;
const mf=new Miniflare(convertV4MiniflareOptions({
 modules:["public","service"].map(mod=>({type:"ESModule",path:"gateway/"+mod+".mjs"})),compatibilityDate:"2026-01-01",host:"127.0.0.1",
 bindings:{SITE_ORIGIN:origin,DEEPSEEK_API_KEY:token,QUOTA_SECRET:crypto.randomUUID(),DAILY_LOOKUP_LIMIT:2},
 d1Databases:["DB"],outboundService:async req=>{
   assert.equal(req.url,"https://api.deepseek.com/chat/completions");
   assert.equal(req.headers.get("Authorization"),"Bearer "+token);
   calls++;
   return new Response(JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify({items:[],explanation:"ok"})}}],usage:{total_tokens:20}}),{headers:{"content-type":"application/json"}});
 }
}));
try {
 const db=await mf.getD1Database("DB");
 const sql=readFileSync("gateway/schema.sql","utf8").replace(/^--.*$/gm,"").replace(/\s+/g," ").trim();
 const trigger=sql.indexOf("CREATE TRIGGER");
 for (const line of sql.slice(0,trigger).split(";").filter(s=>s.trim())) await db.prepare(line).run();
 await db.prepare(sql.slice(trigger)).run();
 const headers={"Origin":origin,"Content-Type":"application/json","X-Yue-Visitor":crypto.randomUUID(),"CF-Connecting-IP":"192.0.2.9"};
 const run=async(task="analyze")=>{
   const response=await mf.dispatchFetch("https://service.test/api/"+task,{method:"POST",headers,
      body:JSON.stringify({requestId:crypto.randomUUID(),material:task==="quota"?{}:{query:"充电宝",candidates:[]}})});
   const data=await response.json();
   assert.ok(data.quota,task);
   return response.status;
 };
 assert.equal(await run("quota"),200);
 const responses=await Promise.all(Array.from({length:8},()=>run()));
 assert.equal(calls,2);
 assert.equal(responses.filter(r=>r===200).length,2);
 assert.equal(responses.filter(r=>r===429).length,6);
 console.log("Workers + D1 local test passed");
} finally {await mf.dispose()}
