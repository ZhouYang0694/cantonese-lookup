  // These are initial evidence weights, not probabilities calibrated against human labels.
  function compareMeanings(a,b) {
    return b.rank-a.rank || b.confidence-a.confidence || Number(!!b.spoken)-Number(!!a.spoken);
  }
  function compareCards(a,b) {
    return compareMeanings(a.ranking.best,b.ranking.best) || b.score-a.score;
  }
  function sourceStrength(card,id) {
    const support=card.support;
    if (!card.expanded && card.redirects?.has(id)) return 87;
    if (support?.ids.includes(id)) return id.startsWith("g") && card.groups.get(id.slice(1))?.net?90:86;
    return support?.indexed.includes(id)?40:0;
  }
  function scoreMeaning({source,fit,linked,usage,spoken,written,scope,conflict}) {
    const accepted=fit==="yes" || fit==="context";
    let model=25;
    if (accepted) model=linked?82:usage?74:62;
    else if (fit==="maybe") model=30;
    else if (fit==="no") model=16;
    const agreement=source>=86 && accepted && linked?4:0;
    const common=accepted && (linked || usage)?({4:2,5:4}[spoken] || 0):0;
    const penalty=conflict && source>=86?6:0;
    const base=conflict && source<86?16:Math.max(source,model);
    const confidence=Math.min(99,base+agreement-penalty);
    const frequency=spoken?(spoken-1)/4:0.5;
    const oralFactor=0.92+0.08*frequency;
    const rank=(confidence*oralFactor+common)*(scope==="narrow"?0.92:1);
    return {confidence,rank,oralFactor,spoken,written,scope,usage,source,model,fit,agreement,common,penalty,conflict};
  }
  function rankCandidate(card,decision=null) {
    const meanings=card.ai?.meanings || [];
    const senses=[...card.senses].filter(([,s])=>!s.sameSpelling);
    const ids=[...senses.map(([id])=>"d"+id),...[...card.groups.keys()].map(k=>"g"+k),...meanings.map((_,i)=>"m"+i)];
    const neighbors=new Map(ids.map(id=>[id,[id]]));
    // Transfer evidence only between a selected dictionary sense and a wordnet/table
    // sense that actually agrees with its gloss and part of speech.
    for (const [id,s] of senses) for (const [k,g] of card.groups) if (confirmsSense(s.entry,s.idx,g)) {
      neighbors.get("d"+id).push("g"+k);neighbors.get("g"+k).push("d"+id);
    }
    const accepted=usable(decision);
    const selected=new Set(accepted?[...decision.ids,...decision.meaningIds]:[]);
    let primary=accepted?(decision.primary || [...selected][0]):null;
    if (!primary && meanings.length===1 && accepted) primary="m0";
    const strongest=[...ids].sort((a,b)=>sourceStrength(card,b)-sourceStrength(card,a))[0];
    if (!primary && sourceStrength(card,strongest || "")) primary=strongest;
    if (!primary && !accepted) primary=ids[0];
    primary ||= "word";
    if (!neighbors.has(primary)) neighbors.set(primary,[primary]);

    const byId=new Map();
    for (const [id,related] of neighbors) {
      const source=Math.max(...related.map(k=>sourceStrength(card,k)));
      const chosen=related.some(k=>selected.has(k));
      const linked=related.some(k=>selected.has(k) && (k.startsWith("d") || k.startsWith("g")));
      const main=related.includes(primary);
      // A positive word-level reply with no evidence IDs supports the model's own
      // suggestion. It cannot verify a dictionary homograph simply by spelling.
      const applies=accepted && (chosen || (!selected.size && main && (id==="word" || id.startsWith("m"))));
      const detail=accepted?related.map(k=>decision.byId.get(k)).find(Boolean):null;
      const fit=applies?decision.fit:accepted?null:decision?.fit;
      // A single usage assessment applies to every corroborating ID
      // selected for the same reading, not to an unrelated homograph.
      const assessed=main || (applies && !decision.byId.size);
      const spoken=detail?.spoken || (assessed?card.ai?.spoken:null) || null;
      const written=detail?.written || (assessed?card.ai?.written:null) || null;
      const scope=applies?(detail?.scope || (assessed?decision.scope:"general")):"general";
      const usage=applies?(detail?.usage || (assessed?decision.usage:"")):"";
      const profile=scoreMeaning({source,fit,linked,spoken,written,scope,usage,conflict:fit==="no" && !!decision?.difference});
      byId.set(id,profile);
    }
    const best=[...byId.values()].sort(compareMeanings)[0];
    card.ranking={byId,best,meanings};
    if (card.ai) {
      card.ai.spoken=best.spoken;card.ai.written=best.written;
      if (accepted) {
        card.ai.otherUsage=decision.usage!==best.usage?decision.usage:"";
        card.ai.usage=best.usage;
        card.ai.contextual=best.fit==="context";
      }
      card.ai.scoreReason=!best.spoken || !best.written?"本义项暂缺"+[!best.spoken && "口语",!best.written && "书面"].filter(Boolean).join("、")+"常用程度估计。":"";
    }
  }
  function groupMeaning(g) {
    return g.gloss || g.english?.join("、") || g.aliases?.slice(0,4).join("、");
  }
  function rankExampleUnit(unit) {
    const {card,sense,meaning}=unit,{best,byId,meanings}=card.ranking;
    if (sense) return byId.get("d"+sense.entry.id+"/"+sense.idx);
    if (meaning) {
      const matches=[...card.groups.values()].filter(g=>groupMeaning(g)===meaning).map(g=>byId.get("g"+g.key));
      const suggestion=byId.get("m"+meanings.indexOf(meaning));
      if (suggestion) matches.push(suggestion);
      if (matches.length) return matches.sort(compareMeanings)[0];
    }
    return best;
  }
  function rankingNote(p) {
    if (p.conflict || p.fit==="no") return "这些资料所指的意思和当前语境有出入。";
    if (p.source>=86 && p.fit) return "词典所列义项与模型选中的用法相符。";
    if (p.source>=86) return "可核对这条说法的词典义项。";
    if (p.fit==="yes" || p.fit==="context") return "结合模型建议及词条资料筛选，仍需留意上下文。";
    return "按词形或索引查到，使用时请对照释义。";
  }
  // Rank evidence for *this reading* independently of word popularity. Multiple
  // entries and exports of one dictionary do not constitute independent votes.
  function readingStrength(word,value,proofs) {
    const sources=new Map();
    for (const p of proofs) {
      const family=p.kind==="list"?"words":p.kind;
      const tier=p.kind==="words" || p.scoped?4:
        ["net","wiki","list","cc"].includes(p.kind)?3:
        p.kind==="variant"?2:p.kind==="compound"?1:0;
      sources.set(family,Math.max(tier,sources.get(family)??0));
    }
    const aligned=!/^\p{Script=Han}+$/u.test(word) || [...word].length===value.split(" ").length;
    return (aligned?1000:0)+100*Math.max(0,...sources.values())+
      [...sources.values()].reduce((sum,t)=>sum+(t>=3?t:0),0);
  }
  function orderReadings(word,items) {
    return new Map([...items].sort(([a,x],[b,y])=>readingStrength(word,b,y)-readingStrength(word,a,x)));
  }
