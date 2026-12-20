import type { Farm, FarmMachine, Item, ItemKind, MachineKind, MachineLocation, World } from "../types.ts";
import { FRUIT_TREE_DEFS } from "./orchard.ts";
import { cropById, itemDisplayName, itemNameKey } from "../data/game-data.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { computeFarmPatches, type FarmPatch } from "./farm-patches.ts";
import { baseItemSellPrice } from "./inventory.ts";

export const HOUSE_BASE_SLOTS = 8;
export const HOUSE_UPGRADE_BONUS_SLOTS = 4;
export const WORKSHOP_SLOTS = 12;
export const HOUSE_MACHINE_MULTIPLIER = 2;

export const SPRINKLER_COVERAGE = {
  basic: 8,
  quality: 16,
} as const;

export const BASE_MACHINE_SLOTS: Readonly<Record<MachineKind, number>> = {
  furnace: 2,
  preserves_jar: 2,
  drying_rack: 1,
  simmering_kettle: 2,
  mayo_maker: 1,
  cheese_press: 2,
  stone_mill: 2,
  auto_cooker: 3,
  loom: 1,
};

export const MACHINE_NAMES: Readonly<Record<MachineKind, string>> = {
  furnace: "熔炉",
  preserves_jar: "压榨机",
  drying_rack: "晾晒架",
  simmering_kettle: "红铜慢熬釜",
  mayo_maker: "蛋黄酱机",
  cheese_press: "奶酪机",
  stone_mill: "石磨坊",
  auto_cooker: "瓦特全自动料理机",
  loom: "织布机",
};

export function machineLabel(kind: MachineKind): string {
  return MACHINE_NAMES[kind];
}

export function machineSlotCost(kind: MachineKind, location: MachineLocation): number {
  return BASE_MACHINE_SLOTS[kind] * (location === "house" ? HOUSE_MACHINE_MULTIPLIER : 1);
}

export function facilitySlots(
  world: Pick<World, "farmUpgrades"> & { farm: Pick<Farm, "machines" | "workshopSheds"> },
  location: MachineLocation,
): { used: number; max: number; multiplier: number; available: number } {
  const shedCount = world.farm.workshopSheds?.length ?? 0;
  const hasWorkshop = shedCount > 0 || (world.farmUpgrades?.includes("workshop") ?? false);
  const hasHouseUpgrade = world.farmUpgrades?.includes("house_upgrade") ?? false;
  const max = location === "workshop"
    ? (shedCount > 0 ? shedCount * WORKSHOP_SLOTS : hasWorkshop ? WORKSHOP_SLOTS : 0)
    : HOUSE_BASE_SLOTS + (hasHouseUpgrade ? HOUSE_UPGRADE_BONUS_SLOTS : 0);
  const multiplier = location === "house" ? HOUSE_MACHINE_MULTIPLIER : 1;
  const used = (world.farm.machines ?? [])
    .filter((m) => m.location === location)
    .reduce((sum, m) => sum + machineSlotCost(m.kind, location), 0);
  return { used, max, multiplier, available: Math.max(0, max - used) };
}

export type IngredientSpec =
  | { kind: "item"; id: string; label: string; count: number }
  | { kind: "anyOf"; ids: readonly string[]; label: string; count: number }
  | { kind: "category"; itemKind: Extract<ItemKind, "crop" | "fish">; label: string; count: number };

export interface MachineRecipe {
  kind: MachineKind;
  name: string;
  aliases: readonly string[];
  baseSlots: number;
  desc: string;
  ingredients: readonly IngredientSpec[];
}

export interface SprinklerRecipe {
  id: "sprinkler_basic" | "sprinkler_quality";
  tier: "basic" | "quality";
  name: string;
  aliases: readonly string[];
  coverage: number;
  desc: string;
  ingredients: readonly IngredientSpec[];
}

export interface CookingRecipe {
  id: string;
  name: string;
  aliases: readonly string[];
  desc: string;
  ingredients: readonly IngredientSpec[];
}

const itemReq = (id: string, count: number): IngredientSpec => ({
  kind: "item",
  id,
  label: catalogItem(id)!.name,
  count,
});

const anyReq = (ids: readonly string[], label: string, count: number): IngredientSpec => ({
  kind: "anyOf",
  ids,
  label,
  count,
});

const catReq = (itemKind: "crop" | "fish", count: number): IngredientSpec => ({
  kind: "category",
  itemKind,
  label: itemKind === "crop" ? "任意作物" : "任意鱼类",
  count,
});

export const MACHINE_RECIPES: readonly MachineRecipe[] = [
  {
    kind: "furnace",
    name: "熔炉",
    aliases: ["furnace"],
    baseSlots: BASE_MACHINE_SLOTS.furnace,
    desc: "投入铜矿×5~15（单炉一次最多炼 3 铜锭，load 传 count=1..3）、铁矿×5~10（单炉一次最多炼 2 铁锭，count=1..2）、金矿×5/黏土×5（每次 1 个）或复合炼高压铜锭/黑曜合金/辉金锭（次日清晨收）",
    ingredients: [itemReq("copper_ore", 2), itemReq("stone", 10)],
  },
  {
    kind: "preserves_jar",
    name: "压榨机",
    aliases: ["preserves_jar", "果酱桶", "酱桶", "腌菜桶", "screw_press"],
    baseSlots: BASE_MACHINE_SLOTS.preserves_jar,
    desc: "压榨2日：蔬果出汁，向日葵、玉米、水稻、小麦出食用油，其他鲜花出花香精油，鱼出鱼油。咖啡豆留给厨房。",
    ingredients: [itemReq("wood", 35), itemReq("iron_bar", 5), itemReq("gear_assembly", 1)],
  },
  {
    kind: "drying_rack",
    name: "晾晒架",
    aliases: ["drying_rack", "烘干架"],
    baseSlots: BASE_MACHINE_SLOTS.drying_rack,
    desc: "鲜花制干花挂饰，蔬果、鲜肉、鱼、野蘑菇或蕨菜可风干，次日收取。谷物和咖啡豆除外。",
    ingredients: [itemReq("wood", 35)],
  },
  {
    kind: "simmering_kettle",
    name: "红铜慢熬釜",
    aliases: ["simmering_kettle", "慢熬釜", "熬煮釜"],
    baseSlots: BASE_MACHINE_SLOTS.simmering_kettle,
    desc: "投入蔬果、肉或鱼类×1文火熬制 4 天出奢品（×3.5 + 80），投入鲜鱼子 5 天出鱼子酱",
    ingredients: [itemReq("red_brick", 20), itemReq("copper_bar", 5), itemReq("gold_bar", 3), itemReq("pressure_valve", 1)],
  },
  {
    kind: "mayo_maker",
    name: "蛋黄酱机",
    aliases: ["mayo_maker", "蛋黄酱", "打蛋机"],
    baseSlots: BASE_MACHINE_SLOTS.mayo_maker,
    desc: "投入农场鸡蛋（产鲜蛋黄酱×1）或特大鸡蛋（产×2），次日清晨收取",
    ingredients: [itemReq("wood", 10), itemReq("stone", 6), itemReq("copper_bar", 1)],
  },
  {
    kind: "stone_mill",
    name: "石磨坊",
    aliases: ["stone_mill", "磨坊", "石磨"],
    baseSlots: BASE_MACHINE_SLOTS.stone_mill,
    desc: "工程一阶。小麦×2磨成面粉×1，次晨收取。面粉可做面包、蒜香法棍和海盐可颂。",
    ingredients: [itemReq("wood", 20), itemReq("stone", 30), itemReq("gear_assembly", 1)],
  },
  {
    kind: "auto_cooker",
    name: "瓦特全自动料理机",
    aliases: ["auto_cooker", "自动料理机", "料理机", "自动烹饪机"],
    baseSlots: BASE_MACHINE_SLOTS.auto_cooker,
    desc: "工程二阶，限工坊。load 指定食谱手动开工，或 line 从料仓接料。高级料理2天，其余1天。",
    ingredients: [itemReq("iron_bar",4), itemReq("copper_bar",2), itemReq("gear_assembly",2), itemReq("pressure_valve",1)],
  },
  {
    kind: "cheese_press",
    name: "奶酪机",
    aliases: ["cheese_press", "奶酪压榨机", "压酪机"],
    baseSlots: BASE_MACHINE_SLOTS.cheese_press,
    desc: "投入鲜牛奶（产手工奶酪×1）或醇香大瓶奶（产×2），次日清晨收取",
    ingredients: [itemReq("wood", 14), itemReq("stone", 8), itemReq("copper_bar", 1)],
  },
  {
    kind: "loom",
    name: "织布机",
    aliases: ["loom", "纺布机"],
    baseSlots: BASE_MACHINE_SLOTS.loom,
    desc: "投入羊毛（产毛呢布）或鹅绒（产羽绒布），次日清晨收取并继承原料星级",
    ingredients: [itemReq("wood", 30), itemReq("iron_bar", 3), itemReq("gear_assembly", 1)],
  },
];

export const SPRINKLER_RECIPES: readonly SprinklerRecipe[] = [
  {
    id: "sprinkler_basic",
    tier: "basic",
    name: "基础洒水器",
    aliases: ["sprinkler_basic", "普通洒水器", "洒水器"],
    coverage: SPRINKLER_COVERAGE.basic,
    desc: "安装到自由或预设田块上，每天清晨自动浇灌该田块最多 8 格作物",
    ingredients: [itemReq("copper_bar", 1), itemReq("stone", 4)],
  },
  {
    id: "sprinkler_quality",
    tier: "quality",
    name: "高级洒水器",
    aliases: ["sprinkler_quality", "优质洒水器"],
    coverage: SPRINKLER_COVERAGE.quality,
    desc: "安装到田块上，每天清晨自动浇灌该田块最多 16 格作物",
    ingredients: [itemReq("iron_bar", 1), itemReq("copper_bar", 1), itemReq("quartz", 1)],
  },
];

export const COOKING_RECIPES: readonly CookingRecipe[] = [
  {
    id: "veggie_stew",
    name: "田园蔬菜炖锅",
    aliases: ["蔬菜炖锅", "炖菜"],
    desc: "自制高回血热菜（饱腹 +60，体力 +28，生命 +35）",
    ingredients: [catReq("crop", 2)],
  },
  {
    id: "pan_fried_fish",
    name: "香煎鲜鱼",
    aliases: ["煎鱼"],
    desc: "自制高回血鱼肴（饱腹 +60，体力 +32，生命 +40）",
    ingredients: [catReq("fish", 1), catReq("crop", 1)],
  },
  {
    id: "mushroom_soup",
    name: "林地蘑菇浓汤",
    aliases: ["蘑菇浓汤", "蘑菇汤"],
    desc: "自制高回血浓汤（饱腹 +55，体力 +32，生命 +45）",
    ingredients: [itemReq("wild_mushroom", 2), itemReq("wild_fern", 1)],
  },
  {
    id: "berry_porridge",
    name: "浆果燕麦粥",
    aliases: ["浆果粥"],
    desc: "自制温润甜粥（饱腹 +50，体力 +25，生命 +30）",
    ingredients: [itemReq("wild_berry", 2), catReq("crop", 1)],
  },
  {
    id: "hearty_feast",
    name: "山谷丰收大餐",
    aliases: ["丰收大餐"],
    desc: "自制招牌大餐（饱腹 +80，体力 +60，生命 +70）",
    ingredients: [catReq("crop", 2), catReq("fish", 1), itemReq("wild_mushroom", 1)],
  },
  {
    id: "omelette",
    name: "农家煎蛋卷",
    aliases: ["煎蛋卷"],
    desc: "自制蛋奶料理（饱腹 +50，体力 +34，生命 +42）",
    ingredients: [anyReq(["egg", "large_egg"], "鸡蛋", 1), anyReq(["milk", "large_milk"], "牛奶", 1)],
  },
  {
    id: "cheese_gratin",
    name: "奶酪焗时蔬",
    aliases: ["焗时蔬"],
    desc: "自制浓香焗菜（饱腹 +62，体力 +42，生命 +52）",
    ingredients: [itemReq("artisan_cheese", 1), catReq("crop", 1)],
  },
  {
    id: "cream_fish_soup",
    name: "奶香海鲜浓汤",
    aliases: ["海鲜浓汤"],
    desc: "自制高回血暖汤（饱腹 +72，体力 +50，生命 +60）",
    ingredients: [anyReq(["milk", "large_milk"], "牛奶", 1), catReq("fish", 1)],
  },
];

function matchByNameOrAlias<T extends { name: string; aliases: readonly string[] }>(
  list: readonly T[],
  raw: string,
  extraId?: (entry: T) => string,
): T | undefined {
  const key = itemNameKey(raw);
  if (!key) return undefined;
  return list.find((entry) =>
    itemNameKey(entry.name) === key ||
    (extraId && itemNameKey(extraId(entry)) === key) ||
    entry.aliases.some((a) => itemNameKey(a) === key));
}

export const findMachineRecipe = (raw: string) =>
  matchByNameOrAlias(MACHINE_RECIPES, raw, (r) => r.kind);

export const findSprinklerRecipe = (raw: string) =>
  matchByNameOrAlias(SPRINKLER_RECIPES, raw, (r) => r.id);

export const findCookingRecipe = (raw: string) =>
  matchByNameOrAlias(COOKING_RECIPES, raw, (r) => r.id);

export function formatIngredients(ingredients: readonly IngredientSpec[]): string {
  return ingredients.map((req) => `${req.label}×${req.count}`).join(" + ");
}

/** 原子检查并预扣材料，避免失败时部分扣包。先扣指定 ID，再扣类别原料。 */
export function takeRecipeIngredients(
  bag: Item[],
  ingredients: readonly IngredientSpec[],
): { ok: true; nextBag: Item[]; used: string[] } | { ok: false; missing: string[] } {
  const virtual = bag.map((item) => ({ ...item }));
  const missing: string[] = [];
  const used: string[] = [];
  const ordered = [
    ...ingredients.filter((r) => r.kind === "item"),
    ...ingredients.filter((r) => r.kind === "anyOf"),
    ...ingredients.filter((r) => r.kind === "category"),
  ];

  for (const req of ordered) {
    let left = req.count;
    for (const slot of virtual) {
      if (left <= 0 || slot.count <= 0) continue;
      const matches = req.kind === "item"
        ? slot.id === req.id
        : req.kind === "anyOf"
          ? req.ids.includes(slot.id)
          : slot.kind === req.itemKind;
      if (!matches) continue;
      const take = Math.min(slot.count, left);
      slot.count -= take;
      left -= take;
      used.push(`${itemDisplayName(slot)}×${take}`);
    }
    if (left > 0) missing.push(`${req.label}×${left}`);
  }

  if (missing.length) return { ok: false, missing };
  return { ok: true, nextBag: virtual.filter((item) => item.count > 0), used };
}

export const OIL_PRESS_CROP_IDS = new Set(["sunflower", "corn", "rice", "wheat"]);

const MEAT_IDS = new Set(["fresh_chicken", "fresh_goose", "fresh_mutton", "fresh_beef"]);
const BONE_FAT_IDS = new Set(["chicken_bone", "beef_bone", "goose_fat"]);

export const FURNACE_MAX_BATCH: Readonly<Record<string, number>> = {
  copper_ore: 3,
  iron_ore: 2,
};

/** 取即将消耗的两份小麦的平均星级；不改变背包或仓库，允许跨栈。 */
export function millInput(stacks: readonly Item[]): Item | undefined {
  const wheat = stacks.filter(x => x.id === "wheat" && x.count > 0);
  const first = wheat[0];
  if (!first) return;
  const second = first.count > 1 ? first : wheat[1];
  return { ...first, count: second ? 2 : 1, quality: Math.round(((first.quality ?? 0) + (second?.quality ?? 0)) / 2) };
}

export function resolveMachineJob(
  kind: MachineKind,
  input: Item,
  currentDay: number,
  requestedBatch?: number,
): {
  ok: true;
  consume: number;
  extraConsume?: { id: string; count: number };
  job: NonNullable<FarmMachine["job"]>;
} | { ok: false; error: string } {
  if (kind === "auto_cooker") return { ok: false, error: "料理机需指定食谱" };
  const inputName = itemDisplayName(input);
  const nextDay = currentDay + 1;
  if (kind === "stone_mill") {
    if (input.id !== "wheat" || input.count < 2 || (requestedBatch !== undefined && requestedBatch !== 1)) {
      return { ok: false, error: "石磨坊每批需小麦×2，产面粉×1" };
    }
    return { ok: true, consume: 2, job: {
      inputName: "小麦×2", output: itemStack(catalogItem("flour")!, 1), readyDay: nextDay,
    } };
  }
  const crop = input.kind === "crop" ? cropById(input.id) : undefined;
  const isFruitInput = () => input.id !== "hot_pepper" && (
    crop?.category === "fruit" || FRUIT_TREE_DEFS.some(tree => tree.fruitId === input.id)
  );
  if (input.kind === "crop" && ["drying_rack","preserves_jar","simmering_kettle"].includes(kind)) {
    if (input.id === "coffee_bean") return { ok:false, error:"咖啡豆留给厨房，可做手冲黑咖啡或奶盖冰美式" };
    if (["rice","wheat","corn"].includes(input.id) && kind !== "preserves_jar")
      return { ok:false, error:"这类谷物可以用压榨机榨油" };
    if (crop?.category === "flower" && kind === "simmering_kettle")
      return { ok:false, error:"鲜花可制干花挂饰或送去压榨，不适合熬酱" };
  }
  const artisanOutput = (id: string, days: number, rawPrice: number, mult: number, flat: number): NonNullable<FarmMachine["job"]> => {
    const base = catalogItem(id)!;
    const unitPrice = Math.round(rawPrice * mult + flat);
    const quality = input.quality && input.quality > 0 ? Math.min(5, Math.floor(input.quality)) : undefined;
    return {
      inputName,
      output: { ...itemStack(base, 1), unitPrice, ...(quality ? { quality } : {}) },
      readyDay: currentDay + days,
    };
  };

  if (kind === "furnace") {
    const rejectMultiSingleBatch = (outName: string) =>
      requestedBatch !== undefined && requestedBatch > 1
        ? { ok: false as const, error: `熔炉冶炼${outName}单次固定为 1 块（count 请填 1 或省略）` }
        : null;
    if (input.id === "clay") {
      const err = rejectMultiSingleBatch("红砖");
      if (err) return err;
      if (input.count < 5) {
        return { ok: false, error: `熔炉烧制红砖需要 ${inputName}×5（当前只有 ${input.count} 个）` };
      }
      return {
        ok: true,
        consume: 5,
        job: { inputName: `${inputName}×5`, output: itemStack(catalogItem("red_brick")!, 1), readyDay: nextDay },
      };
    }
    if (input.id === "deep_sea_ore") {
      const err = rejectMultiSingleBatch("高压铜锭");
      if (err) return err;
      if (input.count < 5) {
        return { ok: false, error: `熔炉冶炼高压铜锭需要 ${inputName}×5 + 铜矿石×5（当前只有 ${input.count} 个深海原矿）` };
      }
      return {
        ok: true,
        consume: 5,
        extraConsume: { id: "copper_ore", count: 5 },
        job: {
          inputName: `${inputName}×5 + 铜矿石×5`,
          output: itemStack(catalogItem("pressurized_copper_bar")!, 1),
          readyDay: nextDay,
        },
      };
    }
    if (input.id === "obsidian_ore") {
      const err = rejectMultiSingleBatch("黑曜合金");
      if (err) return err;
      if (input.count < 5) {
        return { ok: false, error: `熔炉冶炼黑曜合金需要 ${inputName}×5 + 铁锭×5（当前只有 ${input.count} 个黑曜石）` };
      }
      return {
        ok: true,
        consume: 5,
        extraConsume: { id: "iron_bar", count: 5 },
        job: {
          inputName: `${inputName}×5 + 铁锭×5`,
          output: itemStack(catalogItem("obsidian_alloy")!, 1),
          readyDay: nextDay,
        },
      };
    }
    if (input.id === "lumen_ore") {
      const err = rejectMultiSingleBatch("辉金锭");
      if (err) return err;
      if (input.count < 5) {
        return { ok: false, error: `熔炉冶炼辉金锭需要 ${inputName}×5 + 金矿石×5（当前只有 ${input.count} 个辉石）` };
      }
      return {
        ok: true,
        consume: 5,
        extraConsume: { id: "gold_ore", count: 5 },
        job: {
          inputName: `${inputName}×5 + 金矿石×5`,
          output: itemStack(catalogItem("lumen_gold_bar")!, 1),
          readyDay: nextDay,
        },
      };
    }
    if (input.id !== "copper_ore" && input.id !== "iron_ore" && input.id !== "gold_ore") {
      return { ok: false, error: "熔炉只能冶炼铜/铁/金矿石（×5）、黏土（×5）、深海原矿（×5+铜矿×5）、黑曜石（×5+铁锭×5）或辉石（×5+金矿×5）" };
    }
    const maxBatch = FURNACE_MAX_BATCH[input.id] ?? 1;
    const barId = input.id === "copper_ore" ? "copper_bar" : input.id === "iron_ore" ? "iron_bar" : "gold_bar";
    const outputEntry = catalogItem(barId)!;
    const batch = requestedBatch ?? 1;
    if (!Number.isInteger(batch) || batch < 1 || batch > maxBatch) {
      return {
        ok: false,
        error: `熔炉单次最多同时冶炼 ${maxBatch} 块${outputEntry.name}（每块需 ${inputName}×5，count 请填 1–${maxBatch}）`,
      };
    }
    const needOre = batch * 5;
    if (input.count < needOre) {
      return { ok: false, error: `熔炉冶炼 ${batch} 块${outputEntry.name}需要 ${inputName}×${needOre}（当前只有 ${input.count} 个）` };
    }
    return {
      ok: true,
      consume: needOre,
      job: { inputName: `${inputName}×${needOre}`, output: itemStack(outputEntry, batch), readyDay: nextDay },
    };
  }

  const rawPrice = baseItemSellPrice({ ...input, unitPrice: undefined });

  if (kind === "preserves_jar") {
    if (input.kind === "crop") {
      if (crop?.category === "flower" && !OIL_PRESS_CROP_IDS.has(input.id))
        return { ok:true, consume:1, job:artisanOutput("floral_oil", 2, rawPrice, 2.2, 30) };
      const outId = OIL_PRESS_CROP_IDS.has(input.id)
        ? "pressed_oil"
        : isFruitInput()
          ? "cold_pressed_juice"
          : "veggie_juice";
      return { ok: true, consume: 1, job: artisanOutput(outId, 2, rawPrice, 2.2, 30) };
    }
    if (input.kind === "fish") {
      return { ok: true, consume: 1, job: artisanOutput("refined_fish_oil", 2, rawPrice, 2.2, 30) };
    }
    return { ok: false, error: "压榨机只能加工农作物或鱼类" };
  }

  if (kind === "simmering_kettle") {
    if (input.id === "fish_roe") {
      return { ok: true, consume: 1, job: artisanOutput("caviar", 5, rawPrice, 3.5, 80) };
    }
    if (input.kind === "crop") {
      const outId = isFruitInput() ? "simmered_fruit_syrup" : "simmered_veggie_sauce";
      return { ok: true, consume: 1, job: artisanOutput(outId, 4, rawPrice, 3.5, 80) };
    }
    if (input.kind === "fish" || MEAT_IDS.has(input.id) || BONE_FAT_IDS.has(input.id)) {
      return { ok: true, consume: 1, job: artisanOutput("simmered_stock_jelly", 4, rawPrice, 3.5, 80) };
    }
    return { ok: false, error: "红铜慢熬釜只能熬制农作物、水果、鱼类、鲜肉骨脂或鲜鱼子" };
  }

  if (kind === "mayo_maker") {
    if (input.id !== "egg" && input.id !== "large_egg" && input.id !== "goose_egg") {
      return { ok: false, error: "蛋黄酱机只能加工农场鸡蛋、特大鸡蛋或鹅蛋" };
    }
    const outCount = input.id === "large_egg" || input.id === "goose_egg" ? 2 : 1;
    return {
      ok: true,
      consume: 1,
      job: { inputName, output: itemStack(catalogItem("mayonnaise")!, outCount), readyDay: nextDay },
    };
  }
  if (kind === "cheese_press") {
    if (input.id !== "milk" && input.id !== "large_milk") {
      return { ok: false, error: "奶酪机只能加工鲜牛奶或醇香大瓶奶" };
    }
    const outCount = input.id === "large_milk" ? 2 : 1;
    return {
      ok: true,
      consume: 1,
      job: { inputName, output: itemStack(catalogItem("artisan_cheese")!, outCount), readyDay: nextDay },
    };
  }
  if (kind === "loom") {
    if (input.id !== "wool" && input.id !== "goose_down") {
      return { ok: false, error: "织布机只能加工羊毛或鹅绒" };
    }
    const outId = input.id === "wool" ? "wool_cloth" : "down_cloth";
    return {
      ok: true,
      consume: 1,
      job: { inputName, output: itemStack(catalogItem(outId)!, 1), readyDay: nextDay },
    };
  }

  // drying_rack（晾晒架）
  if (input.id === "wild_mushroom" || input.id === "wild_fern") {
    const outId = input.id === "wild_fern" ? "dried_fern" : "dried_mushroom";
    return { ok: true, consume: 1, job: artisanOutput(outId, 1, rawPrice, 1.5, 15) };
  }
  if (input.kind === "crop") {
    if (crop?.category === "flower") return { ok:true, consume:1, job:artisanOutput("dried_flowers", 1, rawPrice, 1.5, 15) };
    const outId = isFruitInput() ? "dried_fruit" : "dried_veggie";
    return { ok: true, consume: 1, job: artisanOutput(outId, 1, rawPrice, 1.5, 15) };
  }
  if (MEAT_IDS.has(input.id)) {
    return { ok: true, consume: 1, job: artisanOutput("jerky", 1, rawPrice, 1.5, 15) };
  }
  if (input.kind === "fish") {
    return { ok: true, consume: 1, job: artisanOutput("dried_fish", 1, rawPrice, 1.5, 15) };
  }
  return { ok: false, error: "晾晒架只能风干作物、水果、野蘑菇、蕨菜、鲜肉或鱼类" };
}

export function patchSprinklerCount(
  world: { farm: Pick<Farm, "sprinklers"> },
  patch: Pick<FarmPatch, "anchorKey">,
): { basic: number; quality: number; coverage: number } {
  const cfg = world.farm.sprinklers?.[patch.anchorKey];
  const basic = cfg?.basic ?? 0;
  const quality = cfg?.quality ?? 0;
  return { basic, quality, coverage: basic * SPRINKLER_COVERAGE.basic + quality * SPRINKLER_COVERAGE.quality };
}

export function applySprinklersAtDawn(world: World): number {
  const sprinklers = world.farm.sprinklers;
  if (!sprinklers || Object.keys(sprinklers).length === 0) return 0;
  const patches = computeFarmPatches(world);
  let totalWatered = 0;
  for (const patch of patches) {
    const { coverage } = patchSprinklerCount(world, patch);
    if (coverage <= 0) continue;
    let remaining = coverage;
    for (const plot of patch.plots) {
      if (remaining <= 0) break;
      if (plot.crop !== undefined && !plot.wateredToday) {
        plot.wateredToday = true;
        remaining--;
        totalWatered++;
      }
    }
  }
  return totalWatered;
}
