import test from "node:test";
import assert from "node:assert/strict";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { buildWater, waterGeometry } from "./water.ts";
import { appendVerge } from "./verge.ts";

test("one continuous sheet crosses a bridge; only exposed edges create banks",()=>{
  const cells:[number,number][]=[];
  for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++)cells.push([x,z]);
  let edges=0;
  const geo=waterGeometry(cells,-.1,false,()=>edges++);
  assert.equal(edges,12);
  assert.equal(geo.index!.count,9*8*3);
  const shore=geo.getAttribute("shore");
  assert.equal(shore.count,49);
  assert.deepEqual(Array.from(shore.array.slice(21,28)),[0,.5,1,1.5,1,.5,0]);
  for(const y of geo.getAttribute("normal").array.filter((_,i)=>i%3===1))assert.equal(y,1);
  geo.dispose();
});

test("open sea has no phantom white shoreline at the three outer edges",()=>{
  const edges:number[][]=[];
  const geo=waterGeometry([[0,0],[0,1]],-.095,true,(...edge)=>edges.push(edge));
  assert.deepEqual(edges,[[0,0,0,-1]]);
  assert.equal(geo.getAttribute("shore").getX(13),2);
  geo.dispose();
});

test("animation changes the existing shader clock, not the geometry or shoreline",()=>{
  const bank=new VoxelBuilder();
  const water=buildWater([[0,0]],"lake","spring",bank);
  const shader={uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:"#include <color_fragment>"};
  water.mesh.material.onBeforeCompile(shader as never,null as never);
  const clock=(shader.uniforms as {seconds:{value:number}}).seconds;
  const geometry=water.mesh.geometry;
  water.update(2.5);
  assert.equal(clock.value,2.5);
  assert.equal(water.mesh.geometry,geometry);
  assert.ok(!bank.isEmpty);
  assert.match(shader.fragmentShader,/diffuseColor.rgb=waterColor/);
  geometry.dispose();water.mesh.material.dispose();
});

test("road junctions remain open and only exposed verges receive trim",()=>{
  const vb=new VoxelBuilder();
  appendVerge(vb,2,3,"spring","path",()=>false);
  assert.ok(vb.isEmpty);
  appendVerge(vb,2,3,"spring","path",x=>x===3);
  const geo=vb.toGeometry();
  geo.computeBoundingBox();
  assert.ok(geo.boundingBox!.min.x>2.7);
  geo.dispose();
});
