import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../vendor/three.module.min.js";
import { CULINARY_RECIPES } from "../../../src/core/culinary.ts";
import { INTERIORS } from "../../../src/data/interiors.ts";
import { starterAppearance } from "../ui/title-appearance.ts";
import { bindLocomotion } from "./human-motion.ts";
import { createVoxelHumanRig } from "./voxel-human.ts";
import { mealPose, lifeKind, biteAt, roomSpots, nearestSpot } from "./life-motion.ts";

test("按物品而非菜名选动作，连续换餐时遵循当前物品", () => {
  const step = { type:"eat", target:"草莓奶油挞", startedAt:720, until:725 };
  for (const [id, pose] of Object.entries({
    malt_drink:"cup", milk:"cup", cold_pressed_juice:"cup", basil_sea_breeze:"cup",
    strawberry_tart:"plate", braised_beef:"plate", pan_fried_fish:"plate",
    seafood_chowder:"bowl", berry_porridge:"bowl", gel_salve:"medicine",
    salt_croissant:"bun", fish_crucian:"bun", carrot:"bun",
  })) {
    assert.equal(mealPose(id), pose);
    assert.equal(lifeKind("", {...step,itemId:id}), pose);
  }
  for (const r of CULINARY_RECIPES) if (r.slot === "drink") assert.equal(mealPose(r.id), "cup", r.name);
  assert.equal(lifeKind("吃了蜂蜜麦芽饮"),"cup");
  assert.equal(lifeKind("吃东西",{...step,type:"go",itemId:"bread"}),undefined);
});

test("进食跟随当前动作，不抢走路；区分饮食、就寝与坐诊", () => {
  const step = { type:"eat", target:"苹果", startedAt:720, until:725 };
  assert.equal(lifeKind("睡着", step), "apple");
  assert.equal(lifeKind("吃东西", {...step,type:"go"}), undefined);
  assert.equal(lifeKind("晨间坐诊"), undefined);
  assert.equal(lifeKind("坐在铁炉边听着浪声削浮木"), "sit");
  assert.equal(lifeKind("回里间床边休息，随后熄灯入睡"), "sleep");
  assert.equal(lifeKind("睡着"), "sleep");
  assert.equal(lifeKind("和妻儿围着烤炉吃热汤午饭"), "cup");
  assert.equal(lifeKind("吃面包"), "bun");
  assert.equal(biteAt(0, step,720),0);
  assert.equal(biteAt(99,step,722),1);
  assert.equal(biteAt(2, step,725),0);
});

test("农舍餐椅朝向、座位互斥与四人过夜", () => {
  const spots = roomSpots(INTERIORS.house.furniture,true);
  const taken = new Set<typeof spots[number]>();
  const chair = nearestSpot(spots,taken,false,5.5,6.5,1.85)!;
  assert.equal(chair.yaw,-Math.PI/2);
  assert.notEqual(nearestSpot(spots,taken,false,5.5,6.5,1.85), chair);
  const beds = spots.filter(s => s.bed);
  assert.equal(beds.length,4);
  assert.ok(beds.slice(0,2).every(s => !s.roll && s.z===2));
  assert.ok(beds.slice(2).every(s => s.roll && s.x>5 && s.x<10 && s.z===7.5));
  assert.equal(new Set(beds.map(b => b.x)).size,4);
});

test("坐姿抬手进食，入睡收起衣摆和道具，醒来恢复", () => {
  for (const id of ["whale_f","dragon_f","starcat_m"] as const) {
    const rig = createVoxelHumanRig(starterAppearance(id));
    const live = bindLocomotion(rig,"light");
    const sample = (sleep:boolean, seat:number, bite:number) => {
      live.advance(.05,1,0,0,0,0);
      live.life(1,seat,sleep,bite<0 ? undefined : "cup",bite);
      rig.root.updateMatrixWorld(true);
      return rig.toolAnchor.getWorldPosition(new T.Vector3()).y;
    };
    const resting = sample(false,1,0);
    assert.ok(rig.legLGroup.rotation.x < -1.3);
    assert.ok(sample(false,1,1) > resting+1);
    sample(true,0,-1);
    assert.ok(!rig.legLGroup.visible && !rig.armLGroup.visible && rig.headGroup.visible);
    sample(false,0,-1);
    assert.ok(rig.legLGroup.visible && rig.armLGroup.visible);
    assert.ok(Math.abs(rig.armRGroup.rotation.y)<.001);
    live.dispose();
  }
});
