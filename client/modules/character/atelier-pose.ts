import type {VoxelHumanRig} from "./voxel-human.ts";
export interface Grip {lift:number; spread:number; swing:number; center:[number,number,number]; roll?:number; pitch?:number}
// The grip frame is local to the palm. World yaw belongs to the actor, not the wrist.
const holds:Partial<Record<string,Grip>>={
  lantern:{lift:.18,spread:.32,swing:.09,center:[0,0,0]},
  blue_takeout:{lift:.15,spread:.38,swing:.09,center:[0,0,0]},
  milk_tea:{lift:.42,spread:.36,swing:.055,center:[0,0,0]},
  book:{lift:.21,spread:.32,swing:.13,center:[-.38,0,-.27]},
  silver_grimoire:{lift:.23,spread:.33,swing:.11,center:[-.38,0,-.23]},
  coffee_cup:{lift:.47,spread:.4,swing:.06,center:[-.64,.42,.13]},
  magic_cards:{lift:.39,spread:.36,swing:.1,center:[-.37,.15,-.28],roll:.17},
  folding_fan:{lift:.33,spread:.43,swing:.1,center:[-.34,.01,1.79],pitch:.05,roll:.78},
  silver_flute:{lift:.28,spread:.49,swing:.09,center:[-.62,0,-.61],roll:.5,pitch:.56},
  star_guitar:{lift:.22,spread:.46,swing:.065,center:[1.1,-3.1,.46],roll:.28,pitch:.24},
  longsword:{lift:.14,spread:.32,swing:.11,center:[0,.33,.15],pitch:.71},
  rice_bowl: {lift:.51, spread:.38, swing:.05, center:[-.28,1.23,-.22]},
  wine_glass:{lift:.4, spread:.43, swing:.07, center:[-.73,.29,.01]},
  obsidian_axe:{lift:.21, spread:.43, swing:.095, center:[.35,.06,-.11]}
};

export function hasGrip(prop:string){return Object.hasOwn(holds,prop)}

export function prepareGrip(rig:VoxelHumanRig,prop:string){
  const hold=hasGrip(prop)?holds[prop]:undefined;
  if(!hold||!rig.leftPropAnchor.children.length)return;
  const anchor=rig.leftPropAnchor;
  anchor.position.set(0,anchor.position.y*1.035,.12);
  anchor.children[0].position.set(...hold.center);
  if(prop==='wine_glass')anchor.children[0].scale.set(1.13,1.32,1.13);
  return hold;
}

export function poseAccessory(rig:VoxelHumanRig,stride:number){
  const arm=rig.armLGroup;
  const hold=rig.hold;
  if(rig.cloud){
    arm.rotation.set(-.45+.045*stride,0,-.68);
    rig.cloud.quaternion.copy(arm.quaternion).invert();
    rig.cloud.children[0].position.y=.59+stride*.28;
    return;
  }
  if(!hold)return;
  arm.rotation.set(-hold.lift-(rig.gripLift??0)+stride*hold.swing,0,-hold.spread);
  const anchor=rig.leftPropAnchor;
  anchor.quaternion.copy(arm.quaternion);
  // Cancel the walking lean as well, leaving the actor's heading intact.
  if(hold===holds.lantern || hold===holds.blue_takeout || hold===holds.milk_tea){
    anchor.quaternion.premultiply(rig.torsoGroup.quaternion);
  }
  anchor.quaternion.invert();
  if(hold.roll)anchor.rotateZ(hold.roll);
  if(hold.pitch)anchor.rotateX(hold.pitch);
  if(hold===holds.obsidian_axe){
    anchor.rotateZ(.35);
    anchor.rotateX(.23+stride*.04);
  }
}

export function updateAtelierPose(rig:VoxelHumanRig, stride:number){
  if(rig.longSkirt){
    rig.legLGroup.rotation.x=-stride*.23;
    rig.legRGroup.rotation.x=stride*.23;
  }
  if(!rig.atelier)return;
  const spread=rig.drapes?.length ? .46 : .23;
  rig.armRGroup.rotation.z=spread;
  rig.armLGroup.rotation.z=-spread;
  poseAccessory(rig,stride);
  updateDrapes(rig);
}

export function updateDrapes(rig:VoxelHumanRig){
  for(const drop of rig.drapes??[]){
    const mount=drop.parent!;
    const arm=mount===rig.armLGroup||mount===rig.armRGroup ? mount :
      rig.armLGroup.getObjectById(mount.id) ? rig.armLGroup : rig.armRGroup;
    drop.quaternion.copy(rig.torsoGroup.quaternion).multiply(arm.quaternion);
    if(mount!==arm) drop.quaternion.multiply(mount.quaternion);
    drop.quaternion.invert();
    drop.rotateX(arm.rotation.x*.18);
    drop.rotateZ(arm.rotation.z*.21);
  }
}
