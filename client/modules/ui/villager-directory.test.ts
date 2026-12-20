import assert from "node:assert/strict";
import { test } from "node:test";
import {
  collectSeenFormB,
  hasMetVillager,
  partitionAndSortVillagers,
  renderVillagerDirectoryHtml,
  type VillagerDirectoryNpc,
  type VillagerDirectoryRelation,
  type VillagerDossierProfile,
} from "./villager-directory.ts";

const sampleNpcs: VillagerDirectoryNpc[] = [
  { id: "npc_01", name: "金斯利", role: "杂货面包房老板", map: "town", x: 10, y: 12, activity: "算账" },
  { id: "npc_03", name: "托比", role: "杂货面包房家的孩子", map: "shop_general_2f", x: 4, y: 6, activity: "帮妈妈擦凳子" },
  { id: "npc_04", name: "克莱儿", role: "花圃温室与花店主人", map: "library", x: 5, y: 7, activity: "翻看植物图鉴" },
  { id: "npc_07", name: "薇拉", role: "石砖图书馆管理员", map: "shop_florist", x: 3, y: 8, activity: "喝花草茶" },
];

const sampleRelations = new Map<string, VillagerDirectoryRelation>([
  ["npc_03", { id: "npc_03", familiarity: 1, affinity: 11 }],
  ["npc_04", { id: "npc_04", familiarity: 1, affinity: 2 }],
  ["npc_07", { id: "npc_07", familiarity: 1, affinity: 65 }],
]);

test("met villagers are placed before unmet villagers and support affinity sorting", () => {
  const defaultOrder = partitionAndSortVillagers(sampleNpcs, sampleRelations, "all", "default");
  assert.deepEqual(defaultOrder.met.map((n) => n.id), ["npc_03", "npc_04", "npc_07"]);
  assert.deepEqual(defaultOrder.unmet.map((n) => n.id), ["npc_01"]);
  assert.equal(defaultOrder.metTotal, 3);
  assert.equal(defaultOrder.unmetTotal, 1);

  const byAffinity = partitionAndSortVillagers(sampleNpcs, sampleRelations, "all", "affinity");
  assert.deepEqual(byAffinity.met.map((n) => n.id), ["npc_07", "npc_03", "npc_04"]);
  assert.deepEqual(byAffinity.unmet.map((n) => n.id), ["npc_01"]);

  const metOnly = partitionAndSortVillagers(sampleNpcs, sampleRelations, "met", "default");
  assert.equal(metOnly.met.length, 3);
  assert.equal(metOnly.unmet.length, 0);

  const unmetOnly = partitionAndSortVillagers(sampleNpcs, sampleRelations, "unmet", "default");
  assert.equal(unmetOnly.met.length, 0);
  assert.equal(unmetOnly.unmet.length, 1);
});

test("directory HTML separates met portrait wall and unmet silhouette section", () => {
  const html = renderVillagerDirectoryHtml({
    npcs: sampleNpcs,
    relations: sampleRelations,
    rosterCache: new Map(),
    seenFormB: new Set(),
    selectedNpcId: null,
    selectedForm: "A",
    filter: "all",
    sort: "default",
    resolveLocationLabel: (npc) => npc.map,
  });

  const metIdx = html.indexOf("data-hb-npc-open=\"npc_03\"");
  const dividerIdx = html.indexOf("尚未相遇的镇民");
  const unmetIdx = html.indexOf("vd-silhouette-img");
  assert.ok(metIdx > 0, "met card should render");
  assert.match(html, /class="vd-half" src="\/assets\/npcs\/portraits\/npc_03\.webp"/);
  assert.doesNotMatch(html, /portraits\/npc_01|portraits\/npc_04_b/);
  assert.ok(dividerIdx > metIdx, "unmet divider should appear after met cards");
  assert.ok(unmetIdx > dividerIdx, "unmet silhouette should appear after divider");
  assert.match(html, /全部 \(4\)/);
  assert.match(html, /已结识 \(3\)/);
  assert.match(html, /未相遇 \(1\)/);
  assert.doesNotMatch(html, /金斯利/);
});

test("dossier view respects seen Form B spoiler guard and renders unlocked/locked stages", () => {
  const seen = new Set<string>();
  collectSeenFormB(
    [{ ...sampleNpcs[2], appearance: { outfit: { top: "npc_claire_exoskeleton" } } }],
    seen,
  );
  assert.equal(seen.has("npc_04"), true);
  assert.equal(hasMetVillager("npc_04", sampleRelations), true);

  const rosterCache = new Map<string, VillagerDossierProfile>([
    [
      "npc_04",
      {
        id: "npc_04",
        name: "克莱儿",
        birthday: { season: "spring", day: 18 },
        dossierStages: [
          { minAffinity: 0, title: "花店初印象", body: "温柔细腻的花店主人。" },
          { minAffinity: 20, title: "温室日常", body: "尚未解锁的段落。" },
        ],
      },
    ],
  ]);

  const html = renderVillagerDirectoryHtml({
    npcs: sampleNpcs,
    relations: sampleRelations,
    rosterCache,
    seenFormB: seen,
    selectedNpcId: "npc_04",
    selectedForm: "B",
    filter: "all",
    sort: "default",
    resolveLocationLabel: () => "图书馆（室内）",
  });

  assert.match(html, /\/assets\/npcs\/portraits\/npc_04_b\.webp/);
  assert.match(html, /data-hb-npc-form="A">常服/);
  assert.match(html, /data-hb-npc-form="B">工作服/);
  assert.match(html, /春 · 第 18 天/);
  assert.match(html, /花店初印象/);
  assert.match(html, /温柔细腻的花店主人/);
  assert.match(html, /好感 2 \/ 20 解锁/);
  assert.doesNotMatch(html, /尚未解锁的段落/);
});

test("selecting an unmet villager falls back to directory grid", () => {
  const html = renderVillagerDirectoryHtml({
    npcs: sampleNpcs,
    relations: sampleRelations,
    rosterCache: new Map(),
    seenFormB: new Set(),
    selectedNpcId: "npc_01",
    selectedForm: "A",
    filter: "all",
    sort: "default",
    resolveLocationLabel: (npc) => npc.map,
  });

  assert.match(html, /海湾镇镇民名录/);
  assert.doesNotMatch(html, /返回镇民名录/);
});
