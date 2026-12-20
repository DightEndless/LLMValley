import type { PlanJournal } from "../../../src/render/plan-journal.ts";

type Resident = { id:string; planJournal?:PlanJournal; commitments?:Array<{id:string;withName:string;text:string;done:boolean;dueDay:number}> };
const esc=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const clock=(t:number)=>[Math.floor(t/60)%24,Math.floor(t%60)].map(x=>String(x).padStart(2,"0")).join(":");
const when=(t:number)=>"第 "+(Math.floor(t/1440)+1)+" 天 "+clock(t);
const status={proposed:"等待回应",accepted:"待排期",scheduled:"已约好",active:"进行中",cancelled:"已取消",completed:"已完成",missed:"未按约完成",expired:"已过期",declined:"已婉拒"};
const states={invited:"协商中",active:"进行中",paused:"已暂停",completed:"已达成",closed:"已结束"};
const heading=(title:string,tag:string)=>`<div class="pj-top"><b>${esc(title)}</b><span>${esc(tag)}</span></div>`;
const note=(text:string)=>text?`<div class="pj-note">${esc(text)}</div>`:"";
function step(s:{label:string;count:number;done:number},hint="",index?:number){
  const complete=s.done>=s.count;
  return `<li class="${complete?"is-done":hint==="可以接手"?"is-ready":""}"><i>${complete?"✓":index??"·"}</i><div>${esc(s.label)}${hint&&!complete?note(hint):""}</div><strong>${s.done} / ${s.count}</strong></li>`;
}
const section=(title:string,body:string)=>body?`<section class="pj-group"><h3>${title}</h3>${body}</section>`:"";

export function journalHTML(bot:Resident,day:number){
  const {goal,plans,dates}=bot.planJournal??{goal:undefined,plans:[],dates:[]};
  const history:{at:number;html:string}[]=[];
  const current=plans.map(p=>{
    const closed=p.state==="completed"||p.state==="closed";
    const wait=p.waiting.join("、");
    const hint=p.state==="paused"?wait+" 暂停了计划":p.state==="invited"?"等待 "+wait+" 确认":
      wait?"等待 "+wait+" 确认目标达成":p.steps.length&&p.steps.every(s=>s.done>=s.count)?"本阶段分工已完成，待商量下一步":"";
    const rows=p.steps.map(s=>step(s,p.state!=="active"?"":s.ready?"可以接手":"等待第 "+s.after.filter(i=>{const dep=p.steps[i-1];return dep&&dep.done<dep.count}).join("、")+" 步",s.number)).join("");
    const log=p.history.slice().reverse().map(h=>note(when(h.at)+"　"+h.text)).join("");
    const html=`<article>${heading(p.title,states[p.state])}${note(p.members.join("、")+"　·　第 "+(Math.floor(p.created/1440)+1)+" 天发起")}${!closed&&p.next?note("下一步："+p.next):""}
      ${rows?`<ol>${rows}</ol>`:""}${!closed?note(hint):note(p.history.at(-1)?.text??"")}<details data-log="${esc(p.id)}"><summary>计划记录 · ${p.history.length}</summary>${log}</details></article>`;
    if(closed){history.push({at:p.updated,html});return ""}
    return html;
  }).join("");
  const datesHTML=dates.slice().sort((a,b)=>a.start-b.start).map(a=>{
    const closed=["completed","cancelled","missed","expired","declined"].includes(a.status);
    const time=when(a.start)+"–"+(Math.floor(a.start/1440)===Math.floor(a.end/1440)?clock(a.end):when(a.end));
    const title=a.title==="一起碰面"?"和"+a.peers.join("、")+"碰面":a.title;
    const html=`<article>${heading(title,status[a.status])}${note(time+"　·　"+a.where+(a.title==="一起碰面"?"":"　·　"+a.peers.join("、")))}
      ${a.revision>1?note("改期 "+(a.revision-1)+" 次"+(a.changes.length?"，最初约在"+when(a.changes[0]!):"")):""}
      ${a.status==="proposed"&&a.pending.length?note("等待 "+a.pending.join("、")+" 回应"):""}
      ${a.work.length&&!a.summary?`<ol>${a.work.map(s=>step(s)).join("")}</ol>`:""}${note(a.summary??"")}</article>`;
    if(closed){history.push({at:a.end,html});return ""}
    return html;
  }).join("");
  const promises=(bot.commitments??[]).filter(c=>!dates.some(d=>"activity:"+d.id===c.id)).map(c=>{
    const html=`<article>${heading("与"+c.withName+"的约定",c.done?"已履约":(c.dueDay<day?"已过期 · ":"")+"第 "+c.dueDay+" 天")}${note(c.text)}</article>`;
    if(c.done){history.push({at:c.dueDay*1440,html});return ""}
    return html;
  }).join("");
  const live=section("最近想做的事",goal?`<article class="pj-goal">${heading(goal.title,"第 "+goal.startedDay+" 天起")}${note("下一步："+goal.next)}</article>`:"")+
    section("共同计划",current)+section("近期约定",datesHTML)+section("个人承诺",promises);
  return `<div class="plan-journal">${live||'<div class="pj-empty"><b>暂时没有新计划</b><p>居民定下目标、回应邀约或许下承诺后，会记在这里。</p></div>'}
    ${history.length?`<details class="pj-past" data-log="past"><summary>往日计划与约定 · ${history.length}</summary>${history.sort((a,b)=>b.at-a.at).map(h=>h.html).join("")}</details>`:""}</div>`;
}

const last=new WeakMap<HTMLElement,{owner:string;html:string}>();
export function showJournal(el:HTMLElement,bot:Resident,day:number){
  const html=journalHTML(bot,day), prev=last.get(el);
  const same=prev?.owner===bot.id && !!el.querySelector(".plan-journal");
  if(same&&prev.html===html)return;
  const scroll=same?el.scrollTop:0;
  const opened=new Set(same?[...el.querySelectorAll<HTMLDetailsElement>("details[open]")].map(d=>d.dataset.log):[]);
  el.innerHTML=html;
  for(const d of el.querySelectorAll<HTMLDetailsElement>("details"))d.open=opened.has(d.dataset.log);
  el.scrollTop=scroll;
  last.set(el,{owner:bot.id,html});
}
