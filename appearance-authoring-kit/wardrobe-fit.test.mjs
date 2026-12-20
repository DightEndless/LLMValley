import test from "node:test";
import assert from "node:assert/strict";
import {Box3} from "../client/vendor/three.module.min.js";
import {starterAppearance} from "../client/modules/ui/title-appearance.ts";
import {layered,single,wardrobeItems} from "../client/modules/ui/wardrobe-controls.ts";
import {normalizeAppearance as store} from "../src/character/appearance.ts";
import {normalizeAppearance, VoxelCharacterSystem} from "../client/modules/character/voxel-system.ts";
import {createVoxelHumanRig} from "../client/modules/character/voxel-human.ts";
import {createVoxelTool} from "../client/modules/character/voxel-mascots.ts";

const fields=["hairStyle","top","bottom","shoes","innerwear",...layered.map(([k])=>k),...single.map(([k])=>k)];
const ids=Object.values(wardrobeItems).map(items=>items.map(item=>item.id));
const floor=(obj)=>new Box3().setFromObject(obj,true).min.y;
function check(app){
  const live=normalizeAppearance(store(JSON.parse(JSON.stringify(app))));
  for(const field of fields)assert.deepEqual(live.outfit[field],app.outfit[field],field);
  const rig=createVoxelHumanRig(live);
  const tool=createVoxelTool("浇水","outline");
  rig.toolAnchor.add(tool);
  const prop=rig.leftPropAnchor.children[0],id=live.outfit.handAcc;
  if(id!=="none")assert.ok(prop||rig.cloud,id);
  for(const [walk,work,t] of [[false,false,0],[true,false,1.57],[true,false,-1.57],[false,true,.57]]){
    VoxelCharacterSystem.prototype.animateHuman(rig,walk,work,id!=="none",false,t,t,0,0,work?"浇水":"");
    rig.root.updateMatrixWorld(true);
    for(const [key,node] of [["head",rig.headGroup],["torso",rig.torsoGroup.children[0]],["prop",prop]]){
      if(!node)continue;
      const min=floor(node);
      if(!Number.isFinite(min)||min<0)assert.fail(key+" y="+min+" "+JSON.stringify([app.proportion,app.outfit]));
    }
    assert.ok(Number.isFinite(floor(tool)));
  }
}

test("every pair of wardrobe slots builds through the save and game path, with walking and watering",()=>{
  // Over the prime field, any two distinct slopes cover every ordered pair.
  const prime=37;
  assert.equal(fields.length,ids.length);
  assert.ok(fields.length<=prime && ids.every(col=>col.length<=prime));
  for(let a=0;a<prime;a++)for(let b=0;b<prime;b++){
    const app=starterAppearance();
    app.proportion=["chibi25","ratio3","ratio4"][(a+b)%3];
    if(a%2===0)Object.assign(app.stretch,{legLength:.85,armLength:1.2,height:b%2?.8:1.25,shoulder:.8,headSize:1.2});
    else Object.assign(app.stretch,{legLength:1.2,armLength:.85,height:b%2?1.25:.8,shoulder:1.25,headSize:.85});
    fields.forEach((field,i)=>{
      const id=ids[i][((a+i*b)%prime)%ids[i].length];
      app.outfit[field]=layered.some(([key])=>key===field)?(id==="none"?[]:[id]):id;
    });
    check(app);
  }
});

test("every carry option clears the floor on the shortest build with long arms",()=>{
  for(const {id} of wardrobeItems.handacc){
    const app=starterAppearance();
    app.proportion="chibi25";
    Object.assign(app.stretch,{legLength:.85,armLength:1.2,height:.8,headSize:1.2});
    Object.assign(app.outfit,{hairStyle:"atelier_dragon_f",handAcc:id,backAcc:["backpack","wings"],tailAcc:"cat_tail"});
    check(app);
  }
});
