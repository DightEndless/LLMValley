import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";

// The creek spans columns 27–28 here, between the two bridges at rows 22 and 34.
export function makeReflectionFlower(){
  const root=new THREE.Group();
  root.name="reflection-flower";
  root.position.set(28,-.06,27);
  const pads=new VoxelBuilder();
  for(const [cx,cz,r] of [[-.45,.38,.46],[.43,-.46,.43],[.51,.48,.34],[-.57,-.61,.29],[-.27,1.04,.18],[.23,-1.1,.21]]){
    const step=r/5;
    for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
      const d=Math.hypot(i,j);
      if(d>5.1 || (i>0&&j===0))continue;
      const tone=d>4.35?0x368c81:i===0||i===j?0x8ed49e:0x51b798;
      pads.block(cx+i*step,.002,cz+j*step,step,.043,step,tone);
    }
  }
  root.add(pads.toMesh({roughness:.55}));
  const bloom=new THREE.Group();
  root.add(bloom);
  // Three whorls share stepped petal meshes; raised edges catch the light.
  for(const [tier,n] of [8,6,5].entries()){
    const vb=new VoxelBuilder(),u=.057-tier*.009;
    const widths=[1,1,2,2,2,2,2,2,1,0];
    for(const [j,w] of widths.entries()){
      const rise=.009*j+.0027*j*j+tier*(.051+.011*j);
      for(let i=-w;i<=w;i++){
        const edge=Math.abs(i)===w;
        const tone=j>=8?0xfff9ea:edge?0xcdefff:j<4?0x46328e:j<7?0x8071ec:0xe5caff;
        vb.block((i-.5)*u,rise+(edge?.027:0),.102+j*u,u,.107,u+.001,tone);
      }
    }
    const petal=vb.toMesh({roughness:.42,emissive:0xb5acff,emissiveIntensity:.3});
    for(let i=0;i<n;i++){
      const p=petal.clone();
      p.rotation.y=(i+tier*.53)*Math.PI*2/n;
      bloom.add(p);
    }
  }
  const heart=new VoxelBuilder();
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    heart.block(.156*Math.sin(a)-.027,.24,.156*Math.cos(a)-.027,.054,.19+(i%2)*.048,.054,0xffcf60);
  }
  bloom.add(heart.toMesh({emissive:0xffbd43,emissiveIntensity:.85}));
  const dew=new THREE.Mesh(new THREE.OctahedronGeometry(.145),new THREE.MeshStandardMaterial({
    color:0x9fffff,emissive:0x42ddff,emissiveIntensity:.78,roughness:.16,metalness:.18
  }));
  const spark=new THREE.Mesh(new THREE.BoxGeometry(.042,.06,.035),new THREE.MeshBasicMaterial({color:0xffffff}));
  spark.position.set(.048,.045,.074);
  dew.add(spark);
  dew.scale.y=1.48;
  bloom.add(dew);
  const glints=new VoxelBuilder();
  for(let i=0;i<9;i++){
    const a=i*2.4,x=Math.cos(a)*.68,z=Math.sin(a)*.68,y=.19+(i%4)*.21;
    glints.block(x,y,z,.026,.092,.026,0xfff4ae);
    glints.block(x-.027,y+.032,z,.08,.026,.026,0xfff4ae);
  }
  const stars=glints.toMesh({emissive:0xffeea1,emissiveIntensity:1});
  root.add(stars);
  const ring=new THREE.Mesh(new THREE.RingGeometry(.87,.885,48),new THREE.MeshBasicMaterial({
    color:0xc2ffff,transparent:true,opacity:.6,side:THREE.DoubleSide,depthWrite:false
  }));
  ring.rotation.x=-Math.PI/2;
  root.add(ring);
  return {root,update(t:number){
    bloom.position.y=.055+.023*Math.sin(t*1.7);
    dew.position.y=.72+.045*Math.cos(t*2.1);
    dew.rotation.y=t;
    stars.rotation.y=t*.32;
    stars.position.y=.06*Math.sin(t*1.4);
    const f=(t*.42)%1;
    ring.scale.setScalar(.73+f*.39);
    ring.material.opacity=.7*Math.sin(f*Math.PI);
  },dispose(){
    const resources=new Set<THREE.BufferGeometry|THREE.Material>();
    root.traverse(obj=>{
      if(obj instanceof THREE.Mesh){resources.add(obj.geometry);resources.add(obj.material)}
    });
    resources.forEach(r=>r.dispose());
  }};
}
