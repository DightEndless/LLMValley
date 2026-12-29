import * as THREE from "../../vendor/three.module.min.js";
import {VoxelBuilder} from "../../engine/voxel-builder.ts";

import {waterGeometry,waterSurface,buildCascade} from "../environment/water.ts";

export function wonders(done:Set<string>,town:THREE.Group,beach:THREE.Group,lake:THREE.Group,forest:THREE.Group,mountain:THREE.Group,season:string){
  const animations:((t:number,night:number)=>void)[]=[];
  const stone=0x84909d,trim=0xffdfa2,roof=0x297e80,slate=0x364461,brick=0xb35239,glass=0x75ccd1;
  for(const [id,map,x,z] of [
    ["hospital",town,56,1.3],["museum",beach,37,-3],["breakwater",beach,66.6,17.5],
    ["aqueduct",lake,4,-.85],["academy",mountain,8,2],["skywalk",forest,35.5,27]
  ] as const){
    if(!done.has(id))continue;
    const firstChild=map.children.length;
    const ownMeshes=()=>{
      for(const child of map.children.slice(firstChild))child.userData.wonder=id;
    };
    const v=new VoxelBuilder();
    const box=(a:number,b:number,w:number,h:number,d:number,c:number,f=0)=>v.box(a,b,f,w,h,d,c);
    if(id==="breakwater"){
      for(let j=0;j<=16;j++){
        const a=j*.085,u=9*(Math.cos(a)-1),f=9*Math.sin(a);
        for(const side of [-1,1]){
          const r=side*(1.05+.32*Math.sin(j*7.3)),h=.42+.27*Math.cos(j*2.4+side);
          const px=u+r*Math.cos(a),pz=f+r*Math.sin(a);
          box(px,h-.61,1.32,1.1,1.23,0x455562,pz);
          box(px,h-.04,.93,.26,.92,j%3?0x76828a:0x9c9b90,pz);
          if(j%3===1)box(px+.13,.035,1.55,.04,1.4,0xb4e6df,pz);
        }
        box(u,0,1.98,1.35,1.9,0x636c74,f);
        box(u,.72+j*.002,1.86,.18,1.8,j%3?0xbfb49d:0xada591,f);
        for(const d of [-.44,.44])box(u+d*Math.cos(a),.827,.11,.025,.11,slate,f+d*Math.sin(a));
        if(j%4===0)box(u+.67*Math.cos(a),1,.22,.5,.22,slate,f+.67*Math.sin(a));
      }
      const bx=-7,bz=8.8;
      box(bx,.4,2.35,1,2.35,stone,bz);
      for(let i=0;i<4;i++)box(bx,1.12+i*.47,1.1-i*.13,.48,1.1-i*.13,i%2?0xfff2cf:brick,bz);
      box(bx,2.86,1.24,.15,1.24,slate,bz);
      box(bx,3.24,.64,.66,.64,0xffdf82,bz);
      box(bx,3.64,1,.16,1,brick,bz);
      box(bx,3.82,.52,.23,.52,brick,bz);
      const lamp=new THREE.PointLight(0xffb34a,6,5);
      lamp.position.set(x+bx,3.26,z+bz+.48);beach.add(lamp);
    }else if(id==="museum"){
      const shell=0xffedce,bronze=0x235560,bone=0xffe1a1;
      box(0,-.4,18,1.6,6.4,0xa29379);
      for(const s of [-1,1]){
        box(s*6.1,.45,5.94,1.04,1.22,0xbfad8c,3.1);
        for(let k=0;k<12;k++)box(s*(3.39+k*.49),.68,.47,.36,.06,k%2?0xd5be9a:0xcbb38f,3.723);
        box(s*6.1,.97,6,.13,1.3,shell,3.1);
        for(let i=0;i<17;i++){
          const u=s*(3.45+i*.33);
          box(u,1.12,.36,.29+.12*Math.sin(i),.62,i%3?0x48816b:0x719758,3.22);
          if(i%3===1)box(u,1.33,.19,.16,.21,i%2?0xffca67:0xfff2df,3.37);
        }
        for(const u of [2.2,4.6])box(u*s,3.95,.09,4.55,.1,bronze,2.36);
        box(s*.2,1.14,.09,.32,.12,trim,3.04);
      }
      box(0,3.3,11,6,.35,0x163b50,-2);
      for(const s of [-1,1]){
        box(s*6.85,2,3.8,4,4.6,shell);
        for(let j=0;j<5;j++)box(s*6.85,4+j*.24,4.35-j*.48,.27,5.2-j*.7,j%2?0x378787:roof);
        for(const i of [5.7,6.85,8]){
          box(i*s,2.3,.86,2.55,.18,bronze,2.34);
          for(let k=0;k<3;k++)box(i*s,1.58+k*.72,.65,.62,.12,k===2?0xb2e9de:glass,2.47);
        }
        for(const i of [4.96,8.66]){
          box(i*s,2.1,.48,4.1,.6,shell,2.5);
          for(const y of [.65,3.89])box(i*s,y,.72,.37,.84,trim,2.5);
        }
      }
      for(let i=-12;i<=12;i++){
        const u=i*.42,h=4.2+3.1*Math.sqrt(1-i*i/144);
        box(u,h/2,.43,h,.2,0x245665,-1.6);
        box(u,h,.44,.19,5,i%4?0x72baba:bronze);
        box(u,h,.45,.32,.35,roof,2.55);
        box(u,h-.22,.45,.11,.23,trim,2.52);
        if(i%4===0)box(u,h-.04,.12,.25,5.2,bronze);
      }
      // Suspended skeleton, with a curved spine, paired ribs and flukes.
      for(let i=0;i<25;i++){
        const u=-2.7+i*.265,h=4.65-.54*Math.sin(i*.17);
        box(u,h,.24,.21,.36,bone,1);
        if(i<15)for(const s of [-1,1])for(let k=0;k<4;k++)
          box(u+.04*k,h-(k+.4)*.29*(1-i*.043),.092,.32,.13,bone,1+s*.48*Math.sin(.78*k+.5));
        if(i===4||i===17)box(u,(h+6.7)/2,.035,6.7-h,.035,stone,1);
      }
      for(let i=0;i<6;i++){
        box(-2.9-i*.26,4.53-i*.077,.31,.68-i*.09,.78,bone,1);
        box(-2.9-i*.26,3.82+i*.03,.31,.11,.65,bone,1);
        for(const s of [-1,1])box(3.7+i*.12,5.04+s*i*.12,.28,.19,.26,bone,1);
      }
      box(-3,4.56,.21,.21,.1,bronze,1.41);
      box(0,1.25,10,2.02,1,shell,2);
      box(0,2.28,10,.15,.28,bronze,2.46);
      box(0,1.18,3,2.3,.55,bronze,2.61);
      for(const s of [-1,1])box(s*.58,1.16,1.06,1.99,.13,0xa56137,2.94);
      box(0,2.34,4.4,.27,1.4,roof,2.58);
      for(let i=0;i<3;i++)box(0,.32-i*.12,5+i,.16,.42,0xe7cc9e,3.2+i*.41);
      const pane=new THREE.Mesh(new THREE.BoxGeometry(9.6,3.2,.04),new THREE.MeshBasicMaterial({color:0x82e8f6,transparent:true,opacity:.13,depthWrite:false}));
      pane.position.set(x,3.98,z+2.3);beach.add(pane);
    }else if(id==="aqueduct"){
      const limestone=0xd6b789;
      for(let i=-3;i<=3;i++){
        const u=i*3;
        box(u,1.65,.72,4.8,1.43,limestone);
        for(let row=0;row<6;row++)box(u,.65+row*.38,.74,.035,1.46,0xb3997c);
        for(let k=0;k<5;k++)box(u,3.1+k*.23,.87+.13*k*k,.24,1.5,trim);
        for(const y of [.36,2.96,4.32])box(u,y,1,.19,1.65,0x947960);
        box(u,4.18,3,.31,1.45,limestone);
        for(const s of [-1,1]){
          const cut=i===3&&s===1?1.65:0;
          box(u-cut/2,4.5,3-cut,.38,.2,trim,s*.67);
        }
        for(let k=0;k<3;k++)box(u-.34+k*.21,4.3,.18,.32+(i+4+k)%3*.31,.15,0x568046,.84);
      }
      for(let k=0;k<13;k++){
        const h=3+2.4*Math.sin(k*1.78)**2;
        box(-11.3+Math.cos(k*2)*1.43,h/2-.23,1.56,h,1.48,k%2?stone:0x687277,Math.sin(k*2)*1.65);
        box(-11.3+Math.cos(k*2)*1.43,h-.22,1.57,.19,1.5,0x759054,Math.sin(k*2)*1.65);
      }
      const cells:[number,number][]=[];
      for(let i=0;i<21;i++)for(let k=0;k<3;k++)cells.push([i,k]);
      const channel=waterSurface(waterGeometry(cells,0,false,()=>{}),"lake",season,new THREE.Vector2(1,0));
      channel.mesh.scale.set(19.39/21,1,.38);
      channel.mesh.position.set(x-10.5,4.57,z-.57);
      lake.add(channel.mesh);
      animations.push(t=>channel.update(t));
      for(let j=0;j<5;j++){
        const y=4.57-j*.94,f=j*1.8;
        box(9.8,y/2-.15,2.2,y+.04,1.81,limestone,f);
        for(const s of [-1,1])if(j!==0||s===1)box(9.8+s,y,.25,.5,1.85,trim,f);
        if(j===0)box(9.8,y,2.2,.5,.2,trim,-.86);
        const pool=waterSurface(waterGeometry([[0,0],[0,1],[1,0],[1,1]],0,false,()=>{}),"lake",season,new THREE.Vector2(0,1));
        pool.mesh.scale.set(.91,1,.91);
        pool.mesh.position.set(x+8.89,y,z+f-.91);
        const fall=buildCascade(0,0,0,j===4?y+.1:.94);
        fall.mesh.scale.set(.63,1,.54);
        fall.mesh.position.set(x+8.92,j===4?-.1:y-.94,z+f+1.16);
        lake.add(pool.mesh,fall.mesh);
        if(j===4){
          // Just above the lake surface, below banks and lily pads.
          const time={value:0};
          const rings=new THREE.Mesh(new THREE.PlaneGeometry(10,10),new THREE.ShaderMaterial({
            transparent:true,depthWrite:false,uniforms:{seconds:time},
            vertexShader:`varying vec2 local;
              void main(){local=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
            fragmentShader:`varying vec2 local; uniform float seconds;
              void main(){
                vec2 p=floor(local*22.)/22.;
                float r=length(p);
                float wobble=sin(p.x*5.+seconds)*cos(p.y*4.-seconds);
                float phase=fract((r+.048*wobble-seconds*1.18)/1.49);
                float crest=1.-smoothstep(.012,.078,abs(phase-.5));
                float strength=(1.-smoothstep(.7,4.8,r))*(.70+.3*wobble);
                gl_FragColor=vec4(.65,1.,.99,crest*strength*.84);
                #include <colorspace_fragment>
              }`
          }));
          rings.rotation.x=-Math.PI/2;
          rings.position.set(fall.mesh.position.x+.88,-.069,fall.mesh.position.z+.16);
          lake.add(rings);
          animations.push(t=>{time.value=t});
        }
        animations.push(t=>{pool.update(t+j*.37);fall.update(t+j*.21)});
      }
    }else if(id==="skywalk"){
      const ivory=0xffefcf,gold=0xeab960,jade=0x176367;
      const lamps=new VoxelBuilder();
      function beacon(u:number,y:number,f:number){
        box(u,y,.41,.18,.41,gold,f);
        lamps.box(u,y+.34,f,.27,.54,.27,0x8cfff3);
        lamps.box(u,y+.68,f,.14,.22,.14,0xfff4b0);
      }
      // One turn, rising above the doorway on the near side.
      for(let i=0;i<=64;i++){
        const a=Math.PI+i*Math.PI/32,h=i*.16;
        const c=Math.cos(a),s=Math.sin(a);
        for(const r of [2.8,3.44,4.08])
          box(r*c,h,.78,.23,.78,r===4.08?gold:ivory,r*s);
        if(i>1&&i<63)box(4.21*c,h+.84,.47,.1,.47,jade,4.21*s);
        if(i%4===0){
          box(4.21*c,h+.19,.26,.11,.26,gold,4.21*s);
          box(4.21*c,h+.44,.17,.93,.17,jade,4.21*s);
          if(i%8===0)beacon(4.21*c,h+.94,4.21*s);
        }
        if(i%8===0)box(2*c,h-.37,1.95,.36,1.95,slate,2*s);
      }
      for(let i=0;i<9;i++)box(-4,.04,2.3,.14,.53,ivory,i*.5);
      for(const s of [-1,1]){
        box(-4+s*1.24,1.9,.53,3.8,.65,ivory,4);
        for(const y of [.4,3.42])box(-4+s*1.24,y,.81,.31,.86,gold,4);
      }
      box(-4,3.94,3.72,.51,.9,ivory,4);
      for(let k=0;k<4;k++)box(-4,4.32+k*.19,4.3-k*.74,.22,1.33,jade,4);
      beacon(-4,5,4);
      // Hanging span between the tree and a lantern pavilion.
      for(let i=0;i<=64;i++){
        const u=-4-i*.32,h=10.24+i*.054-.75*Math.sin(i*Math.PI/64);
        const rise=1+3.8*(i/32-1)**2;
        box(u,h,.32,.25,2.32,i%4?ivory:trim);
        for(const s of [-1,1]){
          box(u,h-.22,.33,.22,.23,jade,s);
          box(u,h+rise,.34,.14,.15,gold,s);
          if(i%4===0)box(u,h+rise/2,.09,rise,.1,slate,s);
          box(u,h+.76,.33,.1,.14,jade,s);
          if(i%8===0)beacon(u,h+.81,s);
          if(i%8===4){
            for(let k=0;k<5;k++)box(u,h-.46-k*.26,.65-k*.12,.29,.11,k===2?trim:jade,s*1.16);
          }
        }
      }
      for(const [u,h] of [[-5,10.4],[-24.5,13.7]]){
        for(const s of [-1,1]){
          box(u,h+2,.68,5,.65,ivory,s*1.38);
          for(const dy of [0,3.8,4.5])box(u,h+dy,.92,.24,.94,gold,s*1.38);
          beacon(u,h+4.68,s*1.38);
        }
        box(u,h+4,1,.42,3.33,jade);
      }
      // Scale around the deck, keeping the landing level with the bridge.
      const island=new VoxelBuilder();
      const scale=.71;
      const islandX=-26.85;
      const level=(y:number)=>13.7+(y-13.7)*scale;
      const part=(u:number,y:number,w:number,h:number,d:number,c:number,f=0)=>
        island.box((u+26)*scale,(y-13.7)*scale,f*scale,w*scale,h*scale,d*scale,c);
      for(let j=0;j<8;j++){
        const r=1+j*.8;
        part(-26,6.9+j*.76,r,.83,r*.74,j%3?0x737d88:0x89918d);
        part(-26,6.9+j*.76,r*.74,.85,r,0x667480);
        const h=1.6+Math.sin(j*7.4);
        part(-26+2.38*Math.cos(j*.785),12-h/2,1.38,h,1.32,0x839298,2.38*Math.sin(j*.785));
      }
      part(-26,12.45,7.38,.55,7.38,0x5b9361);
      for(let i=-6;i<=6;i++){
        part(-26+i*.6,14.54,.61,.13,.15,jade,3.74);
        part(-26+i*.6,14.06,.13,1,.13,gold,3.74);
      }
      part(-26,16.96,.11,1.7,.11,gold);
      part(-26,15.7,.8,1,.8,0xffdf88);
      const glow=new THREE.PointLight(0xffc373,0,8);
      glow.position.set(x+islandX,level(15.65),z+.75);map.add(glow);
      for(let k=0;k<4;k++)part(-26,12.82+k*.25,6.6+k*.55,.27,6.6+k*.55,k%2?ivory:gold);
      for(const s of [-1,1])for(const d of [-1,1]){
        part(-26+s*2.25,15.63,.51,4,.51,ivory,d*2.25);
        for(const y of [14,17.2])part(-26+s*2.25,y,.86,.36,.86,gold,d*2.25);
        for(let k=0;k<9;k++)part(-26+s*3.56+.13*Math.sin(k),13.5-k*.33,.38,.37,.35,0x44876a,d*3.4);
      }
      for(let k=0;k<10;k++){
        const w=7.48-k*.74;
        part(-26,17.6+k*.35,w,.38,w,k%4===0?gold:jade);
      }
      for(const s of [-1,1])for(const d of [-1,1]){
        for(let i=0;i<4;i++)part(-26+s*(3+i*.32),17.64+i*i*.07,.55,.22,.55,gold,d*(3+i*.32));
        part(-26+s*3.51,17.13,.08,1,.08,gold,d*3.51);
        part(-26+s*3.51,16.52,.36,.53,.36,trim,d*3.51);
      }
      part(-26,21.4,.23,.88,.23,gold);
      part(-26,21.96,.36,.36,.36,trim);
      const pavilion=island.toMesh({castShadow:true,receiveShadow:true});
      map.add(pavilion);
      const light=new THREE.Mesh(lamps.toGeometry(),new THREE.MeshLambertMaterial({vertexColors:true,emissive:0x62ffe4}));
      light.position.set(x,0,z);map.add(light);
      const fog=new VoxelBuilder();
      for(let i=0;i<10;i++){
        const a=i*2.4;
        fog.box(islandX+2.4*Math.cos(a),10.7+.54*Math.sin(i),1.85*Math.sin(a),1.8+.66*Math.sin(i),.19,.58,0xe4fcff);
      }
      const cloud=new THREE.Mesh(fog.toGeometry(),new THREE.MeshLambertMaterial({
        vertexColors:true,transparent:true,opacity:.15,depthWrite:false
      }));
      map.add(cloud);
      const span=v.toMesh({castShadow:true,receiveShadow:true});
      span.name=id;span.position.set(x,0,z);map.add(span);
      // Relative morph keeps the steps fixed and carries the cables and lights together.
      for(const mesh of [span,light]){
        const geo=mesh.geometry,p=geo.getAttribute("position");
        const delta=new Float32Array(p.count*3);
        for(let i=0;i<p.count;i++)
          delta[3*i+1]=.18*THREE.MathUtils.smoothstep(-p.getX(i),5.5,23.5);
        geo.morphTargetsRelative=true;
        geo.morphAttributes.position=[new THREE.BufferAttribute(delta,3)];
        mesh.updateMorphTargets();
      }
      animations.push((t,night)=>{
        const wave=Math.sin(t*.85);
        pavilion.position.set(x+islandX,13.7+.18*wave,z);
        glow.position.y=level(15.65)+.18*wave;
        span.morphTargetInfluences![0]=light.morphTargetInfluences![0]=wave;
        cloud.position.set(x+.56*Math.sin(t*.22),.16*Math.cos(t*.4),z);
        glow.intensity=night*24;
        light.material.emissiveIntensity=.25+night*1.6+.14*Math.sin(t*2);
      });
      ownMeshes();
      continue;
    }else if(id==="academy"){
      const gold=0xe3aa53, ink=0x192c48, ivory=0xffebc3;
      // Rounded drum and a stepped copper dome, split around the telescope slit.
      const drum=(radius:number,y:number,h:number,c:number)=>{
        const n=Math.ceil(radius*4);
        for(let i=-n;i<n;i++){
          const f=(i+.5)*radius/n;
          box(0,y,2*Math.sqrt(radius*radius-f*f),h,radius/n,c,f);
        }
      };
      for(let j=0;j<5;j++)drum(6.6-j*.32,-2.05+j*.46,.48,j===4?0xb6a998:0x736f72);
      for(let j=0;j<9;j++)box(0,-2+j*.25,3.2,.31,.39,0xe0cdb0,7.57-j*.33);
      for(let j=1;j<5;j++)drum(6.62-j*.32,-1.84+j*.46,.045,j===4?gold:0x97897c);
      drum(4.42,2,4,ivory);
      drum(4.64,.38,.52,slate);
      drum(5,4,.34,ink);
      drum(5.04,4.22,.13,gold);
      drum(4.28,4.55,.55,slate);
      for(let i=0;i<32;i++){
        const a=i*Math.PI/16, u=Math.sin(a),f=Math.cos(a);
        box(u*4.88,4.64,.1,.84,.1,gold,f*4.88);
        if(i%2===0 && i!==0){
          box(u*4.36,2.22,.84,2.43,.84,ink,f*4.36);
          for(let k=0;k<3;k++)box(u*4.45,1.55+k*.67,.74,.57,.74,k===2?trim:0x56aebc,f*4.45);
        }else if(i%2)box(u*4.38,2.2,.34,3.5,.34,0xd0a778,f*4.38);
      }
      box(0,1.63,2.38,3.2,.54,ink,4.43);
      for(const s of [-1,1]){
        box(s*.48,1.44,.88,2.7,.2,0x965331,4.79);
        box(s*.18,1.36,.09,.44,.14,gold,4.92);
      }
      box(0,3.23,2.87,.22,1.03,gold,4.6);
      const turret=new THREE.Group(), shell=new VoxelBuilder();
      for(let j=0;j<16;j++){
        const r=4.18*Math.sqrt(1-((j+.5)/16)**2);
        for(let k=-17;k<17;k++){
          const u=(k+.5)*.24;
          if(Math.abs(u)>=r)continue;
          const depth=Math.sqrt(r*r-u*u), edge=Math.abs(k+.5);
          const end=edge<4?-.08:depth;
          shell.box(u,j*.25,(end-depth)/2,.24,.253,depth+end,
            edge===4.5?gold:edge<4?ink:j===0||j===8?0x213c60:k%5===0?0x376299:0x295182);
        }
      }
      shell.box(0,1.7,-.1,1.93,3.65,.2,ink);
      turret.add(shell.toMesh({castShadow:true}));
      const barrel=new VoxelBuilder();
      for(const [start,len,r,c] of [[0,4,.68,ink],[3.6,2.8,.78,0xc08339],[3.5,.3,.91,trim],[4.2,.18,.87,gold],[5.6,.24,.91,ink],[6,.56,1,trim],[6.56,.12,.86,ink],[6.68,.08,.67,0x2497ab]]){
        for(let j=-5;j<5;j++){
          const u=(j+.5)/5;
          barrel.box(u*r,0,start+len/2,r/5,2*r*Math.sqrt(1-u*u),len,c);
        }
      }
      barrel.box(-.22,.28,6.75,.36,.16,.05,0xbfffff);
      const scope=barrel.toMesh({castShadow:true});
      scope.rotation.x=-.53;
      turret.add(scope);turret.position.set(x,6.98,z);map.add(turret);
      animations.push(t=>{turret.rotation.y=.88+.24*Math.sin(t*.09)});
    }else{
        for(const s of [-1,1]){
          box(s*5.2,2.25,4.1,5,4.3,0xffefd8,1.25);
          for(let j=0;j<6;j++)box(s*5.2,4.86+j*.24,4.65-j*.68,.27,4.9,j%2?0xc55736:brick,1.25);
          for(const u of [4,5.2,6.4])for(const y of [1.4,3.55]){
            box(u*s,y,.91,1.56,.21,0xfffaf0,3.44);
            box(u*s,y,.7,1.27,.12,0x497576,3.61);
            box(u*s,y,.06,1.28,.07,trim,3.7);
            box(u*s,y+.21,.72,.06,.07,trim,3.7);
            box(u*s,y-.72,1,.22,.49,0x538153,3.84);
            for(let k=-1;k<=1;k++)box(u*s+k*.29,y-.55,.16,.16,.2,k?0xffd867:0xe77b7a,3.86);
          }
        }
        box(0,6.5,3.2,6,3,0xffebc6);
        for(let j=0;j<7;j++)box(0,9.5+j*.32,3.8-j*.51,.34,3.8-j*.51,brick);
        box(0,8,2.25,2.25,.26,slate,1.6);
        for(let i=0;i<12;i++)box(.92*Math.sin(i*Math.PI/6),8+.92*Math.cos(i*Math.PI/6),.13,.13,.1,trim,1.78);
        box(.29,8,.69,.12,.13,trim,1.8);box(0,8.31,.12,.72,.13,trim,1.8);
        const ward=new THREE.PointLight(0xffc36a,0,5);
        ward.position.set(x-5.2,3.5,z+4.3);map.add(ward);
        animations.push((_,night)=>{ward.intensity=night*6});
      box(0,1.83,10,5,4,0xffe4be);
      for(let i=0;i<6;i++)box(0,4.4+i*.23,10.7-i*.32,.26,4.7-i*.68,brick);
      // The clinic entrance stays at the original south door, under the clock axis.
      box(0,1.75,7.9,3.6,6.4,0xffebcf,5.05);
      for(let j=0;j<8;j++)box(0,3.58+j*.24,8.6-j*.99,.26,6.92,j%2?brick:0xc85d40,5.04);
      box(0,1.33,2.46,2.66,.28,slate,8.26);
      for(const s of [-1,1]){
        for(let i=0;i<5;i++)box(s*1.54,.32+i*.46,.36,.036,.45,0xcdb59c,8.59);
        box(.52*s,1.26,.96,2.38,.16,0x77412f,8.44);
        box(.52*s,1.74,.73,1.07,.08,glass,8.56);
        box(.14*s,.94,.09,.36,.1,trim,8.55);
        box(1.54*s,1.43,.34,2.89,.43,0xfff4db,8.59);
        box(2.84*s,1.88,1.65,2,.21,slate,8.31);
        for(let i=-1;i<=1;i++){
          box(2.84*s+i*.48,1.91,.39,1.72,.14,0x6db9b9,8.46);
          box(2.84*s+i*.48,1.06,.35,.37,.42,0x548455,8.68);
          box(2.84*s+i*.48,1.28,.21,.19,.25,i?trim:0xf78272,8.72);
        }
        box(2.84*s,1.98,1.63,.09,.16,trim,8.55);
        box(2.84*s,.77,1.85,.29,.51,0xab6946,8.61);
      }
      box(0,2.86,3.8,.24,1.32,0x285b5c,8.37);
      box(0,3.95,2.27,2.1,.33,0xfff2d9,8.51);
      for(let j=0;j<5;j++)box(0,4.97+j*.2,2.79-j*.51,.22,1.5,brick,8.13);
      box(0,3.97,1.42,.46,.17,brick,8.75);
      box(0,3.97,.46,1.42,.17,brick,8.75);
      // Decorative west entrance. Bridge coordinates use town tiles, before facade scaling.
      const teal=0x285b5c;
      box(-4,1.28,.2,2.56,1.88,teal,6.2);
      box(-4.14,1.2,.12,2.28,1.53,0x885036,6.2);
      for(const s of [-1,1])box(-4.23,1.64,.08,.92,.58,glass,6.2+s*.36);
      box(-4.48,2.61,1.44,.18,2.22,teal,6.2);
      const bridge=(tx:number,y:number,w:number,h:number,d:number,c:number,offset=0)=>
        box((tx-x)/.72,y,w/.72,h,d,c,6.2+offset);
      bridge(51.94,.04,2.4,.15,1.94,0xd8c6a4);
      for(const bank of [45.3,50.7]){
        bridge(bank,-.06,1.1,.37,2.06,0xab9a83);
        bridge(bank,.13,1.16,.11,2.13,0xe3cfaa);
      }
      for(let i=-9;i<=9;i++){
        const tx=48+i*.3,h=.62-.4*(i/9)**2;
        bridge(tx,h,.295,.15,1.84,i%3?0xbc7749:0xd08d56);
        for(const s of [-1,1]){
          bridge(tx,h-.13,.31,.26,.17,0x633d30,s*.83);
          bridge(tx,h+.74,.31,.11,.14,teal,s*.83);
          if(i%3===0){
            bridge(tx,h+.42,.13,.86,.13,teal,s*.83);
            bridge(tx,h+.89,.19,.1,.19,trim,s*.83);
          }
          if(Math.abs(i)===9){
            bridge(tx,h+1.08,.22,.31,.22,0xffdc86,s*.83);
            bridge(tx,h+1.27,.34,.09,.34,teal,s*.83);
          }
        }
      }
    }
    const m=v.toMesh({castShadow:true,receiveShadow:true});
    if(id==="hospital")m.scale.x=.72;
    m.name=id;m.position.set(x,id==="academy"?2.1:0,z);map.add(m);
    ownMeshes();
  }
  return (t:number,night:number)=>animations.forEach(fn=>fn(t,night));
}
