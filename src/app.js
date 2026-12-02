(async () => {
  "use strict";
  const searchButton = document.querySelector("#searchForm button[type=submit]");
  searchButton.disabled = true;
  const startup = document.getElementById("progress");
  startup.textContent = "正在载入词库…";
  const data = await readData("core");
  startup.textContent = "";
  searchButton.disabled = false;
  const input = document.getElementById("query");
  const heading = document.getElementById("heading");
  const content = document.getElementById("content");
  const status = document.getElementById("status");
  const progress = document.getElementById("progress");
  const searchInfo = document.getElementById("searchInfo");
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
  const marks={words:"典",net:"網",wiki:"W",corpus:"❝",help:"?"};
  let activeTip=null, tipSequence=0;
  function closeTip() {
    if (!activeTip) return;
    activeTip.panel.hidden=true;
    activeTip.button.setAttribute("aria-expanded","false");
    activeTip=null;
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
  const settings=document.getElementById("aiSettings");
  function dismissSettings(e) {
    if (settings.open && !settings.contains(e.target)) settings.open=false;
  }
  window.addEventListener("pointerdown",dismissSettings,true);
  window.addEventListener("focusin",dismissSettings);
  settings.addEventListener("keydown",e=>{
    if (e.key==="Escape" && settings.open) {
      settings.open=false;document.getElementById("aiSummary").focus();e.preventDefault();
    }
  });
  searchInfo.append(infoTip("help","检索信息",status,document.getElementById("trace")));
  function searchStatus(detail,visible="") {
    status.textContent=detail;progress.textContent=visible;
  }
  function frequencyMeters(ai) {
    const meters=node("div","meters");
    for (const [label,score] of [["口语",ai?.spoken],["书面",ai?.written]]) {
      const row=node("div","meter"),bars=node("span","segments");
      row.setAttribute("role","img");
      row.setAttribute("aria-label",label+"常用程度"+(score?" "+score+"/5，模型估计":"暂无评分"));
      for (let n=1;n<=5;n++) bars.append(node("i",n<=score?"segment filled":"segment"));
      row.append(node("span","",label+"常用度"),bars,node("span","meter-value",score?score+"/5":"—"));
      meters.append(row);
    }
    return meters;
  }
  function key(s) {
    return transform(s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," "), data.ts)
      .replace(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu, "");
  }
  function transform(s, table) { return Array.from(s, c => Object.hasOwn(table,c) ? table[c] : c).join(""); }
  function addAlias(index, alias, entry) {
    const name = key(alias);
    if (!name) return;
    if (!index.has(name)) index.set(name, []);
    if (!index.get(name).includes(entry)) index.get(name).push(entry);
  }

  /*__SPEECH__*/
  const ambiguousTraditional=new Set(data.ambiguousSt);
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
    " 个条目。首次联网读取该版本，以后可复用浏览器缓存。离线可查同版完整词典和普通话索引。香港粤语词网与普通话词网按义项编号对齐；维基词典和 Tatoeba 按搜索词在线查询。";
  document.getElementById("licenses").textContent = data.hkNotice + "\n\nChinese Open Wordnet\n" + data.cowLicense + "\n\nPrinceton WordNet 3.0\n" +
    data.princetonLicense + "\n\nOpenCC\n" + data.ccLicense;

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
    if (Object.keys(records).length !== data.hkCount) throw Error("Incomplete edition");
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
  const getDictionary=editionIndex(async()=>indexEntries(await unpackScript("hk-snapshot")));
  const getMandarin=editionIndex(()=>indexMandarin(data.hkMandarin));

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
      source(card,["维基词典地区词表",g.url]);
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
    else if (direct.length) basis="维基词典地区词表直接对应这个义项";
    else if (matched.length) basis="《粤典》义项与搜索词的词典释义吻合";
    else if (indexed.length) basis="《粤典》普通话反查索引命中，具体义项待核实";
    card.support={level,basis,ids,indexed};
    if (matched.length) {card.headwordOnly=false;card.indexOnly=false;}
  }
  /*__RANKING__*/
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
  /*__EXAMPLES__*/
  function matchesForm(text,form) {
    const s=key(text), target=key(form);
    if (/^[a-z0-9 -]+$/.test(target)) return (" "+s+" ").includes(" "+target+" ") ||
      new RegExp("(?<![a-z0-9])"+target+"(?![a-z0-9])").test(s);
    return s.includes(target);
  }
  function addDictionarySense(card,s,container,seen,query,details,pronunciation,readingUpdates) {
    const {entry,def,idx}=s, pair=hkSource(entry,card.word);
    const section=node("section","sense");
    if (s.sameSpelling) section.append(node("p","meta","《粤典》同形词的义项"));
    const label=[...entry.poses,...entry.labels].join(" · ");
    const primary=node("p","");primary.append(node("span","field",label?label+"　":"释义　"),lines(def.yue));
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
    try {rows=await corpusSnapshot;} catch {return null;}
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
    for (const g of card.groups.values()) if (!g.net) regional.set(g.url,["维基词典地区词表",g.url]);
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
    const qualifier=card.ai?.contextual?"限特定语境":card.ai?.pending?"词义待核实":card.ai?.modelOnly?"模型建议":"";
    if (qualifier) line.append(node("span","meta",qualifier));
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
    details.append(node("p","meta","匹配分按本次查到的词义证据估算。启用 DeepSeek 时，达到 "+exampleThreshold+" 分的义项会自动补例句和译文。"));
    details.append(readingInfo,node("p","meta","常用程度由 DeepSeek 估计。口语包括对话和口语化聊天，书面指文章、公告等正式文字。1 至 5 分表示在相应场景的常见程度。灰格和 — 表示暂无评分。"));
    if (!card.ai?.spoken || !card.ai?.written) {
      const reason=card.ai?.scoreReason || (modelSession()?"本次尚未取得这个词的模型评分。":"当前为仅查词典模式，口语和书面评分需启用 DeepSeek。");
      details.append(node("p","meta",reason));
    }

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
      const label=g.net?"词网义项":"地区词表义项";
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
    // Read even when another dictionary supplied a pronunciation. Reuse the pages
    // already fetched during the regional lookup and keep each spelling's own revision.
    for (let i=0;i<views.length && !signal.aborted;i+=20) {
      const batch=views.slice(i,i+20);
      const titles=new Set(batch.flatMap(({card})=>[card.word,traditionalForReading(card.word)]));
      let pages;
      try {pages=await withTimeout(signal,6000,sig=>revisions([...titles],sig));}
      catch {pages=new Map(revisionCache);}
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
        } catch { /* Keep the direct matches from this batch. */ }
      }
      if (signal.aborted) return;
      for (const [view,names] of targets) {
        const matches=new Set([...names].map(name=>pages.get(name)).filter(p=>p && sameReadingSpelling(view.card.word,p.title)));
        const blocks=[...matches].flatMap(wikiReadingBlocks);
        if (blocks.length) {view.card.wikiReadings=blocks;view.updateReadings();}
      }
    }
  }
  const corpusCache=new Map();
  async function withTimeout(parent,ms,fn) {
    const ctl=new AbortController(), abort=()=>ctl.abort();
    if (parent.aborted) ctl.abort();
    parent.addEventListener("abort",abort,{once:true});
    const timer=setTimeout(abort,ms);
    try {return await fn(ctl.signal);}
    finally {clearTimeout(timer);parent.removeEventListener("abort",abort);}
  }
  async function sentenceRows(word,signal) {
    if (corpusCache.has(word)) return corpusCache.get(word);
    const q=new URLSearchParams({lang:"yue",q:word,sort:"relevance",limit:"30","showtrans:lang":"cmn",
      "showtrans:is_direct":"yes",is_orphan:"no",is_unapproved:"no"});
    const rows=await withTimeout(signal,15000,async sig=>{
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
  /*__CHAT__*/
  /*__MODEL__*/
  function exampleNotice(label,detail) {
    const line=node("div","inline-controls");
    line.append(node("span","meta",label),infoTip("help","例句说明",node("p","",detail)));
    return line;
  }
  function draw(query,cards,foldedCount=0,index) {
    if (playing && content.contains(playing.button)) stopAudio();
    if (activeTip && content.contains(activeTip.wrap)) closeTip();
    const regional=cards.filter(c=>c.regionalReference).length;
    const counts=[];
    if (!regional || cards.length>regional) counts.push((cards.length-regional)+" 个说法");
    if (regional) counts.push(regional+" 个地区用词");
    const count=counts.join(" · ");
    heading.replaceChildren(node("h2","",query),node("span","count",count));
    content.replaceChildren();
    const views=[];
    for (const card of cards) {
      const view=termCard(card,query,index);content.append(view.box);
      views.push(view);
    }
    if (!cards.length) content.append(node("p","compare",foldedCount?"本次找到的候选都在下方的折叠区。":"现有来源里没有找到可核对的对应说法。"));
    return views;
  }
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
      else if (modelSession()) unit.slot.replaceChildren();
      else unit.slot.replaceChildren(exampleNotice("例句暂缺","暂缺适用于这个义项的原句。启用 DeepSeek 可补写例句。"));
    }
    function find(unit) {
      if (!unit.example && !signal.aborted) return unit.sourceTask ||= search(unit);
    }
    return {find,stats};
  }
  function modeText(label,mode) {
    return label+"（"+({online:"在线发布版",snapshot:"站点所载官方数据版",error:"未能读取"}[mode])+"）";
  }
  let inFlightSearch=null;
  function run(raw,refresh=false) {
    const normalized=key(raw);
    const session=modelSession();
    if (!refresh && inFlightSearch?.query===normalized && inFlightSearch.session===session) return inFlightSearch.promise;
    const task={query:normalized,session};inFlightSearch=task;
    task.promise=performSearch(raw,refresh).finally(()=>{if (inFlightSearch===task) inFlightSearch=null;});
    return task.promise;
  }
  async function performSearch(raw,refresh) {
    currentSearch?.abort();stopAudio();closeTip();
    if (refresh) revisionCache.clear();
    const ctl=new AbortController();currentSearch=ctl;resetChat();byId("trace").replaceChildren();byId("folded").replaceChildren();
    const query=raw.normalize("NFKC").trim();input.value=query;
    const homeEntry=byId("homeEntry");
    if (query && !homeEntry.hidden && byId("homeAudio").paused===false) byId("homeAudio").pause();
    homeEntry.hidden=Boolean(query);
    heading.replaceChildren();content.replaceChildren();searchInfo.hidden=true;searchStatus("");
    if (!query) {const msg="请输入一个普通话词语。";searchStatus(msg,msg);input.focus();return;}
    if (query.length>48 || /[|{}\[\]<>\u0000-\u001f]/.test(query)) {const msg="请输入 48 个字符以内的词语或短语。";searchStatus(msg,msg);return;}
    heading.append(node("h2","",query));searchInfo.hidden=false;
    searchStatus("正在读取《粤典》发布词库、普通话索引和维基词典地区表…","正在查词…");
    const k=key(query), aligned=lookup.get(k) || [];
    const getRegions=async ()=>{
      if (!refresh && wikiCache.has(k)) return {groups:wikiCache.get(k).mandarin,mode:"本次会话缓存"};
      try {
        const table=await withTimeout(ctl.signal,12000,async sig=>(await regionalTables([query],sig)).get(k));
        const groups=table.mandarin;
        if (!ctl.signal.aborted) wikiCache.set(k,table);
        return {groups,mode:groups.length?"在线":"在线，未收对应表"};
      } catch {return {groups:[],mode:"暂未连通"};}
    };
    const expansion=modelSession()?expandWithModel(query,ctl.signal).then(plan=>({plan}),error=>({error})):null;
    const [hk,cmn,wiki]=await Promise.all([getDictionary(refresh),getMandarin(refresh),getRegions()]);
    if (ctl.signal.aborted) return;
    const groups=[...wiki.groups,...aligned];
    const reference=queryEvidence(query,groups,hk.value,cmn.value);
    const original=assemble(query,groups,hk.value,cmn.value,reference);
    for (const card of original) rankCandidate(card);
    original.sort(compareCards);
    const base=[modeText("粤典",hk.mode),modeText("普通话索引",cmn.mode),"维基地区表（"+wiki.mode+"）"];
    if (aligned.length) base.push("香港粤语词网（发布版）");
    let session,modelError;
    if (expansion) {
      draw(query,original,0,cmn.value);
      searchStatus("正在用 DeepSeek 扩词并核对词典义项…","正在整理说法…");
      const e=await expansion;
      if (ctl.signal.aborted) return;
      if (e.error) modelError=e.error;
      if (!unavailableModel(e.error)) {
        try {
          session=await gatherCandidates(query,original,e.plan || [],hk.value,cmn.value,ctl.signal,reference);
          if (ctl.signal.aborted) return;
          await reviewOnce(session,ctl.signal,message=>searchStatus("DeepSeek 正在对照词典义项和先前提出的说法。",message));
        } catch (err) {modelError=err;}
      }
    }
    if (ctl.signal.aborted) return;
    const result=session?reviewedCards(session):{main:original,folded:[]};
    if (session) showTrace(session);
    const views=draw(query,result.main,result.folded.length,cmn.value);
    showFolded(result.folded);
    enableChat(query,views,ctl,result.folded);
    const labels=[...base];
    if (modelError) labels.push("DeepSeek 本次未完成 · "+modelError.message);
    else if (session) labels.push("DeepSeek 扩词与核义");
    const readings=supplementReadings(views,ctl.signal);
    const notice=modelError?"DeepSeek 本次未完成，可在检索信息中查看原因。":"";
    await completeLearningExamples(query,views.flatMap(v=>v.units),ctl.signal,modelError,
      (extra,message)=>searchStatus([...labels,...extra].join(" · "),message || notice),
      ()=>enableChat(query,views,ctl,result.folded));
    await readings;
    if (ctl.signal.aborted) return;
    enableChat(query,views,ctl,result.folded);
  }
  document.getElementById("searchForm").addEventListener("submit",e=>{e.preventDefault();run(input.value);});
  byId("homeSearch").addEventListener("click",event=>{
    if (event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    input.value=new URL(event.currentTarget.href).searchParams.get("q");
    input.focus();run(input.value);
  });
  input.addEventListener("input",()=>{
    if (!input.value.trim() && byId("homeEntry").hidden) {
      run("");
      searchStatus("");
    }
  });
  window.addEventListener("online",()=>{ if (input.value && !modelSession()) run(input.value,true); });
  window.addEventListener("pagehide",()=>{stopAudio();currentSearch?.abort();});
  const initialQuery=new URLSearchParams(location.search).get("q");
  if (initialQuery) run(initialQuery);
})().catch(() => {
  document.getElementById("progress").textContent = "基础词库未能载入。请检查网络后刷新页面。";
});
