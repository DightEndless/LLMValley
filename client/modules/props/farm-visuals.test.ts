import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { AtmosphereSystem } from "../../engine/lighting.ts";
import { createBuilding } from "../buildings/registry.ts";
import { CropFieldSystem } from "../crops.ts";
import { fieldPlants, plant } from "./field-plants.ts";
import { FarmFacilitiesSystem, type RenderMachineState } from "./farm-facilities.ts";
import { createTown } from "../../../src/core/new-town.ts";
import { GameWorld } from "../../../src/core/world.ts";
import { toRenderWorld } from "../../../src/render/export-state.ts";

test("北方新田按本地浇水者的位置依次起波",()=>{
  const field=new CropFieldSystem("north_annex");
  const plots=[1,2,3].map(x=>({id:String(x),map:"north_annex",area:"A",x,y:1,tilled:true,watered:false}));
  field.sync(plots);
  field.sync(plots.map(p=>({...p,watered:true})),[
    {map:"farm",x:1,y:1,activity:"浇水"},{map:"north_annex",x:4,y:1,activity:"浇水"}
  ]);
  const fx=field.group.getObjectByName("module:crops-fx:north_annex")!;
  assert.equal(fx.children[0]!.position.x,3.5);
});

test("all crop stages stay inside a tile and harvest glints clear the canopy", () => {
  const crops: { id: string }[] = JSON.parse(readFileSync(new URL("../../../data/crops.json", import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(fieldPlants).sort(), crops.map(c => c.id).sort());
  for (const id of [...Object.keys(fieldPlants), "24", "248", "271", "unknown"]) {
    for (let stage = 0; stage <= 4; stage++) {
      const vb = new VoxelBuilder();
      const glint = plant(vb, id, 0.5, 0.5, stage);
      const geometry = vb.toGeometry();
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      assert.ok(min.x >= 0 && max.x <= 1 && min.z >= 0 && max.z <= 1 && max.y > min.y, id);
      if (stage === 4) assert.ok(glint > max.y, id);
      geometry.dispose();
    }
  }
});

test("house upgrade changes the skyline without moving the footprint", () => {
  const town = createTown({ residents: [{ name: "小奇" }] });
  assert.ok(town.ok);
  const world = new GameWorld(town.world, {
    agent: async () => ({ nextWakeIn: 60 }),
  });
  const house = () => toRenderWorld(world).buildings.find(b => b.type === "house")!;
  const initial = house();
  world.farmUpgrades.push("house_upgrade");
  const upgraded = house();
  assert.deepEqual(upgraded, { ...initial, level: 2 });
  const context = { atmosphere: new AtmosphereSystem(new THREE.Scene()), season: "spring" };
  const height = (spec: typeof initial) => new THREE.Box3().setFromObject(createBuilding(spec, context)!.group).max.y;
  assert.ok(height(upgraded) > height(initial));
});

test("full workshop and house avoid the road and fields, including during animation", () => {
  const farm = new FarmFacilitiesSystem();
  const machines: RenderMachineState[] = Array.from({ length: 18 }, (_, i) => ({
    id: String(i), location: i < 12 ? "workshop" : "house", kind: "drying_rack",
    job: { inputName: "桃", output: { id: "dried", name: "桃干", count: 1 }, readyDay: 5 },
  }));
  machines.push({ id: "custom", kind: "loom", location: "house", pos: { x: 40, y: 17 } });
  farm.sync(machines, [], 1, "summer");
  const nodes = farm.group.getObjectByName("module:farm-machines")!.children;
  farm.update(1.2);
  const boxes = nodes.slice(0, 18).map(node => new THREE.Box3().setFromObject(node));
  for (const [i, box] of boxes.entries()) {
    assert.ok(box.max.z <= (i < 12 ? 9 : 7), String(i));
    assert.ok(!boxes.slice(0, i).some(other => box.intersectsBox(other)), String(i));
  }
  assert.deepEqual(nodes[18]!.position.toArray(), [40.5, 0, 17.5]);
});
