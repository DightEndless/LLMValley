import {crc32,deflateSync} from "node:zlib";
import * as T from "../../client/vendor/three.module.min.js";
import {MinePlaybackScene,type MineRoom} from "../../client/modules/mine/scene.ts";
import type {GameWorld} from "../core/world.ts";
import type {Bot} from "../types.ts";

function chunk(name:string,data:Buffer){
  const out=Buffer.alloc(data.length+12);
  out.writeUInt32BE(data.length);
  out.write(name,4);
  data.copy(out,8);
  out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);
  return out;
}

// Orthographic depth buffer for the same voxel meshes, without a browser or GPU.
export function renderChamber(world:GameWorld,bot:Bot,room:MineRoom){
  const scene=new MinePlaybackScene();
  const width=768,height=512,stride=width*3+1;
  const pixels=Buffer.alloc(stride*height),depth=new Float32Array(width*height).fill(-Infinity);
  for(let y=0;y<height;y++)pixels.fill(Buffer.from([21,34,46]),y*stride+1,(y+1)*stride);
  try{
    const center=room.field!.room;
    const people=room.people.map((p,i)=>{
      const point={x:center.x+(i-(room.people.length-1)/2)*1.3,z:center.z+.5};
      return {...p,journey:{from:point,to:point,via:[],start:0,end:0,work:false}};
    });
    const local={...room,people};
    scene.observeDistrict(local,[local],people.map(p=>world.bots.get(p.id)!),bot.id);
    scene.update(.05,world.time);
    scene.group.visible=true;
    scene.group.updateMatrixWorld(true);
    const scale=width/(center.rx*2+4);
    const point=new T.Vector3(),color=new T.Color();
    scene.group.traverseVisible(obj=>{
      if(!(obj instanceof T.Mesh))return;
      if(obj.material.stencilWrite&&obj.material.stencilFunc===T.NotEqualStencilFunc)return;
      const geo=obj.geometry,attr=geo.attributes.position,colors=geo.attributes.color;
      if(!attr)return;
      const verts=new Float32Array(attr.count*3);
      for(let i=0;i<attr.count;i++){
        point.fromBufferAttribute(attr,i).applyMatrix4(obj.matrixWorld);
        verts[3*i]=width/2+(point.x-7)*scale;
        verts[3*i+1]=height*.56+((point.z-5)*.69-point.y*.724)*scale;
        verts[3*i+2]=point.z*.724+point.y*.69;
      }
      const index=geo.index;
      for(let i=0;i<(index?.count??attr.count);i+=3){
        const a=3*(index?.getX(i)??i),b=3*(index?.getX(i+1)??i+1),c=3*(index?.getX(i+2)??i+2);
        const x=verts[a]!,y=verts[a+1]!,z=verts[a+2]!;
        const u=verts[b]!-x,v=verts[b+1]!-y,s=verts[c]!-x,t=verts[c+1]!-y;
        const area=u*t-v*s;
        if(Math.abs(area)<.001)continue;
        const x0=Math.max(0,Math.ceil(x+Math.min(0,u,s))),x1=Math.min(width-1,x+Math.max(0,u,s));
        const y0=Math.max(0,Math.ceil(y+Math.min(0,v,t))),y1=Math.min(height-1,y+Math.max(0,v,t));
        if(x0>x1||y0>y1)continue;
        if(colors)color.fromBufferAttribute(colors,a/3);
        else color.copy(obj.material.color??new T.Color(0xffffff));
        const rgb=color.getHex();
        for(let j=y0;j<=y1;j++)for(let k=x0;k<=x1;k++){
          const f=((k-x)*t-(j-y)*s)/area,g=((j-y)*u-(k-x)*v)/area;
          if(f<0||g<0||f+g>1)continue;
          const d=z+f*(verts[b+2]!-z)+g*(verts[c+2]!-z);
          if(d<=depth[j*width+k]!)continue;
          depth[j*width+k]=d;
          const offset=j*stride+1+3*k;
          pixels[offset]=rgb>>16;pixels[offset+1]=rgb>>8;pixels[offset+2]=rgb;
        }
      }
    });
  }finally{scene.dispose()}
  const header=Buffer.alloc(13);
  header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),chunk("IHDR",header),chunk("IDAT",deflateSync(pixels)),chunk("IEND",Buffer.alloc(0))]);
}
