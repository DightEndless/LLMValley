import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "../../vendor/three.module.min.js";
import { buildAnimalRig } from "./farm-animals.ts";
import { FarmLivestockAndAutoSystem } from "./farm-livestock-auto.ts";
import { COOP_BUILDING, BARN_BUILDING, COOP_CAPACITIES, BARN_CAPACITIES } from "../../../src/core/livestock.ts";

function bounds(obj: THREE.Object3D) {
  obj.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(obj, true);
}

test("四种幼崽头身比独立；啄食、低头时嘴靠近地面，双脚交替", () => {
  for (const kind of ["chicken", "goose", "cow", "sheep"]) {
    const ratios = [true, false].map(adult => {
      const { group, pose } = buildAnimalRig(kind, adult, adult);
      const head = group.getObjectByName("head")!;
      const width = (o: THREE.Object3D) => bounds(o).getSize(new THREE.Vector3()).x;
      const ratio = width(head) / width(group.getObjectByName("body")!);
      for (let t = 0; t < 5; t += .2) {
        pose(t, 0, 1);
        const y = bounds(head).min.y;
        assert.ok(y >= 0 && y < .09, kind + " " + y);
      }
      pose(0, 1, 0);
      assert.ok(bounds(group.getObjectByName("step:1")!).min.y > .01);
      assert.ok(Math.abs(bounds(group.getObjectByName("step:-1")!).min.y) < .001);
      return ratio;
    });
    assert.ok(ratios[1]! > ratios[0]!, kind);
  }
});

function herd(kind: string, housing: string, n: number) {
  return { hasBarn: true, hasCoop: true, animals: Array.from({ length: n }, (_, i) =>
    ({ kind, housing, name: "a" + i, id: String(i), adult: true, health: 100, readyProduce: "" })) };
}

test("各级满栏与散养：四种动物不越界、不挤进饮水槽", () => {
  const farm = new FarmLivestockAndAutoSystem();
  for (const kind of ["chicken", "goose", "cow", "sheep"]) {
    const bird = kind === "chicken" || kind === "goose";
    const pen = bird ? COOP_BUILDING : BARN_BUILDING;
    const z = pen.y + pen.h;
    for (const n of [2, ...(bird ? COOP_CAPACITIES : BARN_CAPACITIES).slice(1)]) {
      farm.sync(herd(kind, pen.type, n));
      const animals = farm.group.getObjectsByProperty("name", "animal:" + kind);
      assert.equal(animals.length, n);
      for (let t = 0; t < 13; t += .35) {
        farm.update(t);
        for (const animal of animals) {
          const { min, max } = bounds(animal);
          assert.ok(min.x > pen.x + .18 && max.x < pen.x + pen.w - .18, kind);
          assert.ok(min.z > z && max.z < z + (bird ? 1.98 : 2.18), kind);
          assert.ok(max.x < pen.x + pen.w - 1.18 || min.z > z + .74, kind);
        }
      }
    }
  }
});

test("成长与待收提示同步；夜晚和雨雪回屋，晴天恢复", () => {
  const farm = new FarmLivestockAndAutoSystem();
  const state = herd("cow", "barn", 1);
  state.animals[0]!.adult = false;
  farm.sync(state);
  const cow = () => farm.group.getObjectByName("animal:cow")!;
  const calfHeight = bounds(cow()).max.y;
  assert.ok(!cow().getObjectByName("ready_badge"));
  state.animals[0]!.adult = true;
  state.animals[0]!.readyProduce = "牛奶×1";
  farm.sync(state);
  assert.ok(bounds(cow().getObjectByName("body")!).max.y > calfHeight);
  assert.ok(cow().getObjectByName("ready_badge"));
  state.animals[0]!.readyProduce = "";
  for (const [time, weather, outside] of [[360,"sunny",true],[1140,"sunny",false],
    [600,"snow",false],[600,"rain",false],[600,"storm",false],[600,"sunny",true]] as const) {
    farm.sync(state, undefined, undefined, time, weather);
    assert.equal(cow().parent!.visible, outside);
    assert.ok(!cow().getObjectByName("ready_badge"));
  }
});
