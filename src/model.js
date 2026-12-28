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
