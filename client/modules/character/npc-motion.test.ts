import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dutyFor, dutyLabel } from "./npc-motion.ts";
import { lifeKind } from "./life-motion.ts";
import { normalizeAppearance } from "./voxel-system.ts";
import { createVoxelHumanRig } from "./voxel-human.ts";
import { bindLocomotion } from "./human-motion.ts";

const roster: {
  id:string; ageGroup:string; appearance:unknown;
  alternateAppearances?:Record<string,{appearance:unknown}>;
  schedule:{spring:{activity:string}[]};
}[] = JSON.parse(readFileSync(new URL("../../../data/npcs/roster.json", import.meta.url),"utf8"));

test("18 位居民的春季日程各有可触发的专属动作，离岗不拿工作道具", () => {
  const labels = new Set<string>();
  for (const n of roster) {
    const slot = n.schedule.spring.find(s => !lifeKind(s.activity) && dutyFor(n.id,s.activity));
    assert.ok(slot,n.id);
    labels.add(dutyLabel(dutyFor(n.id,slot.activity)!));
    assert.equal(dutyFor(n.id,"起床后在盥洗台洗漱、整理仪容"),undefined);
    assert.equal(dutyFor(n.id,"回里间床边休息，随后熄灯入睡"),undefined);
  }
  assert.equal(labels.size,18);
  assert.equal(dutyFor("bot_1","在铁砧前锤炼矿锭"),undefined);
  assert.equal(dutyFor("npc_05","去红砖酒馆角落安静吃一碗辣炖肉"),undefined);
});

test("常服和特殊形态按双手握点操作，暂停后恢复随身物，不重复挂载", () => {
  let count = 0;
  for (const n of roster) {
    const id = dutyFor(n.id,n.schedule.spring.find(s => !lifeKind(s.activity) && dutyFor(n.id,s.activity))!.activity)!;
    for (const form of [n,...Object.values(n.alternateAppearances ?? {})]) {
      const rig = createVoxelHumanRig(normalizeAppearance(form.appearance,undefined,n.ageGroup)!);
      const motion = bindLocomotion(rig,"light");
      const sample = (t:number,active:boolean) => {
        motion.advance(1/24,t,0,0,0,0);
        motion.life(t,0,false);
        motion.profession(active ? id : undefined,t);
        rig.root.updateMatrixWorld(true);
      };
      sample(0,true);
      const props = rig.root.getObjectByName(dutyLabel(id))!;
      assert.ok(props?.visible);
      assert.equal(rig.leftPropAnchor.visible,false);
      const start = rig.armRGroup.quaternion.clone();
      let arc = 0;
      for (let i=1;i<=96;i++) {
        sample(i/24,true);
        for (const hand of [rig.toolAnchor,rig.leftPropAnchor]) {
          assert.ok(hand.matrixWorld.elements.every(Number.isFinite),id);
        }
        arc = Math.max(arc,start.angleTo(rig.armRGroup.quaternion));
      }
      assert.ok(arc>.1,id);
      sample(5,false);
      assert.ok(!props.visible && rig.leftPropAnchor.visible);
      assert.ok(Math.abs(rig.armLGroup.rotation.y)<.001);
      sample(6,true);
      assert.equal(rig.root.getObjectsByProperty("name",dutyLabel(id)).length,1);
      motion.dispose();
      count++;
    }
  }
  assert.equal(count,25);
});
