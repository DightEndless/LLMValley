import { processBatch } from "./talent-effects.ts";
import type { AutomationState, Bot, FarmMachine, Item, ProductionLine } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { cropById, cropByName } from "../data/game-data.ts";
import { ITEMS, itemStack, catalogItem } from "../data/items.ts";
import { FISH, fishItem } from "../data/fish.ts";
import { machineSlotCost, millInput, resolveMachineJob } from "./crafting.ts";
import { canCookAtFarmhouse, findCulinaryRecipe, isRecipeUnlocked, prepareCookingBatch, type CulinaryRecipe } from "./culinary.ts";
import { itemSellPrice } from "./inventory.ts";
import { artisanStarBonus, isArtisanOutputId } from "./research.ts";

type LineWorld = Pick<GameWorld, "farm" | "day" | "bots" | "farmUpgrades">;

export function cookingGate(world: LineWorld, bot: Bot | undefined, recipe: CulinaryRecipe) {
  if (!bot) return "设定居民已离开，请重新指定食谱";
  if (!isRecipeUnlocked(bot, recipe)) return "尚未学会" + recipe.name;
  if (!canCookAtFarmhouse(world, recipe)) return "高级料理需升级农舍";
}
export function cookerJob(recipe: CulinaryRecipe, output: Item, day: number) {
  return { inputName: recipe.name, output, readyDay: day + (recipe.tier === "high" ? 2 : 1) };
}

function sample(query: string): Item | undefined {
  const crop = cropById(query) ?? cropByName(query);
  if (crop) return { kind: "crop", name: crop.name, id: crop.id, count: 5 };
  const fish = FISH.find(f => f.id === query || f.name === query);
  if (fish) return fishItem(fish);
  const entry = ITEMS.find(i => i.id === query || i.name === query || i.aliases?.includes(query));
  if (entry) return itemStack(entry, 5);
}

export function terminal(to: string) {
  return to === "shipping_bin" || to === "output_bin";
}

export function product(m: FarmMachine, line: ProductionLine) {
  if (m.kind === "auto_cooker") {
    const r = findCulinaryRecipe(line.input);
    return r && itemStack(catalogItem(r.id)!, 1);
  }
  const input = sample(line.input);
  if (!input) return;
  const result = resolveMachineJob(m.kind, input, 0);
  if (result.ok) return result.job.output;
}

function accepts(m: FarmMachine, line: ProductionLine, output: Item) {
  if (m.kind === "auto_cooker") {
    const r = findCulinaryRecipe(line.input);
    return r?.ingredients.some(req => req.kind === "item" ? req.id === output.id
      : req.kind === "anyOf" ? req.ids.includes(output.id) : req.itemKind === output.kind);
  }
  const input = sample(line.input);
  if (!input) return false;
  const result = resolveMachineJob(m.kind, input, 0);
  return result.ok && (input.id === output.id || result.extraConsume?.id === output.id);
}

/** 先验证整张候选图，成功后由行动入口提交。下游先配，避免未定义的出口。 */
export function planLine(world: GameWorld, bot: Bot, machine: FarmMachine, query: string, to: string):
  { error: string } | { line: ProductionLine; output: Item } {
  const machines = world.farm.machines ?? [];
  if (!world.automation.siloBuilt || world.automation.hubLevel < 1) return { error: "需要工坊料仓与调度中枢" };
  if (machine.job || machine.line?.reserve?.length) return { error: "请先停线，收完在制品或退回暂存料" };
  const recipe = machine.kind === "auto_cooker" ? findCulinaryRecipe(query) : undefined;
  if (recipe) {
    const error = cookingGate(world, bot, recipe);
    if (error) return { error };
  }
  const line = { owner: bot.id, input: recipe?.id ?? sample(query)?.id ?? "", to };
  const output = product(machine, line);
  if (!output) return { error: "这台机器不能加工指定原料或食谱" };
  const seen = new Set<string>();
  let node = machine;
  let config: ProductionLine = line;
  while (!terminal(config.to)) {
    seen.add(node.id);
    if (seen.has(config.to)) return { error: "生产线不能自连或成环" };
    const next = machines.find(m => m.id === config.to);
    if (!next?.line || next.line.stopping) return { error: "请先配置下游机器及成品去向" };
    if (!accepts(next, next.line, product(node, config)!)) return { error: "下游配方不需要该产物" };
    node = next;
    config = next.line;
  }
  for (const src of machines) {
    if (src.line?.to === machine.id && !accepts(machine, line, product(src, src.line)!)) {
      return { error: "现有上游与新配方不兼容，请先解除上游" };
    }
  }
  return { line, output };
}

function withdraw(stacks: Item[], id: string, count: number) {
  for (const s of stacks) {
    if (s.id !== id) continue;
    const n = Math.min(count, s.count);
    s.count -= n;
    count -= n;
    if (!count) break;
  }
  return count;
}

function start(world: LineWorld, state: AutomationState, m: FarmMachine, sources: FarmMachine[]) {
  const line = m.line!;
  const day = world.day;
  const linked = new Set(sources.map(s => product(s, s.line!)!.id));
  const ready = sources.filter(s => s.job && s.job.readyDay <= day);
  const available = [...(line.reserve ?? []), ...ready.map(s => s.job!.output)];
  const publicItems = state.inputBin.filter(x => !linked.has(x.id)).sort((a,b) => itemSellPrice(a)-itemSellPrice(b));
  const pool = [...available, ...publicItems];
  const trial = pool.map(x => ({...x}));
  if (m.kind === "auto_cooker") {
    const recipe = findCulinaryRecipe(line.input)!;
    const gate = cookingGate(world, world.bots.get(line.owner), recipe);
    if (gate) return gate;
    // 同一可选原料组接线后只接受上游供给；如接了果汁，不抢仓内蔬菜汁。
    const supplied = new Set(available.map(x => x.id));
    const eligible = trial.filter(x => supplied.has(x.id) || !recipe.ingredients.some(req =>
      req.kind === "anyOf" && req.ids.includes(x.id) && req.ids.some(id => linked.has(id))));
    const batch = prepareCookingBatch(recipe, eligible, world.farm.pantry, "economy");
    if (!batch.ok) return (batch.reason === "pantry" ? "缺调料：" : "缺料：") + batch.missing.join("、");
    eligible.forEach((x,i) => { x.count = batch.taken.remaining[i]!.count; });
    world.farm.pantry = batch.pantryTaken.nextPantry;
    m.job = cookerJob(recipe, batch.dish, day);
    processBatch(world,m,m.job,true,true);
  } else {
    const first = m.kind === "stone_mill" ? millInput(trial) : trial.find(x => x.id === line.input);
    if (!first) return "缺料：" + sample(line.input)!.name;
    const total = trial.reduce((n,x) => n + (x.id === first.id ? x.count : 0), 0);
    const result = resolveMachineJob(m.kind, { ...first, count: total }, day);
    if (!result.ok) return result.error;
    const extra = result.extraConsume;
    if (extra && withdraw(trial, extra.id, extra.count)) return "缺料：" + sample(extra.id)!.name;
    withdraw(trial, first.id, result.consume);
    const out = result.job.output;
    if (isArtisanOutputId(out.id)) {
      const star = Math.min(5, (first.quality ?? 0) + artisanStarBonus(world, out.id));
      if (star) out.quality = star;
    }
    processBatch(world,m,result.job,isArtisanOutputId(out.id),true);
    m.job = result.job;
  }
  pool.forEach((x,i) => { x.count = trial[i]!.count; });
  state.inputBin = state.inputBin.filter(x => x.count > 0);
  line.reserve = line.reserve?.filter(x => x.count > 0);
  for (const s of ready) if (!s.job!.output.count) s.job = undefined;
}

/** 同深度每日轮换；下游先接昨天的货，上游再补下一批。 */
export function dispatchLines(world: LineWorld, state: AutomationState, used: number, max: number, issues: string[], onStart?: (owner:string)=>void) {
  const lines = (world.farm.machines ?? []).filter(m => m.line);
  if (!lines.length) return used;
  const byId = new Map(lines.map(m => [m.id,m]));
  const depth = (m: FarmMachine) => {
    let d = 0;
    while (m.line && !terminal(m.line.to) && d < lines.length) {
      const next = byId.get(m.line.to);
      if (!next) break;
      m = next;
      d++;
    }
    return d;
  };
  const groups = new Map<number,FarmMachine[]>();
  for (const m of lines) {
    delete m.line!.wait;
    const d = depth(m);
    if (!groups.has(d)) groups.set(d,[]);
    groups.get(d)!.push(m);
  }
  for (const d of [...groups.keys()].sort((a,b) => a-b)) {
    const group = groups.get(d)!;
    for (let i=0; i<group.length; i++) {
      const m = group[(world.day-1+i)%group.length]!;
      const line = m.line!;
      if (line.stopping) { line.wait = m.job ? "停新单，等待收尾" : "已收尾，可解除"; continue; }
      if (m.job) {
        if (m.job.readyDay <= world.day) line.wait = terminal(line.to) ? "等待成品仓腾位" : "等待下游 " + line.to;
        continue;
      }
      if (!terminal(line.to) && !byId.has(line.to)) { line.wait = "下游不存在"; continue; }
      const sources = lines.filter(s => s.line?.to === m.id);
      // 黑曜合金要5块铁锭，单炉一次1块。只缓存一批，满后反压。
      if (m.kind === "furnace" && line.input === "obsidian_ore") {
        const reserve = line.reserve ??= [];
        let room = 5 - reserve.reduce((n,x) => n+x.count,0);
        for (const src of sources) {
          const job = src.job;
          if (!room || !job || job.readyDay > world.day || job.output.id !== "iron_bar") continue;
          const count = Math.min(room,job.output.count);
          reserve.push({...job.output,count});
          room -= count;
          job.output.count -= count;
          if (!job.output.count) src.job = undefined;
        }
      }
      const cost = machineSlotCost(m.kind,m.location);
      if (used+cost > max) line.wait = "调度槽不足";
      else {
        line.wait = start(world,state,m,sources);
        if (!line.wait) { used += cost; onStart?.(line.owner); }
      }
    }
  }
  for (const m of lines) if (m.line!.wait) issues.push(m.id + "：" + m.line!.wait);
  return used;
}

/** 只推演本支线首单；复用真实派工，不收维护费、不动存档。 */
export function firstDelivery(world: GameWorld, selected: FarmMachine, max: number) {
  const all = world.farm.machines ?? [];
  let end = selected;
  while (end.line && !terminal(end.line.to)) {
    const next = all.find(x => x.id === end.line!.to);
    if (!next) return { 状态: "缺少下游" };
    end = next;
  }
  const branch = [end];
  for (const node of branch) branch.push(...all.filter(x => x.line?.to === node.id));
  const machines = structuredClone(branch);
  const state = structuredClone(world.automation);
  if (state.paused) return { 状态: "已暂停" };
  const sim = { day: world.day, bots: world.bots, farmUpgrades: world.farmUpgrades,
    farm: { ...world.farm, talentCarry:structuredClone(world.farm.talentCarry), machines, pantry: structuredClone(world.farm.pantry) } };
  const goal = machines[0]!;
  for (let n=0; n<8; n++) {
    sim.day++;
    const active = machines.reduce((sum,m) => sum + (m.job && m.job.readyDay > sim.day ? machineSlotCost(m.kind,m.location) : 0), 0);
    dispatchLines(sim, state, active, max, []);
    if (goal.job) {
      const { output, readyDay } = goal.job;
      return { 成品: output.name, 最早完工日: Math.max(sim.day, readyDay), 预计货值: itemSellPrice(output)*output.count };
    }
    if (!machines.some(m => m.job)) break;
  }
  return { 待解决: machines.map(m => m.line?.wait).filter(Boolean) };
}
