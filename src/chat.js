  const chatTags={paragraph:"p",strong:"strong",em:"em",del:"del",blockquote:"blockquote",br:"br",hr:"hr"};

  function decodeChatEntities(text) {
    return text.replace(/&(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z][a-z\d]{1,31});/gi,entity=>{
      const decoder=document.createElement("textarea");
      // Only a single character reference reaches the HTML decoder.
      decoder.innerHTML=entity;
      return decoder.value || entity;
    });
  }
  function chatLink(raw) {
    try {
      const url=new URL(decodeChatEntities(raw));
      if (url.protocol!=="https:" && url.protocol!=="http:") return null;
      const link=node("a","");
      link.href=url.href;link.target="_blank";link.rel="noopener noreferrer";
      return link;
    } catch {return null;}
  }
  function chatTable(table) {
    const wrap=node("div","chat-table"),el=node("table","");
    for (const [tag,rows,cellTag] of [["thead",[table.header],"th"],["tbody",table.rows,"td"]]) {
      const section=node(tag,"");
      for (const row of rows) {
        const tr=node("tr","");
        for (const cell of row) {
          const td=node(cellTag,cell.align==="right"?"align-right":cell.align==="center"?"align-center":"");
          if (cellTag==="th") td.setAttribute("scope","col");
          appendChatTokens(td,cell.tokens);tr.append(td);
        }
        section.append(tr);
      }
      el.append(section);
    }
    wrap.append(el);return wrap;
  }
  function appendChatTokens(parent,tokens) {
    for (const t of tokens) {
      if (t.type==="space" || t.type==="def") continue;
      if (t.type==="table") {parent.append(chatTable(t));continue;}
      if (t.type==="list") {
        const list=node(t.ordered?"ol":"ul","");
        if (t.ordered && t.start!==1) list.setAttribute("start",String(t.start));
        for (const item of t.items) {
          const li=node("li","");
          const children=item.loose?item.tokens.map(c=>c.type==="text"?{...c,type:"paragraph"}:c):item.tokens;
          appendChatTokens(li,children);list.append(li);
        }
        parent.append(list);continue;
      }
      if (t.type==="code" || t.type==="codespan") {
        const code=node("code","",t.text);
        if (t.type==="code") {const pre=node("pre","");pre.append(code);parent.append(pre);}
        else parent.append(code);
        continue;
      }
      if (t.type==="checkbox") {parent.append(t.checked?"☑ ":"☐ ");continue;}
      if (t.type==="html") {parent.append(t.raw);continue;}
      const tag=t.type==="heading"?"h"+Math.min(6,t.depth+2):chatTags[t.type];
      const el=t.type==="link"?chatLink(t.href):tag?node(tag,""):null;
      const target=el || parent;
      if (el) parent.append(el);
      if (t.tokens) appendChatTokens(target,t.tokens);
      else if (t.text) target.append(decodeChatEntities(t.text));
    }
  }
  function chatMarkdown(text,inline=false) {
    const content=node(inline?"span":"div",inline?"chat-inline":"chat-copy");
    try {appendChatTokens(content,tokenizeChatMarkdown(text,inline));}
    catch {content.replaceChildren(node("span","chat-plain",text));}
    return content;
  }
  function chatMessage(role,body,rows=[]) {
    const message=node("div","chat-message chat-"+role);
    const author=node("div","chat-speaker",role==="user"?"你":"DeepSeek");
    const bubble=node("div","chat-bubble");
    if (body) bubble.append(chatMarkdown(body));
    if (rows.length) {
      const group=node("div","chat-examples"),list=node("ol","");
      list.setAttribute("aria-label","DeepSeek 自拟例句");
      group.append(node("div","chat-examples-label","自拟例句"),list);
      for (const row of rows) {
        const item=node("li",""),yue=node("div","chat-yue"),translation=node("div","chat-translation");
        yue.lang="yue";translation.lang="zh-CN";
        yue.append(chatMarkdown(row.yue,true));
        translation.append(node("span","chat-language","普通话"),chatMarkdown(row.mandarin,true));
        item.append(yue,translation);list.append(item);
      }
      bubble.append(group);
    }
    message.append(author,bubble);return message;
  }
