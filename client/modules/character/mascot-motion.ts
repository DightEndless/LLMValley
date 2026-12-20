import type { VoxelMascotRig } from "./voxel-mascots.ts";

// Keep the pseudo-2D silhouettes broadside. Tail and fin trail the body;
// the crab alternates diagonal pairs and loads both claws before a hop.
export function mascotPose(rig: VoxelMascotRig, walking:boolean, working:boolean,
  phase:number, time:number, wind=0, strike=0, recoil=0, down=0) {
  const pivot = rig.bodyPivot;
  const step = Math.sin(phase);
  const beat = walking ? step : Math.sin(time*2.7);
  const squeeze = .14*wind - .08*strike + .1*recoil + .32*down;
  if (rig.isSideProfile) {
    const flex = squeeze + (walking ? .048*Math.cos(phase*2) : -.024*beat);
    pivot.scale.set(1+flex*.68,1-flex,1);
    pivot.position.y = 2.6 + (walking ? 1.34*Math.abs(step) : .57*beat) + 2.5*strike - 1.8*down;
    pivot.rotation.z = (walking ? .11 : .032)*beat + .25*strike - .18*wind - .24*recoil + .14*down;
    rig.orcaTail!.rotation.z = (walking ? .32 : .16)*Math.sin((walking ? phase : time*3.6)-.7) + .6*wind-.54*strike;
    rig.orcaFin!.rotation.z = .3*Math.sin((walking ? phase : time*4.2)+1.1) + .58*strike-.4*wind;
    rig.emotionAnchor.position.y = 16.8 + .55*Math.sin(time*3.6);
  } else {
    const hop = walking ? .73*Math.abs(step) : .11*(beat+1);
    pivot.position.y = hop + 2.16*strike;
    pivot.scale.set(1+squeeze*.52,1-squeeze,1);
    pivot.rotation.z = (walking ? .045*step : .014*beat) - .055*strike + .085*recoil;
    const stride = walking ? .92*Math.sin(phase*1.25) : 0;
    rig.legsA!.position.set(-.44*stride,Math.max(0,stride),0);
    rig.legsB!.position.set(.44*stride,Math.max(0,-stride),0);
    const wave = (working ? .27 : walking ? .32 : .15)*Math.sin(walking ? phase : time*3.6);
    rig.armL!.rotation.z = -wave-.68*wind-.62*recoil+.3*down;
    rig.armR!.rotation.z = wave+1.03*wind-.34*strike+.85*recoil-.3*down;
    rig.armR!.scale.x = 1+.82*strike;
    rig.emotionAnchor.position.y = 10.2 + .5*Math.sin(time*3.6);
  }
}
