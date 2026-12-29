import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";

// Model-space pivots: keep the original voxel coordinates when separating joints.
export function rootMonster(id:"root_serpent"|"boss_tide_root"){
  const root=new THREE.Group(), body=new THREE.Group();
  root.add(body);
  let vb=new VoxelBuilder();
  function joint(parent:THREE.Group,x:number,y:number,z:number){
    const part=new THREE.Group();
    part.position.set(x,y,z);
    const mesh=vb.toMesh({castShadow:true,receiveShadow:true,roughness:.78});
    mesh.position.set(-x,-y,-z);
    part.add(mesh);
    parent.add(part);
    vb=new VoxelBuilder();
    return part;
  }
  // Relative to actual counter contact, in choreography seconds.
  const ease=(t:number,a:number,b:number)=>THREE.MathUtils.smoothstep(t,a,b);
  if(id==="root_serpent"){
    // 根须水蛇：盘曲翠褐藤蔓蛇身 + 叶片颈领 + 琥珀亮眼
    vb.block(-0.48, 0, -0.44, 0.96, 0.28, 0.88, 0x3b6b4c, { skipBottom: true });
    vb.block(-0.34, 0.28, -0.28, 0.68, 0.36, 0.56, 0x4d875c);
    joint(body,0,0,0);
    vb.block(-0.24, 0.46, -0.14, 0.48, 0.70, 0.44, 0x5c3e26);
    vb.block(-0.32, 0.88, -0.06, 0.64, 0.14, 0.38, 0x62d98e); // 叶片颈领
    const neck=joint(body,0,.54,.02);
    vb.block(-0.26, 1.02, -0.04, 0.52, 0.36, 0.54, 0x447a54);
    vb.block(-0.18, 1.16, 0.48, 0.11, 0.11, 0.08, 0xffe46b);
    vb.block(0.07, 1.16, 0.48, 0.11, 0.11, 0.08, 0xffe46b);

    for(const x of [-.17,.11])vb.block(x,1, .40,.06,.13,.07,0xfff3ce);
    const head=joint(neck,0,1.05,.1);
    head.position.sub(neck.position);
    vb.block(-.21,.92,.1,.42,.1,.39,0x83ac66);
    vb.block(-.17,1,.14,.34,.025,.33,0xba5152);
    const jaw=joint(head,0,1,.11);
    jaw.position.set(0,-.05,.01);
    root.userData.attack=(t:number,hit:number,reduced:boolean,death=0)=>{
      const snap=ease(t,-.26,0)*(1-ease(t,.09,.65));
      const coil=ease(t,-.91,-.36)*(1-ease(t,-.26,0));
      const sway=Math.sin(t*4)*(1-snap);
      neck.rotation.x=.09*sway+(reduced?.24:.99)*snap-.61*coil-.38*hit+1.46*death;
      neck.rotation.z=.13*sway;
      neck.scale.y=1+.47*snap-.16*coil-.46*death;
      head.rotation.x=-.83*neck.rotation.x-.27*coil;
      jaw.rotation.x=.69*ease(t,-.52,-.13)*(1-ease(t,-.06,.05));
    };
  }else{
    body.scale.setScalar(1.42);
    // 潮根守卫（BOSS）：盘根巨木守卫 + 胸口潮汐水核 + 青苔双肩
    vb.block(-0.52, 0, -0.34, 0.38, 0.58, 0.68, 0x47301e, { skipBottom: true });
    vb.block(0.14, 0, -0.34, 0.38, 0.58, 0.68, 0x47301e, { skipBottom: true });
    joint(body,0,0,0);
    vb.block(-0.62, 0.58, -0.42, 1.24, 0.86, 0.84, 0x5c3e26);
    vb.block(-0.22, 0.82, 0.38, 0.44, 0.38, 0.12, 0x4ce8e0); // 潮汐水核


    for(const s of [-1,1])vb.box(s*.57,.95,.42,.075,.76,.09,0x49c8ae);
    const trunk=joint(body,0,.58,0);
    for(const s of [-1,1])for(let j=0;j<3;j++)
      vb.box(s*(.25+j*.12),2.10+.12*j,0,.20,.17,.19,0x72b742);
    vb.block(-.32,1.4,-.28,.64,.52,.56,0x4d3420);
    vb.block(-.42,1.88,-.34,.84,.20,.68,0x4a9454);
    for(const x of [-.18,.06])vb.block(x,1.62,.26,.12,.12,.08,0x7ef7ff);
    const head=joint(trunk,0,1.44,0);
    head.position.sub(trunk.position);
    const arms=[1,-1].map(s=>{
      vb.block(s*.74-.14, 0.52, -0.22, 0.28, 0.82, 0.44, 0x4b7d48);
        vb.box(s * .76, 1.40, 0, .52, .35, .60, 0x59943a);
        vb.box(s * .84, .82, .14, .31, .55, .39, 0x78512b);
        vb.box(s * .84, .60, .25, .40, .30, .45, 0x336449);
        for (let j = 0; j < 3; j++) {
          vb.box(s * (.60 + j * .15), 1.64, 0, .12, j === 1 ? .50 : .32, .18, 0x6aeacb);
        }

      const arm=joint(trunk,s*.74,1.32,0);
      arm.position.sub(trunk.position);
      return arm;
    });
    root.userData.attack=(t:number,hit:number,reduced:boolean,death=0)=>{
      const load=ease(t,-.98,-.32)*(1-ease(t,-.26,.02));
      const slam=ease(t,-.26,.03)*(1-ease(t,.2,.88));
      const breathe=.06*Math.sin(3*t);
      trunk.rotation.x=breathe-.22*load+(reduced?.12:.49)*slam-.25*hit+.93*death;
      trunk.rotation.y=.52*load-.41*slam;
      head.rotation.y=-.8*trunk.rotation.y;
      head.rotation.x=.14-.66*trunk.rotation.x;
      arms[0]!.rotation.x=-.3-breathe-2.31*load-1.38*slam;
      arms[0]!.rotation.z= .21+.42*load-.52*slam+.68*death;
      arms[1]!.rotation.x=-.28+breathe-.54*load+.91*slam;
      arms[1]!.rotation.z=-.18-.46*slam-.68*death;
    };
  }
  return root;
}
