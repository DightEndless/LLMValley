import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "../../vendor/three.module.min.js";
import { starterAppearance } from "../ui/title-appearance.ts";
import { normalizeAppearance } from "./voxel-system.ts";
import { createVoxelHumanRig } from "./voxel-human.ts";
import { motionSample } from "./human-motion.ts";

const roster: { id: string; appearance: unknown; ageGroup: string }[] =
  JSON.parse(readFileSync(new URL("../../../data/npcs/roster.json", import.meta.url), "utf8"));
function npc(id: string) {
  const n = roster.find(n => n.id === id)!;
  return normalizeAppearance(n.appearance, undefined, n.ageGroup)!;
}

for (const [app, gait] of [
  [starterAppearance("whale_f"), "light"], [starterAppearance("dragon_f"), "measured"],
  [npc("npc_03"), "skip"], [npc("npc_05"), "steady"],
] as const) {
  test(gait + ": 转身、交替踏步、收步和手持挂点", () => {
    const rig = createVoxelHumanRig(app);
    const clip = motionSample(rig, app.worldHeight, gait);
    const left = rig.legLGroup, right = rig.legRGroup;
    assert.equal(rig.leftPropAnchor.parent!.name, "wrist");
    assert.equal(rig.toolAnchor.parent!.name, "wrist");
    assert.equal(clip.object.getObjectsByProperty("name", "elbow").length, 2);
    assert.equal(clip.object.getObjectsByProperty("name", "ankle").length, 2);
    const floor = () => [left, right].map(o => new T.Box3().setFromObject(o, true).min.y);
    clip.sample(0);
    clip.object.updateMatrixWorld(true);
    const base = Math.min(...floor());
    const lifted = new Set<number>();
    let minX = Infinity, maxX = -Infinity;
    for (let frame = 0; frame < 140; frame++) {
      clip.sample(frame / 10);
      clip.object.updateMatrixWorld(true);
      const soles = floor();
      assert.ok(Math.abs(Math.min(...soles) - base) < .025);
      soles.forEach((y, i) => { if (y - base > .015) lifted.add(i); });
      minX = Math.min(minX, rig.root.position.x);
      maxX = Math.max(maxX, rig.root.position.x);
      if (gait === "light") {
        const up = new T.Vector3(0,1,0).transformDirection(rig.leftPropAnchor.matrixWorld);
        assert.ok(up.y > .99);
      }
    }
    assert.equal(lifted.size, 2);
    assert.ok(minX < -.45 && maxX > .45);
    // Mid-crossing: one foot should stay planted in world space without
    // a second knee dip while the other leg passes it.
    const ankles = [left, right].map(o => o.getObjectByName("ankle")!);
    let planted = 0;
    for (let frame = 0; frame < 48; frame++) {
      clip.sample(1.3 + frame/60);
      const x = ankles.map(o => o.getWorldPosition(new T.Vector3()).x);
      clip.sample(1.3 + (frame+1)/60);
      const supporting = ankles.findIndex((o, i) =>
        Math.abs(o.getWorldPosition(new T.Vector3()).x - x[i]!) < .0001);
      if (supporting < 0) continue;
      planted++;
      assert.ok(ankles[supporting]!.parent!.rotation.x < .32);
    }
    assert.ok(planted >= 44);
    clip.sample(0);
    assert.ok(Math.abs(left.getObjectByName("knee")!.rotation.x) < .001);
    clip.dispose();
  });
}
