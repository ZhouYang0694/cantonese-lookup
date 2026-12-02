"use strict";
importScripts("./data.js", "./voice-audio.js");

async function cantonese(text) {
  const methods = new Set();
  const chunks = [];
  const available = "abcdefghijklmnopstuwyz";
  for (const syllable of text.trim().toLowerCase().split(/\s+/)) {
    if (!/^[a-z]+[1-6]$/.test(syllable)) throw Error("没有对应的带调音节");
    const first = syllable[0];
    const bank = available.includes(first) ? await readData("yue-" + first) : {};
    let clip = bank[syllable];
    if (clip) methods.add("hk-recordings");
    else {
      clip = (await readData("yue-estimates"))[syllable];
      if (!clip) throw Error("暂无这个音节的音频");
      methods.add("jyutping-synthesis");
    }
    chunks.push(decodeSyllable(clip));
  }
  return {samples:joinSpeech(chunks, .008), methods:[...methods]};
}

async function englishPlan(text) {
  const readings = await readData("english-readings");
  const phones = [];
  let spelling = false;
  for (const token of text.normalize("NFKD").replace(/\p{M}+/gu,"").replaceAll("’","'").match(/[A-Za-z0-9]+(?:'[A-Za-z]+)?/g) || []) {
    const initials = /^[A-Z]{2,7}$/.test(token) && (token.length === 2 || !/[AEIOUY]/.test(token));
    const ipa = !initials && (Object.hasOwn(readings,token) ? readings[token] : readings[token.toLowerCase()]);
    if (typeof ipa === "string") phones.push(ipa);
    else {
      spelling = true;
      for (const letter of token.toLowerCase()) {
        if (Object.hasOwn(readings,letter)) phones.push(readings[letter]);
      }
    }
  }
  if (!phones.length) throw Error("没有可读的英文字母");
  const ipa = phones.join(" ");
  return {language:"en",text,ipa,display:"/"+ipa+"/"+(spelling?"（逐字母）":"")};
}

async function reference(word) {
  const parts = [];
  for (const raw of word.normalize("NFKC").replace(/[\uFE00-\uFE0F]/g,"").match(/\p{Script=Han}+|[^\p{Script=Han}]+/gu) || []) {
    const text = raw.trim();
    if (!text || /^[\s\p{P}\p{S}]+$/u.test(text)) continue;
    if (/^\p{Script=Han}/u.test(text)) {
      if (typeof ToJyutping === "undefined") importScripts("./vendor/to-jyutping.js");
      const rows = ToJyutping.getJyutpingList(text);
      if (!rows.length || rows.some(([,r])=>!r)) throw Error("暂未取得这个汉字的读音");
      const jyutping = rows.map(([,r])=>r).join(" ");
      parts.push({language:"yue",text:jyutping,display:jyutping});
    } else parts.push(await englishPlan(text));
  }
  if (!parts.length) throw Error("暂未取得参考读音");
  const langs=new Set(parts.map(p=>p.language));
  return {parts,kind:langs.size>1?"mixed":langs.has("en")?"english":"cantonese",display:parts.map(p=>p.display).join(" · ")};
}

let loadingVoice;
function englishVoice() {
  if (!loadingVoice) {
    loadingVoice=(async()=>{
      if (typeof ort === "undefined") importScripts("./vendor/ort-worker.js");
      const [chunks, wasm, cfg] = await Promise.all([Promise.all(["cori-0.onnx.gz", "cori-1.onnx.gz"].map(assetBytes)),assetBytes("ort-wasm-simd-threaded.wasm.gz"),assetBytes("cori-config.json")]);
      const model=new Uint8Array(chunks.reduce((n,chunk)=>n+chunk.length,0));
      let offset=0;
      for (const chunk of chunks) {model.set(chunk,offset);offset+=chunk.length;}
      ort.env.wasm.numThreads=1; ort.env.wasm.proxy=false; ort.env.wasm.wasmBinary=wasm;
      const session=await ort.InferenceSession.create(model,{executionProviders:["wasm"]});
      return {session,config:JSON.parse(new TextDecoder().decode(cfg))};
    })().catch(err=>{loadingVoice=undefined;throw err;});
  }
  return loadingVoice;
}

function encodeWav(pcm) {
  const bytes=new Uint8Array(44+2*pcm.length), view=new DataView(bytes.buffer);
  function tag(offset,text) { for (let i=0;i<text.length;i++) bytes[offset+i]=text.charCodeAt(i); }
  tag(0,"RIFF"); view.setUint32(4,bytes.length-8,true); tag(8,"WAVE"); tag(12,"fmt ");
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,voiceRate,true); view.setUint32(28,voiceRate*2,true); view.setUint16(32,2,true);
  view.setUint16(34,16,true); tag(36,"data"); view.setUint32(40,pcm.length*2,true);
  for (let i=0;i<pcm.length;i++) view.setInt16(44+i*2,pcm[i],true);
  return bytes;
}

let speechQueue=Promise.resolve();
async function render(parts,wave) {
  const chunks=[], methods=new Set();
  for (const part of parts) {
    if (part.language==="en") {
      const ipa=part.ipa || (await englishPlan(part.text)).ipa;
      chunks.push(await speakEnglish(await englishVoice(),ipa)); methods.add("gb-neural");
    } else {
      const sound=await cantonese(part.text);
      chunks.push(sound.samples); for (const method of sound.methods) methods.add(method);
    }
  }
  if (!chunks.length) throw Error("没有可播放的音节");
  const samples=joinSpeech(chunks,.04);
  return {sampleRate:voiceRate,methods:[...methods],...(wave?{wave:encodeWav(samples)}:{samples})};
}

self.onmessage=async ({data})=>{
  try {
    let result;
    if (typeof data.word==="string") result=await reference(data.word);
    else {
      const job=speechQueue.then(()=>render(data.parts,data.wave));
      speechQueue=job.catch(()=>{}); result=await job;
    }
    const buffer=result.samples?.buffer || result.wave?.buffer;
    self.postMessage({id:data.id,result},buffer?[buffer]:[]);
  } catch (error) { self.postMessage({id:data.id,error:error.message}); }
};
