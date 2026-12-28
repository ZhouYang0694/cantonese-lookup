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
