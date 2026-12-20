import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Box3} from '../client/vendor/three.module.min.js';
import {starterAppearance} from '../client/modules/ui/title-appearance.ts';
import {RESIDENT_PRESETS} from '../client/modules/character/resident-presets.ts';
import {createVoxelHumanRig,updateVoxelHumanAmbientFx} from '../client/modules/character/voxel-human.ts';
import {VoxelCharacterSystem,normalizeAppearance} from '../client/modules/character/voxel-system.ts';
import {applyWardrobeChange} from '../src/character/wardrobe-catalog.ts';
import {defaultAppearance} from '../src/character/appearance.ts';
import {parts} from '../client/modules/character/atelier-parts.ts';
import {createVoxelTool} from '../client/modules/character/voxel-mascots.ts';

const animate=(rig,walking,working,t)=>VoxelCharacterSystem.prototype.animateHuman(
  rig,walking,working,true,false,t,t,0,0,working?'浇水':''
);
test('AI wardrobe to game, save roundtrip and town wizard select the same 16 looks',()=>{
  assert.equal(RESIDENT_PRESETS.length,16);
  for(const p of RESIDENT_PRESETS){
    const result=applyWardrobeChange(defaultAppearance(),{preset:p.id});
    assert.ok(result.ok);
    const live=normalizeAppearance(JSON.parse(JSON.stringify(result.next)));
    const title=starterAppearance(p.id);
    for(const [key,value] of Object.entries(title.outfit))assert.deepEqual(live.outfit[key],value,p.id+'/'+key);
    assert.deepEqual(live.features,title.features);
    assert.equal(parts[live.outfit.hairStyle].slot,'hair');
    assert.equal(parts[live.outfit.top].slot,'layer');
    const rig=createVoxelHumanRig(live);
    assert.ok(rig.hold||rig.cloud,p.id);
    for(const t of [-1,0,1]){
      animate(rig,true,false,t);
      rig.root.updateMatrixWorld(true);
      assert.ok(new Box3().setFromObject(rig.leftPropAnchor,true).min.y>0,p.id);
    }
  }
});
test('world watering leaves cloud stationary; cloud works without dragon clothes',()=>{
  for(const id of ['dragon_f','basic_tee']){
    const app=starterAppearance(id);
    app.outfit.handAcc='cloud';
    const rig=createVoxelHumanRig(app);
    const can=createVoxelTool('浇水','outline');
    rig.toolAnchor.add(can);
    animate(rig,false,false,0);
    const cloud=rig.cloud.children[0];
    const position=node=>node.getWorldPosition(new Vector3());
    const before=position(cloud),rest=position(can);
    animate(rig,false,true,0);
    assert.ok(before.distanceTo(position(cloud))<1e-6);
    assert.ok(rest.distanceTo(position(can))>1);
    assert.ok(position(cloud).x<0&&position(can).x>0);
  }
});
test('mix a legacy outfit with new hair, independent dragon wings and folding fan',()=>{
  const app=starterAppearance('basic_tee');
  Object.assign(app.outfit,{top:'dragon_armor_f',hairStyle:'atelier_moon_m',backAcc:['dragon_m_wings'],handAcc:'folding_fan'});
  const before=structuredClone(app);
  const rig=createVoxelHumanRig(app);
  assert.equal(rig.leftPropAnchor.children.length,1);
  assert.ok(rig.hold);
  assert.equal(rig.cloud,undefined);
  assert.deepEqual(app,before);
});

import {samples,brief} from '../client/modules/ui/tailor.ts';
import {patterns,parsePattern} from '../client/modules/character/pattern.ts';
import {validateAppearance,normalizeAppearance as stored} from '../src/character/appearance.ts';
test('custom patterns / copy, paste, all slots together, tint and remove',()=>{
  const app=starterAppearance('basic_tee');
  const verts=(look=app)=>{let n=0;createVoxelHumanRig(look).root.traverse(o=>{if(o.isMesh)n+=o.geometry.attributes.position.count});return n};
  const base=verts();
  for(const [slot,part] of Object.entries(samples)){
    const json=brief(slot,'测试').split('\n').at(-1);
    const pack=parsePattern("```json\n"+json+"\n```");
    assert.deepEqual(pack,part);
    // 假发替换而非叠加基础发型；逐槽比较，避免前一件的顶点掩盖漏装。
    const without=structuredClone(app);
    if(slot==='hair')without.outfit.hairStyle='none';
    app.outfit.customParts=patterns({...app.outfit.customParts,[slot]:pack});
    assert.ok(verts()>verts(without),slot);
    if(slot==='hair'){
      without.outfit.customParts=app.outfit.customParts;
      assert.equal(verts(),verts(without),'custom hair must hide the base cut');
    }
  }
  assert.ok(validateAppearance(app).ok);
  assert.deepEqual(stored(app).outfit.customParts,samples);
  const malformed={outfit:{customParts:{layer:{...samples.layer,boxes:[['base',0,0,25,1,1,1]]}}}};
  assert.equal(validateAppearance(malformed).ok,false);
  assert.deepEqual(stored(malformed).outfit.customParts,{});
  assert.throws(()=>patterns({hair:samples.layer}));
  assert.throws(()=>parsePattern(' '.repeat(65537)));
  delete app.outfit.customParts;
  assert.equal(verts(),base);
});

test('everyday props stay level in the free hand across body ratios, walking and watering',()=>{
  for(const proportion of ['chibi25','ratio3','ratio4']){
    for(const prop of ['milk_tea','lantern','blue_takeout']){
      const app=starterAppearance('basic_tee');
      app.proportion=proportion;
      app.outfit.handAcc=prop;
      const rig=createVoxelHumanRig(app);
      assert.ok(rig.hold);
      const can=createVoxelTool('浇水','outline');
      rig.toolAnchor.add(can);
      for(const [walk,work,t] of [[false,false,0],[true,false,1],[true,false,-1],[false,true,1]]){
        animate(rig,walk,work,t);
        rig.root.updateMatrixWorld(true);
        const palm=rig.leftPropAnchor;
        assert.ok(new Box3().setFromObject(palm.children[0],true).min.y>0,prop+'/'+proportion);
        assert.ok(palm.getWorldDirection(new Vector3()).z>.999);
        assert.ok(palm.getWorldPosition(new Vector3()).x<0 && can.getWorldPosition(new Vector3()).x>0);
      }
      if(prop==='lantern'){
        const lamp=rig.ambientFx.lantern;
        updateVoxelHumanAmbientFx(rig,1,1);
        assert.ok(lamp.light.intensity>0 && lamp.coreMesh.visible);
        assert.ok(new Box3().setFromObject(rig.leftPropAnchor.children[0],true).containsPoint(lamp.light.getWorldPosition(new Vector3())));
        updateVoxelHumanAmbientFx(rig,2,0);
        assert.equal(lamp.light.intensity,0);
      }
    }
  }
});

test('tiered gown follows leg reach and limits walking stride even without atelier parts',()=>{
  for(const proportion of ['chibi25','ratio3','ratio4']){
    for(const [height,legLength] of [[1.25,.85],[.8,1.2]]){
      const app=starterAppearance('basic_tee');
      app.proportion=proportion;
      Object.assign(app.stretch,{height,legLength});
      Object.assign(app.outfit,{top:'white_gown',bottom:'none',handAcc:'none'});
      const rig=createVoxelHumanRig(app);
      rig.root.updateMatrixWorld(true);
      const hem=new Box3().setFromObject(rig.torsoGroup.children[0],true).min.y;
      assert.ok(hem>0 && hem<rig.hipY*.32,proportion+' hem: '+hem);
      animate(rig,true,false,Math.PI/2);
      assert.ok(Math.abs(rig.legLGroup.rotation.x)>.1 && Math.abs(rig.legLGroup.rotation.x)<=.23);
      assert.equal(rig.legLGroup.rotation.x,-rig.legRGroup.rotation.x);
    }
  }
});
