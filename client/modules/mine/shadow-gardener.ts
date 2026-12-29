import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder} from "../../engine/voxel-builder.ts";
import type {MineRoom} from "./scene.ts";

export function shadowGardener(parent:T.Group,state:MineRoom["gardenerState"]="lost"){
  function pivot(p:T.Group,x:number,y:number,z:number){
    const g=new T.Group();g.position.set(x,y,z);p.add(g);return g;
  }
  function part(p:T.Group,draw:(box:VoxelBuilder["box"])=>void,glow=0){
    const v=new VoxelBuilder();draw(v.box.bind(v));
    p.add(v.toMesh({castShadow:false,emissive:glow,emissiveIntensity:glow?.83:0}));
  }
  const body=pivot(parent,4.95,0,3.44),head=pivot(body,0,1.42,0);
  const eyes=pivot(head,0,.23,.381),hat=pivot(head,0,.54,0);
  const sides=[-1,1],dark=0x21172d,bone=0xeee0bb;
  part(body,b=>{
    for(let j=0;j<10;j++){
      const w=.63+.48*(1-j/10)**2;
      b(0,.12+j*.115,0,w,.13,w*.74,j%3?0x456257:0x39544d);
      b(0,.26+j*.1,w*.37,.41,.12,.06,j===8?0x815839:0xc1ad80);
    }
    b(.09,.48,.39,.17,.18,.06,0x85674f);
    b(0,1.31,0,.69,.27,.51,state==="loan"?dark:0x778452);
    for(const s of sides)for(let i=0;i<4;i++){
      b(s*(.16+i*.12),.09,.31-i*.07,.095,.18,.17,i%2?0x5b4238:0x78563c);
      if(state==="loan")b(s*(.29+i*.04),1.24-i*.1,.25,.15,.19,.13,dark);
    }
  });
  part(head,b=>{
    b(0,.23,0,.85,.78,.74,0x110e21);
    for(const s of sides)for(let j=0;j<3;j++)for(let i=0;i<7+j;i++){
      b(s*(.38+j*.073+.05*Math.sin(i+j)),.51-i*.109,.32-j*.22,.1,.14,.16,j===1?0xc4ae92:bone);
    }
  });
  part(eyes,b=>{for(const s of sides)b(s*.175,0,0,.073,.216,.036,0xffdc75)},0xffb21a);
  part(hat,b=>{
    for(let j=-7;j<=7;j++){
      const w=.282*Math.sqrt(56-j*j);
      b(0,.008*j,j*.115,w,.108,.12,j%3?0xc29551:0xaa793f);
      for(const s of sides)b(s*w/2,.008*j,j*.115,.09,.13,.12,0x865130);
    }
    for(let j=0;j<5;j++)b(-.038*j,.12+j*.096,0,1.19-.122*j,.104,.94-.091*j,j<2?0x573147:j%2?0xdba75a:0xb88044);
    for(const s of sides)for(let j=0;j<(s<0?8:4);j++)
      b(s*(.89+.04*Math.sin(j)),.02-j*.081,.41,j%3?.042:.136,.09,.063,j%3?0x635034:0x718245);
    for(const x of [-.5,-.27]){
      const y=x+.96;
      b(x,y,.32,.082,.32,.08,bone);
      b(x,y+.14,.32,.29,.105,.27,0xb45037);
      b(x,y+.22,.32,.17,.081,.17,0xd67648);
    }
  });
  const flowers=pivot(hat,.47,.14,.39);
  part(flowers,b=>{
    for(let i=0;i<3;i++){
      const x=.16*i,y=.49-.12*i;
      b(x,y/2,0,.04,y,.045,0x608341);
      b(x,y,0,.19,.071,.065,bone);b(x,y,0,.075,.19,.07,bone);
      b(x,y,.046,.07,.07,.04,0xffad38);
    }
  });
  const arms=sides.map(s=>{
    const arm=pivot(body,s*.39,1.24,0);
    part(arm,b=>{
      b(0,-.21,0,.24,.48,.26,0x567162);
      b(0,-.46,0,.25,.09,.27,0xd6c69d);
      for(let j=-1;j<=1;j++)b(.063*j,-.6,.02,.052,.24-.04*Math.abs(j),.07,0x93603c);
      b(.084,-.52,.08,.12,.069,.064,0x91bd52);
      if(s===1&&state==="returned")for(const d of sides)for(let j=0;j<5;j++)
        b(d*j*.032,-.69-j*.055,0,.05,.068,.05,0xadc2be);
    });return arm;
  });
  const pot=pivot(parent,5.87,0,3.83);
  part(pot,b=>{
    b(0,.17,0,.43,.34,.43,0x964637);b(0,.35,0,.53,.1,.53,0xcf8053);
    for(let i=0;i<8;i++){
      const x=.18*Math.sin(i*2.4),z=.17*Math.cos(i*2.4);
      b(x,.5,z,.043,.34,.04,0x427241);
      b(x,.64+.11*Math.sin(i),z,.22,.12,.19,i%2?0x86c558:0x4c9854);
    }
  });
  // Independent silhouettes: the borrowed one drifts away, the restored one waves first.
  const shadows=Array.from({length:state==="lost"?0:state==="loan"?2:1},(_,i)=>{
    const flat=pivot(parent,4.95,.073+i*.006,3.44);
    flat.rotation.order="YXZ";flat.rotation.x=Math.PI/2;flat.scale.z=.005;
    part(flat,b=>{
      for(let j=0;j<8;j++)b(0,.09+j*.17,0,1.01-.055*j,.18,.4,dark);
      b(0,1.63,0,.94,.74,.4,dark);
      b(0,1.96,0,1.92,.16,.4,dark);b(0,2.2,0,1.08,.42,.4,dark);
      b(.51,1.11,0,.46,.18,.4,dark);
      b(.59,2.38,0,.08,.39,.4,dark);b(.59,2.55,0,.24,.13,.4,dark);
    });
    const hand=pivot(flat,-.34,1.22,0);
    part(hand,b=>{
      b(0,-.42,0,.19,.87,.2,dark);
      b(0,-.87,0,.26,.21,.2,dark);
    });
    return {flat,hand};
  });
  return (t:number)=>{
    const look=(1+Math.sin(t*.92))/2,wave=Math.max(0,Math.sin(t*1.38));
    body.scale.y=(state==="lost"?.81:.98)+.018*Math.sin(t*2);
    body.position.x=4.95+.105*Math.sin(t*.85);
    body.rotation.y=.42-.32*look;
    head.rotation.set(.32-.36*look,-.31*look,.39*look**3-.08);
    eyes.position.x=-.062*Math.sin(t*.92+.58);
    eyes.scale.y=Math.min(1,Math.abs(Math.sin(t*.86))*21+.045);
    hat.rotation.z=-.13;flowers.rotation.z=-.31*look;
    arms[0]!.rotation.z=state==="loan"?-1.88-wave*.76:-.24;
    arms[1]!.rotation.set(-.62-.19*Math.sin(t*3),0,.76);
    shadows.forEach(({flat,hand},i)=>{
      flat.position.x=body.position.x;
      flat.rotation.y=i?.86+.21*Math.sin(t):-.67;
      hand.rotation.z=-.58-1.76*wave;
    });
  };
}
