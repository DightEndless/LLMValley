import test from "node:test";
import assert from "node:assert/strict";
import {createTown} from "../core/new-town.ts";
import {serializeWorld,deserializeWorld} from "../core/save.ts";
import {reflectSelf,recall,profile} from "../core/growth.ts";
import {recordToday} from "../core/memory.ts";
import {buildContext, buildSystemPrompt} from "../agent/context.ts";
import {GameWorld} from "../core/world.ts";

test("通信关系随居民存读，单人跨次元，多人独立",()=>{
  const single=createTown({driverMode:"fake",residents:[{name:"小奇"}]});
  if(!single.ok) throw Error(single.error);
  assert.equal(single.world.bots.get("bot_1")!.persona.userBond,"用户与 AI");
  const pair=createTown({driverMode:"fake",residents:[{name:"小奇",persona:{userBond:"以前的同桌"}},{name:"小文"}]});
  if(!pair.ok) throw Error(pair.error);
  const world=deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(pair.world))));
  const first=world.bots.get("bot_1")!, second=world.bots.get("bot_2")!;
  assert.equal(second.persona.userBond,"远方的朋友");
  for(const asSelf of [true,false]){
    assert.match(buildSystemPrompt(first,{asSelf}),/以前的同桌/);
    assert.doesNotMatch(buildSystemPrompt(second,{asSelf}),/以前的同桌/);
  }
});

test("七天同样钓鱼，动机不同，存读档不改变人设",()=>{
  const result=createTown({driverMode:"fake",residents:[{name:"小奇",persona:{wish:"去看海"}},{name:"小文"}]});
  if(!result.ok) throw Error(result.error);
  let state=result.world;
  for(let day=1;day<=7;day++){
    state.day=day;
    for(const b of state.bots.values()){
      b.todayLog=[];
      const t=(day-1)*1440+420;
      recordToday(b,t,"湖边钓到一条鱼");
      const args={kind:"自我认识",topic:"钓鱼",text:"我喜欢等鱼上钩",source:b.todayLog[0],motive:"谋生"};
      assert.equal(reflectSelf(b,day,t-1,{...args,motive:"自愿"}).ok,false);
      assert.equal(reflectSelf(b,day,t,args).ok,false);
      const chosen=b.name==="小奇"?{...args,kind:"习惯",text:"手头紧时去钓鱼"}:{...args,motive:"自愿"};
      assert.ok(reflectSelf(b,day,t,chosen).ok);
      assert.equal(reflectSelf(b,day,t,chosen).ok,false);
    }
    state=deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(state))));
  }
  const a=state.bots.get("bot_1")!,b=state.bots.get("bot_2")!;
  assert.match(recall(a,7,[]),/去看海/);
  assert.doesNotMatch(recall(a,7,[]),/喜欢/);
  assert.match(recall(b,7,[]),/喜欢/);
  assert.equal(profile(b,7).length,1);
  recordToday(a,480,"到了海边");
  assert.ok(reflectSelf(a,7,480,{source:"08:00 到了海边",kind:"愿望",topic:"最初的愿望",motive:"自愿",text:"海水真凉",end:"完成"}).ok);
  assert.doesNotMatch(recall(a,7,[]),/去看海/);
});

test("长期目标跨季给事实标注且不自动改标题；涉及未完工工程时展示实时缺口", () => {
  const result = createTown({ driverMode: "fake", initialSeason: "spring", residents: [{ name: "小言" }, { name: "小深" }] });
  if (!result.ok) throw Error(result.error);
  const world = new GameWorld(result.world, { agent: async () => ({ nextWakeIn: 120 }) });
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 10_373;
  bot.personalGoal = { title: "种草莓顺便修老灯塔", next: "先攒材料和看草莓", startedDay: 13, updatedDay: 20 };
  world.farm.chest = [
    { id: "wood", name: "木材", kind: "material", count: 120 },
    { id: "stone", name: "石头", kind: "material", count: 120 },
    { id: "quartz", name: "石英", kind: "mineral", count: 10 },
    { id: "copper_bar", name: "铜锭", kind: "material", count: 10 },
    { id: "iron_bar", name: "铁锭", kind: "material", count: 4 },
  ];

  // 同季不提示跨季，但展示老灯塔实时缺口（铁锭差1、金锭差5、齿轮差1、鱼干差5、羽绒布差2；个人款已够）
  world.day = 25;
  world.season = "spring";
  world.time = (world.day - 1) * 1440 + 360;
  const springCtx = buildContext(bot, world);
  const springGoal = springCtx.split("\n").find((l) => l.startsWith("【我的长期目标】")) ?? "";
  assert.doesNotMatch(springGoal, /现已进入/);
  assert.match(springGoal, /修缮海湾老灯塔.*当前缺口/);
  assert.match(springGoal, /铁锭×1/);
  assert.match(springGoal, /金锭×5/);
  assert.match(springGoal, /鱼干×5/);
  assert.doesNotMatch(springGoal, /木材×/);
  assert.doesNotMatch(springGoal, /个人还差/);

  // 进入夏季：保留原目标标题不自动清空，附客观跨季事实提醒
  world.day = 29;
  world.season = "summer";
  world.time = (world.day - 1) * 1440 + 360;
  const summerGoal = buildContext(bot, world).split("\n").find((l) => l.startsWith("【我的长期目标】")) ?? "";
  assert.equal(bot.personalGoal.title, "种草莓顺便修老灯塔");
  assert.match(summerGoal, /本目标立于春季第13天、上次更新于春季，现已进入夏季/);
});
