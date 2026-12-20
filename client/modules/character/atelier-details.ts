import * as T from '../../vendor/three.module.min.js';
import {OutlinedVoxelPart,type VoxelHumanRig} from './voxel-human.ts';
import {FACE_SHAPES,type Appearance,type VoxelStyleId} from './skeleton.ts';

// The outer guards and all nine ribs meet at the brass pin at the local origin.
export function foldingFan(style:VoxelStyleId="outline"){
  const fan=new T.Group();
  const step=Math.PI/12;
  for(let i=-4;i<=4;i++){
    const guard=Math.abs(i)===4;
    const rib=new OutlinedVoxelPart(.12);
    rib.box(0,2.82,0,guard ? .36:.19,5.86,.26,guard?0x293874:0xc38e58);
    rib.box(0,2.08,.16,.21,.26,.13,0xf8d693,false);
    const bone=rib.toGroup(style);
    bone.rotation.z=i*step;
    fan.add(bone);
    if(i===4)continue;
    const paper=new OutlinedVoxelPart(.09);
    const edge=i%2===0;
    for(let k=0;k<6;k++){
      const r=2.48+.55*k;
      const color=k===5?0x293874:k===4?(edge?0x566bd1:0x7897ee)
        :k===0?0xf2d699:edge?0xd8e1ff:0xfffbef;
      paper.box(0,r,0,2*(r+.3)*Math.tan(step/2)+.04,.58,.23,color);
    }
    for(const sign of [-1,1]){
      paper.box(0,3.35,sign*.13,.16,2.24,.12,edge?0x889ede:0xabbfe8,false);
      if(edge)paper.box(0,4.18,sign*.22,.56,.48,.12,0x4251ad,false);
    }
    paper.box(0,5.53,0,1.5,.16,.27,0xffdd86,false);
    const fold=paper.toGroup(style);
    fold.position.z=edge ? .09:.025;
    fold.rotation.z=(i+.5)*step;
    fan.add(fold);
  }
  const pin=new OutlinedVoxelPart(.14);
  pin.box(0,-.16,0,.8,1.38,.64,0x253364);
  pin.box(0,.15,.38,.63,.63,.24,0xffca6a);
  pin.box(0,-1.44,0,.21,1.47,.28,0xd7a951);
  pin.box(0,-2.07,0,.54,.52,.55,0x91e5e9);
  pin.box(0,-2.89,0,.45,1.23,.42,0x526ed9);
  fan.add(pin.toGroup(style));
  return fan;
}

// Retain the stock sleepy iris and lid; place one muted glint below the lash.
export function sleepyEyes(app:Appearance){
  const style=app.voxelStyle??"outline";
  const face=FACE_SHAPES[app.faceShape]??FACE_SHAPES.chibi;
  const part=new OutlinedVoxelPart();
  const y=9.6*face.heightScale*.44;
  for(const dir of [-1,1]){
    const x=dir*2.3*face.widthScale;
    part.box(x,y+.18,4.91,2.39,.32,.1,0x302939,false);
    part.box(x-.37,y-.23,4.88,.39,.36,.1,0xdce3f4,false);
  }
  return part.toGroup(style);
}

export function attachCloud(rig:VoxelHumanRig,app:Appearance){
  const style=app.voxelStyle??"outline";
  const cloud=new OutlinedVoxelPart(.21);
  cloud.box(-.28,4.41,1.4,3.38,2.26,2.03,0xa7c9ff);
  cloud.box(-.29,5.58,1.46,2.17,1.12,1.97,0xc4ddff);
  for(const side of [-1,1]){
    cloud.box(-.28+side*1.72,4.21,1.42,1.06,1.39,1.73,0x91b5f5);
    cloud.box(-.28+side*.62,4.53,2.47,.55,.92,.32,0x364f9e);
    cloud.box(-.32+side*.62,4.79,2.68,.21,.29,.16,0xffffff);
  }
  const spark=cloud.toGroup(style);
  rig.cloud=rig.leftPropAnchor;
  spark.position.set(-1.97,.59,1.19);
  rig.cloud.add(spark);
  const hand=new OutlinedVoxelPart(.18);
  hand.box(-.46,.08,.57,1.88,.81,1.55,new T.Color(app.skin).getHex());
  hand.box(-1.45,.52,.63,.96,.53,.69,new T.Color(app.skin).getHex());
  rig.cloud.add(hand.toGroup(style));
}