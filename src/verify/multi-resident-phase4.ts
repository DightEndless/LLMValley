import { ensureWorldTree } from "../core/world-tree.ts";
import { jointGuard, settle, survey } from "../core/shallow.ts";
import { animal } from "../core/mine-fauna.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";

import { MINE_ENTRANCE_POS } from "../core/mine.ts";
import { distributePartyLootRoundRobin } from "../core/party-expedition.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";

import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";

import { makeBot, makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";

import type { Bot } from "../types.ts";

const makePersona = (name: string) => ({
  name,
  background: `${name}住在拉拉米山谷`,
  traits: ["勇敢"],
  speechStyle: "简短",
  likes: ["矿石"],
  dislikes: [],
});

const silentOpts: WorldOptions = {
  agent: async () => ({ nextWakeIn: 720 }),
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
  lookaheadMinutes: 0,
};

function freshParty(count = 2): [GameWorld, Bot[]] {
  const data = makeWorld({ botPersona: makePersona("甲") });
  data.queue = [];
  data.npcs.clear();
  const names = ["甲", "乙", "丙", "丁", "戊"];
  for (let i = 2; i <= count; i++) {
    const bot = makeBot({ id: `bot_${i}`, persona: makePersona(names[i - 1] ?? `居${i}`) });
    data.bots.set(bot.id, bot);
  }
  const world = new GameWorld(data, silentOpts);
  const list = [...world.bots.values()];
  for (const bot of list) {
    bot.position = { ...MINE_ENTRANCE_POS };
    bot.bag = [];
    bot.energy = 100;
    bot.hp = 100;
  }
  return [world, list];
}

function cmd(world: GameWorld, bot: Bot, args: Record<string, unknown>, expectOk = true) {
  const res = executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "shared_activity", args);
  assert.equal(res.ok, expectOk, JSON.stringify(res));
  return res;
}

function party() {
  const [world, bots] = freshParty();
  const z = world.townLife.shallow!;
  for (const b of bots) {
    const {cycle,revision}=survey(z,b);
    assert.ok(settle(z,b,{cycle,revision,choice:"enter"},world.time,world.bots,world).summary);
    b.gear={weaponLevel:6,armorLevel:6};
    Object.assign(z.miners[b.id]!,{at:"nest",team:bots[0]!.id});
  }
  return {world,bots,z,a:bots[0]!,b:bots[1]!};
}

function countAllItems(bots: readonly Bot[], world: GameWorld): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (id: string, n: number) => counts.set(id, (counts.get(id) ?? 0) + n);
  for (const b of bots) {
    for (const item of b.bag) add(item.id, item.count);
  }
  for (const mail of world.mailbox) {
    if (mail.claimed || !mail.items) continue;
    for (const item of mail.items) add(item.id, item.count);
  }
  return counts;
}

test("异地不扣费，合战掉落只分一份",()=>{
  const {world,bots,z,b}=party();
  const m=z.miners[b.id]!;
  m.at="camp";
  const before=structuredClone(bots);
  assert.match(jointGuard(z,bots,world.time,world)!,/同一地点/);
  assert.deepEqual(bots,before);
  m.at="nest";
  const boss=animal(z,"nest")!.monster;
  assert.equal(jointGuard(z,bots,world.time,world),undefined);
  assert.equal(countAllItems(bots,world).get(boss.dropId),5);
});

for(const mode of ["安全绳","无绳","团灭"]) test("合战救援："+mode,()=>{
  const {world,bots,z,a,b}=party();
  a.hp=1;
  a.gear={weaponLevel:0,armorLevel:0};
  if(mode==="团灭"){ b.hp=1; b.gear={...a.gear}; }
  if(mode==="安全绳") z.miners[b.id]!.cover="nest";
  assert.equal(jointGuard(z,bots,world.time,world),undefined);
  assert.equal(z.defeated,mode!=="团灭");
  assert.equal(a.hp,1);
  assert.equal(z.miners[a.id]!.at,mode==="安全绳"?"nest":undefined);
  assert.equal(z.miners[b.id]!.cover,undefined);
  if(mode==="团灭"){
    assert.equal(z.miners[b.id]!.at,undefined);
    assert.equal(countAllItems(bots,world).size,0);
  }
});

test("队伍上限与按件轮分",()=>{
  // 纯函数验证轮流分配严格守恒
  const split = distributePartyLootRoundRobin(
    [itemStack(catalogItem("copper_ore")!, 5), itemStack(catalogItem("quartz")!, 2)],
    ["bot_1", "bot_2", "bot_3"],
  );
  const totalCopper = [...split.values()].flat().filter((i) => i.id === "copper_ore").reduce((s, i) => s + i.count, 0);
  const totalQuartz = [...split.values()].flat().filter((i) => i.id === "quartz").reduce((s, i) => s + i.count, 0);
  assert.equal(totalCopper, 5);
  assert.equal(totalQuartz, 2);

  // 5 人超过 2–4 人探险上限应拒绝
  const [fiveWorld, fiveBots] = freshParty(5);
  cmd(fiveWorld, fiveBots[0]!, {
    action: "propose",
    kind: "expedition",
    site: "mine",
    floor: 1,
    title: "五人超员探险",
    participants: fiveBots.map((b) => b.id),
    starts_at: fiveWorld.time,
    ends_at: fiveWorld.time + 120,
  }, false);
});

test("热泉首胜满包寄存，读档不重复掉落",()=>{
  const {world,bots,z}=party();
  for(const b of bots){
    Object.assign(z.miners[b.id]!,{at:"eel",cleared:true,blueCleared:true});
    b.bag=[itemStack(catalogItem("wood")!,1)];
    b.bagCapacity=1;
  }
  assert.equal(jointGuard(z,bots,world.time,world),undefined);
  assert.equal(world.mailbox.flatMap(m=>m.items??[]).filter(i=>i.id==="strange_seed").length,1);
  const counts=countAllItems(bots,world);
  assert.equal(counts.get("strange_seed"),1);
  const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))),silentOpts);
  const team=[...copy.bots.values()];
  assert.ok(jointGuard(copy.townLife.shallow!,team,copy.time,copy));
  assert.deepEqual(countAllItems(team,copy),counts);
});

test("阶段四-4：世界树不再接受逐层结伴约定", () => {
  const [world, [a, b]] = freshParty(2);
  const wt = ensureWorldTree(world);
  wt.planted = true;
  wt.stage = 4;
  const res = cmd(world, a!, {
    action: "propose", kind: "expedition", site: "world_tree", floor: 1,
    title: "旧式逐层约定", participants: [a!.id, b!.id], starts_at: world.time,
    ends_at: world.time + 150,
  }, false);
  assert.match(String(res.error), /年轮之梦/);
  assert.equal(world.townLife.sharedActivities?.length ?? 0, 0);
});
