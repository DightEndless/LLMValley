import test from "node:test";
import assert from "node:assert/strict";
import { makeWorld } from "../data/init-world.ts";
import { GameWorld } from "../core/world.ts";
import { publicResidents } from "../core/public-residents.ts";
import { toolNeeds } from "../agent/tools.ts";
import { UPGRADE_RECIPES } from "../data/workshop-prices.ts";
import { buildLiveContext } from "../agent/context.ts";

function setup() {
  const world = new GameWorld(makeWorld({
    botPersona: { name: "小奇", background: "车站弹吉他", traits: [], speechStyle: "", likes: [], dislikes: [] },
  }), { agent: async () => ({}) });
  const bot = [...world.bots.values()][0]!;
  return { world, bot };
}

test("同住居民只分享公开资料，旧称呼不参与生成档案", () => {
  const { world, bot } = setup();
  const peer = structuredClone(bot);
  peer.name = "小文";
  peer.id = "bot_2";
  peer.persona = { ...peer.persona, name: peer.name, gender: "male", background: "研究植物作息", likes: ["私藏偏好"] };
  peer.pocketNote = "私密便笺";
  world.bots.set(peer.id, peer);
  const card = publicResidents(world.bots.values(), bot.id);
  assert.match(card, /小文（男生，称他）.*研究植物作息/);
  assert.doesNotMatch(card, /私藏偏好|私密便笺|车站弹吉他/);
  assert.ok(buildLiveContext(bot, world).includes(card));
});

test("铜制升级按个人钱包、背包和共享箱计算，不重复准备已有材料", () => {
  const { world, bot } = setup();
  const quote = () => toolNeeds(world, bot, UPGRADE_RECIPES[0]!);
  bot.wallet = 1478;
  bot.bag = [];
  world.farm.chest = [];
  assert.match(quote(), /钱够了.*铜矿石×17、石头×10/);
  bot.wallet = 152;
  bot.bag.push({ id: "copper_bar", kind: "material", name: "铜锭", count: 1 });
  world.farm.chest.push({ ...bot.bag[0]!, count: 1 }, { id: "copper_ore", kind: "material", name: "铜矿石", count: 2 });
  assert.match(quote(), /还差848 G.*先取1块.*还缺铜锭×1.*铜矿石×5、石头×10/);
  world.farm.chest[0]!.count++;
  assert.doesNotMatch(quote(), /还缺铜锭|熔炉/);
});
