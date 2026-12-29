import * as T from "../../vendor/three.module.min.js";
import {seededRand} from "../../engine/voxel-builder.ts";
type Cell={x:number;z:number;rx:number;rz:number;r:{site:string}};

// Sample in district space so crust keeps drifting across tile boundaries
// even when the tracking camera moves the whole mine.
export function lavaField(root:T.Group,cells:Cell[],sea:Map<string,number>,free:(x:number,z:number)=>boolean){
  const rand=seededRand(918),time={value:0};
  const material=new T.ShaderMaterial({
    uniforms:{clock:time},
    vertexShader:`
      varying vec3 p;
      void main(){
        vec4 local=instanceMatrix*vec4(position,1.);
        p=local.xyz;
        gl_Position=projectionMatrix*modelViewMatrix*local;
      }`,
    fragmentShader:`
      varying vec3 p;
      uniform float clock;
      float hash(vec2 v){
        vec3 q=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      void main(){
        vec2 uv=floor(vec2(p.x,p.z-p.y)*12.)/12.;
        float fall=step(-.40,p.y);
        vec2 q=uv-vec2(.19, .09)*clock*(1.-fall)-vec2(0.,1.65)*clock*fall;
        q+=.21*sin(q.yx*3.+clock*.35)+.055*sin(q.yx*11.);
        q*=vec2(.56,1.14);
        float d=2.,e=2.;
        for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
          vec2 off=vec2(float(i),float(j));
          vec2 k=floor(q)+off;
          vec2 r=off+.14+.72*vec2(hash(k),hash(k+13.))-fract(q);
          float l=dot(r,r);
          e=min(e,max(d,l));d=min(d,l);
        }
        float wave=.5+.5*sin(q.x*1.8+sin(q.y*2.)+clock*.38);
        float crack=1.-smoothstep(.006,.055+.13*wave,e-d);
        float heat=clamp(.06+.65*wave+.36*crack+.54*fall,0.,1.);
        vec3 c=mix(vec3(.13,.003,.002),vec3(1.,.10,.004),heat*heat);
        c+=vec3(.5,.41,.041)*crack*heat*heat;
        c=mix(c,vec3(.028,.009,.014),smoothstep(.09,.31,e-d)*(1.-wave*.55)*(1.-fall));
        float streak=sin(uv.x*29.+sin(uv.y*5.-clock*6.));
        c*=1.+fall*(.24*streak+.19*sin(uv.y*9.-clock*11.));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  });
  const melt=new Set<string>(),rocks:number[][]=[],falls:number[][]=[],pools:number[][]=[];
  const protectedSites=cells.filter(c=>["chimney","bath","vent","eel","pearl","shrimp","reef","tide"].includes(c.r.site));
  for(const key of sea.keys()){
    const [x=0,z=0]=key.split(":").map(Number);
    if(protectedSites.some(c=>c.r.site==="chimney"
      ?z<c.z+10+2*Math.sin(x*.36)&&Math.abs(x-c.x)<32
      :Math.hypot((x-c.x)/(c.rx+3),(z-c.z)/(c.rz+2))<1+.09*Math.sin(x)))continue;
    melt.add(key);
  }
  const planes=new T.InstancedMesh(new T.PlaneGeometry(),material,melt.size);
  const matrix=new T.Matrix4();
  let count=0;
  for(const key of melt){
    const [x=0,z=0]=key.split(":").map(Number);
    planes.setMatrixAt(count++,matrix.makeRotationX(-Math.PI/2).scale(new T.Vector3(1.002,1.002,1)).setPosition(x,-.422,z));
    if(!free(x,z))continue;
    const coast=[x+1+":"+z,x-1+":"+z,x+":"+(z+1),x+":"+(z-1)].some(k=>sea.has(k)&&!melt.has(k));
    if(coast)rocks.push([x,z]);
    else if(!sea.has(x+":"+(z-1))&&free(x,z-1)&&rand()<.23){
      const h=1.6+rand()*2.2;
      falls.push([x,z,h,.46+rand()*.43]);
    }else if(rand()<.065)pools.push([x,z]);
  }
  planes.count=count;planes.name="volcanic-flow";root.add(planes);
  const crust=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),rocks.length*3+falls.length*5);
  let k=0;
  for(const [x=0,z=0,h] of [...rocks,...falls]){
    for(let j=-1;j<=1;j++){
      const height=h===undefined?.38+rand()*.65:h+(j?.65:-.08);
      crust.setMatrixAt(k,matrix.makeScale(h?.61:.55,height,h?.93:.81).setPosition(
        x+j*(h?.66:.38),height/2-.49,z+(h?-.94:rand()*.46-.23)));
      crust.setColorAt(k++,new T.Color(j?0x302432:0x49313a));
    }
  }
  root.add(crust);
  const cascade=new T.InstancedMesh(new T.BoxGeometry(),material,falls.length*6);
  cascade.name="lava-cascades";
  const impacts:{x:number;y:number;z:number}[]=[];
  falls.forEach(([x=0,z=0,h=0,w=0],i)=>{
    const top=h-.43,ledge=h*(.38+.19*Math.sin(x))-.43;
    const split=w*.34;
    const slab=(j:number,u:number,y:number,v:number,a:number,b:number,d:number)=>
      cascade.setMatrixAt(i*6+j,matrix.makeScale(a,b,d).setPosition(u,y,v));
    slab(0,x,top-.04,z-.58,w,.14,.61);
    slab(1,x,(top+ledge)/2,z-.36,w*.79,top-ledge,.18);
    crust.setMatrixAt(k,matrix.makeScale(1.21,ledge+.42,.76).setPosition(x,(ledge-.54)/2,z-.1));
    crust.setColorAt(k++,new T.Color(0x44212a));
    crust.setMatrixAt(k,matrix.makeScale(.18,.23,.36).setPosition(x,ledge+.04,z+.12));
    crust.setColorAt(k++,new T.Color(0x562929));
    for(const s of [-1,1]){
      const u=x+split*s,v=z+.41+.072*s,depth=v-z+.46;
      slab(s<0?2:4,u,ledge,z-.46+depth/2,w*.62,.13,depth);
      slab(s<0?3:5,u,(ledge-.45)/2,v,w*(s<0?.41:.28),ledge+.51,.16);
      impacts.push({x:u,y:-.39,z:v});
    }
    impacts.push({x,y:ledge+.09,z:z-.21});
  });
  const splash=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),impacts.length*6);
  splash.frustumCulled=false;
  for(let i=0;i<splash.count;i++)splash.setColorAt(i,new T.Color(i%6===0?0xff8417:i%2?0xffdd68:0xff5712));
  root.add(cascade,splash);
  const steaming=rocks.filter(([x=0,z=0])=>Math.sin(x*.82+z*.4)+Math.cos(z*.74-x*.21)>.43);
  const vapor=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({
    color:0xfff1d8,transparent:true,opacity:.22,depthWrite:false
  }),steaming.length*5);
  const sparks=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color:0xffbe43}),pools.length*5);
  root.add(vapor,sparks);
  vapor.frustumCulled=sparks.frustumCulled=false;
  const glow=new T.PointLight(0xff5014,16,8);
  const arch=cells.find(c=>c.r.site==="arch");
  if(arch){glow.position.set(arch.x,.5,arch.z+arch.rz);root.add(glow)}
  return (t:number)=>{
    time.value=t;
    glow.intensity=16+3*Math.sin(3*t)+2*Math.cos(5*t);
    impacts.forEach(({x,y,z},i)=>{
      const pulse=.33+.07*Math.sin(12*t+i);
      splash.setMatrixAt(i*6,matrix.makeScale(pulse,.054,pulse).setPosition(x,y,z));
      for(let j=1;j<6;j++){
        const a=(t*(1.45+.09*j)+i*.372+j*.218)%1,r=.077*(1-a*a);
        splash.setMatrixAt(i*6+j,matrix.makeScale(r,r*1.5,r).setPosition(
          x+.41*a*Math.sin(j*5+i),y+a*(1-a)*(1.1+.21*j),z+a*(.18+.29*Math.cos(j))));
      }
    });
    splash.instanceMatrix.needsUpdate=true;
    steaming.forEach(([x=0,z=0],i)=>{
      for(let j=0;j<5;j++){
        const a=(t*.44+j*.2+i*.37)%1,w=.87*Math.sin(a*Math.PI);
        vapor.setMatrixAt(i*5+j,matrix.makeScale(w,w,w).setPosition(x+a*.58,.08+a*2.5,z+.31*Math.sin(i+j+t)));
      }
    });
    pools.forEach(([x=0,z=0],i)=>{
      const a=(t*.53+i*.618)%1;
      for(let j=0;j<5;j++){
        const b=Math.max(0,a-.37),w=j?(b>0?.065*(1-b):0):a<.37?a*.93:0;
        sparks.setMatrixAt(i*5+j,matrix.makeScale(w,w,w).setPosition(
          x+b*Math.cos(j*3),-.41+(j?b*(4+j*.5-7*b):0),z+b*Math.sin(j*3)));
      }
    });
    vapor.instanceMatrix.needsUpdate=sparks.instanceMatrix.needsUpdate=true;
  };
}
