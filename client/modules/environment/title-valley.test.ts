import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three.module.min.js";
import { buildTownBlueprint } from "../../../src/data/town.ts";
import { LAKE } from "../../../src/data/waterfront.ts";
import { MOUNTAIN } from "../../../src/data/uplands.ts";
import { VoxelFarmRenderer } from "../../renderer.ts";
import { buildFarmTerrain } from "../terrain.ts";
import { valleyMaps } from "./title-valley.ts";

test("标题拼接按真实出口对齐，绘制后恢复单图坐标、底板和雾", () => {
  const stage = Object.create(VoxelFarmRenderer.prototype);
  const farm = buildFarmTerrain(50, 40, [], "spring");
  const wings = farm.getObjectByName("farm:outer-wings")!;
  const fog = new THREE.FogExp2(0xffffff, .005);
  const maps = { town: buildTownBlueprint(), lake: LAKE, mountain: MOUNTAIN };
  const roots = { town: new THREE.Group(), lake: new THREE.Group(), mountain: new THREE.Group() };
  const handles = Object.fromEntries(valleyMaps.map(id => [id, { outerGround: new THREE.Group() }]));
  for (const id of valleyMaps) roots[id].visible = false;
  const world = new THREE.Group(), preview = new THREE.Group();
  preview.visible = false;
  let cast: {name: string; x: number; appearance: object}[] = [];
  Object.assign(stage, {
    titleActive: true, characters: {group: world},
    titleCast: {group: preview, sync(actors: typeof cast) { cast = actors; }},
    scene: new THREE.Scene(), staticWorldRoot: farm, mapBlueprints: maps,
    mapRoots: roots, mapHandles: handles, farmWidth: 50, farmHeight: 40,
    builtSeason: "spring", atmosphere: { fog },
    drawScene() {
      assert.equal(preview.visible, stage.hasTitleCast && stage.titleActive);
      assert.equal(world.visible, !preview.visible);
      const { town, lake, mountain } = roots;
      assert.equal(mountain.position.y, 5.4);
      assert.equal(lake.position.y, 0);
      assert.equal(town.position.x - 12, 50 + 12);
      assert.equal(lake.position.x + LAKE.width + 12, -12);
      assert.equal(town.position.z + maps.town.exits!.west!.y, 9);
      assert.equal(lake.position.z + LAKE.exits.east.y, 21);
      assert.equal(lake.position.x + LAKE.exits.north.x, mountain.position.x + MOUNTAIN.exits.south.x);
      assert.ok(mountain.position.z + MOUNTAIN.height + 12 <= Math.min(-16, lake.position.z - 12));
      assert.ok(!wings.visible);
      for (const id of valleyMaps) assert.ok(roots[id].visible && !handles[id]!.outerGround.visible);
    },
  });
  const residents = [{name:"甲",appearance:{hair:"white"}}, {name:"乙",appearance:{hair:"black"}}];
  stage.setTitleResidents(residents);
  assert.deepEqual(cast.map(({name, appearance}) => ({name, appearance})), residents);
  assert.notEqual(cast[0]!.x, cast[1]!.x);
  stage.drawValley();
  assert.ok(world.visible && !preview.visible);
  stage.titleActive = false;
  stage.drawValley();
  stage.titleActive = true;
  stage.setTitleResidents([]);
  stage.drawValley();
  assert.ok(wings.visible && !stage.valley.visible);
  assert.equal(fog.density, .005);
  for (const id of valleyMaps) {
    assert.equal(roots[id].position.length(), 0);
    assert.ok(!roots[id].visible && handles[id]!.outerGround.visible);
  }
});
