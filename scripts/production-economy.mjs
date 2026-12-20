// node scripts/production-economy.mjs > docs/生产线-一期经济试算.md
import assert from "node:assert/strict";
import { CULINARY_RECIPES, normalizePantry, prepareCookingBatch } from "../src/core/culinary.ts";
import { resolveMachineJob } from "../src/core/crafting.ts";
import { computeAutomationUpkeep, BLACKSMITH_AUTO_RECIPES } from "../src/core/automation.ts";
import { itemSellPrice as price } from "../src/core/inventory.ts";
import { cropById } from "../src/data/game-data.ts";
import { catalogItem, itemStack } from "../src/data/items.ts";
import { FISH, fishItem } from "../src/data/fish.ts";

const pantry = normalizePantry({ oil: {0: 10}, soy_sauce: {0: 10}, sugar: 10, vinegar: 10, salt: 10 });
function stack(id, count = 1) {
  const crop = cropById(id);
  return crop ? { id, count, kind: "crop", name: crop.name } : itemStack(catalogItem(id), count);
}
function job(kind, id) {
  const result = resolveMachineJob(kind, stack(id), 0);
  assert.ok(result.ok, id);
  return result.job;
}
const roe = job("simmering_kettle", "fish_roe");
const cheese = job("cheese_press", "milk");
const intermediates = {
  caviar: roe, artisan_cheese: cheese, mayonnaise: job("mayo_maker", "egg"),
  simmered_stock_jelly: job("simmering_kettle", "beef_bone"),
  simmered_fruit_syrup: job("simmering_kettle", "apple"),
  cold_pressed_juice: job("preserves_jar", "apple"),
};
function cook(id, bag) {
  const batch = prepareCookingBatch(CULINARY_RECIPES.find(r => r.id === id), bag, pantry);
  assert.ok(batch.ok, id);
  return batch;
}
function example(spec) {
  if (spec.kind === "category") return fishItem(FISH.find(f => f.id === "fish_crucian"));
  const id = spec.id ?? spec.ids[0];
  return intermediates[id] ? { ...intermediates[id].output, count: spec.count } : stack(id, spec.count);
}
const lines = [];
const row = (...fields) => lines.push("| " + fields.join(" | ") + " |");
lines.push("# 生产线一期 · 经济试算", "", "运行 node scripts/production-economy.mjs 重算。单位 G。取无星原料、普通商店调料，不含节日或码头加成。加工品用实际机器产出：苹果汁、苹果浆、牛骨高汤、普通奶酪和蛋黄酱、鲜鱼子熬酱。任选食材取首选，鱼用鲫鱼。基价不含星级；售价含料理自带提星。增值 = 售价 − 本批投入基价，未扣设备费用。", "");
row("料理 / 变体", "食材（另计调料）", "调料", "总投入", "倍率", "目录回售价", "新基价", "售价", "增值");
row("---","---","---:","---:","---:","---:","---:","---:","---:");
for (const r of CULINARY_RECIPES) {
  for (const v of r.variants ?? [{label:"", ingredients:r.ingredients}]) {
    const bag = v.ingredients.map(example);
    const b = cook(r.id, bag);
    const sell = price(b.dish);
    assert.ok(sell >= b.entry.sellPrice);
    row(r.name + v.label, bag.map(x => x.name + "×" + x.count).join("、"), b.seasoningCost, b.basis,
      b.percent / 100, b.entry.sellPrice, b.dish.unitPrice, sell, sell - b.basis);
  }
}
const value = id => price(stack(id));
const materialCost = materials => Object.entries(materials).reduce((n,[id,count]) => n + value(id) * count, 0);
const [gear, valve] = BLACKSMITH_AUTO_RECIPES.map(r => r.price + materialCost(r.materials));
const cooker = materialCost({iron_bar:4,copper_bar:2}) + gear * 2 + valve;
const mill = materialCost({wood:20,stone:30}) + gear;
const press = materialCost({wood:14,stone:8,copper_bar:1});
const kettle = materialCost({red_brick:20,copper_bar:5,gold_bar:3}) + valve;
const fee = computeAutomationUpkeep({collectors:[],hubLevel:1});
const wheatGarlic = value("wheat") * 2 + value("garlic");
const raw = wheatGarlic + value("milk") + value("fish_roe");
const intermediate = price(roe.output) + price(cheese.output);
const breadCost = catalogItem("garlic_baguette").buyPrice;
const oil = 4;
const flour = resolveMachineJob("stone_mill", stack("wheat", 2), 0);
assert.ok(flour.ok);
const bread = cook("garlic_baguette", [flour.job.output, stack("garlic")]).dish.unitPrice;
function toast(self) {
  const loaf = stack("garlic_baguette");
  if (self) loaf.unitPrice = bread;
  return price(cook("caviar_butter_toast", [loaf, roe.output, cheese.output]).dish);
}
lines.push("", "## 28 天：同一批原料，四种经营方式", "",
  "这是按工期推演的产能模型，不含真实存档中的抢料和停机。第1、6、11、16、21、26晨各到货一组：鲜鱼子、牛奶、小麦×2、大蒜。按已有料仓、中枢及棚舍，原料外部供给；无额外收集器。共用中枢每天 " + fee + "G，四组均扣。原料及到期品按当晨入账；不含种养成本。设备造价按材料出售机会成本加铁匠费，未扣入经营现金。", "",
  "C 磨粉1天、法棍1天、脆吐司2天，面粉基价36，法棍实际基价为 " + bread + "G。D 直接买法棍，未用小麦和大蒜当晨卖出。食用油按份摊销，采购在开工时扣。首笔指主产品到账，不计旁支。期末列实物，不提前计钱。", "");
row("路线","槽","设备投入","首笔","到账","采购","维护","经营现金","期末","每槽日增值","较B回本天数");
row("---","---:","---:","---:","---:","---:","---:","---:","---","---:","---:");
const baseCap = press + kettle;
const routes = [
  ["A 原料",0,0], ["B 初加工",4,baseCap], ["C 自制法棍",12,baseCap+mill+2*cooker], ["D 外购法棍",7,baseCap+cooker],
];
function simulate(route, days) {
  let income = 0, purchases = 0, first, lots = 0;
  for (let day = 1; day <= days; day += roe.readyDay) {
    lots++;
    const paid = (offset, amount, main = false) => {
      if (day + offset > days) return;
      income += amount;
      if (main) first ??= day + offset;
    };
    if (route === 0) { paid(0, raw, true); continue; }
    if (route !== 2) paid(0, wheatGarlic);
    if (route === 1) {
      paid(cheese.readyDay, price(cheese.output));
      paid(roe.readyDay, price(roe.output), true);
    } else {
      if (route === 2 && day + 1 <= days) purchases += oil;
      if (day + roe.readyDay <= days) purchases += oil + (route === 3 ? breadCost : 0);
      paid(roe.readyDay + 2, toast(route === 2), true);
    }
  }
  return {income, purchases, first, cash: income - purchases - days * fee, lots};
}
const stock = ["无","鱼子酱在制","鱼子酱在制、奶酪及法棍各1","鱼子酱在制、奶酪1"];
for (const [i,[label, slots, cap]] of routes.entries()) {
  const r = simulate(i,28);
  const gain = r.cash - simulate(0,28).cash;
  let payback = 0;
  if (i >= 2) {
    // 取首次覆盖且在后续批次支付周期内不再跌破的日子。
    for (let d = 1; d <= 365; d++) {
      if (simulate(i,d).cash - simulate(1,d).cash < cap - baseCap) payback = d + 1;
    }
  }
  row(label,slots,cap,r.first,r.income,r.purchases,fee*28,r.cash,stock[i],
    slots ? (gain / (slots*28)).toFixed(1) : "—", payback > 365 ? ">365" : payback || "—");
}
const purchasedGain = toast(false) - breadCost - oil - intermediate;
const ownGain = toast(true) - 2*oil - wheatGarlic - intermediate;
const margin = ownGain - purchasedGain;
const extraDays = Math.ceil((mill + cooker) / margin) * roe.readyDay;
const parallel = (price(roe.output) - value("fish_roe")) / roe.readyDay / 2;
lines.push("", "每槽日增值按相对A的28天经营现金差计算。回本按相对B的累计现金差覆盖新增设备且不再跌破，检查至365天。", "",
  "稳态每5天：D 比B多 " + purchasedGain + "G，C 比B多 " + ownGain + "G。C 相对D只多 " + margin + "G，专门增购磨坊与第二台料理机要约 " + extraDays + " 天才能摊回。若使用同一台料理机错峰烤法棍和做吐司，只需增购磨坊。", "",
  "等槽边际对照：若鲜鱼子无限，追加熬釜每槽每天增值 " + parallel + "G；D 新增料理机每槽每天 " + (purchasedGain/15).toFixed(1) + "G，C 新增整套设备每槽每天 " + (ownGain/40).toFixed(1) + "G。整线的绝对收入和占地效率不是同一指标。");
lines.push("", "## 压力测试：批次品质与调料", "",
  "下列成本按实际可卖价值（含原料星级）加外购辅料，跟上表的定价基数分开。");
const rare = fishItem([...FISH].sort((a,b) => b.price - a.price)[0]);
const expensiveOil = price(job("preserves_jar", "sunflower").output) / 10;
for (const [id, bag, extras] of [
  ["red_brick_fruit_wine", [stack("grape",2), {...intermediates.simmered_fruit_syrup.output,quality:5}], 3],
  ["caviar_butter_toast", [stack("garlic_baguette"), {...roe.output,quality:5},cheese.output], breadCost+oil],
  ["caviar_butter_toast", [stack("garlic_baguette"), roe.output,cheese.output], breadCost+expensiveOil],
  ["pan_fried_fish", [{...rare,quality:5}], 7],
]) {
  const cost = bag.reduce((n,x) => n + (x.id === "garlic_baguette" ? 0 : price(x)*x.count), extras);
  const b = cook(id,bag);
  const sell = price(b.dish);
  lines.push("", "- " + b.entry.name + "（" + bag.map(x => x.name + (x.quality ? "五星" : "")).join("、")
    + (extras > breadCost+oil ? "，自产向日葵油" : "") + "）：成本 " + cost.toFixed(1) + "，售价 " + sell
    + "，增值 " + ((sell/cost-1)*100).toFixed(1) + "%。");
}
lines.push("", "高星原料与普通辅料混用时，成品星级会被平均。保留现有手作选料和星级规则；自动线应优先用低价值合格栈，不把代表批次的增值率当成每批保底。");
assert.ok(purchasedGain / (intermediate+breadCost+oil) >= 0.8);
assert.ok(ownGain > purchasedGain);
assert.ok(simulate(3,28).cash > simulate(1,28).cash);
console.log(lines.join("\n"));
