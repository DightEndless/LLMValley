import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultAppearance } from "../character/appearance.ts";
import { resizeRoster, createTownDraft, serializeTownDraft, validateTownDraft } from "../../client/modules/ui/town-draft.ts";
import { HAIR_CHOICES, OUTFIT_CHOICES, applyTitleOutfit } from "../../client/modules/ui/title-appearance.ts";
import { applyWardrobeChange } from "../character/wardrobe-catalog.ts";
import { createTown } from "../core/new-town.ts";
import { isFarmTillable } from "../core/farm-patches.ts";
import { npcScheduleEvents } from "../core/npcs.ts";
import { rollDailyWeather } from "../core/weather.ts";
import { GameWorld } from "../core/world.ts";
import { crops, cropById, starterCrops } from "../data/game-data.ts";
import { buildFarm, buildPlots } from "../data/init-world.ts";
import { makeNpcs } from "../data/npcs.ts";
import { COTTAGES, homePosition, SHARED_BEDS } from "../data/town-life.ts";
import { DAY_START, type Bot, type Season, type World } from "../types.ts";

test("三步向导的真实序列化与四人、全部发型/穿搭工厂协议一致", () => {
  const draft = createTownDraft();
  resizeRoster(draft, 4);
  for (const hairStyle of Object.keys(HAIR_CHOICES) as (keyof typeof HAIR_CHOICES)[]) {
    for (const outfit of Object.keys(OUTFIT_CHOICES) as (keyof typeof OUTFIT_CHOICES)[]) {
      draft.residents[0]!.appearance = applyTitleOutfit(draft.residents[0]!.appearance, outfit);
      draft.residents[0]!.appearance.outfit.hairStyle = hairStyle;
      const { slot, autoStart, ...body } = serializeTownDraft(draft);
      const result = createTown(body);
      assert.ok(result.ok, `${hairStyle}/${outfit}: ${result.ok ? "" : result.error}`);
      assert.equal(result.world.bots.size, 4);
    }
  }
});

test("向导在发送前遵守人设长度及列表项上限", () => {
  const draft = createTownDraft();
  for (const [key, value] of [["background", "字".repeat(2001)], ["speechStyle", "字".repeat(501)], ["traits", "字".repeat(81)], ["likes", Array(9).fill("茶").join("、")], ["dislikes", "字".repeat(81)]] as const) {
    const changed = structuredClone(draft);
    changed.residents[0]!.persona[key] = value;
    assert.ok(validateTownDraft(changed), key);
  }
  draft.residents[0]!.persona.background = "字".repeat(2000);
  draft.residents[0]!.persona.speechStyle = "字".repeat(500);
  assert.equal(validateTownDraft(draft), null);
  const { slot, autoStart, ...body } = serializeTownDraft(draft);
  assert.equal(createTown(body).ok, true);
});

function town(input: unknown = {}): World {
  const result = createTown(input);
  assert.ok(result.ok, result.ok ? undefined : result.error);
  return result.world;
}
function reject(input: unknown): void {
  const result = createTown(input);
  assert.equal(result.ok, false);
  assert.deepEqual(Object.keys(result).sort(), ["error", "ok"], "不得暴露部分 world");
  if (!result.ok) assert.ok(result.error.length > 0);
}
function bot(world: World, id = "bot_1"): Bot {
  const found = world.bots.get(id);
  assert.ok(found);
  return found;
}
function freeze(value: unknown): void {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
}
const roster = () => ["小满", "阿澄", "林野", "冬青"].map((name) => ({ name, housing: "shared" }));

// 不启动服务、不导入配置或存档、不调用真实模型。本文件单独运行：node --test src/verify/wp08-new-town.ts。
test("缺省单居民是真实新世界，旧 bot 唤醒不残留", () => {
  const world = town();
  assert.deepEqual(world.townProfile, { name: "海湾镇", initialSeason: "spring", economy: "standard",
    initialCoins: 500, initialFields: "wild", driverMode: "fake", npcAiDialogue: false, defaultSpeed: 6 });
  assert.equal(world.bots.size, 1);
  assert.equal(bot(world).name, "小满");
  assert.equal(bot(world).wallet, 500);
  assert.equal(bot(world).allowAutonomousOutfit, true);
  assert.deepEqual(bot(world).housing, { kind: "shared", slot: 0 });
  assert.deepEqual(bot(world).position, SHARED_BEDS[0]);
  assert.equal(world.time, DAY_START);
  assert.equal(world.day, 1);
  assert.equal(bot(world).currentAction, undefined);
  assert.deepEqual(world.queue.filter((event) => event.type === "wakeup").map(({ at, bot }) => ({ at, bot })),
    [{ at: DAY_START, bot: "bot_1" }]);
  assert.equal(world.queue.filter((event) => event.type === "day_end").length, 1);
  assert.equal(world.events.filter((event) => event.type === "resident_arrived").length, 1);
  assert.equal(world.npcs.size, 18);
  assert.deepEqual(bot(world).bag, [{ id:"parsnip", name:"防风草种子", kind:"seed", count:6 }, { id:"bread", name:"面包", kind:"food", count:2 },
    {id:"pea_shoot",name:cropById("pea_shoot")!.seedName,kind:"seed",count:6}]);
  assert.deepEqual(bot(town(undefined)).persona, bot(world).persona);
  assert.equal(Object.getPrototypeOf(world), Object.prototype);
  assert.equal("residentSocial" in world, false);
  assert.equal("opts" in world, false);
});

test("四位居民按顺序分配 bot_1…4、独立床位与一次唤醒", () => {
  const world = town({ residents: roster(), initialCoins: 721 });
  assert.deepEqual([...world.bots.keys()], ["bot_1", "bot_2", "bot_3", "bot_4"]);
  for (const [index, resident] of [...world.bots.values()].entries()) {
    assert.equal(resident.name, roster()[index]!.name);
    assert.equal(resident.wallet, 721);
    assert.deepEqual(resident.housing, { kind: "shared", slot: index });
    assert.deepEqual(resident.position, SHARED_BEDS[index]);
    assert.equal(world.queue.filter((event) => event.type === "wakeup" && event.bot === resident.id).length, 1);
    assert.notEqual(resident.bag, bot(world, index === 0 ? "bot_2" : "bot_1").bag);
    assert.equal(resident.bag.find(item => item.id === "bread")?.count, 2);
  }
});

for (const initialSeason of ["spring", "summer", "autumn", "winter"] satisfies Season[]) {
  for (const [economy, coins, fields] of [["cozy", 2000, "tilled"], ["standard", 500, "wild"], ["hard", 100, "wild"]] as const) {
    test(`${initialSeason}/${economy}: 金币、合法田地、当季背包与 NPC 日程`, () => {
      const world = town({ initialSeason, economy });
      assert.equal(world.season, initialSeason);
      assert.equal(world.townProfile?.initialSeason, initialSeason);
      assert.equal(world.townProfile?.initialFields, fields);
      assert.equal(bot(world).wallet, coins);
      assert.deepEqual(world.weather, rollDailyWeather(initialSeason, 1));
      assert.deepEqual(world.npcs, makeNpcs(DAY_START, world.weather.type, 1, initialSeason));
      assert.deepEqual(world.queue.filter((event) => event.type === "npc_schedule").map(({ at, npc, slot }) => ({ at, npc, slot })),
        npcScheduleEvents(world).filter((event) => event.at > world.time && event.type === "npc_schedule")
          .sort((a, b) => a.at - b.at)
          .map((event) => { assert.equal(event.type, "npc_schedule"); return { at: event.at, npc: event.npc, slot: event.slot }; }));
      const expectedStarters = crops().filter((crop) => crop.seasons.includes(initialSeason) && crop.growDays <= 8 &&
        ["vegetable", "fruit"].includes(crop.category) && crop.seedBuyPrice > 0 && crop.seedBuyPrice <= 100)
        .sort((a, b) => a.seedBuyPrice - b.seedBuyPrice).slice(0, 5);
      const seedId = {spring:"parsnip",summer:"radish",autumn:"bok_choy",winter:"winter_turnip"}[initialSeason];
      const [seed, food] = bot(world).bag;
      const quick = {spring:"pea_shoot",summer:"water_spinach",autumn:"lettuce",winter:null}[initialSeason];
      assert.deepEqual(bot(world).bag.slice(2),quick?[{id:quick,name:cropById(quick)!.seedName,kind:"seed",count:6}]:[]);
      assert.deepEqual(seed, {id:seedId,name:cropById(seedId)!.seedName,kind:"seed",count:6});
      assert.ok(cropById(seedId)?.seasons.includes(initialSeason));
      assert.deepEqual([food?.id, food?.kind, food?.count], ["bread", "food", 2]);
      assert.deepEqual(world.farm.obstacles, buildFarm().obstacles, "不大范围清除障碍");
      if (fields === "wild") {
        assert.deepEqual(world.farm, buildFarm(), "荒地应保持原始未开垦状态");
      } else {
        assert.equal(world.farm.plots.length, 6);
        const legal = buildPlots().filter((plot) => isFarmTillable(world, plot.x, plot.y)).slice(0, 6);
        assert.equal(new Set(world.farm.plots.map((plot) => plot.id)).size, 6);
        world.farm.plots.forEach((plot, index) => {
          const original = legal[index]!;
          assert.deepEqual({ id: plot.id, x: plot.x, y: plot.y, area: plot.area },
            { id: original.id, x: original.x, y: original.y, area: original.area });
          assert.equal(plot.tilled, true);
          assert.equal(plot.wateredToday, false);
          assert.ok(isFarmTillable(world, plot.x, plot.y));
          assert.equal(world.farm.obstacles?.some((obstacle) => obstacle.x === plot.x && obstacle.y === plot.y), false);
          if (world.townProfile?.initialFields === "planted") {
            assert.deepEqual(plot.crop, { id: expectedStarters[index % expectedStarters.length]!.id,
              plantedAt: DAY_START, stage: 0, daysWatered: 0 });
            assert.ok(cropById(plot.crop!.id)?.seasons.includes(initialSeason));
          } else assert.equal(plot.crop, undefined);
        });
      }
    });
  }
}

test("经济微调保留零金币、上限和反向覆盖；驱动模式只存配置", (t) => {
  let stepped = 0;
  let network = 0;
  t.mock.method(GameWorld.prototype, "step", () => { stepped++; throw new Error("禁止推进"); });
  t.mock.method(globalThis, "fetch", () => { network++; throw new Error("禁止网络"); });
  for (const driverMode of ["fake", "live", "hybrid"]) {
    const world = town({ townName: "  雪湾  ", economy: "cozy", initialCoins: 0, initialFields: "wild",
      initialSeason: "winter", driverMode, npcAiDialogue: true, defaultSpeed: 0.25 });
    assert.equal(world.townProfile?.name, "雪湾");
    assert.equal(world.townProfile?.driverMode, driverMode);
    assert.equal(world.townProfile?.npcAiDialogue, true);
    assert.equal(world.townProfile?.defaultSpeed, 0.25);
    assert.equal(bot(world).wallet, 0);
    assert.deepEqual(world.farm.plots, []);
  }
  for (const economy of ["cozy", "standard", "hard"]) {
    const world = town({ economy, initialCoins: 100000, initialFields: "planted", defaultSpeed: 60 });
    assert.equal(bot(world).wallet, 100000);
    assert.equal(world.townProfile?.economy, economy);
    assert.equal(world.townProfile?.defaultSpeed, 60);
    assert.equal(world.farm.plots.filter((plot) => plot.crop).length, 6);
  }
  assert.equal(stepped, 0);
  assert.equal(network, 0);
});

test("两间小屋真实分配；满员、重复房号、未知小屋均原子拒绝", () => {
  assert.equal(COTTAGES.length, 2);
  const world = town({ residents: [
    { name: "甲", housing: { kind: "cottage", buildingId: COTTAGES[1]!.buildingId } },
    { name: "乙", housing: "cottage" }, { name: "丙" }, { name: "丁", housing: { kind: "shared" } },
  ] });
  assert.deepEqual(bot(world).housing, { kind: "cottage", buildingId: COTTAGES[1]!.buildingId });
  assert.deepEqual(bot(world, "bot_2").housing, { kind: "cottage", buildingId: COTTAGES[0]!.buildingId });
  for (const resident of world.bots.values()) assert.deepEqual(resident.position, homePosition(resident));
  reject({ residents: ["甲", "乙", "丙"].map((name) => ({ name, housing: "cottage" })) });
  reject({ residents: ["甲", "乙"].map((name) => ({ name, housing: { kind: "cottage", buildingId: COTTAGES[0]!.buildingId } })) });
  reject({ residents: [{ housing: { kind: "cottage", buildingId: "missing" } }] });
  reject({ residents: [{ housing: { kind: "shared", buildingId: COTTAGES[0]!.buildingId } }] });
});

test("完整 persona、外观与自主换装逐人保留，不别名引用输入", () => {
  const appearance = { ...defaultAppearance(), gender: "male", skin: "#aabbcc",
    outfit: { hairStyle: "short", hairColor: "#112233", top: "overalls", topColor: "#224466", headwear: ["straw_hat"] },
    features: { eyeStyle: "sharp", eyeColor: "#334455", mouthStyle: "line", blush: false },
    extension: { values: ["future-compatible"] } };
  const persona = { background: "北方来的手艺人", traits: ["耐心", "独立"], speechStyle: "简短但温和", likes: ["萝卜"], dislikes: ["吵闹"] };
  const input = { residents: [{ name: " 阿澄 ", persona, appearance, allowAutonomousOutfit: false },
    { name: "林野", outfitPreset: "fox_m", allowAutonomousOutfit: true }] };
  const before = structuredClone(input);
  freeze(input);
  const world = town(input);
  assert.deepEqual(input, before);
  assert.deepEqual(bot(world).persona, { ...persona, name: "阿澄", gender: "male", userBond: "远方的朋友" });
  assert.deepEqual(bot(world).appearance, appearance);
  assert.equal(bot(world).allowAutonomousOutfit, false);
  const changed = applyWardrobeChange(defaultAppearance(), { preset: "fox_m" });
  assert.ok(changed.ok);
  assert.deepEqual(bot(world, "bot_2").appearance, changed.next);
  assert.equal(bot(world, "bot_2").allowAutonomousOutfit, true);
  assert.notEqual(bot(world).appearance, appearance);
  assert.notEqual(bot(world).appearance.outfit, appearance.outfit);
  bot(world).persona.likes.push("新喜好");
  assert.deepEqual(input, before);
  reject({ residents: [{ appearance, outfitPreset: "fox_m" }] });
  reject({ residents: [{ appearance, outfitPreset: "unknown" }] });
  reject({ residents: [{ outfitPreset: "unknown" }] });
});

test("WP07 四人关系网保留非对称印象、恋爱许可、共同事实及初始好感", () => {
  const world = town({ residents: [
    { name: "甲" },
    { name: "乙", relationships: [{ withId: "bot_1", label: "friend", impression: "甲很可靠", peerImpression: "乙需要空间", sharedHistory: "一起修船" }] },
    { name: "丙", relationships: [{ withId: "bot_1", label: "business_partner" },
      { withId: "bot_2", label: "lover", allowRomance: true, impression: "乙很体贴", peerImpression: "丙很勇敢" }] },
    { name: "丁", relationships: [{ withId: "bot_1", label: "custom", customLabel: "师徒" },
      { withId: "bot_2", label: "family" }, { withId: "bot_3", label: "rival" }] },
  ] });
  assert.equal(bot(world).residentRelationships?.bot_2?.impression, "乙需要空间");
  assert.equal(bot(world, "bot_2").residentRelationships?.bot_1?.impression, "甲很可靠");
  assert.equal(bot(world).relationships.get("bot_2"), 35);
  assert.equal(bot(world).residentRelationships?.bot_2?.allowRomance, false);
  assert.equal(bot(world, "bot_2").relationships.get("bot_3"), 70);
  assert.equal(bot(world, "bot_3").residentRelationships?.bot_2?.allowRomance, true);
  assert.equal(bot(world, "bot_2").residentRelationships?.bot_3?.impression, "丙很勇敢");
  assert.equal(bot(world).residentRelationships?.bot_4?.customLabel, "师徒");
  assert.equal(world.townLife.relationshipFacts?.length, 6);
  assert.equal(new Set(world.townLife.relationshipFacts?.map((fact) => fact.id)).size, 6);
  assert.deepEqual(world.townLife.relationshipFacts?.[0]?.participants, ["bot_2", "bot_1"]);
  for (const resident of world.bots.values()) {
    assert.equal(resident.relationships.size, 3);
    assert.equal(Object.keys(resident.residentRelationships ?? {}).length, 3);
  }
});

test("无效关系/重复 ID 不返回半建档；失败不改变任何传入对象或先前世界", () => {
  const previous = town();
  const previousCopy = structuredClone(previous);
  const invalidRelationships = [
    [{ withId: "bot_2", label: "friend" }], // 自己
    [{ withId: "bot_3", label: "friend" }], // 后面的居民
    [{ withId: "npc_01", label: "friend" }],
    [{ withId: "bot_1", label: "lover" }],
    [{ withId: "bot_1", label: "custom" }],
    [{ withId: "bot_1", label: "constructor" }],
    [{ withId: "bot_1", label: "friend", allowRomance: "yes" }],
    [{ withId: "bot_1", label: "friend", impression: "字".repeat(501) }],
    [{ withId: "bot_1", label: "friend" }, { withId: "bot_1", label: "family" }],
  ];
  for (const relationships of invalidRelationships) {
    const input = { residents: [{ name: "甲", appearance: defaultAppearance() },
      { name: "乙", relationships }, { name: "丙" }] };
    const before = structuredClone(input);
    freeze(input);
    reject(input);
    assert.deepEqual(input, before);
  }
  reject({ residents: [{ name: "甲", relationships: [{ withId: "bot_1", label: "friend" }] }] });
  reject({ residents: [{ name: "甲", id: "bot_1" }, { name: "乙", id: "bot_1" }] });
  reject({ residents: [{ name: "甲" }, { name: " 甲 " }] });
  assert.deepEqual(previous, previousCopy);
});

const invalidFields: Array<[string, unknown[]]> = [
  ["townName", ["", " ", "字".repeat(33), 1]], ["initialSeason", ["春", "fall", "toString", 0]],
  ["economy", ["rich", "__proto__", "constructor", false]],
  ["initialCoins", [-1, 100001, 0.1, "500", NaN, Infinity]],
  ["initialFields", ["farm", 1]], ["driverMode", ["real", "toString", 1]],
  ["npcAiDialogue", [0, "false"]], ["defaultSpeed", [0, 0.24, 60.1, "6", NaN, Infinity]],
  ["residents", [[], "小满", {}, new Array(2), roster().concat([{ name: "第五位", housing: "shared" }])]],
];
for (const [field, values] of invalidFields) {
  test(`显式非法 ${field} 不回退默认`, () => {
    for (const value of [...values, null, undefined]) reject({ [field]: value });
  });
}

test("居民错误字段、错类型、外观回退、persona/住房/关系多余键均拒绝", () => {
  for (const resident of [null, [], "小满", { name: "" }, { name: 5 }, { name: undefined },
    { allowAutonomousOutfit: "false" }, { housing: false }, { housing: [] }, { housing: { kind: "shared", slot: 0 } },
    { persona: [] }, { persona: { background: 12 } }, { persona: { traits: "温柔" } },
    { persona: { traits: [1] } }, { persona: { likes: Array(9).fill("喜好") } },
    { persona: { speechStyle: "字".repeat(501) } }, { persona: { gender: "male" } },
    { appearance: { body: "missing" } }, { appearance: { proportion: "invalid" } },
    { appearance: { voxelStyle: "invalid" } }, { appearance: { skin: "red" } },
    { appearance: { worldHeight: "1.85" } }, { appearance: { stretch: { height: 3 } } },
    { appearance: { outfit: [] } }, { appearance: { features: [] } },
    { outfitPreset: 1 }, { relationships: {} }, { relationships: [{ withId: "bot_1", label: "friend", extra: 1 }] },
    { name: "甲", wallet: 1000 }, { housing: null }, { appearance: undefined },
  ]) reject({ residents: [resident] });
  reject({ townProfile: { name: "错误协议" } });
  for (const value of [null, 0, false, "", []]) reject(value);
  assert.equal(town({ townName: "字".repeat(32) }).townProfile?.name.length, 32);
});

test("原型键、继承值、访问器、函数、符号和循环输入被安全拒绝", () => {
  for (const key of ["__proto__", "constructor", "prototype"]) {
    reject(JSON.parse(`{"${key}":{}}`));
    reject({ residents: [{ persona: JSON.parse(`{"${key}":{}}`) }] });
    reject({ residents: [{ appearance: { outfit: JSON.parse(`{"${key}":{}}`) } }] });
  }
  reject(Object.create({ economy: "cozy" }));
  reject({ residents: [Object.create({ name: "继承" })] });
  let accessed = false;
  reject({ get townName() { accessed = true; return "不可执行"; } });
  assert.equal(accessed, false);
  reject({ townName: () => "函数" });
  reject({ [Symbol("extra")]: 1 });
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  reject(cycle);
  assert.equal(cycle.self, cycle);
  assert.equal(Object.hasOwn(Object.prototype, "polluted"), false);
});

test("重复创建确定性一致且互相隔离，不改变共享目录", (t) => {
  t.mock.method(Date, "now", () => 1800000000000);
  t.mock.method(Math, "random", () => 0.42);
  const catalog = structuredClone(crops());
  const input = { economy: "cozy", initialFields:"planted", initialSeason: "winter", residents: roster() };
  const first = town(input);
  const second = town(input);
  assert.deepEqual(first, second);
  bot(first).bag[0]!.count = 99;
  first.farm.plots[0]!.crop!.stage = 4;
  first.npcs.values().next().value!.friendship.bot_1 = 99;
  assert.equal(bot(second).bag[0]!.count, 6);
  assert.equal(second.farm.plots[0]!.crop!.stage, 0);
  assert.deepEqual(crops(), catalog);
  assert.deepEqual(town(input), second);
});

test("建镇自选衣柜：叠戴、随身物、泳衣与染色在入镇后保留",()=>{
  const draft=createTownDraft();
  const outfit=draft.residents[0]!.appearance.outfit;
  Object.assign(outfit,{
    top:"denim_jacket",topColor:"#527a87",bottom:"sport_shorts",bottomColor:"#333352",shoes:"slippers",
    innerwear:"sport_set",innerColor:"#599482",headwear:["cat_ears","star_clip"],faceAcc:["glasses"],
    neckAcc:["scarf"],backAcc:["backpack","wings"],waistAcc:["pouch"],tailAcc:"cat_tail",
    wristAcc:"jade_bangle",handAcc:"milk_tea",
  });
  const {slot,autoStart,...body}=serializeTownDraft(draft);
  const result=createTown(body);
  assert.ok(result.ok,result.ok?"":result.error);
  const saved=bot(result.world).appearance.outfit as Record<string,unknown>;
  for(const [key,value] of Object.entries(outfit))assert.deepEqual(saved[key],value,key);
});
