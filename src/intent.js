  // Local, sense-specific usage notes keep the common examples useful without a gateway.
  // The value after the word is an edition-specific dictionary sense, never an inferred frequency.
  const situations=new Map([
    ["看",["看电影","看书","看医生","看管东西","探望朋友"]],
    ["打",["打电话","打球","打人","打车","打字"]],
    ["开",["开门","开车","开会","开玩笑"]],
    ["吃",["吃饭","吃药","吃亏","吃醋"]],
    ["走",["走路","离开","逃跑"]]
  ]);
  const sleepForms=new Set(["训觉觉猪","瞓觉觉猪"]);
  const usageGuides={
    "充电宝":[
      ["尿袋","90587/0",5,2,"在香港跟朋友借充电宝，常说「尿袋」。","我的手机耗电很快，每次出门都得带充电宝。"],
      ["充電寶","120056/0",4,4,"在店里询问或写商品名称时，可以直接用「充電寶」。","我今天出门忘了带充电宝。","我今日出門口唔記得帶充電寶。"],
      ["奶媽","90588/0",2,1,"有人用「奶媽」来形容给手机充电的设备，单独说容易让人误会。","糟了！手机没电了，又忘带充电宝出门了！"]
    ],
    "看电影":[["睇戲","111399/0",5,3,"约人看电影时，直接说「睇戲」就可以。","我很少一个人去电影院看电影。"]],
    "看书":[
      ["睇書","114695/0",5,3,"自己读书、看小说都可以说「睇書」。","你喜欢看书吗？"],
      ["閲讀","78306/0",3,5,"谈阅读习惯或写正式文字时常用。","阅读是人生的一大乐趣！"]
    ],
    "看医生":[
      ["睇醫生","85703/0",5,3,"身体不舒服，去找医生诊治。","不舒服就去看医生吧。"],
      ["睇病","85656/0",4,3,"说到去诊所看病，也可以用「睇病」。","我明早要去看病。","我聽朝要去睇病。"]
    ],
    "看管东西":[
      ["睇住","85674/0",5,2,"请人暂时照看随身物品，可以说「幫我睇住」。","能帮我看一下这个包吗？","可唔可以幫我睇住個袋呀？"],
      ["睇實","85668/0",4,2,"提醒对方盯紧一点，别让东西丢了。","要看好你的行李。","記住睇實你啲行李。"]
    ],
    "探望朋友":[
      ["探","85585/0",5,3,"去看望某个人，用「探」加上要见的人。","我明天去看一位朋友。","我聽日去探個朋友。"],
      ["探望","85598/0",4,5,"语气稍正式，可以用在探访病人的场合。","我们明天去医院探望他。","我哋聽日去醫院探望佢。"]
    ],
    "睡觉":[
      ["瞓覺","13609/0",5,3,"平常说睡觉、该睡了，常用「瞓覺」。","夜深了，该睡觉了。"],
      ["瞓","13610/0",5,2,"强调睡了多久、睡得怎样时，常直接说「瞓」。","我昨晚睡了十个小时，现在很有精神。"],
      ["瞓覺覺豬","sample-sleep",3,1,"哄小朋友睡觉时，可以这样说。","晚了，快点睡觉啦，明天要早起上学。","夜喇，快啲瞓覺覺豬啦，聽日要早起返學。"]
    ],
    "休息":[
      ["唞","62071/0",5,2,"走累了想歇一歇，可以说「唞吓」。","我走得很累，要歇一会儿。"],
      ["休息","76545/0",5,5,"谈工作安排或请假时，常用「休息」。","你这星期上了七天班，什么时候才休息呀？"]
    ]
  };
  const guidedAliases=new Map([["移动电源","充电宝"],["看管物品","看管东西"],["看望朋友","探望朋友"]]);
  function guideFor(query) {
    const k=key(query);
    const rows=sleepForms.has(k)?usageGuides.睡觉.slice(-1):Object.hasOwn(usageGuides,guidedAliases.get(k)||k)?usageGuides[guidedAliases.get(k)||k]:[];
    return rows.map(([word,sense,spoken,written,usage,cn,text],order)=>({word,sense,spoken,written,usage,cn,text,order}));
  }
  function sleepGroup() {
    return {key:"sample-sleep",gloss:"睡觉（儿语）",aliases:["睡觉","瞓覺覺豬","训觉觉猪"],
      by:{"瞓覺覺豬":[]},entryLabel:"维基词典 · 瞓覺覺豬",register:"儿语",url:"https://en.wiktionary.org/wiki/瞓覺覺豬#Chinese"};
  }
  function attachGuide(card,guide) {
    if (!guide) return;
    if (guide.sense==="sample-sleep") {
      if (!card.groups.has(guide.sense)) return;
      card.wikiReadings=[{form:card.word,label:"儿童用语",url:card.groups.get(guide.sense).url,
        glosses:["睡觉"],readings:[{value:"fan3 gaau4 gaau1 zyu1",original:"fan3 gaau3-4 gaau3-1 zyu1"}]}];
    } else {
      // Bind each gloss to the specific dictionary entry, even on a homograph.
      if (!card.senses.has(guide.sense)) return;
      for (const [id,s] of card.senses) s.sameSpelling=id!==guide.sense;
    }
    card.guide=guide;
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
  // Translations are bound to the exact source sentence so a dictionary update
  // cannot silently attach our translation to a different original.
  const guideOriginals=new Map([
    ["90587/0","我部電話啲電用得好快，出親街一定要帶尿袋。"],["90588/0","弊！電話冇電，又唔記得帶奶媽出街添！"],
    ["111399/0","我好少一個人去戲院睇戲。"],["114695/0","你鍾唔鍾意睇書㗎？"],["78306/0","閲讀係人生一大樂趣！"],
    ["85703/0","唔舒服就睇醫生啦。"],["13609/0","夜喇，好去瞓覺喇。"],["13610/0","我尋晚瞓咗十個鐘，而家好精神。"],
    ["62071/0","我行到好攰，要抖下。"],["76545/0","你呢個星期返足七日工，幾時先休息呀？"]
  ]);
  function applyGuideExample(unit) {
    const g=unit.card.guide;
    if (!g) return;
    if (g.text) {
      setSlotExample(unit,{provider:"site",text:g.text,cn:g.cn,basis:"本站自拟例句及译文"});
    } else if (unit.example && !unit.example.data.cn && unit.example.data.text===guideOriginals.get(g.sense)) {
      setSlotExample(unit,{...unit.example.data,cn:g.cn,basis:unit.example.data.basis+"，本站补译"});
    }
  }
  function extraLookups(state) {
    const {mandarin,cantonese}=planTerms(state);
    const groups=mandarin.flatMap(w=>lookup.get(key(w)) || []);
    return {mandarin,cantonese,groups,
      words:[...state.guides.map(g=>g.word),...mandarin,...cantonese,...(state.extra || [])]};
  }
  // Expansion is recall, never a dictionary's endorsement of the original query.
  // Keep the original proof set and let the semantic review select actual sense IDs.
  function expandedCards(state) {
    const {query,hk,reverse,reference,guides}=state,dict=hk.value;
    const {mandarin,cantonese}=planTerms(state);
    const cards=new Map(state.cards.map(c=>[key(c.word),c]));
    function include(card,route,priority) {
      const k=key(card.word);
      if (!cards.has(k)) {
        card.expanded=true;
        setEvidence(card,reference);
        cards.set(k,card);
      }
      const c=cards.get(k);
      (c.routes ||= new Set()).add(route);
      c.priority=Math.max(c.priority || 0,priority);
      return c;
    }
    for (const word of mandarin) {
      const found=assemble(word,lookup.get(key(word)) || [],dict,reverse);
      for (const c of found.slice(0,5)) include(c,"普通话反查「"+word+"」",1);
    }
    const headwords=new Set([...cantonese,...(state.extra || [])].map(key));
    for (const word of new Set([...guides.map(g=>g.word),...cantonese,...(state.extra || [])])) {
      const k=key(word),entries=dict?.byForm.get(k) || [];
      const existing=cards.get(k);
      if (!entries.length && !existing && !headwords.has(k)) continue;
      const spelling=entries.flatMap(e=>e.variants).find(v=>key(v.w)===k)?.w || word;
      const guided=guides.find(g=>key(g.word)===k);
      const route=entries.length?"粤语词头「"+spelling+"」":"扩展词「"+word+"」";
      const c=include(existing || candidate(new Map(),spelling),guided?"用法索引「"+query+"」":route,2);
      if (guided && headwords.has(k)) c.routes.add(route);
      c.dictionaryEntries=entries;
      // Never let an additional spelling match open a different meaning on an
      // already grounded card (e.g. a medical sense of 尿袋).
      if (!existing || guided) for (const entry of entries) for (const idx of entry.defs.keys()) {
        if (!existing || guided.sense===entry.id+"/"+idx) addSense(c,entry,idx);
      }
      if (!existing) {c.polysemous=c.senses.size>1;setEvidence(c,reference);}
    }
    for (const g of guides) {
      const card=cards.get(key(g.word));
      if (card) attachGuide(card,g);
    }
    return [...cards.values()];
  }
  function compareIntent(a,b) {
    return (a.guide?.order??100)-(b.guide?.order??100) ||
      Number(!!b.reviewed)-Number(!!a.reviewed) || compareCards(a,b);
  }
  function reviewCards(state,all) {
    const direct=all.filter(c=>!c.expanded || c.guide).sort(compareIntent);
    const both=all.filter(c=>c.routes?.size>=2);
    const targets=all.filter(c=>c.priority===2);
    // Preserve strong literal hits, both expansion routes and common spellings
    // when there are more candidates than can be sent to a single review.
    const ordered=[...direct.filter(c=>c.guide),...direct.slice(0,3),...both.slice(0,2),...targets,...both,...all];
    return [...new Set(ordered)].filter(c=>c.word.length<=48).slice(0,8);
  }
  function selectCards(state,all) {
    const selected=[],rest=[];
    for (const card of all.sort(compareIntent)) {
      const wrong=card.rejected && !card.guide;
      const reviewed=card.reviewed || card.guide;
      const offTopic=state.guides.length && !reviewed;
      if (wrong || (card.expanded && !reviewed) || offTopic || (state.hasReviewed && !reviewed)) rest.push(card);
      else selected.push(card);
    }
    // Do not replace a usable local dictionary with an empty or partial model answer.
    if (!selected.length && !state.hasReviewed) {
      for (const c of rest) if (!c.expanded && !c.rejected) selected.push(c);
    }
    state.remaining=rest.filter(c=>!selected.includes(c) && !c.expanded && !c.rejected);
    state.excluded=rest.filter(c=>c.rejected).map(c=>c.word);
    state.cards=selected;
  }
