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
  const script=source.replace(hook,hook+'window.testing={ensureCore,key,lookup,mandarinOnly,getMandarin,loadDictionary,indexEntries,assemble,readingFor,rankCandidate,compareCards};')
    .replace("blockJobs.size > 16","blockJobs.size > "+info.count);
  await runInNewContext(file("data.js").toString()+"\n"+script,context);
  const d=page.testing;
  await d.ensureCore();
  return d;
}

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
