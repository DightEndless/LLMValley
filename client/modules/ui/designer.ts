import {apiFetch} from "../api-client.ts";
import {patterns,slots,validate,type Garment,type CustomSlot} from "../character/pattern.ts";
import type {Appearance} from "../character/skeleton.ts";
import {createResidentPreview} from "./resident-preview.ts";
import {proofLabels} from "../character/design-brief.ts";

async function request(data:object,signal?:AbortSignal){
  const res=await apiFetch("/api/designer",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal});
  const result=await res.json();
  if(!res.ok)throw Error(result.error??"设计服务不可用");
  return result;
}

export function designerPanel(current:()=>Appearance,equip:(p:Garment)=>void,studio?:{
  bot:()=>string|undefined;slot:HTMLSelectElement;idea:HTMLInputElement;
}){
  const root=document.createElement("details");
  root.className="designer";
  const summary=document.createElement("summary");
  summary.textContent=studio?"语花 · 请克莱儿设计":"AI 服饰设计";
  root.append(summary);
  const idea=studio?.idea??document.createElement("input"),slot=studio?.slot??document.createElement("select");
  if(!studio){
    for(const [id,label] of Object.entries(slots))slot.add(new Option(label,id));
    idea.placeholder="想做什么？例如雨后青苔色的小披肩";idea.maxLength=280;
    slot.ariaLabel="制作部位";idea.ariaLabel="设计需求";
    root.append(slot,idea);
  }
  const preset=document.createElement("select");
  preset.ariaLabel="设计模型预设";
  const rounds=document.createElement("select");
  rounds.ariaLabel="设计精度与调用上限";
  for(const [i,label] of ["节省 · 1 次，仅文字","标准 · 最多 2 次，需视觉模型","精雕 · 最多 3 次，需视觉模型"].entries())rounds.add(new Option(label,String(i+1)));
  const strip=document.createElement("img");
  strip.alt="试样 · "+proofLabels.join("、");strip.hidden=true;
  const hint=document.createElement("p"),msg=document.createElement("p"),info=document.createElement("div");
  msg.role="status";
  const btn=(label:string,fn:()=>void)=>{
    const b=document.createElement("button");b.type="button";b.className="hud-btn";b.textContent=label;b.onclick=fn;return b;
  };
  let pending:AbortController|undefined;
  const make=btn("搭建并试穿",async()=>{
    if(pending){pending.abort();return}
    const fit=structuredClone(current()),botId=studio?.bot();
    if(!idea.value.trim()){msg.textContent="先写下你的想法吧。";idea.focus();return}
    const count=Number(rounds.value),model=preset.value,part=slot.value,text=idea.value;
    pending=new AbortController();
    make.textContent="停止";
    try{
      let candidate=structuredClone(fit),png:string|undefined,last:Garment|undefined,notice="";
      for(let i=0;i<count;i++){
        if(i>0 && (!root.isConnected || (studio&&!root.closest(".open")) || botId!==studio?.bot() || JSON.stringify(current())!==JSON.stringify(fit))) break;
        msg.textContent=i?"正在看图修整 · 第 "+(i+1)+" 稿":"正在搭建试样…";
        try{
          const result=await request({action:"make",preset:model,idea:text,slot:part,fit:candidate,png},pending.signal);
          if(pending.signal.aborted)return;
          if(result.approved&&last){notice="九格复核通过，保留当前稿。";break}
          const p=validate(result.piece);
          candidate.outfit.customParts=patterns({...candidate.outfit.customParts,[p.slot]:p});
          last=p;
          png=renderProof(candidate);
          if(!png){notice="设备无法出图，已省去视觉修整。";break}
        }catch(e){
          if(!last||pending.signal.aborted)throw e;
          notice="修整未完成，保留上一稿："+(e as Error).message;break;
        }
      }
      if(!last || !root.isConnected || (studio&&!root.closest(".open")) || botId!==studio?.bot() || JSON.stringify(current())!==JSON.stringify(fit)){
        msg.textContent="试穿对象或穿搭已改变，未自动穿上。";return;
      }
      equip(last);
      strip.hidden=!png;
      if(png)strip.src="data:image/png;base64,"+png;
      msg.textContent="已试穿「"+last.name+"」。"+(notice||"写下修改意见，再点搭建即可改款。");
    }catch(e){msg.textContent=pending.signal.aborted?"已停止，发出的请求仍可能计费。":(e as Error).message}
    finally{pending=undefined;make.textContent="搭建并试穿"}
  });
  const cost=document.createElement("p");
  cost.textContent="发送需求与外观。视觉档另发九格试穿图，检查动作和不同体型，合格即停。按实际请求计 API 费用。不占居民限额。"+(studio?"试穿免费，保存时结算。":"建镇不耗金币或材料。");
  root.append(preset,rounds,cost,make);
  if(!studio)root.append(btn("卸下此部位",()=>{
    const parts=patterns(current().outfit.customParts);
    delete parts[slot.value as CustomSlot];
    current().outfit.customParts=parts;
    root.dispatchEvent(new Event("undress"));
    strip.hidden=true;msg.textContent="已卸下所选部位。";
  }));
  root.append(msg,strip,hint,info);
  let seq=0;
  let session:string|undefined;
  let previousBot:string|undefined;
  async function refresh(allow?:string){
    if(!root.open)return;
    const epoch=++seq,botId=studio?.bot();
    if(botId!==previousBot){
      msg.textContent="";strip.hidden=true;previousBot=botId;
    }
    make.disabled=!pending;
    info.replaceChildren();hint.textContent="正在读取设计预设…";
    try{
      const r=await request({action:allow===undefined?"info":"allow",session,botId,preset:allow,rounds:Number(rounds.value)});
      if(epoch!==seq||botId!==studio?.bot())return;
      session=r.session;
      const last=preset.value;
      preset.replaceChildren();
      for(const p of r.presets)preset.add(new Option(p.name+" · "+p.model,p.id));
      if(r.presets.some((p:{id:string})=>p.id===last))preset.value=last;
      else if(r.allowed)preset.value=r.allowed;
      make.disabled=!pending&&!preset.value;
      hint.textContent=preset.value?"":"请先在模型设置中保存一个预设。";
      if(!studio)return;
      const permission=document.createElement("p");
      permission.textContent=(r.resident??"当前居民")+" · 本次进镇 · "+(r.allowed?"已允许自主下单（"+(r.presets.find((p:{id:string})=>p.id===r.allowed)?.name??"预设已移除")+"）":"未授权自主下单")+" · 全镇今日调用 "+r.count+"/10";
      info.append(permission);
      if(r.allowed)permission.textContent+=" · 每轮最多 "+r.rounds+" 次";
      if(r.allowed||preset.value)info.append(btn(r.allowed?"撤销自主委托":"允许此居民自主付费委托",()=>void refresh(r.allowed?"":preset.value)));
      info.append(btn("刷新",()=>void refresh()));
      for(const o of r.orders){
        const line=document.createElement("p");
        line.textContent=o.state+" · "+(o.name||o.idea)+" → "+o.recipient+" · 第 "+o.version+" 稿 "+(o.reason??"");
        info.append(line);
      }
      for(const raw of Object.values(r.garments)){
        const p=validate(raw);
        info.append(btn("试穿 · "+p.name,()=>equip(p)));
      }
    }catch(e){hint.textContent=(e as Error).message}
  }
  root.ontoggle=()=>void refresh();
  return {root,refresh};
}

function renderProof(fit:Appearance){
  const preview=createResidentPreview();
  try{return preview.snapshot(fit,true)?.split(",")[1]}
  finally{preview.dispose()}
}
let nextProof=0;
export async function submitProof(){
  if(Date.now()<nextProof)return;
  nextProof=Infinity;
  try{
    const {id,version,fit,piece,session}=await request({action:"pending"});
    if(!id)return;
    const p=validate(piece);
    fit.outfit.customParts=patterns({...fit.outfit.customParts,[p.slot]:p});
    const png=renderProof(fit);
    if(png)await request({action:"proof",id,version,png,session});
  }catch{ /* No WebGL or offline: the resident sees a text-only review. */ }
  finally{nextProof=Date.now()+8000}
}
