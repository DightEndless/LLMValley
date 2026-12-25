import { cropExtra, trained, processBatch } from "./talent-effects.ts";
import { dispatchLines, terminal } from "./production-line.ts";
import { cropById } from "../data/game-data.ts";
import { catalogItem } from "../data/items.ts";
import type { AutomationDailyReport, AutomationState, Item, Plot } from "../types.ts";
import { recordCompendiumDiscovery } from "./compendium.ts";
import { machineSlotCost, millInput, resolveMachineJob } from "./crafting.ts";
import { computeFarmPatches } from "./farm-patches.ts";
import { FODDER_GRASS_DEF, plotQualityBonus } from "./fertilizer.ts";
import { addItemStack } from "./inventory.ts";
import { grantResearchXp, artisanStarBonus, farmProduceStarBonus, isArtisanOutputId } from "./research.ts";
import { ensureAquaculture } from "./aquaculture.ts";
import { ensureTownProjects } from "./town-projects.ts";
import {
  PUBLIC_TREASURY_OWNER,
  debitPublicTreasury,
  isMultiResidentWorld,
  publicTreasuryBalance,
} from "./public-treasury.ts";
import type { GameWorld } from "./world.ts";

// ============================================================
// 瓦特工坊产线自动化（工坊料仓 + 等差递增收集器 + 槽位托管调度中枢）
// ============================================================

export const HUB_BASE_SLOTS = 16; // 1 级调度中枢即可覆盖中期独立工坊的大半数机器
export const HUB_STEP_SLOTS = 8;
export const SILO_BASE_CAP = 36;
export const SILO_STEP_CAP = 24;
export const SILO_MAX_TIER = 3;
export const UPKEEP_PER_COLLECTOR = 15;
export const UPKEEP_PER_HUB_LEVEL = 25;

export interface HardwareForgeRecipe {
  id: "gear_assembly" | "pressure_valve";
  name: string;
  price: number;
  materials: Readonly<Record<string, number>>;
  desc: string;
}

export const BLACKSMITH_AUTO_RECIPES: readonly HardwareForgeRecipe[] = [
  {
    id: "gear_assembly",
    name: "精工齿轮组",
    price: 150,
    materials: { copper_bar: 2, iron_bar: 1 },
    desc: "安装工坊料仓、自动收集器与调度中枢的核心传动组件",
  },
  {
    id: "pressure_valve",
    name: "稳压阀芯",
    price: 260,
    materials: { iron_bar: 2, quartz: 2 },
    desc: "搭建与升级产线调度中枢所需的高精度稳压元件",
  },
];

export function defaultAutomationState(): AutomationState {
  return {
    siloBuilt: false,
    siloTier: 0,
    inputBin: [],
    outputBin: [],
    collectors: [],
    hubLevel: 0,
    outputMode: "output_bin",
  };
}

export function normalizeAutomationState(raw: unknown): AutomationState {
  const base = defaultAutomationState();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<AutomationState>;
  const siloTier = typeof r.siloTier === "number" && r.siloTier >= 0
    ? Math.min(SILO_MAX_TIER, Math.floor(r.siloTier))
    : 0;
  return {
    siloBuilt: Boolean(r.siloBuilt) || siloTier > 0,
    siloTier: siloTier > 0 ? siloTier : Boolean(r.siloBuilt) ? 1 : 0,
    inputBin: Array.isArray(r.inputBin) ? r.inputBin.map((i) => ({ ...i })) : [],
    outputBin: Array.isArray(r.outputBin) ? r.outputBin.map((i) => ({ ...i })) : [],
    collectors: Array.isArray(r.collectors) ? r.collectors.filter((k) => typeof k === "string") : [],
    hubLevel: typeof r.hubLevel === "number" && r.hubLevel >= 0 ? Math.floor(r.hubLevel) : 0,
    outputMode: r.outputMode === "shipping_bin" ? "shipping_bin" : "output_bin",
    ...(typeof r.minQualityForDirectShip === "number" && r.minQualityForDirectShip >= 1
      ? { minQualityForDirectShip: Math.min(5, Math.floor(r.minQualityForDirectShip)) }
      : {}),
    ...(r.paused ? { paused: true } : {}),
    ...(r.lastReport && typeof r.lastReport === "object" ? { lastReport: structuredClone(r.lastReport) } : {}),
  };
}

export function ensureAutomation(world: { automation?: AutomationState }): AutomationState {
  return (world.automation ??= defaultAutomationState());
}

export function siloCapacity(state: Pick<AutomationState, "siloBuilt" | "siloTier">, team:AutomationTeam={}): number {
  if (!state.siloBuilt || state.siloTier <= 0) return 0;
  return Math.floor((SILO_BASE_CAP + (state.siloTier - 1) * SILO_STEP_CAP)*(trained(team,"engineering","automation_engineer",4)?1.25:1));
}

type AutomationTeam = Partial<Pick<GameWorld,"bots">>;
function hasHubExpert(world?: AutomationTeam) {
  return !!world?.bots && [...world.bots.values()].some(b => b.research?.engineering.mastery === "hub_expert");
}

export function hubManagedSlotCap(level: number, world?: AutomationTeam): number {
  const slots = level <= 0 ? 0 : HUB_BASE_SLOTS + (level - 1) * HUB_STEP_SLOTS;
  return hasHubExpert(world) ? Math.round(slots * 1.3) : slots;
}

export function computeAutomationUpkeep(state: Pick<AutomationState, "collectors" | "hubLevel">, world?: AutomationTeam): number {
  const fee = state.collectors.length * UPKEEP_PER_COLLECTOR + state.hubLevel * UPKEEP_PER_HUB_LEVEL;
  return hasHubExpert(world) ? Math.round(fee * 0.75) : fee;
}

export function maxEngineeringLevel(world: GameWorld): number {
  let mx = 0;
  for (const bot of world.bots.values()) {
    mx = Math.max(mx, bot.research?.engineering.level ?? 0);
  }
  return mx;
}

export function siloUpgradeCost(currentTier: number): {
  nextTier: number;
  gold: number;
  materials: Readonly<Record<string, number>>;
} | undefined {
  if (currentTier >= SILO_MAX_TIER) return undefined;
  const presets = [
    { nextTier: 1, gold: 400, materials: { wood: 20, gear_assembly: 1 } },
    { nextTier: 2, gold: 700, materials: { wood: 25, gear_assembly: 2 } },
    { nextTier: 3, gold: 1100, materials: { iron_bar: 4, gear_assembly: 3 } },
  ] as const;
  return presets[currentTier];
}

/** 收集器/自动收割机共享等差递增成本：每多装 1 个，下一个略微变贵 */
export function collectorInstallCost(installedCount: number): {
  gold: number;
  materials: Readonly<Record<string, number>>;
} {
  return {
    gold: 600 + installedCount * 180,
    materials: {
      gear_assembly: 1 + Math.floor(installedCount / 2),
      iron_bar: 2 + installedCount,
    },
  };
}

export function hubUpgradeCost(currentLevel: number, world?: AutomationTeam): {
  nextLevel: number;
  nextSlots: number;
  gold: number;
  materials: Readonly<Record<string, number>>;
} {
  return {
    nextLevel: currentLevel + 1,
    nextSlots: hubManagedSlotCap(currentLevel + 1, world),
    gold: 1200 + currentLevel * 800,
    materials: {
      gear_assembly: 2 + currentLevel,
      pressure_valve: 1 + currentLevel,
      ...(currentLevel === 0 ? { gold_bar: 1 } : {}),
    },
  };
}

import { postWallet } from "./wallet-ledger.ts";
function deductUpkeepAcrossBots(world: GameWorld, amount: number): boolean {
  if (amount <= 0) return true;
  const bots = [...world.bots.values()].sort((a, b) => b.wallet - a.wallet);
  const totalWallet = bots.reduce((sum, b) => sum + b.wallet, 0);
  if (totalWallet < amount) return false;
  let left = amount;
  for (const bot of bots) {
    if (left <= 0) break;
    const pay = Math.min(bot.wallet, left);
    bot.wallet -= pay;
    postWallet(world,bot.id,-pay,"自动化维护费");
    left -= pay;
  }
  return true;
}

function collectPlotFieldAtDawn(
  world: GameWorld,
  plots: Plot[],
  inputBin: Item[],
  cap: number,
  collectedCounts: Map<string, number>,
  bottlenecks: string[],
): void {
  const primaryBot = [...world.bots.values()][0];
  const discoveryBot = isMultiResidentWorld(world) ? undefined : primaryBot;
  const cropQuality = farmProduceStarBonus(world, "crop");
  const greenhouseTier = world.townProjects?.farmGreenhouse?.tier ?? 0;
  for (const p of plots) {
    if (!p.crop || p.crop.stage < 4) continue;
    const fertStar = plotQualityBonus(p, world.day);
    const ghStar = p.map === "farm_greenhouse" && greenhouseTier >= 3 ? 1 : 0;
    if (p.crop.id === FODDER_GRASS_DEF.id) {
      const hayEntry = catalogItem("hay")!;
      const q = Math.min(5, cropQuality + fertStar + ghStar);
      const item: Item = { id: "hay", name: hayEntry.name, count: FODDER_GRASS_DEF.harvestCount, kind: "material", ...(q > 0 ? { quality: q } : {}) };
      if (!addItemStack(inputBin, item, cap)) {
        if (!bottlenecks.includes("工坊原料仓已满")) bottlenecks.push("工坊原料仓已满");
        break;
      }
      collectedCounts.set(hayEntry.name, (collectedCounts.get(hayEntry.name) ?? 0) + FODDER_GRASS_DEF.harvestCount);
      p.crop = undefined;
      p.tilled = true;
      p.wateredToday = world.weather.type === "rain" && p.map !== "farm_greenhouse";
      continue;
    }
    const crop = cropById(p.crop.id);
    if (!crop) continue;
    const n = crop.harvestQuantity.min + cropExtra(world);
    const finalStar = Math.min(5, cropQuality + fertStar + ghStar);
    const item: Item = {
      id: crop.id,
      name: crop.name,
      count: n,
      kind: "crop",
      ...(finalStar > 0 ? { quality: finalStar } : {}),
    };
    if (!addItemStack(inputBin, item, cap)) {
      if (!bottlenecks.includes("工坊原料仓已满")) bottlenecks.push("工坊原料仓已满");
      break;
    }
    collectedCounts.set(crop.name, (collectedCounts.get(crop.name) ?? 0) + n);
    if (discoveryBot || isMultiResidentWorld(world)) recordCompendiumDiscovery(world, discoveryBot, crop.id);
    if (crop.regrowDays !== null && crop.regrowDays > 0) {
      p.crop.daysWatered = Math.max(0, crop.growDays - crop.regrowDays);
      p.crop.stage = 3;
    } else {
      p.crop = undefined;
      p.tilled = true;
      p.wateredToday = world.weather.type === "rain" && p.map !== "farm_greenhouse";
    }
  }
}

export function runAutomationAtDawn(world: GameWorld): AutomationDailyReport | undefined {
  const state = ensureAutomation(world);
  if (!state.siloBuilt && state.hubLevel <= 0 && state.collectors.length === 0) return undefined;
  if (state.paused) return undefined;

  const multiResident = isMultiResidentWorld(world);
  const primaryBot = [...world.bots.values()][0];
  const discoveryBot = multiResident ? undefined : primaryBot;
  const autoShipOwnerId = multiResident ? PUBLIC_TREASURY_OWNER : primaryBot?.id;
  const managedSlotsMax = hubManagedSlotCap(state.hubLevel, world);
  const upkeep = computeAutomationUpkeep(state, world);

  const upkeepOk = multiResident
    ? debitPublicTreasury(world, upkeep, "自动化产线每日维护费")
    : deductUpkeepAcrossBots(world, upkeep);
  if (!upkeepOk) {
    const bal = publicTreasuryBalance(world);
    const shortfall = Math.max(0, upkeep - bal);
    const pausedReason = multiResident
      ? `农场公共账户余额不足（当前 ${bal} G，今日维护需 ${upkeep} G，差 ${shortfall} G），自动化产线今日暂停运转；请居民自愿通过 visit(place="公共账户", action="donate", count=金额) 补足公账`
      : `金币不足支付今日维护费（需 ${upkeep} G），自动化产线今日暂停运转`;
    const report: AutomationDailyReport = {
      day: world.day,
      ran: false,
      upkeepPaid: 0,
      pausedReason,
      collected: [],
      processed: [],
      shipped: [],
      managedSlotsUsed: 0,
      managedSlotsMax,
      bottlenecks: [multiResident ? `公共账户维护费不足（余额 ${bal} G / 需 ${upkeep} G）` : `维护费不足（需 ${upkeep} G）`],
    };
    state.lastReport = report;
    world.log("narration", pausedReason);
    return report;
  }

  const cap = siloCapacity(state,world);
  const collectedCounts = new Map<string, number>();
  const processedCounts = new Map<string, number>();
  const shippedCounts = new Map<string, number>();
  const bottlenecks: string[] = [];

  // 1. 自动收集器与自动收割机 → 工坊原料仓
  if (state.siloBuilt && cap > 0) {
    const tp = ensureTownProjects(world);
    const livestockStar = farmProduceStarBonus(world, "livestock");

    for (const slot of state.collectors) {
      if (slot === "coop" || slot === "barn") {
        for (const animal of world.farm.animals ?? []) {
          if (animal.housing !== slot || !animal.readyProduce) continue;
          const prod = animal.readyProduce;
          const star = Math.min(5, (prod.quality ?? 0) + livestockStar);
          const item: Item = star > 0 ? { ...prod, quality: star } : { ...prod };
          if (!addItemStack(state.inputBin, item, cap)) {
            if (!bottlenecks.includes("工坊原料仓已满")) bottlenecks.push("工坊原料仓已满");
            break;
          }
          collectedCounts.set(prod.name, (collectedCounts.get(prod.name) ?? 0) + prod.count);
          if (discoveryBot || multiResident) recordCompendiumDiscovery(world, discoveryBot, prod.id);
          animal.readyProduce = undefined;
        }
      } else if (slot === "feeder:coop" || slot === "feeder:barn") {
        const housing = slot === "feeder:coop" ? "coop" : "barn";
        const label = housing === "coop" ? "鸡舍" : "牛棚";
        let fedHere = 0;
        let lackHay = false;
        for (const animal of world.farm.animals ?? []) {
          if (animal.housing !== housing || animal.fedToday) continue;
          const hayStacks = state.inputBin
            .filter((i) => i.id === "hay" && i.count > 0)
            .sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0));
          const bestStack = hayStacks[0];
          if (bestStack) {
            const star = bestStack.quality ?? 0;
            bestStack.count -= 1;
            if (bestStack.count <= 0) {
              const idx = state.inputBin.indexOf(bestStack);
              if (idx >= 0) state.inputBin.splice(idx, 1);
            }
            animal.fedToday = true;
            animal.fedHayQuality = star > 0 ? star : undefined;
            fedHere += 1;
          } else if (world.farm.hay !== undefined && world.farm.hay > 0) {
            world.farm.hay -= 1;
            animal.fedToday = true;
            animal.fedHayQuality = undefined;
            fedHere += 1;
          } else {
            lackHay = true;
          }
        }
        if (fedHere > 0) {
          collectedCounts.set(`自动喂食${label}`, (collectedCounts.get(`自动喂食${label}`) ?? 0) + fedHere);
        }
        if (lackHay && !bottlenecks.includes("畜舍牧草不足（自动喂食器缺料）")) {
          bottlenecks.push("畜舍牧草不足（自动喂食器缺料）");
        }
      } else if (slot === "sea_trap" || slot === "lake_trap" || slot === "finn_sea_crate" || slot === "finn_lake_crate") {
        const aqua = ensureAquaculture(world);
        const bucket = slot === "sea_trap"
          ? tp.seaTrapCatch
          : slot === "lake_trap"
            ? tp.lakeTrapCatch
            : slot === "finn_sea_crate"
              ? aqua.seaCrate
              : aqua.lakeCrate;
        let idx = 0;
        while (idx < bucket.length) {
          const entry = bucket[idx]!;
          if (!addItemStack(state.inputBin, { ...entry }, cap)) {
            if (!bottlenecks.includes("工坊原料仓已满")) bottlenecks.push("工坊原料仓已满");
            break;
          }
          collectedCounts.set(entry.name, (collectedCounts.get(entry.name) ?? 0) + entry.count);
          if (discoveryBot || multiResident) recordCompendiumDiscovery(world, discoveryBot, entry.id);
          bucket.splice(idx, 1);
        }
      } else if (slot === "field:north_annex") {
        const annexPlots = world.farm.plots.filter((p) => p.map === "north_annex");
        collectPlotFieldAtDawn(world, annexPlots, state.inputBin, cap, collectedCounts, bottlenecks);
      } else if (slot === "field:farm_greenhouse") {
        const ghPlots = world.farm.plots.filter((p) => p.map === "farm_greenhouse");
        collectPlotFieldAtDawn(world, ghPlots, state.inputBin, cap, collectedCounts, bottlenecks);
      } else if (slot.startsWith("field:")) {
        const anchor = slot.slice("field:".length);
        const patch = computeFarmPatches(world).find((p) => p.anchorKey === anchor || p.idLabel === anchor);
        if (patch) {
          collectPlotFieldAtDawn(world, patch.plots, state.inputBin, cap, collectedCounts, bottlenecks);
        }
      }
    }
  }

  // 2. 产线调度中枢（按机器占槽上限托管）
  let managedSlotsUsed = 0;
  if (state.hubLevel >= 1 && managedSlotsMax > 0) {
    const machines = world.farm.machines ?? [];

    // 2a. 收取已成熟机器成品 → 成品仓或出货箱
    const collectReady = () => {
    for (const m of machines) {
      if (!m.job || m.job.readyDay > world.day) continue;
      if (m.line && !terminal(m.line.to)) {
        recordCompendiumDiscovery(world, discoveryBot, m.job.output.id);
        continue;
      }
      const out = { ...m.job.output };
      if ((m.line?.to ?? state.outputMode) === "shipping_bin") {
        const shippedItem: Item = autoShipOwnerId ? { ...out, ownerId: autoShipOwnerId } : out;
        if (addItemStack(world.farm.storage, shippedItem, 999)) {
          shippedCounts.set(out.name, (shippedCounts.get(out.name) ?? 0) + out.count);
          if (discoveryBot || multiResident) recordCompendiumDiscovery(world, discoveryBot, out.id);
          m.job = undefined;
        }
      } else {
        if (cap > 0 && addItemStack(state.outputBin, out, cap)) {
          processedCounts.set(out.name, (processedCounts.get(out.name) ?? 0) + out.count);
          if (discoveryBot || multiResident) recordCompendiumDiscovery(world, discoveryBot, out.id);
          m.job = undefined;
        } else if (!bottlenecks.includes("工坊成品仓已满")) {
          bottlenecks.push("工坊成品仓已满");
        }
      }
    }
    };
    collectReady();

    // 2b. 星级直出货分流（工程 3 阶配置 minQualityForDirectShip）
    if (state.minQualityForDirectShip !== undefined) {
      const threshold = state.minQualityForDirectShip;
      let i = 0;
      while (i < state.inputBin.length) {
        const item = state.inputBin[i]!;
        if (
          (item.quality ?? 0) >= threshold &&
          (item.kind === "crop" || item.kind === "fish" || item.kind === "food")
        ) {
          const toShip: Item = autoShipOwnerId ? { ...item, ownerId: autoShipOwnerId } : { ...item };
          if (addItemStack(world.farm.storage, toShip, 999)) {
            shippedCounts.set(item.name, (shippedCounts.get(item.name) ?? 0) + item.count);
            state.inputBin.splice(i, 1);
            continue;
          }
        }
        i++;
      }
    }

    // 2c. 统计正在运转的托管槽位并为空闲机器从原料仓自动配料
    for (const m of machines) {
      if (!m.job || (m.line && m.job.readyDay <= world.day)) continue;
      const cost = machineSlotCost(m.kind, m.location);
      managedSlotsUsed = Math.min(managedSlotsMax, managedSlotsUsed + cost);
    }
    managedSlotsUsed = dispatchLines(world, state, managedSlotsUsed, managedSlotsMax, bottlenecks, id => {
      const owner = world.bots.get(id);
      if (owner) grantResearchXp(world, owner, "engineering", 2);
    });
    let blockedByHubCap = false;
    for (const m of machines) {
      if (m.job || m.line || m.kind === "auto_cooker") continue;
      const slotCost = machineSlotCost(m.kind, m.location);
      if (managedSlotsUsed + slotCost > managedSlotsMax) {
        blockedByHubCap = true;
        continue;
      }
      for (let i = 0; i < state.inputBin.length; i++) {
        const stack = m.kind === "stone_mill" ? millInput(state.inputBin) : state.inputBin[i]!;
        if (!stack) break;
        const res = resolveMachineJob(m.kind, stack, world.day);
        if (!res.ok) continue;
        if (res.extraConsume) {
          const extraId = res.extraConsume.id;
          const extraAvail = state.inputBin
            .filter((s) => s.id === extraId && s.count > 0)
            .reduce((sum, s) => sum + s.count, 0);
          if (extraAvail < res.extraConsume.count) continue;
        }
        if (m.kind === "stone_mill") {
          let left = res.consume;
          for (const x of state.inputBin) {
            if (x.id !== "wheat") continue;
            const n = Math.min(x.count, left);
            x.count -= n;
            left -= n;
            if (!left) break;
          }
        } else stack.count -= res.consume;
        if (res.extraConsume) {
          let need = res.extraConsume.count;
          for (const es of state.inputBin) {
            if (es.id !== res.extraConsume.id || es.count <= 0 || need <= 0) continue;
            const take = Math.min(es.count, need);
            es.count -= take;
            need -= take;
          }
        }
        state.inputBin = state.inputBin.filter((s) => s.count > 0);
        const outId = res.job.output.id;
        if (isArtisanOutputId(outId)) {
          const star = Math.min(5, (stack.quality ?? 0) + artisanStarBonus(world, outId));
          if (star > 0) res.job.output = { ...res.job.output, quality: star };
        }
        processBatch(world,m,res.job,isArtisanOutputId(outId),true);
        m.job = res.job;
        managedSlotsUsed += slotCost;
        break;
      }
    }
    if (machines.some(m=>m.job?.readyDay===world.day)) collectReady();
    if (blockedByHubCap && state.inputBin.length > 0) {
      bottlenecks.push(`调度中枢槽位已满（${managedSlotsUsed}/${managedSlotsMax}）`);
    }
  }

  const fmtMap = (m: Map<string, number>) => [...m.entries()].map(([name, c]) => `${name}×${c}`);
  const report: AutomationDailyReport = {
    day: world.day,
    ran: true,
    upkeepPaid: upkeep,
    collected: fmtMap(collectedCounts),
    processed: fmtMap(processedCounts),
    shipped: fmtMap(shippedCounts),
    managedSlotsUsed,
    managedSlotsMax,
    bottlenecks,
  };
  const newIssues = report.bottlenecks.filter(x => !state.lastReport?.bottlenecks.includes(x));
  state.lastReport = report;
  if (report.collected.length || report.processed.length || report.shipped.length || newIssues.length) {
    const parts: string[] = [];
    if (report.collected.length) parts.push(`收料 ${report.collected.join("、")}`);
    if (report.processed.length) parts.push(`制成 ${report.processed.join("、")}`);
    if (report.shipped.length) parts.push(`直出 ${report.shipped.join("、")}`);
    if (newIssues.length) parts.push(`瓶颈：${newIssues.join("；")}`);
    world.log("narration", `工坊自动化清晨运转（维护费 ${upkeep} G）：${parts.join("；")}`);
  }
  return report;
}

export function automationSummary(
  world: Pick<GameWorld, "automation"> & Partial<Pick<GameWorld, "farm" | "bots">>,
) {
  const state = ensureAutomation(world);
  const cap = siloCapacity(state,world);
  const maxSlots = hubManagedSlotCap(state.hubLevel, world);
  const dailyUpkeep = computeAutomationUpkeep(state, world);
  const multiResident = world.bots ? isMultiResidentWorld(world as Pick<GameWorld, "bots">) : false;
  const publicTreasury = world.farm ? publicTreasuryBalance(world as Pick<GameWorld, "farm">) : undefined;
  const upkeepShortfall =
    multiResident && publicTreasury !== undefined && dailyUpkeep > 0
      ? Math.max(0, dailyUpkeep - publicTreasury)
      : 0;
  return {
    unlocked: state.siloBuilt || state.hubLevel > 0 || state.collectors.length > 0,
    siloBuilt: state.siloBuilt,
    siloTier: state.siloTier,
    siloCapacity: cap,
    inputCount: state.inputBin.length,
    outputCount: state.outputBin.length,
    rawSiloCount: state.inputBin.reduce((s, i) => s + i.count, 0),
    productSiloCount: state.outputBin.reduce((s, i) => s + i.count, 0),
    collectors: [...state.collectors],
    hubLevel: state.hubLevel,
    managedSlotCap: maxSlots,
    usedSlots: state.lastReport?.managedSlotsUsed ?? 0,
    maxSlots,
    outputMode: state.outputMode,
    ...(state.minQualityForDirectShip !== undefined ? { minQualityForDirectShip: state.minQualityForDirectShip } : {}),
    dailyUpkeep,
    ...(publicTreasury !== undefined ? { publicTreasury } : {}),
    ...(world.bots ? { multiResident, upkeepShortfall } : {}),
    paused: Boolean(state.paused),
    ...(state.lastReport ? { lastReport: state.lastReport } : {}),
  };
}

export function describeCollectorCost(installedCount: number): string {
  const c = collectorInstallCost(installedCount);
  const mats = Object.entries(c.materials).map(([id, n]) => `${catalogItem(id)?.name ?? id}×${n}`);
  return `${c.gold} G + ${mats.join(" + ")}`;
}
