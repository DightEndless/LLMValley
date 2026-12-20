import { FISH, fishItem } from "../data/fish.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import type { AquaculturePen, Bot, FinnAquacultureState, Item, World } from "../types.ts";
import { addItemStack } from "./inventory.ts";
import { enqueueMail } from "./mailbox.ts";
import { remember } from "./memory.ts";
import { boostNpcFriendship } from "./npcs.ts";
import { ensureTownProjects, isProjectCompleted } from "./town-projects.ts";
import type { GameWorld } from "./world.ts";

// ============================================================
// 码头与灯塔拓展 DLC：芬恩水产养殖体系
// ============================================================

export const FINN_NPC_ID = "npc_15";
export const OLD_WHITE_NPC_ID = "npc_14";
export const CRAFTSMAN_NPC_IDS = ["npc_05", "npc_06", "npc_17"] as const;
export const FINN_UNLOCK_FRIENDSHIP = 61;
export const CRAFTSMAN_UNLOCK_FRIENDSHIP = 30;
export const AQUACULTURE_CRATE_CAP = 36;
export const AQUACULTURE_BUILD_DAYS = 2;

export const AQUACULTURE_START_COST = {
  gold: 1000,
  materials: {
    wood: 40,
    iron_bar: 3,
    pressurized_copper_bar: 2,
    gear_assembly: 1,
    quartz: 2,
  } as Readonly<Record<string, number>>,
};

export const AQUACULTURE_UPGRADE_COSTS: Readonly<Record<2 | 3, {
  nextTier: 2 | 3;
  name: string;
  gold: number;
  materials: Readonly<Record<string, number>>;
}>> = {
  2: {
    nextTier: 2,
    name: "双联深水围栏",
    gold: 1500,
    materials: { wood: 30, red_brick: 10, obsidian_alloy: 2 },
  },
  3: {
    nextTier: 3,
    name: "高压循环增氧台",
    gold: 3000,
    materials: { pressure_valve: 1, gear_assembly: 2, lumen_gold_bar: 2, cowhide: 2 },
  },
};

export function defaultAquacultureState(): FinnAquacultureState {
  return {
    tier: 0,
    seaPens: [],
    lakePens: [],
    seaCrate: [],
    lakeCrate: [],
  };
}

function normalizePen(raw: unknown, fallbackWater: "sea" | "lake", idx: number): AquaculturePen | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<AquaculturePen>;
  const water = r.water === "lake" || r.water === "sea" ? r.water : fallbackWater;
  return {
    id: typeof r.id === "string" && r.id ? r.id : `${water}_${idx + 1}`,
    water,
    ...(typeof r.lockedFishId === "string" && r.lockedFishId ? { lockedFishId: r.lockedFishId } : {}),
    ...(typeof r.lockedFishName === "string" && r.lockedFishName ? { lockedFishName: r.lockedFishName } : {}),
    baseStar: typeof r.baseStar === "number" && r.baseStar >= 0 ? Math.min(5, Math.floor(r.baseStar)) : 0,
    progress: typeof r.progress === "number" && r.progress >= 0 ? r.progress : 0,
    ...(r.fedToday ? { fedToday: true } : {}),
    ...(typeof r.fedStarFloor === "number" ? { fedStarFloor: r.fedStarFloor } : {}),
    ...(typeof r.fedYieldBonus === "number" ? { fedYieldBonus: r.fedYieldBonus } : {}),
    ...(r.fedRoeEligible ? { fedRoeEligible: true } : {}),
  };
}

export function normalizeAquacultureState(raw: unknown): FinnAquacultureState {
  if (!raw || typeof raw !== "object") return defaultAquacultureState();
  const r = raw as Partial<FinnAquacultureState>;
  const tier = r.tier === 1 || r.tier === 2 || r.tier === 3 ? r.tier : 0;
  return {
    tier,
    ...(typeof r.buildingUntilDay === "number" ? { buildingUntilDay: r.buildingUntilDay } : {}),
    ...(r.inviteMailSent ? { inviteMailSent: true } : {}),
    ...(typeof r.sponsorBotId === "string" && r.sponsorBotId ? { sponsorBotId: r.sponsorBotId } : {}),
    seaPens: Array.isArray(r.seaPens)
      ? r.seaPens.map((p, i) => normalizePen(p, "sea", i)).filter((p): p is AquaculturePen => p !== undefined)
      : [],
    lakePens: Array.isArray(r.lakePens)
      ? r.lakePens.map((p, i) => normalizePen(p, "lake", i)).filter((p): p is AquaculturePen => p !== undefined)
      : [],
    seaCrate: Array.isArray(r.seaCrate) ? r.seaCrate.map((i) => ({ ...i })) : [],
    lakeCrate: Array.isArray(r.lakeCrate) ? r.lakeCrate.map((i) => ({ ...i })) : [],
  };
}

export function ensureAquaculture(world: { townProjects?: World["townProjects"] }): FinnAquacultureState {
  const tp = ensureTownProjects(world);
  return (tp.finnAquaculture ??= defaultAquacultureState());
}

export function aquacultureEligibility(
  world: Pick<World, "townProjects" | "npcs">,
  bot: Pick<Bot, "id">,
): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!isProjectCompleted(world, "rebuild_lighthouse")) {
    missing.push("尚未完成「修缮海湾老灯塔」");
  }
  if (!isProjectCompleted(world, "rebuild_pier")) {
    missing.push("尚未完成「扩建海滩旧码头」");
  }
  const finnScore = world.npcs.get(FINN_NPC_ID)?.friendship[bot.id] ?? 0;
  if (finnScore < FINN_UNLOCK_FRIENDSHIP) {
    missing.push(`芬恩好感度需达 ${FINN_UNLOCK_FRIENDSHIP}（当前 ${finnScore}）`);
  }
  const craftsmanBest = CRAFTSMAN_NPC_IDS.reduce(
    (mx, id) => Math.max(mx, world.npcs.get(id)?.friendship[bot.id] ?? 0),
    0,
  );
  if (craftsmanBest < CRAFTSMAN_UNLOCK_FRIENDSHIP) {
    missing.push(`雷恩、瓦特、伍德三位工匠中至少需有一人好感达 ${CRAFTSMAN_UNLOCK_FRIENDSHIP}（当前最高 ${craftsmanBest}）`);
  }
  return { ok: missing.length === 0, missing };
}

function pensFor(state: FinnAquacultureState, water: "sea" | "lake"): AquaculturePen[] {
  return water === "sea" ? state.seaPens : state.lakePens;
}

function pickPen(pens: AquaculturePen[], penIndex?: number, preferEmpty = false): AquaculturePen | undefined {
  if (!pens.length) return undefined;
  if (penIndex !== undefined && penIndex >= 0 && penIndex < pens.length) return pens[penIndex];
  if (preferEmpty) return pens.find((p) => !p.lockedFishId) ?? pens[0];
  return pens.find((p) => Boolean(p.lockedFishId)) ?? pens[0];
}

export function stockAquaculturePen(
  state: FinnAquacultureState,
  water: "sea" | "lake",
  fish: Item,
  penIndex?: number,
): { ok: true; pen: AquaculturePen } | { ok: false; error: string } {
  if (state.tier < 1) {
    return { ok: false, error: "芬恩水产养殖网箱尚未建成" };
  }
  const fishDef = FISH.find((f) => f.id === fish.id);
  if (!fishDef) {
    return { ok: false, error: `「${fish.name}」不是可放养的鱼类` };
  }
  const expectedWater = water === "sea" ? "beach" : "lake";
  if (fishDef.water !== expectedWater) {
    return {
      ok: false,
      error: water === "sea"
        ? `「${fishDef.name}」属于淡水鱼，请投放到湖区淡水养殖网箱`
        : `「${fishDef.name}」属于海水鱼，请投放到海滩海产养殖网箱`,
    };
  }
  const pen = pickPen(pensFor(state, water), penIndex, true);
  if (!pen) return { ok: false, error: "没有可用的网箱槽位" };
  pen.lockedFishId = fishDef.id;
  pen.lockedFishName = fishDef.name;
  pen.baseStar = Math.max(0, Math.min(5, Math.floor(fish.quality ?? 0)));
  pen.progress = 0;
  return { ok: true, pen };
}

export function cleanAquaculturePen(
  state: FinnAquacultureState,
  water: "sea" | "lake",
  penIndex?: number,
): { ok: true; pen: AquaculturePen } | { ok: false; error: string } {
  if (state.tier < 1) {
    return { ok: false, error: "芬恩水产养殖网箱尚未建成" };
  }
  const pen = pickPen(pensFor(state, water), penIndex, false);
  if (!pen || !pen.lockedFishId) {
    return { ok: false, error: "对应网箱本来就是空的" };
  }
  delete pen.lockedFishId;
  delete pen.lockedFishName;
  pen.baseStar = 0;
  pen.progress = 0;
  delete pen.fedToday;
  delete pen.fedStarFloor;
  delete pen.fedYieldBonus;
  delete pen.fedRoeEligible;
  return { ok: true, pen };
}

export function feedAquaculturePen(
  state: FinnAquacultureState,
  water: "sea" | "lake",
  feed: Item,
  penIndex?: number,
): { ok: true; pen: AquaculturePen; note: string } | { ok: false; error: string } {
  if (state.tier < 1) {
    return { ok: false, error: "芬恩水产养殖网箱尚未建成" };
  }
  const pen = pickPen(pensFor(state, water), penIndex, false);
  if (!pen || !pen.lockedFishId) {
    return { ok: false, error: "请先向网箱投放种鱼，再投喂饲料" };
  }
  if (pen.fedToday) {
    return { ok: false, error: `网箱「${pen.id}」今天已经投喂过了` };
  }
  if (feed.id !== "hay" && feed.id !== "bait_worm" && feed.id !== "bait_sea_lure") {
    return { ok: false, error: "养殖网箱支持投喂「牧草饲料」、「通用鱼饵」或「海钓拟饵」" };
  }

  pen.fedToday = true;
  if (feed.id === "hay") {
    const q = Math.max(0, Math.min(5, Math.floor(feed.quality ?? 0)));
    pen.fedStarFloor = q;
    if (state.tier >= 2) pen.fedYieldBonus = 0.5;
    if (state.tier >= 3 && q >= 1) pen.fedRoeEligible = true;
    return {
      ok: true,
      pen,
      note: `次日起网加快${q > 0 ? `、保底 ${q} 星` : ""}${state.tier >= 3 && q >= 1 ? "、有望产鲜鱼子" : ""}`,
    };
  }
  // bait_worm 或 bait_sea_lure
  if (state.tier >= 2) pen.fedYieldBonus = 0.5;
  if (state.tier >= 3) pen.fedRoeEligible = true;
  if (feed.id === "bait_sea_lure") {
    pen.fedStarFloor = Math.max(pen.fedStarFloor ?? 0, 1);
  }
  return {
    ok: true,
    pen,
    note: `次日起网加快${state.tier >= 2 ? "、产量 +50%" : ""}${state.tier >= 3 ? "、高概率产鲜鱼子" : ""}`,
  };
}

export function ensureAquaculturePenCount(state: FinnAquacultureState): void {
  const targetCount = state.tier >= 2 ? 2 : state.tier === 1 ? 1 : 0;
  while (state.seaPens.length < targetCount) {
    state.seaPens.push({ id: `sea_${state.seaPens.length + 1}`, water: "sea", baseStar: 0, progress: 0 });
  }
  while (state.lakePens.length < targetCount) {
    state.lakePens.push({ id: `lake_${state.lakePens.length + 1}`, water: "lake", baseStar: 0, progress: 0 });
  }
}

export function tickAquacultureAtDawn(world: GameWorld): {
  completedNow: boolean;
  produced: string[];
} {
  const state = ensureAquaculture(world);
  let completedNow = false;

  // 1. 遍历全体居民判断前置资格，任一居民达标即由老怀特寄发公开邀请信（世界级项目仅触发一次）
  if (state.tier === 0 && state.buildingUntilDay === undefined && !state.inviteMailSent) {
    const eligibleBot = [...world.bots.values()].find((b) => aquacultureEligibility(world, b).ok);
    if (eligibleBot) {
      state.inviteMailSent = true;
      enqueueMail(world, {
        day: world.day,
        fromId: OLD_WHITE_NPC_ID,
        fromName: "老怀特",
        subject: "关于芬恩想留在海湾镇搞水产养殖的事",
        body: "最近灯塔与旧码头都修得又宽又稳，芬恩这孩子成天坐在栈桥边看水流，跟我念叨想在海滩码头边和林间湖北岸各搭一座深水网箱来养鱼。河东工坊的哥哥们都愿意帮忙打浮排和锚链，就是还缺一个最靠谱的合伙人。你要是有空，去海滩或湖边找芬恩聊聊合伙建造 1 阶水产养殖网箱的事吧！",
      });
    }
  }

  // 2. 施工满 2 天落成 1 阶网箱：个人好感、赞助记忆与事件署名跟随实际出资的赞助人；旧档缺赞助人时使用中性记录
  if (state.tier === 0 && state.buildingUntilDay !== undefined && world.day >= state.buildingUntilDay) {
    state.tier = 1;
    delete state.buildingUntilDay;
    ensureAquaculturePenCount(state);
    completedNow = true;
    const sponsor = state.sponsorBotId ? world.bots.get(state.sponsorBotId) : undefined;
    if (sponsor) {
      boostNpcFriendship(world, OLD_WHITE_NPC_ID, sponsor, 8);
      boostNpcFriendship(world, FINN_NPC_ID, sponsor, 10);
      remember(sponsor, world.time, "赞助的芬恩水产养殖场（海滩浮排网箱与湖区淡水网箱）正式落成！", 8);
    }
    const seaLure = catalogItem("bait_sea_lure")!;
    enqueueMail(world, {
      day: world.day,
      fromId: OLD_WHITE_NPC_ID,
      fromName: "老怀特",
      subject: "芬恩的水产养殖网箱正式开工啦",
      body: "浮排扎在暗流最缓的回水湾里，外头风浪再大也冲不散。看到芬恩那孩子手上磨出茧子、眼里有了光亮，我这把老骨头终于能彻底放心了。随信寄两份我存着的拟饵，祝网箱红火！",
      items: [itemStack(seaLure, 2)],
    });
    enqueueMail(world, {
      day: world.day + 1,
      fromId: FINN_NPC_ID,
      fromName: "芬恩",
      subject: "网箱第一天巡水报告！",
      body: "我天一亮就跑去海滩和湖岸北边各看了一圈，网箱的水流和溶氧都棒极了！从今天起我改了作息，每天上午守海滩码头，中午去镇中心广场喷泉边歇脚，下午就去林间湖北岸照看淡水网箱。往后只要往网箱里放进你钓上来的纯种海水鱼或淡水鱼并按胃口投喂饵料，每天清晨 06:00 繁殖的鱼获与『鲜鱼子』都会自动存入岸边 36 格专用收鱼箱，以后还能一路扩建到 2 阶和 3 阶呢！",
    });
    world.pushEvent({
      type: "aquaculture_built",
      category: "milestone",
      baseScore: 45,
      ...(sponsor ? { bot: sponsor.name, botId: sponsor.id } : {}),
      text: sponsor
        ? `${sponsor.name}赞助的芬恩水产养殖场（海滩浮排网箱与湖区淡水网箱）正式落成，芬恩转入日常养殖巡查工作！`
        : "海滩浮排网箱与湖区淡水养殖网箱正式落成，芬恩转入日常养殖巡查工作！",
    });
  }

  if (state.tier < 1) return { completedNow, produced: [] };

  // 2b. 老怀特双周定期来信附赠珍藏鱼饵与问候
  if (!completedNow && world.day % 14 === 0) {
    const cycle = Math.floor(world.day / 14);
    const gift = cycle % 2 === 0
      ? itemStack(catalogItem("bait_sea_lure")!, 2)
      : itemStack(catalogItem("bait_worm")!, 4);
    enqueueMail(world, {
      day: world.day,
      fromId: OLD_WHITE_NPC_ID,
      fromName: "老怀特",
      subject: "老怀特寄来的网箱补给鱼饵",
      body: "这两周看着芬恩每天早出晚归照料海滩和湖区的网箱，人踏实了不少。我整理灯塔仓库翻出几份好鱼饵，顺道寄到农舍给你和芬恩添把劲！",
      items: [gift],
    });
  }

  // 3. 每日清晨推进所有已投放网箱并把成熟渔获存入现场 36 格大板条箱
  const produced: string[] = [];
  const bots = [...world.bots.values()];
  const hasFishSpeedBonus = bots.some((b) => (b.research?.fishing.level ?? 0) >= 3);
  const anglerBonus = bots.filter((b) => b.research?.fishing.spec === "deep_angler").length;
  const threshold = state.tier === 1 ? 2 : 1;
  const baseQty = state.tier === 1 ? 3 : state.tier === 2 ? 3 : 5;

  const harvestGroup = (pens: AquaculturePen[], crate: Item[], crateLabel: string) => {
    for (const pen of pens) {
      if (!pen.lockedFishId) {
        delete pen.fedToday;
        continue;
      }
      const step = 1 + (pen.fedToday ? 1 : 0) + (hasFishSpeedBonus ? 0.25 : 0);
      pen.progress += step;
      if (pen.progress >= threshold) {
        pen.progress -= threshold;
        const fishDef = FISH.find((f) => f.id === pen.lockedFishId);
        if (fishDef) {
          const qty = Math.max(1, Math.round(baseQty * (1 + (pen.fedYieldBonus ?? 0))));
          const star = Math.min(5, Math.max(pen.baseStar, pen.fedStarFloor ?? 0) + (anglerBonus > 0 ? 1 : 0));
          const fishOut: Item = { ...fishItem(fishDef), count: qty, ...(star > 0 ? { quality: star } : {}) };
          if (addItemStack(crate, fishOut, AQUACULTURE_CRATE_CAP)) {
            produced.push(`${crateLabel}：${fishOut.name}×${qty}`);
          }
          if (state.tier >= 3 && pen.fedRoeEligible) {
            const roeEntry = catalogItem("fish_roe")!;
            const roeItem: Item = { ...itemStack(roeEntry, 1), ...(star > 0 ? { quality: star } : {}) };
            if (addItemStack(crate, roeItem, AQUACULTURE_CRATE_CAP)) {
              produced.push(`${crateLabel}：${roeItem.name}×1`);
            }
          }
        }
      }
      delete pen.fedToday;
      delete pen.fedStarFloor;
      delete pen.fedYieldBonus;
      delete pen.fedRoeEligible;
    }
  };

  harvestGroup(state.seaPens, state.seaCrate, "海滩鱼箱");
  harvestGroup(state.lakePens, state.lakeCrate, "湖区鱼箱");
  return { completedNow, produced };
}

export function aquacultureNpcFlavor(
  world: Pick<World, "townProjects">,
  npcId: string,
  botName: string,
): string | undefined {
  const tier = world.townProjects?.finnAquaculture?.tier ?? 0;
  if (tier < 1) return undefined;
  if (npcId === OLD_WHITE_NPC_ID) {
    return "看到芬恩那孩子手上磨出茧子、眼里有了光亮，我这把老骨头终于能彻底放心了。山谷有你这样的伙伴，是这孩子的福气。";
  }
  if (npcId === "npc_09") {
    return "码头浮排干得有模有样！比出海当个毛头水手更踏实，芬恩现在是真正的海洋男儿！";
  }
  if (npcId === FINN_NPC_ID) {
    return `合伙人${botName}，今天海滩和湖区的网箱水色都稳着呢，多投点高星牧草或拟饵起网更快！`;
  }
  return undefined;
}

export function aquacultureSummary(world: Pick<World, "townProjects" | "npcs">, bot: Pick<Bot, "id">) {
  const state = ensureAquaculture(world);
  const elig = aquacultureEligibility(world, bot);
  const nextUpgrade = state.tier === 1
    ? AQUACULTURE_UPGRADE_COSTS[2]
    : state.tier === 2
      ? AQUACULTURE_UPGRADE_COSTS[3]
      : undefined;
  return {
    tier: state.tier,
    ...(state.buildingUntilDay !== undefined ? { buildingUntilDay: state.buildingUntilDay } : {}),
    eligibility: elig,
    startCost: AQUACULTURE_START_COST,
    nextUpgrade,
    seaPens: state.seaPens,
    lakePens: state.lakePens,
    seaCrate: state.seaCrate,
    lakeCrate: state.lakeCrate,
  };
}
