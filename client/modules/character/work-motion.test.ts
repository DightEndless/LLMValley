import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "../../vendor/three.module.min.js";
import { starterAppearance } from "../ui/title-appearance.ts";
import { RESIDENT_PRESETS } from "./resident-presets.ts";
import { normalizeAppearance } from "./voxel-system.ts";
import { createVoxelHumanRig } from "./voxel-human.ts";
import { createVoxelTool } from "./voxel-mascots.ts";
import { bindLocomotion } from "./human-motion.ts";
import { isChopping, labels, workKind, workPose, workPhase, toolEffect, type WorkKind } from "./work-motion.ts";

test("16 套预设、18 位 NPC 及换装形态、自制袖子：步行转作业再收步", () => {
  const roster: { ageGroup: string; appearance: unknown; alternateAppearances?: Record<string,{appearance:unknown}> }[] =
    JSON.parse(readFileSync(new URL("../../../data/npcs/roster.json", import.meta.url), "utf8"));
  const custom = starterAppearance("basic_tee");
  custom.outfit.customParts = { layer: { name: "袖口测试", slot: "layer", color: "#a1b2c3",
    boxes: [["base",0,4,0,8,7,5]], sleeves: [["base",0,-4,0,3,8,3]], drape: [["light",0,-2,0,2,4,3]] } };
  const apps = [
    ...RESIDENT_PRESETS.map(p => starterAppearance(p.id)),
    ...roster.flatMap(n => [n,...Object.values(n.alternateAppearances ?? {})]
      .map(form => normalizeAppearance(form.appearance, undefined, n.ageGroup)!)), custom,
  ];
  assert.equal(apps.length, 16 + 18 + 7 + 1);
  for (const app of apps) {
    const rig = createVoxelHumanRig(app);
    const live = bindLocomotion(rig, rig.longSkirt ? "measured" : "light");
    rig.root.scale.setScalar(app.worldHeight/rig.totalHeightVoxels);
    for (let i = 0; i < 16; i++) live.advance(.04, i*.04, .75, .1, 0, 0);
    for (const kind of Object.keys(labels) as WorkKind[]) {
      live.advance(.04, 1, 0, 0, 0, 0, workPose(kind,.54));
      rig.root.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(rig.root,true);
      assert.ok(Number.isFinite(box.min.y) && box.min.y > -.065, app.outfit.top + " " + kind);
    }
    for (let i = 0; i < 20; i++) live.advance(.04, 2+i*.04, 0, 0, 0, 0);
    assert.equal(rig.toolAnchor.rotation.x, 0);
    assert.ok(Math.abs(rig.legLGroup.rotation.x) < .001);
    live.dispose();
  }
});

test("采集、采矿不误配镰刀，播种与浇水区分，钓鱼按整段时钟抛收一次", () => {
  for (const [key, label] of Object.entries(labels)) assert.equal(workKind(label), key);
  assert.equal(workKind("采矿"), "mine");
  const parts = ["采集","采矿","收获"].map(label =>
    new T.Box3().setFromObject(createVoxelTool(label, "outline")!).getSize(new T.Vector3()).y);
  assert.equal(new Set(parts).size, 3);
  const window = { startedAt: 15, until: 45 };
  assert.equal(workPhase("fish", 5, 30, window), .5);
  assert.equal(workPhase("fish", 17, 30, window), .5);
  assert.equal(workPhase("fish", 17, 45, window), 1);
  assert.ok(workPose("water",.5).pitch > workPose("water",0).pitch);
  assert.ok(workPose("till",.54).crouch > workPose("till",.1).crouch);
});

test("钓线随竿梢收放但保持垂直；离开作业格立即停用效果", () => {
  const actor = new T.Group(), tool = createVoxelTool("钓鱼","outline",true)!;
  actor.add(tool);
  tool.position.y = 11;
  tool.rotation.set(1.1, .6, .18);
  const draw = toolEffect(tool, "fish")!;
  draw(.5, true, actor);
  const effect = tool.children.at(-1)!;
  const line = effect.children[0]!;
  actor.updateMatrixWorld(true);
  assert.ok(new T.Vector3(0,1,0).transformDirection(line.matrixWorld).y > .999);
  const length = line.scale.y;
  draw(.96, true, actor);
  assert.ok(line.scale.y < length);
  draw(0, false, actor);
  assert.equal(effect.visible, false);
});

test("采木与采果分流，挥斧和落镐的碎屑跟随接触时刻",()=>{
  for(const target of ["farm_tree","fallen_timber","pine_grove","cedar_hollow"])
    assert.ok(isChopping({type:"forage",target}));
  assert.ok(!isChopping({type:"forage",target:"berry"}));
  for(const kind of ["chop","mine","till"] as const){
    const actor=new T.Group(),tool=createVoxelTool(labels[kind],"clean",true)!;
    actor.add(tool);
    const draw=toolEffect(tool,kind)!;
    const contact=kind==="chop"?.42:.53;
    const piece=tool.children.at(-1)!.children[0]!;
    draw(contact-.01,true,actor);
    assert.equal(piece.visible,false);
    draw(contact,true,actor);
    assert.equal(piece.visible,true);
    assert.equal(workPose(kind,contact).power?.hit,1);
  }
});

test("双手作业临时收起灯笼，切换工具不闪回，收工恢复原物",()=>{
  const app=starterAppearance("basic_tee");
  app.outfit.handAcc="lantern";
  const rig=createVoxelHumanRig(app);
  const motion=bindLocomotion(rig,"light");
  const prop=rig.leftPropAnchor.children[0];
  assert.ok(prop);
  for(const kind of ["chop","mine","till","plant","water","harvest","fish",undefined] as const){
    motion.advance(.04,1,0,0,0,0,kind?workPose(kind,.42):undefined);
    motion.profession(undefined,1);
    assert.equal(rig.leftPropAnchor.visible,!kind);
    assert.equal(rig.leftPropAnchor.children[0],prop);
    assert.ok(rig.toolAnchor.visible);
  }
  motion.dispose();
});
