import {landscape} from "./landscape.ts";
import {cottage,quilt} from "./cottage.ts";
import {VoxelBuilder,seededRand} from "../../client/engine/voxel-builder.ts";
import {appendFurniture,type InteriorBlueprint} from "../../client/modules/interior/scene.ts";
import {marketStall,parkBench} from "../../client/modules/town/public-space.ts";
import {plant} from "../../client/modules/props/field-plants.ts";
import {buildAnimalRig} from "../../client/modules/props/farm-animals.ts";
import {mineMinerals} from "../../client/modules/mine/diorama.ts";
import {appendTownTile} from "../../client/modules/town/blocks.ts";
import * as T from "../../client/vendor/three.module.min.js";
import {createVoxelTool} from "../../client/modules/character/voxel-mascots.ts";
import {labels,workKind,toolEffect} from "../../client/modules/character/work-motion.ts";
import {heldMeal,mealPose} from "../../client/modules/character/life-motion.ts";
import type {VoxelHumanRig} from "../../client/modules/character/voxel-human.ts";

const cube=new T.BoxGeometry();
const paints=new Map<number,T.MeshLambertMaterial>();
export function dailyScene(key:string,rig:VoxelHumanRig,mealId?:string){
  const root=new T.Group();
  if((workKind(key)&&key!=="fish")||key==="shop")root.add(landscape(key));
  let grass:T.Mesh|undefined;
  const wood=0x995433,honey=0xe7aa60,cream=0xffefc6,leaf=0x669c41;
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
    if(!paints.has(color))paints.set(color,new T.MeshLambertMaterial({color}));
    const mesh=new T.Mesh(cube,paints.get(color));
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    root.add(mesh);
    return mesh;
  }
  const localMaterials:T.MeshBasicMaterial[]=[];
  const updates:((t:number,p:number,reveal:number)=>void)[]=[];
  function heldStick(width:number){
    const stick=box(0,0,0,width,1,width,wood);
    const axis=new T.Vector3(0,1,0),hand=new T.Vector3(),direction=new T.Vector3();
    return (tip:T.Vector3)=>{
      root.worldToLocal(rig.toolAnchor.getWorldPosition(hand));
      direction.subVectors(tip,hand);
      stick.position.lerpVectors(hand,tip,.38);
      stick.scale.y=direction.length()*1.24;
      stick.quaternion.setFromUnitVectors(axis,direction.normalize());
    };
  }
  const kind=key==="fish"?undefined:workKind(key);
  const tool=kind?createVoxelTool(labels[kind],"outline",true):key==="eat"?heldMeal(mealId?mealPose(mealId):"apple",mealId):null;
  if(tool){
    rig.toolAnchor.add(tool);
  }
  const effect=kind && tool && kind!=="water"?toolEffect(tool,kind):undefined;
  // The desktop plot is beside the resident. Capture each release in plot
  // coordinates so lifting the can cannot pull falling drops back up.
  if(kind==="water" && tool){
    const drops=Array.from({length:14},(_,i)=>({
      mesh:box(0,0,0,.021,.034,.021,i%2?0x87edff:0x299fea),
      from:new T.Vector3(),cycle:-1
    }));
    let cycle=0,lastPhase=0;
    updates.push((_,p,reveal)=>{
      if(p<lastPhase)cycle++;
      lastPhase=p;
      for(const [i,d] of drops.entries()){
        const age=(p-.32-i*.029)/.17;
        d.mesh.visible=age>=0 && age<1 && reveal>.9;
        if(!d.mesh.visible)continue;
        if(d.cycle!==cycle){
          root.worldToLocal(tool.localToWorld(d.from.set(0,2.4,5.3)));
          d.cycle=cycle;
        }
        const x=.145+.145*(cycle%3)+.048*Math.sin(i*4);
        const z=.064+.097*Math.cos(i*3);
        d.mesh.position.set(T.MathUtils.lerp(d.from.x,x,age),
          T.MathUtils.lerp(d.from.y,.085,age*age),T.MathUtils.lerp(d.from.z,z,age));
      }
    });
  }
  function lamp(x:number,y:number,z:number){
    box(x,y+.09,z,.11,.15,.11,0xffce54);
    for(const dy of [.02,.17])box(x,y+dy,z,.14,.033,.14,wood);
    box(x,y+.21,z,.05,.05,.05,honey);
    box(x,y+.09,z+.058,.046,.084,.01,0xfff9ac);
  }
  function place(v:VoxelBuilder,x:number,y:number,z:number,scale:number){
    const mesh=v.toMesh();
    mesh.position.set(x,y,z);
    mesh.scale.setScalar(scale);
    root.add(mesh);
    return mesh;
  }
  function furniture(type:"bed"|"table"|"anvil",w:number,h:number){
    const v=new VoxelBuilder();
    const door={x:0,y:0};
    const bp:InteriorBlueprint={id:"house",name:"",parentMap:"farm",buildingId:"house",theme:"library",
      width:4,height:4,door,outsideDoor:{...door,map:"farm"},floor:"wood",wallColor:"#ffffff",furniture:[]};
    appendFurniture(v,v,v,{id:type,type,x:-w/2,y:-h/2,w,h},bp,seededRand(11));
    return v;
  }
  if(key==="sleep"){
    const bed=place(furniture("bed",1.7,3.25),0,-.052,0,.4);
    bed.rotation.y=Math.PI/2;
    const cover=quilt();
    root.add(cottage(key),cover);
    updates.push(t=>cover.position.y=.009*Math.sin(t*1.6));
    lamp(-.53,.522,-.45);
  }else if(key==="eat"||key==="journal"||key==="craft"||key==="tv"||key==="cook"){
    if(key!=="craft"&&key!=="tv"&&key!=="cook")place(furniture("table",1.55,1.12),.25,0,.24,.405);
    if(key!=="craft")root.add(cottage(key));
    const boards=new VoxelBuilder();
    for(let x=-2;x<2;x++)for(let z=-1;z<2;z++)appendTownTile(boards,x,z,"wood_deck","spring");
    place(boards,0,-.035,-.08,.31);
    if(key==="cook"){
      // Cozy cottage stove counter + glowing burner + sizzling skillet + stirring spatula + rising steam
      box(.30,.17,.22,.46,.34,.34,0x8b5634);
      box(.30,.35,.22,.50,.04,.38,cream);
      box(.24,.15,.395,.22,.16,.02,0x2f353f); // oven door
      box(.24,.20,.41,.14,.02,.02,0xd8dde6);  // oven handle
      box(.42,.17,.395,.10,.18,.02,0x6e4124); // cabinet drawer
      box(.24,.385,.22,.20,.025,.20,0x2c3038); // burner grate
      const emberMat=new T.MeshBasicMaterial({color:0xff7b29});
      localMaterials.push(emberMat);
      const ember=new T.Mesh(cube,emberMat);
      ember.position.set(.24,.392,.22); ember.scale.set(.12,.018,.12); root.add(ember);
      // Cast-iron skillet + sizzling golden dish
      box(.24,.418,.22,.22,.038,.22,0x343a44);
      box(.10,.428,.22,.11,.02,.032,0x343a44); // pan handle toward resident
      const food=box(.24,.442,.22,.14,.026,.12,0xe8a146);
      // Spice jars on the right corner of counter
      box(.46,.40,.14,.05,.06,.05,0xd9534f);
      box(.46,.40,.24,.05,.06,.05,0x64b566);
      const spatula=heldStick(.022), tip=new T.Vector3(.24,.455,.22);
      const puffs=Array.from({length:4},()=>box(.24,.46,.22,.028,.028,.028,0xfffbf0));
      updates.push(t=>{
        const stir=t*4.4;
        tip.set(.24+.045*Math.cos(stir),.455+.022*Math.max(0,Math.sin(stir*2)),.22+.035*Math.sin(stir));
        spatula(tip);
        food.position.y=.442+.008*Math.max(0,Math.sin(stir*2));
        emberMat.color.setHex(Math.sin(t*7)>0?0xff8c32:0xff5e1a);
        for(let i=0;i<puffs.length;i++){
          const p=(t*.75+i/puffs.length)%1;
          puffs[i]!.position.set(.24+.035*Math.sin(p*8+i),.47+p*.24,.22+.02*Math.cos(p*6+i));
          puffs[i]!.scale.setScalar(.038*(1-p*.85));
        }
      });
    }else if(key==="tv"){
      // Low wooden stand + retro voxel TV angled toward the seated resident
      const tvGroup=new T.Group();
      tvGroup.position.set(.33,0,.25);
      tvGroup.rotation.y=-2.25;
      root.add(tvGroup);
      const tvBox=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>{
        if(!paints.has(color))paints.set(color,new T.MeshLambertMaterial({color}));
        const m=new T.Mesh(cube,paints.get(color));
        m.position.set(x,y,z);m.scale.set(w,h,d);tvGroup.add(m);return m;
      };
      tvBox(0,.12,0,.36,.20,.24,wood);
      tvBox(0,.235,0,.40,.03,.27,honey);
      tvBox(0,.39,0,.34,.27,.22,0x5a3a26);
      tvBox(-.03,.39,.105,.24,.19,.02,0x242a34);
      const screenMat=new T.MeshBasicMaterial({color:0x7fd8ff});
      localMaterials.push(screenMat);
      const screen=new T.Mesh(cube,screenMat);
      screen.position.set(-.03,.39,.116);
      screen.scale.set(.21,.16,.012);
      tvGroup.add(screen);
      // Tuning dials on right side of TV front
      tvBox(.125,.43,.112,.032,.032,.02,cream);
      tvBox(.125,.36,.112,.032,.032,.02,honey);
      // The viewer sees the rear cabinet while the resident sees the screen.
      tvBox(0,.39,-.12,.297,.217,.028,0xa55d37);
      for(let i=-3;i<=3;i++)tvBox(i*.031,.407,-.14,.015,.104,.019,0x48292c);
      tvBox(0,.314,-.14,.134,.032,.017,cream);
      tvBox(0,.521,0,.352,.026,.234,0xd88946);
      tvBox(0,.136,-.12,.325,.125,.02,0xba6943);
      tvBox(0,.139,-.139,.074,.025,.024,honey);
      tvBox(.176,.393,0,.022,.206,.164,0xa55d37);
      for(let i=-2;i<=2;i++)tvBox(.19,.40,i*.028,.012,.09,.012,0x48292c);
      const glow=new T.PointLight(0x88ccff,0,.92,1.6);
      glow.position.set(0,.43,.21);
      tvGroup.add(glow);
      // Rabbit-ear antenna
      const antL=tvBox(-.04,.59,0,.016,.14,.016,0xb8c2cc);
      antL.rotation.z=.38;
      const antR=tvBox(.04,.59,0,.016,.14,.016,0xb8c2cc);
      antR.rotation.z=-.38;
      const glowColors=[0x7fd8ff,0x9be7c4,0xffe08a,0xa8c7ff];
      updates.push(t=>{
        const idx=Math.floor(t*1.2)%glowColors.length;
        screenMat.color.setHex(glowColors[idx]!);
        glow.color.copy(screenMat.color);
        glow.intensity=(.084+.022*Math.sin(t*6))*root.scale.y**1.6;
        glow.distance=root.scale.y*.98;
      });
    }else if(key==="eat"){
      box(.39,.34,.26,.14,.034,.14,cream);
      box(.39,.393,.26,.092,.1,.092,0x53acb4);
      box(.39,.445,.26,.071,.01,.071,wood);
      for(let i=0;i<3;i++){
        const puff=box(.39,0,.26,.023,.04,.024,0xfff9ec);
        updates.push(t=>{
          const p=(t*.65+i/3)%1;
          puff.position.set(.39+.025*Math.sin(p*7),.46+p*.2,.26);
          puff.scale.setScalar(.035*(1-p));
        });
      }
    }else if(key==="journal"){
      box(.21,.336,.25,.31,.025,.21,0x38655f);
      for(const x of [.136,.284])box(x,.357,.25,.14,.022,.19,cream);
      const pen=heldStick(.018),tip=new T.Vector3(.16,.369,.25);
      updates.push(t=>pen(tip.setX(.16+.042*Math.sin(t*6))));
      lamp(.435,.32,.13);
    }else{
      place(furniture("anvil",1,1),.25,0,.23,.475);
      box(.26,.45,.23,.12,.035,.071,0xff9b3b);
      const handle=heldStick(.035),hammer=box(.26,.51,.23,.112,.09,.099,0x59617a);
      const sparks=Array.from({length:6},(_,j)=>box(0,0,0,.02,.02,.02,j%2?0xffc641:0xff702c));
      updates.push(t=>{
        const age=((t+.325)%.65)/.34;
        for(const [j,spark] of sparks.entries()){
          spark.visible=age<1;
          if(!spark.visible)continue;
          spark.position.set(.26+Math.cos(j*2.4)*.19*age,
            .46+(.12+.043*(j%3))*4*age*(1-age),.23+Math.sin(j*2.4)*.16*age);
          spark.scale.setScalar(.032*(1-age));
        }
        hammer.position.y=.512+.19*(.5+.5*Math.cos(t*4*Math.PI/1.3));
        handle(hammer.position);
      });
    }
  }else if(key==="mine"){
    box(0,-.04,0,1.21,.08,.57,0x514964);
    const ore=new VoxelBuilder();
    const minerals=mineMinerals(ore,ore,0x635e77,true,seededRand(202));
    minerals.cluster(0,0,1.19,0x47d3ff);
    minerals.rock(-.54,0,.52,.53,.43,.45,0x77728a);
    place(ore,.35,.05,-.055,.33);
    lamp(-.505,0,.2);
  }else if(key==="shop"){
    const stand=new VoxelBuilder();
    marketStall(stand,stand,0,-.76,0xdb5144,false,"produce");
    place(stand,.32,0,-.06,.286).rotation.y=-.17;
    box(0,-.034,0,1.32,.068,.78,0xb89a79);
  }else if(kind||key==="talk"||key==="phone"){
    box(0,-.061,0,1.22,.101,.61,0x946044);
    grass=box(0,-.015,0,1.23,.052,.62,0x95c859);
    for(const x of [-.54,.05,.55])box(x,.128,-.249,.066,.26,.057,honey);
    for(const y of [.09,.18])box(0,y,-.264,1.17,.048,.038,wood);
    const garden=new VoxelBuilder();
    plant(garden,"tulip",-2.48,.76,4);
    if(key==="livestock"){
      const hen=buildAnimalRig("chicken",true,false);
      root.add(hen.group);
      hen.group.scale.setScalar(.59);
      hen.group.position.set(.345,.01,.096);
      hen.group.rotation.y=-.93;
      updates.push(t=>hen.pose(t,0,Math.max(0,Math.sin(t*3.5))**3));
    }else if(kind && key!=="forage"){
      box(.301,.032,.051,.53,.066,.44,0x935231);
      for(let i=0;i<6;i++){
        const x=.128+i%3*.17,z=i<3?-.048:.162;
        box(x,.063,z,.144,.04,.18,0xb97140);
        if(key!=="till")plant(garden,["tomato","strawberry","blueberry"][i%3],x/.21,z/.21,
          key==="plant"?0:key==="water"?2+i%2:4);
      }
    }else if(!kind){
      for(let i=0;i<4;i++)plant(garden,i%2?"tulip":"hyacinth",.4+i*.69,.92,4);
      const bench=new VoxelBuilder();
      parkBench(bench,0,0,false);
      place(bench,.292,.01,-.09,.25);
    }
    place(garden,0,key==="plant"?.051:.031,0,.21);
  }
  const toolScale=tool?.scale.clone();
  return {root,kind,grass,update(t:number,p:number,reveal:number){
    if(tool && toolScale)tool.scale.copy(toolScale).multiplyScalar(reveal);
    for(const update of updates)update(t,p,reveal);
    effect?.(p,reveal>.9,rig.root);
  },dispose(){
    root.removeFromParent();
    for(const mat of localMaterials)mat.dispose();
    root.traverse((m:any)=>{
      if(m.isMesh && m.geometry!==cube){
        m.geometry.dispose();
        for(const mat of [m.material].flat())mat.dispose();
      }
    });
    tool?.removeFromParent();
    tool?.traverse((m:any)=>{
      if(m.isMesh){m.geometry.dispose();for(const mat of [m.material].flat())mat.dispose();}
    });
  }};
}
