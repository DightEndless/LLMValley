import * as T from "../../client/vendor/three.module.min.js";
import type {Season,WeatherType} from "../../src/types.ts";

export type Climate={season:Season;weather:WeatherType;festival:string|null;outdoors:boolean};
const turf={spring:0x95c859,summer:0x58b56b,autumn:0xe7ae51,winter:0xe1f4ff};

// One batch for the whole window, independent of the resident's pose.
export function valleyAir(scene:T.Scene,key:T.DirectionalLight){
  const batch=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),48);
  batch.frustumCulled=false;
  batch.visible=false;
  scene.add(batch);
  const part=new T.Object3D(),paint=new T.Color();
  let count=0;
  function voxel(x:number,y:number,z:number,w:number,h:number,angle:number,color:number){
    part.position.set(x,y,z);
    part.scale.set(w,h,.012);
    part.rotation.z=angle;
    part.updateMatrix();
    batch.setMatrixAt(count,part.matrix);
    batch.setColorAt(count++,paint.setHex(color));
  }
  return (sky:Climate|null,t:number,h:number,base:number,inside:boolean,held:boolean,grass?:T.Mesh)=>{
    if(grass)grass.material.color.setHex(turf[sky?.season??"spring"]);
    const outside=sky?.outdoors && !inside;
    const weather=outside?sky.weather:"sunny";
    const rain=weather==="rain"||weather==="storm",snow=weather==="snow";
    key.intensity=rain?.77:weather==="cloudy"?.94:1.18;
    key.color.setHex(rain||snow||weather==="cloudy"?0xd4e4ff:0xfff4dd);
    count=0;
    if(outside && !held){
      const fall=sky.season==="autumn", spring=sky.season==="spring";
      const n=rain?(weather==="storm"?27:17):snow?16:fall||spring?6:0;
      for(let i=0;i<n;i++){
        const a=(i*.618+t*(rain?1.64:snow?.33:.24))%1;
        const x=((i*.373+.14)%1-.5)*1.06+(rain?.16*(.5-a):.06*Math.sin(i+t*2));
        const z=(i%4)*.12-.23;
        const s=Math.min(1,a*9,(1-a)*8);
        const color=rain?0x72bced:snow?0xf2fcff:fall?(i%2?0xd86727:0xffb830):0xff97b6;
        voxel(x,.05+(1-a)*1.05,z,(rain?.009:snow?.022:.037)*s,
          (rain?.07:.021)*s,rain?-.15:t*2+i,color);
      }
    }
    if(sky?.festival && !inside && !held){
      for(const side of [-1,1]){
        const x=side*.48;
        voxel(x,.45,-.19,.018,.9,0,0xab6636);
        voxel(x,.91,-.19,.04,.04,.78,0xffbf42);
      }
      for(let i=0;i<7;i++){
        const x=(i-3)*.137,y=.78+.45*x*x;
        voxel(x,y,-.19,.145,.012,x*.82,0x9d6239);
        voxel(x,y-.046,-.19,.082,.082,x*.82+.1*Math.sin(i+3*t),[0xef6060,0xffc84b,0x39bfae][i%3]!);
      }
    }
    batch.visible=count>0;
    if(!count)return;
    batch.position.y=base;
    batch.scale.setScalar(h);
    batch.count=count;
    batch.instanceMatrix.needsUpdate=true;
    batch.instanceColor!.needsUpdate=true;
  };
}
