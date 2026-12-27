(async () => {
  "use strict";
  const byId = id => document.getElementById(id);
  let data, coreJob;
  const input = document.getElementById("query");
  const heading = document.getElementById("heading");
  const content = document.getElementById("content");
  const status = document.getElementById("status");
  const progress = document.getElementById("progress");
  const wordnetUrl = "https://github.com/lmorgadodacosta/CantoneseWN";
  const mandarinUrl = "https://bond-lab.github.io/cow/";
  const lexUrl = "https://words.hk/faiman/analysis/wordslist/";
  const wikiBase = "https://en.wiktionary.org/w/";
  const sentencePage = id => "https://tatoeba.org/en/sentences/show/" + encodeURIComponent(id);
  const revision = "1805a211a870adc2e129c506e92041952bf435fd";
  const release = "https://github.com/AlienKevin/wordshk-tools/tree/" + revision;
  const dictionaryFile = "https://words.hk/faiman/request_data/";
  const mandarinIndexUrl = release.replace("/tree/","/blob/")+"/data/mandarin_variants.tsv";
  const modulePrefix = "Module:dialect synonyms/zh/";
  const syllable = "(?:[a-z]*[aeiou][a-z]*|m|ng)[1-6]";
  const validReading = new RegExp("^"+syllable+"(?: "+syllable+")*$");
  const changes = {Guangzhou:"广州", "Hong Kong":"香港", Macau:"澳门"};
  const tags = {dated:"旧称", humorous:"诙谐", childish:"儿童用语", colloquial:"口语", obsolete:"已废弃", slang:"俚语", formal:"正式", literary:"书面语", rare:"少见", informal:"非正式"};
  const posNames = {n:"名词",v:"动词",a:"形容词",s:"形容词",r:"副词"};
  let playing = null, currentSearch = null;
  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function external(pair) {
    if (!pair || typeof pair[1] !== "string" || !pair[1].startsWith("https://")) return document.createTextNode("");
    const a = node("a", "", pair[0]);
    a.href = pair[1]; a.target = "_blank"; a.rel = "noopener noreferrer";
    return a;
  }
  const marks={site:"例",words:"典",net:"網",wiki:"W",corpus:"❝",help:"?"};
  let activeTip=null, tipSequence=0;
  function closeTip() {
    if (!activeTip) return;
    activeTip.panel.hidden=true;
    activeTip.button.setAttribute("aria-expanded","false");
    activeTip=null;
    resumeDraw();
  }
  function placeTip() {
    if (!activeTip) return;
    const {button,panel}=activeTip;
    if (!button.isConnected) {closeTip();return;}
    const r=button.getBoundingClientRect(), spaceBelow=window.innerHeight-r.bottom-12, spaceAbove=r.top-12;
    const above=spaceBelow<180 && spaceAbove>spaceBelow;
    panel.classList.toggle("above",above);
    panel.style.setProperty("--tip-height",Math.max(70,Math.min(320,above?spaceAbove:spaceBelow))+"px");
    const width=panel.offsetWidth;
    const left=Math.max(12,Math.min(r.left+(r.width-width)/2,document.documentElement.clientWidth-width-12));
    panel.style.setProperty("--tip-left",(left-r.left)+"px");
  }
  function infoTip(kind,label,...contents) {
    const symbol=node("span","glyph",marks[kind]);
    const button=node("button","tip-trigger");
    symbol.setAttribute("aria-hidden","true");button.append(symbol);
    return disclosure(kind,label,button,...contents);
  }
  function disclosure(kind,label,button,...contents) {
    const wrap=node("div","tip mark-"+kind),panel=node("div","tip-panel");
    button.type="button";
    panel.id="lookup-info-"+(++tipSequence);panel.hidden=true;
    panel.setAttribute("role","region");panel.setAttribute("aria-label",label);
    button.setAttribute("aria-label",label);button.setAttribute("aria-controls",panel.id);button.setAttribute("aria-expanded","false");
    panel.append(node("strong","tip-title",label),...contents);
    wrap.append(button,panel);
    const tip={wrap,button,panel,pinned:false};
    function open(pin=false) {
      if (activeTip!==tip) {closeTip();tip.pinned=false;activeTip=tip;}
      if (pin) tip.pinned=true;
      panel.hidden=false;button.setAttribute("aria-expanded","true");placeTip();
    }
    wrap.addEventListener("pointerenter",e=>{if (e.pointerType==="mouse" && !activeTip?.pinned) open();});
    wrap.addEventListener("pointerleave",e=>{
      if (e.pointerType==="mouse" && activeTip===tip && !tip.pinned && !wrap.contains(document.activeElement)) closeTip();
    });
    button.addEventListener("focus",()=>{if (button.matches(":focus-visible")) open();});
    button.addEventListener("click",()=>{if (activeTip===tip && tip.pinned) closeTip();else open(true);});
    wrap.addEventListener("focusout",e=>{if (activeTip===tip && !wrap.contains(e.relatedTarget)) closeTip();});
    return wrap;
  }
  window.addEventListener("pointerdown",e=>{if (activeTip && !activeTip.wrap.contains(e.target)) closeTip();},true);
  window.addEventListener("keydown",e=>{
    if (e.key!=="Escape" || !activeTip) return;
    if (activeTip.panel.contains(document.activeElement)) activeTip.button.focus({preventScroll:true});
    closeTip();e.preventDefault();
  });
  window.addEventListener("resize",placeTip);
  function frequencyMeters(ai) {
    const row = node("div","meters");
    const labels = ["","极少用","较少用","偶尔用","常用","很常用"];
    for (const [label,score] of [["口语",ai?.spoken],["书面",ai?.written]]) {
      if (score) row.append(node("span","",label+labels[score]));
    }
    if (row.childElementCount) row.append(infoTip("ai","常用程度估计",node("p","","由 DeepSeek 估计，不代表实测词频。")));
    else row.hidden = true;
    return row;
  }
  function key(s) {
    return transform(s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," "), data.ts)
      .replace(/(?<=\p{Script=Han}) (?=[\p{Script=Han}a-z0-9])|(?<=[a-z0-9]) (?=\p{Script=Han})/gu, "");
  }
  function transform(s, table) { return Array.from(s, c => Object.hasOwn(table,c) ? table[c] : c).join(""); }
  function addAlias(index, alias, entry) {
    const name = key(alias);
    if (!name) return;
    if (!index.has(name)) index.set(name, []);
    if (!index.get(name).includes(entry)) index.get(name).push(entry);
  }

    let voiceWorker, voiceSequence=0, outputContext;
  let workerAvailable=typeof Worker==="function";
  const voiceJobs=new Map(), referenceCache=new Map();
  const voiceLabels={"hk-recordings":"香港真人音节拼读 · 粵音資料集叢","gb-neural":"英式神经语音 · Piper Cori",
    "jyutping-synthesis":"预制粤拼合成音","gb-device":"设备英式语音"};
  function audioMethod(state,methods) {
    const named=methods.map(m=>voiceLabels[m]).join(" ＋ ");
    state.button.title=named;
    state.button.dataset.audioMethod=methods.join(" ");
    state.button.dispatchEvent(new CustomEvent("audiosource",{detail:named}));
  }
  function audioSourceNote(button,initial) {
    const note=node("p","meta",initial);
    button.addEventListener("audiosource",e=>{note.textContent="本次试听使用"+e.detail+"。";});
    return note;
  }
  function speechRequest(params) {
    if (!workerAvailable) return Promise.reject(Error("这个浏览器暂时不支持音频工作线程"));
    if (!voiceWorker) {
      voiceWorker=new Worker("./voice.js");
      voiceWorker.onmessage=({data})=>{
        const job=voiceJobs.get(data.id);
        if (!job) return;
        voiceJobs.delete(data.id);
        if (data.error) job.reject(Error(data.error)); else job.resolve(data.result);
      };
      voiceWorker.onerror=()=>{
        for (const job of voiceJobs.values()) job.reject(Error("语音模块未能载入"));
        voiceJobs.clear(); voiceWorker.terminate(); voiceWorker=null;
      };
    }
    const id=++voiceSequence;
    return new Promise((resolve,reject)=>{
      voiceJobs.set(id,{resolve,reject}); voiceWorker.postMessage({id,...params});
    });
  }
  function referenceFor(word) {
    if (!referenceCache.has(word)) {
      if (referenceCache.size>=384) referenceCache.delete(referenceCache.keys().next().value);
      const job=speechRequest({word});
      referenceCache.set(word,job);
      job.catch(()=>{if (referenceCache.get(word)===job) referenceCache.delete(word);});
    }
    return referenceCache.get(word);
  }
  function releaseAudio(state) {
    if (state.deviceSpeech) {state.deviceSpeech.onend=null; state.deviceSpeech.onerror=null; window.speechSynthesis?.cancel();}
    if (state.audio) {
      state.audio.onended=state.audio.onerror=state.audio.onplaying=state.audio.onwaiting=state.audio.onstalled=null;
      state.audio.pause();state.audio.removeAttribute("src");state.audio.load();state.audio=null;
    }
    if (state.blob) {URL.revokeObjectURL(state.blob);state.blob=null;}
    if (state.source) {
      state.source.onended=null;
      try {state.source.stop();} catch { /* It may have already ended. */ }
      state.source.disconnect();state.source=null;
    }
  }
  function stopAudio() {
    if (!playing) return;
    const old=playing;playing=null;
    releaseAudio(old);
    resumeDraw();
    old.button.textContent="播放";old.button.setAttribute("aria-label",old.button.getAttribute("aria-label").replace(/^停止/,"播放"));old.button.setAttribute("aria-pressed","false");old.message.textContent="";
  }
  function startAudio(button,message,parts) {
    const same=playing?.button===button;
    stopAudio();if (same) return;
    const state={button,message};playing=state;
    button.textContent="停止";button.setAttribute("aria-label",button.getAttribute("aria-label").replace(/^播放/,"停止"));button.setAttribute("aria-pressed","true");
    // Unlock output during the click, before awaiting synthesis or a remote audio failure.
    const AudioOutput=window.AudioContext || window.webkitAudioContext;
    let ready;
    try {
      if (AudioOutput) {outputContext ||= new AudioOutput();ready=outputContext.resume().then(()=>true,()=>false);}
    } catch { /* The WAV player can still work without Web Audio. */ }
    const ended=()=>{if (playing===state) stopAudio();};
    let local=false;
    const useLocal=async()=>{
      if (state!==playing || local) return;
      local=true;releaseAudio(state);message.textContent="正在准备读音…";
      try {
        const wave=!await ready;
        if (state!==playing) return;
        const result=await speechRequest({parts,wave});
        if (state!==playing) return;
        audioMethod(state,result.methods);
        if (wave) {
          state.blob=URL.createObjectURL(new Blob([result.wave],{type:"audio/wav"}));
          const player=state.audio=new Audio(state.blob);
          player.onended=ended;player.onerror=failed;
          await player.play();
        } else {
          const buffer=outputContext.createBuffer(1,result.samples.length,result.sampleRate);
          const channel=buffer.getChannelData(0);
          for (let i=0;i<channel.length;i++) channel[i]=result.samples[i]/32768;
          const source=state.source=outputContext.createBufferSource();
          source.buffer=buffer;source.connect(outputContext.destination);
          source.onended=ended;source.start();
        }
        if (state===playing) message.textContent="";
      } catch {
        if (state!==playing) return;
        if (parts.every(part=>part.language==="en") && window.speechSynthesis) {
          const voice=speechSynthesis.getVoices().find(v=>/^en[-_]GB/i.test(v.lang));
          if (voice) {
            const utterance=state.deviceSpeech=new SpeechSynthesisUtterance(parts.map(p=>p.text).join(" "));
            utterance.voice=voice;utterance.lang="en-GB";utterance.onend=ended;utterance.onerror=failed;
            audioMethod(state,["gb-device"]);message.textContent="";speechSynthesis.speak(utterance);return;
          }
        }
        failed();
      }
    };
    function failed() {
      if (state!==playing) return;
      stopAudio();message.textContent="未能启动音频播放，请再点一次播放。";
    }
    useLocal();
  }
  function play(button,message,word,reading) {
    startAudio(button,message,[{language:"yue",text:reading}]);
  }
  function referenceView(card,box,message) {
    const area=node("div","reference-reading");
    area.hidden=true;box.append(area);
    let task,plan,error;
    const signal=currentSearch?.signal;
    function display() {
      if (signal?.aborted || area.hidden) return;
      area.replaceChildren();
      if (!plan) {area.append(node("span","meta",error || "正在准备参考读音…"));return;}
      const bar=node("div","reading"),button=node("button","play","播放");
      const label={english:"英语（英音）",mixed:"粤英分读",cantonese:"粤语估读"}[plan.kind];
      button.type="button";button.setAttribute("aria-pressed","false");
      button.setAttribute("aria-label","播放「"+card.word+"」"+label+" "+plan.display);
      button.addEventListener("click",()=>startAudio(button,message,plan.parts));
      const detail=node("div","");
      if (plan.kind!=="english") detail.append(node("p","meta","中文部分按词形自动注粤拼，多音字和专名需结合语境。"),
        external(["ToJyutping 自动注音","https://github.com/CanCLID/to-jyutping"]));
      if (plan.kind!=="cantonese") detail.append(node("p","meta","英文参考音使用英式音标。音表未收录的拼写按字母名读出，并注明逐字母。"),
        external(["Piper · 英式 Cori 语音","https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_GB/cori/medium/MODEL_CARD"]));
      if (plan.kind!=="english") detail.append(external(["香港音节录音 · 粵音資料集叢","https://github.com/jyutnet/jyutnet-cantonese-syllables"]));
      detail.append(audioSourceNote(button,"播放后可在这里查看本次试听的音源。"));
      const trigger=node("button","reading-source","自动注音");
      bar.append(node("span","field",label),node("code","",plan.display),button,disclosure("reading","参考读音来源",trigger,detail));
      area.append(bar);
    }
    return needed=>{
      if (!needed || (!workerAvailable && !document.head)) {
        if (playing && area.contains(playing.button)) stopAudio();
        if (activeTip && area.contains(activeTip.wrap)) closeTip();
        area.hidden=true;return;
      }
      const wasHidden=area.hidden;area.hidden=false;
      if (task) {if (wasHidden) display();return;}
      display();
      task=referenceFor(card.word).then(result=>{
        if (signal?.aborted) return;
        plan=result;card.soundReference=result;display();
      },()=>{error="这个写法暂未取得可靠的参考读音。";display();});
    };
  }

  let ambiguousTraditional;
  function traditionalForReading(word) {
    return Array.from(word,ch=>ambiguousTraditional.has(ch)?ch:data.st[ch] || ch).join("");
  }
  function wordListForm(word) {
    return Object.hasOwn(data.lex,word)?word:traditionalForReading(word);
  }
  function compound(word) {
    const chars=Array.from(word);
    if (chars.length < 3 || chars.length > 12 || !chars.every(c=>/\p{Script=Han}/u.test(c))) return null;
    const best=Array(chars.length+1).fill(null); best[chars.length]={parts:[],reading:""};
    for (let i=chars.length-1;i>=0;i--) {
      for (let j=chars.length;j>i;j--) {
        const rest=best[j];
        if (!rest || (best[i] && rest.parts.length+1>best[i].parts.length)) continue;
        const piece=wordListForm(chars.slice(i,j).join("")), rs=data.lex[piece];
        if (!Array.isArray(rs)) continue;
        const choices=rs.filter(r=>validReading.test(r) && r.split(" ").length===j-i);
        if (!choices.length) continue;
        // Prefer whole constituents. A polyphonic constituent or a conflicting
        // equally good split leaves the pronunciation of this stretch unresolved.
        const reading=choices.length===1 && rest.reading!==null ? (choices[0]+" "+rest.reading).trimEnd() : null;
        if (!best[i] || rest.parts.length+1<best[i].parts.length) best[i]={parts:[piece,...rest.parts],reading};
        else if (reading!==best[i].reading) best[i].reading=null;
      }
    }
    const path=best[0];
    if (!path?.reading) return null;
    const {parts,reading}=path;
    if (parts.length<2 || !parts.some(p=>Array.from(p).length>1) && !(chars.length===3 && chars[0]===chars[2] && chars[1]==="一")) return null;
    return {reading,form:parts.join(""),detail:"按「"+parts.join("、")+"」组合",link:["组成词粤拼",lexUrl],kind:"compound"};
  }

  const revisionCache=new Map();
  async function revisions(names,signal) {
    const titles=[...new Set(names)],pending=titles.filter(t=>!revisionCache.has(t));
    const map=new Map(titles.filter(t=>revisionCache.get(t)).map(t=>[t,revisionCache.get(t)]));
    if (!pending.length) return map;
    const params=new URLSearchParams({action:"query",format:"json",formatversion:"2",origin:"*",
      prop:"revisions",rvslots:"main",rvprop:"ids|content",redirects:"1",titles:pending.join("|")});
    const response=await fetch(wikiBase+"api.php?"+params,{signal,credentials:"omit",referrerPolicy:"no-referrer"});
    if (!response.ok) throw Error("HTTP "+response.status);
    const json=await response.json(); if (json.error || !json.query) throw Error("词典接口暂不可用");
    for (const page of json.query.pages) if (page.revisions?.length) {
      const rev=page.revisions[0];map.set(page.title,{title:page.title,text:rev.slots.main.content,url:wikiBase+"index.php?oldid="+rev.revid});
    }
    for (const alias of [...(json.query.redirects||[]),...(json.query.normalized||[])]) {
      if (map.has(alias.to)) map.set(alias.from,map.get(alias.to));
    }
    if (!signal.aborted) {
      for (const title of [...pending,...map.keys()]) if (!title.startsWith("Module:")) revisionCache.set(title,map.get(title) || null);
      while (revisionCache.size>256) revisionCache.delete(revisionCache.keys().next().value);
    }
    return map;
  }
  function chinese(text) {return (text.match(/^==Chinese==\s*$([\s\S]*?)(?=^==[^=\n]+==\s*$|(?![\s\S]))/m)||[])[1] || "";}
  function moduleRefs(entry) {
    if (!entry) return [];
    return Array.from(chinese(entry.text).matchAll(/\{\{(?:dial syn\|zh|zh-dial)((?:\|[^{}]*)?)\}\}/g),m=>{
      const title=m[1].split("|").map(t=>t.trim()).find(t=>t && !t.includes("="));
      return title || entry.title;
    });
  }

  const lookup = new Map();
  const mandarinOnly = new Map();
  const cantoneseGroups=new Map();
  function ensureCore() {
    if (!coreJob) coreJob=readData("core").then(snapshot=>{
      data=snapshot;
      ambiguousTraditional=new Set(data.ambiguousSt);
      lookup.clear();mandarinOnly.clear();cantoneseGroups.clear();
      for (const [ili, aliases, words, gloss, pos, english] of data.wordnet) {
        const group = {key:ili, aliases, words, gloss, pos, english, net:true};
        for (const alias of aliases) addAlias(lookup, alias, group);
        for (const [word] of words) addAlias(cantoneseGroups,word,group);
      }
      for (const [id,pos,english,words] of data.readingGroups) {
        const group={key:id,pos,english,words,net:true,readingOnly:true};
        for (const [word] of words) addAlias(cantoneseGroups,word,group);
      }
      for (const [id, aliases, pos, english] of data.mandarinSynonyms) {
        const sense = {key:id, aliases, pos, english};
        for (const alias of aliases) addAlias(mandarinOnly,alias,sense);
      }
      document.getElementById("inventory").textContent = "《粤典》发布包共 " + data.hkCount.toLocaleString("zh-CN") +
        " 个条目。词典按需加载。香港粤语词网与普通话词网按义项编号对齐。维基词典和 Tatoeba 按搜索词在线查询。";
      document.getElementById("licenses").textContent = data.hkNotice + "\n\nChinese Open Wordnet\n" + data.cowLicense + "\n\nPrinceton WordNet 3.0\n" +
        data.princetonLicense + "\n\nOpenCC\n" + data.ccLicense;

    }).catch(err=>{coreJob=null;throw err;});
    return coreJob;
  }
  input.addEventListener("focus",()=>ensureCore().catch(()=>{}),{once:true});
  byId("showCredits").addEventListener("click",()=>{
    ensureCore().catch(()=>{byId("inventory").textContent="词库未能载入，完整授权说明仍可从下方链接访问。";});
  });
  function sheet(entry) {
    const id = entry.title.slice(modulePrefix.length);
    const aliases = new Set([key(id)]), by = Object.create(null);
    for (const row of entry.text.matchAll(/^\s*\["(Formal|Beijing|Taiwan|Guangzhou|Hong Kong|Macau)"\]\s*=\s*\{([^}]*)\}/gm)) {
      for (const m of row[2].matchAll(/"([^"]+)"/g)) {
        const w = m[1].replace(/<[^>]+>/g, "").trim();
        if (!w || w === "-" || /[{}\[\]|]/.test(w)) continue;
        if (!changes[row[1]]) { aliases.add(key(w)); continue; }
        const qualifier = (m[1].match(/<qq:([^>]+)>/) || [])[1] || "";
        const note = qualifier.split(",").map(s=>s.trim()).filter(s=>s && s!=="†" && s!=="‡").map(s=>tags[s] || s).join("、");
        (by[w] ||= []).push([changes[row[1]], note]);
      }
    }
    if (!Object.keys(by).length) return null;
    return {key:id, url:entry.url, aliases:[...aliases], by, live:true,
      gloss:(entry.text.match(/^export\.meaning\s*=\s*"([^"]*)"/m) || [])[1] || ""};
  }

  async function regionalTables(terms, signal) {
    const pages=new Map();
    async function read(titles) {
      const pending=[...new Set(titles)].filter(t=>t && !pages.has(t));
      for (let i=0;i<pending.length;i+=45) {
        const batch=pending.slice(i,i+45);
        const found=await revisions(batch,signal);
        for (const t of batch) pages.set(t,found.get(t) || null);
        for (const [t,page] of found) pages.set(t,page);
      }
    }
    const lookups=terms.map(term=>({term,trad:transform(term,data.st)}));
    await read(lookups.flatMap(q=>[q.term,q.trad,modulePrefix+q.trad]));
    for (const q of lookups) {
      q.entry=pages.get(q.trad) || pages.get(q.term);
      q.see=q.entry && (chinese(q.entry.text).match(/\{\{zh-see\|([^{}|\n]+)/) || [])[1]?.trim();
    }
    await read(lookups.map(q=>q.see));
    for (const q of lookups) {
      q.entry=pages.get(q.see) || q.entry;
      q.refs=[...new Set([q.trad,q.see,...moduleRefs(q.entry)].filter(Boolean))];
    }
    await read(lookups.flatMap(q=>q.refs.map(t=>modulePrefix+t)));
    const result=new Map(), parsed=new Map();
    for (const q of lookups) {
      const forms=new Set([q.term,q.trad,q.entry?.title].filter(Boolean).map(key));
      const mandarin=new Map(), cantonese=new Map();
      const contexts=[...forms].flatMap(f=>[...(lookup.get(f) || []),...(mandarinOnly.get(f) || [])]);
      for (const title of q.refs) {
        const page=pages.get(modulePrefix+title);
        if (!page) continue;
        if (!parsed.has(page.title)) parsed.set(page.title,sheet(page));
        const group=parsed.get(page.title);
        if (!group) continue;
        const inputMatch=group.aliases.some(w=>forms.has(key(w)));
        const outputMatch=Object.keys(group.by).some(w=>forms.has(key(w)));
        if (outputMatch) cantonese.set(group.key,group);
        // A Cantonese spelling can have another sense in Mandarin. A target-column hit
        // only supports a Mandarin lookup when an independent Mandarin sense also agrees.
        const meanings=glossOptions(group.gloss);
        const sameSense=outputMatch && contexts.some(c=>c.english.some(e=>meanings.includes(engPart(e))));
        if (inputMatch || sameSense) mandarin.set(group.key,group);
      }
      result.set(key(q.term),{mandarin:[...mandarin.values()],cantonese:[...cantonese.values()]});
    }
    return result;
  }

  function flatten(value) {
    if (!Array.isArray(value)) return "";
    if (typeof value[0] === "string") return typeof value[1] === "string" ? value[1] : "";
    return value.map(flatten).join("");
  }
  function lines(value) { return (value || []).map(flatten).join(" ").trim(); }
  function recordReadings(variant) {
    if (variant.readings) return [...new Set(variant.readings.filter(r=>validReading.test(r)))];
    return [...new Set(variant.p.map(p => p.map(unit => {
      const s = unit.S;
      return s?.t ? ((s.i || "")+(s.n || "")+(s.c || "")+s.t.slice(1)).toLowerCase() : "?";
    }).join(" ")).filter(r=>validReading.test(r)))];
  }
  function unpackScript(id) {
    return readData(id === "hk-snapshot" ? "words-hk" : "examples");
  }
  function indexEntries(records) {
    const byForm = new Map();
    for (const entry of Object.values(records)) for (const variant of entry.variants) addAlias(byForm, variant.w, entry);
    return {records, byForm};
  }
  function indexMandarin(tsv) {
    if (!tsv.startsWith("entry_id\tdef_index\tvariants\tmandarin_variants") || tsv.trimEnd().split("\n").length !== data.hkMandarin.trimEnd().split("\n").length) throw Error("Incomplete Mandarin index");
    const byAlias = new Map(), bySense = new Map();
    for (const line of tsv.trimEnd().split("\n").slice(1)) {
      const [id,idx,,equivalents] = line.trimEnd().split("\t");
      const sense = {id,idx:Number(idx)};
      const senseId=id+"/"+sense.idx;
      if (!bySense.has(senseId)) bySense.set(senseId,new Set());
      for (const alias of (equivalents || "").split("/").map(key).filter(Boolean)) {
        addAlias(byAlias,alias,sense);
        bySense.get(senseId).add(alias);
      }
    }
    return {byAlias,bySense};
  }
  // Fetch the locally published, verified publisher edition. Keep only a successful index in memory.
  function editionIndex(load) {
    let request;
    return ()=>{
      if (!request) request=Promise.resolve().then(load)
        .then(value=>({value,mode:"snapshot"}))
        .catch(()=>{request=null;return {mode:"error",value:null};});
      return request;
    };
  }
    // One compact directory maps spellings and record IDs to independently
  // readable, semantically grouped gzip blocks. Cache only a bounded hot set.
  let directoryJob;
  const blockJobs = new Map();
  const getMandarin = editionIndex(() => indexMandarin(data.hkMandarin));

  async function directory() {
    const raw = await readData("entry-index");
    const manifest = (await partsIndex)["words-hk.gz"];
    if (raw.digest !== manifest.sha256 || raw.entries.length !== data.hkCount)
      throw Error("词条索引与词库版本不同");
    if (raw.sizes.length !== manifest.count || raw.sizes.reduce((a,b)=>a+b,0)!==manifest.bytes)
      throw Error("词条目录不完整");
    const index = new Map(), forms = new Map();
    for (const [id, part, ...names] of raw.entries) {
      const ident = String(id);
      index.set(ident,{part,names});
      for (const word of names) addAlias(forms,word,ident);
    }
    return {index,forms,sizes:raw.sizes,digest:raw.digest};
  }
  function loadBlock(n, sizes, digest) {
    let job = blockJobs.get(n);
    if (job) {
      blockJobs.delete(n); blockJobs.set(n,job);
      return job;
    }
    const file = "parts/words-hk/" + String(n+1).padStart(3,"0") + ".gz?v=" + digest.slice(0,12);
    job = getAsset(file).then(bytes => {
      if (bytes.length !== sizes[n]) throw Error("词库文件不完整");
      // Concatenating the pieces still gives a single full dictionary. Replace
      // the leading comma and restore the closing brace for an individual part.
      const json = new TextDecoder("utf-8", {fatal:true}).decode(bytes);
      return JSON.parse("{" + json.slice(1) + (n===sizes.length-1 ? "" : "}"));
    });
    blockJobs.set(n,job);
    job.catch(() => { if (blockJobs.get(n) === job) blockJobs.delete(n); });
    while (blockJobs.size > 16) blockJobs.delete(blockJobs.keys().next().value);
    return job;
  }
  async function loadDictionary(query, groups, reverse, signal, extra = []) {
    const used = new Set();
    try {
      if (!directoryJob) directoryJob = directory().catch(e => { directoryJob = null; throw e; });
      const {index, forms, sizes, digest} = await directoryJob;
      const needed = new Set(), records = Object.create(null);
      const loaded = new Map();
      let partial = false;
      function byForm(word) {
        for (const id of forms.get(key(word)) || []) needed.add(id);
      }
      function byName(name) {
        byForm(name);
        for (const hit of reverse?.byAlias.get(key(name)) || []) needed.add(String(hit.id));
      }
      async function hydrate() {
        // Variants can have additional dictionary senses under another spelling.
        for (const id of [...needed]) for (const form of index.get(id)?.names || []) byForm(form);
        const chunks = new Set();
        for (const id of needed) {
          const row=index.get(id);
          if (row && !loaded.has(row.part)) chunks.add(row.part);
        }
        const jobs = chunks.values();
        async function worker() {
          for (const n of jobs) {
            if (signal.aborted) return;
            used.add(n);
            try { loaded.set(n, await loadBlock(n,sizes,digest)); }
            catch { partial = true; }
          }
        }
        await Promise.all(Array.from({length:Math.min(4,chunks.size)},worker));
        if (signal.aborted) return;
        for (const id of needed) {
          const record=loaded.get(index.get(id)?.part)?.[id];
          if (record && String(record.id)===id) records[id]=record;
          else partial=true;
        }
      }
      byName(query);
      const seeds = [...needed];
      for (const g of [...groups,...(mandarinOnly.get(key(query)) || [])]) {
        for (const name of g.aliases || []) byName(name);
        if (g.words || g.by) for (const [word] of groupWords(g)) byForm(word);
      }
      for (const name of extra) byName(name);
      await hydrate();
      // Match the one-hop expansion in dictionaryCandidates. No recursive fan-out.
      for (const id of seeds) {
        const item = records[id];
        if (!item) continue;
        for (const word of item.sims || []) byForm(word);
        for (const i of item.defs.keys()) {
          for (const name of reverse?.bySense.get(id+"/"+i) || []) byName(name);
        }
      }
      if (!signal.aborted) await hydrate();
      return {value:indexEntries(records), mode:partial?"partial":"snapshot", parts:used.size};
    } catch {
      // An older cached edition may not yet have the directory. Preserve legacy lookup.
      if (signal.aborted) return {value:null,mode:"error"};
      try {
        const all = await unpackScript("hk-snapshot");
        if (Object.keys(all).length !== data.hkCount) throw Error();
        return {value:indexEntries(all), mode:"full"};
      } catch { return {value:null,mode:"error"}; }
    }
  }

  function hkSource(entry, word) {
    return entry.published
      ? ["《粤典》词条 " + entry.id, "https://words.hk/zidin/"+encodeURIComponent(word)+"#w"+entry.id]
      : ["《粤典》发布词库 · "+entry.id, dictionaryFile];
  }
  function candidate(cards,word) {
    const k = key(word);
    if (!cards.has(k)) cards.set(k,{word, groups:new Map(), senses:new Map(), regions:new Set(), sources:new Map(), lookupNames:new Set(), aliasRefs:new Map(), relatedVia:new Set(), score:0});
    return cards.get(k);
  }
  function source(card, pair) { if (pair?.[1]) card.sources.set(pair[0]+"|"+pair[1],pair); }
  function groupWords(g) {
    return g.net ? g.words : Object.keys(g.by).map(w=>[w,[]]);
  }
  function locationsFor(g,word) {
    return Object.entries(g.by).filter(([w])=>key(w)===key(word)).flatMap(([,regions])=>regions);
  }
  function attachGroup(card,g) {
    if (!card.groups.has(g.key)) {card.groups.set(g.key,g);card.score+=g.net?26:40;}
    if (g.net) {
      source(card,["香港粤语词网",wordnetUrl]); source(card,["普通话词网",mandarinUrl]);
    } else {
      for (const [city,note] of locationsFor(g,card.word)) card.regions.add(city+(note?"（"+note+"）":""));
      if (g.register) card.register=g.register;
      source(card,[g.entryLabel || "维基词典地区词表",g.url]);
    }
  }
  function addGroup(cards,g) {
    for (const [word] of groupWords(g)) attachGroup(candidate(cards,word),g);
  }
  function engPart(text) {
    return text.toLowerCase().replace(/\([^)]*\)/g," ").replace(/[^a-z0-9 '-]/g," ").trim().replace(/^(?:to |a |an |the )/,"").replace(/\s+/g," ").trim();
  }
  function glossOptions(text) {
    // A list of ingredients or examples inside a definition is not a list of synonyms.
    return text.split(";").flatMap(clause=>
      /\b(?:such as|including|for example)\b|,\s*etc\b/i.test(clause) ? [clause] : clause.split(/,|\bor\b/)
    ).map(engPart).filter(Boolean);
  }
  function senseFit(def,group) {
    const hints = group.english ? group.english.map(engPart).filter(Boolean) : glossOptions(group.gloss || "");
    const meanings = glossOptions(lines(def.eng));
    let best=0;
    for (const hint of hints) for (const m of meanings) {
      if (m===hint) best=Math.max(best,9);
      else if (m===hint+"s" || m===hint+"es" || hint===m+"s") best=Math.max(best,8);
      else if (m.startsWith(hint+" ") && (hint.includes(" ") || / (?:at|to|for)$/.test(m))) best=Math.max(best,5);
    }
    return best;
  }
  function addSense(card,entry,idx) {
    const id=entry.id+"/"+idx;
    if (card.senses.has(id) || !entry.defs[idx]) return;
    card.senses.set(id,{entry,idx,def:entry.defs[idx]});
    source(card,hkSource(entry,card.word));
  }

  const commonPos = {n:"名詞",v:"動詞",a:"形容詞",s:"形容詞",r:"副詞"};
  const comparablePos = new Set(Object.values(commonPos));
  function confirmsSense(entry,idx,context) {
    const poses=context.poses || (commonPos[context.pos] ? [commonPos[context.pos]] : []);
    if (poses.some(p=>comparablePos.has(p)) && entry.poses.some(p=>comparablePos.has(p)) &&
        !poses.some(p=>entry.poses.includes(p))) return false;
    return senseFit(entry.defs[idx],context)>=8;
  }
  function queryEvidence(query,groups,dictionary,index) {
    const name=key(query), contexts=[...groups,...(mandarinOnly.get(name) || [])], anchors=[];
    for (const entry of dictionary?.byForm.get(name) || []) for (const [idx,def] of entry.defs.entries()) {
      if (contexts.some(g=>confirmsSense(entry,idx,g))) {
        anchors.push({poses:entry.poses,english:glossOptions(lines(def.eng))});
      }
    }
    return {groups:new Map(groups.map(g=>[g.key,g])),contexts:anchors.length?[...groups,...anchors]:contexts,
      indexed:new Set((index?.byAlias.get(name) || []).map(hit=>"d"+hit.id+"/"+hit.idx))};
  }
  function setEvidence(card,reference) {
    const matched=[],direct=[],indexed=[];
    for (const g of card.groups.values()) if (reference.groups.has(g.key)) direct.push(g);
    for (const entry of card.dictionaryEntries || []) for (const idx of entry.defs.keys()) {
      const id="d"+entry.id+"/"+idx;
      if (reference.indexed.has(id)) indexed.push(id);
      if (!reference.contexts.some(c=>confirmsSense(entry,idx,c))) continue;
      addSense(card,entry,idx);
      card.senses.get(id.slice(1)).sameSpelling=false;
      matched.push(id);
    }
    const ids=[...direct.map(g=>"g"+g.key),...matched];
    const level=ids.length?3:indexed.length?2:0;
    let basis="";
    if (direct.some(g=>g.net)) basis="普通话词网与香港粤语词网收在同一义项";
    else if (direct.some(g=>g.entryLabel)) basis="维基词典收录了这个儿语用法";
    else if (direct.length) basis="维基词典地区词表直接对应这个义项";
    else if (matched.length) basis="《粤典》义项与搜索词的词典释义吻合";
    else if (indexed.length) basis="《粤典》普通话反查索引命中，具体义项待核实";
    card.support={level,basis,ids,indexed};
    if (matched.length) {card.headwordOnly=false;card.indexOnly=false;}
  }
    // These are initial evidence weights, not probabilities calibrated against human labels.
  function compareMeanings(a,b) {
    return b.rank-a.rank || b.confidence-a.confidence || Number(!!b.spoken)-Number(!!a.spoken);
  }
  function compareCards(a,b) {
    return compareMeanings(a.ranking.best,b.ranking.best) || b.score-a.score;
  }
  function sourceStrength(card,id) {
    const support=card.support;
    if (support?.ids.includes(id)) return id.startsWith("g") && card.groups.get(id.slice(1))?.net?90:86;
    return support?.indexed.includes(id)?40:0;
  }
  function scoreMeaning({source,fit,linked,usage,spoken,written,scope,conflict}) {
    const accepted=fit==="yes" || fit==="context";
    let model=25;
    if (accepted) model=linked?82:usage?74:62;
    else if (fit==="maybe") model=30;
    else if (fit==="no") model=16;
    const agreement=source>=86 && accepted && linked?4:0;
    const common=accepted && (linked || usage)?({4:2,5:4}[spoken] || 0):0;
    const penalty=conflict && source>=86?6:0;
    const base=conflict && source<86?16:Math.max(source,model);
    const confidence=Math.min(99,base+agreement+common-penalty);
    const frequency=spoken?(spoken-1)/4:0.5;
    const oralFactor=0.5+0.5*frequency;
    const rank=confidence*oralFactor*(scope==="narrow"?0.8:1);
    return {confidence,rank,oralFactor,spoken,written,scope,usage,source,model,fit,agreement,common,penalty,conflict};
  }
  function rankCandidate(card,decision=null) {
    const meanings=card.ai?.meanings || [];
    const senses=[...card.senses].filter(([,s])=>!s.sameSpelling);
    const ids=[...senses.map(([id])=>"d"+id),...[...card.groups.keys()].map(k=>"g"+k),...meanings.map((_,i)=>"m"+i)];
    const neighbors=new Map(ids.map(id=>[id,[id]]));
    // Transfer evidence only between a selected dictionary sense and a wordnet/table
    // sense that actually agrees with its gloss and part of speech.
    for (const [id,s] of senses) for (const [k,g] of card.groups) if (confirmsSense(s.entry,s.idx,g)) {
      neighbors.get("d"+id).push("g"+k);neighbors.get("g"+k).push("d"+id);
    }
    const accepted=usable(decision);
    const selected=new Set(accepted?[...decision.ids,...decision.meaningIds]:[]);
    let primary=accepted?(decision.primary || [...selected][0]):null;
    if (!primary && meanings.length===1 && accepted) primary="m0";
    const strongest=[...ids].sort((a,b)=>sourceStrength(card,b)-sourceStrength(card,a))[0];
    if (!primary && sourceStrength(card,strongest || "")) primary=strongest;
    if (!primary && !accepted) primary=ids[0];
    primary ||= "word";
    if (!neighbors.has(primary)) neighbors.set(primary,[primary]);

    const byId=new Map();
    for (const [id,related] of neighbors) {
      const source=Math.max(...related.map(k=>sourceStrength(card,k)));
      const chosen=related.some(k=>selected.has(k));
      const linked=related.some(k=>selected.has(k) && (k.startsWith("d") || k.startsWith("g")));
      const main=related.includes(primary);
      // A positive word-level reply with no evidence IDs supports the model's own
      // suggestion. It cannot verify a dictionary homograph simply by spelling.
      const applies=accepted && (chosen || (!selected.size && main && (id==="word" || id.startsWith("m"))));
      const detail=accepted?related.map(k=>decision.byId.get(k)).find(Boolean):null;
      const fit=applies?decision.fit:accepted?null:decision?.fit;
      const spoken=detail?.spoken || (main?card.ai?.spoken:null) || null;
      const written=detail?.written || (main?card.ai?.written:null) || null;
      const scope=applies?(detail?.scope || (main?decision.scope:"general")):"general";
      const usage=applies?(detail?.usage || (main?decision.usage:"")):"";
      const profile=scoreMeaning({source,fit,linked,spoken,written,scope,usage,conflict:fit==="no" && !!decision?.difference});
      byId.set(id,profile);
    }
    const best=[...byId.values()].sort(compareMeanings)[0];
    card.ranking={byId,best,meanings};
    if (card.ai) {
      card.ai.spoken=best.spoken;card.ai.written=best.written;
      if (accepted) {
        card.ai.otherUsage=decision.usage!==best.usage?decision.usage:"";
        card.ai.usage=best.usage;
        card.ai.contextual=best.fit==="context";
      }
      card.ai.scoreReason=!best.spoken || !best.written?"本义项暂缺"+[!best.spoken && "口语",!best.written && "书面"].filter(Boolean).join("、")+"常用程度估计。":"";
    }
  }
  function groupMeaning(g) {
    return g.gloss || g.english?.join("、") || g.aliases?.slice(0,4).join("、");
  }
  function rankExampleUnit(unit) {
    const {card,sense,meaning}=unit,{best,byId,meanings}=card.ranking;
    if (sense) return byId.get("d"+sense.entry.id+"/"+sense.idx);
    if (meaning) {
      const matches=[...card.groups.values()].filter(g=>groupMeaning(g)===meaning).map(g=>byId.get("g"+g.key));
      const suggestion=byId.get("m"+meanings.indexOf(meaning));
      if (suggestion) matches.push(suggestion);
      if (matches.length) return matches.sort(compareMeanings)[0];
    }
    return best;
  }
  function rankingNote(p) {
    const details=[];
    if (p.source) details.push("词典依据 "+p.source);
    details.push(p.fit?"模型义项依据 "+p.model:"该义项暂无模型确认");
    if (p.source && p.fit && !p.conflict) details.push("两项取较高值");
    if (p.agreement) details.push("相互印证 +"+p.agreement);
    if (p.common) details.push("常用口语 +"+p.common);
    if (p.penalty) details.push("义项有分歧 −"+p.penalty);
    else if (p.conflict) details.push("模型指出具体异义，且缺少独立同义依据，匹配分取 16");
    details.push((p.spoken?"口语 "+p.spoken+"/5":"口语待评")+"，排序乘 "+p.oralFactor);
    if (p.scope==="narrow") details.push("所指范围或搭配较窄，排序再乘 0.8");
    return "义项匹配 "+p.confidence+"/100，排序 "+p.rank.toFixed(1)+"/100（"+details.join("，")+"）。";
  }

  function recordMatch(cards,entry,idx,alias,{indexed=false,verified=true,origin="",aliasRef}={}) {
    for (const {w} of entry.variants) {
      const card=candidate(cards,w);
      addSense(card,entry,idx);
      if (alias) card.lookupNames.add(alias);
      if (aliasRef) card.aliasRefs.set(aliasRef[1],aliasRef);
      if (origin) card.relatedVia.add(origin);
      if (indexed) {
        if (!card.fromIndex) card.score+=9;
        card.indexOnly=card.fromIndex ? card.indexOnly && !verified : !verified;
        card.fromIndex=true;
      }
    }
  }
  function dictionaryCandidates(cards,query,groups,dictionary,index,headwords) {
    const name=key(query);
    const contexts=[...groups,...(mandarinOnly.get(name) || [])];
    const seeds=new Map(), aliases=new Map();
    function remember(entry,idx) { seeds.set(entry.id+"/"+idx,{entry,idx}); }
    function lookupAlias(alias,context) {
      if (key(alias)!==name) addAlias(aliases,alias,context);
    }
    for (const g of contexts) for (const alias of g.aliases) lookupAlias(alias,g);

    // An exact Mandarin-index hit remains independent evidence even when the other
    // dictionaries lack this sense. A corroborated sibling can repair a misnumbered hit.
    for (const {id,idx} of index?.byAlias.get(name) || []) {
      const entry=dictionary.records[id];
      if (!entry?.defs[idx]) continue;
      const verified=contexts.some(c=>confirmsSense(entry,idx,c)) || key(lines(entry.defs[idx].yue)).includes(name);
      let selected=[idx];
      if (!verified && entry.defs.length>1) {
        const siblings=entry.defs.flatMap((_,n)=>contexts.some(c=>confirmsSense(entry,n,c))?[n]:[]);
        // A mixed index row may refer to different definitions of the same entry.
        const otherNames=index.bySense.get(id+"/"+idx);
        const gloss=key(lines(entry.defs[idx].yue));
        if (siblings.length && [...otherNames || []].some(a=>a!==name && gloss.includes(a))) selected=siblings;
      }
      for (const n of selected) {
        recordMatch(cards,entry,n,name,{indexed:true,verified:verified || n!==idx});
        if (verified || n!==idx || !contexts.length) remember(entry,n);
      }
    }

    for (const entry of headwords) {
      const matched=entry.variants.find(v=>key(v.w)===name);
      candidate(cards,matched.w).isHeadword=true;
      for (const idx of entry.defs.keys()) {
        if (entry.defs.length===1 || contexts.some(c=>confirmsSense(entry,idx,c))) remember(entry,idx);
      }
    }
    // Snapshot the original senses. Newly discovered words never recursively seed a search.
    for (const [id,{entry,idx}] of seeds) {
      const english=glossOptions(lines(entry.defs[idx].eng));
      if (!english.length) continue;
      const parents=contexts.filter(c=>confirmsSense(entry,idx,c));
      // Carry a mixed gloss into a second lookup only with independent sense evidence.
      const context={english,poses:entry.poses,parents,aliasRef:["《粤典》普通话索引",mandarinIndexUrl]};
      if (parents.length || english.length===1) {
        for (const alias of index?.bySense.get(id) || []) lookupAlias(alias,context);
      }
      for (const synonym of entry.sims || []) {
        for (const other of dictionary.byForm.get(key(synonym)) || []) {
          for (const n of other.defs.keys()) {
            if (confirmsSense(other,n,context) && (!parents.length || parents.some(c=>confirmsSense(other,n,c)))) {
              recordMatch(cards,other,n,"",{origin:"《粤典》「"+entry.variants[0].w+"」的近义词"});
            }
          }
        }
      }
    }
    // A Mandarin alias carries only its own sense. Query both the reverse index and
    // actual Cantonese headwords, including entries with no Mandarin index row.
    for (const [alias,owners] of aliases) {
      function addVerified(entry,idx,indexed) {
        const owner=owners.find(c=>confirmsSense(entry,idx,c) &&
          (!c.parents?.length || c.parents.some(parent=>confirmsSense(entry,idx,parent))));
        if (!owner) return;
        const aliasRef=owner.aliasRef || (owner.url ? ["维基词典普通话别名",owner.url] : ["普通话词网同义项",mandarinUrl]);
        recordMatch(cards,entry,idx,alias,{indexed,aliasRef});
      }
      for (const {id,idx} of index?.byAlias.get(alias) || []) {
        const entry=dictionary.records[id];
        if (entry?.defs[idx]) addVerified(entry,idx,true);
      }
      for (const entry of dictionary.byForm.get(alias) || []) {
        for (const idx of entry.defs.keys()) {
          addVerified(entry,idx,false);
        }
      }
    }
  }
  function addSenseRegions(card) {
    const senses=[...card.senses.values()].filter(s=>!s.sameSpelling);
    let count=0;
    for (const {def} of senses) {
      const region=lines(def.yue).match(/(?:^|[，；。])([\p{Script=Han}]{2,5})地區嘅(?:別稱|用語|講法)/u);
      if (region) {card.regions.add(region[1]+"（《粤典》释义）");count++;}
    }
    if (count) card.polysemous=true;
    card.regionalReference=count>0 && count===senses.length && !card.groups.size;
  }
  function assemble(query,groups,dictionary,reverse,reference=queryEvidence(query,groups,dictionary,reverse)) {
    const cards=new Map(), name=key(query);
    for (const group of groups) addGroup(cards, group);
    if (!dictionary) {
      for (const card of cards.values()) setEvidence(card,reference);
      return sorted(cards);
    }
    const headwords=dictionary.byForm.get(name) || [];
    dictionaryCandidates(cards,query,groups,dictionary,reverse,headwords);
    const context = headwords.flatMap(entry=>entry.defs).filter(d=>groups.some(g=>senseFit(d,g)>=8)).map(d=>lines(d.yue).split(/例如|包括|譬如/).at(-1)).join("");
    for (const card of cards.values()) {
      card.context = key(context);
      const entries=dictionary.byForm.get(key(card.word)) || [];
      card.dictionaryEntries=entries;
      for (const g of card.groups.values()) {
        let best=0; const hits=[];
        for (const entry of entries) for (const [idx,def] of entry.defs.entries()) {
          const fit=senseFit(def,g);
          if (fit>best) {best=fit; hits.length=0;}
          if (fit && fit===best) hits.push([entry,idx]);
        }
        for (const [entry,idx] of hits) addSense(card,entry,idx);
      }
      // A literal dictionary headword retains its own senses. Mark homographs separately
      // from senses independently confirmed for this search.
      if (card.isHeadword) {
        card.headwordOnly=!card.senses.size && !card.groups.size;
        for (const entry of entries) for (const idx of entry.defs.keys()) {
          const id=entry.id+"/"+idx;
          if (card.senses.has(id)) continue;
          addSense(card,entry,idx);
          card.senses.get(id).sameSpelling=!card.headwordOnly;
        }
      }
      setEvidence(card,reference);
      card.polysemous = entries.reduce((n,e)=>n+e.defs.length,0)>1 || card.senses.size>1 || [...card.groups.values()].filter(g=>g.net).length>1;
      if (card.groups.size && card.senses.size) card.score+=20;
      addSenseRegions(card);
      if (card.isHeadword && card.senses.size) card.score+=2;
    }
    // When the dictionary explicitly puts two spellings in one entry, show that entry once.
    // Keep independently documented regional spellings apart so each region stays with its spelling.
    const result=sorted(cards), seen=new Map();
    return result.filter(card=>{
      if (!card.senses.size) return true;
      const id=[...card.senses.keys()].sort().join("|")+"/"+[...readingFor(card).main.keys()].join(" ");
      const prior=seen.get(id);
      if (prior && !card.groups.size && !card.isHeadword && [...card.senses.values()].every(s=>s.entry.variants.some(v=>key(v.w)===key(prior.word)))) {
        (prior.also ||= new Set()).add(card.word);
        return false;
      }
      seen.set(id,card);return true;
    });
  }
  function sorted(cards) {
    return Array.from(cards.values()).filter(c=>c.groups.size || c.senses.size).sort((a,b)=>
      (b.support?.level || 0)-(a.support?.level || 0) || Number(!!a.regionalReference)-Number(!!b.regionalReference) || b.score-a.score);
  }

  function entryReadings(entry,word) {
    const exact=entry.variants.find(v=>v.w===word) || entry.variants.find(v=>v.w===traditionalForReading(word));
    if (exact) return recordReadings(exact);
    return [...new Set(entry.variants.filter(v=>key(v.w)===key(word)).flatMap(recordReadings))];
  }
  const readingNames={words:"《粤典》",list:"粤典词表",net:"香港粤语词网",wiki:"维基词典",ai:"DeepSeek 补音",compound:"据粤典拼合"};
  function addReading(map,value,proof) {
    if (!validReading.test(value)) return;
    if (!map.has(value)) map.set(value,[]);
    const proofs=map.get(value);
    if (!proofs.some(p=>p.kind===proof.kind && p.detail===proof.detail && p.link?.[0]===proof.link?.[0] && p.link?.[1]===proof.link?.[1])) proofs.push(proof);
  }
  function dictionaryReading(entry,word) {
    return {kind:"words",entry,detail:"《粤典》整词粤拼",link:hkSource(entry,word)};
  }
  function readingFor(card) {
    const {word}=card, main=new Map(),other=new Map();
    const senses=[...card.senses.values()].filter(s=>!s.sameSpelling);
    const groups=new Set([...card.groups.values()].filter(g=>g.net)),byForm=cantoneseGroups.get(key(word)) || [];
    const corroborating=new Set(byForm.filter(g=>senses.some(s=>confirmsSense(s.entry,s.idx,g))));
    for (const g of corroborating) groups.add(g);
    const matched=[...senses],linkedGroups=[...(senses.length?corroborating:groups)];
    // A review may select just one dictionary. Recover the other dictionary's
    // evidence through that same sense, without adding unrelated headword readings.
    for (const entry of card.dictionaryEntries || []) if (!senses.some(s=>s.entry===entry)) {
      for (const [idx,def] of entry.defs.entries()) {
        if (linkedGroups.some(g=>confirmsSense(entry,idx,g))) matched.push({entry,idx,def});
      }
    }
    const entries=new Map(),hints=new Set(matched.flatMap(s=>glossOptions(lines(s.def.eng))));
    for (const {entry} of matched) {
      if (entries.has(entry)) continue;
      const values=entryReadings(entry,word);entries.set(entry,values);
      for (const value of values) addReading(main,value,dictionaryReading(entry,word));
    }
    const dictionaryValues=new Set(main.keys());
    const otherEntries=(card.dictionaryEntries || []).filter(e=>!entries.has(e));
    const elsewhere=new Set(otherEntries.flatMap(e=>entryReadings(e,word)).filter(v=>!main.has(v)));
    for (const g of card.groups.values()) for (const h of g.english || glossOptions(g.gloss || "")) hints.add(engPart(h));
    const unscoped=[];
    for (const group of new Set([...groups,...byForm])) {
      const scoped=groups.has(group);
      const forms=group.words.filter(([w])=>scoped?key(w)===key(word):w===word || w===traditionalForReading(word));
      const exact=forms.find(([w])=>w===word);
      for (const value of (exact?[exact]:forms).flatMap(([,rs])=>rs)) {
        const syllables=value.split(" ").length;
        const alignment=/^\p{Script=Han}+$/u.test(word) && [...word].length!==syllables?" · 原记录有 "+syllables+" 个音节，与词头字数不同。":"";
        const proof={kind:"net",group,detail:(scoped?"香港粤语词网整词粤拼":"香港粤语词网词形记录")+" · "+group.key+
          (group.english.length?" · "+group.english.join("、"):"")+alignment,link:["香港粤语词网原始词库",wordnetUrl+"/blob/master/cantown.xml"]};
        if (!scoped) {
          unscoped.push({value,proof,separate:!!group.english.length && hints.size>0});
          continue;
        }
        const anotherSense=elsewhere.has(value) && senses.length && !corroborating.has(group) &&
          otherEntries.some(e=>entryReadings(e,word).includes(value) && e.defs.some((_,idx)=>confirmsSense(e,idx,group)));
        addReading(anotherSense?other:main,value,proof);
      }
    }
    const visibleSets=senses.map(s=>entries.get(s.entry)).filter(rs=>rs.length);
    const visibleValues=new Set(visibleSets.flat());
    const bySense=visibleSets.some(rs=>rs.length<visibleValues.size);
    const wiki=card.wikiReadings || [];
    for (const block of wiki) {
      const matched=block.glosses.some(gloss=>hints.has(gloss));
      for (const {value,original} of block.readings) {
        const gloss=block.split?block.glosses.slice(0,2).join(" / "):"";
        const proof={kind:"wiki",block,form:block.form,detail:"维基词典整词粤拼 · "+block.label+
          (matched?"（释义相符）":"（按词形收录）")+(gloss?" · "+gloss:"")+(original!==value?" · 原标 "+original:""),link:[block.form+" · "+block.label,block.url]};
        // A section can cover several senses and several pronunciations without pairing them.
        if (matched && (!elsewhere.has(value) || main.has(value) || block.readings.length===1)) addReading(main,value,proof);
        else unscoped.push({value,proof,separate:block.split});
      }
    }
    const model=card.ai?.reading;
    if (model && validReading.test(model) && (!/^\p{Script=Han}+$/u.test(word) || [...word].length===model.split(" ").length)) {
      addReading(main,model,{kind:"ai",detail:"DeepSeek 补充的粤拼，按当前词义推测。"});
    }
    const form=wordListForm(word),list=data.lex[form];
    if (Array.isArray(list)) for (const value of list) {
      unscoped.push({value,proof:{kind:"list",form,detail:"《粤典》读音词表 · 按词形收录",
        link:[form===word?"《粤典》读音词表":"《粤典》读音词表 · "+form,lexUrl]}});
    }
    const hasScoped=main.size>0;
    for (const {value,proof,separate} of unscoped) {
      const unclear=!main.has(value) && (elsewhere.has(value) || other.has(value) || (hasScoped && card.polysemous));
      addReading(separate || unclear?other:main,value,proof);
    }
    if (!main.size && !other.size) {
      const composed=compound(word);
      if (composed) addReading(main,composed.reading,composed);
    }
    let note="";
    if (bySense) note="不同词义的读音见下方释义。";
    else if (main.size>1) {
      if (!hasScoped) note="这些来源按词形列音，当前词义的读音待核对。";
      else if (main.size===dictionaryValues.size && [...entries.keys()].every(e=>e.defs.length===1)) note="《粤典》在同一词义下并列收录了这些读音。";
    }
    const modelOnly=proofs=>proofs.every(p=>p.kind==="ai");
    return {main:new Map([...main].sort(([,a],[,b])=>Number(modelOnly(a))-Number(modelOnly(b)))),other,bySense,note};
  }
  function audioStatus() {
    const message=node("p","audiostatus");message.setAttribute("role","status");return message;
  }
  function proofLabels(proofs) {
    const kinds=new Set(proofs.map(p=>p.kind));
    if (kinds.has("words")) kinds.delete("list");
    return Object.keys(readingNames).filter(k=>kinds.has(k)).map(k=>readingNames[k]).join(" · ");
  }
  function proofLines(proofs) {
    return proofs.map(p=>{
      const line=node("p","meta",p.detail);
      if (p.link) line.append(" ",external(p.link));
      return line;
    });
  }
  function proofFitsSense(proof,s) {
    if (proof.entry) return proof.entry===s.entry;
    if (proof.group) return confirmsSense(s.entry,s.idx,proof.group);
    if (proof.block && proof.block.split) return glossOptions(lines(s.def.eng)).some(g=>proof.block.glosses.includes(g));
    return proof.kind==="list" || proof.kind==="wiki";
  }
  function readingRow(word,reading,message,{label="",insideDetails=false}={}) {
    const bar=node("div","reading"),button=node("button","play","播放");
    if (label) bar.append(node("span","field",label));
    button.type="button";button.setAttribute("aria-pressed","false");
    button.setAttribute("aria-label","播放「"+word+"」"+reading);
    bar.append(node("code","",reading),button);
    // Within the main help panel an inline disclosure keeps the enclosing panel open.
    const content=node("div",""),trigger=node(insideDetails?"summary":"button","reading-source");
    const audioCredit=audioSourceNote(button,"音频按这行粤拼播放，可在试听后查看音源。");
    const credit=insideDetails?node("details","reading-detail"):disclosure("reading","读音来源",trigger,content);
    if (insideDetails) credit.append(trigger,content);
    bar.append(credit);
    let form=word;
    button.addEventListener("click",()=>play(button,message,form,reading));
    return {bar,button,update(proofs,other=[]) {
      form=proofs.find(p=>p.form)?.form || word;
      const names=proofLabels(proofs),title="读音来源 · "+names;
      trigger.textContent=names;trigger.setAttribute("aria-label",title);
      if (!insideDetails) credit.children[1].setAttribute("aria-label",title);
      content.replaceChildren(...proofLines(proofs));
      if (other.length) content.append(node("p","field","同一读音在其他义项或词形记录中也有收录"),...proofLines(other));
      content.append(audioCredit);
    }};
  }
  function pronunciationView(card,box,info) {
    const list=node("div","reading-list"),notes=node("p","meta"),empty=node("p","reading-note"),message=audioStatus(),rows=new Map();
    box.append(list);
    const latin=/[\p{Script=Latin}0-9]/u.test(card.word);
    const reference=referenceView(card,box,message);
    box.append(notes,empty,message);
    return r=>{
      let changed=rows.size!==r.main.size;
      for (const [value,row] of rows) if (!r.main.has(value)) {
        if (playing?.button===row.button) stopAudio();
        rows.delete(value);
      }
      const bars=[],credits=[];
      for (const [value,proofs] of r.main) {
        if (!rows.has(value)) {rows.set(value,readingRow(card.word,value,message,{label:latin?"粤语读法":""}));changed=true;}
        const row=rows.get(value);row.update(proofs,r.other.get(value));bars.push(row.bar);
        const credit=node("div","");credit.append(node("strong","",value),...proofLines(proofs));credits.push(credit);
        for (const p of proofs) if (p.link) source(card,p.link);
      }
      if (changed || bars.some((bar,i)=>list.children[i]!==bar)) {
        for (const old of [...list.children]) if (!bars.includes(old)) {
          if (activeTip && old.contains(activeTip.wrap)) closeTip();
          list.removeChild(old);
        }
        for (const [i,bar] of bars.entries()) if (list.children[i]!==bar) list.insertBefore(bar,list.children[i] || null);
      }
      const hidden=[...card.senses.values()].filter(s=>s.sameSpelling);
      const hiddenSounds=new Set(hidden.flatMap(s=>entryReadings(s.entry,card.word)));
      const extra=new Map();
      for (const [value,proofs] of r.other) {
        if (r.main.has(value)) continue; // This row already lists the differently scoped evidence in its source panel.
        const shown=hidden.filter(s=>entryReadings(s.entry,card.word).includes(value));
        const remaining=proofs.filter(p=>!shown.some(s=>proofFitsSense(p,s)));
        if (remaining.length) extra.set(value,remaining);
      }
      if (extra.size) {
        credits.push(node("p","field","其他义项或尚未对应到当前词义的读音"));
        const status=audioStatus();
        for (const [value,proofs] of extra) {
          const row=readingRow(card.word,value,status,{insideDetails:true});row.update(proofs);credits.push(row.bar);
        }
        credits.push(status);
      }
      if (r.main.size || extra.size) credits.push(node("p","meta","每个粤拼按钮按选定的音节和声调播放。"));
      if (playing && info.contains(playing.button)) stopAudio();
      info.replaceChildren(...credits);
      const more=extra.size>0 || [...hiddenSounds].some(v=>!r.main.has(v));
      notes.textContent=[r.note,more?"其他词义和读音见词头旁的「?」。":""].filter(Boolean).join(" ");
      reference(latin || !r.main.size);
      empty.textContent=r.main.size || latin?"":(more?"当前义项暂无已核实的粤拼":"暂无词条来源的粤拼");
    };
  }
  const sentencePunctuation=/[。！？!?]|[.](?:[”’」』])?$/;
    const exampleProviders={site:"本站自拟",words:"《粤典》",corpus:"Tatoeba",ai:"DeepSeek"};
  const excerptLimit=60;
  const sentenceEnds=/(?:[。！？!?；;\n]+|\.+(?=\s|$))[」』”’）)]*/gu;
  const clauseEnds=/[，,：:。！？!?；;\n]+[」』”’）)]*/gu;

  // Match normalized spellings while highlighting the characters as the source wrote them.
  function wordRanges(text,forms) {
    const terms=[...new Set(forms.filter(Boolean).map(key).filter(Boolean))].sort((a,b)=>b.length-a.length);
    if (!terms.length || !text) return [];
    const starts=[],ends=[];
    let folded="",offset=0;
    for (const ch of text) {
      const part=transform(ch.normalize("NFKC").toLowerCase(),data.ts);
      for (let i=0;i<part.length;i++) {starts.push(offset);ends.push(offset+ch.length);}
      folded+=part;offset+=ch.length;
    }
    const patterns=terms.map(term=>{
      const literal=term.replace(/[.*+?^$(){}|[\]\\]/g,"\\$&").replace(/ +/g,"\\s+")
        .replace(/(?<=\p{Script=Han})(?=[\p{Script=Han}a-z0-9])|(?<=[a-z0-9])(?=\p{Script=Han})/gu,"\\s*");
      return (/^[a-z0-9]/.test(term)?"(?<![a-z0-9])":"")+literal+(/[a-z0-9]$/.test(term)?"(?![a-z0-9])":"");
    });
    const pattern=new RegExp(patterns.join("|"),"gu"),ranges=[];
    for (const hit of folded.matchAll(pattern)) {
      const start=starts[hit.index],end=ends[hit.index+hit[0].length-1];
      if (start>=(ranges.at(-1)?.end || 0)) ranges.push({start,end});
    }
    return ranges;
  }
  function spans(text,boundaries) {
    const result=[];
    let start=0;
    for (const hit of text.matchAll(boundaries)) {
      const end=hit.index+hit[0].length;
      result.push({start,end});start=end;
    }
    if (start<text.length) result.push({start,end:text.length});
    return result;
  }
  function excerptRange(text,hit) {
    if (text.length<=excerptLimit) return {start:0,end:text.length};
    if (!hit) return null;
    for (const breaks of [sentenceEnds,clauseEnds]) {
      const parts=spans(text,breaks),i=parts.findIndex(s=>s.start<=hit.start && s.end>=hit.end);
      if (i<0 || parts[i].end-parts[i].start>excerptLimit) continue;
      const excerpt={...parts[i]};
      if (i>0 && excerpt.end-parts[i-1].start<=excerptLimit) excerpt.start=parts[i-1].start;
      if (i+1<parts.length && parts[i+1].end-excerpt.start<=excerptLimit) excerpt.end=parts[i+1].end;
      return excerpt;
    }
    const length=Math.max(excerptLimit,hit.end-hit.start);
    let start=Math.max(0,Math.min(text.length-length,Math.floor((hit.start+hit.end-length)/2)));
    let end=Math.min(text.length,start+length);
    if (/[\uDC00-\uDFFF]/.test(text.charAt(start))) start--;
    if (/[\uDC00-\uDFFF]/.test(text.charAt(end))) end++;
    return {start,end};
  }
  function correspondingClause(yue,cn,hit) {
    if (!hit) return null;
    for (const breaks of [clauseEnds,sentenceEnds]) {
      const a=spans(yue,breaks),b=spans(cn,breaks);
      if (a.length<2 || a.length!==b.length) continue;
      const i=a.findIndex(p=>p.start<=hit.start && p.end>=hit.end);
      if (i>=0 && b[i].end-b[i].start<=excerptLimit) return b[i];
    }
    // Differently punctuated translations sometimes retain a name or phrase in the same clause.
    const source=spans(yue,clauseEnds).find(s=>s.start<=hit.start && s.end>=hit.end);
    if (!source) return null;
    const pairs=text=>new Set([...key(text).matchAll(/(?=(\p{Script=Han}{2}))/gu)].map(m=>m[1]));
    const anchors=pairs(yue.slice(source.start,source.end));
    const candidates=spans(cn,clauseEnds).filter(s=>s.end-s.start<=excerptLimit).map(part=>{
      const shared=[...pairs(cn.slice(part.start,part.end))].filter(p=>anchors.has(p)).length;
      return {part,shared};
    }).sort((a,b)=>b.shared-a.shared);
    const first=candidates[0];
    return first && first.shared>=2 && first.shared>(candidates[1]?.shared || 0)?first.part:null;
  }
  function markedText(text,ranges,part,translation=false) {
    const body=node("span",translation?"example-text translation":"example-text");
    body.lang=translation?"zh-CN":"yue-Hant";
    if (!part) {body.append(node("span","ellipsis",translation?"… 查看完整译文":"… 查看完整原句"));return body;}
    let pos=part.start;
    if (pos) body.append(node("span","ellipsis","…"));
    for (const hit of ranges) {
      if (hit.start<pos || hit.end>part.end) continue;
      const phrase=text.slice(hit.start,hit.end);
      body.append(text.slice(pos,hit.start),node("mark",[...phrase].length<=8?"short-term":"",phrase));
      pos=hit.end;
    }
    body.append(text.slice(pos,part.end));
    if (part.end<text.length) body.append(node("span","ellipsis","…"));
    return body;
  }
  function sourcePreview(e,card) {
    const hits=wordRanges(e.text,[card.word,...(e.variants || [])]);
    const range=e.provider==="corpus"?excerptRange(e.text,hits[0]):{start:0,end:e.text.length};
    return {hits,range};
  }
  function renderExample(view) {
    const {data:e,card,area,insideNotes}=view;
    if (activeTip && area.contains(activeTip.wrap)) closeTip();
    area.replaceChildren();
    const yue=e.text,cn=e.cn || "",source=sourcePreview(e,card);
    const aliases=[card.query,card.word,...card.lookupNames,...[...card.groups.values()].flatMap(g=>g.aliases || [])];
    const cnHits=wordRanges(cn,aliases);
    const yueFull={start:0,end:yue.length},cnFull={start:0,end:cn.length};
    let cnPart=cnFull;
    if (e.provider==="corpus" && cn.length>excerptLimit) {
      const index=e.focusTranslation?cn.indexOf(e.focusTranslation):-1;
      const position=source.hits[0]?.start/yue.length || 0;
      const clause=correspondingClause(yue,cn,source.hits[0]);
      const local=clause && cnHits.find(h=>h.start>=clause.start && h.end<=clause.end);
      const nearest=cnHits.reduce((best,h)=>!best || Math.abs(h.start/cn.length-position)<Math.abs(best.start/cn.length-position)?h:best,null);
      const focus=index>=0?{start:index,end:index+e.focusTranslation.length}:local || nearest || clause;
      cnPart=excerptRange(cn,focus);
    }
    const folded=!source.range || source.range.start>0 || source.range.end<yue.length || !cnPart || cnPart.start>0 || cnPart.end<cn.length;
    function languageLine(translation) {
      const row=node("div","with-source example-line"+(translation?" mandarin-line":""));
      const body=translation?markedText(cn,cnHits,cnPart,true):markedText(yue,source.hits,source.range);
      if (folded && !insideNotes) {
        const full=node("div","full-example");
        full.append(markedText(yue,source.hits,yueFull));
        if (cn) full.append(markedText(cn,cnHits,cnFull,true));
        const button=node("button","excerpt-trigger");button.append(body);
        const label=translation?"查看完整普通话译文和原句":"查看完整粤语例句和译文";
        row.append(disclosure("excerpt",label,button,full));
        button.setAttribute("aria-label",label+"　"+body.textContent);
      } else row.append(body);
      area.append(row);return row;
    }
    const line=languageLine(false),credit=node("p","meta",e.basis);
    if (e.source) credit.append(" ",external(e.source));
    if (e.translation) credit.append(" ",external(e.translation));
    if (!cn && e.provider!=="ai") credit.append(" ",view.translationStatus || "原句未附普通话译文。");
    if (insideNotes) area.append(credit);
    else {
      const contents=[credit];
      if (cn && e.provider!=="ai" && !e.translatedByModel && modelSession()) contents.push(comparisonTranslation(view));
      line.append(infoTip(e.provider,"例句来源 · "+exampleProviders[e.provider],...contents));
    }
    if (e.note) {
      if (insideNotes) area.append(node("p","meta",e.note));
      else line.append(infoTip("help","例句说明",node("p","",e.note)));
    }
    if (cn) {
      const translation=languageLine(true);
      if (e.translatedByModel) translation.append(infoTip("ai","译文来源 · DeepSeek",node("p","","DeepSeek 根据粤语原句补译。")));
    }
  }
  function showExample(container,data,card,insideNotes=false) {
    (card.shownExamples ||= new Set()).add(data.text);
    const view={data,card,insideNotes,area:node("div","example")};
    renderExample(view);container.append(view.area);
    return view;
  }
  function exampleUnit(container,card,sense) {
    const slot=node("div","corpus"),controls=node("div","example-actions");
    container.append(slot,controls);
    return {card,sense,slot,controls};
  }
  function setSlotExample(view,example) {
    view.slot.replaceChildren();
    view.example=showExample(view.slot,example,view.card);
    view.example.unit=view;
  }

  function matchesForm(text,form) {
    const s=key(text), target=key(form);
    if (/^[a-z0-9 -]+$/.test(target)) return (" "+s+" ").includes(" "+target+" ") ||
      new RegExp("(?<![a-z0-9])"+target+"(?![a-z0-9])").test(s);
    return s.includes(target);
  }
  // Use the same source sentence for AI comparison and for the expanded view.
  // Reading a local definition here neither renders the card nor calls a corpus.
  function dictionaryExamples(card,s,query) {
    const {entry,def}=s,pair=hkSource(entry,card.word);
    const notes=[], sentences=[];
    for (const eg of def.egs) {
      const text=flatten(eg.yue?.[0]);
      if (!text) continue;
      const exact=matchesForm(text,card.word);
      if (!exact && !entry.variants.some(v=>matchesForm(text,v.w))) continue;
      if (!sentencePunctuation.test(text)) {if (exact) notes.push(text);continue;}
      const cn=flatten(eg.zho?.[0]);
      const egEnglish=flatten(eg.eng).toLowerCase();
      const hints=[...card.groups.values()].flatMap(g=>g.net?g.english:[g.gloss]).filter(Boolean);
      const relevant=hints.some(h=>engPart(h) && egEnglish.includes(engPart(h))) || (cn && matchesForm(cn,query));
      const specific=key(text).replaceAll(key(card.word),"");
      const overlap=[...new Set(specific)].filter(ch=>/\p{Script=Han}/u.test(ch) && card.context?.includes(ch)).length;
      sentences.push({text,cn,exact,relevant,overlap,variants:entry.variants.map(v=>v.w),provider:"words",basis:exact?"《粤典》义项原句":"《粤典》义项原句 · 保留原句写法",source:pair});
    }
    sentences.sort((a,b)=>Number(b.relevant)-Number(a.relevant) || Number(b.exact)-Number(a.exact) || b.overlap-a.overlap);
    return {notes,sentences};
  }
  function addDictionarySense(card,s,container,seen,query,details,pronunciation,readingUpdates) {
    const {entry,def,idx}=s, pair=hkSource(entry,card.word);
    const section=node("section","sense");
    if (s.sameSpelling) section.append(node("p","meta","《粤典》同形词的义项"));
    const label=[...entry.poses,...entry.labels].join(" · ");
    const primary=node("p","");primary.append(node("span","field",label?label+"　":"释义　"),lines(def.yue));primary.lang="yue-Hant";
    section.append(primary);
    if (s.sameSpelling || pronunciation.bySense) {
      const reads=entryReadings(entry,card.word);
      if (reads.length) {
        const group=node("div","sense-readings"),message=audioStatus();
        const label=reads.length>1 && entry.defs.length>1?"词条读音":"此义读";
        const rows=reads.map(value=>readingRow(card.word,value,message,{label,insideDetails:!!s.sameSpelling}));
        group.append(...rows.map(row=>row.bar),message);section.append(group);
        readingUpdates.push(r=>{
          group.hidden=!r.bySense && reads.every(value=>r.main.has(value) && !r.other.has(value));
          for (const [i,value] of reads.entries()) {
            const proofs=new Map();addReading(proofs,value,dictionaryReading(entry,card.word));
            for (const p of [...r.main.get(value) || [],...r.other.get(value) || []]) {
              if (proofFitsSense(p,s)) addReading(proofs,value,p);
            }
            rows[i].update(proofs.get(value));
          }
        });
      }
    }
    if (card.regionalReference && def.eng) details.append(node("p","meta","《粤典》英释　"+lines(def.eng)));
    if (entry.variants.length>1) details.append(node("p","meta","《粤典》同条写法　"+entry.variants.map(v=>v.w).join("、")));
    const {notes,sentences}=dictionaryExamples(card,s,query);
    const ex=sentences.find(e=>!seen.has(e.text)) || sentences[0];
    const unit=s.sameSpelling?null:exampleUnit(section,card,s);
    if (ex) {
      if (unit) setSlotExample(unit,ex);
      else showExample(section,ex,card,true);
      seen.add(ex.text);
    }
    if (notes.length) details.append(node("p","collocation","词典搭配　"+[...new Set(notes)].slice(0,3).join("、")));
    if (card.senses.size>1) {
      const evidence=node("p","meta");evidence.append(external(["《粤典》· 第 "+(idx+1)+" 义",pair[1]]));details.append(evidence);
    }
    (s.sameSpelling?details:container).append(section);
    return unit;
  }
  let corpusSnapshot;
  async function corpusBackup(card,aliases) {
    corpusSnapshot ||= unpackScript("corpus-snapshot").then(rows=>rows.map(row=>[...row,key(row[1]) ]));
    let rows;
    try {rows=await corpusSnapshot;} catch {corpusSnapshot=null;return null;}
    const candidates=[];
    const target=key(card.word);
    for (const [id,text,owner,translations,normalized] of rows) {
      if (!normalized.includes(target)) continue;
      candidates.push({id,text,owner,lang:"yue",license:"CC BY 2.0 FR",translations:translations.map(([id,text,owner])=>
        ({id,text,owner,lang:"cmn",license:"CC BY 2.0 FR",is_direct:true}))});
    }
    const example=selectCorpus(candidates,card,aliases);
    if (example) example.basis="Tatoeba 粤语原句 · 导出语料";
    return example;
  }
  function translationFits(text,card) {
    // For homographs, repeating the same ambiguous written word in the translation proves nothing.
    const aliases=[...card.lookupNames,...[...card.groups.values()].flatMap(g=>g.aliases || [])];
    if (card.fromIndex) aliases.push(card.query);
    return aliases.some(a=>a && (!card.polysemous || key(a)!==key(card.word)) && matchesForm(text,a));
  }
  function knownExamples(card,target,query,details,pronunciation,readingUpdates,index) {
    const seen=new Set(),homographs=new Set(),units=[];
    for (const sense of card.senses.values()) {
      const unit=addDictionarySense(card,sense,target,sense.sameSpelling?homographs:seen,query,details,pronunciation,readingUpdates);
      if (unit) units.push(unit);
    }
    if (units.length>1) {
      const aliases=units.map(({sense:{entry,idx}})=>[
        ...(index?.bySense.get(entry.id+"/"+idx) || []),
        ...[...card.groups.values()].filter(g=>confirmsSense(entry,idx,g)).flatMap(g=>g.aliases || [])
      ]);
      distinguishSenses(units,aliases);
    }
    return units;
  }
  function distinguishSenses(units,aliases) {
    // A corpus translation must distinguish this sense from the others on the same card.
    const names=aliases.map(forms=>new Set(forms.map(key)));
    for (const [i,unit] of units.entries()) {
      unit.label="「"+unit.card.word+"」第 "+(i+1)+" 义";
      unit.senseAliases=[...names[i]].filter(a=>a && a!==key(unit.card.word) && !names.some((set,j)=>i!==j && set.has(a)));
    }
  }
  function termSourceMarks(card) {
    const root=node("div","source-marks"), hk=new Map(), regional=new Map();
    for (const {entry,sameSpelling} of card.senses.values()) {
      if (!sameSpelling) hk.set(entry.id,hkSource(entry,card.word));
    }
    for (const g of card.groups.values()) if (!g.net) regional.set(g.url,[g.entryLabel || "维基词典地区词表",g.url]);
    if (hk.size) {
      const evidence=Array.from(hk.values(),external);
      if (card.headwordOnly) evidence.unshift(node("p","meta","《粤典》收有这个词头，具体含义请对照原释义。"));
      root.append(infoTip("words","词条来源 · 《粤典》",...evidence));
    }
    if ([...card.groups.values()].some(g=>g.net)) {
      root.append(infoTip("net","词条来源 · 香港粤语词网",external(["香港粤语词网",wordnetUrl]),
        node("p","meta","普通话与粤语通过同一词网义项对应。"),external(["普通话词网",mandarinUrl])));
    }
    if (regional.size) root.append(infoTip("wiki","词条来源 · 维基词典",...Array.from(regional.values(),external)));
    if (card.ai?.proposed) {
      const note=card.ai.modelOnly?"DeepSeek 提供 · 本次未查到能佐证这一用法的词典义项":"DeepSeek 也提出了这个说法。";
      root.append(infoTip("ai","词条来源 · DeepSeek",node("p","",note)));
    }
    return root;
  }
  function termCard(card,query,index) {
    card.query=query;
    const box=node("article","card"),head=node("div","card-head"),identity=node("div","identity");
    const line=node("div","wordline"),name=node("h3","",card.word);name.lang="yue-Hant";line.append(name);
    const details=node("div","card-notes"),readingInfo=node("div","reading-credit");
    if (card.also?.size) line.append(node("span","spellings","亦写作 "+[...card.also].join("、")));
    const qualifier=card.ai?.modelOnly?"模型建议":card.ai?.contextual?"限特定语境":card.ai?.pending?"词义待核实":"";
    if (qualifier) line.append(node("span","meta",qualifier));
    if (card.register) line.append(node("span","region",card.register));
    const regions=[...card.regions];
    if (regions.length) {
      line.append(node("span","region",[...new Set(regions.map(r=>r.replace("（《粤典》释义）","")))].join("、")));
      details.append(node("p","meta","地区记录　"+regions.join("、")));
    } else details.append(node("p","meta","来源暂未注明这个用法的使用地区。"));
    const marks=termSourceMarks(card);line.append(marks);
    marks.append(infoTip("help","「"+card.word+"」的词条说明",details));
    const pronunciation=readingFor(card),readingBox=node("div","pronunciation");
    const readingUpdates=[pronunciationView(card,readingBox,readingInfo)];
    identity.append(line,readingBox);head.append(identity,frequencyMeters(card.ai));box.append(head);
    if (card.support?.basis) details.append(node("p","meta","词义依据　"+card.support.basis+"。"));
    details.append(node("p","meta",rankingNote(card.ranking.best)));
    details.append(node("p","meta","匹配分来自本次查到的义项证据。展开某个说法时，才会继续查找缺失的语料。"));
    details.append(readingInfo);
    if (card.ai) details.append(node("p","meta","口语和书面常用程度由 DeepSeek 估计。评分只供参考，不代表实测词频。"));
    const a=card.ai;
    const mainSenses=[...card.senses.values()].filter(s=>!s.sameSpelling);
    const suggested=[...new Set((a?.meanings || []).filter(Boolean))];
    const usage=a?.usage || (!mainSenses.length && suggested.length===1?suggested[0]:"");
    if (usage) {
      const lead=node("div","meaning-line with-source");
      lead.append(node("p","",usage),infoTip("ai","用法说明来源 · DeepSeek",node("p","",a.assessment)));
      box.append(lead);
    }
    if (a) {
      details.append(node("p","meta",a.assessment));
      if (a.otherUsage) details.append(node("p","meta","模型对其他义项的用法说明　"+a.otherUsage));
      if (a.modelOnly) details.append(node("p","meta",(a.proposed?"DeepSeek 提供":"DeepSeek 判断此义可用")+" · 本次未查到能佐证这一用法的词典义项"));
      if (a.route) details.append(node("p","meta","检索途径　"+a.route));
    }
    if (!card.senses.size && !a?.modelOnly) details.append(node("p","meta","本次查询未匹配到《粤典》义项。"));
    if (card.headwordOnly) details.append(node("p","meta","《粤典》同形词条"));
    if (!card.groups.size) {
      const names=[...card.lookupNames].filter(n=>n!==key(query)).slice(0,3).join("、");
      if (names) {
        const p=node("p","meta",a?.expanded?"扩展检索「"+names+"」时命中了这个义项。 ":"通过同一词义下的普通话叫法「"+names+"」查到。 ");
        for (const ref of card.aliasRefs.values()) p.append(external(ref)," ");
        details.append(p);
      } else if (card.relatedVia.size && !card.isHeadword && !card.fromIndex) {
        details.append(node("p","meta",[...card.relatedVia].slice(0,2).join("、")));
      }
    }
    if (card.fromIndex && !card.groups.size) {
      const p=node("p","meta",card.indexOnly?"普通话对应来自机器辅助索引，请结合原释义判断。 ":"普通话关联已对照来源释义。 ");
      p.append(external(["普通话反查索引",mandarinIndexUrl]));details.append(p);
    }
    const units=knownExamples(card,box,query,details,pronunciation,readingUpdates,index),glosses=new Map();
    for (const g of card.groups.values()) {
      const meaning=groupMeaning(g);
      if (!meaning) continue;
      const label=g.net?"词网义项":g.entryLabel?"维基词典义项":"地区词表义项";
      details.append(node("p","meta",label+"　"+meaning));
      if (!glosses.has(meaning)) glosses.set(meaning,[]);
      glosses.get(meaning).push(...(g.aliases || []));
    }
    const meanings=glosses.size?glosses:new Map(suggested.map(m=>[m,[]]));
    if (!units.length && meanings.size>1) {
      for (const meaning of meanings.keys()) {
        const section=node("section","sense");
        section.append(node("p","meaning-line",meaning));box.append(section);
        const unit=exampleUnit(section,card);unit.meaning=meaning;units.push(unit);
      }
      distinguishSenses(units,[...meanings.values()]);
    } else if (!mainSenses.length && !usage) {
      box.append(node("p","meaning-line",glosses.size?[...glosses.keys()].join(" / "):"暂无可核对的释义。"));
    } else if (a?.sourceScope && glosses.size) {
      box.append(node("p","meta","来源所指的义项　"+[...glosses.keys()].join(" / ")));
    }
    if (!units.length) {
      const unit=exampleUnit(box,card);
      if (meanings.size===1) unit.meaning=meanings.keys().next().value;
      units.push(unit);
    }
    if (units.length>1) {
      const best=card.ranking.best;
      const leading=units.find(u=>compareMeanings(rankExampleUnit(u),best)===0);
      if (leading) details.append(node("p","meta","本词按"+leading.label+"的得分排序。"));
    }
    for (const unit of units) {
      if (!unit.example) unit.slot.append(node("p","meta","正在查找例句…"));
      if (units.length>1) {
        const profile=rankExampleUnit(unit);
        details.append(node("p","meta",unit.label+"　"+rankingNote(profile)+(profile.usage?" "+profile.usage:"")));
      }
    }
    const src=node("p","sources");
    function updateReadings(r=readingFor(card)) {
      for (const update of readingUpdates) update(r);
      src.replaceChildren(...Array.from(card.sources.values(),external));
    }
    updateReadings(pronunciation);
    details.append(src);
    for (const {entry,idx,def} of card.senses.values()) {
      if (entry.published) continue;
      const original=node("details","evidence");
      original.append(node("summary","meta","核对《粤典》发布词库原义项 · "+entry.id+" / 第 "+(idx+1)+" 义"));
      original.append(node("p","meta",entry.variants.map(v=>v.w).join("、")+"　"+lines(def.yue)));
      if (def.eng) original.append(node("p","meta",lines(def.eng)));
      original.append(external(["发布包原始数据",dictionaryFile]));details.append(original);
    }
    return {box,updateReadings,card,units};
  }
  function sameReadingSpelling(word,title) {
    const spelling=Array.from(title),original=Array.from(word);
    return spelling.length===original.length && spelling.every((ch,i)=>ch===original[i] || data.ts[ch]===original[i]);
  }
  function linkedReadingTitle(word,page) {
    if (!page) return traditionalForReading(word);
    if (!sameReadingSpelling(word,page.title)) return null;
    const refs=[...chinese(page.text).matchAll(/\{\{\s*zh-see\s*\|([^{}\n]+)\}\}/gi)];
    if (refs.length!==1) return null;
    const [title,type=""]=refs[0][1].split("|").map(p=>p.trim());
    if (!["","s","simp","simplified"].includes(type) || !sameReadingSpelling(word,title)) return null;
    return title;
  }
  function wikiReadingBlocks(page) {
    const blocks=[],body=chinese(page.text);
    const sections=body.split(/(?=^={3,6}[ \t]*(?:Pronunciation(?: \d+)?|Etymology \d+)[ \t]*={3,6}[ \t]*$)/mi);
    for (const section of sections) {
      const tables=[...section.matchAll(/\{\{\s*zh-pron\b((?:[^{}]|\{\{[^{}]*\}\})*)\}\}/gi)];
      if (!tables.length) continue;
      const header=section.match(/^={3,6}[ \t]*Pronunciation[ \t]+(\d+)/i);
      const label=header?"读音 "+header[1]:"整词读音";
      const glosses=tables.length===1?[...section.matchAll(/^#\s+(.+)$/gm)].flatMap(m=>glossOptions(m[1]
        .replace(/\{\{[^{}]*\}\}/g," ").replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,(_,term,display)=>display || term))):[];
      for (const table of tables) {
        const field=table[1].match(/\|\s*c\s*=\s*([^\n|}]+)/i);
        const readings=(field?.[1] || "").split(",").map(s=>{
          const original=s.trim().toLowerCase().replace(/\s+/g," ");
          return {original,value:original.replace(/([a-z]+)[1-6]-([1-6])\b/g,"$1$2")};
        }).filter(r=>validReading.test(r.value));
        blocks.push({readings,glosses,label,form:page.title,url:page.url});
      }
    }
    return blocks.filter(b=>b.readings.length).map(b=>({...b,split:blocks.length>1}));
  }
  async function supplementReadings(views,signal) {
    let unavailable=false;
    // Read even when another dictionary supplied a pronunciation. Reuse the pages
    // already fetched during the regional lookup and keep each spelling's own revision.
    for (let i=0;i<views.length && !signal.aborted;i+=20) {
      const batch=views.slice(i,i+20);
      const titles=new Set(batch.flatMap(({card})=>[card.word,traditionalForReading(card.word)]));
      let pages;
      try {pages=await withTimeout(signal,6000,sig=>revisions([...titles],sig));}
      catch {unavailable=true;pages=new Map(revisionCache);}
      if (signal.aborted) return;
      const follow=new Set(),targets=new Map();
      for (const view of batch) {
        const word=view.card.word,names=new Set([word,traditionalForReading(word)]);
        for (const name of [...names]) {
          const title=linkedReadingTitle(word,pages.get(name));
          if (!title) continue;
          names.add(title);
          if (!titles.has(title) && !pages.has(title)) follow.add(title);
        }
        targets.set(view,names);
      }
      if (follow.size) {
        try {
          const more=await withTimeout(signal,6000,sig=>revisions([...follow],sig));
          for (const [title,page] of more) pages.set(title,page);
        } catch {unavailable=true;}
      }
      if (signal.aborted) return;
      for (const [view,names] of targets) {
        const matches=new Set([...names].map(name=>pages.get(name)).filter(p=>p && sameReadingSpelling(view.card.word,p.title)));
        const blocks=[...matches].flatMap(wikiReadingBlocks);
        if (blocks.length) {view.card.wikiReadings=blocks;view.updateReadings();}
      }
    }
    return !unavailable;
  }
  const corpusCache=new Map();
  async function withTimeout(parent,ms,fn) {
    const ctl=new AbortController(), abort=()=>ctl.abort();
    if (parent.aborted) throw new DOMException("查询已取消","AbortError");
    parent.addEventListener("abort",abort,{once:true});
    const timer=setTimeout(abort,ms);
    try {return await fn(ctl.signal);}
    finally {clearTimeout(timer);parent.removeEventListener("abort",abort);}
  }
  async function sentenceRows(word,signal) {
    if (corpusCache.has(word)) return corpusCache.get(word);
    const q=new URLSearchParams({lang:"yue",q:word,sort:"relevance",limit:"30","showtrans:lang":"cmn",
      "showtrans:is_direct":"yes",is_orphan:"no",is_unapproved:"no"});
    const rows=await withTimeout(signal,4500,async sig=>{
      const response=await fetch("https://api.tatoeba.org/v1/sentences?"+q,{signal:sig,credentials:"omit",referrerPolicy:"no-referrer"});
      if (!response.ok) throw Error("HTTP "+response.status);
      const result=await response.json();
      if (!Array.isArray(result.data)) throw Error("Invalid sentence collection");
      return result.data;
    });
    corpusCache.set(word,rows);return rows;
  }
  function selectCorpus(rows,card,senseAliases) {
    const allowed=r=>r?.owner && !r.is_unapproved && (r.license==="CC BY 2.0 FR" || r.license==="CC0 1.0");
    const choices=[];
    for (const row of rows) {
      if (row.lang!=="yue" || !allowed(row) || !matchesForm(row.text,card.word) || !sentencePunctuation.test(row.text)) continue;
      const translations=(row.translations || []).filter(t=>t.lang==="cmn" && t.is_direct && allowed(t));
      const confirming=translations.find(t=>senseAliases?senseAliases.some(a=>matchesForm(t.text,a)):translationFits(t.text,card));
      if ((card.polysemous || senseAliases) && !confirming) continue;
      // Without a dictionary sense or a validating translation, a corpus hit may be an unrelated homograph.
      if (!card.senses.size && !confirming) continue;
      // A quoted name or a mention of the word illustrates its literal meaning less reliably.
      const term=key(card.word), text=key(row.text);
      const quoted=["「"+term+"」","『"+term+"』","“"+term+"”"].some(q=>text.includes(q));
      const weight=(confirming?4:(translations.length?2:0))-(quoted?1:0);
      choices.push({row,cn:confirming || translations[0],weight});
    }
    choices.sort((a,b)=>b.weight-a.weight || Number(a.row.text.length>excerptLimit)-Number(b.row.text.length>excerptLimit));
    if (!choices.length) return null;
    const {row,cn}=choices[0];
    return {text:row.text,cn:cn?.text,provider:"corpus",basis:"Tatoeba 粤语原句",source:[row.owner+" · Tatoeba",sentencePage(row.id)],
      translation:cn && [cn.owner+" · 普通话原句",sentencePage(cn.id)]};
  }
  const wikiCache=new Map();
    const chatTags={paragraph:"p",strong:"strong",em:"em",del:"del",blockquote:"blockquote",br:"br",hr:"hr"};

  function decodeChatEntities(text) {
    return text.replace(/&(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z][a-z\d]{1,31});/gi,entity=>{
      const decoder=document.createElement("textarea");
      // Only a single character reference reaches the HTML decoder.
      decoder.innerHTML=entity;
      return decoder.value || entity;
    });
  }
  function chatLink(raw) {
    try {
      const url=new URL(decodeChatEntities(raw));
      if (url.protocol!=="https:" && url.protocol!=="http:") return null;
      const link=node("a","");
      link.href=url.href;link.target="_blank";link.rel="noopener noreferrer";
      return link;
    } catch {return null;}
  }
  function chatTable(table) {
    const wrap=node("div","chat-table"),el=node("table","");
    for (const [tag,rows,cellTag] of [["thead",[table.header],"th"],["tbody",table.rows,"td"]]) {
      const section=node(tag,"");
      for (const row of rows) {
        const tr=node("tr","");
        for (const cell of row) {
          const td=node(cellTag,cell.align==="right"?"align-right":cell.align==="center"?"align-center":"");
          if (cellTag==="th") td.setAttribute("scope","col");
          appendChatTokens(td,cell.tokens);tr.append(td);
        }
        section.append(tr);
      }
      el.append(section);
    }
    wrap.append(el);return wrap;
  }
  function appendChatTokens(parent,tokens) {
    for (const t of tokens) {
      if (t.type==="space" || t.type==="def") continue;
      if (t.type==="table") {parent.append(chatTable(t));continue;}
      if (t.type==="list") {
        const list=node(t.ordered?"ol":"ul","");
        if (t.ordered && t.start!==1) list.setAttribute("start",String(t.start));
        for (const item of t.items) {
          const li=node("li","");
          const children=item.loose?item.tokens.map(c=>c.type==="text"?{...c,type:"paragraph"}:c):item.tokens;
          appendChatTokens(li,children);list.append(li);
        }
        parent.append(list);continue;
      }
      if (t.type==="code" || t.type==="codespan") {
        const code=node("code","",t.text);
        if (t.type==="code") {const pre=node("pre","");pre.append(code);parent.append(pre);}
        else parent.append(code);
        continue;
      }
      if (t.type==="checkbox") {parent.append(t.checked?"☑ ":"☐ ");continue;}
      if (t.type==="html") {parent.append(t.raw);continue;}
      const tag=t.type==="heading"?"h"+Math.min(6,t.depth+2):chatTags[t.type];
      const el=t.type==="link"?chatLink(t.href):tag?node(tag,""):null;
      const target=el || parent;
      if (el) parent.append(el);
      if (t.tokens) appendChatTokens(target,t.tokens);
      else if (t.text) target.append(decodeChatEntities(t.text));
    }
  }
  function chatMarkdown(text,inline=false) {
    const content=node(inline?"span":"div",inline?"chat-inline":"chat-copy");
    try {appendChatTokens(content,tokenizeChatMarkdown(text,inline));}
    catch {content.replaceChildren(node("span","chat-plain",text));}
    return content;
  }
  function chatMessage(role,body,rows=[]) {
    const message=node("div","chat-message chat-"+role);
    const author=node("div","chat-speaker",role==="user"?"你":"DeepSeek");
    const bubble=node("div","chat-bubble");
    if (body) bubble.append(chatMarkdown(body));
    if (rows.length) {
      const group=node("div","chat-examples"),list=node("ol","");
      list.setAttribute("aria-label","DeepSeek 自拟例句");
      group.append(node("div","chat-examples-label","自拟例句"),list);
      for (const row of rows) {
        const item=node("li",""),yue=node("div","chat-yue"),translation=node("div","chat-translation");
        yue.lang="yue";translation.lang="zh-CN";
        yue.append(chatMarkdown(row.yue,true));
        translation.append(node("span","chat-language","普通话"),chatMarkdown(row.mandarin,true));
        item.append(yue,translation);list.append(item);
      }
      bubble.append(group);
    }
    message.append(author,bubble);return message;
  }

    // The front end never has a provider key. Static Pages needs an explicit API
  // origin, while the preview and the invite build use a same-origin service.
  const gateway = document.querySelector('meta[name="dictionary-api"]')?.content;
  const invite = document.querySelector('meta[name="dictionary-channel"]')?.content === "invite";
  const loopback = ["127.0.0.1","localhost","[::1]"].includes(location.hostname);
  const local = loopback && document.querySelector('meta[name="dictionary-local"]');
  const service = local || invite ? location.origin : gateway || "";
  if (!service) {
    byId("aiSettings").hidden=true;
    byId("enhance").hidden=true;
    byId("toggleTheme").parentElement.classList.add("no-service");
  }
  const modelSession = () => !!service;
  const trimText = (s,n) => typeof s === "string" ? s.trim().slice(0,n) : "";
  const modelCache = new Map(), pendingModels = new Map();
  let chatState = null, quota = null, visitor = "", quotaStamp = 0;

  function visitorId() {
    if (visitor) return visitor;
    try { visitor = localStorage.getItem("yue-visitor") || ""; } catch {}
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(visitor)) {
      visitor = crypto.randomUUID();
      try { localStorage.setItem("yue-visitor",visitor); } catch {}
    }
    return visitor;
  }
  function updateQuota(next,serial) {
    if (!next || serial < quotaStamp) return;
    quotaStamp = serial;
    quota = next;
    const counter = kind => next[kind].left+" / "+next[kind].limit;
    byId("quotaLookup").textContent = counter("lookup");
    byId("quotaChat").textContent = counter("chat");
    byId("chatQuota").textContent = "今日还可追问 "+next.chat.left+" 次";
    byId("keyStatus").textContent = next.limited ? "本站今日 AI 额度已用完，仍可查词和听读音。" :
      (next.preview ? "本地示例，额度仅用于预览。" : "显示此浏览器今日剩余次数。");
    byId("previewNote").hidden = !next.preview;
    if (next.preview) {
      byId("quotaLabel").textContent="示例额度";
      byId("quotaPolicy").textContent="试试搜索框下方的四个词。AI 答复使用离线样例，不会调用 DeepSeek。";
    }
  }
  const apiErrors = {
    daily:"今日这项额度已用完，北京时间零点后可再使用。",
    budget:"本站今日 AI 额度已用完，仍可使用基础词典。",
    network_limit:"当前网络的日额度已达上限。",
    rate:"请求太快了，请稍后再试。",
    denied:"这个页面暂时不能访问 AI 服务。",
    invalid:"内容过长或格式不合适，请简短一些。",
    duplicate:"这次请求已处理，请刷新额度。",
    unavailable:"AI 服务暂不可用，仍可使用基础词典。",
    provider:"DeepSeek 暂未返回可用结果，本次不扣个人额度。",
    preview:"这项操作暂无离线样例。可试试「充电宝」「睡觉」「看电影」「休息」的 AI 辨析。",
  };
  let requestNumber = 0;
  async function gatewayCall(task,material,signal) {
    if (!service) throw Error(apiErrors.unavailable);
    const serial = ++requestNumber;
    return withTimeout(signal, task==="quota" ? 8000 : 46000, async child => {
      let response, body;
      try {
        response = await fetch(new URL("/api/"+task,service), {
          method:"POST",redirect:"error",credentials:invite?"same-origin":"omit",signal:child,
          referrerPolicy:"no-referrer",cache:"no-store",
          headers:{"Content-Type":"application/json","X-Yue-Visitor":visitorId()},
          body:JSON.stringify({requestId:crypto.randomUUID(),material})
        });
        body = await response.json();
      } catch {throw Error(child.aborted?"请求已中止或超时。":apiErrors.unavailable);}
      if (body.quota && serial<quotaStamp && task!=="quota") {
        // A later request can finish before this one has been settled.
        if (!byId("refreshQuota").disabled) refreshQuota();
      } else updateQuota(body.quota,serial);
      if (!response.ok) throw Error(apiErrors[body.error] || apiErrors.unavailable);
      if (!body.quota || (task!=="quota" && !body.result)) throw Error(apiErrors.unavailable);
      return body.result;
    });
  }
  function askModel(task,material,signal) {
    // Keep translated examples and analyses only in this tab. A new chat turn
    // always includes a fresh context and is never silently retried for a fee.
    if (task==="chat") return gatewayCall(task,material,signal);
    const name = task+":"+JSON.stringify(material);
    if (modelCache.has(name)) return Promise.resolve(modelCache.get(name));
    if (pendingModels.get(name)?.signal===signal) return pendingModels.get(name).job;
    const job = gatewayCall(task,material,signal).then(result => {
      if (!signal.aborted) {
        modelCache.set(name,result);
        if (modelCache.size>96) modelCache.delete(modelCache.keys().next().value);
      }
      return result;
    }).finally(() => { if (pendingModels.get(name)?.job===job) pendingModels.delete(name); });
    pendingModels.set(name,{signal,job});
    return job;
  }
  async function refreshQuota() {
    byId("refreshQuota").disabled = true;
    byId("keyStatus").textContent = "正在读取额度…";
    try { await gatewayCall("quota",{},new AbortController().signal); }
    catch (err) {byId("keyStatus").textContent = err.message;}
    finally {byId("refreshQuota").disabled = false;}
  }
  byId("aiSettings").addEventListener("toggle",() => {if (byId("aiSettings").open) refreshQuota();});
  byId("refreshQuota").addEventListener("click",refreshQuota);
  if (local) refreshQuota();

  // Send a bounded, source-specific list of meanings. Only IDs that the client
  // actually offered may be linked back to a dictionary entry.
  function evidenceRow(view,withLocalExample=false) {
    const {card} = view;
    const evidence = [];
    for (const [id,s] of card.senses) {
      if (!s.sameSpelling) evidence.push({id:"d"+id,gloss:trimText(lines(s.def.yue),90)});
    }
    for (const [id,g] of card.groups) evidence.push({id:"g"+id,gloss:trimText(groupMeaning(g),90)});
    let original = view.units?.[0]?.example?.data;
    if (!original && withLocalExample) {
      const first=[...card.senses.values()].find(s=>!s.sameSpelling);
      if (first) original=dictionaryExamples(card,first,view.query).sentences[0];
    }
    return {word:card.word,evidence:evidence.slice(0,4),regions:[...card.regions].slice(0,3),
      example:original?.text?.length<=180 ? original.text : "",needsReading:!readingFor(card).main.size};
  }
  function AIchoices(state) {
    if (!state.analysis) return;
    const rows = new Map(state.analysis.items.map(r=>[key(r.word),r]));
    for (const card of state.cards) {
      const row = rows.get(key(card.word));
      if (row) applyDecision(card,row,state.sent.get(key(card.word)));
      rows.delete(key(card.word));
    }
    for (const row of rows.values()) {
      if (!usable(row)) continue;
      const card = candidate(new Map(),row.word);
      card.dictionaryEntries = state.hk.value?.byForm.get(key(row.word)) || [];
      // A headword match alone cannot establish synonymy.
      setEvidence(card,state.reference);
      for (const e of card.dictionaryEntries) source(card,hkSource(e,row.word));
      applyDecision(card,row,null);
      state.cards.push(card);
    }
    state.cards.sort(compareCards);
  }
  function applyDecision(card,row,sent) {
    const supplied = new Set(sent?.evidence.map(s=>s.id));
    const ids = row.ids.filter(id=>supplied.has(id) &&
      (id.startsWith("d")?card.senses.has(id.slice(1)):card.groups.has(id.slice(1))));
    const confirmed = usable(row), modelOnly = !sent && !card.support?.ids.length;
    const meanings = modelOnly ? [row.meaning || row.usage || card.word] : [];
    const decision = {...row,ids,meaningIds:modelOnly?["m0"]:[],byId:new Map(),primary:ids[0] || (modelOnly?"m0":undefined)};
    const scope = modelOnly ? "模型补充的说法，未核实词典义项。" :
      ids.length ? "模型结合已列出的词典义项作出判断。" : "模型建议，请对照原释义。";
    card.ai = {spoken:confirmed?row.spoken:null,written:confirmed?row.written:null,proposed:!sent,modelOnly,
      pending:!confirmed,usage:confirmed?row.usage:"",assessment:scope,meanings,
      reading:confirmed&&!readingFor(card).main.size?row.jyutping:"",example:row.example,translation:row.translation,
      sourceText:sent?.example || ""};
    rankCandidate(card,decision);
    if (confirmed && !card.ai.usage) card.ai.usage=row.usage;
  }
  function usable(d) {return d?.fit==="yes" || d?.fit==="context";}

  function originalTranslation(view,translation) {
    if (!translation || view.data.cn) return;
    view.data = {...view.data,cn:translation,translatedByModel:true};
    renderExample(view);
  }
  function applyDraft(unit,draft) {
    if (!draft || !draft.translation) return false;
    if (unit.example) {
      if (unit.example.data.text!==draft.sourceText) return false;
      originalTranslation(unit.example,draft.translation);
      return true;
    }
    if (!draft.example || !matchesForm(draft.example,unit.card.word) || !sentencePunctuation.test(draft.example)) return false;
    setSlotExample(unit,{text:draft.example,cn:draft.translation,provider:"ai",basis:"DeepSeek 自拟例句及译文"});
    return true;
  }
  function sampleMaterial(unit,sourceText="") {
    return {query:unit.card.query,word:unit.card.word,meaning:trimText(unit.meaning ||
      (unit.sense && lines(unit.sense.def.yue)) || unit.card.ai?.usage,160),sourceText};
  }
  function comparisonTranslation(view) {
    const section=node("div",""), button=node("button","textbutton","请 AI 对照翻译"), reply=node("p","meta");
    button.type="button";reply.setAttribute("role","status");section.append(button,reply);
    button.addEventListener("click",async()=>{
      const signal=currentSearch?.signal;
      if (!signal || signal.aborted || !view.unit) return;
      button.disabled=true;reply.textContent="正在翻译…";
      try {
        const ans=await askModel("example",sampleMaterial(view.unit,view.data.text),signal);
        reply.textContent="AI 对照译文　"+ans.translation;button.hidden=true;
      } catch(err) {reply.textContent=err.message;button.disabled=false;}
      placeTip();
    });
    return section;
  }
  function offerSample(unit,state,id) {
    if (unit.example?.data.cn || unit.controls.childElementCount) return;
    if (!service) {
      if (!unit.example) unit.slot.replaceChildren(node("p","meta","暂无可靠例句。"));
      return;
    }
    const sourceText=unit.example?.data.text || "";
    const button=node("button","textbutton",sourceText?"AI 补译":"AI 补例句");
    const message=node("span","meta");
    message.setAttribute("role","status");
    button.type="button";button.title="使用 1 次辨析额度";
    unit.controls.append(button,message);
    button.addEventListener("click",async()=>{
      state.edits++;
      button.disabled=true;message.textContent="　正在准备…";
      try {
        const ans=await askModel("example",sampleMaterial(unit,sourceText),state.signal);
        if (state.signal.aborted) return;
        if (!applyDraft(unit,{...ans,sourceText})) throw Error("未能匹配这个义项，请再试一次。");
        state.samples.set(id,unit.example.data);
        unit.controls.replaceChildren();
        reportExamples(state);
        updateChat(state);
      } catch (err) {message.textContent="　"+err.message;button.disabled=false;}
      finally {state.edits--;resumeDraw();}
    });
  }

  function resetChat() {
    chatState=null;byId("chat").hidden=true;byId("dialogue").replaceChildren();
    byId("question").value="";byId("chatStatus").textContent="";byId("askButton").disabled=false;
  }
  function updateChat(state) {
    if (!service || state.signal.aborted) return;
    if (chatState?.ctl!==state.ctl) chatState={query:state.query,ctl:state.ctl,history:[],usedExamples:new Set(),busy:false};
    chatState.cards = state.views.slice(0,8).map(view => {
      for (const text of view.card.shownExamples || []) chatState.usedExamples.add(text);
      const row=evidenceRow(view);
      const first=view.units?.[0]?.example?.data;
      return {word:row.word,meanings:row.evidence.map(e=>e.gloss).slice(0,2),reading:[...readingFor(view.card).main.keys()].slice(0,2),
        example:row.example,source:first?exampleProviders[first.provider]:"",usage:view.card.ai?.usage || ""};
    });
    byId("chat").hidden=false;
  }
  function chatQuantity(value) {
    if (/^\d+$/.test(value)) return Number(value);
    let total=0,digit=0;
    for (const ch of value.replaceAll("两","二")) {
      if (ch==="十" || ch==="百") {total+=(digit || 1)*(ch==="十"?10:100);digit=0;}
      else digit="零一二三四五六七八九".indexOf(ch);
    }
    return total+digit;
  }
  function chatExampleRequest(question,last) {
    const q=key(question);
    // Only set a local requirement for clear requests. The model interprets open-ended questions.
    const evidenceOnly=/(?:只要|只用|仅用|只看|仅限|只接受|必须)[^，。！？]{0,12}(?:出处|来源|词典|原句|语料|原文)|(?:不要|不许|别)(?:你|自己|模型)?(?:编|自拟|造句)/u.test(q);
    if (evidenceOnly) return {evidenceOnly:true};
    if (/(?:原句|出处|来源|复述|原文|不要.{0,5}例句|不用.{0,5}例句|别.{0,5}例句)/u.test(q)) return {};
    const asksAboutOld=/(?:讲讲|说说|解释|分析|翻译|重读|重复|复习|拆解|比较)[^，。！？]{0,7}(?:上|刚|前|这|那|第)/u;
    const named=q.split(/[，,。；;！？?\n]/u).some(clause=>!asksAboutOld.test(clause) &&
      /(?:给|想看|要|来|写|补|换|举|提供|编)[^。！？?]{0,16}(?:例句|例子)|造句|举例/u.test(clause));
    // A bare classifier can refer to the preceding examples; “再谈谈这两个词” names a different object.
    const bareQuantity=/[\d一二两三四五六七八九十百]\s*(?:个|条|句|则)(?:新的|别的|不同的|其他的)?(?:吧|呀|啊|了|就行|就好|[，。！？?]|$)/u;
    const elliptical=/(?:再|换|另外|更多|新的)/u.test(q) && (bareQuantity.test(q) || /(?:再来点|再来一些|换些新的|更多)(?:吧|[。！？?]|$)/u.test(q)) && !asksAboutOld.test(q);
    if (elliptical && last?.evidenceOnly && !/(?:自拟|自己写|自创|编写|造句)/u.test(q)) return {evidenceOnly:true};
    const more=elliptical && (last?.practice || /(?:两|[一二三四五六七八九十\d])句/u.test(q));
    if (!named && !more) return {};
    const numbers=[...q.matchAll(/(?<![第\d零一二两三四五六七八九十百])([\d零一二两三四五六七八九十百]+)\s*(?:个|句|条|则)/gu)];
    const n=numbers[0];
    const perItem=/(?:分别|每[个条种]|各|至少|最多)[^，。！？]{0,6}$|(?:到|至|[~～–-])$/u;
    const count=numbers.length===1 && !perItem.test(q.slice(0,n.index))?chatQuantity(n[1]):null;
    return {fresh:true,count:count>0 && Number.isSafeInteger(count)?count:null};
  }
  const chatQuotePattern=/「([^」\n]+)」|『([^』\n]+)』|“([^”\n]+)”|"([^"\n]+)"|\x60([^\x60\n]+)\x60/gu;
  function cantoneseNarration(text) {
    // Quoted terms and examples may contain any Cantonese. Only flag clear dialect grammar in prose.
    const plain=text.replace(chatQuotePattern,"");
    if (/(?:我|你|佢)哋|(?:我|你|佢|就)係|唔[係系會会可好識识想使]|有冇|可以[畀俾]/u.test(plain)) return true;
    const markers=plain.match(/我哋|你哋|佢哋|佢|唔|冇|喺|嘅|咗|嗰|哋|咁|畀|睇吓|可以俾/gu) || [];
    return new Set(markers).size>=2;
  }
  const chatSentenceKey=text=>key(text).replace(/[\s\p{P}]/gu,"");
  function alreadySeenSentence(text,known) {
    const value=chatSentenceKey(text);
    if (!value || known.has(value)) return true;
    const fragments=text.split(/[…⋯]+|\.{2,}/u).map(chatSentenceKey).filter(Boolean);
    for (const old of known) {
      if (value.length>=8 && old.includes(value)) return true;
      if (fragments.length>1 && value.length>=8) {
        let from=0;
        if (fragments.every(fragment=>{
          const at=old.indexOf(fragment,from);from=at+fragment.length;return at!==-1;
        })) return true;
      }
    }
    return false;
  }
  function chatText(value) {return typeof value==="string"?value.trim():"";}
  async function followupAnswer(s,question) {
    const request=chatExampleRequest(question,s.history.at(-1));
    if ((request.count || 0)>8) throw Error("一次最多请求 8 条新例句。");
    const history=s.history.slice(-4).map(t=>({question:t.question,answer:trimText(t.answer,600)}));
    const reply=await askModel("chat",{query:s.query,results:s.cards,history,question,
      previouslyShown:[...s.usedExamples].slice(-8).map(t=>trimText(t,110)),request},s.ctl.signal);
    const known=new Set([...s.usedExamples].map(chatSentenceKey));
    const rows=[];
    for (const row of reply.examples || []) {
      if (request.evidenceOnly || !row.yue || !row.mandarin || cantoneseNarration(row.mandarin) ||
          alreadySeenSentence(row.yue,known)) continue;
      if (request.count && rows.length>=request.count) break;
      rows.push(row);known.add(chatSentenceKey(row.yue));
    }
    const body = chatText(reply.answer);
    if (!body && !rows.length) throw Error("没有取得合适的答复，请换个说法。");
    const answer=[body,...rows.map(r=>r.yue+"　"+r.mandarin)].join("\n");
    return {body,rows,answer,evidenceOnly:!!request.evidenceOnly};
  }
  byId("chatForm").addEventListener("submit",async e=>{
    e.preventDefault();
    const s=chatState, field=byId("question"), dialogue=byId("dialogue"), question=field.value.trim();
    if (!s || s.busy || !question) return;
    s.busy=true;byId("askButton").disabled=true;byId("chatStatus").textContent="正在回答…";
    const sent=chatMessage("user",question);
    dialogue.append(sent);field.value="";
    try {
      const {answer,rows,body,evidenceOnly}=await followupAnswer(s,question);
      if (s!==chatState) return;
      dialogue.append(chatMessage("assistant",body,rows));
      for (const r of rows) s.usedExamples.add(r.yue);
      for (const quote of body.matchAll(chatQuotePattern)) s.usedExamples.add(quote.slice(1).find(Boolean));
      s.history.push({question,answer,practice:!!rows.length,evidenceOnly});byId("chatStatus").textContent="";
    } catch (err) {
      if (s===chatState) {
        dialogue.removeChild(sent);
        byId("chatStatus").textContent=field.value?"上一条提问「"+question+"」未完成。"+err.message:err.message;
        if (!field.value) field.value=question;
      }
    }
    finally {s.busy=false;if (s===chatState) byId("askButton").disabled=false;}
  });

  function sourceExamplesForSearch(signal) {
    const rowsByWord=new Map(),stats={checked:0,failed:0,found:0};
    async function search(unit) {
      const {card,senseAliases}=unit;
      let example;
      if (!senseAliases || senseAliases.length) {
        if (!rowsByWord.has(card.word)) {
          rowsByWord.set(card.word,sentenceRows(card.word,signal).then(rows=>{stats.checked++;return rows;},()=>{stats.failed++;return [];}));
        }
        const rows=await rowsByWord.get(card.word);
        if (signal.aborted) return;
        example=selectCorpus(rows,card,senseAliases) || await corpusBackup(card,senseAliases);
      }
      if (signal.aborted) return;
      if (example) {setSlotExample(unit,example);stats.found++;}
      else unit.slot.replaceChildren();
    }
    function find(unit) {
      if (!unit.example && !signal.aborted) return unit.sourceTask ||= search(unit);
    }
    return {find,stats};
  }
    const contextHints = new Map([
    ["看",["看电影","看医生","看书","看管","看望"]],
    ["打",["打电话","打球","打人","打车","打字"]],
    ["开",["开门","开车","开会","开玩笑"]],
    ["吃",["吃饭","吃药","吃亏","吃醋"]],
    ["走",["走路","离开","逃跑"]],
    ["睡觉",["瞓覺","瞓覺覺豬","覺覺豬"]]
  ]);
  const sleepForms = new Set(["训觉觉猪","瞓觉觉猪"]);
  function sleepGroup() {
    return {key:"sample-sleep",gloss:"睡觉（儿语）",aliases:["睡觉","瞓覺覺豬","训觉觉猪"],
      by:{"瞓覺覺豬":[]},entryLabel:"维基词典 · 瞓覺覺豬",register:"儿语",url:"https://en.wiktionary.org/wiki/瞓覺覺豬#Chinese"};
  }
  function attachSample(card) {
    if (!card.groups.has("sample-sleep")) return;
    card.wikiReadings=[{form:card.word, label:"儿童用语",url:card.groups.get("sample-sleep").url,
      glosses:["睡觉"],readings:[{value:"fan3 gaau4 gaau1 zyu1",original:"fan3 gaau3-4 gaau3-1 zyu1"}]}];
  }
  function updateContexts(query) {
    const el=byId("contexts");
    const words=contextHints.get(key(query));
    el.hidden=!words;
    el.replaceChildren();
    if (!words) return;
    el.append(node("span","","按语境查"));
    for (const word of words) {
      const link=node("a","",word);
      link.href="?q="+encodeURIComponent(word);
      link.dataset.word="";
      el.append(link);
    }
  }
  function workflow(state) {
    const steps=byId("steps");
    steps.replaceChildren();
    const nodes={};
    for (const [id,label] of [["dict","词典与词网"],["wiki","地区对照"],["match","核对词义"],["learn","读音与例句"],["ai","AI 辨析"]]) {
      const li=node("li","");
      li.append(node("span","",label),node("small","",id==="ai"?(service?"尚未调用":"当前为词典模式"):"等待中"));
      steps.append(li);
      nodes[id]=li;
    }
    return (stage,kind,detail) => {
      if (state.signal.aborted) return;
      const item=nodes[stage];
      item.dataset.state=kind;item.lastChild.textContent=detail;
      const pending=steps.querySelector('[data-state="pending"]');
      byId("toggleTrace").textContent=pending?"正在检索":"检索过程";
    };
  }
  async function regionFor(state) {
    const {query,signal}=state, k=key(query);
    state.report("wiki","pending","联网核对中");
    let table=wikiCache.get(k);
    const cached=!!table;
    if (!table) {
      try {
        table=await withTimeout(signal,5000,async sig=>(await regionalTables([query],sig)).get(k));
        if (signal.aborted) return [];
        wikiCache.set(k,table);
        if (wikiCache.size>100) wikiCache.delete(wikiCache.keys().next().value);
      } catch {
        state.report("wiki","partial","在线资料暂不可用，保留本地结果");
        return [];
      }
    }
    const groups=table?.mandarin || [];
    state.report("wiki","done", (cached?"会话缓存 · ":"")+(groups.length?groups.length+" 组地区对应":"未收录对应地区表"));
    return groups;
  }
  function reportExamples(state) {
    const opened=state.views.filter(v=>v.units);
    const count=opened.flatMap(v=>v.units).filter(u=>u.example).length;
    const reads=state.views.filter(v=>readingFor(v.card).main.size).length;
    const busy=opened.some(v=>!v.finished);
    const partial=opened.some(v=>v.partial);
    state.report("learn",busy?"pending":partial?"partial":"done",
      reads+" 个说法有粤拼 · 已载入 "+count+" 条例句"+(busy?" · 补充中":partial?" · 部分在线来源未连通":""));
  }
  function renderView(state,view) {
    if (view.box) return;
    const card=view.card;
    Object.assign(view,termCard(card,state.query,state.reverse));
    view.wrap.append(view.box);
    const {signal}=state;
    const first=view.units[0];
    if (card.groups.has("sample-sleep") && first && !first.example) {
      setSlotExample(first,{provider:"site",text:"夜喇，快啲瞓覺覺豬啦，聽日要早起返學。",cn:"晚了，快点睡觉啦，明天要早起上学。",basis:"本站自拟例句及译文"});
    }
    const examples=view.units.map(async(unit,i)=>{
      const id=key(card.word)+"|"+(unit.sense?unit.sense.entry.id+"/"+unit.sense.idx:unit.meaning || "");
      if (state.samples.has(id)) {
        const old=state.samples.get(id);
        if (!unit.example || old.text===unit.example.data.text) setSlotExample(unit,old);
      }
      if (!unit.example) await state.sources.find(unit);
      if (signal.aborted || !view.box.isConnected) return;
      if (i===0 && card.ai) applyDraft(unit,card.ai);
      if (unit.example) state.samples.set(id,unit.example.data);
      offerSample(unit,state,id);
    });
    reportExamples(state);
    Promise.all([supplementReadings([view],signal),...examples]).then(([ok])=>{
      view.partial=!ok||state.sources.stats.failed>0;
    }).catch(()=>{view.partial=true;}).finally(()=>{
      if (signal.aborted || !view.box.isConnected) return;
      view.finished=true;
      reportExamples(state);
      updateChat(state);
    });
  }
  // A slow regional response must not interrupt playback, close a source
  // the reader is inspecting or replace a translation still in flight.
  function resumeDraw() {
    const state=active;
    if (state?.deferred && !state.signal.aborted) queueMicrotask(()=>{
      if (state.deferred && !state.signal.aborted) draw(state);
    });
  }
  function draw(state) {
    if (state.signal.aborted) return;
    state.deferred=!!(state.edits || (playing && content.contains(playing.button)) ||
      (activeTip && content.contains(activeTip.wrap)));
    if (state.deferred) return;
    const {query,cards}=state;
    const opened=new Set((state.views || []).filter(v=>v.wrap.open).map(v=>key(v.card.word)));
    const focused=document.activeElement;
    const restore=content.contains(focused)?focused.closest("details.compact")?.dataset.word:null;
    const count=cards.length+" 个说法";
    heading.replaceChildren(node("h2","",query),node("span","count",count));
    content.replaceChildren();
    state.views=cards.map((card,i)=>{
      const wrap=node(i?"details":"div",i?"compact":"primary");
      wrap.dataset.word=key(card.word);
      if (i===1) content.append(node("h3","other-title","其他说法"));
      if (i) {
        const summary=node("summary",""),name=node("span","other-word",card.word);
        name.lang="yue-Hant";
        const sound=readingFor(card).main.keys().next().value || "";
        const labels=[...new Set([...card.senses.values()].filter(s=>!s.sameSpelling).flatMap(s=>s.entry.labels || []))];
        const meta=card.ai?.modelOnly?"模型建议":card.register || [...card.regions].join("、") || labels.slice(0,2).join(" · ") || (card.ai?.contextual?"特定语境":"");
        summary.append(name,node("span","other-reading",sound),node("span","other-meta",meta),node("span","fold-label","收起"));
        summary.setAttribute("aria-label","展开「"+card.word+"」的释义与例句");
        wrap.append(summary);
      }
      content.append(wrap);
      return {card,wrap,query};
    });
    for (const [i,view] of state.views.entries()) {
      const {wrap,card}=view;
      if (i) {
        wrap.addEventListener("toggle",()=>{
          if (state.signal.aborted || !wrap.isConnected) return;
          wrap.firstElementChild.setAttribute("aria-label",(wrap.open?"收起":"展开")+"「"+card.word+"」的释义与例句");
          if (wrap.open) {renderView(state,view);updateChat(state);}
          else if (playing && wrap.contains(playing.button)) stopAudio();
        });
        if (opened.has(key(card.word))) wrap.open=true;
        if (restore===key(card.word)) wrap.firstElementChild.focus({preventScroll:true});
      }
      if (!i||wrap.open) renderView(state,view);
    }
    if (!cards.length) {
      content.append(node("p","compare",state.loadingRegions?"本地未找到对应释义，正在核对地区词表…":
        "暂时没有可核对的说法。换个短语试试。"+(service?"也可以请 AI 结合语境辨析。":"")));
      state.report("learn","idle","暂无词条");
    }
    updateChat(state);
  }
  function assembleResults(state) {
    const {query,groups,hk,reverse}=state;
    state.reference=queryEvidence(query,groups,hk.value,reverse);
    state.cards=assemble(query,groups,hk.value,reverse,state.reference);
    for (const card of state.cards) {attachSample(card);rankCandidate(card);}
    state.cards.sort(compareCards);
    // Keep child-directed language after ordinary uses of the general word.
    if (key(query)==="睡觉") state.cards.sort((a,b)=>Number(a.groups.has("sample-sleep"))-Number(b.groups.has("sample-sleep")));
    AIchoices(state);
    state.report("match","done","去重后保留 "+state.cards.length+" 个说法");
    const partial=hk.mode==="partial" || hk.mode==="error";
    const note=partial?"部分词库暂未载入，结果可能不完整。":"";
    state.report("dict",partial?"partial":"done",note+"《粤典》"+Object.keys(hk.value?.records || {}).length+
      " 条供核对 · 词网 "+state.aligned.length+" 个义项");
    progress.textContent=note;
    draw(state);
  }
  // Region and model results may arrive in either order. Commit their
  // dictionary expansions serially so neither overwrites the other's data.
  function integrate(state,{regions=[],extra=[],analysis}={}) {
    async function merge() {
      if (state.signal.aborted) return;
      const groups=[...regions,...state.groups];
      const additions=[...(state.extra || []),...extra];
      const hk=regions.length || extra.length ?
        await loadDictionary(state.query,groups,state.reverse,state.signal,additions) : state.hk;
      if (state.signal.aborted) return;
      state.groups=groups;state.hk=hk;state.extra=additions;
      if (analysis) state.analysis=analysis;
      assembleResults(state);
    }
    state.merging=(state.merging || Promise.resolve()).then(merge,merge);
    return state.merging;
  }
  async function enrich(state) {
    const ctl=state.ctl, button=byId("enhance"), notice=byId("aiNotice");
    if (state.busy || state.analysis || ctl.signal.aborted) return;
    state.busy=true;button.disabled=true;
    const rows=state.views.slice(0,8).map(view=>evidenceRow(view,true));
    state.sent=new Map(rows.map(row=>[key(row.word),row]));
    state.report("ai","pending","合并核对候选义项和语境");
    notice.textContent="正在比对词典义项，现有结果可以继续阅读。";
    try {
      const result=await askModel("analyze",{query:state.query,candidates:rows},ctl.signal);
      if (ctl.signal.aborted) return;
      const extra=result.items.filter(r=>!state.sent.has(key(r.word)) && usable(r)).map(r=>r.word);
      await integrate(state,{extra,analysis:result});
      if (ctl.signal.aborted) return;
      const trace=byId("trace");
      trace.replaceChildren(node("p","meta","AI 核对 "+rows.length+" 个候选"+(extra.length?"，提出「"+extra.join("、")+"」":"")+"。词典依据和建议分别保留。"));
      state.report("ai","done","已核对用法"+(extra.length?" · 补充 "+extra.length+" 个说法":""));
      notice.textContent=result.explanation ? (quota?.preview?"示例辨析　":"AI 辨析　")+result.explanation : "";
      byId("enhanceLabel").textContent="已辨析";
    } catch (err) {
      if (ctl.signal.aborted) return;
      notice.textContent=err.message;
      state.report("ai","partial",err.message);
      button.disabled=false;
    } finally {
      state.busy=false;
    }
  }
  let active=null;
  byId("enhance").addEventListener("click",()=>{ if (active) enrich(active); });
  async function search(raw) {
    const query=raw.normalize("NFKC").trim();
    if (active && !active.signal.aborted && active.query===query && (active.busy || active.loadingRegions)) return;
    currentSearch?.abort();stopAudio();closeTip();resetChat();
    currentSearch=new AbortController();
    const ctl=currentSearch,signal=ctl.signal;
    const state=active={query,signal,ctl,edits:0,loadingRegions:true,sources:sourceExamplesForSearch(signal),samples:new Map()};
    byId("homeEntry").hidden=!!query;
    byId("results").hidden=!query;
    byId("enhance").disabled=true;
    byId("enhanceLabel").textContent="AI 辨析";
    byId("enhance").title="分析用法并补充首选例句，使用 1 次辨析额度";
    byId("aiNotice").textContent="";
    for (const el of [heading,content,progress,status,byId("trace"),byId("folded")]) el.replaceChildren();
    byId("contexts").hidden=true;
    if (!query) {active=null;return;}
    if (query.length>48 || /[|{}\[\]<>\u0000-\u001f]/.test(query)) {
      byId("results").hidden=true;
      progress.textContent="请输入 48 个字符以内的词语或短语。";active=null;return;
    }
    heading.append(node("h2","",query));
    state.report=workflow(state);
    state.report("dict","pending","正在读取相关词条");
    if (service && !quota && !byId("refreshQuota").disabled) refreshQuota();
    readData("entry-index").catch(()=>{}); // overlap the two local index requests
    try {await ensureCore();}
    catch {
      if (signal.aborted) return;
      state.report("dict","partial","词典索引未能载入");
      progress.textContent="词库暂不可用，请检查连接后重新搜索。";
      state.loadingRegions=false;
      return;
    }
    if (signal.aborted) return;
    updateContexts(query);
    const name=key(query);
    state.aligned=lookup.get(name) || [];
    state.groups=[...state.aligned];
    if (name==="睡觉" || sleepForms.has(name)) state.groups.push(sleepGroup());
    const regionJob=regionFor(state);
    const index=await getMandarin();
    state.reverse=index.value;
    state.hk=await loadDictionary(query,state.groups,state.reverse,signal);
    if (signal.aborted) return;
    assembleResults(state);
    byId("enhance").disabled=!service;
    const regions=await regionJob;
    if (signal.aborted) return;
    state.loadingRegions=false;
    if (regions.length) await integrate(state,{regions});
    else if (!state.cards.length) draw(state);
  }
  function run(query) {
    search(query).catch(err=>{
      if (err.name==="AbortError" || active?.query!==query.normalize("NFKC").trim()) return;
      progress.textContent="部分资料未能读取，请重新查词。";
      if (active) active.loadingRegions=false;
    });
  }
  window.addEventListener("panechange",()=>{stopAudio();closeTip();});
  window.addEventListener("pagehide",()=>{stopAudio();currentSearch?.abort();});
  window.addEventListener("pageshow",e=>{if(e.persisted && currentSearch?.signal.aborted) run(input.value);});
  window.onLookupReady(run);

})().catch(() => {
  document.getElementById("progress").textContent = "基础词库未能载入。请检查网络后刷新页面。";
});
