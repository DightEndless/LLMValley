import {draftDiary} from "../core/diary.ts";
import {formatClock} from "../core/time.ts";
import assert from "node:assert/strict";
import {test} from "node:test";
import {makeWorld,makeBot} from "../data/init-world.ts";
import {GameWorld,ActionPlan} from "../core/world.ts";
import {buildLiveContext} from "../agent/context.ts";
import {activeToolSchemas} from "../agent/loop.ts";
import {executeTool} from "../agent/tools.ts";
import {availableShows,episode,playing,tvNotice} from "../core/television.ts";
import {kitchenShows} from "../data/kitchen-shows.ts";
import {cropById} from "../data/game-data.ts";
import {itemStack,catalogItem} from "../data/items.ts";
import {CULINARY_RECIPES,normalizePantry} from "../core/culinary.ts";
import {serializeWorld,deserializeWorld} from "../core/save.ts";
import {existsSync} from "node:fs";
const persona={name:"小禾",background:"",traits:[],speechStyle:"自然",likes:[],dislikes:[]};
const options={agent:async()=>({nextWakeIn:720}),lookaheadMinutes:0};

test("出门转转：年轮之梦首播前不可点播，隔天能重看离场规则",()=>{
  const w=fresh().w;
  const b=w.bots.get("bot_1")!;
  const replay={action:"replay",episode:"out_dream"};
  w.day=21;
  assert.equal(episode(w,b,replay),undefined);
  w.day=22;
  const show=episode(w,b,{channel:"outing"})!;
  assert.equal(show.id,"out_dream");
  assert.match(show.body,/二阶.*四阶.*每人每天只能进一次.*最后一人.*明天/);
  w.day++;
  assert.deepEqual(episode(w,b,replay),show);
});

function fresh(){
  const d=makeWorld({botPersona:persona});
  d.queue=[];d.npcs.clear();
  d.bots.set("b",makeBot({id:"b",persona:{...persona,name:"阿青"}}));
  const w=new GameWorld(d,options);
  for(const b of w.bots.values()){
    b.position={map:"house",x:7,y:3};
    b.bag=[{id:"bread",name:"面包",kind:"food",count:2}];
    b.hunger=30;b.energy=20;
  }
  const a=w.bots.get("bot_1")!,b=w.bots.get("b")!;
  function watch(args:Record<string,unknown>,bot=a){
    const plan=new ActionPlan(w.time);
    const result=executeTool({world:w,bot,plan},"watch_tv",args);
    for(const action of plan.actions)w.schedule({type:"action_done",bot:bot.id,action,at:action.until});
    return {result,plan};
  }
  const start=w.time;
  async function tick(minutes:number){
    const at=start+minutes;
    w.schedule({type:"weather_change",at,weather:w.weather});
    while(w.queue.length&&w.queue[0]!.at<=at)await w.step();
  }
  return {a,b,w,watch,tick};
}
test("早餐和厨房节目同时开始，吃完继续看，播完才学会",async()=>{
  const {a,b,w,watch,tick}=fresh();
  assert.match(tvNotice(w,a),/白米饭/);
  const {plan}=watch({channel:"kitchen",food:"面包"});
  assert.equal(plan.cursor-w.time,10);
  assert.equal(a.bag[0]?.count,1);
  await tick(0);await tick(5);
  assert.equal(playing(a.currentAction,w.time)?.id,"steamed_rice");
  assert.ok(!a.learnedRecipes?.includes("steamed_rice"));
  await tick(10);
  assert.ok(a.learnedRecipes?.includes("steamed_rice"));
  assert.ok(!b.learnedRecipes?.includes("steamed_rice"));
  assert.doesNotMatch(tvNotice(w,a),/白米饭/);
});
test("天气播完继续吃，不占用屏幕",async()=>{
  const {a,b,w,watch,tick}=fresh();
  const {plan}=watch({channel:"weather",food:"bread"});
  assert.equal(plan.cursor-w.time,5);
  await tick(0);await tick(1);
  assert.equal(a.currentAction?.type,"eat");
  assert.equal(playing(a.currentAction,w.time),undefined);
  const shows=w.logs.filter(l=>l.text.includes("看完《明日天气》"));
  assert.equal(shows.length,1);
  const show=shows[0]!;
  assert.match(show.text,/^看完《明日天气》：今天.*明天是/);
  const entry=formatClock(show.at)+" "+show.text;
  for(const lines of [a.todayLog,draftDiary(w,a).events]){
    assert.deepEqual(lines?.filter(s=>s.includes("看完《明日天气》")),[entry]);
  }
  assert.ok(watch({channel:"kitchen"},b).result.ok);
  await tick(5);
  assert.equal(a.currentAction,undefined);
});
test("自然频道按实际收看时长跨进食结算恢复",async()=>{
  const {a,watch,tick}=fresh();
  watch({channel:"nature",minutes:17,food:"bread"});
  const energy=a.energy;
  await tick(0);await tick(5);assert.equal(a.energy,energy);
  await tick(6);assert.equal(a.energy,energy+1);
  await tick(17);assert.equal(a.energy,energy+2);
});
test("共看约定：坐在一起九分钟不算，同看最后一分钟完成",async()=>{
  const {w,a,b,watch,tick}=fresh();
  const act=(bot:typeof a,args:Record<string,unknown>)=>executeTool({bot,world:w,plan:new ActionPlan(w.time)},"shared_activity",args);
  assert.ok(act(a,{action:"propose",title:"一起看电视",kind:"gathering",watch_together:true,
    participants:[b.id],starts_at:w.time,ends_at:w.time+30}).ok);
  const event=w.townLife.sharedActivities![0]!;
  const ref={id:event.id,revision:event.revision};
  assert.ok(act(b,{...ref,action:"accept"}).ok);
  assert.ok(act(a,{...ref,action:"schedule"}).ok);
  await tick(0);
  assert.ok(watch({channel:"kitchen"},a).result.ok);
  await tick(9);
  assert.equal(event.status,"active");
  b.position.x=6;
  assert.ok(watch({action:"join",food:"面包"},b).result.ok);
  await tick(9);
  await tick(10);
  assert.equal(event.status,"completed");
});

test("中途一起看：赶上最后一分钟，节目不延长，边吃边学",async()=>{
  const {w,a,b,watch,tick}=fresh();
  b.position.x=6;
  assert.ok(!watch({action:"join"},b).result.ok);
  assert.ok(watch({channel:"kitchen"},a).result.ok);
  await tick(9);
  const joined=watch({action:"join",food:"面包"},b);
  assert.equal(joined.result.观看分钟,1);
  assert.equal(joined.plan.actions.at(-1)?.args?.tvUntil,w.time+1);
  assert.ok(!b.learnedRecipes?.length);
  await tick(9);
  await tick(10);
  assert.ok(b.knowledge.has("tv:steamed_rice"));
  assert.ok(b.learnedRecipes?.includes("steamed_rice"));
  assert.equal(playing(b.currentAction,w.time),undefined);
  assert.equal(b.currentAction?.type,"eat");
});
test("同台分座，不能抢台；无食物不出发",()=>{
  const {a,b,watch}=fresh();
  b.position.x=6;
  assert.ok(!watch({channel:"weather",food:"不存在"},b).result.ok);
  assert.equal(b.position.x,6);
  assert.ok(watch({channel:"kitchen"},a).result.ok);
  assert.ok(!watch({channel:"nature"},b).result.ok);
  assert.equal(watch({channel:"kitchen"},b).plan.actions.at(-1)?.args?.seatX,6);
});
test("固定首播和回看，21 道新菜与图标",()=>{
  assert.equal(CULINARY_RECIPES.length,56);
  assert.equal(kitchenShows.length,21);
  assert.ok(!availableShows(28).some(e=>e.id==="automation"));
  assert.ok(availableShows(29).some(e=>e.id==="automation"));
  for(const e of availableShows(200)){
    if(e.icon)assert.ok(existsSync("assets/items/"+e.icon+".png"),e.icon);
    if(e.recipe)assert.ok(CULINARY_RECIPES.some(r=>r.id===e.recipe));
  }
});

test("从农场回家看回放，再走到灶台用一份水稻做饭",async()=>{
  const {a,w,watch,tick}=fresh();
  a.position={map:"farm",x:25,y:12};
  a.bag=[{id:"rice",name:"水稻",kind:"crop",count:1}];
  const {plan,result}=watch({action:"replay",episode:"steamed_rice"});
  assert.ok(result.ok,String(result.error));
  assert.equal(plan.actions[0]?.type,"go");
  assert.ok(result.电视节目);
  await tick(0);await tick(plan.cursor-w.time);
  const cooked=executeTool({world:w,bot:a,plan:new ActionPlan(w.time)},"craft",{action:"cook",item:"白米饭"});
  assert.ok(cooked.ok,String(cooked.error));
  assert.equal(a.bag[0]?.id,"steamed_rice");
});

test("预报存档后次晨兑现；观看中断不解锁",async()=>{
  const {a,w,watch,tick}=fresh();
  const {plan}=watch({channel:"kitchen"});
  plan.actions[0]!.interrupted=true;
  await tick(10);
  assert.ok(!a.learnedRecipes?.includes("steamed_rice"));
  watch({channel:"weather"});
  await tick(11);
  const predicted=w.townLife.forecast?.weather;
  assert.ok(predicted);
  w.schedule({type:"day_end",day:w.day,at:1440});
  const restored=new GameWorld(deserializeWorld(serializeWorld(w)),options);
  while(restored.day===1)assert.ok(await restored.step());
  assert.equal(restored.day,2);
  const events=restored.bots.get(a.id)!.diary.at(-1)!.events!;
  const forecast=events.filter(line=>line.includes("明日天气"));
  assert.equal(forecast.length,1);
  assert.match(forecast[0]!,/^\d\d:\d\d 看完《明日天气》：今天.*明天是/);
  assert.deepEqual(restored.weather,predicted);
});

test("每道电视料理都能从真实材料制作",()=>{
  const {w,a}=fresh();
  for(const d of kitchenShows){
    a.learnedRecipes=[d.id];
    a.bag=d.ingredients.map(([id])=>{
      const crop=cropById(id!);
      return itemStack(crop?{id:id!,name:crop.name,kind:"crop"}:catalogItem(id!)!,1);
    });
    w.farm.pantry=normalizePantry({salt:10,oil:{0:10},sugar:10,vinegar:10});
    const r=executeTool({world:w,bot:a,plan:new ActionPlan(w.time)},"craft",{action:"cook",item:d.name});
    assert.ok(r.ok,d.name+":"+r.error);
    assert.ok(a.bag.some(i=>i.id===d.id));
  }
});

test("经过农舍用掉首播提醒后，室内仍能看见节目，室外和聊天不重复提醒",()=>{
  const {a,w}=fresh();
  const intro=buildLiveContext(a,w);
  assert.match(intro,/【客厅】.*今天首播.*白米饭/);
  a.lastTvNoticeDay=w.day;
  const home=buildLiveContext(a,w);
  assert.match(home,/【客厅】.*边吃边看.*白米饭/);
  assert.doesNotMatch(home,/今天首播|米淘好/);
  assert.doesNotMatch(buildLiveContext(a,w,{chatOnly:true}),/【客厅】/);
  a.position={map:"farm",x:25,y:12};
  assert.doesNotMatch(buildLiveContext(a,w),/【客厅】/);
  for(const name of ["eat","nap"])assert.match(activeToolSchemas(w,false).find(s=>s.function.name===name)!.function.description,/watch_tv/);
});

test("eat 可选当天频道或回放，失败不扣餐，普通吃饭不变",async()=>{
  for(const opt of [{channel:"kitchen"},{episode:"白米饭"}]){
    const {a,w,tick}=fresh();
    const plan=new ActionPlan(w.time);
    const eat=(extra:Record<string,unknown>)=>executeTool({world:w,bot:a,plan},"eat",{item:"面包",...extra});
    assert.match(buildLiveContext(a,w),/家常厨房.*水稻.*看完学会食谱/);
    assert.equal(eat({channel:"workshop"}).ok,false);
    assert.equal(eat({channel:"weather",episode:"白米饭"}).ok,false);
    assert.equal(a.bag[0]?.count,2);
    assert.equal(eat(opt).scheduled,true);
    assert.equal(plan.cursor-w.time,10);
    assert.equal(a.bag[0]?.count,1);
    for(const action of plan.actions)w.schedule({type:"action_done",bot:a.id,action,at:action.until});
    await tick(0);await tick(10);
    assert.ok(a.learnedRecipes?.includes("steamed_rice"));
    const next=new ActionPlan(w.time);
    assert.ok(executeTool({world:w,bot:a,plan:next},"eat",{item:"面包"}).ok);
    assert.equal(next.cursor-w.time,5);
    assert.equal(playing(next.actions[0]),undefined);
  }
});
