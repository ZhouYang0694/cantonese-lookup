// Exercise the shipped dictionary code against the full local edition, without
// shipping any testing hooks or exposing the internal indices on the public site.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {runInNewContext} from "node:vm";

const file=name=>readFileSync(new URL("../docs/"+name, import.meta.url));
const asset=name=>gunzipSync(file("assets/"+name));
const manifest=JSON.parse(file("assets/parts.json"));
const info=manifest["words-hk.gz"], directory=JSON.parse(asset("entry-index.gz"));
const parts=Array.from({length:info.count},(_,i)=>asset("parts/words-hk/"+String(i+1).padStart(3,"0")+".gz"));
const raw=Buffer.concat(parts);
const all=JSON.parse(raw);

test("every directory entry points to a complete, independently readable record",()=>{
  assert.equal(raw.length,info.bytes);
  assert.equal(createHash("sha256").update(raw).digest("hex"),info.sha256);
  assert.equal(directory.digest,info.sha256);
  assert.deepEqual(parts.map(p=>p.length),directory.sizes);
  const seen=new Set(), blocks=parts.map((bytes,i)=>
    JSON.parse("{"+bytes.toString().slice(1)+(i===parts.length-1?"":"}")));
  for (const [id,part,...names] of directory.entries) {
    assert.ok(!seen.has(id),"duplicate entry "+id);
    const row=blocks[part][id];
    assert.equal(row?.id,id);
    assert.deepEqual(names,row.variants.map(v=>v.w));
    seen.add(id);
  }
  assert.equal(seen.size,Object.keys(all).length);
});

async function dictionary() {
  const inert={addEventListener(){},parentElement:{classList:{add(){}}}}, page={...inert,onLookupReady(){}};
  const context={
    window:page,document:{getElementById:()=>inert,querySelector:()=>null},
    location:{hostname:"lookup.test",href:"https://lookup.test/"},console,
    URL,TextDecoder,TextEncoder,Blob,Response,DecompressionStream,AbortController,
    fetch:async url=>new Response(file(url.pathname.slice(1)))
  };
  const source=file("lookup.js").toString();
  const hook="window.onLookupReady(run);";
  assert.ok(source.includes(hook));
  // Leave the production loader intact. Pin already verified blocks in memory
  // here so a larger comparison can run without repeatedly decoding the edition.
  const script=source.replace(hook,hook+'window.testing={ensureCore,key,lookup,mandarinOnly,getMandarin,loadDictionary,indexEntries,assemble,readingFor,rankCandidate,orderReadings,readingStrength,applyDecision,evidenceRow,queryEvidence,expandedCards,reviewCards,extraLookups,traceFor,selectCards,compareCards,learnerNote,groupCollocations};')
    .replace("blockJobs.size > 16","blockJobs.size > "+info.count);
  await runInNewContext(file("data.js").toString()+"\n"+script,context);
  const d=page.testing;
  await d.ensureCore();
  return d;
}

test("explain in Mandarin without rewriting quotes or folding unrelated senses",async()=>{
  const {learnerNote,groupCollocations}=await dictionary();
  assert.equal(learnerNote("泛指騎自行車，唔會用呢個講法。"),"");
  assert.equal(learnerNote("powerbank; portable charger"),"");
  assert.equal(learnerNote("說「我唔去」時"),"说「我唔去」时");
  function grouped(context,senses,collocationOf="") {
    const cards=["踩單車","踩單車返工","踏單車"].map((word,i)=>({
      word,reviewed:true,ai:{modelOnly:i!==0,narrow:true,meaning:"骑车上班",collocationOf}
    }));
    const state={cards,query:"骑车",context,plan:{senses}};
    groupCollocations(state);
    return state.cards;
  }
  const simple=grouped("",[{}]);
  assert.deepEqual(simple.map(c=>c.word),["踩單車","踏單車"]);
  assert.equal(simple[0].collocations[0].word,"踩單車返工");
  assert.equal(grouped("骑车上班",[{}]).length,3);
  assert.equal(grouped("",[{},{}]).length,3);
  assert.equal(grouped("骑车上班",[{}],"踩單車").length,3);
  assert.equal(grouped("",[{},{}],"踩單車").length,3);
  assert.equal(grouped("",[{}],"无关词头").length,3);
});

test("partial lookup preserves headwords, meanings, reading choices and order",async t=>{
  const d=await dictionary(), full=d.indexEntries(all);
  assert.equal(d.key("做 gym"),d.key("做GYM"));
  assert.equal(d.key("一 take 過"),d.key("一take过"));
  assert.notEqual(d.key("a book"),d.key("abook"));
  const reverse=(await d.getMandarin()).value;
  const terms=new Set(["充电宝","充電寶","看","看电影","看病","看医生","空调","开","开车","走","打","打电话",
    "休息","睡觉","水","今朝","星期天","手机","单车","波鞋","落雨","做 gym","Facebook","message","咖啡","发","头发","头髮","非词典词语XYZ"]);
  const n=Number(process.env.LEXICON_SAMPLES || 100);
  for (const pool of [d.lookup,d.mandarinOnly,reverse.byAlias,full.byForm]) {
    const keys=[...pool.keys()], count=Math.min(n,keys.length);
    for (let i=0;i<count;i++) terms.add(keys[Math.floor(i*keys.length/count)]);
  }
  function compare(query,groups,dict) {
    const cards=d.assemble(query,groups,dict,reverse);
    for (const c of cards) d.rankCandidate(c);
    return JSON.stringify(cards.sort(d.compareCards).map(c=>[c.word,[...c.senses.keys()],
      [...d.readingFor(c).main.keys()],c.ranking.best.rank]));
  }
  const signal=new AbortController().signal;
  let total=0;
  for (const query of terms) {
    const groups=d.lookup.get(d.key(query)) || [];
    const subset=await d.loadDictionary(query,groups,reverse,signal);
    assert.equal(subset.mode,"snapshot",query);
    if (query==="充电宝") assert.ok(subset.parts<=2);
    total+=subset.parts;
    assert.equal(compare(query,groups,subset.value),compare(query,groups,full),query);
  }
  t.diagnostic(terms.size+" queries, "+(total/terms.size).toFixed(2)+" of "+info.count+" blocks on average");
});

test("pronunciation ranking favors whole words, aligned senses and independent sources",async()=>{
  const d=await dictionary();
  const word="瞓覺覺豬",a="fan3 gaau4 gaau1 zyu1",b="fan3 gaau4 gaau2 zyu1";
  const whole=[{kind:"wiki",scoped:true}],parts=[{kind:"variant"},{kind:"compound"}];
  const options=new Map([[b,parts],[a,whole]]);
  assert.equal(d.orderReadings(word,options).keys().next().value,a);
  assert.ok(d.readingStrength(word,a,whole)>d.readingStrength(word,"gaau4 gaau2 zyu1",whole));
  const known=[{kind:"words"}];
  assert.equal(d.readingStrength(word,a,known),d.readingStrength(word,a,[...known,...known,{kind:"list"}]));
  assert.ok(d.readingStrength(word,a,known)<d.readingStrength(word,a,[...known,...whole]));
  assert.ok(d.readingStrength(word,a,[{kind:"net",scoped:true}])>d.readingStrength(word,a,[{kind:"net"}]));
});

test("a one-hop synonym survives regional lookup and a Mandarin expansion without a curated answer",async()=>{
  const d=await dictionary(),reverse=(await d.getMandarin()).value;
  const regional={key:"portable",aliases:[],gloss:"portable charger",by:{"尿袋":[],"奶媽":[]}};
  for(const [query,groups,plan] of [
    ["充电宝",[],null],["充电宝",[regional],null],
    ["随身储电器",[],{senses:[{label:"补电",mandarin:["移动电源"],cantonese:[]}]}]
  ]) {
    const state={query,root:query,context:"",groups,aligned:[],plan,reverse,signal:new AbortController().signal};
    const extra=d.extraLookups(state);
    state.hk=await d.loadDictionary(query,[...groups,...extra.groups],reverse,state.signal,extra.words,extra.mandarin);
    assert.equal(state.hk.mode,"snapshot");
    state.reference=d.queryEvidence(query,groups,state.hk.value,reverse);
    state.cards=d.assemble(query,groups,state.hk.value,reverse,state.reference);
    state.pool=d.expandedCards(state);
    const review=d.reviewCards(state,state.pool);
    for (const [word,id] of [["尿袋","90587/0"],["奶媽","90588/0"]]) {
      const card=review.find(c=>c.word===word);
      assert.ok(card,query+" "+word);
      assert.deepEqual(Array.from(card.senses).filter(([,s])=>!s.sameSpelling).map(([id])=>id),[id]);
      assert.equal(card.ai,undefined);
      if (word==="奶媽") assert.ok([...card.routes].some(r=>r.includes("近义词")));
    }
    for (const card of state.pool) d.rankCandidate(card);
    d.selectCards(state,state.pool.slice());
    const trace=d.traceFor(state);
    assert.equal(trace.reviewed,0);
    assert.equal(trace.analyzed,false);
    assert.deepEqual(Array.from(trace.mandarin),plan?["移动电源"]:[]);
    assert.equal(trace.reviewWords.length+trace.uncertain.length+trace.withExamples.length,0);
    assert.ok(trace.cards.every(c=>!c.frequency));
    if (plan) assert.equal(trace.cards.length,0,"a new alias alone is not a verified translation");
    else assert.ok(trace.cards.some(c=>c.sources.includes("《粤典》90588/0")));
  }
});

test("public walkthroughs contain only the display fields of the three recorded searches",()=>{
  const samples=JSON.parse(file("assets/method-samples.json"));
  const keys=(item,names)=>assert.deepEqual(Object.keys(item).sort(),names.split(" ").sort());
  assert.deepEqual(samples.map(s=>s.query),["充电宝","看","红萝卜"]);
  for (const s of samples) {
    keys(s,"query context senses total analyzed reviewed excluded cards mandarin cantonese reviewWords uncertain withExamples");
    assert.ok(s.analyzed && s.total>=s.reviewed && s.reviewed===s.reviewWords.length);
    assert.ok(s.withExamples.every(w=>s.cards.some(c=>c.word===w)));
    for (const sense of s.senses) keys(sense,"label meaning mandarin cantonese");
    for (const c of s.cards) {
      keys(c,"word reading usage labels paths sources frequency verified");
      assert.ok(!s.excluded.includes(c.word));
    }
  }
});

test("dictionary redirects and synonym glosses agree on a specific sense without a regional table",async()=>{
  const d=await dictionary(), reverse=(await d.getMandarin()).value;
  const query="吃饭", groups=d.lookup.get(d.key(query)) || [];
  const hk=await d.loadDictionary(query,groups,reverse,new AbortController().signal);
  const cards=d.assemble(query,groups,hk.value,reverse);
  for(const c of cards) d.rankCandidate(c);
  const first=cards.sort(d.compareCards)[0];
  assert.equal(first.word,"食飯");
  assert.deepEqual([...first.redirects],["d60513/0"]);
  assert.ok(!first.senses.has("60514/0"),"the separate greeting is not an equivalent sense");
});

test("review reserves one slot per situation before filling the remaining eight-candidate budget",async()=>{
  const d=await dictionary();
  const senses=Array.from({length:5},(_,i)=>({label:"语境"+i,mandarin:[],cantonese:["共用","词"+i]}));
  const direct=Array.from({length:20},(_,i)=>({word:"普通"+i}));
  const distinct=senses.map(s=>({word:s.cantonese[1],expanded:true,proposed:true,senses:new Map([["id",{}]]),
    contexts:new Set([s.label]),routes:new Set(["词头"])}));
  const shared={word:"共用",senses:new Map(),routes:new Set(),proposed:true};
  const selected=d.reviewCards({plan:{senses}},[...direct,shared,...distinct]);
  assert.equal(selected.length,8);
  assert.equal(new Set(selected).size,8);
  for(const card of [...direct.slice(0,3),...distinct]) assert.ok(selected.includes(card),card.word);
});

test("model rows cannot replace established dictionary senses with fabricated identifiers",async()=>{
  const d=await dictionary(),full=d.indexEntries(all),index=(await d.getMandarin()).value;
  const card=d.assemble("充电宝",[],full,index).find(c=>c.word==="尿袋");
  const sent=d.evidenceRow({card,query:"充电宝"},true);
  assert.ok(sent.evidence.some(e=>e.id==="d90587/0"));
  const ids=()=>[...card.senses].filter(([,s])=>!s.sameSpelling).map(([id])=>id);
  const original=ids();
  for(const invalid of [[],["d90506/0"],["d99999999/0"]]) {
    d.applyDecision(card,{word:"尿袋",fit:"yes",usage:"不对应",ids:invalid},sent);
    assert.equal(card.reviewed,undefined);
    assert.deepEqual(ids(),original);
  }
  d.applyDecision(card,{word:"尿袋",fit:"yes",usage:"充电用",ids:["d90587/0"],spoken:5,written:2},sent);
  assert.equal(card.reviewed,true);
  assert.deepEqual(ids(),["90587/0"]);
  assert.equal(card.ai.spoken,5);
});
