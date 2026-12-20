import * as T from "../../vendor/three.module.min.js";
import type { VoxelHumanRig } from "./voxel-human.ts";

type Zone = "hair"|"hem"|"wings"|"tail"|"tassel"|"fins"|"mantle";
type Joint = Zone|"wingLeft"|"wingRight"|"lap"|"finLeft"|"finRight";
const smooth = T.MathUtils.smoothstep;

// Each frame of reference has one palette shared by the coloured surface and
// stencil outline. Fixed vertices stay on bone zero (face, bodice, straps).
function bindFrame(frame:T.Object3D, fallback:Zone) {
  const fixed = new T.Bone();
  const bones = [fixed];
  const joints = new Map<Joint,T.Bone>();
  function joint(key:Joint,x=0,y=0,z=0) {
    let bone = joints.get(key);
    if (!bone) {
      bone = new T.Bone();
      bone.name = "follow:"+key;
      bone.position.set(x,y,z);
      fixed.add(bone);
      joints.set(key,bone);
      bones.push(bone);
    }
    return bones.indexOf(bone);
  }

  const surfaces:T.Mesh[] = [];
  const point = new T.Vector3();
  frame.updateWorldMatrix(true,true);
  const inverse = frame.matrixWorld.clone().invert();
  function bind(mesh:T.Mesh, zone:Zone) {
    const geo = mesh.geometry;
    const pos = geo.getAttribute("position");
    const sections: [number, Zone|""][] = mesh.userData.sections ?? [];
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (!sections.length && (zone==="hair" || zone==="hem") && geo.boundingBox!.min.y>-.6) return;
    const local = inverse.clone().multiply(mesh.matrixWorld);
    const ids = new Uint16Array(pos.count*4), weights = new Float32Array(pos.count*4);
    let section=0, region:Zone=zone, moving=false;
    for(let i=0;i<pos.count;i++) {
      while(section<sections.length && sections[section]![0]<=i) region=sections[section++]![1] || zone;
      const {x,y,z}=point.fromBufferAttribute(pos,i).applyMatrix4(local);
      const side = x<0 ? -1 : 1;
      let weight=0, index=0;
      switch(region) {
        case "hair":
          weight=smooth(-y,.4,10);
          if(weight) index=joint("hair",0,0,-3);
          break;
        case "tail":
          weight=smooth(Math.hypot(x,z+2.6),.5,9);
          if(weight) index=joint("tail",0,0,-2.6);
          break;
        case "wings":
          weight=smooth(Math.abs(x),1.7,6.8);
          if(weight) index=joint(side<0?"wingLeft":"wingRight",side*2,6,-3);
          break;
        case "fins":
          weight=smooth(Math.abs(x),4.5,7);
          if(weight) index=joint(side<0?"finLeft":"finRight",side*4.7,4,0);
          break;
        case "tassel":
          weight=smooth(11.5-y,0,2.5);
          if(weight) index=joint("tassel",side*4.6,11,0);
          break;
        case "mantle":
          weight=smooth(7-y,.4,10);
          if(weight) index=joint("mantle",0,7,-3);
          break;
        case "hem":
          weight=smooth(-y,.15,3.1);
          if(weight) index=joint(z>0?"lap":"hem");
          break;
      }
      if(weight) moving=true;
      ids[4*i+1]=index;
      weights[4*i]=1-weight;
      weights[4*i+1]=weight;
    }
    if (!moving) return;
    geo.setAttribute("skinIndex",new T.Uint16BufferAttribute(ids,4));
    geo.setAttribute("skinWeight",new T.Float32BufferAttribute(weights,4));
    surfaces.push(mesh);
  }
  for(const child of frame.children) {
    if(child instanceof T.Mesh) bind(child,fallback);
    else if(child.userData.flex) {
      for(const surface of child.children) if(surface instanceof T.Mesh) bind(surface,child.userData.flex);
    }
  }
  if(!surfaces.length) return;
  frame.add(fixed);
  frame.updateWorldMatrix(true,true);
  const skeleton = new T.Skeleton(bones);
  for(const mesh of surfaces) {
    const skin = new T.SkinnedMesh(mesh.geometry,mesh.material);
    T.Mesh.prototype.copy.call(skin,mesh,false);
    skin.bind(skeleton,mesh.matrixWorld);
    skin.frustumCulled=false;
    mesh.parent!.add(skin);
    mesh.removeFromParent();
  }
  return {joints,skeleton};
}

export function bindFollow(rig:VoxelHumanRig) {
  const head = bindFrame(rig.headGroup.children[0]!,"hair");
  const body = bindFrame(rig.torsoGroup.children[0]!,"hem");
  const hair=head?.joints.get("hair"), tassel=head?.joints.get("tassel");
  const tail=body?.joints.get("tail"), mantle=body?.joints.get("mantle");
  const hem=body?.joints.get("hem"), lap=body?.joints.get("lap");
  const pairs = ([-1,1] as const).map(side=>({
    side,wing:body?.joints.get(side<0?"wingLeft":"wingRight"),
    fin:head?.joints.get(side<0?"finLeft":"finRight"),
  }));
  const tailTempo = rig.tailKind==="cat" ? 3.35 : rig.tailKind==="fox" ? 2.46 : 1.88;
  const sweep = rig.tailKind==="whale" ? .26 : rig.tailKind==="fox" ? .22 : .15;
  let inertia=0, trail=0, last=0, stride=0;
  function sample(t:number,swing:number,pace:number,turn:number,drop:number) {
    // First-order lag in seconds, not frames. Reset on a discontinuous seek.
    const dt=t-last;
    const blend=(speed:number)=>dt<0 || dt>.32 ? 1 : 1-Math.exp(-dt*speed);
    inertia+=(turn-inertia)*blend(7);
    trail+=(inertia-trail)*blend(5);
    stride+=(swing-stride)*blend(10);
    last=t;
    const sway=.031*Math.sin(t*2.16)+.114*stride-.31*trail;
    const lean=rig.torsoGroup.rotation.x;
    const lift=Math.min(.24,drop/rig.hipY*.69);
    if(hair) {
      hair.rotation.set(.042+.115*pace+.026*Math.sin(t*2.62)-.64*rig.headGroup.rotation.x,
        -.36*rig.headGroup.rotation.y-.18*inertia, .68*sway);
      hair.position.y = drop*.76;
      hair.scale.y=1;
    }
    if(tassel) tassel.rotation.set(.12*pace+.07*Math.sin(t*3.1),0,sway*2.35);
    if(tail) {
      const beat = t*tailTempo;
      tail.rotation.set(.095+.075*Math.sin(beat+.45)+.1*pace+lift-.36*lean,
        sweep*Math.sin(beat)+.26*stride-.44*trail,
        (rig.tailKind==="cat" ? .18 : .069)*Math.sin(beat-.7));
    }
    if(mantle) mantle.rotation.set(.04+.14*pace-.46*lean,0,sway);
    for(const {wing,fin,side} of pairs) {
      if(wing) wing.rotation.set(.035*Math.sin(t*1.93),
        side*(.095+.089*Math.sin(t*2.05)+.15*pace+.18*lean)+.14*inertia,
        side*(.042*Math.sin(t*2.05+.77)+.058*pace));
      if(fin) fin.rotation.set(0,.09*side*pace,side*(.09*Math.sin(t*3.12)+.107*stride+.14*lean));
    }
    const cloth=.026*Math.sin(t*2.14)+.085*stride-.17*inertia;
    // A turning hem sweeps farther under the tilted town camera. Gather
    // only the hanging portion; never shrink the bodice or move the feet.
    const gather=rig.longSkirt ? .053+.44*Math.abs(cloth) : 0;
    if(hem) {
      hem.rotation.set(.13*pace-.74*lean,0,cloth);
      hem.scale.y=1-lift-gather;
    }
    if(lap) {
      lap.rotation.set(-.19*pace-.78*lean,0,cloth);
      lap.scale.y=1-lift-gather;
    }
    for(const drop of rig.drapes??[]) {
      drop.rotateX(.095*pace+.055*Math.sin(t*2.61));
      drop.rotateZ(cloth);
    }
    if(rig.cloud) rig.cloud.children[0]!.position.y += .33*Math.sin(t*2.47);
  }
  function sit(amount:number) {
    if(hem) hem.scale.y*=1-.54*amount;
    if(lap) {
      lap.rotation.x-=1.21*amount;
      lap.scale.y*=1-.25*amount;
    }
    if(tail) tail.rotation.x+=.42*amount;
    if(hair) hair.scale.y=1-.23*amount;
  }
  return {sample,sit,dispose(){head?.skeleton.dispose();body?.skeleton.dispose();}};
}
