// The walkthrough consumes public, recorded lookups or the latest in-memory
// trace. Only the separate "试查" link can start a dictionary/AI request.
(() => {
  "use strict";
  const el=id=>document.getElementById("method"+id);
  const page=el("Page"), flow=el("Flow"), selector=el("Examples"), current=el("Current");
  const log=el("Log"), format=el("Format"), inspector=el("Inspector");
  const tabs=[...selector.querySelectorAll("button")], slider=selector.querySelector(".glass-slider");
  const action=name=>el("Player").querySelector('[data-action="'+name+'"]');
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const questions=[
    "向朋友借个充电宝，平时会怎么说？",
    "看书、看病、看望朋友，都用同一个词吗？",
    "只查一本词典，可能漏掉哪些叫法？"
  ];
  const pad=value=>String(value).padStart(2,"0");
  const text=values=>Array.isArray(values)?values.join("、"):String(values);
  function node(tag,value,style) {
    const item=document.createElement(tag);
    if (value!=null) item.textContent=value;
    if (style) item.className=style;
    return item;
  }
  function fields(data) {
    const dl=node("dl",null,"method-fields");
    for (const [name,value] of Object.entries(data)) {
      if (value==null || text(value)==="") continue;
      dl.append(node("dt",name),node("dd",text(value)));
    }
    return dl;
  }

  // These are summaries, not full request/response payloads. In particular,
  // a word not sent for review is not a rejected word.
  function stages(d) {
    const {query,context,senses,mandarin,cantonese,total,analyzed,reviewed,reviewWords,excluded,uncertain,cards}=d;
    const term=context || query, words=cards.map(c=>c.word), labels=senses.map(s=>s.label);
    const readings=cards.filter(c=>c.reading).length;
    const byWord=fn=>Object.fromEntries(cards.map(c=>[c.word,fn(c)]));
    const input=context?{"原词":query,"语境":context}:{"检索词":query};
    const terms={"原词直查":term,"普通话反查":mandarin,"粤语词头":cantonese};
    const decision={"显示说法":words,"待确认":uncertain,"排除":excluded};
    return [
      {
        name:"双语扩展",summary:senses.length?senses.length+" 个语境":"词典模式",
        input,output:senses.length?{"语境":labels,"普通话":mandarin,"粤语":cantonese}:{"直接检索":term},
        note:senses.length?"原词直接查词典，同时由 DeepSeek 按语境扩展普通话近义词和粤语说法。":"这次没有可用的 AI 扩展，直接用检索词查词典。"
      },{
        name:"多源检索",summary:mandarin.length || cantonese.length?"普通话 "+mandarin.length+" · 粤语 "+cantonese.length:"原词直查",
        input:terms,output:byWord(c=>c.paths.length?c.paths:"补充建议"),suffix:"词卡的检索路径",
        note:"用普通话词反查粤语说法，用粤语词直接查词头。再结合《粤典》近义词、词网共同义项和地区记录查找其他说法。"
      },{
        name:"合并去重",summary:total+" 个候选",
        input:{"检索词":[...new Set([term,...mandarin,...cantonese])]},
        output:{"合并后":total+" 个候选","交给模型":reviewWords},
        note:reviewed?"合并相同词形，保留每条检索路径。兼顾不同语境，从 "+total+" 个候选中选出 "+reviewed+" 个交给模型辨析。":"相同词形只展示一次，保留不同义项和来源。本次共找到 "+total+" 个候选。"
      },{
        name:"语境辨析",summary:reviewed?"核对 "+reviewed+" 个候选":analyzed?"模型补充":"词典结果",
        input:reviewed?{"语境":labels,"候选":reviewWords}:{"检索词":term,"候选":total},
        output:analyzed?decision:{"词典匹配":words},
        note:analyzed?"逐义核对搭配、地区和语体。少见的叫法也可能符合语境，常用度仅作参考。":"本次没有 AI 辨析结果，按词典证据排列，未估计常用程度。"
      },{
        name:"读音与例句",summary:readings+" 张有粤拼",
        input:{"说法":words},output:{"附有例句":d.withExamples.length?d.withExamples.length+" 个说法":null,
          ...byWord(c=>c.reading || "暂缺读音")},
        note:"优先采用与词义相符的整词粤拼。例句随词卡加载，先查《粤典》原句和 Tatoeba 语料，再按需补充。"
      },{
        name:"生成词卡",summary:cards.length+" 张词卡",
        input:{"有粤拼":readings+" 张","有义项记录":cards.filter(c=>c.verified).length+" 张"},
        output:byWord(c=>c.usage || text(c.sources) || "词义待核对"),suffix:"用法或依据",
        note:"「"+term+"」得到 "+cards.length+" 种说法。点选任一词卡，查看这个说法的检索路径和依据。"
      }
    ];
  }

  function evidence(card) {
    const article=node("article",null,"method-result"), h=node("h3"), word=node("span",card.word);
    word.lang="yue-Hant";
    h.append(word);
    if (card.reading) h.append(node("code",card.reading));
    if (card.frequency) h.append(node("span","口语"+card.frequency,"meta"));
    article.append(h,fields({"用法":card.usage,"检索语境":card.labels,
      "查找路径":card.paths.join("\n"),"来源":card.sources.length?card.sources:"模型补充",
      "词库义项":card.verified?"有义项记录":"暂未核对到对应词义"}));
    return article;
  }
  function showTrace(trace) {
    el("Trace").hidden=!trace;
    el("Trace").open=false;
    const body=el("TraceBody");
    body.replaceChildren();
    if (!trace) return;
    el("TraceTitle").textContent="「"+(trace.context || trace.query)+"」的 "+trace.cards.length+" 种说法从哪里来？";
    for (const s of trace.senses) body.append(fields({"语境":[s.label,s.meaning].filter(Boolean).join(" · "),
      "普通话":s.mandarin,"粤语":s.cantonese}));
    for (const card of trace.cards) body.append(evidence(card));
  }

  let latest=null,records=null,activeTab,rows=[],index=0,json=false;
  let playing=false,frame,elapsed=0,last=0,speed=1;
  const duration=3600;
  function updateProgress() {
    const fraction=Math.min(1,elapsed/duration);
    flow.style.setProperty("--progress",reduced.matches || (!playing && !elapsed)?1:fraction);
  }
  function updatePlay() {
    const button=action("play");
    button.dataset.running=String(playing);
    button.setAttribute("aria-label",playing?"暂停":index===rows.length-1 && elapsed>=duration?"重新播放":"播放");
  }
  function pause() {
    playing=false;
    cancelAnimationFrame(frame);
    updatePlay();
  }
  function tick(now) {
    if (!playing) return;
    elapsed+=Math.min(now-last,100)*speed;
    last=now;
    if (elapsed>=duration) {
      if (index===rows.length-1) {updateProgress();pause();return;}
      index++;
      elapsed=0;
      paint();
    }
    updateProgress();
    frame=requestAnimationFrame(tick);
  }
  function play(reset=false) {
    pause();
    if (reset || (index===rows.length-1 && elapsed>=duration)) index=elapsed=0;
    else if (elapsed>=duration) elapsed=0;
    playing=true;
    last=performance.now();
    paint();
    frame=requestAnimationFrame(tick);
  }
  function jump(next) {
    pause();
    index=Math.max(0,Math.min(next,rows.length-1));
    elapsed=0;
    paint();
  }
  function port(name,data,suffix) {
    const part=log.querySelector(".method-"+name);
    part.firstElementChild.textContent=name.toUpperCase()+(suffix?" · "+suffix:"");
    const nonempty=Object.fromEntries(Object.entries(data).filter(([,v])=>v!=null && text(v)!==""));
    part.lastElementChild.replaceChildren(json?node("pre",JSON.stringify(nonempty,null,2)):fields(nonempty));
  }
  function paint() {
    const row=rows[index];
    port("input",row.input);
    port("output",row.output,row.suffix);
    log.querySelector(".method-bridge span").textContent=row.name;
    log.scrollTop=0;
    format.setAttribute("aria-pressed",String(json));
    el("Counter").textContent=pad(index+1)+" / "+pad(rows.length);
    el("Caption").textContent=row.name;
    el("Explanation").textContent=row.note;
    for (const [i,b] of [...el("Steps").children].entries()) {
      b.setAttribute("aria-pressed",String(i===index));
      b.classList.toggle("past",i<index);
      const section=el("Progress").children[i];
      section.classList.toggle("past",i<index);
      if (i===index) section.setAttribute("aria-current","step");
      else section.removeAttribute("aria-current");
    }
    action("prev").disabled=index===0;
    action("next").disabled=index===rows.length-1;
    updateProgress();
    updatePlay();
  }

  function measure(animate=false) {
    if (page.hidden || !activeTab) return;
    if (!animate) slider.style.transition="none";
    slider.style.transform="translateX("+activeTab.offsetLeft+"px)";
    slider.style.width=activeTab.offsetWidth+"px";
    if (!animate) {void slider.offsetWidth;slider.style.transition="";}
  }
  function closeEvidence(restore=false) {
    const old=el("Words").querySelector('[aria-expanded=true]');
    if (old) {
      old.setAttribute("aria-expanded","false");
      if (restore) old.focus({preventScroll:true});
    }
    inspector.hidden=true;
    el("Evidence").replaceChildren();
  }
  function showCards(cards) {
    const strip=el("Words");
    closeEvidence();
    strip.replaceChildren(node("span",cards.length+" 张词卡","meta"));
    for (const card of cards) {
      const button=withGlass(node("button",card.word));
      button.lang="yue-Hant";
      button.setAttribute("aria-expanded","false");
      button.setAttribute("aria-controls",inspector.id);
      button.addEventListener("click",()=>{
        pause();
        const wasOpen=button.getAttribute("aria-expanded")==="true";
        closeEvidence();
        if (!wasOpen) {
          button.setAttribute("aria-expanded","true");
          el("Evidence").append(evidence(card));
          inspector.hidden=false;
          inspector.scrollIntoView({block:"nearest",behavior:reduced.matches?"instant":"smooth"});
        }
      });
      strip.append(button);
    }
  }
  function display(data) {
    rows=stages(data);
    const steps=el("Steps"), progress=el("Progress");
    steps.replaceChildren();
    progress.replaceChildren();
    rows.forEach((r,i)=>{
      const step=node("button"),seek=node("button");
      step.append(node("small",pad(i+1)),node("strong",r.name),node("span",r.summary,"step-summary"),node("i"));
      step.dataset.step=i;
      step.setAttribute("aria-controls",log.id);
      step.onclick=seek.onclick=()=>jump(i);
      seek.setAttribute("aria-label",pad(i+1)+" "+r.name);
      seek.title=r.name;
      seek.append(node("i"));
      steps.append(withGlass(step));
      progress.append(seek);
    });
    showCards(data.cards);
    if (activeTab===current) showTrace(data);
    flow.hidden=false;
    el("Status").textContent="";
    jump(0);
  }

  // Loading the walkthrough is independent of the API and the lookup index.
  // The only bundled data is the three public, sanitised replay summaries.
  async function select(tab,animate=true) {
    pause();
    activeTab=tab;
    for (const button of tabs) button.setAttribute("aria-pressed",String(button===tab));
    measure(animate);
    const live=tab===current, name=tab.textContent;
    el("Mode").textContent=live?"本次查询":"查询示例";
    el("Question").textContent=live?"「"+(latest.context || latest.query)+"」的说法是怎么找到的？":questions[tabs.indexOf(tab)-1];
    el("Try").hidden=live;
    if (live) {display(latest);return;}
    showTrace(null);
    el("Try").href="?q="+encodeURIComponent(name);
    el("Try").textContent="试查「"+name+"」 →";
    if (!records) {
      flow.hidden=true;
      el("Status").textContent="正在加载查询示例…";
      records=fetch("./assets/method-samples.json").then(response=>{
        if (!response.ok) throw Error();
        return response.json();
      });
    }
    try {
      const examples=await records;
      if (page.hidden || tab!==activeTab) return;
      display(examples.find(item=>item.query===name));
    } catch {
      records=null;
      if (tab!==activeTab) return;
      flow.hidden=true;
      el("Status").textContent="暂时无法加载示例。请重试，或点「试查」直接查词。";
    }
  }
  tabs.forEach(button=>{button.onclick=()=>select(button);});
  selector.addEventListener("keydown",e=>{
    if (!["ArrowLeft","ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const visible=tabs.filter(b=>!b.hidden);
    const target=visible[(visible.indexOf(e.target)+(e.key==="ArrowRight"?1:-1)+visible.length)%visible.length];
    target.focus();
    select(target);
  });
  format.onclick=()=>{pause();json=!json;paint();};
  el("Close").onclick=()=>closeEvidence(true);
  action("prev").onclick=()=>jump(index-1);
  action("next").onclick=()=>jump(index+1);
  action("play").onclick=()=>playing?pause():play();
  action("reset").onclick=()=>play(true);
  el("Speed").onclick=()=>{
    const speeds=[1,1.5,2,.75];
    speed=speeds[(speeds.indexOf(speed)+1)%speeds.length];
    el("Speed").textContent=speed+"×";
  };
  page.addEventListener("keydown",e=>{
    if (e.altKey || e.ctrlKey || e.metaKey || selector.contains(e.target) || flow.hidden) return;
    if (e.key==="Escape" && !inspector.hidden) closeEvidence(true);
    if (["ArrowLeft","ArrowRight"].includes(e.key)) {
      e.preventDefault();
      jump(index+(e.key==="ArrowRight"?1:-1));
      if (e.target.closest("#methodSteps,#methodProgress")) e.target.parentElement.children[index].focus();
    }
  });
  window.addEventListener("lookuptrace",({detail})=>{
    latest=detail?.cards?.length?detail:null;
    current.hidden=!latest;
    if (page.hidden) return;
    if (activeTab===current) select(latest?current:tabs[1],false);
    else measure();
  });
  window.addEventListener("panechange",()=>{
    pause();
    if (page.hidden) {
      activeTab=null;
      closeEvidence();
      return;
    }
    select(latest?current:tabs[1],false);
  });
  window.addEventListener("pagehide",pause);
  document.addEventListener("visibilitychange",()=>{if (document.hidden) pause();});
  new ResizeObserver(()=>measure()).observe(selector);
  document.fonts.ready.then(()=>measure());
})();
