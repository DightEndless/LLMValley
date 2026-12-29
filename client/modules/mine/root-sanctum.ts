import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand} from "../../engine/voxel-builder.ts";

export function rootSanctum(group:T.Group,v:VoxelBuilder,cleared:boolean){
  const rand=seededRand(739),b=v.box.bind(v);
  const veins=new VoxelBuilder(),lit=veins.box.bind(veins);
  const sap=cleared?0x80ffc7:0xff9841;
  group.add(new T.HemisphereLight(0xbcdfff,0x674153,1.18));
  // A raised basalt fan with pools on either side of the approach.
  for(let i=0;i<35;i++)for(let j=0;j<25;j++){
    const x=.2+i*.4,z=.2+j*.4,r=Math.hypot(x-7,(z-5)*1.56);
    const land=r<5.48+.27*Math.sin(x*2.3+z)||Math.abs(x-7)<1.1&&z<5;
    const y=land?0:-.32;
    b(x,y/2-.52,z,.402,1.04+y,.402,land?[0x35303e,0x383243,0x312c3b][Math.floor(rand()*3)]!:0x154456);
    if(!land&&rand()<.11)lit(x,y+.016,z,.16,.02,.04,0x509caa);
    if(land&&r>4.45&&rand()<.45)b(x,.008,z,.32,.017,.28,0x51424a);
  }
  for(const s of [-1,1]){
    // Ancient feeder roots break through the basalt outside the fighting floor.
    for(let k=0;k<3;k++)for(let i=0;i<34;i++){
      const t=i/33,x=7+s*(1.75+(5.6+k*.82)*t),z=1.54+(3.2*k+.8)*t+.55*Math.sin(t*6+k);
      const y=(1-t)*(4.3+1.42*Math.sin(t*4.3+k*.44))+.19;
      const d=1.19-.89*t;
      b(x,y,z,d,d*.84,d,0x714331);
      lit(x,y+d*.42,z,.33*d,.06,.36*d,cleared?0x98ffae:0xffcb72);
      if(i%3===0){
        b(x+s*.19,y+d*.4,z+.18,.63,.22,.46,cleared?0x448954:0x527349);
        lit(x+s*.21,y+d*.4+.12,z+.24,.21,.09,.18,0x9df093);
      }
    }
    for(let i=0;i<40;i++){
      const x=7+s*(4.78+rand()*2.2),z=rand()*9.54,h=.13+rand()**2*Math.max(.54,5.5-z*.95);
      b(x,h/2-.61,z,.84,h+1.2,.72,0x262134);
      b(x,h,z,.86,.09,.74,cleared?0x417260:0x704446);
    }
    // Three twisting buttress roots on each side; one runs out along the shore.
    for(let k=0;k<3;k++)for(let i=0;i<=42;i++){
      const t=i/42,a=t*8+k*2+s*.52;
      const x=7-1.32*(1-t)**2+s*(.28+4.94*Math.sin(t*1.63)+.83*Math.sin(a)*Math.sin(t*3.14));
      const y=4.48*(1-t)**(s===1?.83:1.45)+.22+.36*Math.cos(a);
      const z=1.31+.6*Math.cos(a)+t*t*(2.33+k*2.29);
      const d=1.07-.85*t;
      b(x,y,z,d,.87*d+.12,d,k===0?0x704033:k===1?0x553044:0x875039);
      b(x-s*d*.26,y+.15*d,z+.41*d,d*.33,d*.58,.24,0xa36743);
      if(i%7<5)lit(x,y+.22*d,z+d*.52,.17,.12,.13,sap);
      if(i%4===0&&i>5&&y>1.42){
        const n=4+Math.floor(rand()*7);
        for(let j=0;j<n;j++)b(x+.13*Math.sin(j*.58),y-.15*j,z+d*.28,.11,.18,.12,0x633431);
        b(x+.13*Math.sin((n-1)*.58),y-.15*n,z+d*.28,.31,.13,.23,cleared?0x89d875:0x739752);
      }
    }
    for(let k=0;k<3;k++)for(let i=0;i<27;i++){
      const t=i/26,x=7+s*(5.9-t*(2.95+k*.86)),z=6.45+k*.57+.32*Math.sin(t*7+k);
      b(x,.064,z,.29,.14,.26,0x774331);
      lit(x,.145,z,.14,.023,.064,sap);
    }
    for(let i=0;i<(cleared?56:15);i++){
      const x=7+s*(3.94+rand()*1.71),z=3.12+rand()*4.3,h=.15+rand()*.37;
      b(x,h/2,z,.1,h,.1,0x4c8760);
      lit(x,h,z,.16,.11,.15,i%3?0xb0efa5:0xfff6d8);
    }
  }
  for(let i=0;i<17;i++){
    const x=5.55+i*.091,y=4.88-i*.047;
    b(x,y,1.82,.41,.45,.51,0x854b35);
    if(cleared)for(const s of [-1,1]){
      const u=7+s*(2.14+.16*i),w=2.3+.48*Math.sin(i*.6);
      const h=.19+rand()*.56;
      b(u,h*.5,w,.088,h,.09,0x527b4a);
      b(u+s*.08,h*.72,w,.22,.11,.16,0x83bc47);
      if(i%3)lit(u,h,w,.14,.14,.14,0xffed95);
    }
  }
  group.add(v.toMesh(),veins.toMesh({emissive:sap,emissiveIntensity:.28}));
  const bud=new VoxelBuilder();
  for(let i=0;i<12;i++)bud.box(.08*Math.sin(i*.57),.13*i,0,.16,.17,.16,0x885630);
  for(let i=-5;i<=5;i++){
    const w=.94-.027*i*i;
    bud.box(0,i*.105,0,w,.125,w,cleared?0x48cc91:0xf28a26);
  }
  for(const s of [-1,1])for(let i=0;i<10;i++){
    const t=i/9,w=.13+.29*Math.sin(Math.PI*t);
    bud.box(s*(.26+t*(cleared?1.13:.29)),.45-(cleared?.82:1.01)*t+.26*Math.sin(t*3),
      .25,w,.22,w,i%3?0x64c675:0xb7eb82);
  }
  const heart=bud.toMesh({emissive:sap,emissiveIntensity:.48});
  heart.position.set(5.48,3.23,2.15);group.add(heart);
  const light=new T.PointLight(sap,21,8);
  light.position.set(5.48,2.01,1.45);group.add(light);
  const spores=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color:sap}),72);
  spores.frustumCulled=false;group.add(spores);
  const m=new T.Matrix4();
  return (t:number)=>{
    const pulse=Math.pow(.5+.5*Math.cos(t*3.3),7);
    light.intensity=8+6*pulse;
    heart.scale.setScalar(1+.052*pulse);
    heart.rotation.z=.047*Math.sin(t*1.4);
    for(let i=0;i<72;i++){
      const a=(i*.618+t*.128)%1,w=.045*Math.sin(a*Math.PI);
      spores.setMatrixAt(i,m.makeScale(w,w*1.47,w).setPosition(7+5*Math.sin(i*7.8+a*.64),a*4.6,4+3*Math.cos(i*3.72)));
    }
    spores.instanceMatrix.needsUpdate=true;
  };
}
