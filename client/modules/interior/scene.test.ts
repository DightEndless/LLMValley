import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "../../vendor/three.module.min.js";
import { FarmCameraController } from "../../engine/camera.ts";
import { INTERIORS } from "../../../src/data/interiors.ts";
import { interiorVisualFootprints } from "../../shared/interior-geometry.ts";
import { buildInteriorScene, type InteriorBlueprint } from "./scene.ts";

function blueprint(room: (typeof INTERIORS)[keyof typeof INTERIORS]): InteriorBlueprint {
  return { ...room, furniture: [...room.furniture], innerDoors: room.innerDoors?.slice() };
}

test("室内全貌：横屏、竖屏都容得下北墙、烟囱、地板和门前踏步", () => {
  const element = { clientWidth: 1280, clientHeight: 800, addEventListener() {} };
  const view = new FarmCameraController(element as unknown as HTMLElement);
  const v = new THREE.Vector3();
  for (const room of Object.values(INTERIORS)) {
    const bp = blueprint(room);
    const scene = buildInteriorScene(bp);
    scene.update?.(2);
    assert.deepEqual(scene.group.userData.npcCollisionFootprints, interiorVisualFootprints(bp));
    const mesh = scene.group.getObjectByName("interior-solid:" + room.id) as THREE.Mesh;
    const positions = mesh.geometry.getAttribute("position");
    view.setInteriorFrame(room.width, room.height, scene.bounds);
    for (const width of [1280, 450]) {
      element.clientWidth = width;
      view.resize();
      view.update(5);
      view.camera.updateMatrixWorld(true);
      let edge = 0;
      for (let i = 0; i < positions.count; i++) {
        v.fromBufferAttribute(positions, i).project(view.camera);
        edge = Math.max(edge, Math.abs(v.x), Math.abs(v.y));
      }
      assert.ok(edge > 0 && edge < 1, room.id + "@" + width + ": " + edge);
    }
    scene.dispose();
  }
});

test("农舍升级与读回初始存档共用厨房，其他室内不显示升级层", () => {
  const house = buildInteriorScene(blueprint(INTERIORS.house));
  const kitchen = house.group.getObjectByName("farmhouse-kitchen-upgrade")!;
  assert.ok(house.setHouseLevel);
  assert.equal(kitchen.visible, false);
  house.setHouseLevel(2);
  assert.equal(kitchen.visible, true);
  house.setHouseLevel(1);
  assert.equal(kitchen.visible, false);
  house.dispose();
  const tavern = buildInteriorScene(blueprint(INTERIORS.in_shop_tavern));
  assert.equal(tavern.setHouseLevel, undefined);
  tavern.dispose();
});
