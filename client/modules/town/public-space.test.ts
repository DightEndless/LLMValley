import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { AtmosphereSystem } from "../../engine/lighting.ts";
import { WEEKEND_MARKET_POS } from "../../../src/core/calendar.ts";
import { buildTownBlueprint } from "../../../src/data/town.ts";
import { WorldDynamicsSystem } from "../world-dynamics.ts";
import { appendTownTile, buildTownProps } from "./blocks.ts";
import { buildTownFromBlueprint } from "./scene.ts";
import { plazaRose, type GroundAt } from "./public-space.ts";

const bp = buildTownBlueprint();
const tiles = new Map(bp.tiles.map(t => [t.x + "," + t.y, t.kind]));
const at: GroundAt = (x, z) => tiles.get(x + "," + z);

test("only the outer edges of the two stone bridges have railings", () => {
  const bridges = bp.tiles.filter(t => t.kind === "bridge_stone");
  assert.ok(bridges.length);
  for (const { x, y } of bridges) {
    const v = new VoxelBuilder();
    appendTownTile(v, x, y, "bridge_stone", "spring", at);
    const g = v.toGeometry();
    const positions = g.getAttribute("position");
    const north = at(x, y - 1) !== "bridge_stone";
    let raised = 0;
    for (let i = 0; i < positions.count; i++) {
      if (positions.getY(i) <= .29) continue;
      const offset = positions.getZ(i) - y;
      assert.ok(north ? offset < .25 : offset > .75);
      raised++;
    }
    assert.ok(raised);
    g.dispose();
  }
});

test("weekend and spring fair coexist without covering the road, board or market interaction", () => {
  const system = new WorldDynamicsSystem();
  system.sync(undefined, {
    weekendMarket: { openToday: true, activeNow: true },
    festival: { id: "spring_tea", name: "春日茶会", activeNow: true, map: "town" },
  });
  const boxes = system.townGroup.children.map(o => new THREE.Box3().setFromObject(o));
  const pos = WEEKEND_MARKET_POS;
  const interaction = new THREE.Box3(new THREE.Vector3(pos.x, 0, pos.y), new THREE.Vector3(pos.x + 1, 2, pos.y + 1));
  assert.equal(boxes.length, 5);
  for (const [i, b] of boxes.entries()) {
    assert.ok(!interaction.intersectsBox(b));
    assert.ok(b.max.z < 25 && b.min.z > 22);
    assert.ok(!boxes.slice(0, i).some(other => other.intersectsBox(b)));
  }
  system.sync(undefined, {});
  assert.equal(system.townGroup.children.length, 0);
});

test("the rose stays flush with paving and disappears on small layouts", () => {
  const v = new VoxelBuilder();
  const fountain = bp.props.find(p => p.id === "plaza_fountain")!;
  plazaRose(v, fountain, () => undefined);
  assert.ok(v.isEmpty);
  plazaRose(v, fountain, at);
  const g = v.toGeometry();
  g.computeBoundingBox();
  assert.ok(g.boundingBox!.max.y < .10 && g.boundingBox!.min.y > .08);
  g.dispose();
});

test("spray follows the fountain independently of renovation; terrace lamps follow elevation", () => {
  const atm = new AtmosphereSystem(new THREE.Scene());
  const town = buildTownFromBlueprint({ id: "town", width: 24, height: 22, defaultGround: "grass",
    tiles: [], buildings: [], props: [{ type: "fountain", x: 6, y: 9 }] }, "spring", atm);
  const spray = town.group.getObjectByName("fountain-spray")!;
  town.update(.25);
  assert.ok(spray.position.y > 0);
  assert.equal(spray.position.x, 7.5);
  assert.equal(spray.position.z, 10.5);
  town.update(.95);
  assert.ok(spray.position.y < 0);
  const lamps = buildTownProps([{ type: "lamp", x: 27, y: 15 }, { type: "lamp", x: 22, y: 24 }], "winter", atm, at);
  const [high, low] = lamps.children.filter(child => child instanceof THREE.PointLight);
  assert.ok(Math.abs(high!.position.y - low!.position.y - .64) < .001);
});
