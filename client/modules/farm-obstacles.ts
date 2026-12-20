import * as THREE from "../vendor/three.module.min.js";
import { seededRand, VoxelBuilder } from "../engine/voxel-builder.ts";
import { appendPineTree, appendBroadleafTree } from "./props/trees.ts";
import { appendRock } from "./props/understory.ts";

export interface RenderFarmObstacle {
  id: string;
  kind: "tree" | "rock";
  x: number;
  y: number;
  species?: "pine" | "oak";
  stage?: number;
  seed?: number;
}

// Two silhouettes per species plus one stone. Growth, turn and tint vary per instance.
export class FarmObstacleSystem {
  readonly group = new THREE.Group();
  private season = "";
  private previous: RenderFarmObstacle[] = [];
  private geometries = new Map<number,THREE.BufferGeometry>();
  private material = new THREE.MeshLambertMaterial({vertexColors:true});
  private batches: THREE.InstancedMesh[] = [];

  private geometry(index:number) {
    let geometry=this.geometries.get(index);
    if(!geometry){
      const vb=new VoxelBuilder();
      if(index===4)appendRock(vb,0,0,.51,this.season,365);
      else {
        const append=index<2?appendPineTree:appendBroadleafTree;
        append(vb,0,0,0,index<2 ? .44 : .38,seededRand(index%2?2031:9),this.season);
      }
      geometry=vb.toGeometry();
      this.geometries.set(index,geometry);
    }
    return geometry;
  }

  sync(obstacles: readonly RenderFarmObstacle[] | undefined, season: string): void {
    const list=obstacles??[];
    if(season===this.season && list.length===this.previous.length && list.every((o,i)=>{
      const p=this.previous[i]!;
      return o.x===p.x && o.y===p.y && o.kind===p.kind && o.species===p.species && o.seed===p.seed && o.stage===p.stage;
    }))return;
    this.previous=list.map(o=>({...o}));
    for(const mesh of this.batches){
      this.group.remove(mesh);
      mesh.dispose();
    }
    this.batches=[];
    if(season!==this.season){
      for(const geometry of this.geometries.values())geometry.dispose();
      this.geometries.clear();
      this.season=season;
    }
    const buckets=Array.from({length:5},()=>[] as RenderFarmObstacle[]);
    const seed=(o:RenderFarmObstacle)=>(o.seed??(o.x*73856093^o.y*19349663))>>>0;
    for(const item of list){
      const index=item.kind==="rock"?4:(item.species==="oak"?2:0)+(seed(item)%2);
      buckets[index]!.push(item);
    }
    const dummy=new THREE.Object3D(),tint=new THREE.Color();
    buckets.forEach((items,index)=>{
      if(!items.length)return;
      const mesh=new THREE.InstancedMesh(this.geometry(index),this.material,items.length);
      mesh.castShadow=mesh.receiveShadow=true;
      items.forEach((o,i)=>{
        const rand=seededRand(Math.imul(seed(o),2654435761));
        const growth=o.kind==="rock" ? 1 : o.stage===0 ? .4 : o.stage===1 ? .7 : 1;
        const s=growth*(.89+rand()*.18);
        dummy.position.set(o.x+.45+rand()*.1,0,o.y+.45+rand()*.1);
        dummy.rotation.y=Math.floor(rand()*4)*Math.PI/2;
        dummy.scale.set(s,s*(o.kind==="rock" ? .66+rand()*.52 : .94+rand()*.12),s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i,dummy.matrix);
        mesh.setColorAt(i,tint.setScalar(.86+rand()*.23));
      });
      this.group.add(mesh);
      this.batches.push(mesh);
    });
  }
}
