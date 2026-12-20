import type { Bot, Item, NpcState } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { crops } from "../data/game-data.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { addToBag, canAddToBag } from "./inventory.ts";

const pools: Record<string, string[]> = {
  npc_03: ["keepsake_toby"],
  npc_05: ["copper_ore", "iron_ore"],
  npc_06: ["clay", "red_brick"],
  npc_07: ["herb_tea"],
  npc_08: ["egg", "milk"],
  npc_09: ["bait_sea_lure"],
  npc_10: ["keepsake_belle"],
  npc_11: ["malt_drink"],
  npc_14: ["garlic_baguette"],
  npc_16: ["wild_berry", "wild_mushroom"],
  npc_17: ["wood"],
  npc_18: ["wendy_herbal_pack"],
  npc_02: ["bread", "salt_croissant", "berry_scone", "strawberry_tart"],
  npc_04: ["chamomile_tea"],
  npc_12: ["grilled_silverside", "seafood_chowder", "roast_sea_bream"],
  npc_13: ["malt_drink", "herb_tea"],
  npc_15: ["bait_worm"],
};

// Minimum friendship, interval between opportunities, and a personal handover line.
const habits: Record<string, [number, number, string]> = {
  npc_01: [41, 4, "这包{}你拿去试种。收成怎么样，回头告诉我一声。"],
  npc_02: [21, 1, "我给你留了{}，趁新鲜吃吧。"],
  npc_03: [21, 2, "给你！画星星的地方是我藏饼干的抽屉。别告诉妈妈。"],
  npc_04: [41, 2, "这份{}带回去吧，泡开以后闻起来有点像苹果。"],
  npc_05: [41, 3, "这块{}断面很漂亮，留给你了。"],
  npc_06: [41, 3, "修水车剩下的{}，你那边用得上吧？拿去。"],
  npc_07: [41, 3, "这份{}给你。读到舍不得合书的时候，我会泡一杯。"],
  npc_08: [41, 1, "今天早上收的{}，给你留了一份。"],
  npc_09: [41, 3, "出海前多备了一份{}，你拿去试试。"],
  npc_10: [21, 2, "看，里面还有一个小月亮。我挑了好久呢，送你。"],
  npc_11: [61, 4, "钟楼的会总开得太久，我就备了些{}。这份给你。"],
  npc_12: [41, 2, "这份{}我请，盘子下回来再还。"],
  npc_13: [21, 2, "这杯{}给你尝尝。我想听听第一口的感觉。"],
  npc_14: [41, 4, "守夜时我常带{}。这份给你，路上饿了吃。"],
  npc_15: [21, 2, "给你一点{}。浮漂刚动的时候别急着提竿。"],
  npc_16: [21, 2, "巡林时带回来的{}，分你一点。"],
  npc_17: [21, 2, "这截{}刚好够做个小架子，给你留着了。"],
  npc_18: [41, 3, "这包草药你收着，擦伤的时候可以用。"],
};

export function giftOpportunity(npc: NpcState, day: number, ai: boolean) {
  const interval = habits[npc.id]?.[1] ?? 1;
  return (day + Number(npc.id.slice(-2))) % (ai ? interval : interval * 5) === 0;
}

type Offer = { kind: "meal" | "care" | "seed" | "gift"; item?: Item; value: number; line: string };

export function kindness(world: GameWorld, npc: NpcState, bot: Bot): Offer | undefined {
  const day = world.day;
  const history = [...world.npcs.values()].map(n => n.memoryCounters[bot.id]?.kindness);
  const recent = (d?: number) => d !== undefined && day - d < 7;
  const seeds = crops().filter(c => c.seasons.includes(world.season) && c.seedBuyPrice > 0 &&
    (c.category === "vegetable" || c.category === "fruit")).sort((a,b) => a.seedBuyPrice - b.seedBuyPrice);
  const seed = seeds[0];
  const packet = (count: number): Item => ({kind:"seed", id:seed!.id, name:seed!.seedName, count});
  if (bot.wallet < 20 && !history.some(h => recent(h?.aidDay))) {
    const accessible = [...bot.bag, ...(world.farm.chest ?? [])];
    if (npc.id === "npc_02" && bot.hunger < 25 && !accessible.some(i =>
      ["food","crop","fish"].includes(i.kind) || (catalogItem(i.id,i.kind)?.hungerGain ?? 0) > 0))
      return {kind:"meal",value:0,line:"正好还剩几片烤得脆脆的面包，坐这儿吃吧。"};
    if (npc.id === "npc_18" && bot.hp < 30)
      return {kind:"care",value:0,line:"先让我看看伤口。今天这次包扎就不收钱了。"};
    if (npc.id === "npc_01" && seed && bot.wallet < seed.seedBuyPrice &&
        !world.farm.plots.some(p => p.crop) && canAddToBag(bot, packet(2)) &&
        ![...accessible, ...[...world.bots.values()].flatMap(b => b.bag)]
          .some(i => i.kind === "seed" && crops().some(c => c.id === i.id && c.seasons.includes(world.season))))
      return {kind:"seed",item:packet(2),value:0,line:`这两颗${seed.seedName}给你，够你先种一小块地了。`};
  }
  const score = npc.friendship[bot.id] ?? 0;
  const habit = habits[npc.id];
  if (!habit || score < habit[0] || recent(npc.memoryCounters[bot.id]?.kindness?.giftDay) ||
      Object.values(npc.memoryCounters).some(m => m.kindness?.giftDay === day) ||
      history.some(h => h?.giftDay === day)) return;
  const spent = history.reduce((n,h) => n + (recent(h?.giftDay) ? h?.value ?? 0 : 0),0);
  const cap = Math.min(300 - spent, score >= 81 ? 200 : score >= 61 ? 120 : score >= 41 ? 60 : 30);
  const choices = (pools[npc.id] ?? []).flatMap(id => {
    const entry = catalogItem(id);
    if (!entry) return [];
    const item = itemStack(entry,1);
    if (id.startsWith("keepsake_")) {
      if (npc.memoryCounters[bot.id]?.kindness?.giftDay !== undefined) return [];
      item.nonSellable = true;
    }
    return [{item,value:entry.buyPrice ?? entry.sellPrice}];
  });
  if (npc.id === "npc_01" && seed) choices.push({item:packet(1),value:seed.seedBuyPrice});
  const choice = choices.findLast(c => c.value <= cap && canAddToBag(bot,c.item));
  if (choice) return {kind:"gift", ...choice, line:habit[2].replace("{}", choice.item.name)};
}

// Recheck after the model replies: another resident may have received today's gift.
export function deliver(world: GameWorld, npc: NpcState, bot: Bot, offer: Offer) {
  const current = kindness(world,npc,bot);
  if (current?.kind !== offer.kind || current.item?.id !== offer.item?.id) return;
  const memory = npc.memoryCounters[bot.id]!;
  if (current.item && !addToBag(bot,current.item)) return;
  const ledger = memory.kindness ??= {};
  if (current.kind === "gift") {
    ledger.giftDay = world.day;
    ledger.value = current.value;
  } else ledger.aidDay = world.day;
  if (current.kind === "meal") {
    const bread = catalogItem("bread")!;
    const gain = Math.min(100 - bot.hunger, bread.hungerGain!);
    bot.hunger += gain;
    bot.energy = Math.min(100, bot.energy + bread.energyGain!);
    return `当场吃了面包，饱腹恢复${gain}`;
  }
  if (current.kind === "care") {
    bot.hp += 40;
    return "接受免费治疗，健康恢复40";
  }
  return `收到${current.item!.name}×${current.item!.count}`;
}
