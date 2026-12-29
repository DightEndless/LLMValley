import { dreamNotebook } from "../core/tree-dream.ts";
import {nutrientQuote,nutrientHint} from "../core/tree-nutrients.ts";
import {FISH,fishItem} from "../data/fish.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { makeWorld } from "../data/init-world.ts";
import { resolveMachineJob } from "../core/crafting.ts";
import { resourceItem } from "../data/items.ts";
import { GameWorld, ActionPlan } from "../core/world.ts";
import { executeTool } from "../agent/tools.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { ensureWorldTree, WORLD_TREE_POS, worldTreeCombatBonuses, worldTreeNurtureCost } from "../core/world-tree.ts";
import { chooseDream, dreamChoice, dreamOptions, writeDreamJournal, personalStats } from "../core/tree-dream.ts";
import { simulateTowerBattle, type PlayerCombatStats } from "../core/mine.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { simulatePartyEncounter } from "../core/party-expedition.ts";
import { WORLD_TREE_MONSTERS } from "../core/world-tree.ts";
test("养分轮换：五日边界、鱼获、加工与梦境例外",()=>{
  const samples=[resourceItem("apple",1).item,resourceItem("milk",1).item,fishItem(FISH[0]!),resourceItem("iron_bar",1).item,resourceItem("artisan_cheese",1).item];
  samples.forEach((item,i)=>{
    const normal=nutrientQuote(item,6+i*5);
    assert.ok(normal>0);
    for(const day of [1,5,26])assert.equal(nutrientQuote(item,day+i*5),2*normal);
  });
  assert.match(nutrientHint(25),/加工制品.*下期作物/);
  assert.equal(nutrientQuote(resourceItem("lumen_ore",1).item,16),320);
});

test("加工偏好按摞报价，只扣可售奶酪，溢额读档保留",()=>{
  const w=fresh(7),b=w.bots.get("bot_1")!;
  w.day=21;
  b.position={...WORLD_TREE_POS};
  b.wallet=50000;
  const cheese=resourceItem("artisan_cheese",1).item;
  b.bag=[{...cheese,nonSellable:true},{...cheese,unitPrice:250,count:79},{...cheese,count:5}];
  const visit=(action:string)=>executeTool({world:w,bot:b,plan:new ActionPlan(w.time,240)},"visit",
    {place:"世界树",action,items:[{item:"artisan_cheese",count:84}]});
  assert.match(JSON.stringify(visit("browse")),/500养分/);
  const result=visit("upgrade");
  assert.ok(result.ok,JSON.stringify(result));
  assert.deepEqual(b.bag.map(x=>[x.count,!!x.nonSellable]),[[1,true],[3,false]]);
  assert.equal(deserializeWorld(serializeWorld(w)).townProjects?.worldTree?.nutrientCredit,240);
});

import { buildContext, buildMemoryPrefix } from "../agent/context.ts";

async function complete(w:GameWorld,id:string,plan:ActionPlan){
  const action=plan.actions.at(-1)!;
  w.schedule({type:"action_done",at:action.until,bot:id,action});
  while(w.queue.some(e=>e.type==="action_done"&&e.action===action))assert.ok(await w.step());
  return action.desc ?? "";
}
test("世界树随入梦写手记，错误选项不落笔，撤离后仍保留",async()=>{
  const world=fresh(4),bot=world.bots.get("bot_1")!;
  let plan=new ActionPlan(world.time,240);
  const visit=(text:string,memo?:string)=>executeTool({world,bot,plan},"visit",{place:"世界树",action:"gather",text,memo});
  const tree=ensureWorldTree(world);
  const missing=executeTool({world,bot,plan},"visit",{place:"世界树",action:"gather"});
  assert.ok(!missing.ok && JSON.stringify(missing).includes(world.day+":enter"));
  assert.equal(plan.actions.length,0);
  assert.ok(!visit("bad","不应保存").ok);
  assert.ok(!tree.dreamJournals?.[bot.id]?.length);
  const body="先记下树洞口的光。";
  assert.ok(visit(world.day+":enter",body).ok);
  assert.equal(tree.dream,undefined);
  assert.ok(!tree.dreamJournals?.[bot.id]?.length);
  await complete(world,bot.id,plan);
  plan=new ActionPlan(world.time,240);
  assert.ok(!visit("bad","不应覆盖").ok);
  assert.ok(visit(world.day+":0:leave").ok);
  assert.ok(ensureWorldTree(world).dream?.run?.players[bot.id]);
  await complete(world,bot.id,plan);
  const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))),opts);
  const entries=ensureWorldTree(copy).dreamJournals![bot.id]!;
  assert.equal(entries.length,1);
  assert.equal(entries[0]!.text,body);
  assert.ok(entries[0]!.result);
});

for(const interrupted of [false,true]) test("撤离途中读档，材料仅完成时入包 interrupted="+interrupted,async()=>{
  const w=fresh(5),bot=w.bots.get("bot_1")!;
  bot.bag=[];
  chooseDream(w,bot,w.day+":enter");
  ensureWorldTree(w).dream!.run!.players[bot.id]!.cargo={root_dew:3};
  const plan=new ActionPlan(w.time,240);
  assert.ok(executeTool({world:w,bot,plan},"visit",{place:"世界树",action:"gather",text:w.day+":0:leave"}).ok);
  const action=plan.actions.at(-1)!;
  if(interrupted)action.interrupted=true;
  w.schedule({type:"action_done",at:action.until,action,bot:bot.id});
  const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),opts);
  const b=copy.bots.get(bot.id)!;
  assert.equal(b.bag.length,0);
  while(copy.queue.some(e=>e.type==="action_done"&&e.action.args?.action==="dream"))assert.ok(await copy.step());
  assert.equal(b.bag.find(i=>i.id==="root_dew")?.count??0,interrupted?0:3);
  assert.equal(!!ensureWorldTree(copy).dream?.run?.players[b.id],interrupted);
});
test("当地探索提示随地图切换，入井版本可直接提交",()=>{
  const w=fresh(5),b=w.bots.get("bot_1")!;
  for(const map of ["forest","beach","mountain"] as const){
    b.position={map,x:16,y:17};
    const context=buildContext(b,w);
    assert.ok(context.includes("forage(node="+map+")"),map);
    if(w.townLife.shallow)assert.match(context,/"choice":"enter","cycle":\d+,"revision":\d+/);
  }
});
test("入梦仍保留晨间记忆、农事便笺和同伴播报",()=>{
  const w=fresh(4),a=w.bots.get("bot_1")!;
  a.pocketNote="睡前收回风干架上的苹果";
  w.townLife.teammateFeed=[{day:w.day,at:w.time,botId:"bot_2",botName:"小言",text:"二号田刚浇完水"}];
  const morning=buildMemoryPrefix(a,w);
  const before=buildContext(a,w);
  assert.ok(chooseDream(w,a,w.day+":enter"));
  const after=buildContext(a,w);
  for(const input of [before,after]){
    assert.ok(input.startsWith(morning));
    assert.ok(input.includes(a.pocketNote));
    assert.ok(input.includes("二号田刚浇完水"));
  }
  assert.ok(after.includes("【年轮之梦】"));
  assert.ok(after.includes(dreamOptions(w,a)[0]!.key));
  console.log("日常与入梦输入 UTF-16 长度",before.length,after.length,after.length-before.length);
});

test("新增六种敌人的单人与合战均只结算一次，图鉴随档保存",()=>{
  for(const id of ["lantern_cap","twig_mantis","cloud_wool","prism_butterfly","hollow_doll","sun_hawk"])for(const n of [1,2]){
    const w=fresh(12),a=w.bots.get("bot_1")!,b=w.bots.get("bot_2")!;
    const m=WORLD_TREE_MONSTERS.find(x=>x.id===id)!;
    for(const bot of [a,b].slice(0,n))chooseDream(w,bot,w.day+":enter");
    const tree=ensureWorldTree(w),run=tree.dream!.run!;
    const step=m.zone.endsWith("树冠")?6:2;
    run.paths[step]=[{name:"测试岔道",enemy:id}];
    for(const p of Object.values(run.players))Object.assign(p,{step,pendingBlessing:undefined});
    if(n===2)assert.ok(chooseDream(w,b,dreamOptions(w,b).find(o=>o.key.includes(":wait:"))!.key));
    const pick=n===2?dreamOptions(w,a).find(o=>o.key.includes(":join:"))!:dreamOptions(w,a)[0]!;
    assert.ok(chooseDream(w,a,pick.key));
    assert.equal(chooseDream(w,a,pick.key),undefined);
    assert.equal(tree.dreamFauna![id]!.wins,1);
    assert.equal(Object.keys(tree.dreamFauna![id]!.visits).length,n);
    let drops=0;
    for(const p of Object.values(run.players)){
      assert.equal(p.dew,id==="hollow_doll"?5:3);
      assert.equal(p.pendingBlessing?.length,id==="sun_hawk"?4:3);
      drops+=p.cargo[m.dropId]??0;
    }
    assert.equal(drops,m.dropCount);
    const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),opts);
    assert.ok(toRenderWorld(copy).compendium.fauna.some(f=>f.id===id&&f.战胜===1&&f.素材));
  }
});

test("六处小互动限一次，昨天的自己不凭空出现，跨日事实不依赖日志保留",()=>{
  const w=fresh(4),a=w.bots.get("bot_1")!;
  w.day=2;
  chooseDream(w,a,"2:enter");
  const tree=ensureWorldTree(w),p=tree.dream!.run!.players[a.id]!;
  const aside=()=>dreamOptions(w,a).find(o=>o.key.includes(":event:aside:"));
  Object.assign(p,{position:"年轮圣堂",step:4});
  assert.equal(aside(),undefined);
  tree.dreamLogs={[a.id]:[{day:1,text:"荧菌花园：昨天来过。"}]};
  assert.match(chooseDream(w,a,aside()!.key)!,/荧菌花园/);
  for(const position of ["树液瀑布","荧菌花园","蜂巢小径","星落岛","听雨根廊","漂流遗迹","初晴台"]){
    p.position=position;
    const key=aside()!.key;
    assert.ok(chooseDream(w,a,key));
    assert.equal(chooseDream(w,a,key),undefined);
  }
  tree.dreamLogs={};
  const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),opts);
  copy.day=120;
  const b=copy.bots.get(a.id)!;
  chooseDream(copy,b,"120:enter");
  for(const position of ["初晴台","年轮圣堂"]){
    Object.assign(ensureWorldTree(copy).dream!.run!.players[b.id]!,{position,step:4});
    const opt=dreamOptions(copy,b).find(o=>o.key.includes(":event:aside:"))!;
    assert.ok(chooseDream(copy,b,opt.key));
    assert.equal(chooseDream(copy,b,opt.key),undefined);
  }
});

test("邮差回信跨日读档，钟响只记给在场者",()=>{
  const w=fresh(4);
  const a=w.bots.get("bot_1")!,b=w.bots.get("bot_2")!;
  for(const bot of [a,b])chooseDream(w,bot,w.day+":enter");
  const tree=ensureWorldTree(w);
  const players=tree.dream!.run!.players;
  const key=(suffix:string)=>dreamOptions(w,a).find(o=>o.key.endsWith(":"+suffix))!.key;
  Object.assign(players[a.id]!,{position:"盘根大厅",step:1});
  const post=key("post");
  assert.ok(chooseDream(w,a,post));
  assert.equal(chooseDream(w,a,post),undefined);
  for(const p of Object.values(players))Object.assign(p,{position:"风铃岛",step:9});
  const bell=key("bell");
  for(const absent of ["late","left"]){
    const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),opts);
    const other=copy.bots.get(b.id)!;
    const wt=ensureWorldTree(copy);
    const listener=wt.dream!.run!.players[b.id]!;
    if(absent==="late")Object.assign(listener,{position:"星落岛",step:8});
    else assert.ok(chooseDream(copy,other,dreamOptions(copy,other).find(o=>o.key.endsWith(":leave"))!.key));
    assert.ok(chooseDream(copy,copy.bots.get(a.id)!,bell));
    if(absent==="late")Object.assign(listener,{position:"风铃岛",step:9});
    assert.ok(!wt.dreamLogs?.[b.id]?.some(h=>h.text.includes("钟响")));
    assert.ok(!other.todayLog?.some(h=>h.includes("钟响")));
  }
  assert.ok(chooseDream(w,a,bell));
  assert.equal(chooseDream(w,a,bell),undefined);
  const heard=tree.dreamLogs![b.id]!.at(-1)!.text;
  assert.match(heard,/钟响/);
  assert.ok(!heard.includes(a.name));
  assert.ok(b.todayLog?.some(h=>h.includes(heard)));
  const saved=new GameWorld(deserializeWorld(serializeWorld(w)),opts);
  assert.equal(chooseDream(saved,saved.bots.get(a.id)!,bell),undefined);
  saved.day++;
  const bot=saved.bots.get(a.id)!;
  chooseDream(saved,bot,saved.day+":enter");
  Object.assign(ensureWorldTree(saved).dream!.run!.players[a.id]!,{position:"盘根大厅",step:1});
  const reply=dreamOptions(saved,bot).find(o=>o.key.endsWith(":reply"))!;
  assert.match(chooseDream(saved,bot,reply.key)!,/指印/);
  assert.equal(chooseDream(saved,bot,reply.key),undefined);
});

test("双人祝福独立触发，反刺终结后不再补刀", () => {
  const world = fresh(4);
  const fighters = [...world.bots.values()].map((bot,i) => ({
    bot, hp:100, hpBefore:100, armorLevel:0, shieldLeft:0, alive:true,
    revivedByElixir:false, revivedByTeammate:false,
    stats:{atk:12,def:10,res:10,agi:1,mineShield:0,healOnWin:0,
      skills:i ? ["雷鸣破势"] : ["疾风追击","荆棘反刺"]},
  }));
  const enemy = {...WORLD_TREE_MONSTERS[0]!, hp:100, atk:12, def:0};
  const battle = simulatePartyEncounter(structuredClone(fighters),enemy);
  assert.deepEqual(battle.roundLog.filter(s=>s.includes("雷鸣破势")).map(s=>s.split("使出")[0]),["第2回合：小言"]);
  assert.deepEqual(battle.roundLog.filter(s=>s.includes("疾风追击")).map(s=>s.split("使出")[0]),["第3回合：小深"]);
  enemy.hp = 3;
  for (const log of [simulatePartyEncounter(fighters,enemy).roundLog,
    simulateTowerBattle(fighters[0]!.stats,100,enemy,"小深").roundLog!]) {
    assert.equal(log.length,1);
    assert.match(log[0]!,/荆棘反刺将其击倒/);
  }
});

const opts = { agent: async () => ({ nextWakeIn: 120 }) };
test("辉灵合战按农场记录首通，迟到者不重发，次日再胜保留首通日",()=>{
  let w=fresh(27);
  const day=w.day;
  function approach(id:string) {
    const b=w.bots.get(id)!;
    assert.ok(chooseDream(w,b,w.day+":enter"));
    for(let i=0;i<9;i++) assert.ok(chooseDream(w,b,dreamOptions(w,b)[0]!.key));
    return b;
  }
  const a=approach("bot_1"), b=approach("bot_2");
  const c={...structuredClone(a),id:"bot_3",name:"小星"};
  w.bots.set(c.id,c);
  approach(c.id);
  assert.equal(ensureWorldTree(w).canopyVictory,undefined);
  chooseDream(w,a,dreamOptions(w,a).find(o=>o.key.includes(":wait:"))!.key);
  assert.match(chooseDream(w,b,dreamOptions(w,b).find(o=>o.key.includes(":join:"))!.key)!,/通关/);
  assert.match(chooseDream(w,c,dreamOptions(w,c)[0]!.key)!,/通过/);
  const finalView=toRenderWorld(w);
  assert.deepEqual(finalView.dreamRooms,[]);
  const cue=finalView.dreamBattles!.at(-1)!;
  assert.equal(cue.enemy,"boss_canopy_spirit");
  assert.deepEqual(cue.members.map(m=>m.botId).sort(),[a.id,b.id]);
  assert.equal(cue.won,true);
  w=new GameWorld(deserializeWorld(serializeWorld(w)),opts);
  assert.deepEqual(toRenderWorld(w).dreamBattles!.at(-1),cue);
  assert.deepEqual(ensureWorldTree(w).canopyVictory,{firstDay:day,lastDay:day,clears:1});
  w.day++;
  const solo=approach(a.id);
  assert.match(chooseDream(w,solo,dreamOptions(w,solo)[0]!.key)!,/通关/);
  assert.deepEqual(ensureWorldTree(w).canopyVictory,{firstDay:day,lastDay:day+1,clears:2});
  assert.equal(solo.bag.find(i=>i.id==="meteor_wish")?.count,1);
  const claim=(id:string,text:string,confirm:boolean)=>executeTool({world:w,bot:w.bots.get(id)!,plan:new ActionPlan(w.time,240)},"visit",
    {place:"世界树",action:"gather",text,confirm});
  assert.equal(claim(a.id,"云海樱",false).ok,false);
  assert.ok(claim(b.id,"浮空庭灯",true).ok);
  assert.equal(claim(a.id,"云海樱",true).ok,false);
  w=new GameWorld(deserializeWorld(serializeWorld(w)),opts);
  assert.equal(ensureWorldTree(w).canopyVictory?.souvenir,"浮空庭灯");
  const treeView = toRenderWorld(w).townProjects.worldTree;
  assert.ok(treeView && "canopyVictory" in treeView);
  assert.deepEqual(treeView.canopyVictory,
    {firstDay:day,lastDay:day+1,clears:2,souvenir:"浮空庭灯"});
});
test("向阳花市同场两单：引雷按各自余额计算，读档不重复结账",()=>{
  const w=fresh(5),a=w.bots.get("bot_1")!,b=w.bots.get("bot_2")!;
  w.weather.type="sunny";
  for(const bot of [a,b])chooseDream(w,bot,w.day+":enter");
  const run=ensureWorldTree(w).dream!.run!;
  const pa=run.players[a.id]!,pb=run.players[b.id]!;
  for(const t of [pa,pb])Object.assign(t,{position:"向阳花市",pendingEvent:"shop",step:8,dew:6,blessings:["雷鸣·引雷"]});
  const first=dreamOptions(w,a).find(o=>o.key.endsWith(":juice"))!.key+"+honey+soup";
  const second=dreamOptions(w,b).find(o=>o.key.endsWith(":juice"))!.key;
  const beforeA=personalStats(w,a,pa,run),beforeB=personalStats(w,b,pb,run);
  assert.match(dreamChoice(w,a,first)!.label,/共6 梦露，余0，引雷攻击-8/);
  pa.ranks={"雷鸣·引雷":2};
  assert.match(dreamChoice(w,a,first)!.label,/引雷攻击-16/);
  pa.blessings=[];
  assert.doesNotMatch(dreamChoice(w,a,first)!.label,/引雷/);
  pa.blessings=["雷鸣·引雷"];
  pa.ranks={};
  assert.match(chooseDream(w,a,first)!,/共6 梦露，余0，引雷攻击-8/);
  assert.doesNotMatch(chooseDream(w,b,second)!,/引雷/);
  assert.deepEqual([pa.dew,pb.dew,pa.shield,pb.shield],[0,4,15,0]);
  assert.equal(personalStats(w,a,pa,run).atk,beforeA.atk-5);
  assert.equal(personalStats(w,b,pb,run).atk,beforeB.atk+3);
  const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),opts);
  for(const [bot,key] of [[a,first],[b,second]] as const){
    assert.equal(chooseDream(copy,copy.bots.get(bot.id)!,key),undefined);
    const p=ensureWorldTree(copy).dream!.run!.players[bot.id]!;
    assert.equal(p.step,9);
    assert.equal(p.dew,bot===a?0:4);
  }
});

test("茶摊整单结账：串单、超额、重复、两件奇物与过期报价都不扣款",async()=>{
  const w=fresh(4),a=w.bots.get("bot_1")!,b=w.bots.get("bot_2")!;
  for(const bot of [a,b])chooseDream(w,bot,w.day+":enter");
  const run=ensureWorldTree(w).dream!.run!;
  const p=run.players[a.id]!;
  for(const t of Object.values(run.players))Object.assign(t,{position:"初晴台",step:6,dew:6,blessings:["雷鸣·引雷"]});
  const juice=dreamOptions(w,a).find(o=>o.key.endsWith(":juice"))!;
  assert.equal(chooseDream(w,b,juice.key),undefined);
  for(const suffix of ["+juice","+stars","+pass","+bogus"])assert.equal(chooseDream(w,a,juice.key+suffix),undefined);
  assert.equal(chooseDream(w,a,juice.key.replace(/juice$/,"twig+mirror")),undefined);
  assert.equal(p.dew,6);
  p.dew=5;
  assert.equal(chooseDream(w,a,juice.key),undefined);
  const next=dreamOptions(w,a).find(o=>o.key.endsWith(":juice"))!;
  assert.match(next.label,/引雷攻击-2/);
  const before=personalStats(w,a,p,run);
  const plan=new ActionPlan(w.time,180);
  const use=()=>executeTool({world:w,bot:a,plan},"visit",{place:"世界树",action:"gather",text:next.key+"+honey"});
  const purchase=use();
  assert.ok(purchase.ok);
  assert.equal(p.dew,5);
  assert.match(await complete(w,a.id,plan),/共4 梦露，余1，引雷攻击-6/);
  assert.equal(use().ok,false);
  assert.equal(plan.cursor-plan.start,25);
  assert.deepEqual([p.dew,p.shield,p.step,p.drinks],[1,15,6,["赤霞果汁"]]);
  assert.equal(personalStats(w,a,p,run).atk,before.atk+3-6);
  assert.equal(run.players[b.id]!.dew,6);
  assert.ok(dreamOptions(w,a).some(o=>o.label.includes("雨庭")));
  const saved=new GameWorld(deserializeWorld(serializeWorld(w)),opts);
  assert.equal(dreamOptions(saved,saved.bots.get(a.id)!).some(o=>o.key.includes(":event:shop:")),false);
});

test("同日货架共享，满血不售茶，跨店不重复出售属性，库存不随读档重抽",()=>{
  const shelves=new Set<string>();
  for(let day=1;day<=3;day++){
    const w=fresh(4),a=w.bots.get("bot_1")!,b=w.bots.get("bot_2")!;
    w.day=day;
    for(const bot of [a,b]){
      bot.hp=100;
      chooseDream(w,bot,day+":enter");
      Object.assign(ensureWorldTree(w).dream!.run!.players[bot.id]!,{position:"松针小铺",pendingEvent:"shop",step:1,dew:10});
    }
    const items=(world:GameWorld,bot=a)=>dreamOptions(world,bot).map(o=>o.key.split(":").at(-1)!);
    const ids=items(w);
    assert.deepEqual(ids,items(w,b));
    const saved=new GameWorld(deserializeWorld(serializeWorld(w)),opts);
    assert.deepEqual(ids,items(saved,saved.bots.get(a.id)!));
    assert.ok(ids.includes("mirror")&&!ids.includes("tea"));
    shelves.add(ids.join());
    const p=ensureWorldTree(w).dream!.run!.players[a.id]!;
    assert.ok(chooseDream(w,a,dreamOptions(w,a).find(o=>o.key.endsWith(":juice"))!.key));
    Object.assign(p,{position:"初晴台",step:6});
    assert.ok(!items(w).includes("juice")&&items(w).includes("stars"));
    p.dew=0;
    assert.ok(!dreamOptions(w,a).some(o=>o.key.includes(":event:shop:")));
  }
  assert.equal(shelves.size,3);
});

test("同日两家店读档后不接受上一站的茶钱",()=>{
  const w=fresh(27), b=w.bots.get("bot_1")!;
  w.weather.type="sunny";
  function pick(name:string){
    const choice=dreamOptions(w,b).find(o=>o.label.includes(name))!;
    assert.ok(chooseDream(w,b,choice.key));
    return choice.key;
  }
  b.hp=20;
  pick("入梦");
  pick("盘根大厅");
  pick("松针小铺");
  const stale=pick("松针茶");
  for(const name of ["蜂巢小径","年轮圣堂","古鹿圣坛","初晴台","雨庭","星落岛","向阳花市"])pick(name);
  const saved=new GameWorld(deserializeWorld(serializeWorld(w)),opts);
  const bot=saved.bots.get(b.id)!;
  const p=ensureWorldTree(saved).dream!.run!.players[b.id]!;
  const current=dreamOptions(saved,bot).find(o=>o.label.includes("松针茶"))!;
  const before=[p.dew,bot.hp,p.step];
  assert.equal(chooseDream(saved,bot,stale),undefined);
  assert.deepEqual([p.dew,bot.hp,p.step],before);
  assert.ok(chooseDream(saved,bot,current.key));
  assert.equal(p.dew,before[0]!-1);
  assert.equal(chooseDream(saved,bot,current.key),undefined);
});
test("出梦后读档，居民档案分别展示战报、手记与书签",()=>{
  const w=fresh(7);
  const a=w.bots.get("bot_1")!, b=w.bots.get("bot_2")!;
  for(const bot of [a,b]) assert.ok(chooseDream(w,bot,w.day+":enter"));
  for(const bot of [a,b]){
    assert.ok(chooseDream(w,bot,dreamOptions(w,bot)[0]!.key));
    assert.ok(chooseDream(w,bot,w.day+":1:leave"));
    assert.ok(writeDreamJournal(w,bot,bot.name+"的回忆"));
  }
  assert.ok(executeTool({world:w,bot:a,plan:new ActionPlan(w.time,240)},"visit",
    {place:"世界树",action:"gather",text:"journal",count:w.day,confirm:true}).ok);
  const view=toRenderWorld(new GameWorld(deserializeWorld(serializeWorld(w)),opts));
  const first=view.bots.find(x=>x.id===a.id)!;
  const late=view.bots.find(x=>x.id===b.id)!;
  assert.ok(first.dreamLog?.some(e=>e.text.includes("第1回合")));
  assert.ok(late.dreamLog?.some(e=>e.text.includes("同伴已经走通")));
  assert.ok(!late.dreamLog?.some(e=>e.text.includes("第1回合")));
  assert.equal(first.dreamNotes?.[0]?.bookmarked,true);
  assert.deepEqual(late.dreamNotes?.map(e=>e.text),[b.name+"的回忆"]);
  assert.ok(!late.dreamNotes?.[0]?.bookmarked);
});
test("合战全倒后用药者留在原处，未获救者撤离，旧邀请不可重用",()=>{
  const w=fresh(4), a=w.bots.get("bot_1")!, b=w.bots.get("bot_2")!;
  for(const bot of [a,b]){
    chooseDream(w,bot,w.day+":enter");
    bot.gear={weaponLevel:0,armorLevel:0};
    bot.hp=1;
    bot.bag=[];
  }
  b.bag.push({id:"lumen_revive_elixir",name:"辉羽复苏剂",kind:"material",count:1});
  const run=ensureWorldTree(w).dream!.run!;
  run.paths[0]=[{name:"天穹之巅",enemy:"boss_canopy_spirit"}];
  chooseDream(w,a,dreamOptions(w,a).find(o=>o.key.endsWith(":wait:0:pass"))!.key);
  const join=dreamOptions(w,b).find(o=>o.key.includes(":join:")&&o.key.endsWith(":pass"))!.key;
  assert.match(chooseDream(w,b,join)!,/敌人仍在/);
  assert.equal(chooseDream(w,b,join),undefined);
  assert.equal(b.hp,50);
  assert.equal(b.bag.length,0);
  assert.equal(run.players[b.id]!.step,0);
  assert.equal(run.players[a.id],undefined);
  assert.deepEqual(run.cleared,[]);
});

test("围观只显示已到过的地点，集合取消、分路与离场同步",()=>{
  const w=fresh(27),a=w.bots.get("bot_1")!,b=w.bots.get("bot_2")!;
  const rooms=()=>toRenderWorld(w).dreamRooms!;
  const pick=(bot:typeof a,pattern:RegExp)=>{
    const option=dreamOptions(w,bot).find(o=>pattern.test(o.key));
    assert.ok(option);
    assert.ok(chooseDream(w,bot,option.key));
  };
  for(const bot of [a,b]) pick(bot,/:enter$/);
  assert.deepEqual(rooms().map(r=>r.name),["树洞入口"]);
  pick(a,/:wait:0:take:0$/);
  assert.match(rooms()[1]!.people[0]!.label,/长剑 · 等待同伴/);
  pick(a,/:cancel$/);
  assert.equal(rooms()[0]!.people.length,2);
  assert.equal(rooms()[1]!.people.length,0);
  pick(a,/:wait:0$/);
  pick(b,/:join:.*:take:1$/);
  pick(a,/:skip:0$/);
  pick(b,/:skip:1$/);
  const before=rooms();
  assert.equal(before.find(r=>r.name==="树液瀑布")!.people[0]!.id,a.id);
  assert.equal(before.find(r=>r.name==="荧菌花园")!.people[0]!.id,b.id);
  assert.ok(!before.some(r=>r.name==="松针小铺"));
  for(const [bot,visible,hidden] of [[a,"树液瀑布","荧菌花园"],[b,"荧菌花园","树液瀑布"]] as const){
    let image:Buffer|undefined;
    const view=executeTool({world:w,bot,plan:new ActionPlan(w.time,120)},"see",{mode:"3d"},png=>{image=png});
    assert.equal(view.map,"dream");
    assert.ok(image&&image.length>500);
    assert.ok(String(view.caption).includes(visible));
    assert.ok(!String(view.caption).includes(hidden));
  }
  const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),opts);
  assert.deepEqual(toRenderWorld(copy).dreamRooms,before);
  pick(a,/:leave$/);
  assert.deepEqual(rooms().flatMap(r=>r.people.map(p=>p.id)),[b.id]);
  pick(b,/:leave$/);
  assert.deepEqual(rooms(),[]);
  const restored=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),opts);
  assert.equal(restored.bots.get(a.id)?.dreamRoute?.at(-1)?.name,"树液瀑布");
  assert.equal(restored.bots.get(b.id)?.dreamRoute?.at(-1)?.name,"荧菌花园");
  assert.deepEqual(restored.bots.get(a.id)?.dreamRoute,a.dreamRoute);
});

test("大厅两人各取祝福并肩作战，迟到者仅补选基础祝福",()=>{
  const w=fresh(7);
  const a=w.bots.get("bot_1")!, b=w.bots.get("bot_2")!;
  const c={...structuredClone(a),id:"bot_3",name:"小星"};
  w.bots.set(c.id,c);
  for(const bot of [a,b,c]) chooseDream(w,bot,w.day+":enter");
  const pick=(bot:typeof a,re:RegExp)=>{
    const option=dreamOptions(w,bot).find(o=>re.test(o.key))!;
    assert.ok(chooseDream(w,bot,option.key));
  };
  pick(a,/:wait:0:take:0$/);
  pick(b,/:join:.*:take:1$/);
  pick(c,/:blessing:0:0$/);
  const players=ensureWorldTree(w).dream!.run!.players;
  const x=players[a.id]!, y=players[b.id]!, z=players[c.id]!;
  assert.deepEqual(x.blessings,["新芽"]);
  assert.deepEqual(y.blessings,["疾风"]);
  assert.equal((x.cargo.root_dew??0)+(y.cargo.root_dew??0),1);
  assert.deepEqual([x.dew,y.dew,z.dew],[3,3,0]);
  assert.deepEqual(z.cargo,{});
  assert.deepEqual(z.pendingBlessing,["新芽","疾风"]);
  assert.equal(z.companions,undefined);
});
test("含露、花环与聚光叠加，护盾及额外梦露仅结算一次",()=>{
  const w=fresh(27), b=w.bots.get("bot_1")!;
  chooseDream(w,b,w.day+":enter");
  const p=ensureWorldTree(w).dream!.run!.players[b.id]!;
  p.blessings=["新芽·含露","繁花·花环","星辉·聚光"];
  b.hp=100;
  const before=p.shield;
  const key=w.day+":0:blessing:0:0";
  const log=chooseDream(w,b,key)!;
  assert.match(log,/含露.*8点护盾/);
  assert.match(log,/聚光另凝出1滴/);
  assert.equal(p.shield,before+16);
  assert.equal(p.dew,4);
  assert.equal(chooseDream(w,b,key),undefined);
  assert.equal(p.shield,before+16);
  assert.equal(p.dew,4);
});

test("荧菌花园读档后可选恢复或强化，不能重复领取", () => {
  const w = fresh(27), b = w.bots.get("bot_1")!;
  chooseDream(w,b,w.day+":enter");
  chooseDream(w,b,w.day+":0:blessing:0:0");
  b.hp = 60;
  const options = dreamOptions(w,b);
  const rest = options.find(o=>o.key.endsWith(":skip:1"))!;
  const train = options.find(o=>o.key.endsWith(":skip:1:train:0"))!;
  const restored = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),opts);
  const copy = restored.bots.get(b.id)!;
  assert.match(chooseDream(restored,copy,train.key)!,/新芽.*2 级/);
  assert.equal(copy.hp,60);
  assert.equal(chooseDream(restored,copy,train.key),undefined);
  assert.equal(chooseDream(restored,copy,rest.key),undefined);
  assert.ok(chooseDream(w,b,rest.key));
  assert.equal(b.hp,72);
});

test("满槽新芽原位强化，战后回血与手记等级一致",()=>{
  const w=fresh(27), b=w.bots.get("bot_1")!;
  chooseDream(w,b,w.day+":enter");
  const p=ensureWorldTree(w).dream!.run!.players[b.id]!;
  p.blessings=["新芽","繁花","疾风","荆棘","雷鸣","星辉"];
  b.hp=50;
  const option=dreamOptions(w,b).find(o=>o.label.startsWith("强化「新芽」"))!;
  assert.ok(chooseDream(w,b,option.key));
  assert.equal(b.hp,60);
  assert.equal(p.blessings.length,6);
  assert.equal(toRenderWorld(w).worldTreeDream!.residents[0]!.blessings[0],"新芽×2");
  chooseDream(w,b,w.day+":1:leave");
  assert.equal(ensureWorldTree(w).dreamJournals![b.id]![0]!.blessings![0],"新芽×2");
});
test("树阶、种子与天气决定分支，入梦后变天和读档不改路线",()=>{
  const variants=new Set<string>();
  for(const stage of [2,3,4,5,7]){
    const w=fresh(stage);
    const tree=ensureWorldTree(w);
    tree.dreamSeed=stage;
    for(let day=1;day<=24;day++){
      w.day=day;
      w.weather.type=day%2?"rain":"sunny";
      const a=w.bots.get("bot_1")!;
      assert.ok(chooseDream(w,a,day+":enter"));
      const paths=tree.dream!.run!.paths;
      assert.equal(paths.length,stage<4?5:10);
      assert.ok(paths.every(row=>row.length>0));
      assert.equal(paths[3]!.some(r=>r.name==="听雨根廊"),day%2===1);
      assert.equal(paths[4]![0]!.enemy,"boss_ancient_stag");
      if(stage>=3) variants.add(paths[2]![2]!.name);
      if(stage>=4){
        assert.equal(paths[7]![0]!.reward?.lumen_ore,2);
        assert.equal(paths[9]![0]!.enemy,"boss_canopy_spirit");
        assert.equal(paths[6]!.length,stage>=5?3:2);
      }
      if(day===1){
        w.weather.type="sunny";
        const restored=new GameWorld(deserializeWorld(serializeWorld(w)),opts);
        const saved=ensureWorldTree(restored);
        assert.equal(saved.dreamSeed,stage);
        assert.ok(chooseDream(restored,restored.bots.get("bot_2")!,day+":enter"));
        assert.deepEqual(saved.dream!.run!.paths,paths);
      }
      assert.ok(chooseDream(w,a,day+":0:leave"));
    }
  }
  assert.deepEqual([...variants].sort(),["提灯浅湾","断枝长桥","空壳剧院","琥珀回廊","灯蛾巢","滴翠石床"].sort());
});
test("园丁借影跨年归还，不依赖手记或战报，不共享个人经历",()=>{
  let w=fresh(7);
  function pick(id:string,end:string){
    const b=w.bots.get(id)!;
    const option=dreamOptions(w,b).find(o=>o.key.endsWith(":"+end))!;
    return chooseDream(w,b,option.key)!;
  }
  function visit(id:string){
    for(const end of ["enter","0","0","1"]) pick(id,end);
    return pick(id,"1");
  }
  visit("bot_1");
  pick("bot_1","lend");
  pick("bot_1","leave");
  delete ensureWorldTree(w).dreamLogs;
  w=new GameWorld(deserializeWorld(serializeWorld(w)),opts);
  w.day+=365;
  assert.match(visit("bot_1"),/两道影子/);
  assert.match(visit("bot_2"),/没有影子/);
  assert.match(pick("bot_1","ask"),/又有了自己的影子/);
  pick("bot_1","leave");
  pick("bot_2","retreat");
  w.day++;
  assert.match(visit("bot_1"),/薄荷/);
  assert.ok(!dreamOptions(w,w.bots.get("bot_1")!).some(o=>o.key.endsWith(":lend")));
});
test("独自击败守卫会解除其他人的等待，旧邀请和旧战斗选项失效",()=>{
  const world=fresh(7);
  const a=world.bots.get("bot_1")!, b=world.bots.get("bot_2")!;
  for(const bot of [a,b]){
    for(const pattern of [/:enter$/,/:0$/,/:0$/,/:1$/,/:0$/]){
      const key=dreamOptions(world,bot).find(o=>pattern.test(o.key))!.key;
      assert.ok(chooseDream(world,bot,key));
    }
  }
  chooseDream(world,a,dreamOptions(world,a).find(o=>o.key.includes(":wait:"))!.key);
  const old=dreamOptions(world,a)[0]!.key;
  const invitation=dreamOptions(world,b).find(o=>o.key.includes(":join:"))!.key;
  assert.match(chooseDream(world,b,dreamOptions(world,b)[0]!.key)!,/战胜/);
  const run=ensureWorldTree(world).dream!.run!;
  assert.equal(run.players[a.id]!.waiting,undefined);
  assert.equal(chooseDream(world,a,old),undefined);
  assert.equal(chooseDream(world,b,invitation),undefined);
  assert.match(chooseDream(world,a,dreamOptions(world,a)[0]!.key)!,/同伴已经走通/);
  assert.equal(run.players[a.id]!.locked.obsidian_ore,undefined);
});
test("离场后补写保留现场，战报滚动不删除手记",()=>{
  const world=fresh(4), bot=world.bots.get("bot_1")!;
  const start=world.day;
  assert.equal(writeDreamJournal(world,bot,"未入梦"),false);
  for(let i=0;i<62;i++){
    world.day=start+i;
    chooseDream(world,bot,world.day+":enter");
    chooseDream(world,bot,world.day+":0:leave");
    const ctx={world,bot,plan:new ActionPlan(world.time,240)};
    assert.ok(executeTool(ctx,"visit",{place:"世界树",action:"gather",memo:"今天的树叶"}).ok);
    assert.equal(ctx.plan.actions.length,0);
  }
  assert.ok(writeDreamJournal(world,bot,"最后一天"));
  const mark=(day:number,confirm?:boolean)=>executeTool({world,bot,plan:new ActionPlan(world.time,240)},"visit",
    {place:"世界树",action:"gather",text:"journal",count:day,confirm});
  for(let d=start;d<start+3;d++) assert.ok(mark(d,true).ok);
  assert.ok(mark(start,true).ok);
  assert.equal(mark(start+3,true).ok,false);
  assert.ok(mark(start,false).ok);
  assert.ok(mark(start+3,true).ok);
  const tree=ensureWorldTree(new GameWorld(deserializeWorld(serializeWorld(world)),opts));
  const archive=tree.dreamJournals![bot.id]!;
  assert.equal(archive.length,62);
  assert.deepEqual(archive.filter(e=>e.bookmarked).map(e=>e.day),[start+1,start+2,start+3]);
  assert.equal(archive[0]!.text,"今天的树叶");
  assert.equal(archive.at(-1)?.text,"最后一天");
  assert.equal(archive.at(-1)?.position,"树洞入口");
  assert.match(archive.at(-1)!.result!,/撤离/);
  assert.equal(tree.dreamLogs![bot.id]!.length,60);
  const visible=toRenderWorld(world).bots.find(b=>b.id===bot.id)!.dreamNotes!;
  assert.equal(visible.length,61);
  assert.equal(visible[0]!.day,start+1);
  assert.equal(visible[0]!.bookmarked,true);
});
test("古鹿前取消再集合，读档后共同结算且旧邀请失效",()=>{
  let world=fresh(7);
  const bot=(id:string)=>world.bots.get(id)!;
  const key=(id:string,pattern:RegExp)=>dreamOptions(world,bot(id)).find(o=>pattern.test(o.key))!.key;
  const pick=(id:string,pattern:RegExp)=>chooseDream(world,bot(id),key(id,pattern));
  const a="bot_1", b="bot_2";
  for(const id of [a,b]){
    for(const pattern of [/:enter$/,/:0$/,/:0$/,/:1$/,/:0$/]) assert.ok(pick(id,pattern));
  }
  pick(a,/:wait:/);
  const stale=key(b,/:join:/);
  pick(a,/:cancel$/);
  pick(a,/:wait:/);
  world=new GameWorld(deserializeWorld(serializeWorld(world)),opts);
  assert.equal(chooseDream(world,bot(b),stale),undefined);
  const valid=key(b,/:join:/);
  assert.match(chooseDream(world,bot(b),valid)!,/共同迎战/);
  assert.equal(chooseDream(world,bot(b),valid),undefined);
  const run=ensureWorldTree(world).dream!.run!;
  assert.equal(run.cleared.filter(n=>n==="古鹿圣坛").length,1);
  assert.equal(run.remainder?.obsidian_ore,9);
  assert.equal(Object.values(run.players).reduce((n,p)=>n+(p.locked.obsidian_ore??0),0),3);
  for(const p of Object.values(run.players)){
    assert.equal(p.step,5);
    assert.equal(p.waiting,undefined);
    assert.deepEqual(p.cargo,{});
  }
});
test("梦露购买不可重复，读档后可用倒影找回园丁的影子", () => {
  let world = fresh(4);
  const pick = (suffix:string) => {
    const bot = world.bots.get("bot_1")!;
    const choice = dreamOptions(world,bot).find(o=>o.key.endsWith(suffix))!;
    assert.ok(choice,suffix);
    assert.ok(chooseDream(world,bot,choice.key));
    assert.equal(chooseDream(world,bot,choice.key),undefined);
  };
  pick(":enter");
  pick(":0");
  pick(":skip:2");
  pick(":mirror");
  world = new GameWorld(deserializeWorld(serializeWorld(world)),opts);
  assert.equal(ensureWorldTree(world).dream!.run!.players.bot_1!.dew,0);
  pick(":1");
  pick(":1");
  pick(":mirror");
  assert.ok(ensureWorldTree(world).dreamFacts?.bot_1?.includes("shadow_returned"));
  pick(":leave");
  assert.equal(ensureWorldTree(world).dream?.run,undefined);
});

test("visit 风道渡险仅扣明示体力，重复提交不扣",async()=>{
  const world=fresh(4), bot=world.bots.get("bot_1")!;
  chooseDream(world,bot,world.day+":enter");
  ensureWorldTree(world).dream!.run!.players.bot_1!.pendingEvent="root_snare";
  const ctx={world,bot,plan:new ActionPlan(world.time,240)};
  const cross=()=>executeTool(ctx,"visit",{place:"世界树",action:"gather",text:world.day+":event:root_snare:energy"});
  bot.energy=10;
  assert.ok(cross().ok);
  assert.equal(bot.energy,10);
  await complete(world,bot.id,ctx.plan);
  assert.equal(bot.energy,0);
  assert.equal(cross().ok,false);
  assert.equal(bot.energy,0);
});
import { formatFarm } from "../agent/context.ts";

test("个人手记只按话题回想两天，跨年入梦仍可找到上一篇和书签",()=>{
  const world=fresh(4),bot=world.bots.get("bot_1")!,other=world.bots.get("bot_2")!;
  const tree=ensureWorldTree(world);
  tree.dreamJournals={[bot.id]:[
    {day:1,text:"溪流是暖的。",companions:[],bookmarked:true},
    {day:2,text:"我猜园丁认识我。昨晚做了南瓜饼。",companions:[]}
  ]};
  for(const day of [3,4]){
    world.day=day;
    assert.doesNotMatch(formatFarm(world,bot,"今天种什么菜"),/我猜园丁/);
    const line=formatFarm(world,bot,"园丁是谁？");
    assert.match(line,/我猜园丁认识我/);
    assert.doesNotMatch(line,/昨晚做了南瓜饼/);
    assert.doesNotMatch(formatFarm(world,other,"园丁是谁？"),/我猜园丁/);
  }
  world.day=5;
  assert.doesNotMatch(formatFarm(world,bot,"园丁是谁？"),/我猜园丁/);
  world.day=150;
  chooseDream(world,bot,"150:enter");
  const entry=formatFarm(world,bot);
  assert.match(entry,/我猜园丁认识我/);
  assert.match(entry,/书签：1/);
  assert.equal(tree.dreamFacts?.[bot.id],undefined);
});

test("五种天气绕过潮根王庭，变天读档保留路线和强化选择",()=>{
  for(const stage of [2,3,4,5,7,27]) for(const weather of ["sunny","cloudy","rain","storm","snow"] as const)
  for(const day of [1,17,28]){
    let w=fresh(stage);
    const context=[stage,weather,day].join("/");
    w.day=day;
    w.weather.type=weather;
    ensureWorldTree(w).dreamSeed=day*1337+stage;
    const bot=()=>w.bots.get("bot_1")!;
    const options=()=>dreamOptions(w,bot());
    const pick=(name:string)=>{
      const o=options().find(o=>o.label.split("；地图远望")[0]!.includes(name)&&!/:wait:|:join:/.test(o.key));
      assert.ok(o,context+name);
      assert.ok(chooseDream(w,bot(),o.key),context+o.key);
    };
    pick("入梦");
    pick("盘根大厅");
    const paths=ensureWorldTree(w).dream!.run!.paths;
    assert.equal(paths[1]!.some(r=>r.name==="雪下暖穴"),weather==="snow");
    assert.equal(paths[3]!.some(r=>r.name==="听雨根廊"),weather==="rain"||weather==="storm");
    assert.equal(paths[8]?.some(r=>r.name==="向阳花市")??false,stage>=5&&weather==="sunny");
    pick("荧菌花园");
    const keys=options().map(o=>o.key);
    w.weather.type=weather==="sunny"?"snow":"sunny";
    w=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),opts);
    assert.deepEqual(ensureWorldTree(w).dream!.run!.paths,paths,context);
    assert.deepEqual(options().map(o=>o.key),keys,context);
    pick("蜂巢小径");
    const rest=(name:string)=>{
      const choices=options().filter(o=>o.label.includes(name));
      assert.ok(choices.some(o=>o.label.includes("恢复12点健康")),context+name);
      assert.ok(choices.some(o=>o.key.includes(":train:")),context+name);
      pick(name);
    };
    rest("年轮圣堂");
    pick("古鹿圣坛");
    if(stage>=4){
      rest("初晴台");
      pick(day%2?"雨庭":"雷鸣岛");
      pick("星落岛");
      rest("风铃岛");
      assert.ok(options().some(o=>o.label.includes("天穹之巅")),context);
    }
  }
});

test("树养分按每摞单价扣除，交足即停",()=>{
  const world=fresh(7), bot=world.bots.get("bot_1")!;
  bot.wallet=20000;
  bot.bag=[{...resourceItem("lumen_ore",50).item,unitPrice:600},
    {...resourceItem("lumen_ore",40).item,unitPrice:400}];
  const result=executeTool({world,bot,plan:new ActionPlan(world.time,240)},"visit",{
    place:"世界树",action:"upgrade",items:[{item:"lumen_ore",count:90}]
  });
  assert.ok(result.ok,JSON.stringify(result));
  assert.deepEqual(bot.bag.map(item=>[item.unitPrice,item.count]),[[400,15]]);
  assert.equal(ensureWorldTree(world).nutrientCredit,0);
  assert.equal(bot.wallet,0);
});

test("连续培育：种子鉴定至八阶，梦境材料自产且不挑战辉灵",t=>{
  const w=fresh(0), b=w.bots.get("bot_1")!;
  w.bots.delete("bot_2");
  const tree=ensureWorldTree(w);
  tree.planted=false;
  w.townProjects!.projects.rebuild_library.completedDay=1;
  b.wallet=300000;
  b.bag=[];
  const add=(id:string,n:number)=>b.bag.push(resourceItem(id,n).item);
  const count=(id:string)=>b.bag.filter(i=>i.id===id).reduce((n,i)=>n+i.count,0);
  const visit=(place:string,action:string,args:Record<string,unknown>={})=>{
    const r=executeTool({world:w,bot:b,plan:new ActionPlan(w.time,240)},"visit",{place,action,...args});
    assert.ok(r.ok,JSON.stringify(r));
  };
  add("strange_seed",1);
  visit("图书馆","appraise",{item:"奇异种子"});
  for(const n of [5,5,5,5,5]){
    add("quartz",3*n);add("wood",20*n);
    visit("叶琳家","buy",{count:n});
    b.energy=100;
  }
  visit("世界树","plant");
  add("wood",30);add("pressurized_copper_bar",5);add("red_brick",20);
  const up=()=>visit("世界树","upgrade");
  up();up();
  const trip=(cloud:boolean)=>{
    b.hp=b.energy=100;
    for(const stop of ["入梦","盘根大厅","荧菌花园","蜂巢小径","年轮圣堂","古鹿圣坛",
      ...(cloud?["初晴台","雨庭","星落岛","漂流遗迹","携带收获离开"]:[])]){
      const o=dreamOptions(w,b).find(o=>o.label.split("；地图远望")[0]!.includes(stop));
      assert.ok(o,w.day+stop);
      assert.ok(chooseDream(w,b,o.key));
    }
    assert.ok(!tree.canopyVictory);
    w.day++;
    b.energy=100;
  };
  function smelt(id:string){
    const ore=b.bag.find(i=>i.id===id)!;
    const batch=resolveMachineJob("furnace",ore,w.day);
    assert.ok(batch.ok);
    assert.ok(batch.extraConsume);
    const extra=b.bag.find(i=>i.id===batch.extraConsume!.id)!;
    assert.ok(extra.count>=batch.extraConsume.count);
    extra.count-=batch.extraConsume.count;
    ore.count-=batch.consume;
    b.bag=b.bag.filter(i=>i.count>0);
    w.day=batch.job.readyDay;
    b.bag.push(batch.job.output);
  }
  for(let i=0;i<5;i++){trip(false);if(i===0)up()}
  add("iron_bar",15);
  for(let i=0;i<3;i++)smelt("obsidian_ore");
  up();
  add("gold_ore",30);
  for(let i=0;i<8;i++){
    trip(true);
    if(count("lumen_ore")>=5)smelt("lumen_ore");
    if(count("lumen_gold_bar")>=2)up();
  }
  assert.equal(tree.stage,7);
  const items=["obsidian_ore","deep_sea_ore","world_tree_resin","root_dew","lumen_feather","lumen_ore"]
    .map(item=>({item,count:count(item)})).filter(i=>i.count);
  t.diagnostic(JSON.stringify({items,spent:300000-b.wallet}));
  visit("世界树","upgrade",{items});
  assert.equal(tree.stage,8);
  assert.equal(300000-b.wallet,227000);
  t.diagnostic("总支出 "+(300000-b.wallet));
});

import { listRelevantTutorialHints } from "../core/tutorial-hints.ts";
test("薇拉、叶琳与温蒂按鉴定、持有材料和树阶引导",()=>{
  const w=fresh(0), b=w.bots.get("bot_1")!, tree=ensureWorldTree(w);
  tree.planted=false;
  const has=(id:string)=>listRelevantTutorialHints(w,w.npcs.get(id.slice(0,6))!,b).some(h=>h.id===id);
  b.bag=[];
  assert.equal(has("npc_07_hint_5"),false);
  b.bag=[resourceItem("strange_seed",1).item];
  assert.equal(has("npc_07_hint_5"),true);
  assert.ok(!listRelevantTutorialHints(w,w.npcs.get("npc_07")!,w.bots.get("bot_2")!).some(h=>h.id==="npc_07_hint_5"));
  assert.ok(!has("npc_16_hint_2")&&!has("npc_18_hint_3"));
  w.townProjects!.libraryAppraisals=["strange_seed"];
  assert.equal(has("npc_07_hint_5"),false);
  assert.ok(has("npc_16_hint_2"));
  tree.planted=true;
  assert.ok(!has("npc_16_hint_2")&&has("npc_16_hint_3"));
  tree.stage=2;
  assert.ok(!has("npc_18_hint_3"));
  b.bag=[resourceItem("root_dew",1).item];
  assert.ok(has("npc_18_hint_3"));
  tree.stage=7;
  assert.ok(!has("npc_16_hint_3")&&has("npc_18_hint_3"));
});

function fresh(stage: number) {
  const w = new GameWorld(makeWorld({ botPersona: { name:"小深", background:"农场", traits:[], speechStyle:"简短", likes:[], dislikes:[] } }), opts);
  Object.assign(ensureWorldTree(w), { planted:true, stage });
  const a = w.bots.get("bot_1")!;
  a.position = {...WORLD_TREE_POS};
  a.gear = { weaponLevel:6, armorLevel:6 };
  a.hp = 100;
  w.bots.set("bot_2", { ...structuredClone(a), id:"bot_2", name:"小言" });
  return w;
}
test("世界树两区：个人手记不复制同伴路线，次日失效",()=>{
  const w=fresh(12);
  const a=w.bots.get("bot_1")!, b=w.bots.get("bot_2")!;
  for (const bot of [a,b]) chooseDream(w,bot,dreamOptions(w,bot)[0]!.key);
  const initial=structuredClone(dreamNotebook(w,b)?.本人路线);
  const visited=new Set<string>();
  for (let n=0;n<80;n++) {
    const choice=dreamOptions(w,a)[0];
    if (!choice) break;
    chooseDream(w,a,choice.key);
    for(const name of dreamNotebook(w,a)?.本人路线 ?? []) visited.add(name);
    assert.deepEqual(dreamNotebook(w,b)?.本人路线,initial);
  }
  assert.ok(visited.has("盘根大厅") && visited.has("初晴台"),JSON.stringify([...visited]));
  w.day++;
  assert.equal(dreamNotebook(w,b),undefined);
});

test("分路后辉灵只结算一次，存读档后另一人仍能通过", () => {
  let w = fresh(12);
  function step(id: string, index = 0) {
    const b = w.bots.get(id)!;
    const key = dreamOptions(w,b)[index]!.key;
    const value = chooseDream(w,b,key);
    assert.ok(value);
    assert.equal(chooseDream(w,b,key), undefined);
    return value;
  }
  step("bot_1"); step("bot_2");
  const beforeGold=[...w.bots.values()].map(b=>b.wallet);
  let outcome = "";
  while (dreamOptions(w,w.bots.get("bot_1")!).length) {
    const options = dreamOptions(w,w.bots.get("bot_1")!);
    outcome = step("bot_1", options.length === 1 && options[0]!.key.endsWith(":leave") ? 0 : 0);
  }
  assert.match(outcome, /通关/);
  assert.equal(w.bots.get("bot_1")!.bag.find(x=>x.id==="lumen_ore")?.count,5);
  assert.equal(ensureWorldTree(w).dream?.run?.players.bot_1,undefined);
  assert.ok(ensureWorldTree(w).dream?.run?.cleared.includes("天穹之巅"), JSON.stringify(ensureWorldTree(w).dream?.run?.cleared));
  w = new GameWorld(deserializeWorld(serializeWorld(w)), opts);
  assert.deepEqual(dreamOptions(w,w.bots.get("bot_1")!), []);
  outcome = "";
  let terminalBefore = 0;
  let terminalAfter = 0;
  while (dreamOptions(w,w.bots.get("bot_2")!).length) {
    const options = dreamOptions(w,w.bots.get("bot_2")!);
    const terminal = options.some(o=>o.label.startsWith("天穹之巅（已清"));
    if (terminal) terminalBefore = w.bots.get("bot_2")!.bag.find(x=>x.id==="lumen_feather")?.count ?? 0;
    outcome = step("bot_2", options.length === 1 && options[0]!.key.endsWith(":leave") ? 0 :
      terminal ? options.findIndex(o=>o.label.startsWith("天穹之巅（已清")) : 0);
    if (terminal) terminalAfter = w.bots.get("bot_2")!.bag.find(x=>x.id==="lumen_feather")?.count ?? 0;
  }
  assert.match(outcome, /通过/);
  assert.equal(w.bots.get("bot_2")!.bag.find(x=>x.id==="lumen_ore"),undefined);
  assert.equal(terminalAfter, terminalBefore, "已经领取过的守卫奖励不能重复结算");
  assert.equal(w.bots.get("bot_1")!.wallet,beforeGold[0]!+7000);
  assert.equal(w.bots.get("bot_2")!.wallet,beforeGold[1]);
  assert.equal(ensureWorldTree(w).dream?.run, undefined);
});
test("visit 入梦、随时撤离、当日关闭、次日重开", async () => {
  const world = fresh(2);
  const bot = world.bots.get("bot_1")!;
  const ctx = {world,bot,plan:new ActionPlan(world.time,240)};
  const before = structuredClone(bot);
  assert.equal(executeTool(ctx,"visit",{place:"世界树",action:"gather",floor:1}).ok,false);
  assert.deepEqual(bot,before);
  assert.equal(ctx.plan.actions.length,0);
  assert.equal(ensureWorldTree(world).dream,undefined);
  for (const key of [world.day+":enter",world.day+":0:leave"]) {
    const result = executeTool(ctx,"visit",{place:"世界树",action:"gather",text:key});
    assert.ok(result.ok,JSON.stringify(result));
    await complete(world,bot.id,ctx.plan);
    ctx.plan=new ActionPlan(world.time,240);
  }
  assert.equal(dreamOptions(world,bot).length,0);
  world.day++;
  assert.equal(dreamOptions(world,bot).length,1);
});
test("开局祝福与路线合并选择；探索手记读写后保留", () => {
  let world = fresh(2);
  const bot = world.bots.get("bot_1")!;
  assert.equal(chooseDream(world, bot, `${world.day}:enter`)?.includes("年轮之梦"), true);
  const options = dreamOptions(world, bot);
  assert.equal(options.some(o => o.key.endsWith(":0") && o.key.includes(":blessing:")), true);
  assert.equal(options.some(o => o.key.endsWith(":leave")), true);
  assert.equal(options.some(o => o.key.endsWith(":memo")), false);
  assert.equal(options.some(o => o.label.startsWith("上次手记")), false);
  const blessingPath = options.find(o => o.key.includes(":blessing:"))!;
  assert.ok(chooseDream(world, bot, blessingPath.key));
  assert.equal(ensureWorldTree(world).dream?.run?.players[bot.id]?.blessings.length, 1);
  assert.equal(writeDreamJournal(world, bot, "树液在木壁上泛着金色微光。"), true);
  world = new GameWorld(deserializeWorld(serializeWorld(world)), opts);
  assert.equal(ensureWorldTree(world).dreamJournals?.[bot.id]?.[0]?.text, "树液在木壁上泛着金色微光。");
});
test("无影园丁是可选择的个人奇遇，并把关键事实跨日存档", () => {
  const world = fresh(2);
  const bot = world.bots.get("bot_1")!;
  chooseDream(world, bot, `${world.day}:enter`);
  const pickPath = (index: number) => {
    const choices = dreamOptions(world, bot);
    const key = choices.find(o => o.key.includes(":blessing:") && o.key.endsWith(`:${index}`))?.key
      ?? choices.find(o => o.key.endsWith(`:${index}`))?.key;
    assert.ok(key, JSON.stringify(choices));
    return chooseDream(world, bot, key);
  };
  pickPath(0); // 盘根大厅
  pickPath(0); // 树液瀑布
  pickPath(1); // 蜂巢小径
  pickPath(1); // 无影园丁
  const event = dreamOptions(world, bot);
  assert.ok(event.some(o => o.label.includes("把影子引回树下")));
  assert.ok(chooseDream(world, bot, event.find(o => o.key.endsWith(":help"))!.key));
  assert.deepEqual(ensureWorldTree(world).dreamFacts?.[bot.id], ["shadow_gardener"]);
  assert.equal(bot.energy, 90);
  assert.equal(ensureWorldTree(world).dream?.run?.players[bot.id]?.cargo.world_tree_resin, 2);
  const saved = new GameWorld(deserializeWorld(serializeWorld(world)), opts);
  saved.day++;
  const memory = ensureWorldTree(saved).dreamFacts?.[bot.id];
  assert.deepEqual(memory, ["shadow_gardener"]);
});
for (const island of ["雨庭","雷鸣岛"]) test(island+"：星落岛撤离保住两幕材料，满包寄存不重复",()=>{
  const w=fresh(27), b=w.bots.get("bot_1")!;
  b.bag=[{id:"wood",name:"木材",kind:"material",count:1}];
  const full=island==="雷鸣岛";
  b.bagCapacity=full?1:20;
  const pick=(name:string)=>{
    const option=dreamOptions(w,b).find(o=>o.label.includes(name));
    assert.ok(option,name);
    assert.ok(chooseDream(w,b,option.key));
    return option.key;
  };
  for(const name of ["入梦","盘根大厅","荧菌花园","蜂巢小径","年轮圣堂","古鹿圣坛","初晴台",island,"星落岛"]) pick(name);
  const islandView = toRenderWorld(w).dreamRooms!.find(room=>room.name==="星落岛");
  assert.match(islandView!.people[0]!.label,/空白地图/);
  const key=pick("携带收获离开");
  assert.equal(chooseDream(w,b,key),undefined);
  const mail=w.mailbox.filter(m=>m.recipient===b.id && m.subject==="树下的行囊");
  assert.equal(mail.length,full?1:0);
  const items=[...b.bag,...mail.flatMap(m=>m.items??[])];
  const count=(id:string)=>items.filter(i=>i.id===id).reduce((sum,i)=>sum+i.count,0);
  assert.equal(count("root_dew"),5);
  assert.equal(count("deep_sea_ore"),6);
  assert.equal(count("obsidian_ore"),island==="雨庭"?15:11);
  assert.equal(count("world_tree_resin"),island==="雷鸣岛"?7:5);
  assert.equal(count("lumen_ore"),2);
  assert.equal(count("lumen_feather"),2);
  assert.ok(!ensureWorldTree(w).canopyVictory);
});

for(const size of [1,2,3]) test(size+"人同步合战：两幕实收与行动时间",async t=>{
  const world=fresh(27);
  const a=world.bots.get("bot_1")!;
  if(size===3) world.bots.set("bot_3",{...structuredClone(a),id:"bot_3",name:"小星"});
  const party=[...world.bots.values()].slice(0,size);
  for(const b of party) b.bag=[];
  let minutes=0;
  for(const room of ["入梦","盘根大厅","树液瀑布","潮根王庭","年轮圣堂","古鹿圣坛","初晴台","雨庭","星落岛","漂流遗迹","天穹之巅"]){
    const durations:number[]=[];
    for(const [i,bot] of party.entries()){
      const choices=dreamOptions(world,bot).filter(o=>o.label.includes(room));
      const joint=choices.find(o=>o.key.includes(i===size-1?":join:":":wait:"));
      const choice=joint??choices[0];
      assert.ok(choice,room+bot.name);
      const plan=new ActionPlan(world.time,240);
      const res=executeTool({world,bot,plan},"visit",{place:"世界树",action:"gather",text:choice.key});
      assert.ok(res.ok,JSON.stringify(res));
      durations.push(plan.actions.at(-1)!.until-world.time);
      await complete(world,bot.id,plan);
    }
    minutes+=Math.max(...durations);
  }
  assert.equal(minutes,275);
  const items=party.flatMap(b=>b.bag).concat(world.mailbox.filter(m=>m.subject==="树下的行囊").flatMap(m=>m.items??[]));
  const totals=["deep_sea_ore","root_dew","obsidian_ore","world_tree_resin","lumen_ore","lumen_feather"]
    .map(id=>items.filter(x=>x.id===id).reduce((s,x)=>s+x.count,0));
  const scale=(n:number)=>Math.floor(n*(10+3*(size-1))/10);
  assert.deepEqual(totals,[1+scale(9),1+scale(4),8+scale(9),4+scale(1),4+scale(3),1+scale(3)]);
  t.diagnostic("总量 "+totals.join(",")+"；每小时 "+totals.map(n=>(60*n/minutes).toFixed(2)).join(","));
});

test("流星之愿：天气冲突和重放不扣物，只有醒着的户外居民亲历",()=>{
  const world=fresh(7),bot=world.bots.get("bot_1")!,other=world.bots.get("bot_2")!;
  const sleeping={...structuredClone(other),id:"asleep",asleep:true};
  world.bots.set(sleeping.id,sleeping);
  other.position.map="house";
  bot.bag=[{id:"meteor_wish",name:"流星之愿",kind:"material",count:2}];
  const fire=()=>executeTool({world,bot,plan:new ActionPlan(world.time,240)},"visit",{place:"世界树",action:"gather",text:"流星之愿"});
  world.day=2;
  world.time=1200;
  world.weather.type="rain";
  assert.equal(fire().ok,false);
  world.weather.type="sunny";
  assert.ok(fire().ok);
  assert.equal(fire().ok,false);
  assert.equal(bot.bag[0]!.count,1);
  const saved=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))),opts);
  assert.deepEqual(toRenderWorld(saved).meteor,{day:2,time:1200});
  assert.deepEqual(Object.keys(ensureWorldTree(saved).dreamLogs!),[bot.id]);
  saved.time+=15;
  assert.equal(toRenderWorld(saved).meteor,undefined);
});

test("同日已清分支的节点只允许通过，不再发公共材料", () => {
  const world = fresh(2);
  const a = world.bots.get("bot_1")!, b = world.bots.get("bot_2")!;
  for (const bot of [a,b]) chooseDream(world, bot, `${world.day}:enter`);
  const select = (bot: typeof a, idx: number) => {
    const options = dreamOptions(world, bot);
    const pathOption = options.find(o => o.key.endsWith(`:${idx}`));
    assert.ok(pathOption, JSON.stringify(options));
    return chooseDream(world, bot, pathOption.key);
  };
  select(a, 0); select(a, 0); select(a, 0); // 首位抵达树液瀑布并领取公共材料
  const firstCargo = ensureWorldTree(world).dream!.run!.players[a.id]!.cargo.root_dew;
  assert.equal(firstCargo, 2); // 大厅与瀑布各一份，余下三份由古鹿结算
  select(b, 0); select(b, 0); select(b, 0); // 后到者沿已清节点通行
  assert.equal(ensureWorldTree(world).dream!.run!.players[b.id]!.cargo.root_dew ?? 0, 0);
  assert.equal(ensureWorldTree(world).dream!.run!.players[b.id]!.cargo.deep_sea_ore ?? 0, 0);
  assert.equal(ensureWorldTree(world).dream!.run!.cleared.filter(name => name === "树液瀑布").length, 1);
});
test("四阶单人不挑战辉灵，漂流遗迹撤离后冶炼并培育到七阶", () => {
  const w = fresh(4), b = w.bots.get("bot_1")!;
  b.wallet = 120000;
  b.bag = [resourceItem("world_tree_catalyst",15).item, resourceItem("gold_ore",30).item];
  const count = (id:string) => b.bag.filter(i=>i.id===id).reduce((n,i)=>n+i.count,0);
  for (let trip=1; trip<=8; trip++) {
    b.hp = b.energy = 100;
    for (const stop of ["入梦","盘根大厅","荧菌花园","蜂巢小径","年轮圣堂","古鹿圣坛","初晴台","雨庭","星落岛","漂流遗迹","携带收获离开"]) {
      const option = dreamOptions(w,b).find(o=>o.label.includes(stop));
      assert.ok(option,trip+":"+stop);
      assert.ok(chooseDream(w,b,option.key));
    }
    const ore = b.bag.find(i=>i.id==="lumen_ore")!;
    assert.ok(ore);
    if (ore.count>=5) {
      const batch = resolveMachineJob("furnace",ore,w.day);
      assert.ok(batch.ok);
      assert.deepEqual(batch.extraConsume,{id:"gold_ore",count:5});
      const gold = b.bag.find(i=>i.id==="gold_ore")!;
      assert.ok(gold.count>=5);
      gold.count -= 5;
      ore.count -= batch.consume;
      b.bag = b.bag.filter(i=>i.count>0);
      assert.equal(batch.job.readyDay,w.day+1);
      b.bag.push(batch.job.output);
    }
    w.day++;
    if (count("lumen_gold_bar")>=2) {
      const result = executeTool({world:w,bot:b,plan:new ActionPlan(w.time,240)},"visit",{place:"世界树",action:"upgrade"});
      assert.ok(result.ok,JSON.stringify(result));
    }
    assert.ok(!ensureWorldTree(w).canopyVictory);
  }
  assert.equal(ensureWorldTree(w).stage,7);
  assert.equal(b.wallet,0);
  assert.equal(count("lumen_ore"),2);
  assert.equal(count("lumen_feather"),4);
});

test("七阶后培育按明示材料价值扣养分，超额结转且不扫背包", () => {
  assert.equal(worldTreeNurtureCost(7).gold,20_000);
  assert.equal(worldTreeNurtureCost(7).nutrientValue,40_000);
  assert.deepEqual(worldTreeCombatBonuses(8),{atk:23,def:15,agi:7,res:21,temporaryHp:5});
  const world = fresh(7);
  const bot = world.bots.get("bot_1")!;
  bot.position = { ...WORLD_TREE_POS };
  bot.wallet = 100_000;
  bot.bag = [
    { id:"lumen_ore", name:"辉石", kind:"mineral", count:99 },
    { id:"obsidian_ore", name:"黑曜石", kind:"mineral", count:50 },
    { id:"wood", name:"木材", kind:"material", count:1 },
  ];
  const ctx = { world, bot, plan:new ActionPlan(world.time, 240) };
  const insufficient = executeTool(ctx,"visit",{place:"世界树",action:"upgrade",items:[{item:"lumen_ore",count:99}]});
  assert.equal(insufficient.ok,false);
  assert.equal(bot.wallet,100_000);
  assert.equal(bot.bag.find(item=>item.id==="lumen_ore")?.count,99);
  const result = executeTool(ctx,"visit",{place:"世界树",action:"upgrade",items:[
    {item:"lumen_ore",count:99},{item:"obsidian_ore",count:47},
  ]});
  assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(ensureWorldTree(world).stage,8);
  assert.equal(bot.wallet,80_000);
  assert.equal(ensureWorldTree(world).nutrientCredit,140);
  assert.match(String(result.花费),/本次抵扣 0 G/);
  assert.match(String(result.养分),/余额 140 G/);
  assert.equal(bot.bag.find(item=>item.id==="lumen_ore"),undefined);
  assert.equal(bot.bag.find(item=>item.id==="obsidian_ore")?.count,3);
  assert.equal(bot.bag.find(item=>item.id==="wood")?.count,1);
  const saved=new GameWorld(deserializeWorld(serializeWorld(world)),opts);
  const next=saved.bots.get(bot.id)!;
  next.bag=[resourceItem("lumen_ore",50).item,resourceItem("lumen_ore",49).item,resourceItem("obsidian_ore",99).item];
  const ninth=executeTool({world:saved,bot:next,plan:new ActionPlan(saved.time,240)},"visit",{
    place:"世界树",action:"upgrade",items:[{item:"lumen_ore",count:99},{item:"obsidian_ore",count:99}]
  });
  assert.ok(ninth.ok,JSON.stringify(ninth));
  assert.match(String(ninth.花费),/本次抵扣 140 G/);
  assert.equal(next.wallet,55000);
  assert.equal(ensureWorldTree(saved).stage,9);
  assert.match(String(ninth.养分),new RegExp("余额 "+ensureWorldTree(saved).nutrientCredit+" G"));
});
test("云冠危险奇遇展示代价与可用攀爬绳，撤离和渡险按选择结算", () => {
  const world = fresh(4);
  const bot = world.bots.get("bot_1")!;
  chooseDream(world,bot,`${world.day}:enter`);
  const traveler = ensureWorldTree(world).dream!.run!.players[bot.id]!;
  traveler.pendingEvent = "root_snare";
  const options = dreamOptions(world,bot);
  assert.ok(options.some(o=>o.label.includes("损失 15 点健康")));
  assert.ok(!options.some(o=>o.label.includes("消耗攀爬绳")));
  bot.bag.push({id:"climbing_rope",name:"攀爬绳",kind:"tool",count:1});
  assert.ok(dreamOptions(world,bot).some(o=>o.key.endsWith(":rope")));
  const hp = bot.hp;
  assert.ok(chooseDream(world,bot,`${world.day}:event:root_snare:brace`));
  assert.equal(bot.hp,hp-15);
  assert.equal(traveler.pendingEvent,undefined);
  assert.equal(traveler.step,1);
});
test("渲染状态透出梦境位置、祝福和可选行动", () => {
  const world = fresh(4);
  const bot = world.bots.get("bot_1")!;
  chooseDream(world,bot,`${world.day}:enter`);
  const first = toRenderWorld(world).worldTreeDream!;
  assert.equal(first.active,true);
  assert.deepEqual(first.entered,[bot.name]);
  assert.equal(first.residents[0]?.position,undefined);
  const option = dreamOptions(world,bot).find(o=>o.key.includes(":blessing:") && o.key.endsWith(":0"))!;
  chooseDream(world,bot,option.key);
  const active = toRenderWorld(world).worldTreeDream!;
  assert.equal(active.residents[0]?.position,"盘根大厅");
  assert.ok(active.residents[0]?.blessings.length);
  assert.ok(active.residents[0]?.choices.length);
});

test("年轮祝福接入战斗技能并在战报中说明触发", () => {
  const monster = { name: "测试木灵", isBoss: false, hp: 180, atk: 1, def: 0, agi: 1, damageType: "physical" as const };
  const base: PlayerCombatStats = { atk: 20, def: 20, agi: 20, res: 20, healOnWin: 0, mineShield: 0, skills: [] };
  const gale = simulateTowerBattle({ ...base, skills: ["疾风追击"] }, 100, monster, "小深");
  assert.ok(gale.skillsTriggered.includes("疾风追击"));
  assert.ok(gale.roundLog?.some(line => line.includes("疾风追击")));
  const thunder = simulateTowerBattle({ ...base, skills: ["雷鸣破势"] }, 100, monster, "小深");
  assert.ok(thunder.skillsTriggered.includes("雷鸣破势"));
  assert.ok(thunder.roundLog?.some(line => line.includes("雷鸣破势")));
  const thorn = simulateTowerBattle({ ...base, skills: ["荆棘反刺"] }, 100, { ...monster, hp: 300, atk: 10 }, "小深");
  assert.ok(thorn.skillsTriggered.includes("荆棘反刺"));
  assert.ok(thorn.roundLog?.some(line => line.includes("荆棘反刺")));
});

test("云冠奇物在抵达星落岛后写入局内状态", () => {
  const world = fresh(4);
  const bot = world.bots.get("bot_1")!;
  chooseDream(world, bot, `${world.day}:enter`);
  for (let step = 0; step < 8; step++) {
    const options = dreamOptions(world, bot).filter(o => !o.key.endsWith(":leave"));
    const option = options.find(o => o.key.endsWith(":0")) ?? options[0];
    assert.ok(option, JSON.stringify(options));
    assert.ok(chooseDream(world, bot, option.key));
  }
  assert.ok(ensureWorldTree(world).dream?.run?.players[bot.id]?.relics.includes("空白地图"));
  assert.ok(toRenderWorld(world).worldTreeDream?.residents[0]?.relics.includes("空白地图"));
  const restored = new GameWorld(deserializeWorld(serializeWorld(world)), opts);
  const resident = restored.bots.get(bot.id)!;
  const route = dreamOptions(restored, resident).find(o => o.label.includes("倒悬风道"))!;
  assert.match(route.label, /地图远望：天穹之巅·树冠辉灵/);
  assert.match(chooseDream(restored, resident, route.key)!, /枝桥/);
  const effort = dreamOptions(restored, resident).find(o => o.key.endsWith(":energy"))!;
  resident.energy = 0;
  assert.equal(chooseDream(restored, resident, effort.key), undefined);
  assert.ok(dreamOptions(restored, resident).some(o => o.key.endsWith(":retreat")));
});
