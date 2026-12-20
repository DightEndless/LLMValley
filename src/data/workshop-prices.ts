export const UPGRADE_RECIPES = [
  { from: 1, to: 2, material: "铜制", price: 1000, oreId: "copper_bar", ore: "铜锭", count: 3 },
  { from: 2, to: 3, material: "铁制", price: 5000, oreId: "iron_bar", ore: "铁锭", count: 5 },
  { from: 3, to: 4, material: "金制", price: 10000, oreId: "gold_bar", ore: "金锭", count: 5 },
  { from: 4, to: 5, material: "高压铜", price: 20000, oreId: "pressurized_copper_bar", ore: "高压铜锭", count: 5 },
  { from: 5, to: 6, material: "黑曜合金", price: 40000, oreId: "obsidian_alloy", ore: "黑曜合金", count: 5 },
  { from: 6, to: 7, material: "辉金", price: 80000, oreId: "lumen_gold_bar", ore: "辉金锭", count: 5 },
] as const;
export const PEN_QUOTES = [
  { id: "coop_pen", name: "低矮畜牧围栏", price: 250, materials: { wood: 20, stone: 5 }, effect: "占地4×5，养2只鸡，附2份牧草。每天喂食，成年隔天产普通鸡蛋，可原地改建鸡舍" },
  { id: "barn_pen", name: "半高畜牧围栏", price: 500, materials: { wood: 35, stone: 10 }, effect: "占地5×6，养1头牛，附2份牧草。每天喂食，成年隔天产普通牛奶，可原地改建牛棚" },
] as const;
