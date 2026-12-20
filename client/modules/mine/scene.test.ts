import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "../../vendor/three.module.min.js";
import { DEMO_MINE_REPORTS, MinePlaybackScene, type MineZoneKey } from "./scene.ts";

test("战报切区后只保留当前地貌，实战区域不受演示选项影响", () => {
  const scene = new MinePlaybackScene();
  for (const zone of Object.keys(DEMO_MINE_REPORTS) as MineZoneKey[]) {
    const report = DEMO_MINE_REPORTS[zone];
    scene.loadReport(report, undefined, { isDemo: false, demoZone: "shallow" });
    assert.equal(scene.getHudState().demoZone, zone);
    const ground = scene.group.getObjectByName("mine:ground:" + zone);
    assert.ok(ground);
    assert.equal(scene.group.getObjectsByProperty("name", "mine:glow").length, 1);
    assert.equal(scene.group.getObjectsByProperty("name", "mine:pool").length,
      ["azure", "thermal", "wt_roots"].includes(zone) ? 1 : 0);
    scene.group.updateMatrixWorld(true);
    for (let x = 2; x <= 11; x++) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 3, 5), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(ground)[0];
      assert.ok(hit && Math.abs(hit.point.y) < 0.1, zone + " 行进路线 x=" + x);
    }
  }
  scene.dispose();
  assert.equal(scene.group.getObjectByName("mine:glow"), undefined);
});
