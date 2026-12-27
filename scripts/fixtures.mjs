// Explicitly opt-in local examples. Never copied to docs/ or imported by either Worker.
const samples = new Map([
  ["充电宝",{
    word:"尿袋",spoken:5,written:2,usage:"和朋友借充电宝时，香港口语可以说「尿袋」。",
    explanation:"「尿袋」偏口语。需要让不同地区的人看懂时，可以写「充電寶」或说明是移动电源。",
    yue:"我部電話就嚟冇電，可以借個尿袋畀我嗎？",mandarin:"我的手机快没电了，能借个充电宝给我吗？",
    translations:[["出親街","我的手机耗电很快，每次出门都得带充电宝。"],["電話冇電","糟了！手机没电了，又忘带充电宝出门了！"]]
  }],
  ["睡觉",{
    translations:[["好去瞓覺","夜深了，该去睡觉了。"],["瞓咗十個鐘","我昨晚睡了十个小时，现在很有精神。"],["揾周公","我昨晚很早就去睡觉了。"],["總統","总统每晚九点准时就寝。"]],
    word:"瞓覺",spoken:5,written:3,usage:"说要去睡觉，平常用「瞓覺」。",
    explanation:"「瞓覺」适合日常说话，哄小朋友睡觉时还可以说「瞓覺覺豬」。",
    yue:"我聽朝要早起，今晚想早啲瞓覺。",mandarin:"明早我要早起，今晚想早点睡。"
  }],
  ["看电影",{
    translations:[["好少一個人","我很少一个人去电影院看电影。"]],
    word:"睇戲",spoken:5,written:3,usage:"约朋友看电影时可以说「睇戲」。",
    explanation:"这里的「睇」表示看。连起来说「睇戲」，在电影院的场景里一般就是看电影。",
    yue:"星期六一齊去睇戲，好唔好？",mandarin:"星期六一起去看电影，好吗？"
  }],
  ["休息",{
    translations:[["我行到好攰","我走得很累，得歇一会儿。"],["返足七日工","你这星期上了整整七天班，什么时候才休息呀？"],["歇一歇","别走这么快，歇一会儿好吗？"]],
    word:"唞",spoken:5,written:1,usage:"短暂停一下、歇一歇，口语可以说「唞」。",
    explanation:"「唞」偏日常口语。在安排行程或写正式通知时，「休息」更合适。",
    yue:"行咗咁耐，坐低唞一陣先啦。",mandarin:"走了这么久，先坐下歇一会儿吧。"
  }]
]);
const otherExamples = {
  "充電寶":["我今日出門口唔記得帶充電寶。","我今天出门忘了带充电宝。"],
  "奶媽":["部電話要叉電，個奶媽喺邊度？","手机要充电，充电宝在哪儿？"]
};
export async function demoAnswer(task,input) {
  const item=samples.get(input.query==="充電寶"?"充电宝":input.query);
  if (!item) return {draft:null,tokens:1};
  const translation=text=>item.translations?.find(([part])=>text?.includes(part))?.[1] || "";
  if (task==="analyze") {
    const ref=input.candidates.find(row=>row.word===item.word);
    const row={word:item.word,spoken:item.spoken,written:item.written,usage:item.usage,
      fit:"yes",ids:ref?.evidence.slice(0,1).map(e=>e.id) || [],translation:translation(ref?.example)};
    if (!ref?.example) Object.assign(row,{example:item.yue,translation:item.mandarin});
    return {draft:{explanation:item.explanation,items:[row]},tokens:400};
  }
  if (task==="example") {
    const [example,cn]=otherExamples[input.word] || [item.yue,item.mandarin];
    return {draft:{example,translation:input.sourceText?translation(input.sourceText):cn},tokens:120};
  }
  return {draft:{answer:"本地示例回答　"+item.explanation,
    examples:input.request.evidenceOnly?[]:[{yue:item.yue,mandarin:item.mandarin}]},tokens:220};
}
