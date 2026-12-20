import assert from "node:assert/strict";
import test from "node:test";
import { makeWorld } from "../data/init-world.ts";
import { cropById } from "../data/game-data.ts";
import { executeTool } from "../agent/tools.ts";
import { GameWorld, ActionPlan } from "../core/world.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { refreshDailyCommissions } from "../core/mailbox.ts";
import { recordSeenNpcFormB } from "../core/npcs.ts";
import { listRelevantTutorialHints } from "../core/tutorial-hints.ts";
import { lifestyleLead, familiarExperts } from "../core/tutorial-hints.ts";
import { talkToNpc } from "../core/npcs.ts";
import { ensureWorldTree } from "../core/world-tree.ts";
import { checkAllVillagersMetReward } from "../core/npcs.ts";
import { claimMailboxAttachments, enqueueMail, mailPreview, readMailbox } from "../core/mailbox.ts";
import { ensureAquaculture } from "../core/aquaculture.ts";
import { townProjectsSummary } from "../core/town-projects.ts";
import { toolLevel } from "../core/tool-levels.ts";
import { readFileSync } from "node:fs";

const persona = { name: "工程验收", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const setup = () => new GameWorld(makeWorld({ botPersona: persona }), { agent: async () => ({}) });

test("同一话题随说话人变化，照料和报价分开", async () => {
  const w = setup(), b = w.bots.get("bot_1")!;
  b.wallet = 500;
  const ask = async (id:string, q:string) => (await talkToNpc(w,w.npcs.get("npc_"+id)!,b,w.time,q)).line!;
  assert.match(await ask("03","鱼饵哪里找？"), /两颗/);
  assert.match(await ask("15","鱼饵哪里找？"), /我也喜欢/);
  assert.match(await ask("16","鱼饵哪里找？"), /挂钩/);
  assert.match(await ask("10","怎么养鸡？"), /大副/);
  assert.match(await ask("10","养鸡的低矮围栏多少钱？"), /伍德/);
  assert.match(await ask("08","怎么养鸡？"), /每天/);
  assert.match(await ask("17","怎么养鸡？"), /原地/);
  for (const id of ["08","17"]) assert.match(await ask(id,"低矮围栏多少钱？"),/250 G/);
});

test("问路不会自动结识被引荐人；闲聊不插播教程", async () => {
  const w = setup(), b = w.bots.get("bot_1")!, doctor = w.npcs.get("npc_18")!;
  b.wallet = 500;
  const a = await talkToNpc(w,doctor,b,w.time,"今天晚霞真美");
  assert.ok(!("机制引导" in a));
  const q = await talkToNpc(w,doctor,b,w.time,"月光锦鲤怎么钓？");
  assert.match(q.line!,/芬恩/);
  assert.doesNotMatch(q.line!,/野浆果/);
  assert.deepEqual(familiarExperts(w,b),["温蒂·诊疗"]);
  assert.match(lifestyleLead(w,w.npcs.get("npc_15")!,b,"月光锦鲤怎么钓？")!.line,/野浆果/);
});

test("同场只主动一次，每天两次；追问不限，次日重新计算", async () => {
  const w = setup(), b = w.bots.get("bot_1")!, m = w.npcs.get("npc_08")!;
  b.wallet = 500;
  await talkToNpc(w,m,b,w.time,"鸡蛋太多了");
  assert.equal(lifestyleLead(w,m,b,"牛奶喝不完"),undefined);
  await talkToNpc(w,w.npcs.get("npc_06")!,b,w.time,"牛奶喝不完");
  assert.equal(b.neighborAdvice?.count,2);
  const wood = w.npcs.get("npc_17")!;
  assert.equal(lifestyleLead(w,wood,b,"我想养鸡"),undefined);
  assert.match(lifestyleLead(w,wood,b,"低矮围栏多少钱？")!.line,/250 G/);
  w.day++;
  assert.ok(lifestyleLead(w,wood,b,"我想养鸡"));
});

test("个人初识礼逐档寄送，领信后清空邮箱读档不再补发", async () => {
  const w = setup(), b = w.bots.get("bot_1")!;
  w.mailbox = [];
  for (const n of w.npcs.values()) {
    await talkToNpc(w,n,b,w.time,"你好",async () => "早");
  }
  assert.deepEqual(b.neighborRewards,[5,10,15,18]);
  assert.equal(mailPreview(w,"other").length,0);
  assert.equal(mailPreview(w,b.id).length,4);
  b.bag = [];
  assert.equal(claimMailboxAttachments(w,b).gold,1100);
  assert.ok(b.learnedRecipes?.includes("mushroom_soup"));
  w.mailbox = [];
  const loaded = new GameWorld(deserializeWorld(serializeWorld(w)), { agent: async () => ({}) });
  assert.equal(checkAllVillagersMetReward(loaded),false);
  assert.equal(loaded.mailbox.length,0);
});

test("预览不拆信，一次只读八封", () => {
  const w = setup();
  w.mailbox = [];
  for(let i=0;i<10;i++) enqueueMail(w,{day:1,fromId:"npc_02",fromName:"麦琪",subject:String(i),body:"正文"});
  assert.equal(mailPreview(w,"bot_1").length,8);
  assert.equal(readMailbox(w,"bot_1",8).length,8);
  assert.equal(mailPreview(w,"bot_1").length,2);
});

test("钓竿引出矿洞，交流过后不再由铁匠重复推荐", async () => {
  const w = setup(), b = w.bots.get("bot_1")!, finn = w.npcs.get("npc_15")!;
  b.wallet = 500;
  b.todayLog = ["08:00 在湖边钓到 鱼", "09:00 在湖边钓到 鱼"];
  assert.equal(lifestyleLead(w, finn, b, "早上好"), undefined);
  const reply = await talkToNpc(w, finn, b, w.time, "刚钓完鱼回来");
  assert.match(reply.line ?? "", /铜矿/);
  assert.equal(lifestyleLead(w, w.npcs.get("npc_05")!, b, "钓竿"), undefined);
});

test("浸水根窟可进入后才推荐树根润露，模型没说出口就不算听过", async () => {
  const w = setup(), b = w.bots.get("bot_1")!, n = w.npcs.get("npc_16")!;
  b.wallet = 500;
  const tree = ensureWorldTree(w);
  tree.planted = true;
  tree.stage = 1;
  assert.equal(lifestyleLead(w, n, b, "肥料"), undefined);
  tree.stage = 2;
  await talkToNpc(w, n, b, w.time, "肥料", async () => "今年收成怎么样？");
  assert.match(lifestyleLead(w, n, b, "肥料")?.line ?? "", /树根润露/);
});

test("运行世界与存档往返保留已见形态、商店日库存及诊所订单，旧档可读", () => {
  const world = setup();
  assert.equal(recordSeenNpcFormB(world, "npc_02"), true);
  assert.equal(recordSeenNpcFormB(world, "npc_02"), false);
  world.marnieDailyStock = { day: 1, egg: 2, milk: 1, cloth: 3 };
  world.wendyDailyOrders = { day: 1, count: 2 };
  const payload = serializeWorld(world);
  const loaded = new GameWorld(deserializeWorld(payload), { agent: async () => ({}) });
  assert.deepEqual(loaded.seenNpcForms, ["npc_02"]);
  assert.deepEqual(loaded.marnieDailyStock, world.marnieDailyStock);
  assert.deepEqual(loaded.wendyDailyOrders, world.wendyDailyOrders);
  loaded.seenNpcForms.push("npc_05");
  assert.deepEqual(payload.world.seenNpcForms, ["npc_02"]);
  delete payload.world.seenNpcForms;
  delete payload.world.marnieDailyStock;
  delete payload.world.wendyDailyOrders;
  const legacy = new GameWorld(deserializeWorld(payload), { agent: async () => ({}) });
  assert.deepEqual(legacy.seenNpcForms, []);
  assert.equal(legacy.marnieDailyStock, undefined);
  assert.equal(legacy.wendyDailyOrders, undefined);
});

test("调料槽按星级对象判断余量，自动化引导读取世界真实状态", () => {
  const world = setup();
  const bot = world.bots.get("bot_1")!;
  const npc = world.npcs.get("npc_12")!;
  npc.tutorialHints = [{ id: "pantry", condition: "调料槽余量为 0", line: "补充调料", systemHint: "" }];
  world.farm.pantry = { salt: 1, sugar: 1, vinegar: 1, oil: { "0": 1 }, soy_sauce: { "0": 1 } };
  assert.deepEqual(listRelevantTutorialHints(world, npc, bot), []);
  world.farm.pantry.oil = { "0": 0, "3": 0 };
  assert.equal(listRelevantTutorialHints(world, npc, bot)[0]?.id, "pantry");
  world.farm.pantry.oil["3"] = 2;
  assert.deepEqual(listRelevantTutorialHints(world, npc, bot), []);
  world.townProjects.projects.rebuild_library.completedDay = world.day;
  npc.tutorialHints = [{ id: "silo", condition: "料仓未建成", line: "修建料仓", systemHint: "" }];
  world.automation.siloBuilt = false;
  assert.equal(listRelevantTutorialHints(world, npc, bot)[0]?.id, "silo");
  world.automation.siloBuilt = true;
  assert.deepEqual(listRelevantTutorialHints(world, npc, bot), []);
});

test("日常委托使用作物实际售价决定交付数量与奖励", () => {
  const world = setup();
  let checked = 0;
  for (let day = 5; day <= 28; day++) {
    world.dailyCommissions = [];
    for (const request of refreshDailyCommissions(world, day)) {
      if (request.itemKind !== "crop") continue;
      const crop = cropById(request.itemId)!;
      assert.ok(crop);
      assert.equal(request.count, crop.cropSellPrice <= 45 ? 2 : 1);
      assert.equal(request.rewardGold, Math.max(40, Math.round(crop.cropSellPrice * request.count * 2)));
      checked++;
    }
  }
  assert.ok(checked > 0);
});

test("水产施工摘要使用实际完成日，斧头旧档默认一级", () => {
  const world = setup();
  const aqua = ensureAquaculture(world);
  assert.equal(townProjectsSummary(world).finnAquaculture.underConstruction, false);
  aqua.buildingUntilDay = world.day + 2;
  assert.equal(townProjectsSummary(world).finnAquaculture.underConstruction, true);
  delete aqua.buildingUntilDay;
  assert.equal(townProjectsSummary(world).finnAquaculture.underConstruction, false);
  const bot = world.bots.get("bot_1")!;
  assert.equal(toolLevel(bot, "axe"), 1);
  bot.tools = { ...bot.tools!, axe: 3 };
  assert.equal(toolLevel(bot, "axe"), 3);
});

test("全量验证入口覆盖遗漏批次，类型检查覆盖前后端并保持严格模式", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  const config = JSON.parse(readFileSync(new URL("../../tsconfig.json", import.meta.url), "utf8"));
  for (const [script, file] of [["verify:batch1", "batch1-core-fixes.ts"], ["verify:batch2", "batch2-3d-and-map.ts"], ["verify:batch3", "batch3-npc-schedules.ts"]]) {
    assert.ok(pkg.scripts["verify:all"].includes(`npm run ${script}`));
    assert.ok(pkg.scripts[script!].includes(file));
  }
  for (const dependency of ["typescript", "@types/node", "@types/three"]) {
    assert.match(pkg.devDependencies[dependency], /^\d+\.\d+\.\d+$/);
  }
  assert.equal(config.compilerOptions.strict, true);
  assert.ok(config.include.includes("src/**/*.ts"));
  assert.ok(config.include.includes("client/**/*.ts"));
});

test("农舍内原地读信后能接着行动，领附件仍去屋外邮箱",()=>{
  const world=setup(),bot=world.bots.get("bot_1")!,plan=new ActionPlan(world.time);
  bot.position={map:"house",x:7,y:5};
  world.mailbox=[];
  enqueueMail(world,{day:1,fromId:"npc_02",fromName:"麦琪",subject:"早安",body:"正文",gold:10});
  const visit=(action:string)=>executeTool({world,bot,plan},"visit",{place:"邮箱",action});
  const wallet=bot.wallet;
  assert.equal(visit("read").信件数,1);
  assert.deepEqual(bot.position,{map:"house",x:7,y:5});
  assert.equal(plan.elapsed,2);
  assert.equal(bot.wallet,wallet);
  assert.equal(visit("browse").ok,true);
  assert.equal(plan.elapsed,4);
  assert.ok(visit("gather").ok);
  assert.equal(bot.position.map,"farm");
  assert.equal(bot.wallet,wallet+10);
  assert.deepEqual(plan.actions.map(a=>a.type),["landmark","landmark","go","landmark"]);
});
