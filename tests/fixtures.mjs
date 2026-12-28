// Synthetic model responses for offline tests only. Never used by the public site or demo.
const scenes={
  "骑车":["骑自行车",["骑自行车"],[["踩單車","89799/0",5,2,"泛指騎自行車，唔會用呢個講法。"],["踩單車返工","",4,2,"表示骑自行车上班。"]]],
  "充电宝":["外出给手机充电",["移动电源","便携式电源"],[
    ["尿袋","90587/0",5,2,"和朋友借充电宝时，香港口语常说「尿袋」。"],
    ["充電寶","120056/0",4,4,"可以直接用于商品名称。"],
    ["奶媽","90588/0",2,1,"有这个俗称，单说容易发生歧义。"]]],
  "红萝卜":["做菜用的胡萝卜",["胡萝卜"],[
    ["紅蘿蔔","75968/0",5,4,"买菜时可说「紅蘿蔔」。"],
    ["甘筍","72514/0",4,4,"食谱里也常见「甘筍」。"],
    ["胡蘿蔔","2946/0",3,5,"书面也用「胡蘿蔔」。"]]],
  "看电影":["观赏电影",["看电影","观影"],[["睇戲","111399/0",5,3,"说到去电影院，通常指看电影。"]]],
  "看书":["阅读书籍",["读书","阅读"],[["睇書","114695/0",5,3,"这里指阅读，不要求出声。"],["閲讀","78306/0",3,5,"正式文字中常用。"]]],
  "看医生":["生病了找医生诊治",["就医","看病"],[["睇醫生","85703/0",5,3,"指去见医生。"],["睇病","85656/0",4,3,"到诊所看病。"]]],
  "看管东西":["照看物品",["照看","看管"],[["睇住","85674/0",5,2,"帮人暂时照看物品。"],["睇實","85668/0",4,2,"强调看紧。"]]],
  "探望朋友":["去见朋友",["探望","看望"],[["探","85585/0",5,3,"去看一位朋友。"],["探望","85598/0",4,5,"也用于探病。"]]],
  "休息":["歇一会儿",["歇息"],[["唞","62071/0",5,2,"口语可说「唞吓」。"],["休息","76545/0",5,5,"谈工作安排可以说「休息」。"]]],
  "睡觉":["入睡",["睡眠"],[["瞓覺","13609/0",5,3,"睡觉。"],["瞓","13610/0",5,2,"强调时长。"],["瞓覺覺豬","sample-sleep",3,1,"哄孩子入睡。"]]],
  "瞓覺覺豬":["哄孩子睡觉",["睡觉"],[["瞓覺覺豬","sample-sleep",3,1,"适合哄小朋友睡觉。"]]],
  "一朵花":["植物的花朵",["花朵","鲜花"],[["花","45462/0",5,5,"说一朵花，用「一朵花」。"]]],
  "花钱":["付钱买东西",["花钱","消费"],[["使錢","82904/0",5,3,"表示花钱或消费。"],["花錢","2700/0",4,5,"书面也常见。"]]],
  "天晴":["晴朗的天气",["晴天"],[["天晴","85940/0",4,5,"天气放晴。"]]],
  "下雨":["天空降雨",["降雨"],[["落雨","79741/0",5,3,"日常谈天气时用「落雨」。"],["下雨","74497/0",2,5,"书面用语。"]]],
  "喝水":["饮水",["饮水"],[["飲水","",5,4,"表示把水喝下去。"]]],
  "手机没电":["电池耗尽",["没电"],[["冇電","",5,2,"形容手机的电池已经耗尽。"]]]
};
const alternatives={
  "看":["看电影","看书","看医生","看管东西","探望朋友"],
  "天气":["下雨","天晴"],
  "花":["一朵花","花钱"]
};
const aliases=new Map([
  ["充電寶","充电宝"],["移动电源","充电宝"],["随身储电器","充电宝"],
  ["训觉觉猪","瞓覺覺豬"],["瞓觉觉猪","瞓覺覺豬"],["訓覺覺豬","瞓覺覺豬"]
]);
export const demoQueries=[...Object.keys(scenes),...Object.keys(alternatives),...aliases.keys()];
const examples={
  "紅蘿蔔":["我想買兩條紅蘿蔔煲湯。","我想买两根胡萝卜煲汤。"],
  "甘筍":["幫我切啲甘筍。","帮我切些胡萝卜。"],
  "胡蘿蔔":["你食唔食胡蘿蔔？","你吃不吃胡萝卜？"],
  "下雨":["天文台預測聽日會下雨。","天文台预测明天会下雨。"],
  "飲水":["記住要飲水呀。","记得喝水啊。"],
  "花":["我買咗一束花送畀佢。","我买了一束花送给他。"],
  "使錢":["你唔好亂使錢呀。","你别乱花钱。"],
  "花錢":["唔一定要花錢先可以玩得開心。","不一定要花钱才能玩得开心。"],
  "天晴":["等天晴先去行山。","等天晴了再去爬山。"],
  "瞓覺覺豬":["夜喇，快啲瞓覺覺豬啦。","晚了，快点睡觉啦。"],
  "尿袋":["我部電話就嚟冇電，可以借個尿袋畀我嗎？","我的手机快没电了，能借个充电宝给我吗？"],
  "充電寶":["我今日出門口唔記得帶充電寶。","我今天出门忘了带充电宝。"],
  "奶媽":["部電話要叉電，個奶媽喺邊度？","手机要充电，充电宝在哪儿？"],
  "睇戲":["星期六一齊去睇戲，好唔好？","星期六一起去看电影，好吗？"],
  "睇書":["我搭車嗰陣鍾意睇書。","我坐车的时候喜欢看书。"],
  "睇住":["幫我睇住啲行李，好嗎？","帮我看管一下行李，好吗？"],
  "探":["聽日一齊去探阿明啦。","明天一起去看阿明吧。"],
  "睇醫生":["我約咗下晝去睇醫生。","我约了下午去看医生。"],
  "瞓覺":["我聽朝要早起，今晚想早啲瞓覺。","明早我要早起，今晚想早点睡。"],
  "唞":["行咗咁耐，坐低唞一陣先啦。","走了这么久，先坐下来歇一会儿吧。"],
  "落雨":["出面落雨，記得帶遮呀。","外面在下雨，记得带伞。"],
  "冇電":["我部電話冇電喇。","我手机没电了。"]
};
const translations=[
  ["白蘿蔔可能貴過啲紅蘿蔔","白萝卜可能比胡萝卜贵。"],
  ["青紅蘿蔔豬骨湯","青萝卜胡萝卜猪骨汤"],["有啲人好唔鍾意食","有些人非常不喜欢吃胡萝卜。"],
  ["我哋成日一齊睇波。","我们经常一起看球。"],["使錢容易賺錢難。","花钱容易挣钱难。"],
  ["係女仔都鍾意花㗎啦。","女孩子都喜欢花。"],["夜喇，快啲瞓覺覺豬啦，聽日要早起返學。","晚了，快点睡觉啦，明天要早起上学。"],
  ["出親街","我的手机耗电很快，每次出门都得带充电宝。"],["電話冇電，又唔記得","糟了！手机没电了，又忘带充电宝出门了！"],
  ["好少一個人","我很少一个人去电影院看电影。"],["鍾唔鍾意睇書","你喜欢看书吗？"],["唔舒服就","不舒服就去看医生吧。"],
  ["好去瞓覺","夜深了，该睡觉了。"],["瞓咗十個鐘","我昨晚睡了十个小时，现在很有精神。"],
  ["我行到好攰","我走得很累，要歇一会儿。"],["返足七日工","你这星期上了七天班，什么时候才休息呀？"],
  ["一落雨就水浸","这条街一下雨就积水。"],["人生一大樂趣","阅读是人生的一大乐趣！"]
];
const simulated=(draft,input,output)=>({draft,usage:{prompt_tokens:input,prompt_cache_hit_tokens:0,prompt_cache_miss_tokens:input,completion_tokens:output}});
export async function demoAnswer(task,input) {
  const query=input.context || input.query;
  const name=aliases.get(query) || query;
  const options=Object.hasOwn(alternatives,name)?alternatives[name]:[name];
  const valid=options.filter(key=>Object.hasOwn(scenes,key));
  if (!valid.length) return simulated(null,0,0);
  const translate=text=>translations.find(([part])=>text?.includes(part))?.[1] || Object.values(examples).find(([yue])=>text===yue)?.[1] || "";
  const candidates=name==="看"?[["睇","85655/0",5,3,"最常用的观看义。"],...valid.map(label=>scenes[label][2][0])]:
    valid.flatMap(label=>scenes[label][2]);
  if (task==="expand") return simulated({senses:valid.map(label=>{
    const [meaning,mandarin,rows]=scenes[label];
    return {label,meaning,mandarin,cantonese:rows.map(row=>row[0])};
  })},430,160);
  if (task==="analyze") {
    const items=candidates.map(([word,sense,spoken,written,usage])=>{
      const ref=input.candidates.find(row=>row.word===word);
      const id=ref?.evidence.find(e=>e.id==="d"+sense || e.id==="g"+sense)?.id || (!sense && ref?.evidence[0]?.id);
      const [yue,cmn]=examples[word] || [];
      return {word,spoken,written,usage,fit:"yes",ids:id?[id]:[],
        example:ref?.example?"":yue,translation:ref?.example?translate(ref.example):cmn};
    });
    if (name==="骑车") {
      Object.assign(items[0],{meaning:"騎自行車時可以說「踩單車」。"});
      Object.assign(items[1],{meaning:"骑车上班",fit:"context",scope:"narrow",collocationOf:"踩單車"});
    }
    if (name==="看书") for(const word of ["宣讀","朗讀","念"]) {
      if (input.candidates.some(c=>c.word===word)) items.push({word,fit:"no",ids:[]});
    }
    return simulated({items,explanation:candidates[0][4]},1800,660);
  }
  const [word,,,,usage]=candidates[0];
  const [example,cn]=examples[task==="example"?input.word:word] || [];
  if(task==="example") return simulated({example,translation:input.sourceText?translate(input.sourceText):cn},400,100);
  return simulated({answer:"本地示例　"+usage,
    examples:input.request.evidenceOnly || !example?[]:[{yue:example,mandarin:cn}]},840,220);
}
