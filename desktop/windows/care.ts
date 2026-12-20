import {VoxelBuilder} from "../../client/engine/voxel-builder.ts";
import * as T from "../../client/vendor/three.module.min.js";
import {restMesh} from "../../client/modules/character/life-motion.ts";

export function careProps(scene:T.Scene){
  const props=new Map<string,T.Object3D>();
  function make(key:string){
    if(key==="sit" || key==="wait")return restMesh("stool");
    const b=new VoxelBuilder();
    if(key==="umbrella"){
      b.box(0,-.42,-.23,.022,.78,.022,0x995732);
      for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
        const r=Math.hypot(i,j);
        if(r>6.4)continue;
        const tone=(Math.floor(Math.atan2(i,j)*4/Math.PI)&1)?0xffad50:0xffdf85;
        b.box(i*.085,-.026*Math.floor(r),j*.085,.085,.062,.085,r>5.7?0xe47534:tone);
      }
      b.box(0,.04,0,.05,.07,.05,0xa15331);
    }else if(key==="flower"){
      b.box(0,-.08,0,.019,.2,.02,0x52903e);
      b.box(.03,-.085,0,.055,.035,.026,0x8dc743);
      for(let i=0;i<6;i++)b.box(.055*Math.cos(i*Math.PI/3),.055*Math.sin(i*Math.PI/3),0,.058,.058,.04,i%2?0xff7796:0xffadc2);
      b.box(0,0,.025,.06,.06,.04,0xffcb43);
    }else if(key==="quilt"){
      b.box(0,0,0,.56,.14,.53,0x61bac0);
      b.box(-.24,.01,0,.085,.16,.54,0xffefcd);
      for(let i=0;i<3;i++)for(let j=-1;j<=1;j++)
        b.box(-.11+i*.15,.074,j*.16,.056,.012,.056,0xffefcd);
    }else if(key==="water"){
      b.box(0,0,0,.14,.15,.14,0xffedd1);
      b.box(0,.076,0,.12,.01,.12,0x73cdf4);
      b.box(.09,0,0,.05,.09,.025,0xf7c08a);
    }else if(key==="wipe"){
      b.box(0,0,0,.2,.105,.04,0xfff9db);
      b.box(-.065,0,.021,.02,.105,.006,0x77bee3);
    }else{
      const heart=key==="hug"||key==="meal"||key==="night";
      const lines=heart?["0110110","1111111","1111111","0111110","0011100","0001000"]:
        ["0001000","0001000","0011100","1111111","0011100","0001000","0001000"];
      lines.forEach((line,y)=>[...line].forEach((v,x)=>{
        if(v==="1")b.box((x-3)*.023,(3-y)*.023,0,.024,.024,.028,heart?0xff647d:0xffba2a);
      }));
    }
    return b.toMesh();
  }
  let current:T.Object3D|undefined;
  return (key:string,t:number,h:number,base:number,x:number,facing:number)=>{
    if(current)current.visible=false;
    const span=key==="umbrella"?10:key==="quilt"||key==="wait"||key==="sit"?7:key==="flower"?4:1.7;
    if(t>=span || !["sit","wait","umbrella","flower","quilt","water","wipe","meal","night","hug","cheer","praise","five"].includes(key))return;
    if(!props.has(key)){
      const item=make(key);props.set(key,item);scene.add(item);
    }
    current=props.get(key)!;
    const s=T.MathUtils.smoothstep(Math.min(t,span-t),0,.32);
    current.visible=true;
    current.scale.setScalar(h*s);
    let dx=.36,y=.84+.1*t,z=.18;
    switch(key){
      case "umbrella":dx=0;y=1.19;z=-.04;break;
      case "flower":dx=.18;y=.81+.01*Math.sin(4*t);z=.22;break;
      case "night":dx=-.85;y=.83+.05*t;z=0;break;
      case "quilt":dx=-.28;y=.415+.07*(1-s);z=0;break;
      case "water":dx=.19;y=.46;z=.36;break;
      case "wipe":dx=.13*Math.sin(7*t);y=.79;z=.35;break;
      case "wait":case "sit":dx=key==="wait"?-.29:.4;y=0;z=.05;current.scale.multiplyScalar(.69);break;
    }
    current.position.set(x+h*dx,base+h*y,h*z);
    current.rotation.y=key==="flower"?facing:0;
  };
}
