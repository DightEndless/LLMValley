import {reflected} from "../../client/modules/character/reflection.ts";
import type {Appearance} from "../../client/modules/character/skeleton.ts";
import {randomUUID} from "node:crypto";
import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {userData} from "../user-data.ts";
import {makeLLMCaller,type LLMCaller} from "../ai/llm.ts";
import {normalizeAppearance,validateAppearance,type StoredAppearance} from "../character/appearance.ts";
import {orders,permissions,status,proofs,quality} from "../core/tailoring.ts";
import {brief,proofLabels} from "../../client/modules/character/design-brief.ts";
import {parsePattern,patterns,slots,type CustomSlot,type Garment} from "../../client/modules/character/pattern.ts";
import type {ServerState} from "./web.ts";

export function budget(path=join(userData,"saves/.tailor/requests.json"),reserve=false){
  const date=new Date().toDateString();
  let count=0;
  if(existsSync(path)){
    const record=JSON.parse(readFileSync(path,"utf8"));
    if(!Number.isSafeInteger(record.count)||record.count<0)throw Error("请检查设计用量记录");
    if(record.date===date)count=record.count;
  }
  if(reserve){
    if(count>=10)throw Error("今天已用完 10 次自主请求，明天可申请返修");
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path+".tmp",JSON.stringify({date,count:++count}));
    renameSync(path+".tmp",path);
  }
  return count;
}

export async function buildPiece(call:LLMCaller,fit:StoredAppearance,slot:CustomSlot,idea:string,old?:Garment,note?:string,image?:string){
  if(!Object.hasOwn(slots,slot)||!idea.trim()||idea.length>500)throw Error("请填写设计要求和部位");
  const visible=reflected(fit as unknown as Appearance);
  const outfit=visible.outfit;
  const {body,proportion,stretch,skin}=visible;
  if(body!=="human")throw Error("目前只支持人形试衣，请先切回人形");
  const {hairStyle,hairColor,top,bottom,headwear,backAcc,tailAcc,topColor,bottomColor}=outfit;
  const review=!!image&&!!old;
  const content=[brief(slot,idea),"只搭建可拆件。参考收件人的尺寸和底装，避开翼尾、脸、工具手。主轮廓、包边和扣饰有层次。",
    JSON.stringify({body,proportion,stretch,skin,hairStyle,hairColor,top,bottom,headwear,backAcc,tailAcc,topColor,bottomColor}),
    old?"当前稿："+JSON.stringify(old)+(note?"。要求："+note:""):"",
    review?'视觉复核：九格从左到右、从上到下为 '+proofLabels.join("、")+'。前七格为收件人，后两格只检查体型兼容。检查需求、轮廓与背面接缝、眼部遮挡、迈步拖地和浇水时袖口穿手。只修本件造成的问题，保留已合格的造型和配色。需要返工就返回修好的完整图纸 JSON；若已合格则例外，只返回 {"approved":true}，不要重画。':""].join("\n");
  const reply=await call({messages:[{role:"user",content,...(image?{images:[{mimeType:"image/png" as const,data:image}]}:{})}],tools:[]});
  const text=reply.content??"";
  if(review && /^\s*\{\s*"approved"\s*:\s*true\s*\}\s*$/.test(text))return old;
  const g=parsePattern(text);
  if(g.slot!==slot)throw Error("模型交回了错误部位");
  patterns({...patterns(outfit.customParts),[slot]:g});
  if(!g.boxes.some(([,x,y,z,w,h,d])=>Math.abs(x)-w/2<=6&&y-h/2<=10&&y+h/2>=-1&&Math.abs(z)-d/2<=5))
    throw Error("试样离身体太远，请修改附着位置");
  return g;
}

function designer(s:ServerState,id:string,signal:AbortSignal):LLMCaller{
  const c=s.llmConfig,p=c.presets?.find(p=>p.id===id);
  if(!p?.model)throw Error("请先在模型设置中保存设计预设");
  const apiKey=p.apiKey||c.apiKey,baseURL=p.baseURL||(p.protocol==="openai-compatible"?c.baseURL:"");
  if(!apiKey||(p.protocol==="openai-compatible"&&!baseURL))throw Error("请补全设计预设的接口与密钥");
  const call=makeLLMCaller({...p,baseURL,apiKey,maxTokens:p.maxTokens??8192},signal);
  return async req=>{
    const r=await call(req);
    if(r.usage)s.recordUsage(r.usage);
    return r;
  };
}

const sessions=new WeakMap<ServerState["world"],string>();
function session(world:ServerState["world"]){
  if(!sessions.has(world))sessions.set(world,randomUUID());
  return sessions.get(world);
}
const busy=new WeakSet<ServerState>();
export function pump(s:ServerState,reserve=()=>budget(undefined,true)){
  const world=s.world;
  const list=orders(world);
  for(const {order:o} of list){
    if(o.state==="缝制" && o.ready<=world.time){
      if(o.reviews)o.reason="工时已满，未收到完整视觉复核，保留最近有效稿";
      o.state="待审";
    }
  }
  if(busy.has(s))return;
  const next=list.find(x=>x.order.state==="排队" || (x.order.state==="缝制" && x.order.reviews && proofs.has(x.order)));
  if(!next)return;
  const {bot,order:o}=next;
  const id=permissions.get(world)?.get(bot.id);
  const reviewing=o.state==="缝制";
  busy.add(s);
  o.state="搭建";
  const current=()=>s.world===world && o.state==="搭建";
  return (async()=>{
    try{
      if(!id)throw Error("需人类授权后返修");
      const rounds=quality.get(world)?.get(bot.id)??1;
      if(reviewing && rounds===1)throw Error("当前授权仅允许文字搭建");
      const call=designer(s,id,AbortSignal.timeout(95000));
      reserve();
      const result=await buildPiece(call,o.fit,o.slot,o.idea,o.piece,o.note,reviewing?proofs.get(o):undefined);
      if(!current())return;
      if(permissions.get(world)?.get(bot.id)!==id)throw Error("授权已变，未应用本次结果");
      // Approval keeps the same object, version and proof for the resident's final decision.
      if(reviewing && result===o.piece){
        o.reviews=0;
      }else{
        proofs.delete(o);
        if(reviewing)o.version++;
        o.reviews=reviewing?Math.max(0,Math.min(o.reviews??1,rounds-1)-1):rounds-1;
      }
      o.piece=result;
      o.state=world.time>=o.ready?"待审":"缝制";
    }catch(e){
      if(current()){
        o.reason=(e as Error).message.slice(0,120);
        if(reviewing && o.piece){
          o.reason="复核未完成，保留上一稿："+o.reason;
          o.reviews=0;
          o.state=world.time>=o.ready?"待审":"缝制";
        }else o.state="暂停";
      }
    }finally{busy.delete(s)}
  })();
}


export async function designerRequest(s:ServerState,data:Record<string,unknown>,signal:AbortSignal){
  const {world}=s;
  const bot=s.started?world.bots.get(String(data.botId)):undefined;
  const id=String(data.preset??"");
  if(data.action==="make"){
    if(!validateAppearance(data.fit).ok)throw Error("请检查试穿外观");
    const fit=normalizeAppearance(data.fit);
    const slot=String(data.slot) as CustomSlot;
    const old=patterns((fit.outfit as Record<string,unknown>).customParts)[slot];
    const idea=String(data.idea??"");
    const png=typeof data.png==="string" && /^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(data.png)?data.png:undefined;
    const piece=await buildPiece(designer(s,id,signal),fit,slot,idea,old,undefined,png);
    return {piece,approved:piece===old};
  }
  if(data.action==="proof"){
    const o=orders(world).find(({order})=>order.id===data.id)?.order;
    const png=String(data.png);
    if(data.session===session(world) && o && ["待审","缝制"].includes(o.state) && o.version===data.version && /^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(png)&&png.length<900000)proofs.set(o,png);
    return {};
  }
  if(data.action==="pending"){
    const o=orders(world).map(x=>x.order).find(o=>["待审","缝制"].includes(o.state) && o.piece&&!proofs.has(o));
    return o?{session:session(world),id:o.id,version:o.version,fit:o.fit,piece:o.piece}:{};
  }
  if(data.action==="allow"){
    if(!bot)throw Error("请先进镇并选择居民");
    if(data.session!==session(world))throw Error("小镇已切换，请刷新裁缝铺");
    const map=permissions.get(world)??new Map<string,string>();
    if(id){designer(s,id,signal);map.set(bot.id,id)}else map.delete(bot.id);
    const levels=quality.get(world)??new Map<string,number>();
    levels.set(bot.id,data.rounds===3?3:data.rounds===2?2:1);
    quality.set(world,levels);
    permissions.set(world,map);
    world.discardAllPrefetches();
    delete bot.dayFrozenPrefix;
  }
  return {session:session(world),resident:bot?.name,presets:s.llmConfig.presets?.map(({id,name,model})=>({id,name,model}))??[],
    rounds:bot?quality.get(world)?.get(bot.id):undefined,allowed:bot?permissions.get(world)?.get(bot.id):undefined,count:budget(),
    orders:bot?status(bot):[],garments:bot?.garments??{}};
}
