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
