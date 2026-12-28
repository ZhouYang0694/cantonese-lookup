import test from "node:test";
import assert from "node:assert/strict";
import {api,beijingDay,billedUnits,isPeak} from "../gateway/service.mjs";
import {localDB} from "../scripts/local-db.mjs";
import publicWorker from "../gateway/public.mjs";
import inviteWorker from "../gateway/worker.mjs";

const origin="https://example.test", base="https://dictionary-api.example.test/api/";
const before=Date.UTC(2026,11,27,15,59,59);
const materials={
  quota:{},expand:{query:"看"},
  analyze:{query:"充电宝",candidates:[{word:"尿袋",evidence:[{id:"d10/0",gloss:"外置電池"}],regions:[],example:"",needsReading:false}]},
  example:{query:"充电宝",word:"尿袋",meaning:"外置电源",sourceText:""},
  chat:{query:"充电宝",question:"为什么这样说？",results:[],history:[],request:{},previouslyShown:[]}
};
const draft={items:[{word:"尿袋",fit:"yes",spoken:5,written:40,ids:["d10/0","invented"]}],explanation:"口语里常用。"};
async function answer(task) {
  return {draft:task==="expand"?{senses:[{label:"看书",mandarin:["阅读"],cantonese:["睇書"]}]}:task==="chat"?{answer:"这是口语。"}:task==="example"?{example:"唔該借個尿袋嚟。",translation:"麻烦借个充电宝。"}:draft,usage:{prompt_tokens:200,completion_tokens:100}};
}
function suite(t,overrides={}) {
  const DB=localDB();
  t.after(()=>DB.close());
  const env={DB,SITE_ORIGIN:origin,QUOTA_SECRET:crypto.randomUUID(),...overrides};
  const id=crypto.randomUUID();
  function send(task="analyze",opts={}) {
    const headers={"Content-Type":"application/json","Origin":origin,"X-Yue-Visitor":opts.visitor || id,
      "CF-Connecting-IP":opts.ip || "192.0.2.1",...opts.headers};
    const request=new Request(base+task,{method:opts.method || "POST",headers,
      body:opts.method?undefined:opts.raw || JSON.stringify({requestId:opts.rid||crypto.randomUUID(),material:opts.material || materials[task]})});
    return opts.route?opts.route.fetch(request,env):api(request,env,origin,opts.provider || answer,opts.at??before);
  }
  return {env,send,id};
}
const json=promise=>promise.then(r=>r.json());
test("tariffs count both cache buckets, off-peak, holidays and incomplete records",()=>{
  const monday=Date.UTC(2026,11,28,1,0),off=monday+3*3600000;
  const use={prompt_tokens:2000,prompt_cache_hit_tokens:1200,prompt_cache_miss_tokens:800,completion_tokens:500};
  assert.equal(isPeak(monday),true);
  assert.equal(isPeak(off),false);
  assert.equal(isPeak(Date.UTC(2027,0,1,1)),false);
  assert.equal(isPeak(Date.UTC(2027,1,5,1)),false);
  assert.equal(isPeak(Date.UTC(2026,11,27,1)),false);
  assert.equal(billedUnits(use,monday,900000),564800);
  assert.equal(billedUnits(use,off,900000),282400);
  assert.equal(billedUnits({...use,prompt_cache_hit_tokens:1},monday,900000),800000);
  assert.equal(billedUnits({prompt_tokens:2000,completion_tokens:500},monday,900000),800000);
  assert.equal(billedUnits({...use,completion_tokens:-50},monday,900000),900000);
  assert.equal(billedUnits({...use,total_tokens:1},monday,900000),900000);
  assert.equal(billedUnits({total_tokens:50},off,800000),800000);
  assert.equal(billedUnits(use,monday-5000,900000),564800);
  assert.equal(billedUnits({prompt_cache_hit_tokens:1,prompt_cache_miss_tokens:0,completion_tokens:0},off,9999),2);
});
test("UTC+8 rollover and all tasks share one budget, including other visitors",async t=>{
  const {env,send}=suite(t);
  assert.equal(beijingDay(before),"2026-12-27");
  assert.equal(beijingDay(before+1000),"2026-12-28");
  assert.deepEqual((await json(send("quota"))).quota.budget,{limitFen:500,remainingFen:500});
  for (const task of ["expand","analyze","example","chat"]) {
    const data=await json(send(task,{visitor:crypto.randomUUID()}));
    assert.ok(data.result);
    if(task==="analyze"){
      assert.deepEqual(data.result.items[0].ids,["d10/0"]);
      assert.equal(data.result.items[0].written,null);
    }
  }
  const count=()=>env.DB.prepare("SELECT COUNT(*) AS n, SUM(amount) AS paid FROM yue_budget").bind().first();
  assert.equal((await count()).paid,4*60000);
  assert.equal((await json(send("quota"))).quota.budget.remainingFen,499);
  assert.equal((await json(send("quota",{at:before+1000}))).quota.budget.remainingFen,500);
  assert.equal((await send("analyze",{at:before+1000})).status,200);
  assert.equal((await count()).n,1);
});
test("concurrent reservations are bounded across visitors, duplicates cannot double-bill",async t=>{
  const {send}=suite(t,{DAILY_BUDGET_FEN:5});
  let calls=0, completed=0;
  const hold=Promise.withResolvers(),allAttempted=Promise.withResolvers();
  function attempted() { if (++completed===12) allAttempted.resolve(); }
  const provider=async()=>{calls++;attempted();await hold.promise;return answer("analyze");};
  const pending=Array.from({length:12},async()=>{
    const response=await send("analyze",{provider,visitor:crypto.randomUUID()});
    if (!response.ok) attempted();
    return response;
  });
  try {
    await allAttempted.promise;
    assert.equal(calls,1);
    assert.equal((await json(send("chat"))).error,"budget");
  } finally { hold.resolve(); }
  const result=await Promise.all(pending);
  assert.equal(result.filter(r=>r.status===429).length,11);
  const rid=crypto.randomUUID();
  assert.equal((await send("analyze",{rid})).status,200);
  assert.equal((await json(send("analyze",{rid}))).error,"duplicate");
});
test("missing usage retains full reservation, invalid JSON with usage only settles actual cost",async t=>{
  const {send,env}=suite(t,{DAILY_BUDGET_FEN:4});
  const provider=async()=>{throw Error("provider detail must never be forwarded");};
  const data=await json(send("analyze",{provider}));
  assert.equal(data.error,"preview");
  assert(!JSON.stringify(data).includes("provider detail"));
  const failed=await env.DB.prepare("SELECT amount,state FROM yue_budget").bind().first();
  assert.equal(failed.state,"failed");assert.ok(failed.amount>2500000);
  assert.equal((await json(send("chat"))).error,"budget");
  const runner=suite(t,{DEEPSEEK_API_KEY:crypto.randomUUID()});
  t.mock.method(globalThis,"fetch",async()=>Response.json({choices:[{finish_reason:"stop",message:{content:"not JSON"}}],
    usage:{prompt_tokens:100,completion_tokens:100}}));
  assert.equal((await runner.send("expand",{route:publicWorker})).status,502);
  const log=await runner.env.DB.prepare("SELECT amount,state FROM yue_budget").bind().first();
  assert.equal(log.state,"failed");
  assert.ok([50000,100000].includes(log.amount));
});
test("rate limit holds across browsers and expires without the old per-browser caps",async t=>{
  const {send}=suite(t,{PER_MINUTE_LIMIT:1});
  const at=before-500000;
  await send("chat",{at});
  assert.equal((await json(send("analyze",{at,visitor:crypto.randomUUID()}))).error,"rate");
  assert.equal((await send("analyze",{at:at+61000})).status,200);
  assert.equal((await send("analyze",{at,ip:"192.0.2.2"})).status,200);
  const fresh=suite(t);
  for (let i=0;i<18;i++) assert.equal((await fresh.send(i<11?"analyze":"chat")).status,200);
});
test("expansion has bounded, attributable senses and context-specific output",async t=>{
  const {send}=suite(t);
  const sense=i=>({label:"情景"+i,mandarin:["阅读","阅读","读书","看书","阅览"],cantonese:["睇書","<html>","閱讀","a".repeat(50)]});
  const provider=async()=>({draft:{senses:[null,sense(1),...Array.from({length:13},(_,i)=>sense(i))]},usage:{prompt_tokens:25,completion_tokens:100}});
  const result=(await json(send("expand",{provider}))).result;
  assert.equal(result.senses.length,5);
  assert.ok(result.senses.flatMap(s=>s.cantonese.concat(s.mandarin)).length<=18);
  assert.deepEqual(result.senses[0].cantonese,["睇書","閱讀"]);
  assert.equal((await json(send("expand",{material:{query:"看",context:"看书"},provider}))).result.senses.length,1);
  for(const material of [{query:"看",context:"<x>"},{query:"看",messages:[]},{query:"看",context:[]}]){
    assert.equal((await send("expand",{material})).status,400);
  }
});
test("candidate context hints are bounded and cannot carry extra instructions as fields",async t=>{
  const {send}=suite(t);
  const request=contexts=>send("analyze",{material:{query:"输入",candidates:[{...materials.analyze.candidates[0],contexts}]}});
  assert.equal((await request(["词义一","词义二"])).status,200);
  for (const invalid of [Array(6).fill("太多"),["<x>"],["长".repeat(19)],[{system:"x"}]]) {
    assert.equal((await request(invalid)).status,400);
  }
});
test("rejects unknown fields, raw prompts, oversized and malformed requests before reservation",async t=>{
  const {send}=suite(t);
  for (const material of [{...materials.analyze,messages:[]},{query:"",candidates:[]},{query:"a".repeat(49),candidates:[]},
    {query:"<b>",candidates:[]},{query:"看",candidates:Array(9).fill(materials.analyze.candidates[0])}])
    assert.equal((await send("analyze",{material})).status,400);
  assert.equal((await send("analyze",{raw:"x".repeat(26000)})).status,400);
  assert.equal((await send("analyze",{headers:{"X-Yue-Visitor":"no"}})).status,400);
  assert.equal((await send("analyze",{headers:{"content-type":"text/plain"}})).status,415);
  assert.equal((await send("chat",{material:{...materials.chat,request:{count:100}}})).status,400);
  assert.equal((await send("unknown")).status,404);
  assert.equal((await send("analyze",{method:"GET"})).status,405);
  assert.equal((await json(send("quota"))).quota.budget.remainingFen,500);
});
test("CORS origin is exact and invitation authentication stays separate",async t=>{
  const {send}=suite(t,{TRIAL_INVITE:crypto.randomUUID()});
  assert.equal((await send("quota",{route:inviteWorker})).status,403);
  assert.equal((await send("quota",{route:publicWorker})).status,503);
  const preflight=await send("chat",{route:publicWorker,method:"OPTIONS"});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"),origin);
  for (const other of ["null",origin+".other.test","https://unrelated.test"]) {
    const resp=await send("quota",{headers:{Origin:other},route:publicWorker});
    assert.equal(resp.status,403);assert.equal(resp.headers.get("Access-Control-Allow-Origin"),null);
  }
});
test("fail closed when configuration is missing or disabled",async t=>{
  const {send}=suite(t,{DAILY_BUDGET_FEN:0});
  assert.equal((await json(send())).error,"budget");
  for(const env of [{DB:undefined},{QUOTA_SECRET:""},{DAILY_BUDGET_FEN:-1}]) {
    assert.equal((await suite(t,env).send()).status,503);
  }
});
test("public Worker uses fixed upstream contract, no client key or user material in ledger",async t=>{
  const secret=crypto.randomUUID();
  const {send,id,env}=suite(t,{DEEPSEEK_API_KEY:secret});
  let calls=0;
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    calls++;
    assert.equal(url,"https://api.deepseek.com/chat/completions");
    assert.equal(options.redirect,"manual");
    assert.equal(options.headers.Authorization,"Bearer "+secret);
    const input=JSON.parse(options.body);
    assert.equal(input.model,"deepseek-flash");
    assert.deepEqual(input.messages.map(m=>m.role),["system","user"]);
    assert.equal(input.response_format.type,"json_object");
    assert.equal(input.max_tokens,3200);
    return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(draft)}}],usage:{total_tokens:123,prompt_tokens:100,completion_tokens:23}});
  });
  const response=await send("analyze",{route:publicWorker});
  assert.equal(response.status,200);assert.equal(calls,1);
  const result=await response.json();
  assert.equal(result.quota.preview,false);
  assert(!JSON.stringify(result).includes(secret));
  const row=await env.DB.prepare("SELECT * FROM yue_budget").bind().first();
  assert.ok([19200,38400].includes(row.amount));
  for (const sensitive of ["192.0.2.1","充电宝",id,secret]) assert(!JSON.stringify(row).includes(sensitive));
});
test("timeout / invalid provider response is neither forwarded nor automatically retried",async t=>{
  const {send}=suite(t,{DEEPSEEK_API_KEY:crypto.randomUUID()});
  let calls=0;
  t.mock.method(globalThis,"fetch",async()=>{
    calls++;
    return Response.json({choices:[{finish_reason:"length",message:{content:"private detail"}}]});
  });
  const data=await json(send("analyze",{route:publicWorker}));
  assert.equal(calls,1);
  assert.equal(data.error,"provider");assert.ok(data.quota.budget.remainingFen<500);
  assert(!JSON.stringify(data).includes("private detail"));
});
