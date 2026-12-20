import { test } from "node:test";
import assert from "node:assert/strict";
import { starterAppearance } from "../ui/title-appearance.ts";
import { RESIDENT_PRESETS } from "./resident-presets.ts";
import { createVoxelHumanRig } from "./voxel-human.ts";
import { bindLocomotion, gaitFor } from "./human-motion.ts";
import { phonePose } from "./phone-motion.ts";
import { SocialPlayback } from "./social-motion.ts";

test("远程群聊两端：16 个造型持机、收回和中断不占用工具槽", () => {
  const turns = new SocialPlayback();
  const line = {at:400,fromId:"a",toId:"b",toIds:["b","c"],text:"一起去湖边吗？",remote:true};
  turns.sync([line],400,0);
  for (const preset of RESIDENT_PRESETS) {
    const app=starterAppearance(preset.id);
    const rig=createVoxelHumanRig(app);
    const motion=bindLocomotion(rig,gaitFor(app,rig));
    const tools=rig.toolAnchor.children.slice();
    for (const id of ["a","b","c"]) {
      motion.advance(.04,1,0,0,0,0);
      const turn=turns.sample(id,1);
      assert.ok(turn?.line.remote);
      phonePose(rig,turn,app);
      const phone=rig.root.getObjectByName("resident:phone");
      assert.ok(phone?.visible && phone.parent?.name==="wrist");
      assert.ok(phone.position.toArray().every(Number.isFinite));
      assert.deepEqual(rig.toolAnchor.children,tools);
      motion.advance(.04,1.04,0,0,0,0);
      phonePose(rig,undefined,app);
      assert.equal(phone.visible,false);
    }
    assert.equal(rig.root.getObjectsByProperty("name","resident:phone").length,1);
    motion.dispose();
  }
});
