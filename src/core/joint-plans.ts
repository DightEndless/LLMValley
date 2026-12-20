import { randomUUID } from "node:crypto";
import type { Action, Bot, Item } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { cropById } from "../data/game-data.ts";
import { remember } from "./memory.ts";

export const planTasks = {
  water:"浇水", plant:"播种", load:"投料", harvest:"收获", fish:"钓到", mine:"采矿", forage:"采集", buy:"买入", store:"存箱",
  take:"取出", cook:"烹饪", make:"制作", collect:"收取成品", give:"交给", ship:"出货",
};
type Task = keyof typeof planTasks;
interface Step {
  who:string; task:Task; item:string; count:number; done:number; after:number[];
  to?:string; readyAt?:number; finishedAt?:number;
}
export interface JointPlan {
  id:string; title:string; next:string; members:string[]; revision:number;
  state:"invited"|"active"|"paused"|"completed"|"closed";
  agreed:string[]; finishing:string[]; pausedBy:string[];
  created:number; updated:number; steps:Step[];
  history:{at:number;text:string}[];
  seen:string[];
}
const open = (p:JointPlan) => p.state !== "completed" && p.state !== "closed";
const all = (w:GameWorld) => w.townLife.jointPlans ?? [];
const name = (w:GameWorld,id:string) => w.bots.get(id)?.name ?? id;
function member(w:GameWorld, value:unknown) {
  if (typeof value !== "string") return;
  if (w.bots.has(value)) return value;
  const matches = [...w.bots.values()].filter(b=>b.name===value);
  return matches.length===1 ? matches[0]!.id : undefined;
}
function describe(w:GameWorld,s:Step) {
  return name(w,s.who)+" · "+planTasks[s.task]+(s.to ? name(w,s.to)+" " : "")+s.item;
}
function announce(w:GameWorld,p:JointPlan,text:string) {
  p.updated=w.time;
  p.history.push({at:w.time,text});
  p.history=p.history.slice(-32);
  for(const id of p.members) {
    const b=w.bots.get(id);
    if(b) remember(b,w.time,"共同计划「"+p.title+"」"+text,7);
  }
  // Speculative turns restore townLife wholesale, even for nonparticipants.
  w.discardAllPrefetches();
}
function unlock(w:GameWorld,p:JointPlan) {
  const ready:string[]=[];
  for(const s of p.steps) {
    if(s.readyAt!==undefined || s.done>=s.count || !s.after.every(i=>p.steps[i-1]!.finishedAt!==undefined)) continue;
    s.readyAt=w.time;
    ready.push(describe(w,s)+" ×"+s.count);
  }
  return ready.length ? "。现在可接手："+ready.join("；") : "";
}
export function plansFor(w:GameWorld,id:string,includeHistory=false) {
  return all(w).filter(p=>p.members.includes(id)&&(includeHistory||open(p))).map(p=>({
    id:p.id,title:p.title,next:p.next,state:p.state,revision:p.revision,created:p.created,updated:p.updated,
    members:p.members.map(i=>name(w,i)),
    waiting:p.members.filter(i=>p.state==="invited" ? !p.agreed.includes(i) :
      p.state==="paused" ? p.pausedBy.includes(i) : p.finishing.length && !p.finishing.includes(i)).map(i=>name(w,i)),
    steps:p.steps.map((s,i)=>({number:i+1,who:s.who,task:s.task,item:s.item,to:s.to,label:describe(w,s),done:s.done,count:s.count,
      after:[...s.after],ready:s.readyAt!==undefined && s.done<s.count && p.state==="active"})),
    history:p.history.slice(includeHistory ? -32 : -2).map(h=>({...h})),
  }));
}

function readSteps(w:GameWorld,members:string[],input:unknown):Step[]|undefined {
  if (!Array.isArray(input)||input.length>12) return;
  const steps:Step[]=[];
  for(const raw of input) {
    if (!raw || typeof raw!=="object") return;
    const who=member(w,raw.who), to=member(w,raw.to);
    const after:unknown=raw.after ?? [];
    const count=raw.count ?? 1;
    if(!who || !members.includes(who) || typeof raw.task!=="string" || !Object.hasOwn(planTasks,raw.task) ||
       typeof raw.item!=="string" || !raw.item.trim() || raw.item.length>48 ||
       !Number.isSafeInteger(count)||count<1||count>999||
       !Array.isArray(after)||after.some(i=>!Number.isInteger(i)||i<1||i>steps.length)||
       (raw.task==="give" && (!to||!members.includes(to)||to===who))) return;
    steps.push({who,task:raw.task,item:raw.item.trim(),count,done:0,after:[...new Set<number>(after)],
      ...(raw.task==="give"?{to}:{})});
  }
  return steps;
}

export function commandJointPlan(w:GameWorld,b:Bot,args:Record<string,unknown>) {
  const fail=(error:string)=>({ok:false as const,error});
  const ok=()=>({ok:true as const,plans:plansFor(w,b.id,args.action==="list")});
  const op=args.action;
  if(op==="list") return ok();
  if(w.bots.get(b.id)!==b) return fail("须由本人发起计划");
  const title=typeof args.title==="string"?args.title.trim():"";
  const next=typeof args.next==="string"?args.next.trim():"";
  if(title.length>60||next.length>120) return fail("标题限60字，下一步限120字");
  if(op==="propose"){
    if(!title || !Array.isArray(args.with)) return fail("请写共同目标 title 并用 with 邀请居民");
    const members=[b.id];
    for(const raw of args.with){
      const id=member(w,raw);
      if(!id) return fail("没有找到这位居民，请用居民 ID");
      if(!members.includes(id)) members.push(id);
    }
    if(members.length<2||members.length>4) return fail("共同计划需要2–4位不同居民");
    const steps=readSteps(w,members,args.steps??[]);
    if(!steps) return fail("分工须有参与者、动作、物品和正整数数量；after 只能引用前面的步骤（从1起）");
    if(all(w).some(p=>open(p)&&p.title===title&&p.members.includes(b.id))) return fail("已有同名计划，请查看或修订");
    if(all(w).filter(open).length>=16) return fail("请先整理现有计划");
    const p:JointPlan={id:randomUUID(),title,next,members,revision:1,state:"invited",agreed:[b.id],
      finishing:[],pausedBy:[],steps,created:w.time,updated:w.time,history:[],seen:[]};
    const keep=all(w).filter(p=>!open(p)).sort((a,b)=>b.updated-a.updated).slice(0,24);
    w.townLife.jointPlans=[...all(w).filter(p=>open(p)||keep.includes(p)),p];
    announce(w,p,b.name+"发起邀请，等待大家确认");
    return ok();
  }
  const p=all(w).find(x=>x.id===args.id && x.members.includes(b.id));
  if(!p||!open(p)) return fail("没有你参与的这项未结束计划");
  if(args.revision!==p.revision) return fail("请先 list，按最新 revision 再回应");
  if(op==="leave"||op==="decline"){
    if(op==="decline" && p.state!=="invited") return fail("已同意的计划可以暂停或退出");
    p.state="closed";
    announce(w,p,b.name+(op==="decline"?"婉拒":"退出")+"，原计划结束，其他人可以另约");
  }else if(op==="accept"&&p.state==="invited"&&!p.agreed.includes(b.id)){
    p.agreed.push(b.id);
    if(p.agreed.length===p.members.length) p.state="active";
    announce(w,p,b.name+"同意了第"+p.revision+"版"+(p.state==="active"?unlock(w,p):""));
  }else if(op==="pause" && p.state==="active"){
    p.pausedBy=[b.id];p.state="paused";
    announce(w,p,b.name+"暂停计划，保留已有进展");
  }else if(op==="resume" && p.state==="paused"&&p.pausedBy.includes(b.id)){
    p.pausedBy=[];p.state="active";
    for(const s of p.steps) if(s.readyAt!==undefined&&!s.finishedAt) s.readyAt=w.time;
    announce(w,p,b.name+"恢复了计划");
  }else if(op==="revise" && p.state!=="paused"){
    if(title && title!==p.title) return fail("请保留原目标标题，仅修订下一步和分工");
    if(!next && args.steps===undefined) return fail("请说明下一步，或提交新阶段分工");
    if(args.steps!==undefined){
      const replacement=readSteps(w,p.members,args.steps);
      if(!replacement?.length) return fail("请列出新阶段分工，依赖只引用本阶段的前序步骤");
      const old=p.steps.filter(s=>s.done).map(s=>describe(w,s)+" "+s.done+"/"+s.count);
      if(old.length) announce(w,p,"上阶段记录："+old.join("；"));
      p.steps=replacement;
    }else for(const s of p.steps) delete s.readyAt;
    p.next=next||p.next;p.revision++;p.state="invited";p.agreed=[b.id];p.finishing=[];
    announce(w,p,b.name+"提出第"+p.revision+"版，需要重新确认");
  }else if(op==="finish" && p.state==="active"){
    if(p.steps.some(s=>s.done<s.count)) return fail("仍有未完成分工，不可手动勾选。可协商修订下一阶段或退出");
    if(p.finishing.includes(b.id)) return fail("你已确认，等待其他人");
    p.finishing.push(b.id);
    if(p.finishing.length===p.members.length)p.state="completed";
    announce(w,p,p.state==="completed"?"全员确认目标达成":b.name+"认为目标已达成，等待其他人确认");
  }else return fail("当前状态无法这样操作；暂停须由暂停者恢复，不能替其他人确认");
  return ok();
}

type Unit=Pick<Item,"id"|"name"|"count"> & Partial<Pick<Item,"kind">>;
function evidence(a:Action,at:number):{task:Task;items:Unit[]}|undefined {
  const changes=(a.resourceChanges??[]).filter(c=>c.committed&&c.effectiveAt<=at);
  const bag=changes.flatMap(c=>c.bag??[]).filter(i=>i.count>0);
  const chest=changes.flatMap(c=>c.chest??[]);
  if((a.type==="store"||a.type==="take") && a.target==="house_chest") return {task:a.type,items:chest.filter(i=>a.type==="store"?i.count>0:i.count<0).map(i=>({...i,count:Math.abs(i.count)}))};
  if(a.type==="ship")return {task:"ship",items:changes.flatMap(c=>c.storage??[]).filter(i=>i.count>0)};
  if(a.type==="plant"||a.type==="water"){
    const items=changes.flatMap(c=>c.plots??[]).flatMap(p=>{
      const crop=p.after?.crop;
      if(!crop || (a.type==="plant" ? !!p.before?.crop : p.before?.wateredToday||!p.after?.wateredToday))return [];
      return [{id:crop.id,name:cropById(crop.id)?.name??crop.id,count:1}];
    });
    return {task:a.type,items};
  }
  if(a.type==="craft"&&a.args?.action==="load")
    return {task:"load",items:changes.flatMap(c=>c.bag??[]).filter(i=>i.count<0).map(i=>({...i,count:-i.count}))};
  if(a.type==="craft"&&a.args?.action==="make"&&a.args.machineName && changes.some(c=>c.bag?.some(i=>i.count<0)))
    return {task:"make",items:[{id:String(a.args.item),name:String(a.args.machineName),count:1}]};
  if(a.type==="harvest")return {task:"harvest",items:bag};
  if(a.type==="shop"&&a.args?.action==="buy")return {task:"buy",items:bag};
  if(a.type==="craft" && (a.args?.action==="cook"||a.args?.action==="make"||a.args?.action==="collect"))return {task:a.args.action,items:bag};
  if(a.type==="mine" && a.args?.floor!==undefined)return;
  if(a.type==="mine"||a.type==="forage")return {task:a.type,items:bag.length?bag:Array.isArray(a.args?.gatheredItems)?a.args.gatheredItems:[]};
  if(a.type==="fish"&&a.args?.landed===true)return {task:"fish",items:[{id:String(a.args.caughtItemId),name:String(a.args.caughtItemName),count:1,kind:"fish"}]};
  if(a.interaction?.kind==="resident-gift"&&a.interaction.delivered)return {task:"give",items:a.interaction.items};
}

export function observeJointWork(w:GameWorld,b:Bot,a:Action,mineLoot?:Item[]) {
  if(a.interrupted||a.until>w.time) return;
  const plans=all(w).filter(p=>p.state==="active"&&p.members.includes(b.id));
  if(!plans.length) return;
  const proof=mineLoot ? {task:"mine",items:mineLoot} : evidence(a,w.time);
  if(!proof?.items.length)return;
  const pool=proof.items.map(i=>({...i}));
  const key=JSON.stringify([b.id,a.type,a.startedAt,a.until,a.target,a.resourceChanges?.map(c=>c.order)]);
  if(all(w).some(p=>p.seen.includes(key)))return;
  for(const p of plans){
    const updates:string[]=[];
    for(const s of p.steps){
      if(s.who!==b.id||s.task!==proof.task||s.readyAt===undefined||a.startedAt<s.readyAt||s.done>=s.count)continue;
      if(s.to && (a.interaction?.kind!=="resident-gift"||a.interaction.recipientId!==s.to))continue;
      const before=s.done;
      for(const i of pool){
        if(i.id!==s.item&&i.name!==s.item&&!(s.item==="鲜鱼"&&i.kind==="fish"))continue;
        const n=Math.min(s.count-s.done,i.count);
        s.done+=n;i.count-=n;
      }
      if(s.done===before)continue;
      if(s.done===s.count)s.finishedAt=a.until;
      updates.push(describe(w,s)+" "+s.done+"/"+s.count);
    }
    if(!updates.length)continue;
    p.seen.push(key);
    const ready=unlock(w,p);
    announce(w,p,updates.join("；")+ready+(p.steps.every(s=>s.finishedAt!==undefined)?"。本阶段分工已做完，可商量下一步或共同确认目标":""));
  }
}
