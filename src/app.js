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

  /*__SPEECH__*/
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
  /*__LEXICON__*/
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
  /*__EXAMPLES__*/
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
  /*__CHAT__*/
  /*__MODEL__*/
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
  /*__INTENT__*/
  /*__SEARCH__*/
})().catch(() => {
  document.getElementById("progress").textContent = "基础词库未能载入。请检查网络后刷新页面。";
});
