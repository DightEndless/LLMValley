import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as THREE from "../vendor/three.module.min.js";
import { AtmosphereSystem } from "../engine/lighting.ts";
import { VoxelBuilder } from "../engine/voxel-builder.ts";
import { defaultAppearance, normalizeSlotList, type Appearance } from "../modules/character/skeleton.ts";
import { normalizeAppearance } from "../modules/character/voxel-system.ts";
import { createVoxelOrcaRig, createVoxelCrabRig } from "../modules/character/voxel-mascots.ts";
import { isInteriorMapId } from "../modules/interior/scene.ts";
import {
  collectSeenFormB,
  ensureVillagerDirectoryAssets,
  hasMetVillager,
  renderVillagerDirectoryHtml,
} from "../modules/ui/villager-directory.ts";
import { buildTownBuildingBlock } from "../modules/town/blocks.ts";
import { interiorDoorwayCells, interiorVisualBlockedCells } from "./interior-geometry.ts";

// Extract entry-point functions to avoid bootstrapping WebGL in Node.
const sources = new Map<string, ts.SourceFile>();
function snippet(file: string, name: string): string {
  const url = new URL(file, import.meta.url);
  let source = sources.get(url.href);
  if (!source) {
    source = ts.createSourceFile(url.pathname, readFileSync(url, "utf8"), ts.ScriptTarget.Latest, true);
    sources.set(url.href, source);
  }
  let text: string | undefined;
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) text = node.getText(source);
    else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) text = `const ${node.getText(source)};`;
    else if (ts.isMethodDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) text = `function ${node.getText(source)}`;
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(text, `Missing ${name} in ${url.pathname}`);
  return text;
}
function execute(code: string, bindings: Record<string, unknown> = {}): unknown {
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  return runInNewContext(outputText, { exports: {}, ...bindings }, { timeout: 2000 });
}
const handbook = `${snippet("../main.ts", "escapeHtml")}\n${snippet("../main.ts", "renderHandbookContent")}`;
function handbookBindings(tab: string, state: object) {
  return {
    elHandbookBody: { innerHTML: "" }, handbookPointerDown: false,
    elHandbookModal: { classList: { contains: () => true }, querySelector: () => null },
    latestState: state, activeHandbookTab: tab, getActiveBot: () => undefined,
  };
}

test("farm handbook counts ready jobs, not idle or future machine output", () => {
  const output = { id: "jam", name: "果酱", count: 1 };
  const bindings = handbookBindings("farm", { day: 4, machines: [
    { id: "idle" },
    { id: "future", job: { output, readyDay: 5 } },
    { id: "today", job: { output, readyDay: 4 } },
    { id: "overdue", job: { output, readyDay: 3 } },
  ] });
  execute(`${handbook}\nrenderHandbookContent();`, bindings);
  assert.match(bindings.elHandbookBody.innerHTML, /共 4 台 · 待收取 2 台/);
});

test("livestock handbook consumes the canonical readyProduce field", () => {
  const bindings = handbookBindings("farm", { day: 4, livestock: {
    coopLevel: 1, barnLevel: 0,
    animals: [{ name: "小鸡", adult: true, health: 100, readyProduce: "鸡蛋×2" }],
  } });
  execute(`${handbook}\nrenderHandbookContent();`, bindings);
  assert.match(bindings.elHandbookBody.innerHTML, /成年 · 待收 鸡蛋×2/);
});

test("NPC dossier refreshes when its asynchronous roster arrives on the npcs tab", async () => {
  const bindings = {
    ...handbookBindings("npcs", { npcs: [{ id: "npc_01", name: "镇民", role: "店主", map: "town" }] }),
    getActiveBot: () => ({ relationships: [{ id: "npc_01", familiarity: 1, affinity: 20 }] }),
    selectedHandbookNpcId: "npc_01", selectedHandbookNpcForm: "A",
    villagerDirectoryFilter: "all", villagerDirectorySort: "default",
    seenNpcFormB: new Set<string>(), npcRosterCache: new Map<string, unknown>(), npcRosterLoading: false,
    lastHandbookVillagersHtml: "", VIEW_LABELS: { town: "城镇" }, isInteriorMapId,
    collectSeenFormB, ensureVillagerDirectoryAssets, hasMetVillager, renderVillagerDirectoryHtml,
    elHandbookModal: { classList: { contains: () => true }, querySelector: () => null },
    apiFetch: async () => ({ ok: true, json: async () => ({ npcs: [{
      id: "npc_01", dossierStages: [{ minAffinity: 0, title: "已载入档案", body: "真实镇民故事" }],
    }] }) }),
  };
  execute(`${handbook}\nrenderHandbookContent();`, bindings);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.match(bindings.elHandbookBody.innerHTML, /已载入档案/);
  assert.match(bindings.elHandbookBody.innerHTML, /真实镇民故事/);
});

test("handbook moves focus before hiding and restores keyboard entry", () => {
  const events: string[] = [];
  const bindings = {
    document: { activeElement: {} },
    elHandbookModal: {
      contains: () => true,
      classList: { toggle: (_name: string, open: boolean) => events.push(`open:${open}`) },
      setAttribute: (_name: string, value: string) => events.push(`hidden:${value}`),
    },
    elBtnHandbook: { focus: () => events.push("trigger-focus") },
    elHandbookClose: { focus: () => events.push("close-focus") },
    journal: { page: () => {} }, elHandbookBody: {},
    lastHandbookVillagersHtml: "", renderHandbookContent: () => events.push("render"),
  };
  execute(`${snippet("../main.ts", "setHandbookOpen")}\nsetHandbookOpen(true); setHandbookOpen(false);`, bindings);
  assert.deepEqual(events, ["open:true", "hidden:false", "render", "close-focus", "trigger-focus", "open:false", "hidden:true"]);
});

test("map navigation restores focus before hiding without stealing outside focus", () => {
  for (const focusedInside of [true, false]) {
    const events: string[] = [];
    execute(`${snippet("../main.ts", "setMapPopoverOpen")}\nsetMapPopoverOpen(false);`, {
      document: { activeElement: {} },
      elMapPopover: {
        contains: () => focusedInside,
        classList: { toggle: () => {} },
        setAttribute: () => events.push("hide"),
      },
      elBtnMapSwitcher: { focus: () => events.push("focus"), classList: { toggle: () => {} } },
    });
    assert.deepEqual(events, focusedInside ? ["focus", "hide"] : ["hide"]);
  }
});

test("character studio stacks above the navigation HUD and below modal dialogs", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const studio = Number(css.match(/\.char-drawer\s*\{[^}]*z-index:\s*(\d+)/)?.[1]);
  const navigation = Number(css.match(/\.hud-top-right\s*\{[^}]*z-index:\s*(\d+)/)?.[1]);
  const modal = Number(css.match(/\.modal-backdrop\s*\{[^}]*z-index:\s*(\d+)/)?.[1]);
  assert.ok(studio > navigation);
  assert.ok(studio < modal);
});

test("legacy bag items without optional id/kind do not crash the detail panel", () => {
  const elBotDetailBody = { innerHTML: "" };
  execute(`${snippet("../main.ts", "escapeHtml")}\n${snippet("../main.ts", "renderBotDetailModalContent")}\nrenderBotDetailModalContent();`, {
    elBotDetailBody, elBotDetailTitle: null, activeBotDetailTab: "bag", latestState: {},
    getActiveBot: () => ({ bag: [{ name: "旧物品", count: 1 }] }), renderItemIconHtml: () => "",
  });
  assert.match(elBotDetailBody.innerHTML, /data-bd-item-id=""/);
  assert.match(elBotDetailBody.innerHTML, /data-bd-item-kind="item"/);
  assert.match(elBotDetailBody.innerHTML, /旧物品/);
});

test("north annex switches without requesting a non-existent blueprint", () => {
  const requested: string[] = [], shown: string[] = [], toasts: string[] = [];
  execute(`${snippet("../main.ts", "VIEW_LABELS")}\n${snippet("../main.ts", "switchViewMode")}\nswitchViewMode("north_annex");`, {
    setFollow: () => {}, pinnedViewByUser: false, isInteriorMapId, mapApplied: {}, isSquareBusy: () => false,
    loadMapBlueprint: (map: string) => requested.push(map),
    renderer: { getViewMode: () => "farm", setViewMode: (map: string) => shown.push(map) }, scheduleScene3dCache: () => {},
    latestState: null, soundscape: { updateScene: () => {} }, triggerViewTransition: () => {},
    document: { body: { classList: { contains: () => false } }, querySelectorAll: () => [] }, setMapPopoverOpen: () => {}, updateInteriorHud: () => {},
    elPlotTip: { classList: { remove: () => {} } }, showToast: (s: string) => toasts.push(s),
    elCharDrawer: { classList: { contains: () => false } }, activeBotTab: "bag",
  });
  assert.deepEqual(requested, []);
  assert.deepEqual(shown, ["north_annex"]);
  assert.deepEqual(toasts, ["已切换至：北方新田"]);
});

test("north annex wardrobe uses the permanent southern entrance, not a town blueprint", () => {
  const spot = execute(`${snippet("../renderer.ts", "getPreviewSpot")}\ngetPreviewSpot("north_annex");`);
  assert.ok(spot && typeof spot === "object" && "x" in spot && "z" in spot);
  assert.equal(spot.x, 20.5);
  assert.equal(spot.z, 23.5);
});

test("studio optional outfit defaults agree with the voxel model without mutating appearance", () => {
  const app = defaultAppearance();
  app.outfit = {};
  const values = new Map<string, string>();
  const hairPicker = { value: "" }, innerPicker = { value: "" };
  execute(`${snippet("../main.ts", "syncStudioFromSelectedBot")}\nsyncStudioFromSelectedBot();`, {
    getActiveBot: () => undefined, getActiveBotId: () => "bot_1",
    renderer: { characters: { getAppearance: () => app } }, elCharDrawerTitle: null, elHumanPresetsBox: null,
    document: { querySelectorAll: () => [] }, syncPill: (key: string, value: string) => values.set(key, value),
    syncMultiPill: () => {}, syncStretchSliders: () => {}, syncEyePickers: () => {}, normalizeSlotList,
    elRngHeight: {}, elValHeight: {}, elRngTilt: null, elValTilt: null,
    refreshTailor:()=>{}, designer:{refresh:()=>{}}, syncTopDye:()=>{}, syncBottomDye:()=>{},
    elPickHairCol: hairPicker, elPickInnerCol: innerPicker,
  });
  assert.equal(values.get("data-hair"), "bob");
  assert.equal(values.get("data-inner"), "none");
  assert.equal(values.get("data-top"), "none");
  assert.equal(values.get("data-bottom"), "none");
  assert.equal(values.get("data-shoes"), "none");
  assert.equal(hairPicker.value, "#42587a");
  assert.equal(innerPicker.value, "#f3f5f8");
  assert.deepEqual(app.outfit, {});
});

test("invalid portrait appearance returns null before touching the studio", () => {
  const result = execute(`${snippet("../modules/character/wardrobe-thumbs.ts", "renderActorPortraitDataUrl")}\nrenderActorPortraitDataUrl(undefined, true);`, {
    normalizeAppearance, renderSingleAngleFullBody: () => assert.fail("invalid appearance reached renderer"),
  });
  assert.equal(result, null);
});

function photographMascot(app: Appearance, build: (app: Appearance) => { root: THREE.Group }, factory: string): void {
  let received: Appearance | undefined;
  const host = new THREE.Group();
  execute(`${snippet("../modules/character/wardrobe-thumbs.ts", "renderSingleAngleFullBody")}\nrenderSingleAngleFullBody(app, 0.28, 124, 148);`, {
    app, ensureOffscreenStudio: () => true, offHost: host, offScene: new THREE.Scene(),
    offCamera: new THREE.PerspectiveCamera(),
    offRenderer: { setSize: () => {}, render: () => {}, domElement: {} },
    document: { createElement: () => ({ getContext: () => ({ drawImage: () => {} }) }) },
    disposeGroup: () => {},
    [factory]: (appearance: Appearance) => { received = appearance; return build(appearance); },
  });
  assert.equal(received, app);
  assert.equal(host.children.length, 0);
}

test("orca portrait forwards the full appearance including expression and style", () => {
  photographMascot({ ...defaultAppearance(), body: "orca", expression: "happy", voxelStyle: "clean" }, createVoxelOrcaRig, "createVoxelOrcaRig");
});

test("crab portrait forwards the full appearance including expression and style", () => {
  photographMascot({ ...defaultAppearance(), body: "crab", expression: "angry", voxelStyle: "outline" }, createVoxelCrabRig, "createVoxelCrabRig");
});

test("carpenter side awning uses its actual roof palette, not an undefined color", (t) => {
  let awningColor: number | undefined;
  const block = VoxelBuilder.prototype.block;
  t.mock.method(VoxelBuilder.prototype, "block", function (this: VoxelBuilder, ...args: Parameters<VoxelBuilder["block"]>) {
    if (args[0] === 5 - 0.04 && args[1] === 1.88) awningColor = args[6];
    return block.apply(this, args);
  });
  buildTownBuildingBlock({ id: "shop_carpenter", type: "mill_forge", variant: "timber", x: 0, y: 0, w: 5, h: 5 }, "spring", new AtmosphereSystem(new THREE.Scene()));
  assert.equal(awningColor, 0xd99b38);
});

test("vertical partition doorway remains traversable but is excluded as a station", () => {
  const room = { id: "vertical_fixture", width: 10, height: 10, furniture: [
    { id: "north", type: "partition", x: 4, y: 1, w: 1, h: 2 },
    { id: "south", type: "partition", x: 4, y: 5, w: 1, h: 4 },
  ] };
  const blocks = interiorVisualBlockedCells(room);
  assert.ok(blocks.every((b) => b.w === 1 && b.h === 1));
  assert.ok(!blocks.some((b) => b.x === 4 && b.y === 3));
  assert.ok(blocks.some((b) => b.x === 4 && b.y === 2));
  assert.ok(interiorDoorwayCells(room).some((b) => b.x === 4 && b.y === 3));
});

test("horizontal partition doorway remains traversable but is excluded as a station", () => {
  const room = { id: "horizontal_fixture", width: 10, height: 10, furniture: [
    { id: "west", type: "partition", x: 1, y: 4, w: 2, h: 1 },
    { id: "east", type: "partition", x: 5, y: 4, w: 4, h: 1 },
  ] };
  const blocks = interiorVisualBlockedCells(room);
  assert.ok(blocks.every((b) => b.w === 1 && b.h === 1));
  assert.ok(!blocks.some((b) => b.x === 3 && b.y === 4));
  assert.ok(blocks.some((b) => b.x === 2 && b.y === 4));
  assert.ok(interiorDoorwayCells(room).some((b) => b.x === 3 && b.y === 4));
});
