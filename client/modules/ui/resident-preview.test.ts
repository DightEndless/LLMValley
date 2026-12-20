import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "../../vendor/three.module.min.js";
import { createVoxelHumanRig } from "../character/voxel-human.ts";
import { defaultAppearance } from "../character/skeleton.ts";
import { applyTitleOutfit, OUTFIT_CHOICES } from "./title-appearance.ts";
import { disposePreviewObject, rotatePreview } from "./resident-preview.ts";

test("pointer and keyboard rotation use a bounded deterministic full-turn angle", () => {
  assert.equal(rotatePreview(0, Math.PI * 2), 0);
  assert.ok(Math.abs(rotatePreview(0, -0.2) - (Math.PI * 2 - 0.2)) < 1e-10);
  assert.ok(Math.abs(rotatePreview(1, 0.5) - 1.5) < 1e-10);
});
test("actual voxel builder creates isolated rigs for every title outfit without mutating input", () => {
  for (const preset of Object.keys(OUTFIT_CHOICES) as (keyof typeof OUTFIT_CHOICES)[]) {
    const app = applyTitleOutfit(defaultAppearance(), preset), before = structuredClone(app);
    const first = createVoxelHumanRig(app), second = createVoxelHumanRig(app);
    assert.notEqual(first.root, second.root);
    assert.equal(first.root.name, "voxel-human-rig");
    const bounds = new THREE.Box3().setFromObject(first.root);
    assert.ok(bounds.max.y > bounds.min.y); assert.ok(Number.isFinite(bounds.max.y));
    first.root.rotation.y = 1;
    assert.equal(second.root.rotation.y, 0); assert.deepEqual(app, before);
    disposePreviewObject(first.root); disposePreviewObject(second.root);
  }
});
test("preview disposal releases shared geometry/material once and detaches only its own objects", () => {
  const scene = new THREE.Scene(), root = new THREE.Group(), world = new THREE.Group();
  const geometry = new THREE.BoxGeometry(), material = new THREE.MeshStandardMaterial();
  let geometries = 0, materials = 0;
  geometry.addEventListener("dispose", () => { geometries++; });
  material.addEventListener("dispose", () => { materials++; });
  root.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, [material])); scene.add(root, world);
  disposePreviewObject(root);
  assert.equal(geometries, 1); assert.equal(materials, 1);
  assert.equal(root.parent, null); assert.equal(world.parent, scene);
});
test("studio owns one renderer, event-driven RAF, observer and keyboard/pointer cleanup", () => {
  const source = readFileSync(new URL("./resident-preview.ts", import.meta.url), "utf8");
  assert.equal((source.match(/new THREE\.WebGLRenderer/g) ?? []).length, 1);
  for (const expected of [/new THREE\.Scene/, /createVoxelHumanRig\(app\)/, /setPointerCapture/, /ArrowLeft/, /ArrowRight/, /Home/, /cancelAnimationFrame/, /observer\?\.disconnect/, /events\.abort/, /renderer\?\.dispose/, /renderer\?\.forceContextLoss/, /cache\.clear/]) assert.match(source, expected);
  assert.doesNotMatch(source, /characters\.setAppearance|setAnimationLoop|setInterval/);
  assert.match(source, /toDataURL\("image\/png"\)/);
});
