import type { Bot } from "../types.ts";
import { formatClock } from "./time.ts";

const limits = { 自我认识:6, 习惯:8, 珍藏:12, 愿望:3, 心事:5, 心境:1 };
type Kind = keyof typeof limits;
export const motives = ["谋生","任务","应邀","自愿","其他"] as const;
export interface Moment {
  kind: Kind;
  topic: string;
  text: string;
  day: number;
  source: string;
  motive: string;
  place?: string;
  end?: "完成" | "放下";
}

export const growthTool = {
  type:"function" as const,
  function:{
    name:"reflect_self",
    description:"偶尔有了新感受才用，可一直不用。引用今日经过中一条已发生的记录（含时间，照抄前半句即可）。用第一人称写下具体感受。谋生、受托、重复经历不能证明喜好；自我认识只用于自由选择后的感受。相同类别和主题会更新，完成或放下时沿用原主题。私人记录，不会发给别人。",
    parameters:{type:"object",properties:{
      kind:{type:"string",enum:Object.keys(limits)},topic:{type:"string",maxLength:16},
      text:{type:"string",maxLength:60},source:{type:"string",maxLength:100},
      motive:{type:"string",enum:[...motives]},end:{type:"string",enum:["完成","放下"]},
    },required:["kind","topic","text","source","motive"]},
  },
};

export function profile(bot:Bot, day:number):Moment[] {
  return (bot.growth ?? []).filter(m=>m.day<=day && (m.kind!=="心境" || day===m.day));
}

export function isDialogue(event:string) {
  return /远程传话|远程说|说[:：]|交谈|聊了|回复[:：]|传话[:：]|来信/.test(event);
}

export function reflectSelf(bot:Bot, day:number, time:number, args:Record<string,unknown>) {
  const fail=(error:string)=>({ok:false,error});
  const {kind,topic,text,source,motive,end}=args;
  const valid=(s:unknown,max:number):s is string=>typeof s==="string" && !!s.trim() && s.length<=max;
  if(!valid(kind,8)||!Object.hasOwn(limits,kind)||!valid(topic,16)||!valid(text,60)||
     !valid(source,100)||!motives.some(m=>m===motive)||typeof motive!=="string"||
     (end!==undefined && end!=="完成" && end!=="放下")) return fail("请检查类别、动机和文字长度");
  const matches=(bot.todayLog??[]).filter(s=>source.trim().length>6 && s.startsWith(source.trim()) && s.slice(0,5)<=formatClock(time));
  const fact=matches[0];
  if(!fact || matches.length!==1 || /尝试 [a-z_]+，没成/.test(fact)) return fail("请引用今天已经发生的一条明确记录，保留时间");
  if(isDialogue(fact) && kind==="自我认识") return fail("聊天只能说明谈过什么，不能据此认定自己的喜好");
  const all=profile(bot,day);
  if(all.some(m=>m.day===day && m.source===fact.slice(0,160))) return fail("这件事已经记过了");
  const k=kind as Kind;
  const old=all.find(m=>!m.end && m.kind===kind && m.topic===topic.trim());
  if(end && !old) return fail("没有这条记录");
  if(!end && kind==="自我认识" && motive!=="自愿") return fail("这次有别的缘由，可以只记下经历");
  const rest=all.filter(m=>m!==old && !(kind==="心境" && m.kind==="心境"));
  if(!end && rest.filter(m=>!m.end && m.kind===kind).length>=limits[k]){
    if(kind==="愿望"||kind==="心事") return fail("先想想原来的事是否还挂念");
    rest.splice(rest.findIndex(m=>!m.end && m.kind===kind),1);
  }
  const entry:Moment={kind:k,topic:topic.trim(),text:text.trim(),source:fact.slice(0,160),day,motive,
    ...(end?{end}:{})};
  const next=[...rest,entry];
  const history=next.filter(m=>m.end).slice(-8);
  bot.growth=next.filter(m=>!m.end||history.includes(m));
  return {ok:true};
}

export function recall(bot:Bot,day:number,near:string[]) {
  const cues=[...near,...(bot.todayLog??[]).slice(-3)].join(" ");
  const score=(m:Moment)=> (cues.includes(m.topic)||near.some(n=>m.text.includes(n)||m.source.includes(n))?10:0)
    + ({心境:5,心事:4,愿望:3,自我认识:2,习惯:1,珍藏:0})[m.kind];
  const lines:string[]=[];
  for(const m of profile(bot,day).reverse().filter(m=>!m.end).sort((a,b)=>score(b)-score(a))){
    const line=m.kind+"·"+m.topic+"（"+m.motive+"）"+m.text;
    if(lines.join("；").length+line.length<260) lines.push(line);
  }
  return lines.length?"【我最近在意的事，随时可以改主意】"+JSON.stringify(lines):"";
}
