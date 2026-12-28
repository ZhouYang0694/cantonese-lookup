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
  function workflow(state) {
    const steps=byId("steps");
    steps.replaceChildren();
    const nodes={};
    for (const [id,label] of [["expand","双语扩展"],["dict","词典与词网"],["wiki","地区对照"],["match","核对词义"],["ai","用法辨析"],["learn","读音与例句"]]) {
      const li=node("li","");
      li.append(node("span","",label),node("small","","等待中"));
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
    const count=opened.filter(v=>v.units[0]?.example).length;
    const reads=opened.filter(v=>readingFor(v.card).main.size).length;
    const busy=opened.some(v=>!v.finished);
    const partial=opened.some(v=>v.partial);
    state.report("learn",busy?"pending":partial?"partial":"done",
      reads+" 张词卡有粤拼 · "+count+" 张有例句"+(busy?" · 补充中":partial?" · 部分在线来源未连通":""));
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
  function renderView(state,view) {
    const {card}=view;
    card.request=state.request;
    card.assessing=state.busy && !state.analysis;
    Object.assign(view,termCard(card,state.query,state.reverse));
    view.wrap.append(view.box);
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
    const current=cards.slice(0,initial);
    const count=cards.length?cards.length+" 个说法":"";
    heading.replaceChildren(node("h2","",state.root),node("span","count",count));
    content.replaceChildren();
    state.views=current.map((card,i)=>{
      const wrap=node("div","result-card"+(i===0?" primary":""));
      wrap.dataset.word=key(card.word);
      content.append(wrap);
      return {card,wrap,query:state.query};
    });
    const views=state.views, examples=views.map(view=>renderView(state,view));
    for(const v of views) {
      if(open.has(v.wrap.dataset.word)) v.more.open=true;
      if(v.wrap.dataset.word===focusKey) v.wrap.querySelector(focusTopic)?.focus({preventScroll:true});
    }
    const more=byId("folded");
    more.replaceChildren();
    if (cards.length>current.length || state.remaining.length) {
      const moreButton=node("button","textbutton glass-action",cards.length>current.length?
        "更多说法（"+(cards.length-current.length)+"）":"查看其他词典匹配（"+state.remaining.length+"）");
      moreButton.type="button";
      moreButton.onclick=()=>{
        if (cards.length<=current.length) {
          state.showOther=true;
          cards.push(...state.remaining);state.remaining=[];
          window.dispatchEvent(new CustomEvent("lookuptrace",{detail:traceFor(state)}));
        }
        state.visible=initial+4;
        draw(state);
        const first=state.views[initial]?.box;
        if(first) {first.tabIndex=-1;first.focus({preventScroll:true});}
      };
      more.append(moreButton);
    }
    if (!cards.length) {
      content.append(node("p","compare",state.busy || state.loadingRegions?"正在核对说法…":
        "没有找到符合这个语境的说法，可以换个短语再试。"));
      state.report("learn","idle","暂无词条");
    } else {
      reportExamples(state);
      Promise.all([supplementReadings(views,signal),...examples]).then(([ok])=>{
        for (const view of views) view.partial=!ok||state.sources.stats.failed>0;
      }).catch(()=>{for (const v of views) v.partial=true;}).finally(()=>{
        if (signal.aborted || state.views!==views) return;
        for (const v of views) v.finished=true;
        reportExamples(state);
        updateChat(state);
      });
    }
    updateChat(state);
  }
  function assembleResults(state) {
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
    state.report("match","done",state.cards.length+" 个说法"+
      (state.excluded.length?" · 已排除「"+state.excluded.join("、")+"」":""));
    const partial=hk.mode==="partial" || hk.mode==="error";
    progress.textContent=partial?"部分词库暂未载入，结果可能不完整。":"";
    state.report("dict",partial?"partial":"done","《粤典》"+Object.keys(hk.value?.records || {}).length+
      " 条供核对 · 词网 "+state.aligned.length+" 个义项");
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
    state.report("ai","partial",note);
    const offline=error.code==="preview";
    byId("aiNotice").textContent=offline?(replay?note:""):"保留词典结果。"+note;
    byId("enhance").hidden=offline || error.code==="budget";
    byId("enhance").disabled=false;
    byId("enhanceLabel").textContent="重新辨析";
  }
  async function expand(state) {
    const {request,root,context,signal}=state;
    state.report("expand","pending","正在比较普通话和粤语说法");
    try {
      const prior=context && plans.get(key(root))?.senses.find(s=>key(s.label)===key(context));
      const plan=prior?{senses:[prior]}:await askModel("expand",request,signal);
      if(signal.aborted) return null;
      if (!context) {
        if (plans.size>=48) plans.delete(plans.keys().next().value);
        plans.set(key(root),plan);
        updateContexts(state);
      }
      const terms=plan.senses.map(s=>[s.label,s.mandarin.join("、") || "—",s.cantonese.join("、") || "—"].join(" · "));
      byId("trace").replaceChildren(node("p","meta","语境 · 普通话反查 · 粤语词头"),...terms.map(t=>node("p","",t)));
      state.report("expand","done",plan.senses.length+" 个语境"+(prior?" · 复用已选语境":""));
      return plan;
    } catch(error) {
      if(!signal.aborted) {
        state.report("expand","partial",error.message);
        state.expansionFailure=error;
      }
      return null;
    }
  }
  async function review(state) {
    const {signal}=state;
    state.report("ai","pending","正在核对词义与常用程度");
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
    state.report("ai","done","已对照 "+rows.length+" 个候选"+(state.extra.length?" · 补查「"+state.extra.join("、")+"」":""));
    if (result.explanation) byId("trace").append(node("p","meta",result.explanation));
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
    for (const el of [heading,content,progress,status,byId("trace"),byId("folded"),byId("contexts")]) el.replaceChildren();
    byId("contexts").hidden=true;
    window.dispatchEvent(new CustomEvent("lookuptrace",{detail:null}));
    if (!root) {active=null;return;}
    if ([root,context].some(s=>s.length>48 || /[|{}\[\]<>\u0000-\u001f]/.test(s))) {
      byId("results").hidden=true;
      progress.textContent="请输入 48 个字符以内的词语或短语。";
      active=null;return;
    }
    heading.append(node("h2","",root));
    state.report=workflow(state);
    state.report("dict","pending","正在读取相关词条");
    state.report("ai",busy?"idle":"done",busy?"等待候选":"当前为词典模式");
    if (!busy) state.report("expand","done",demoQueries && !available?"这个词暂无离线模型示例，使用词典结果":"仅查本地词库和公开词表");
    if (service && !quota && !byId("refreshQuota").disabled) refreshQuota();
    readData("entry-index").catch(()=>{});
    const core=ensureCore();
    // Start expansion and base retrieval together. Never put the dictionary behind AI.
    const job=busy?core.then(()=>!signal.aborted && expand(state),()=>null):null;
    try {await core;}
    catch {
      if (signal.aborted) return;
      state.report("dict","partial","词典索引未能载入");
      progress.textContent="词库暂不可用，请检查连接后重新搜索。";
      state.loadingRegions=false;state.busy=false;
      return;
    }
    if (signal.aborted) return;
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
    if (!signal.aborted) window.dispatchEvent(new CustomEvent("lookuptrace",{detail:traceFor(state)}));
  }
  function run(query,options) {
    const job=search(query,options),state=active;
    job.catch(err=>{
      if (err.name==="AbortError" || state!==active || !state) return;
      progress.textContent="部分资料未能读取，请重新查词。";
      state.loadingRegions=state.busy=false;
    });
  }
  window.addEventListener("panechange",()=>{stopAudio();closeTip();});
  window.addEventListener("pagehide",()=>{stopAudio();currentSearch?.abort();});
  window.addEventListener("pageshow",e=>{
    if (e.persisted && currentSearch?.signal.aborted) run(input.value,{context:new URL(location.href).searchParams.get("context") || ""});
  });
  window.onLookupReady(run);
