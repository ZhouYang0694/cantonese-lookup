(async () => {
  "use strict";
  const byId = id => document.getElementById(id);
  let data, coreJob;
  const input = document.getElementById("query");
  const heading = document.getElementById("heading");
  const content = document.getElementById("content");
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
    const button=node("button","tip-trigger glass-action");
    symbol.setAttribute("aria-hidden","true");button.append(symbol);
    return disclosure(kind,label,button,...contents);
  }
  function disclosure(kind,label,button,...contents) {
    const wrap=node("div","tip mark-"+kind),panel=withGlass(node("div","tip-panel"));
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
  function frequencyMeters(card) {
    const row=node("div","meters"),info=card.ai;
    const labels=["","极少用","较少用","偶尔用","较常用","很常用"];
    if (info?.spoken || info?.written) {
      for (const [name,value] of [["口语",info.spoken],["书面",info.written]]) {
        const item=node("span","meter");
        item.append(node("span","",name),node("b","",labels[value] || "资料不足"));
        row.append(item);
      }
    } else row.append(node("span","","常用度资料不足"));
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
  function pronunciationButton(word,reading) {
    const button=withGlass(node("button","play"));
    button.type="button";
    button.setAttribute("aria-pressed","false");
    button.setAttribute("aria-label","播放「"+word+"」"+reading);
    // Keep the accessible name out of the grid so the icon is its only item.
    const icon=node("span","speaker-icon");
    icon.setAttribute("aria-hidden","true");
    button.append(icon);
    return button;
  }
  function stopAudio() {
    if (!playing) return;
    const old=playing;playing=null;
    releaseAudio(old);
    resumeDraw();
    old.button.setAttribute("aria-label",old.button.getAttribute("aria-label").replace(/^停止/,"播放"));old.button.setAttribute("aria-pressed","false");old.message.textContent="";
  }
  function startAudio(button,message,parts) {
    const same=playing?.button===button;
    stopAudio();if (same) return;
    const state={button,message};playing=state;
    button.setAttribute("aria-label",button.getAttribute("aria-label").replace(/^播放/,"停止"));button.setAttribute("aria-pressed","true");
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
      const bar=node("div","reading");
      const label={english:"英语（英音）",mixed:"粤英分读",cantonese:"粤语估读"}[plan.kind];
      const button=pronunciationButton(card.word,label+" "+plan.display);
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
  async function loadDictionary(query, groups, reverse, signal, extra = [], mandarin = []) {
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
      // Each Mandarin alias gets the same bounded one-hop recall as a direct query.
      const names=[query,...mandarin];
      for (const name of names) byName(name);
      const seeds = [...needed];
      for (const g of [...groups,...names.flatMap(name=>mandarinOnly.get(key(name)) || [])]) {
        for (const name of g.aliases || []) byName(name);
        if (g.words || g.by) for (const [word] of groupWords(g)) byForm(word);
      }
      for (const name of extra) byForm(name);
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
    else if (card.redirects?.size) basis="《粤典》原词释义和近义词都指向这一说法";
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
    if (!card.expanded && card.redirects?.has(id)) return 87;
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
    const confidence=Math.min(99,base+agreement-penalty);
    const frequency=spoken?(spoken-1)/4:0.5;
    const oralFactor=0.92+0.08*frequency;
    const rank=(confidence*oralFactor+common)*(scope==="narrow"?0.92:1);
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
      // A single usage assessment applies to every corroborating ID
      // selected for the same reading, not to an unrelated homograph.
      const assessed=main || (applies && !decision.byId.size);
      const spoken=detail?.spoken || (assessed?card.ai?.spoken:null) || null;
      const written=detail?.written || (assessed?card.ai?.written:null) || null;
      const scope=applies?(detail?.scope || (assessed?decision.scope:"general")):"general";
      const usage=applies?(detail?.usage || (assessed?decision.usage:"")):"";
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
    if (p.conflict || p.fit==="no") return "这些资料所指的意思和当前语境有出入。";
    if (p.source>=86 && p.fit) return "词典所列义项与模型选中的用法相符。";
    if (p.source>=86) return "可核对这条说法的词典义项。";
    if (p.fit==="yes" || p.fit==="context") return "结合模型建议及词条资料筛选，仍需留意上下文。";
    return "按词形或索引查到，使用时请对照释义。";
  }
  // Rank evidence for *this reading* independently of word popularity. Multiple
  // entries and exports of one dictionary do not constitute independent votes.
  function readingStrength(word,value,proofs) {
    const sources=new Map();
    for (const p of proofs) {
      const family=p.kind==="list"?"words":p.kind;
      const tier=p.kind==="words" || p.scoped?4:
        ["net","wiki","list","cc"].includes(p.kind)?3:
        p.kind==="variant"?2:p.kind==="compound"?1:0;
      sources.set(family,Math.max(tier,sources.get(family)??0));
    }
    const aligned=!/^\p{Script=Han}+$/u.test(word) || [...word].length===value.split(" ").length;
    return (aligned?1000:0)+100*Math.max(0,...sources.values())+
      [...sources.values()].reduce((sum,t)=>sum+(t>=3?t:0),0);
  }
  function orderReadings(word,items) {
    return new Map([...items].sort(([a,x],[b,y])=>readingStrength(word,b,y)-readingStrength(word,a,x)));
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
    // A direct cross-reference ("同…") can confirm a synonym even when
    // the two dictionaries used different English glosses for it. Require
    // an explicit synonym edge and matching source/target senses as well.
    const redirects=new Map();
    for (const entry of headwords) for (const def of entry.defs) {
      const match=lines(def.yue).match(/^同([^，；。\s]+)$/u);
      if (match) redirects.set(key(match[1]),entry);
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
            if (!confirmsSense(other,n,context)) continue;
            const redirect=headwords.includes(entry) && redirects.get(key(synonym));
            if (!redirect && parents.length && !parents.some(c=>confirmsSense(other,n,c))) continue;
            recordMatch(cards,other,n,"",{origin:"《粤典》「"+entry.variants[0].w+"」的近义词"});
            if (redirect) for (const {w} of other.variants) {
              const c=candidate(cards,w);
              (c.redirects ||= new Set()).add("d"+other.id+"/"+n);
              source(c,hkSource(redirect,redirect.variants[0].w));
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
  const readingNames={words:"《粤典》",list:"粤典词表",net:"香港粤语词网",wiki:"维基词典",ai:"DeepSeek 补音",compound:"据粤典拼合",cc:"CC-Canto",variant:"据儿语异读拼合"};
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
        const proof={kind:"net",group,scoped,detail:(scoped?"香港粤语词网整词粤拼":"香港粤语词网词形记录")+" · "+group.key+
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
        const proof={kind:"wiki",block,scoped:matched,form:block.form,detail:"维基词典整词粤拼 · "+block.label+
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
    if (key(word)==="觉觉猪") {
      addReading(main,"gaau4 gaau2 zyu1",{kind:"cc",detail:"CC-Canto 收录的三字词异读",link:["CC-Canto · 覺覺豬","https://cantonese.org/search.php?q=覺"]});
    }
    if (card.groups.has("sample-sleep")) {
      addReading(other,"fan3 gaau4 gaau2 zyu1",{kind:"variant",
        detail:"将「瞓」与「覺覺豬」的第二声异读拼合，四字词主读采用整词记录。",
        link:["CC-Canto · 覺覺豬","https://cantonese.org/search.php?q=覺"]});
    }
    return {main:orderReadings(word,main),other:orderReadings(word,other),bySense,note};
  }
  function audioStatus() {
    const message=node("p","audiostatus");message.setAttribute("role","status");return message;
  }
  function proofRow(label,...items) {
    const row=node("div","proof-row"),body=node("div","proof-body");
    body.append(...items);
    row.append(node("span","proof-label",label),body);
    return row;
  }
  function proofLabels(proofs) {
    const kinds=new Set(proofs.map(p=>p.kind));
    if (kinds.has("words")) kinds.delete("list");
    return Object.keys(readingNames).filter(k=>kinds.has(k)).map(k=>readingNames[k]).join(" · ");
  }
  function proofLines(proofs) {
    const seen=new Set();
    return proofs.map(p=>{
      const line=node("p","",p.detail);
      if (p.link && !seen.has(p.link[1])) {
        line.append(" ",external(p.link));seen.add(p.link[1]);
      }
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
    const bar=node("div","reading"),button=pronunciationButton(word,reading);
    if (label) bar.append(node("span","field",label));
    bar.append(node("code","",reading),button);
    // Show the primary pronunciation's evidence just once in the card notes.
    // A reading that belongs to another sense keeps its evidence next to that sense.
    const content=node("div","reading-proof"),trigger=insideDetails?node("summary","reading-source"):null;
    const audioCredit=audioSourceNote(button,"");
    if (trigger) {
      const credit=node("details","reading-detail");
      credit.append(trigger,content);bar.append(credit);
    }
    let form=word;
    button.addEventListener("click",()=>play(button,message,form,reading));
    return {bar,button,content,update(proofs,other=[]) {
      form=proofs.find(p=>p.form)?.form || word;
      if (trigger) {
        const names=proofLabels(proofs);
        trigger.textContent=names;trigger.setAttribute("aria-label","读音来源 · "+names);
      }
      if (trigger) content.replaceChildren(...proofLines(proofs));
      else {
        // Primary source links are collected once at the bottom of the card.
        const line=node("p","reading-basis");
        const concise=proofs.filter(p=>p.kind==="words" || p.kind==="list" ||
          (p.kind==="net" && p.scoped && [...word].length===reading.split(" ").length) ||
          (p.kind==="wiki" && p.scoped && p.block.readings.every(x=>x.original===x.value)));
        line.append(node("strong","",reading));
        if (concise.length) line.append(node("span","",proofLabels(concise)));
        content.replaceChildren(line);
        for (const p of proofs) if (!concise.includes(p)) content.append(node("p","",p.detail));
      }
      if (other.length) content.append(node("p","","其他义项或词形也收录了这个读音"),...proofLines(other));
      content.append(audioCredit);
    }};
  }
  function pronunciationView(card,box,info) {
    const list=node("div","reading-list"),empty=node("p","reading-note"),message=audioStatus(),rows=new Map();
    box.append(list);
    const latin=/[\p{Script=Latin}0-9]/u.test(card.word);
    const reference=referenceView(card,box,message);
    box.append(empty,message);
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
        credits.push(proofRow("粤拼",row.content));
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
      const extra=new Map();
      for (const [value,proofs] of r.other) {
        if (r.main.has(value)) continue; // This row already lists the differently scoped evidence in its source panel.
        const shown=hidden.filter(s=>entryReadings(s.entry,card.word).includes(value));
        const remaining=proofs.filter(p=>!shown.some(s=>proofFitsSense(p,s)));
        if (remaining.length) extra.set(value,remaining);
      }
      if (extra.size) {
        const alternatives=node("div","reading-alternates"),status=audioStatus();
        if ([...extra.values()].flat().some(p=>p.kind!=="variant")) {
          alternatives.append(node("p","","以下读音可能属于其他义项。"));
        }
        for (const [value,proofs] of extra) {
          const row=readingRow(card.word,value,status,{insideDetails:true});row.update(proofs);alternatives.append(row.bar);
        }
        alternatives.append(status);
        credits.push(proofRow("异读",alternatives));
      }
      if (playing && info.contains(playing.button)) stopAudio();
      info.replaceChildren(...credits);
      if (r.note) info.prepend(proofRow("读音",r.note));
      reference(latin || !r.main.size);
      empty.textContent=r.main.size || latin?"":(extra.size?"当前义项暂无已核实的粤拼":"暂无词条来源的粤拼");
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
    languageLine(false);
    if (cn) languageLine(true);
    const credit=node("p","meta",e.basis);
    // Dictionary links already appear in the card's shared source list.
    if (e.source && (e.provider!=="words" || ![...card.sources.values()].some(pair=>pair[1]===e.source[1]))) {
      credit.append(" ",external(e.source));
    }
    if (e.translation) credit.append(" ",external(e.translation));
    if (e.translatedByModel) credit.append(" · 普通话译文由 DeepSeek 补充");
    if (e.note) credit.append(" · "+e.note);
    if (insideNotes) {area.append(credit);return;}
    const entry=view.credit ||= node("div","example-attribution");
    entry.replaceChildren(credit);
    if (cn && e.provider!=="ai" && !e.translatedByModel && !replay && modelSession(card.request)) entry.append(comparisonTranslation(view));
    if (!card.exampleInfo) {area.append(entry);return;}
    card.exampleInfo.append(entry);
    // Recompute after late translations or source replacements. Each example
    // keeps its own attribution when it has a distinct link or control.
    const seen=new Set();
    for (const item of card.exampleInfo.children) {
      if (item.querySelector("a,button")) {item.hidden=false;continue;}
      item.hidden=seen.has(item.textContent);
      seen.add(item.textContent);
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
    view.example?.credit?.remove();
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
    const {entry,def}=s;
    const section=node("section","sense");
    const label=[...entry.poses,...entry.labels].join(" · ");
    const primary=node("p","");primary.append(node("span","field",label?label+"　":"释义　"),lines(def.yue));primary.lang="yue-Hant";
    section.append(primary);
    if (s.sameSpelling || pronunciation.bySense) {
      const reads=entryReadings(entry,card.word);
      if (reads.length) {
        const group=node("div","sense-readings"),message=audioStatus();
        const label=reads.length>1 && entry.defs.length>1?"词条读音":"此义读";
        const rows=reads.map(value=>readingRow(card.word,value,message,{label,insideDetails:true}));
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
    if (card.regionalReference && def.eng) details.append(proofRow("英释",lines(def.eng)));
    const {notes,sentences}=dictionaryExamples(card,s,query);
    const ex=sentences.find(e=>!seen.has(e.text)) || sentences[0];
    const unit=s.sameSpelling?null:exampleUnit(section,card,s);
    if (ex) {
      if (unit) setSlotExample(unit,ex);
      else showExample(section,ex,card,true);
      seen.add(ex.text);
    }
    if (notes.length) details.append(proofRow("词典搭配",[...new Set(notes)].slice(0,3).join("、")));
    if (s.sameSpelling) details.append(proofRow("同形词",section));
    else container.append(section);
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
  function termCard(card,query,index,preview) {
    card.query=query;
    const box=node("article","card"),head=node("div","card-head"),identity=node("div","identity");
    const line=node("div","wordline"),name=node("h3","",card.word);
    name.lang="yue-Hant";line.append(name);
    const more=node("details","card-proof"),summary=node("summary","","依据");
    summary.setAttribute("aria-label","查看「"+card.word+"」的依据");
    const details=node("div","card-notes"),readingInfo=node("div","reading-credit");
    const exampleInfo=card.exampleInfo=node("div","example-credit");
    more.append(summary,details);
    const a=card.ai;
    if (card.register) line.append(node("span","region",card.register));
    const spellings=new Set(card.also),sourceSenses=new Map();
    for (const {entry,idx} of card.senses.values()) {
      for (const v of entry.variants) spellings.add(v.w);
      const [title,url]=hkSource(entry,card.word);
      if (!sourceSenses.has(url)) sourceSenses.set(url,new Map());
      const entries=sourceSenses.get(url);
      if (!entries.has(title)) entries.set(title,[]);
      entries.get(title).push(idx+1);
    }
    spellings.delete(card.word);
    if (spellings.size) details.append(proofRow("其他写法",[...spellings].join("、")));
    if (card.regions.size) details.append(proofRow("地区",[...card.regions].join("、")));
    if (card.routes?.size) details.append(proofRow("检索",[...card.routes].join("、")));
    const pronunciation=preview || readingFor(card),readingBox=node("div","pronunciation");
    const readingUpdates=[pronunciationView(card,readingBox,readingInfo)];
    identity.append(line,readingBox);
    head.append(identity);
    if (!preview) head.append(frequencyMeters(card));
    box.append(head);
    const best=card.ranking.best;
    const indexOnly=card.indexOnly && !card.groups.size;
    const basis=a?.modelOnly?a.assessment:(!card.expanded && card.support?.basis) ||
      (indexOnly && "机器辅助匹配，请对照原释义。") || a?.assessment;
    details.append(proofRow("词义",basis || rankingNote(best)));
    if (basis && (best.conflict || best.fit==="no")) details.append(proofRow("注意",rankingNote(best)));
    if (a?.spoken || a?.written) details.append(proofRow("常用度","由 DeepSeek 根据当前用法估计"));
    const glosses=new Set();
    for (const g of card.groups.values()) {
      const meaning=groupMeaning(g);
      if (!meaning || glosses.has(meaning)) continue;
      glosses.add(meaning);
      details.append(proofRow(g.net?"词网义项":g.entryLabel?"维基词典":"地区词表",meaning));
    }
    const usage=a?.usage || a?.meanings?.[0];
    if (usage) box.append(node("p","meaning-line",usage));
    for (const phrase of card.collocations || []) {
      const line=node("p","collocation");
      const word=node("span","",phrase.word);
      word.lang="yue-Hant";
      line.append(node("span","field","搭配"),word);
      if (phrase.meaning) line.append(node("span","",phrase.meaning));
      box.append(line);
      details.append(proofRow("搭配","「"+phrase.word+"」由 DeepSeek 补充，未核对到独立的词典义项。"));
    }
    const senses=node("div","definitions");
    const units=preview?[]:knownExamples(card,senses,query,details,pronunciation,readingUpdates,index);
    if (!preview && !units.length) {
      if (!a && glosses.size) box.append(node("p","meaning-line",glosses.keys().next().value));
      const unit=exampleUnit(box,card);
      unit.meaning=glosses.keys().next().value || usage;
      units.push(unit);
    } else if (units.length) {
      units.sort((x,y)=>compareMeanings(rankExampleUnit(x),rankExampleUnit(y)));
      const first=units[0],section=first.slot.parentElement;
      if (a) {
        details.append(proofRow("原释义",section));
        box.append(first.slot,first.controls);
      } else box.append(section);
      if (senses.childElementCount) details.append(proofRow("其他义项",senses));
    }
    const primary=units[0];
    if (primary && !primary.example) primary.slot.append(node("p","meta","正在查找例句…"));
    const refs=node("div","sources"),sourceRow=proofRow("来源",refs);
    if (!preview) details.append(proofRow("例句",exampleInfo));
    details.append(readingInfo,sourceRow);
    function updateReadings(r=readingFor(card)) {
      for (const update of readingUpdates) update(r);
      const links=new Map([...card.sources.values(),...card.aliasRefs.values()].map(pair=>[pair[1],pair]));
      if (card.senses.size>1) for (const [url,entries] of sourceSenses) {
        const label=Array.from(entries,([name,ids])=>name+" · 第 "+ids.join("、")+" 义").join("，");
        links.set(url,[label,url]);
      }
      if (card.fromIndex && !links.has(mandarinIndexUrl)) links.set(mandarinIndexUrl,["普通话反查索引",mandarinIndexUrl]);
      refs.replaceChildren(...Array.from(links.values(),external));
      sourceRow.hidden=!links.size;
    }
    updateReadings(pronunciation);
    box.append(more);
    return {box,updateReadings,card,units,more};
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
        if (blocks.length) {view.card.wikiReadings=view.card.groups.has("sample-sleep")?[...view.card.wikiReadings,...blocks]:blocks;view.updateReadings();}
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
    byId("privacy").hidden=true;
    byId("toggleTheme").parentElement.classList.add("no-service");
  }
  // Recordings are local-only. Follow-up questions and new translations
  // cannot be served by a replay, so do not offer those controls.
  const replay=local?.dataset?.replay==="true";
  const demoQueries=local && local.dataset.examples?new Set(local.dataset.examples.split(",").map(decodeURIComponent)):null;
  const modelSession = request => !!service && (!demoQueries || demoQueries.has(request?.context || request?.query));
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
    if (!next?.budget || serial < quotaStamp) return;
    quotaStamp = serial;
    quota = next;
    const {limitFen,remainingFen}=next.budget;
    const money=fen=>"¥"+(fen/100).toFixed(2);
    byId("quotaBalance").textContent=remainingFen===0 && !next.limited?"< ¥0.01":money(remainingFen);
    byId("quotaLimit").textContent=money(limitFen);
    byId("chatQuota").textContent=next.preview?"离线示例":next.limited?"今日限额已用完":"";
    byId("keyStatus").textContent=next.limited?"今日 AI 限额已用完，仍可查词和听读音。":"";
    byId("previewNote").hidden=!next.preview;
    if(next.preview) {
      byId("privacy").textContent=replay?"AI 结果来自之前的查询":"本地演示 · AI 使用离线样例";
      if (replay) {
        byId("previewNote").textContent="本地预览时，词典照常检索，AI 辨析只展示之前保存的结果，不会扣费。";
      }
    }
  }
  const apiErrors = {
    budget:"今日剩余限额不足，仍可查词和听读音。",
    rate:"请求太快了，请稍后再试。",
    denied:"这个页面暂时不能访问 AI 服务。",
    invalid:"内容过长或格式不合适，请简短一些。",
    duplicate:"这次请求已处理，请刷新额度。",
    unavailable:"AI 服务暂不可用，仍可使用基础词典。",
    provider:"DeepSeek 暂未返回可用结果，保留词典结果。",
    preview:replay?"这次查询没有匹配的 AI 示例，仅显示词典结果。":"这个词暂未配置离线样例。",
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
      if (!response.ok) throw Object.assign(Error(apiErrors[body.error] || apiErrors.unavailable),{code:body.error});
      if (!body.quota?.budget || (task!=="quota" && !body.result)) throw Error(apiErrors.unavailable);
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
    const rows=new Map(state.analysis.items.map(r=>[key(r.word),r]));
    for (const card of state.cards) {
      const row=rows.get(key(card.word));
      if (!row) continue;
      rows.delete(key(card.word));
      if (row.fit==="no") {card.rejected=true;continue;}
      if (usable(row)) applyDecision(card,row,state.sent.get(key(card.word)));
    }
    for (const row of rows.values()) {
      if (!usable(row)) continue;
      const card=candidate(new Map(),row.word);
      card.dictionaryEntries=state.hk.value?.byForm.get(key(row.word)) || [];
      setEvidence(card,state.reference);
      for (const e of card.dictionaryEntries) source(card,hkSource(e,row.word));
      applyDecision(card,row,null);
      if (card.reviewed) state.cards.push(card);
    }
    groupCollocations(state);
    state.hasReviewed=state.cards.some(c=>c.reviewed);
  }
  // Only normalise explanatory prose. Preserve Cantonese quotations and dictionary originals.
  function learnerNote(text) {
    if (typeof text!=="string" || !/\p{Script=Han}/u.test(text)) return "";
    const parts=text.split(/(「[^」]*」|『[^』]*』|“[^”]*”)/u);
    for (let i=0;i<parts.length;i+=2) {
      // A script conversion cannot translate Cantonese. Prefer the other field if
      // the model copied a Cantonese gloss instead of explaining the usage.
      if (/[嘅喺唔冇啲佢哋咗嗰嘢嚟咁畀]|呢(?:個|个|種|种|度|啲)/u.test(parts[i])) return "";
      parts[i]=transform(parts[i],data.ts);
    }
    return parts.join("");
  }
  function applyDecision(card,row,sent) {
    const meaning=learnerNote(row.meaning);
    row={...row,meaning,usage:learnerNote(row.usage) || meaning};
    const supplied=new Set(sent?.evidence.map(s=>s.id) || []);
    const ids=row.ids.filter(id=>supplied.has(id) &&
      (id.startsWith("d")?card.senses.has(id.slice(1)):card.groups.has(id.slice(1))));
    const modelOnly=!ids.length;
    // Missing or foreign IDs must not erase a dictionary sense already found.
    // An unverified suggestion is useful only when no supporting sense was available.
    if (modelOnly && (supplied.size || card.support?.ids.length)) return;
    if (modelOnly && !row.meaning && !row.usage) return;
    // A reviewed word is not proof for all its dictionary meanings.
    const selectedGroups=ids.filter(id=>id[0]==="g").map(id=>card.groups.get(id.slice(1)));
    for(const [id,s] of card.senses) {
      s.sameSpelling=!ids.includes("d"+id) && !selectedGroups.some(g=>confirmsSense(s.entry,s.idx,g));
    }
    for(const [id,g] of card.groups) if (!ids.includes("g"+id) &&
      ![...card.senses.values()].some(s=>!s.sameSpelling && confirmsSense(s.entry,s.idx,g))) card.groups.delete(id);
    const meanings=modelOnly?[row.meaning || row.usage || card.word]:[];
    const decision={...row,ids,meaningIds:modelOnly?["m0"]:[],byId:new Map(),primary:ids[0] || (modelOnly?"m0":undefined)};
    card.reviewed=true;
    const assessment=modelOnly?"模型建议，所选用法缺少已核对的词典义项。":"DeepSeek 结合所选语境和词典义项比较用法。";
    card.ai={spoken:row.spoken,written:row.written,proposed:!sent,modelOnly,usage:row.usage,assessment,meanings,
      meaning,collocationOf:row.collocationOf,narrow:row.scope==="narrow" || row.fit==="context",
      reading:!readingFor(card).main.size?row.jyutping:"",example:row.example,translation:learnerNote(row.translation),
      sourceText:sent?.example || ""};
    rankCandidate(card,decision);
    if (!card.ai.usage) card.ai.usage=row.usage;
    if (ids.length || modelOnly) {
      card.ai.spoken??=row.spoken;
      card.ai.written??=row.written;
    }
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
      if (unit.example.data.text!==draft.sourceText || (draft.example && draft.example!==draft.sourceText)) return false;
      originalTranslation(unit.example,draft.translation);
      return true;
    }
    if (draft.sourceText && draft.sourceText===draft.example) return false;
    if (!draft.example || !matchesForm(draft.example,unit.card.word) || !sentencePunctuation.test(draft.example)) return false;
    setSlotExample(unit,{text:draft.example,cn:draft.translation,provider:"ai",basis:"DeepSeek 自拟例句及译文"});
    return true;
  }
  function sampleMaterial(unit,sourceText="") {
    return {...unit.card.request,word:unit.card.word,meaning:trimText(unit.meaning ||
      (unit.sense && lines(unit.sense.def.yue)) || unit.card.ai?.usage,160),sourceText};
  }
  function comparisonTranslation(view) {
    const section=node("div",""), button=node("button","textbutton glass-action","请 AI 对照翻译"), reply=node("p","meta");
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
    if (replay || !modelSession(state.request)) {
      if (!unit.example) unit.slot.replaceChildren(node("p","meta","暂无可靠例句。"));
      return;
    }
    const sourceText=unit.example?.data.text || "";
    const button=node("button","textbutton glass-action",sourceText?"AI 补译":"AI 补例句");
    const message=node("span","meta");
    message.setAttribute("role","status");
    button.type="button";button.title="使用全站共享 AI 限额";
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
        finishLookup(state);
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
    if (replay || !modelSession(state.request) || state.signal.aborted) return;
    if (chatState?.ctl!==state.ctl) chatState={...state.request,ctl:state.ctl,history:[],usedExamples:new Set(),busy:false};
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
    const reply=await askModel("chat",{query:s.query,context:s.context,results:s.cards,history,question,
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
    const rowsByWord=new Map();
    async function search(unit) {
      const {card,senseAliases}=unit;
      let example;
      if (!senseAliases || senseAliases.length) {
        if (!rowsByWord.has(card.word)) {
          rowsByWord.set(card.word,sentenceRows(card.word,signal).catch(()=>[]));
        }
        const rows=await rowsByWord.get(card.word);
        if (signal.aborted) return;
        example=selectCorpus(rows,card,senseAliases) || await corpusBackup(card,senseAliases);
      }
      if (signal.aborted) return;
      if (example) setSlotExample(unit,example);
      else unit.slot.replaceChildren();
    }
    function find(unit) {
      if (!unit.example && !signal.aborted) return unit.sourceTask ||= search(unit);
    }
    return {find};
  }
    // A sourced spelling alias for the home mascot. Only this headword uses
  // the supplementary reading; it is not a translation or a ranking rule.
  const sleepForms=new Set(["训觉觉猪","瞓觉觉猪"]);
  function sleepGroup() {
    return {key:"sample-sleep",gloss:"睡觉（儿语）",aliases:["瞓覺覺豬","训觉觉猪"],
      by:{"瞓覺覺豬":[]},entryLabel:"维基词典 · 瞓覺覺豬",register:"儿语",url:"https://en.wiktionary.org/wiki/瞓覺覺豬#Chinese"};
  }
  function planTerms(state) {
    const sets={mandarin:new Map(),cantonese:new Map()};
    for (const s of state.plan?.senses || []) for (const kind of Object.keys(sets)) {
      for (const word of s[kind]) {
        if (state.signal.aborted || (kind==="mandarin" && key(word)===key(state.query))) continue;
        sets[kind].set(key(word),word);
      }
    }
    return {mandarin:[...sets.mandarin.values()],cantonese:[...sets.cantonese.values()]};
  }
  function extraLookups(state) {
    const {mandarin,cantonese}=planTerms(state);
    return {mandarin,groups:mandarin.flatMap(w=>lookup.get(key(w)) || []),
      words:[...cantonese,...(state.extra || [])]};
  }

  // Preserve the distinction between how we found a word and which senses
  // qualify. A second route must never unlock all senses of a homograph.
  function directRoutes(c) {
    const routes=new Set(c.relatedVia);
    if (c.support?.indexed.length) routes.add("普通话索引");
    if (c.isHeadword) routes.add("原词直查");
    for (const g of c.groups.values()) routes.add(g.net?"词网同义项":g.entryLabel || "地区词表");
    if (c.lookupNames.size && !c.support?.indexed.length) routes.add("普通话别名");
    return routes;
  }
  function expandedCards(state) {
    const {hk,reverse,reference}=state,dict=hk.value;
    const {mandarin,cantonese}=planTerms(state);
    const cards=new Map(state.cards.map(c=>[key(c.word),c]));
    for (const c of cards.values()) {
      c.routes=directRoutes(c);
      if (c.groups.has("sample-sleep")) {
        c.wikiReadings=[{form:c.word,label:"儿童用语",url:c.groups.get("sample-sleep").url,
          glosses:["睡觉"],readings:[{value:"fan3 gaau4 gaau1 zyu1",original:"fan3 gaau3-4 gaau3-1 zyu1"}]}];
      }
    }
    function include(card,route,kind,word) {
      const k=key(card.word);
      if (!cards.has(k)) {
        card.expanded=true;
        setEvidence(card,reference);
        cards.set(k,card);
      }
      const c=cards.get(k);
      (c.routes ||= new Set()).add(route);
      for (const sense of state.plan?.senses || []) {
        if (sense[kind].some(term=>key(term)===key(word))) (c.contexts ||= new Set()).add(sense.label);
      }
      return c;
    }
    // Regional tables can narrow a synonym search to a different English
    // gloss. Keep the independent local match alongside the regional one.
    if (state.groups.some(g=>!g.net && !g.entryLabel)) {
      for (const base of assemble(state.query,state.aligned,dict,reverse)) {
        const k=key(base.word),c=cards.get(k);
        if (!c) {
          base.routes=directRoutes(base);
          cards.set(k,base);
          continue;
        }
        for (const route of directRoutes(base)) c.routes.add(route);
        for (const [id,s] of base.senses) if (!s.sameSpelling && !c.senses.has(id)) addSense(c,s.entry,s.idx);
      }
    }
    for (const word of mandarin) {
      const found=assemble(word,lookup.get(key(word)) || [],dict,reverse);
      for (const card of found) {
        const c=include(card,"普通话反查「"+word+"」","mandarin",word);
        for (const via of card.relatedVia) c.routes.add(via);
      }
    }
    for (const word of new Set([...cantonese,...(state.extra || [])])) {
      const k=key(word),entries=dict?.byForm.get(k) || [];
      const existing=cards.get(k);
      const spelling=entries.flatMap(e=>e.variants).find(v=>key(v.w)===k)?.w || word;
      const route=entries.length?"粤语词头「"+spelling+"」":"模型提议「"+word+"」";
      const c=include(existing || candidate(new Map(),spelling),route,"cantonese",word);
      c.dictionaryEntries=entries;
      c.proposed=true;
      if (!existing) {
        for (const entry of entries) for (const idx of entry.defs.keys()) addSense(c,entry,idx);
        c.polysemous=c.senses.size>1;setEvidence(c,reference);
      }
    }
    return [...cards.values()];
  }
  function compareIntent(a,b) {
    return Number(!!b.reviewed)-Number(!!a.reviewed) || compareCards(a,b);
  }
  function reviewCards(state,all) {
    const valid=all.filter(c=>c.word.length<=48);
    const byWord=new Map(valid.map(c=>[key(c.word),c]));
    const selected=new Set();
    // Cover a different collocation for each meaning before spending the
    // remaining review slots on literal matches or additional suggestions.
    for (const s of state.plan?.senses || []) {
      const matches=s.cantonese.map(w=>byWord.get(key(w))).filter(Boolean);
      const pick=matches.find(c=>!selected.has(c) && c.word.length>1 && c.senses.size) ||
        matches.find(c=>!selected.has(c)) ||
        valid.find(c=>c.contexts?.has(s.label) && !selected.has(c));
      if (pick) selected.add(pick);
    }
    const direct=valid.filter(c=>!c.expanded);
    const both=valid.filter(c=>c.proposed && c.routes.size>1);
    const specific=valid.filter(c=>c.contexts?.size && c.proposed && c.senses.size && c.word.length>1);
    const ordered=[...selected,...direct.slice(0,3),...specific,...both,...valid.filter(c=>c.proposed),...valid];
    return [...new Set(ordered)].slice(0,8);
  }
  function groupCollocations(state) {
    // Attach an unverified longer phrase only to an independently accepted headword.
    // Never collapse whole senses of a polysemous query just because they share a prefix.
    if (state.context || state.plan?.senses.length>1) return;
    const heads=state.cards.filter(c=>c.reviewed && !c.ai.modelOnly)
      .sort((a,b)=>b.word.length-a.word.length);
    if (!heads.length) return;
    state.cards=state.cards.filter(card=>{
      const a=card.ai;
      if (!a?.modelOnly || key(card.word)===key(state.query)) return true;
      const name=key(card.word),base=a.collocationOf && key(a.collocationOf);
      if (!base && (!a.narrow || state.plan?.senses.length!==1)) return true;
      const parent=heads.find(c=>{
        const head=key(c.word);
        if (!head || name.length<=head.length) return false;
        return base ? head===base && name.includes(head) :
          [...head].length>=2 && name.startsWith(head);
      });
      if (!parent) return true;
      (parent.collocations ||= []).push({word:card.word,meaning:a.meaning || a.usage});
      return false;
    });
  }
  function selectCards(state,all) {
    const selected=[],rest=[];
    for (const card of all.sort(compareIntent)) {
      if (card.rejected || (!card.reviewed && (card.expanded || state.hasReviewed))) rest.push(card);
      else selected.push(card);
    }
    state.remaining=rest.filter(c=>!c.expanded && !c.rejected);
    state.excluded=rest.filter(c=>c.rejected).map(c=>c.word);
    state.cards=selected;
  }

  // Only information already visible in a lookup can enter the method page.
  // Never forward example text, chat, visitor IDs, quota or raw API responses.
  function traceFor(state) {
    const frequency=["","极少用","较少用","偶尔用","较常用","很常用"];
    const {mandarin,cantonese}=planTerms(state);
    const submitted=state.analysis?[...state.sent.values()]:[];
    const suggestions=state.analysis?.items || [];
    const withExamples=new Set([...submitted,...suggestions].filter(r=>r.example).map(r=>key(r.word)));
    for (const view of state.views || []) if (view.units[0]?.example) withExamples.add(key(view.card.word));
    return {query:state.root,context:state.context,senses:state.plan?.senses || [],mandarin,cantonese,
      reviewWords:submitted.map(row=>row.word),uncertain:suggestions.filter(row=>row.fit==="maybe").map(row=>row.word),
      withExamples:state.cards.filter(c=>withExamples.has(key(c.word))).map(c=>c.word),
      total:state.pool.length,analyzed:!!state.analysis,reviewed:submitted.length,excluded:state.excluded,
      cards:state.cards.map(c=>{
        const sources=[];
        for (const [id,s] of c.senses) if (!s.sameSpelling) sources.push("《粤典》"+id);
        for (const [id,g] of c.groups) sources.push(g.net?"词网 "+id:g.entryLabel || "维基词典地区词表");
        return {word:c.word,reading:[...readingFor(c).main.keys()].join(" / "),
          usage:c.ai?.usage || "",labels:[...c.contexts || []],paths:[...c.routes || []],
          sources:[...new Set(sources)],frequency:frequency[c.ai?.spoken] || "",
          verified:sources.length>0 && !c.ai?.modelOnly};
      })};
  }

    const plans=new Map();
  function updateContexts(state) {
    const el=byId("contexts"),root=key(state.root);
    const selected=state.context && key(state.context);
    const fromAI=plans.get(root)?.senses || [];
    const choices=new Map();
    if (fromAI.length>1) for (const s of fromAI) {
      if (key(s.label)!==root && choices.size<6) choices.set(key(s.label),s.label);
    }
    if (selected && !choices.has(selected)) choices.set(selected,state.context);
    el.hidden=!choices.size;
    const label=node("span","","按语境查");
    const current=document.activeElement?.closest("#contexts a")?.textContent;
    el.replaceChildren(label);
    if (!choices.size) return;
    for (const [k,word] of choices) {
      const link=withGlass(node("a","",word));
      const params=new URLSearchParams({q:state.root});
      if (k===selected) {
        link.setAttribute("aria-current","true");
        link.title="取消选择，查看全部用法";
      } else params.set("context",word);
      link.href="?"+params;
      link.dataset.word="";
      el.append(link);
      if (current===word) link.focus({preventScroll:true});
    }
  }
  const stage=byId("lookupStage"), detailLink=byId("lookupDetail");
  // Provisional cards can finish loading while expansion or review is still in flight.
  // Only publish the current lookup after its final visible cards have settled.
  function finishLookup(state) {
    if (state.signal.aborted || !state.resolved) return;
    if (state.deferred || state.loadingExamples) {
      if (detailLink.hidden) stage.textContent=state.deferred?"正在生成词卡…":"正在补充读音与例句…";
      return;
    }
    window.dispatchEvent(new CustomEvent("lookuptrace",{detail:traceFor(state)}));
    if (detailLink.hidden) {
      stage.textContent="检索完成";
      detailLink.hidden=false;
    }
  }
  async function regionFor(state) {
    const {query,signal}=state, k=key(query);
    let table=wikiCache.get(k);
    if (!table) {
      try {
        table=await withTimeout(signal,5000,async sig=>(await regionalTables([query],sig)).get(k));
        if (signal.aborted) return [];
        wikiCache.set(k,table);
        if (wikiCache.size>100) wikiCache.delete(wikiCache.keys().next().value);
      } catch {
        return [];
      }
    }
    return table?.mandarin || [];
  }
  async function fillExample(state,view,unit) {
    const card=view.card;
    const id=key(card.word)+"|"+(unit.sense?unit.sense.entry.id+"/"+unit.sense.idx:unit.meaning || "");
    if (state.samples.has(id)) {
      const old=state.samples.get(id);
      if (!unit.example || old.text===unit.example.data.text) setSlotExample(unit,old);
    }
    const first=unit===view.units[0];
    if (first && card.ai && unit.example) applyDraft(unit,card.ai);
    if (!unit.example) await state.sources.find(unit);
    if (state.signal.aborted || !view.box.isConnected) return;
    if (first && card.ai) applyDraft(unit,card.ai);
    if (unit.example) state.samples.set(id,unit.example.data);
    if (!state.busy || state.analysis) offerSample(unit,state,id);
    unit.id=id;
  }
  // Until review finishes, show only direct dictionary evidence and whole-word
  // pronunciations. Suggestions, definitions, examples and counts are provisional.
  function earlyHeads(cards) {
    const heads=[];
    for (const card of cards) {
      if (card.expanded) continue;
      const indexed=card.support?.indexed.some(id=>{
        const sense=card.senses.get(id.slice(1));
        return sense && !sense.sameSpelling && sense.entry.defs.length===1;
      });
      if (!card.support?.ids.length && !card.redirects?.size && !indexed &&
          !(card.isHeadword && !card.polysemous)) continue;
      const reading=readingFor(card);
      const main=new Map([...reading.main].filter(([,proofs])=>
        proofs.some(p=>p.kind==="words" || (p.kind==="net" && p.scoped))));
      if (!main.size) continue;
      heads.push({card,preview:{...reading,main}});
      if (heads.length===2) break;
    }
    return heads;
  }
  function renderView(state,view) {
    const {card}=view;
    card.request=state.request;
    Object.assign(view,termCard(card,state.query,state.reverse,view.preview));
    view.wrap.append(view.box);
    if (view.preview) return;
    view.firstExample=fillExample(state,view,view.units[0]);
    view.more.addEventListener("toggle",()=>{
      if (!view.more.open || state.signal.aborted || view.loaded) return;
      view.loaded=true;
      for (const unit of view.units.slice(1)) fillExample(state,view,unit).catch(()=>{unit.slot.replaceChildren();});
    });
    return view.firstExample;
  }
  // Do not interrupt an active sound, a pinned popover, or a user-requested translation.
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
    const {cards,signal}=state;
    const open=new Set((state.views || []).filter(v=>v.more?.open).map(v=>key(v.card.word)));
    const focused=document.activeElement?.closest(".result-card");
    const focusKey=focused?.dataset.word;
    const focusTopic=focused && document.activeElement.closest("summary")?"summary":".play";
    const initial=state.visible || 4;
    const current=state.busy?earlyHeads(cards):cards.slice(0,initial).map(card=>({card}));
    // A second dictionary pass need not repaint the same playable heads.
    if (state.busy && state.views?.length===current.length && current.every(({card,preview},i)=>
      state.views[i].card.word===card.word &&
      [...state.views[i].preview.main.keys()].join("|")===[...preview.main.keys()].join("|"))) return;
    heading.replaceChildren(node("h2","",state.root));
    if (!state.busy && cards.length) heading.append(node("span","count",cards.length+" 个说法"));
    content.replaceChildren();
    state.views=current.map(({card,preview},i)=>{
      const wrap=node("div","result-card"+(i===0?" primary":""));
      wrap.dataset.word=key(card.word);
      content.append(wrap);
      return {card,wrap,preview,query:state.query};
    });
    const views=state.views, examples=views.map(view=>renderView(state,view));
    for(const v of views) {
      if(open.has(v.wrap.dataset.word)) v.more.open=true;
      if(v.wrap.dataset.word===focusKey) v.wrap.querySelector(focusTopic)?.focus({preventScroll:true});
    }
    const more=byId("folded");
    more.replaceChildren();
    if (state.busy) {
      updateChat(state);
      return;
    }
    if (cards.length>current.length || state.remaining.length) {
      const moreButton=node("button","textbutton glass-action",cards.length>current.length?
        "更多说法（"+(cards.length-current.length)+"）":"查看其他词典匹配（"+state.remaining.length+"）");
      moreButton.type="button";
      moreButton.onclick=()=>{
        if (cards.length<=current.length) {
          state.showOther=true;
          cards.push(...state.remaining);state.remaining=[];
        }
        state.visible=initial+4;
        draw(state);
        const first=state.views[initial]?.box;
        if(first) {first.tabIndex=-1;first.focus({preventScroll:true});}
      };
      more.append(moreButton);
    }
    state.loadingExamples=!!views.length;
    if (!cards.length) {
      content.append(node("p","compare",state.loadingRegions?"正在核对说法…":
        "没有找到符合这个语境的说法，可以换个短语再试。"));
    } else {
      Promise.allSettled([supplementReadings(views,signal),...examples]).then(()=>{
        if (signal.aborted || state.views!==views) return;
        state.loadingExamples=false;
        finishLookup(state);
        updateChat(state);
      });
    }
    finishLookup(state);
    updateChat(state);
  }
  function assembleResults(state) {
    if (!state.loadingRegions && !state.analysis) stage.textContent="正在合并去重…";
    const {query,groups,hk,reverse}=state;
    state.reference=queryEvidence(query,groups,hk.value,reverse);
    state.cards=assemble(query,groups,hk.value,reverse,state.reference);
    const all=expandedCards(state);
    for (const c of all) rankCandidate(c);
    all.sort(compareIntent);
    state.pool=all;
    state.cards=all.slice();
    AIchoices(state);
    selectCards(state,state.cards);
    if (state.showOther) {state.cards.push(...state.remaining);state.remaining=[];}
    const partial=hk.mode==="partial" || hk.mode==="error";
    progress.textContent=partial?"部分词库暂未载入，结果可能不完整。":"";
    if (!state.loadingRegions && !state.busy) stage.textContent="正在生成词卡…";
    draw(state);
  }
  async function hydrate(state) {
    const {groups,words,mandarin}=extraLookups(state);
    const snapshot=await loadDictionary(state.query,[...state.groups,...groups],state.reverse,state.signal,words,mandarin);
    if (!state.signal.aborted) state.hk=snapshot;
  }
  function modelFailure(state,error) {
    if (state.signal.aborted) return;
    state.busy=false;
    const note=error.message || "用法辨析暂不可用。";
    const offline=error.code==="preview";
    byId("aiNotice").textContent=offline?(replay?note:""):"保留词典结果。"+note;
    byId("enhance").hidden=offline || error.code==="budget";
    byId("enhance").disabled=false;
    byId("enhanceLabel").textContent="重新辨析";
  }
  async function expand(state) {
    const {request,root,context,signal}=state;
    stage.textContent="正在进行双语扩展…";
    try {
      const prior=context && plans.get(key(root))?.senses.find(s=>key(s.label)===key(context));
      const plan=prior?{senses:[prior]}:await askModel("expand",request,signal);
      if(signal.aborted) return null;
      if (!context) {
        if (plans.size>=48) plans.delete(plans.keys().next().value);
        plans.set(key(root),plan);
        updateContexts(state);
      }
      return plan;
    } catch(error) {
      if (!signal.aborted) state.expansionFailure=error;
      return null;
    } finally {
      if (!signal.aborted) stage.textContent="正在进行多源检索…";
    }
  }
  async function review(state) {
    const {signal}=state;
    stage.textContent="正在进行语境辨析…";
    const rows=reviewCards(state,state.pool).map(card=>{
      const row=evidenceRow({card,query:state.query},true);
      if (card.contexts?.size) row.contexts=[...card.contexts];
      return row;
    });
    state.sent=new Map(rows.map(row=>[key(row.word),row]));
    const result=await askModel("analyze",{...state.request,candidates:rows},signal);
    if (signal.aborted) return;
    state.extra=result.items.filter(r=>!state.sent.has(key(r.word)) && usable(r)).map(r=>r.word);
    if (state.extra.length) await hydrate(state);
    if (signal.aborted) return;
    state.analysis=result;
  }
  // Only an explicit search may start a paid task. A shared URL, navigation or
  // refresh is dictionary-only, with an optional one-click analysis button.
  let active=null;
  byId("enhance").addEventListener("click",()=>{
    if (active && !active.busy) run(active.root,{context:active.context,interactive:true});
  });
  async function search(raw,{context="",interactive=false}={}) {
    const root=raw.normalize("NFKC").trim();
    context=context.normalize("NFKC").trim();
    if (active && !active.signal.aborted && active.root===root && active.context===context &&
      (active.busy || active.loadingRegions && !interactive)) return;
    currentSearch?.abort();stopAudio();closeTip();resetChat();
    currentSearch=new AbortController();
    const ctl=currentSearch,signal=ctl.signal,query=context || root;
    const request=context?{query:root,context}:{query:root};
    const available=modelSession(request),busy=available && interactive;
    const state=active={root,query,context,request,signal,ctl,
      busy,edits:0,loadingRegions:true,sources:sourceExamplesForSearch(signal),samples:new Map()};
    byId("homeEntry").hidden=!!root;
    byId("results").hidden=!root;
    byId("enhance").hidden=!available||busy;
    byId("enhance").disabled=false;
    byId("enhanceLabel").textContent="用 AI 辨析";
    byId("aiNotice").textContent="";
    detailLink.hidden=true;
    for (const el of [heading,content,progress,stage,byId("folded"),byId("contexts")]) el.replaceChildren();
    byId("contexts").hidden=true;
    window.dispatchEvent(new CustomEvent("lookuptrace",{detail:null}));
    if (!root) {active=null;return;}
    if ([root,context].some(s=>s.length>48 || /[|{}\[\]<>\u0000-\u001f]/.test(s))) {
      byId("results").hidden=true;
      progress.textContent="请输入 48 个字符以内的词语或短语。";
      active=null;return;
    }
    heading.append(node("h2","",root));
    stage.textContent=busy?"正在载入词典…":"正在进行多源检索…";
    if (service && !quota && !byId("refreshQuota").disabled) refreshQuota();
    readData("entry-index").catch(()=>{});
    try {await ensureCore();}
    catch {
      if (signal.aborted) return;
      stage.textContent="检索失败";
      progress.textContent="词库暂不可用，请检查连接后重新搜索。";
      state.loadingRegions=false;state.busy=false;
      return;
    }
    if (signal.aborted) return;
    // Expansion and the original dictionary query run concurrently.
    const job=busy?expand(state):null;
    updateContexts(state);
    const name=key(query);
    state.aligned=lookup.get(name) || [];
    state.groups=[...state.aligned];
    if (sleepForms.has(name)) state.groups.push(sleepGroup());
    const regionJob=regionFor(state);
    const index=await getMandarin();
    if (signal.aborted) return;
    state.reverse=index.value;
    await hydrate(state);
    if (signal.aborted) return;
    assembleResults(state);
    const [regions,plan]=await Promise.all([regionJob,job]);
    if (signal.aborted) return;
    state.loadingRegions=false;
    if (regions.length || plan) {
      state.groups=[...regions,...state.groups];
      state.plan=plan;
      await hydrate(state);
      if (signal.aborted) return;
      assembleResults(state);
    }
    if (busy) {
      try {
        if (state.expansionFailure) throw state.expansionFailure;
        await review(state);
        state.busy=false;
      } catch(error) {modelFailure(state,error);}
      if (!signal.aborted) assembleResults(state);
    } else if (!state.cards.length) draw(state);
    state.resolved=true;
    finishLookup(state);
  }
  function run(query,options) {
    const job=search(query,options),state=active;
    job.catch(err=>{
      if (err.name==="AbortError" || state!==active || !state) return;
      stage.textContent="检索失败";
      progress.textContent="部分资料未能读取，请重新查词。";
      state.loadingRegions=state.busy=false;
    });
  }
  window.addEventListener("panechange",()=>{stopAudio();closeTip();});
  window.addEventListener("pagehide",()=>{stopAudio();currentSearch?.abort();});
  window.addEventListener("pageshow",e=>{
    if (e.persisted && active?.signal.aborted) run(active.root,{context:active.context});
  });
  window.onLookupReady(run);

})().catch(() => {
  document.getElementById("progress").textContent = "基础词库未能载入。请检查网络后刷新页面。";
});
