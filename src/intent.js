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
