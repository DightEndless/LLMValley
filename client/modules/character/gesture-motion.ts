import type { VoxelHumanRig } from "./voxel-human.ts";

export interface Gesture {
  lift?: number;
  strike?: number;
  surprise?: number;
  stride?: number;
  gaze?: number;
  nod?: number;
  squint?: number;
}

// Layer over a freshly evaluated locomotion pose, before rendering.
export function applyGesture(rig: VoxelHumanRig, pose: Gesture) {
  const {lift=0,strike=0,surprise=0,stride=0,gaze=0,nod=0,squint=0}=pose;
  rig.armRGroup.rotation.z += 2.28*lift + .94*surprise;
  rig.armRGroup.rotation.x += 1.34*strike - .63*stride;
  rig.armLGroup.rotation.z -= .37*lift + 1.24*surprise;
  rig.armLGroup.rotation.x += .63*stride;
  rig.legRGroup.rotation.x += .66*stride;
  rig.legLGroup.rotation.x -= .66*stride;
  rig.headGroup.rotation.y += gaze;
  rig.headGroup.rotation.x += nod - .23*surprise;
  rig.headGroup.rotation.z += .14*surprise - .1*lift;
  const lid=rig.eyelidGroup;
  if(lid && squint>0){
    lid.visible=true;
    lid.scale.y=Math.max(lid.scale.y,Math.min(1,squint));
  }
}
