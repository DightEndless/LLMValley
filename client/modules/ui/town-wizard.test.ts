import {wardrobeItems,layered,single,toggleAccessory,accessoryChoices} from "./wardrobe-controls.ts";
import {TOP_ITEMS,BOTTOM_ITEMS,HAIR_ITEMS,SHOES_ITEMS} from "../character/wardrobe-items.ts";
import {normalizeSlotList} from "../character/skeleton.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyPersonaTemplate, createTownDraft, ECONOMY_DEFAULTS, removeResident, resizeRoster, serializeTownDraft, setEconomy, transitionStep, validateTownDraft } from "./town-draft.ts";
import { applyTitleOutfit, BOTTOM_CHOICES, HAIR_CHOICES, OUTFIT_CHOICES, SHOES_CHOICES, TOP_CHOICES } from "./title-appearance.ts";
import { RELATIONSHIP_LABELS } from "./relationship-setup.ts";

test("single-resident default is a complete fake world payload without UI-only state", () => {
  const d = createTownDraft("first-town");
  const payload = serializeTownDraft(d);
  assert.deepEqual(Object.keys(payload).sort(), ["slot", "autoStart", "townName", "initialSeason", "economy", "initialCoins", "initialFields", "driverMode", "npcAiDialogue", "defaultSpeed", "residents"].sort());
  assert.equal(payload.slot, "first-town"); assert.equal(payload.autoStart, true);
  assert.equal(payload.driverMode, "fake"); assert.equal(payload.npcAiDialogue, false);
  assert.equal(payload.residents.length, 1);
  assert.equal(payload.residents[0].allowAutonomousOutfit, true);
  assert.equal(payload.residents[0].appearance.__version, 1);
  assert.ok(payload.residents[0].persona.traits.length > 1);
  assert.equal("key" in payload.residents[0], false);
  assert.equal("relationships" in payload.residents[0], false);
  assert.equal("outfitPreset" in payload.residents[0], false, "custom appearances must not be overridden by a backend preset");
});
test("economy presets match approved exact defaults and permit subsequent micro-tuning", () => {
  const d = createTownDraft();
  for (const key of ["cozy", "standard", "hard"] as const) {
    setEconomy(d, key);
    assert.equal(d.initialCoins, ECONOMY_DEFAULTS[key].initialCoins);
    assert.equal(d.initialFields, ECONOMY_DEFAULTS[key].initialFields);
  }
  d.initialCoins = 999; d.initialFields = "planted";
  assert.equal(serializeTownDraft(d).initialCoins, 999);
});
test("forward/back transitions preserve complete draft, including consent and both impressions", () => {
  const d = createTownDraft(); resizeRoster(d, 2);
  d.residents[0].allowAutonomousOutfit = false;
  d.residents[1].housing = "cottage";
  Object.assign(d.pairs[0], { enabled: true, label: "friend", impression: "她很耐心", peerImpression: "他很好奇", sharedHistory: "同乘一班车" });
  const before = serializeTownDraft(d);
  for (const direction of [1, 1, -1, -1, -1, 1, 1, 1] as const) assert.equal(transitionStep(d, direction), null);
  assert.equal(d.step, 3);
  assert.deepEqual(serializeTownDraft(d), before);
});
test("invalid world rules block forward transitions but never block back navigation", () => {
  const d = createTownDraft(); d.initialCoins = NaN;
  assert.match(transitionStep(d, 1)!, /金币/); assert.equal(d.step, 1);
  d.step = 2; assert.equal(transitionStep(d, -1), null); assert.equal(d.step, 1);
  for (const [key, value] of [["initialCoins", -1], ["initialCoins", 100001], ["initialCoins", 0.5], ["defaultSpeed", 0.24], ["defaultSpeed", 61], ["defaultSpeed", Infinity]] as const) {
    const next = createTownDraft(); next[key] = value; assert.ok(validateTownDraft(next));
  }
  for (const speed of [0.25, 60]) { const next = createTownDraft(); next.defaultSpeed = speed; assert.equal(validateTownDraft(next), null); }
  assert.equal(validateTownDraft(createTownDraft("海湾测试-恢复-1"), 1), null);
  for (const slot of ["", "../town", "x/y", "x".repeat(33), "CON", "lpt9"]) { const next = createTownDraft(slot); assert.match(validateTownDraft(next)!, /标识/); }
});
test("all six pairs attach only to later roster residents and keep both directions", () => {
  const d = createTownDraft(); resizeRoster(d, 4);
  assert.equal(d.pairs.length, 6);
  d.pairs.forEach((p, index) => Object.assign(p, { enabled: true, label: "neighbor", impression: `正向${index}`, peerImpression: `反向${index}` }));
  const payload = serializeTownDraft(d);
  assert.deepEqual(payload.residents.map((r) => r.relationships?.length ?? 0), [0, 1, 2, 3]);
  payload.residents.forEach((resident, index) => resident.relationships?.forEach((rel) => {
    assert.ok(Number(rel.withId.slice(4)) <= index);
    assert.match(rel.impression!, /正向/); assert.match(rel.peerImpression!, /反向/);
  }));
});
test("removing a middle resident reindexes surviving relationship IDs, never reassigns identity", () => {
  const d = createTownDraft(); resizeRoster(d, 4);
  const first = d.residents[0].key, removed = d.residents[1].key, third = d.residents[2].key, fourth = d.residents[3].key;
  Object.assign(d.pairs.find((p) => p.earlier === third && p.later === fourth)!, { enabled: true, label: "family", impression: "我们是家人", peerImpression: "一直相互照顾" });
  removeResident(d, removed);
  assert.deepEqual(d.residents.map((r) => r.key), [first, third, fourth]);
  assert.ok(d.pairs.every((p) => p.earlier !== removed && p.later !== removed));
  assert.deepEqual(serializeTownDraft(d).residents[2].relationships?.[0], { withId: "bot_2", label: "family", allowRomance: false, impression: "我们是家人", peerImpression: "一直相互照顾" });
  resizeRoster(d, 4); assert.ok(d.residents[3].key > fourth);
});
test("shrinking then expanding does not resurrect removed relationships or permissions", () => {
  const d = createTownDraft(); resizeRoster(d, 4);
  d.residents[3].allowAutonomousOutfit = false;
  d.pairs.forEach((p) => { p.enabled = true; });
  resizeRoster(d, 1); assert.equal(d.pairs.length, 0);
  resizeRoster(d, 4); assert.ok(d.pairs.every((p) => !p.enabled));
  assert.equal(d.residents[3].allowAutonomousOutfit, true);
});
test("eight labels are retained; romance and custom labels require explicit valid input", () => {
  assert.equal(Object.keys(RELATIONSHIP_LABELS).length, 8);
  for (const label of Object.keys(RELATIONSHIP_LABELS) as (keyof typeof RELATIONSHIP_LABELS)[]) {
    const d = createTownDraft(); resizeRoster(d, 2);
    Object.assign(d.pairs[0], { enabled: true, label, customLabel: "一起种田", allowRomance: label === "lover" });
    assert.equal(serializeTownDraft(d).residents[1].relationships?.[0].label, label);
  }
  const d = createTownDraft(); resizeRoster(d, 2);
  Object.assign(d.pairs[0], { enabled: true, label: "lover" }); assert.match(validateTownDraft(d)!, /显式允许恋爱/);
  d.pairs[0].label = "custom"; assert.match(validateTownDraft(d)!, /自定义/);
  d.pairs[0].customLabel = "同窗"; d.pairs[0].peerImpression = "x".repeat(501); assert.match(validateTownDraft(d)!, /500/);
  d.pairs[0].enabled = false; assert.equal(validateTownDraft(d), null);
});
test("orphan, backward and duplicate relationship references are rejected", () => {
  const orphan = createTownDraft(); resizeRoster(orphan, 2); orphan.pairs[0].earlier = 999;
  assert.match(validateTownDraft(orphan)!, /两位不同居民/);
  const reversed = createTownDraft(); resizeRoster(reversed, 2);
  [reversed.pairs[0].earlier, reversed.pairs[0].later] = [reversed.pairs[0].later, reversed.pairs[0].earlier];
  assert.match(validateTownDraft(reversed)!, /后者指向前者/);
  const duplicate = createTownDraft(); resizeRoster(duplicate, 2); duplicate.pairs.push({ ...duplicate.pairs[0] });
  assert.match(validateTownDraft(duplicate)!, /重复/);
});
test("persona and roster templates retain existing outfit consent, housing and custom appearance", () => {
  const d = createTownDraft(); const r = d.residents[0];
  r.allowAutonomousOutfit = false; r.housing = "cottage"; r.appearance.skin = "#123456";
  const before = structuredClone(r.appearance);
  const changed = applyPersonaTemplate(r, "curious_bright");
  assert.equal(changed.allowAutonomousOutfit, false); assert.equal(changed.housing, "cottage"); assert.deepEqual(changed.appearance, before);
  resizeRoster(d, 4);
  assert.equal(d.residents.length, 4); assert.equal(d.residents[0].allowAutonomousOutfit, false);
  assert.deepEqual(d.residents[0].appearance, before); assert.equal(validateTownDraft(d), null);
  d.residents[0].appearance = applyTitleOutfit(d.residents[0].appearance, "noble_f");
  assert.equal(d.residents[0].allowAutonomousOutfit, false); assert.equal(d.residents[0].appearance.skin, "#123456");
});
test("serialization is detached and preserves complete world/persona values", () => {
  const d = createTownDraft(); Object.assign(d, { initialSeason: "winter", economy: "hard", initialCoins: 0, initialFields: "wild", driverMode: "hybrid", npcAiDialogue: true, defaultSpeed: 60 });
  d.residents[0].persona.likes = " 书籍，花草、茶\n夕阳 ";
  const first = serializeTownDraft(d);
  assert.deepEqual(first.residents[0].persona.likes, ["书籍", "花草", "茶", "夕阳"]);
  assert.equal(first.driverMode, "hybrid"); assert.equal(first.defaultSpeed, 60); assert.equal(first.initialSeason, "winter");
  first.residents[0].appearance.outfit.topColor = "#ffffff";
  assert.notEqual(d.residents[0].appearance.outfit.topColor, "#ffffff");
});

test("town creation and the workshop expose the complete shared wardrobe", () => {
  const html=readFileSync(new URL("../../index.html",import.meta.url),"utf8");
  const slots=[...html.matchAll(/data-wardrobe-slot="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(slots,Object.keys(wardrobeItems));
  for(const [slot,items] of Object.entries(wardrobeItems)){
    const ids=items.map(item=>item.id);
    assert.equal(new Set(ids).size,ids.length,slot);
    assert.ok(ids.includes("none"),slot);
  }
  for(const [items,options] of [[HAIR_ITEMS,HAIR_CHOICES],[TOP_ITEMS,TOP_CHOICES],[BOTTOM_ITEMS,BOTTOM_CHOICES],[SHOES_ITEMS,SHOES_CHOICES]] as const){
    assert.deepEqual(Object.keys(options),items.map(item=>item.id));
  }
  for (const preset of Object.keys(OUTFIT_CHOICES) as (keyof typeof OUTFIT_CHOICES)[]) {
    const o=applyTitleOutfit(createTownDraft().residents[0].appearance,preset).outfit;
    for(const [slot,key] of [["hair","hairStyle"],["top","top"],["bottom","bottom"],["shoes","shoes"],["inner","innerwear"]] as const)
      assert.ok(wardrobeItems[slot].some(item=>item.id===o[key]),preset+"/"+slot);
    for(const [key] of [...layered,...single]){
      const ids=normalizeSlotList(o[key]);
      for(const id of ids)assert.ok(Object.hasOwn(accessoryChoices(key),id),preset+"/"+key+"/"+id);
    }
  }
});
test("layered accessories toggle a single piece and clear only the selected slot",()=>{
  assert.deepEqual(toggleAccessory("backpack","wings"),["backpack","wings"]);
  assert.deepEqual(toggleAccessory(["backpack","wings"],"backpack"),["wings"]);
  assert.deepEqual(toggleAccessory(["backpack","wings"],"none"),[]);
  assert.deepEqual(toggleAccessory("none","wings"),["wings"]);
});
