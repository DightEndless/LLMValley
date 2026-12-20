import assert from "node:assert/strict";
import { test } from "node:test";
import { FOREST, MOUNTAIN } from "../../../src/data/uplands.ts";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { placeResources, syncYields } from "./resources.ts";

for (const bp of [FOREST, MOUNTAIN]) {
  test(bp.id + "：采集物只占原有障碍格，采后保留底座，读档与次日恢复", () => {
    const base = new VoxelBuilder();
    const { props, yields } = placeResources(base, bp.props, bp.resourceNodes, "spring");
    assert.equal(yields.size, bp.resourceNodes.length);
    assert.equal(props.length + yields.size, bp.props.length);
    assert.ok(!base.isEmpty);
    for (const { id } of bp.resourceNodes) {
      const prop = bp.props.find(p => "id" in p && p.id === id)!;
      const mesh = yields.get(id)!;
      mesh.geometry.computeBoundingBox();
      const { min, max } = mesh.geometry.boundingBox!;
      assert.ok(min.x >= prop.x && max.x <= prop.x + 1 && min.z >= prop.y && max.z <= prop.y + 1, id);
      const used = [{ id, map: bp.id, available: false }];
      assert.ok(syncYields(yields, bp.id, used));
      assert.equal(syncYields(yields, bp.id, used), false);
      assert.deepEqual([...yields.keys()].filter(k => !yields.get(k)!.visible), [id]);
      assert.ok(syncYields(yields, bp.id, [{ id, map: bp.id, available: true }]));
      assert.ok(mesh.visible);
    }
    assert.deepEqual(placeResources(new VoxelBuilder(), bp.props, undefined, "winter").props, bp.props);
  });
}
