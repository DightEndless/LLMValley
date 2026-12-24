import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";



import { ActionPlan, GameWorld } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";




const persona = { name: "阿青", background: "", traits: [], speechStyle: "简短", likes: [], dislikes: [] };
const idle = async () => ({ nextWakeIn: 720 });
function fresh(count = 2) {
  const data = makeWorld({ botPersona: persona });
  data.queue = [];
  data.npcs.clear();
  for (let i = 2; i <= count; i++) data.bots.set(`bot_${i}`, makeBot({ id: `bot_${i}`, persona: { ...persona, name: i === 2 ? "阿梨" : "小禾" } }));
  for (const bot of data.bots.values()) bot.position = { map: "farm", x: 22, y: 12 };
  return new GameWorld(data, { agent: idle, lookaheadMinutes: 0 });
}

import { createResidentDiaryWriters } from "../ai/diary-writer.ts";
import { wateringSchedule } from "../core/watering-schedule.ts";
import { townUpdates } from "../agent/context.ts";
import { refreshDailyCommissions } from "../core/mailbox.ts";

test("交单回执跨日保留，旧便笺不能让委托重新开放",()=>{
  const w=fresh(), bot=w.bots.get("bot_2")!;
  bot.pocketNote="明天交委托";
  w.dailyCommissions=[{id:"test",npcId:"npc_03",npcName:"托比",itemId:"fish_silverside",itemName:"银汉鱼",itemKind:"fish",count:2,rewardGold:112,rewardFriendship:15,createdDay:1,expiresDay:2,completedAt:w.time+1,completedBy:"bot_1"}];
  assert.match(townUpdates(w,bot),/已安排交付/);
  w.time+=1440;
  w.day++;
  refreshDailyCommissions(w,w.day);
  assert.match(townUpdates(w,bot),/阿青已交付：托比的银汉鱼/);
});

test("农场同刻轮流安排，次日换人先选",async()=>{
  for(const day of [1,2]){
    const data=makeWorld({botPersona:persona});
    data.bots.set("bot_2",makeBot({id:"bot_2",persona:{...persona,name:"阿梨"}}));
    data.day=day;
    data.time=(day-1)*1440+360;
    data.queue=[];
    data.farm.plots.push({id:"field",map:"farm",area:"free",x:5,y:5,tilled:true,wateredToday:false,
      crop:{id:"parsnip",plantedAt:0,stage:1,daysWatered:1}});
    const order:string[]=[];
    const w=new GameWorld(data,{agent:async(bot,world,plan)=>{
      order.push(bot.id);
      if(order.length===2) assert.match(wateringSchedule(world,bot.id),/1号田/);
      plan.push({type:"water",minutes:13,desc:"给1号田浇水"});
      return {nextWakeIn:60};
    }});
    for(const b of w.bots.values()){
      b.position={map:"farm",x:22,y:12};
      w.schedule({type:"wakeup",bot:b.id,at:w.time});
    }
    await w.step();
    assert.deepEqual(order,day===1?["bot_1","bot_2"]:["bot_2","bot_1"]);
  }
});

test("满轮的旧档按名字传话会开新话题，指定旧话题则拒绝",()=>{
  const world=fresh(), bot=world.bots.get("bot_1")!, plan=new ActionPlan(world.time);
  world.townLife.threads.push({id:"old",participants:["bot_1","bot_2"],
    turns:Array.from({length:12},(_,i)=>({speakerId:i%2?"bot_2":"bot_1",text:"旧话",at:i,tone:"neutral",map:"farm"}))});
  assert.equal(executeTool({world,bot,plan},"talk",{thread_id:"old",text:"回话"}).ok,false);
  assert.ok(executeTool({world,bot,plan},"talk",{to:["阿梨"],text:"今天去湖边吗？"}).ok);
  const talk=plan.actions[0]!.interaction;
  assert.ok(talk?.kind==="talk" && talk.threadId!=="old" && talk.replyAt===undefined);
});

test("同刻双人和三人：未浇田不应串行等待整轮模型请求",async()=>{
  for(const count of [2,3]) for(const dry of [false,true]){
    const data=makeWorld({botPersona:persona});
    data.queue=[];
    for(let i=2;i<=count;i++) data.bots.set("bot_"+i,makeBot({id:"bot_"+i,persona:{...persona,name:"测试"+i}}));
    data.farm.plots=[{id:"field",map:"farm",area:"free",x:5,y:5,tilled:true,wateredToday:!dry,
      crop:{id:"parsnip",plantedAt:0,stage:1,daysWatered:1}}];
    const starts:number[]=[];
    let active=0,peak=0;
    const w=new GameWorld(data,{agent:async()=>{
      starts.push(Math.round(performance.now()-start));
      peak=Math.max(peak,++active);
      await new Promise(resolve=>setTimeout(resolve,600));
      active--;
      return {nextWakeIn:60};
    }});
    for(const b of w.bots.values()){
      b.position={map:"farm",x:22,y:12};
      w.schedule({type:"wakeup",bot:b.id,at:w.time});
    }
    const start=performance.now();
    await w.step();
    console.log({count,dry,starts,elapsed:Math.round(performance.now()-start),peak});
    assert.equal(starts.length,count);
    assert.equal(peak,count);
    assert.equal(active,0);
  }
});

test("最后一块地排完即可并行，时钟仍等两人决策结束",async()=>{
  const data=makeWorld({botPersona:persona});
  data.queue=[];
  data.bots.set("bot_2",makeBot({id:"bot_2",persona:{...persona,name:"阿梨"}}));
  data.farm.plots=[{id:"field",map:"farm",area:"free",x:5,y:5,tilled:true,wateredToday:false,
    crop:{id:"parsnip",plantedAt:0,stage:1,daysWatered:1}}];
  const order:string[]=[];
  const w=new GameWorld(data,{agent:async(bot,world,plan)=>{
    order.push(bot.id);
    if(bot.id==="bot_1"){
      world.farm.plots[0]!.wateredToday=true;
      plan.push({type:"water",minutes:13,desc:"给1号田浇水"});
      world.wateringPlanned(bot.id);
      await new Promise(resolve=>setImmediate(resolve));
      order.push("结束");
    } else assert.match(wateringSchedule(world,bot.id),/1号田/);
    return {nextWakeIn:60};
  }});
  for(const b of w.bots.values()){
    b.position={map:"farm",x:22,y:12};
    w.schedule({type:"wakeup",bot:b.id,at:w.time});
  }
  await w.step();
  assert.deepEqual(order,["bot_1","bot_2","结束"]);
});

test("小聚默认时地、到场等待和明确不等",()=>{
  const world=fresh(), bot=world.bots.get("bot_1")!;
  const run=(name:"shared_activity"|"go",args:Record<string,unknown>,who=bot)=>executeTool({world,bot:who,plan:new ActionPlan(world.time)},name,args);
  assert.ok(run("shared_activity",{action:"propose",kind:"gathering",participants:["bot_2"],title:"看种豆"}).ok);
  const a=world.townLife.sharedActivities!.at(-1)!;
  assert.equal(a.startsAt,world.time+30);
  assert.equal(a.endsAt,world.time+60);
  const ref={id:a.id,revision:a.revision};
  assert.ok(run("shared_activity",{...ref,action:"accept"},world.bots.get("bot_2")!).ok);
  assert.ok(run("shared_activity",{...ref,action:"schedule"}).ok);
  assert.equal(run("go",{activity_id:a.id}).等候分钟,40);
  assert.equal(run("go",{activity_id:a.id,wait_minutes:0}).等候分钟,0);
});
test("日记分清谈话和实际购买，感受仅引用真实行动",async()=>{
  for(const event of [1,2]){
    let seen="";
    const writer=createResidentDiaryWriters({caller:()=>async({messages})=>{
      assert.match(String(messages.at(-1)?.content),/1 谈话/);
      return {content:"买了饮料。\n@@"+JSON.stringify({event,text:"留到明天喝"}),toolCalls:[]};
    }});
    const text=await writer.diaryWriter({day:2,season:"spring",text:"",events:["17:00 我远程说：「想喝」","18:01 买了饮料"]},
      {name:"奇",id:"bot_1",reflect:r=>{seen=String(r.source)}});
    assert.equal(text,"买了饮料。");
    assert.equal(seen,event===1?"":"18:01 买了饮料");
  }
});
test("搭档看得到已排期的浇水，自己不重复显示",()=>{
  const w=fresh(), plan=new ActionPlan(w.time);
  const action=plan.push({type:"water",minutes:13,desc:"给1号田浇水"});
  w.schedule({type:"action_done",bot:"bot_1",action,at:action.until});
  assert.match(wateringSchedule(w,"bot_2"),/阿青.*1号田.*06:13/);
  assert.equal(wateringSchedule(w,"bot_1"),"");
});
