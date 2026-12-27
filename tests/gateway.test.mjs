import test from "node:test";
import assert from "node:assert/strict";
import {api,beijingDay} from "../gateway/service.mjs";
import {localDB} from "../scripts/local-db.mjs";
import publicWorker from "../gateway/public.mjs";
import inviteWorker from "../gateway/worker.mjs";

const origin="https://example.test", base="https://dictionary-api.example.test/api/";
const before=Date.UTC(2026,11,27,15,59,59);
const materials={
  quota:{},
  analyze:{query:"充电宝",candidates:[{word:"尿袋",evidence:[{id:"d10/0",gloss:"外置電池"}],regions:[],example:"",needsReading:false}]},
  example:{query:"充电宝",word:"尿袋",meaning:"外置电源",sourceText:""},
  chat:{query:"充电宝",question:"为什么这样说？",results:[],history:[],request:{},previouslyShown:[]}
};
const draft={items:[{word:"尿袋",fit:"yes",spoken:5,written:40,ids:["d10/0","invented"]}],explanation:"口语里常用。"};
async function answer(task) {
  return {draft:task==="chat"?{answer:"这是口语。"}:task==="example"?{example:"唔該借個尿袋嚟。",translation:"麻烦借个充电宝。"}:draft,tokens:300};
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
test("UTC+8 boundary and next-day reset without a scheduler",async t=>{
  const {env,send}=suite(t,{DAILY_LOOKUP_LIMIT:1});
  assert.equal(beijingDay(before),"2026-12-27");
  assert.equal(beijingDay(before+1000),"2026-12-28");
  assert.equal((await json(send())).quota.lookup.left,0);
  assert.equal((await json(send())).error,"daily");
  assert.equal((await json(send("quota",{at:before+1000}))).quota.lookup.left,1);
  assert.equal((await send("analyze",{at:before+1000})).status,200);
  assert.equal((await env.DB.prepare("SELECT count(*) AS n FROM yue_usage").bind().first()).n,1);
});
test("independent lookup and chat counters; examples consume lookup only",async t=>{
  const {send}=suite(t,{DAILY_LOOKUP_LIMIT:2,DAILY_CHAT_LIMIT:1});
  const r=await json(send());
  assert.deepEqual(r.quota.lookup,{left:1,limit:2});
  assert.deepEqual(r.result.items[0].ids,["d10/0"]);
  assert.equal(r.result.items[0].written,null);
  assert.equal((await json(send("example"))).quota.lookup.left,0);
  assert.equal((await json(send())).error,"daily");
  assert.equal((await json(send("chat"))).quota.chat.left,0);
  assert.equal((await json(send("chat"))).error,"daily");
  const balance=await json(send("quota",{visitor:crypto.randomUUID()}));
  assert.equal(balance.quota.lookup.left,2);
});
test("atomic reservations bound concurrent requests and prevent duplicate debits",async t=>{
  const {send}=suite(t,{DAILY_LOOKUP_LIMIT:3});
  let calls=0;
  const provider=async()=>{calls++;return answer("analyze");};
  const result=await Promise.all(Array.from({length:12},()=>send("analyze",{provider})));
  assert.equal(calls,3);
  assert.equal(result.filter(r=>r.status===429).length,9);
  const rid=crypto.randomUUID(),visitor=crypto.randomUUID();
  assert.equal((await send("analyze",{rid,visitor})).status,200);
  assert.equal((await json(send("analyze",{rid,visitor}))).error,"duplicate");
});
test("provider failures release personal credits and keep site caps",async t=>{
  const {send}=suite(t,{DAILY_CALL_LIMIT:2});
  const provider=async()=>{throw Error("provider detail must never be forwarded");};
  const data=await json(send("analyze",{provider}));
  assert.equal(data.quota.lookup.left,10);
  assert(!JSON.stringify(data).includes("provider detail"));
  assert.equal((await send("example",{provider:async()=>({draft:{}})})).status,502);
  assert.equal((await json(send("chat"))).error,"budget");
});
test("site token reservations include input and output and apply to other visitors",async t=>{
  const {send}=suite(t,{DAILY_TOKEN_LIMIT:7000});
  const result=await send("analyze",{provider:async()=>({draft,tokens:6999})});
  assert.equal(result.status,200);
  assert.equal((await json(send("chat",{visitor:crypto.randomUUID()}))).error,"budget");
});
test("burst throttle and network limit survive rotating browser identifiers",async t=>{
  const {send}=suite(t,{PER_MINUTE_LIMIT:1,DAILY_NETWORK_LIMIT:2});
  const at=before-500000;
  await send("chat",{at});
  assert.equal((await json(send("analyze",{at,visitor:crypto.randomUUID()}))).error,"rate");
  assert.equal((await send("analyze",{at:at+61000})).status,200);
  assert.equal((await json(send("analyze",{at:at+125000,visitor:crypto.randomUUID()}))).error,"network_limit");
  assert.equal((await send("analyze",{at,ip:"192.0.2.2"})).status,200);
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
  assert.equal((await json(send("quota"))).quota.lookup.left,10);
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
  const {send}=suite(t,{DAILY_LOOKUP_LIMIT:0});
  assert.equal((await json(send())).error,"daily");
  for(const env of [{DB:undefined},{QUOTA_SECRET:""},{DAILY_LOOKUP_LIMIT:-1}]) {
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
    assert.equal(input.max_tokens,2500);
    return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(draft)}}],usage:{total_tokens:123}});
  });
  const response=await send("analyze",{route:publicWorker});
  assert.equal(response.status,200);assert.equal(calls,1);
  const result=await response.json();
  assert.equal(result.quota.preview,false);
  assert(!JSON.stringify(result).includes(secret));
  const row=await env.DB.prepare("SELECT * FROM yue_usage").bind().first();
  assert.equal(row.tokens,123);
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
  assert.equal(data.error,"provider");assert.equal(data.quota.lookup.left,10);
  assert(!JSON.stringify(data).includes("private detail"));
});
