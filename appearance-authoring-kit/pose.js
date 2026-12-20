import {prepareGrip,poseAccessory} from "../client/modules/character/atelier-pose.ts";
export {prepareGrip};
export function pose(rig,hold,stride,water=null){
  const arm=rig.armLGroup;
  const step=stride*(rig.longSkirt ? .23 : .52);
  rig.legLGroup.rotation.x=-step;
  rig.legRGroup.rotation.x=step;
  rig.toolAnchor.visible=water!==null;
  rig.armRGroup.rotation.x=water===null?-stride*.52:-.85+water*.16;
  rig.bodyPivot.position.y=Math.abs(stride)*.55;
  rig.hold=hold;
  if(!hold&&!rig.cloud)arm.rotation.x=stride*.52;
  poseAccessory(rig,stride);
}
