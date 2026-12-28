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
