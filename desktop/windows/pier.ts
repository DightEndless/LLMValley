import {landscape} from "./landscape.ts";
import {VoxelBuilder} from "../../client/engine/voxel-builder.ts";
import {appendTownTile} from "../../client/modules/town/blocks.ts";
import {buildWater} from "../../client/modules/environment/water.ts";
import * as T from "../../client/vendor/three.module.min.js";

// Local units are fractions of one standing resident's height.
export function createPier(){
  const root=new T.Group(), cube=new T.BoxGeometry();
  const palette=new Map<number,T.MeshLambertMaterial>();
  function block(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
    if(!palette.has(color))palette.set(color,new T.MeshLambertMaterial({color}));
    const mesh=new T.Mesh(cube,palette.get(color));
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    root.add(mesh);
    return mesh;
  }
  const deck=new VoxelBuilder(),bank=new VoxelBuilder();
  const cells:[number,number][]=[];
  for(let x=-3;x<3;x++)for(let z=-2;z<2;z++){
    cells.push([x,z]);
    if(x<0&&z<1)appendTownTile(deck,x,z,"pier_wood","spring");
  }
  const pool=buildWater(cells,"lake","spring",bank);
  const island=new T.Group();
  island.scale.setScalar(.235);
  island.position.y=-.059;
  island.add(pool.mesh,bank.toMesh(),deck.toMesh());
  root.add(island,landscape("fish"));
  block(0,-.18,0,1.405,.13,.935,0x247eaa);
  for(const x of [-.57,.035])for(const z of [-.31,.17]){
    block(x,-.016,z,.083,.225,.083,0x915531);
    block(x,.096,z,.084,.012,.084,0xfac77f);
    block(x,.065,z,.091,.025,.091,0xffdf99);
  }
  for(let i=0;i<5;i++){
    const x=-.595+i*.036, h=.12+.09*Math.sin(i*2)**2;
    block(x,h/2-.09,.28,.022,h,.023,i%2?0x88ba43:0x598f42).rotation.z=.18*(2-i);
    if(i%2)block(x-.09*(2-i)*h,h-.075,.28,.031,.072,.034,0xc4742f);
  }
  const bob=block(.49,-.06,.27,.039,.052,.039,0xf34926);
  const cap=block(.49,0,.27,.04,.021,.04,0xfff7d4);
  const rod=block(0,0,0,.022,1,.022,0x75402a);
  const grip=block(0,0,0,.038,1,.038,0xefad55);
  const line=block(0,0,0,.006,1,.006,0x7492a3);
  const axis=new T.Vector3(0,1,0), delta=new T.Vector3();
  function join(mesh:T.Mesh,a:T.Vector3,b:T.Vector3){
    mesh.position.lerpVectors(a,b,.5);
    mesh.scale.y=delta.subVectors(b,a).length();
    mesh.quaternion.setFromUnitVectors(axis,delta.normalize());
  }
  const hand=new T.Vector3(), tip=new T.Vector3(), start=new T.Vector3(), end=new T.Vector3();
  const bridge=new VoxelBuilder();
  for(let x=0;x<2;x++)appendTownTile(bridge,x,-2,"pier_wood","spring");
  const extension=bridge.toMesh();
  island.add(extension);
  return {root,update(t:number,anchor:T.Object3D,paired=false){
    extension.visible=paired;
    bob.position.x=cap.position.x=paired?.19:.49;
    pool.update(t);
    bob.position.y=-.068+.009*Math.sin(3*t);
    cap.position.y=bob.position.y+.029;
    root.worldToLocal(anchor.getWorldPosition(hand));
    tip.set(bob.position.x,.54+.016*Math.sin(2*t),.26);
    join(rod,hand,tip);
    join(grip,start.lerpVectors(hand,tip,-.14),end.lerpVectors(hand,tip,.10));
    join(line,tip,cap.position);
  }};
}
