import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three.module.min.js";
import { AtmosphereSystem } from "../../engine/lighting.ts";
import { WorldDynamicsSystem } from "../world-dynamics.ts";
import { buildTownBuildingBlock, type TownBlueprint } from "./blocks.ts";
import { buildTownFromBlueprint } from "./scene.ts";
import { createDemoBeachBlueprint } from "./demo-layout.ts";
import { pierFrame } from "./renovations.ts";

const done=(...ids:string[])=>({projects:ids.map(id=>({id,completed:true}))});
const position=(obj:THREE.Object3D)=>obj.getWorldPosition(new THREE.Vector3());

test("town clock uses displayed game minutes, including pauses, jumps and midnight", () => {
  const bp: TownBlueprint = {
    id: "town", width: 24, height: 20, defaultGround: "grass", tiles: [], props: [],
    buildings: [{ id: "town_hall", type: "clock_hall", x: 3, y: 4, w: 9, h: 7, elevation: 1 }],
  };
  const town = buildTownFromBlueprint(bp, "winter", new AtmosphereSystem(new THREE.Scene()));
  const hour = town.group.getObjectByName("clock-hour")!;
  const minute = town.group.getObjectByName("clock-minute")!;
  assert.ok(town.setClock);
  town.setClock(210);
  assert.ok(Math.abs(hour.rotation.z + 7 * Math.PI / 12) < 1e-8);
  assert.ok(Math.abs(minute.rotation.z + Math.PI) < 1e-8);
  const paused = hour.rotation.z;
  town.update(300);
  assert.equal(hour.rotation.z, paused);
  town.setClock(1440);
  assert.ok(hour.rotation.z === 0 && minute.rotation.z === 0);
  town.setClock(375);
  assert.ok(Math.abs(minute.rotation.z + Math.PI / 2) < 1e-8);
});

test("repair follows the lantern; applying an earlier save restores its shutter and hides the beam",()=>{
  const atm=new AtmosphereSystem(new THREE.Scene());
  const system=new WorldDynamicsSystem();
  const tower=buildTownBuildingBlock({id:"coast_light",type:"lighthouse",x:57,y:3,w:5,h:4},"spring",atm);
  const layer=tower.renovation!,shutter=tower.group.getObjectByName("boarded-lantern")!;
  const beam=layer.getObjectByName("lantern-beam")!;
  assert.ok(position(beam).distanceTo(new THREE.Vector3(59.5,8.27,4.725))<.001);
  system.bindProjects("beach",[layer]);
  assert.ok(!layer.visible && shutter.visible);
  system.sync(done("rebuild_lighthouse"));
  assert.ok(layer.visible && !shutter.visible);
  atm.update(1320,"night","sunny");
  tower.update!(1);
  const angle=beam.rotation.y;
  tower.update!(2);
  assert.notEqual(beam.rotation.y,angle);
  system.sync(done());
  assert.ok(!layer.visible && shutter.visible);
});

test("library and plaza follow shifted blueprints, elevation and completion across season rebuilds",()=>{
  const system=new WorldDynamicsSystem();
  const atm=new AtmosphereSystem(new THREE.Scene());
  const town:TownBlueprint={id:"town",width:48,height:36,defaultGround:"grass",tiles:[],
    buildings:[{id:"library",type:"library",x:10,y:4,w:6,h:5,elevation:1}],
    props:[{type:"fountain",x:17,y:19}]};
  system.sync(done("rebuild_library"));
  for(const season of ["spring","winter"]){
    const built=buildTownFromBlueprint(town,season,atm);
    system.bindProjects("town",built.renovations);
    const lib=built.group.getObjectByName("rebuild_library")!, plaza=built.group.getObjectByName("rebuild_clock_plaza")!;
    assert.ok(position(lib).distanceTo(new THREE.Vector3(13,.65,8.29))<.001);
    assert.deepEqual(position(plaza).toArray(),[18.5,0,20.5]);
    assert.ok(lib.visible && !plaza.visible);
    system.sync(done("rebuild_clock_plaza"));
    assert.ok(!lib.visible && plaza.visible);
    system.sync({...done(),libraryRenovated:true});
    assert.ok(lib.visible && !plaza.visible);
    system.sync(done("renovate_library"));
    assert.ok(lib.visible);
  }
});

test("pier expansion uses one connected deck and separates side berths from fishing and aquaculture",()=>{
  const demo=createDemoBeachBlueprint();
  assert.equal(pierFrame(demo)?.half,2);
  const bp:TownBlueprint={id:"beach",width:68,height:34,defaultGround:"sand",props:[],buildings:[],
    tiles:Array.from({length:60},(_,i)=>({kind:"pier_wood",x:31+i%4,y:13+Math.floor(i/4)}))};
  const handle=buildTownFromBlueprint(bp,"spring",new AtmosphereSystem(new THREE.Scene()));
  assert.deepEqual(handle.pier,{x:33,start:13,end:28,half:2});
  const system=new WorldDynamicsSystem();
  const projects={...done("rebuild_pier"),seaTrap:{unlocked:true,level:4,readyCount:1},
    finnAquaculture:{tier:3,underConstruction:false,seaCrateCount:1,lakeCrateCount:0}};
  system.sync(projects,undefined,true);
  system.bindProjects("beach",handle.renovations,handle.pier);
  const berth=handle.group.getObjectByName("rebuild_pier")!;
  assert.ok(berth.visible);
  handle.group.updateMatrixWorld(true);
  system.beachGroup.updateMatrixWorld(true);
  const deck=new THREE.Box3().setFromObject(berth.children[0]);
  assert.ok(deck.min.x<=29 && deck.max.x>=37);
  const {children}=system.beachGroup;
  assert.equal(children.length,7);
  for(const item of children.slice(0,5)){
    assert.ok(!deck.intersectsBox(new THREE.Box3().setFromObject(item)));
  }
  system.sync(projects,undefined,false);
  assert.equal(children.length,6);
  system.sync(done());
  assert.ok(!berth.visible);
  assert.equal(children.length,0);
});
