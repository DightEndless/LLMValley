import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { formatFarm, buildContext } from "../agent/context.ts";
import { findLandmark } from "../data/town-life.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { GameWorld, ActionPlan } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { runAutomationAtDawn } from "../core/automation.ts";
import { normalizePantry } from "../core/culinary.ts";
import { grantResearchXp } from "../core/research.ts";
import { ensureTownProjects } from "../core/town-projects.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { repackWorkshopShed } from "../core/workshop-sheds.ts";
import { cropById } from "../data/game-data.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import type { MachineKind, Item, FarmMachine } from "../types.ts";

import { processBatch } from "../core/talent-effects.ts";
import { tickLivestockAtDawn } from "../core/livestock.ts";
test("短单即时入仓只消耗一批",()=>{
 const w=fresh("mayo_maker");
 ensureBotResearch(w.bots.get("bot_1")!).engineering={level:5,xp:2000,spec:"automation_engineer",mastery:"speed"};
 w.farm.machines![0]!.timeCredit=100;
 w.automation.inputBin=[stock("egg",2)];
 runAutomationAtDawn(w);
 assert.equal(w.automation.inputBin[0]?.count,1);
 assert.equal(w.automation.outputBin[0]?.count,1);
 assert.equal(w.farm.machines![0]!.job,undefined);
});
test("四季牧歌按鹅蛋和鹅绒分别累计",()=>{
 const w=fresh();
 ensureBotResearch(w.bots.get("bot_1")!).farming_ranch={level:5,xp:2000,spec:"ranch_artisan",mastery:"pasture"};
 w.farm.animals=[{id:"g",name:"鹅",kind:"goose",housing:"coop",ageDays:5,fedToday:true,pettedToday:false}];
 w.farmUpgrades.push("coop");
 const g=w.farm.animals[0]!;
 for(let i=0;i<8;i++){
   g.fedToday=true;
   tickLivestockAtDawn(w);
   assert.equal(g.readyProduce?.id,i%2?"goose_egg":"goose_down");
   assert.equal(g.readyProduce?.count,i>=6?2:1);
   delete g.readyProduce;
 }
});
import { ensureBotResearch } from "../core/research.ts";
test("单日工期折扣跨读档抵长单，重复高速不叠加",()=>{
  let w=fresh("cheese_press");
  const a=w.bots.get("bot_1")!;
  ensureBotResearch(a).engineering={xp:2000,level:5,spec:"automation_engineer",mastery:"speed"};
  w.bots.set("peer",{...a,id:"peer"});
  function run(days:number){
    const job={readyDay:w.day+days,output:stock("artisan_cheese")};
    processBatch(w,w.farm.machines![0]!,job,true,true);
    return job.readyDay-w.day;
  }
  for(let i=0;i<4;i++)assert.equal(run(1),1);
  assert.equal(w.farm.machines![0]!.timeCredit,100);
  w=new GameWorld(deserializeWorld(structuredClone(serializeWorld(w))),options);
  assert.equal(run(1),0);
  assert.equal(run(1),1);
  assert.equal(w.farm.machines![0]!.timeCredit,50);
});
const options = { agent: async () => ({ nextWakeIn: 120 }) };
function fresh(...kinds: MachineKind[]) {
  const world = new GameWorld(makeWorld({ botPersona: {
    name: "小禾", background: "", traits: [], speechStyle: "", likes: [], dislikes: [],
  } }), options);
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 5000;
  bot.learnedRecipes = ["cheese_gratin","caviar_butter_toast"];
  world.farmUpgrades.push("workshop");
  world.farm.machines = kinds.map((kind,i) => ({kind,id:"m"+i,location:"workshop"}));
  world.farm.pantry = normalizePantry({salt:2,oil:{0:2}});
  Object.assign(world.automation,{siloBuilt:true,siloTier:1,hubLevel:1});
  return world;
}
function stock(id: string, count=1): Item {
  const c = cropById(id);
  return c ? {id,kind:"crop",name:c.name,count} : itemStack(catalogItem(id)!, count);
}
function act(world: GameWorld, action:string, target?:string, item?:string, to?:string) {
  return executeTool({world,bot:world.bots.get("bot_1")!,plan:new ActionPlan(world.time,240)}, "craft", {action,target,item,to});
}
function line(w:GameWorld, target:string, item:string, to="output_bin") {
  const r=act(w,"line",target,item,to);
  assert.ok(r.ok,String(r.error));
}
async function dawn(w:GameWorld) {
  const day=w.day;
  while(w.day===day) assert.ok(await w.step());
}
test("瓦特手记：断线诊断、读完入记忆、读档只保留摘记", async()=>{
  const w=fresh("cheese_press","auto_cooker");
  w.automation.inputBin=[stock("milk",3),stock("broccoli"),stock("tomato")];
  line(w,"m1","奶酪焗时蔬","shipping_bin");
  await dawn(w);
  await dawn(w);
  const bot=w.bots.get("bot_1")!;
  const report=formatFarm(w,bot);
  assert.match(report,/不会自动回流.*手工奶酪×1/);
  assert.match(report,/未接线的奶酪机：m0/);
  assert.match(report,/item=watt-workshop/);
  bot.position=findLandmark("library")!.position;
  const plan=new ActionPlan(w.time,240);
  const read=executeTool({world:w,bot,plan},"visit",{place:"图书馆",action:"read",item:"瓦特的工坊手记"});
  assert.ok(read.ok,String(read.error));
  assert.match(JSON.stringify(read.book),/第三晨出菜.*多磨面粉.*咖啡是我请的/);
  assert.equal(bot.knowledge.has("book:watt-workshop"),false);
  const action=plan.actions.at(-1)!;
  w.queue=[];
  w.schedule({at:action.until,type:"action_done",bot:bot.id,action});
  await w.step();
  const restored=new GameWorld(deserializeWorld(structuredClone(serializeWorld(w))),options);
  const reader=restored.bots.get(bot.id)!;
  assert.ok(reader.knowledge.has("book:watt-workshop"));
  assert.doesNotMatch(formatFarm(restored,reader),/item=watt-workshop/);
  const context=buildContext(reader,restored);
  assert.match(context,/先给终点定去向/);
  assert.doesNotMatch(context,/咖啡是我请的/);
});
test("奶酪线：实际三晨交接、独立托管、读档和缺料恢复", async()=>{
  let w=fresh("cheese_press","auto_cooker","mayo_maker");
  w.automation.inputBin=[stock("milk",2),stock("broccoli",2),stock("tomato"),stock("egg")];
  line(w,"m1","奶酪焗时蔬");
  const setup = act(w,"line","m0","牛奶","m1");
  assert.match(JSON.stringify(setup), /"最早完工日":4,"预计货值":473/);
  assert.equal(w.farm.pantry?.salt,2);
  await dawn(w);
  assert.equal(w.farm.machines![0]?.job?.output.id,"artisan_cheese");
  assert.equal(w.farm.machines![2]?.job?.output.id,"mayonnaise");
  w=new GameWorld(deserializeWorld(structuredClone(serializeWorld(w))),options);
  await dawn(w);
  const machines=w.farm.machines!;
  assert.equal(machines[1]?.job?.output.unitPrice,473);
  assert.ok(machines[0]?.job);
  assert.equal(w.farm.pantry?.salt,1);
  await dawn(w);
  assert.equal(w.automation.outputBin.find(x=>x.id==="cheese_gratin")?.count,1);
  assert.equal(w.automation.outputBin.some(x=>x.id==="artisan_cheese"),false);
  assert.match(machines[1]?.line?.wait??"",/番茄/);
  assert.equal(w.farm.pantry?.salt,1);
  const bot=w.bots.get("bot_1")!;
  bot.bag=[stock("tomato")];
  assert.match(formatFarm(w,bot),/背包有：番茄×1/);
  assert.match(toRenderWorld(w).machines[1]!.lineText!,/奶酪焗时蔬.*成品仓.*番茄/);
  const repair=executeTool({world:w,bot,plan:new ActionPlan(w.time,240)},"visit",
    {place:"工坊料仓", action:"contribute", item:"番茄", count:1});
  assert.ok(repair.ok,String(repair.error));
  await dawn(w);
  assert.equal(w.farm.pantry?.salt,0);
  assert.equal(machines[0]?.job,undefined);
  await dawn(w);
  assert.equal(w.automation.outputBin.find(x=>x.id==="cheese_gratin")?.count,2);
});

test("工程门槛、手工开机、三槽重排",()=>{
  const w=fresh();
  const bot=w.bots.get("bot_1")!;
  bot.bag=[stock("iron_bar",4),stock("copper_bar",2),stock("gear_assembly",2),stock("pressure_valve")];
  assert.equal(act(w,"make",undefined,"料理机").ok,false);
  ensureTownProjects(w).projects.rebuild_library.completedDay=1;
  grantResearchXp(w,bot,"engineering",320);
  const result=act(w,"make",undefined,"料理机");
  assert.ok(result.ok,String(result.error));
  assert.equal(bot.bag.length,0);
  const m=w.farm.machines![0]!;
  bot.bag.push(stock("artisan_cheese"),stock("broccoli"),stock("tomato"));
  assert.ok(act(w,"load",m.id,"奶酪焗时蔬").ok);
  assert.equal(m.job?.output.unitPrice,473);
  assert.equal(bot.bag.length,0);
  const kinds:MachineKind[]=["auto_cooker","cheese_press","auto_cooker","furnace","drying_rack","mayo_maker"];
  const machines:FarmMachine[]=kinds.map((kind,i)=>({id:"m"+i,kind,shedId:"a",location:"workshop"}));
  repackWorkshopShed({id:"a",x:0,y:0,w:6,h:4,name:"棚"},machines);
  const cells=new Set<string>();
  for (const machine of machines) {
    const {x,y}=machine.pos!, {w}=machine.span!;
    for(let i=0;i<w;i++) cells.add([x-(w-1)/2+i,y].join(","));
  }
  assert.equal(cells.size,12);
});

test("双支线汇合：学习与农舍、拒绝错误连接、暂停、高级两天、终点独立出货",async()=>{
  const w=fresh("auto_cooker","cheese_press","simmering_kettle");
  assert.equal(act(w,"line","m0","鱼子酱黄油脆吐司").ok,false);
  w.farmUpgrades.push("house_upgrade");
  line(w,"m0","鱼子酱黄油脆吐司","shipping_bin");
  assert.equal(act(w,"line","m2","苹果","m0").ok,false);
  assert.equal(act(w,"line","m2","鲜鱼子","m2").ok,false);
  line(w,"m1","milk","m0");
  line(w,"m2","fish_roe","m0");
  assert.equal(act(w,"unline","m0").ok,false);
  w.automation.inputBin=[stock("milk"),stock("fish_roe"),stock("garlic_baguette"),stock("caviar")];
  w.automation.paused=true;
  await dawn(w);
  assert.ok(!w.farm.machines!.some(m=>m.job));
  w.automation.paused=false;
  for(let i=0;i<6;i++) await dawn(w);
  const job=w.farm.machines![0]!.job!;
  assert.equal(job.readyDay,w.day+2);
  assert.equal(job.output.unitPrice,1514);
  assert.equal(w.automation.inputBin.find(x=>x.id==="caviar")?.count,1);
  await dawn(w);
  await dawn(w);
  assert.equal(w.farm.lastShippingReport?.total,1514);
});

test("黑曜合金：五批接力与临时缓存可退回",async()=>{
  const w=fresh("furnace","furnace");
  w.automation.inputBin=[stock("iron_ore",25),stock("obsidian_ore",5)];
  line(w,"m1","obsidian_ore");
  line(w,"m0","iron_ore","m1");
  for(let i=0;i<4;i++) await dawn(w);
  const fork=new GameWorld(deserializeWorld(structuredClone(serializeWorld(w))),options);
  assert.equal(fork.farm.machines![1]?.line?.reserve?.length,3);
  assert.ok(act(fork,"unline","m0").ok);
  await dawn(fork);
  assert.ok(act(fork,"unline","m0").ok);
  assert.ok(act(fork,"unline","m1").ok);
  assert.equal(fork.automation.inputBin.find(i=>i.id==="iron_bar")?.count,4);
  await dawn(w);
  await dawn(w);
  assert.equal(w.farm.machines![1]?.job?.output.id,"obsidian_alloy");
  await dawn(w);
  assert.equal(w.automation.outputBin[0]?.id,"obsidian_alloy");
});
test("仓满、缺调料不吞物；无配方的料理机不抢晾晒原料",()=>{
  const w=fresh("auto_cooker","auto_cooker");
  line(w,"m0","煎蛋");
  w.automation.inputBin=[stock("egg"),stock("apple")];
  w.farm.pantry=normalizePantry();
  runAutomationAtDawn(w);
  assert.equal(w.automation.inputBin.length,2);
  assert.match(w.farm.machines![0]?.line?.wait??"",/调料/);
  w.automation.outputBin=Array.from({length:36},()=>stock("stone",99));
  w.farm.machines![0]!.job={inputName:"煎蛋",readyDay:w.day,output:stock("fried_egg")};
  runAutomationAtDawn(w);
  assert.equal(w.farm.machines![0]?.job?.output.id,"fried_egg");
});

test("双居民共用产线：公共维护费、低价优先、星级分流及公共到账",async()=>{
  const w=fresh("auto_cooker");
  const first=w.bots.get("bot_1")!;
  w.bots.set("bot_2",makeBot({id:"bot_2",persona:{...first.persona,name:"小麦"}}));
  w.farm.publicTreasury=0;
  w.automation.inputBin=[{...stock("egg"),quality:2},stock("egg")];
  line(w,"m0","煎蛋","shipping_bin");
  await dawn(w);
  assert.equal(w.automation.inputBin.length,2);
  assert.equal(w.automation.lastReport?.ran,false);
  w.farm.publicTreasury=100;
  await dawn(w);
  assert.equal(w.automation.inputBin[0]?.quality,2);
  assert.equal(w.farm.machines![0]?.job?.output.unitPrice,66);
  w.automation.minQualityForDirectShip=2;
  await dawn(w);
  assert.equal(w.farm.publicTreasury,100-50+66+63);
  assert.equal(w.automation.inputBin.length,0);
});

test("中枢槽位竞争：同配方轮换开工，手动投料不能插队",async()=>{
  const w=fresh("auto_cooker","auto_cooker","furnace","furnace","furnace");
  const machines=w.farm.machines!;
  for(const m of machines.slice(2)) {
    m.location="house";
    m.job={readyDay:9,inputName:"铜矿",output:stock("copper_bar")};
  }
  w.automation.inputBin=[stock("egg",2)];
  line(w,"m0","煎蛋");
  line(w,"m1","煎蛋");
  assert.equal(act(w,"load","m0","煎蛋").ok,false);
  await dawn(w);
  const busy=machines.find(m=>m.kind==="auto_cooker" && m.job)!;
  assert.ok(busy);
  assert.equal(w.automation.lastReport?.managedSlotsUsed,15);
  await dawn(w);
  assert.ok(machines.some(m=>m!==busy && m.kind==="auto_cooker" && m.job));
  assert.equal(w.automation.outputBin[0]?.count,1);
});

test("全自产吐司：两台料理机独立开工、跨日读档、外购法棍不被挪用", async () => {
  let w = fresh("stone_mill","auto_cooker","cheese_press","simmering_kettle","auto_cooker");
  w.farmUpgrades.push("house_upgrade");
  w.bots.get("bot_1")!.learnedRecipes!.push("garlic_baguette");
  w.automation.inputBin = [stock("wheat",2),stock("garlic"),stock("milk"),stock("fish_roe"),stock("garlic_baguette")];
  line(w,"m4","鱼子酱黄油脆吐司","shipping_bin");
  line(w,"m3","鱼卵","m4");
  line(w,"m2","牛奶","m4");
  line(w,"m1","蒜香法棍","m4");
  const config = act(w,"line","m0","小麦","m1");
  assert.match(JSON.stringify(config), /"最早完工日":9,"预计货值":1646/);
  await dawn(w);
  assert.equal(w.farm.machines![0]?.job?.output.id,"flour");
  await dawn(w);
  assert.equal(w.farm.machines![1]?.job?.output.unitPrice,95);
  assert.equal(w.farm.pantry!.oil["0"],1);
  w = new GameWorld(deserializeWorld(structuredClone(serializeWorld(w))),options);
  while (w.day < 7) await dawn(w);
  assert.equal(w.farm.machines![4]?.job?.output.unitPrice,1646);
  assert.equal(w.automation.inputBin.length,1);
  assert.equal(w.automation.inputBin[0]?.id,"garlic_baguette");
  assert.equal(w.automation.inputBin[0]?.unitPrice,undefined);
  assert.equal(w.farm.machines![1]?.job,undefined);
  while (w.day < 9) await dawn(w);
  assert.equal(w.farm.lastShippingReport?.total,1646);
  assert.ok(w.compendium?.discovered.includes("flour"));
});

test("石磨坊工程门槛、混星磨粉、面包和两份麦琪配方、外购商品原价", async () => {
  const w = fresh();
  const bot = w.bots.get("bot_1")!;
  bot.bag = [stock("wood",20),stock("stone",30),stock("gear_assembly")];
  assert.equal(act(w,"make",undefined,"磨坊").ok,false);
  ensureTownProjects(w).projects.rebuild_library.completedDay = 1;
  grantResearchXp(w,bot,"engineering",120);
  const built=act(w,"make",undefined,"石磨坊");
  assert.ok(built.ok,String(built.error));
  const id=w.farm.machines![0]!.id;
  bot.bag=[stock("wheat")];
  assert.equal(act(w,"load",id,"小麦").ok,false);
  bot.bag.push({...stock("wheat"),quality:4});
  assert.ok(act(w,"load",id,"小麦").ok);
  assert.equal(w.farm.machines![0]?.job?.output.quality,2);
  assert.equal(bot.bag.length,0);
  w.automation.paused=true;
  await dawn(w);
  assert.ok(act(w,"collect",id).ok);
  assert.ok(act(w,"cook",undefined,"面包").ok);
  assert.equal(bot.bag[0]?.unitPrice,53);
  bot.bag=[stock("flour",4),stock("garlic"),stock("milk")];
  const visit=(args:Record<string,unknown>)=>executeTool({world:w,bot,plan:new ActionPlan(w.time,240)},"visit",{place:"麦金百货",...args});
  for (const [item,level,unit] of [["蒜香法棍",6,95],["海盐可颂",40,147]] as const) {
    assert.equal(act(w,"cook",undefined,item).ok,false);
    w.npcs.get("npc_02")!.friendship[bot.id]=level;
    const learned=visit({action:"learn",item,confirm:true});
    assert.ok(learned.ok,String(learned.error));
    assert.ok(act(w,"cook",undefined,item).ok);
    assert.ok(bot.bag.some(x=>x.name===item && x.unitPrice===unit));
  }
  const before=bot.wallet;
  const bought=visit({action:"buy",item:"蒜香法棍",count:1});
  assert.ok(bought.ok,String(bought.error));
  assert.equal(catalogItem("garlic_baguette")!.buyPrice,32);
  assert.equal(before-bot.wallet,30,"麦琪好感40后享原有95折");
  assert.equal(bot.bag.find(x=>x.id==="garlic_baguette"&&!x.unitPrice)?.count,2);
});

test("果浆和自制可颂汇合，按高级料理两天出成品",async()=>{
  const w=fresh("stone_mill","auto_cooker","simmering_kettle","auto_cooker");
  w.farmUpgrades.push("house_upgrade");
  w.bots.get("bot_1")!.learnedRecipes!.push("salt_croissant","croissant_syrup_tart");
  w.automation.inputBin=[stock("wheat",2),stock("milk",2),stock("apple"),stock("strawberry")];
  line(w,"m3","可颂果浆塔");
  line(w,"m2","苹果","m3");
  line(w,"m1","海盐可颂","m3");
  line(w,"m0","小麦","m1");
  while(w.day<8) await dawn(w);
  const tart=w.automation.outputBin[0]!;
  assert.equal(tart.id,"croissant_syrup_tart");
  assert.equal(tart.unitPrice,1324);
  assert.equal(tart.quality,1);
});

test("未接线石磨坊能合并两格小麦，单份不扣；普通仓不消耗其他作物",async()=>{
  const w=fresh("stone_mill");
  w.automation.inputBin=[stock("apple"), stock("wheat")];
  await dawn(w);
  assert.equal(w.automation.inputBin.length,2);
  w.automation.inputBin.push({...stock("wheat"),quality:2});
  await dawn(w);
  assert.deepEqual(w.automation.inputBin,[stock("apple")]);
  await dawn(w);
  assert.equal(w.automation.outputBin[0]?.id,"flour");
  assert.equal(w.automation.outputBin[0]?.quality,1);
});
