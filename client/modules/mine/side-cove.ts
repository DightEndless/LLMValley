import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand} from "../../engine/voxel-builder.ts";

export function sideCove(group:T.Group,v:VoxelBuilder,site:string,onPath:(x:number,z:number)=>boolean){
  const rand=seededRand(345+site.charCodeAt(1)),b=v.box.bind(v);
  const gems=new VoxelBuilder(),lit=gems.box.bind(gems);
  const pearl=site==="pearl",shrimp=site==="shrimp",wet=pearl||shrimp;
  const ticks:((t:number)=>void)[]=[];
  // Keep a dry central crossing, with the tidal pools on either side.
  for(let i=0;i<28;i++)for(let j=0;j<20;j++){
    const x=.25+i*.5,z=.25+j*.5;
    const edge=Math.abs(x-7)+.7*Math.cos(z*1.8+x*.75);
    if(edge>6.3&&Math.abs(z-5)>2)continue;
    const pool=wet&&Math.abs(z-5)>(shrimp?1.56:2.63)+.42*Math.sin(x*1.6+z)&&edge<5.6;
    const top=pool?-.23:0;
    b(x,top/2-.49,z,.501,1+top,.501,pool?(shrimp?0x146066:0x215577):
      pearl?(rand()<.45?0xc5aaa0:0xcdb6a1):shrimp?(rand()<.5?0xa47254:0xae7f60):rand()<.5?0x42323c:0x493640);
    if(pool&&rand()<.17)lit(x,-.207,z,.23,.014,.036,0x73c8c9);
    if(!pool&&rand()<.26)b(x,.021,z,.14,.026,.07,wet?0xf3d09c:0x77514a);
  }
  for(const s of [-1,1])for(let i=0;i<33;i++){
    const x=7+s*(4.82+rand()*2.29),z=rand()*9.7,h=.15+rand()**2*Math.max(.48,3.9-.51*z);
    b(x,h*.5-.53,z,.89,h+1,.79,0x322535);
    b(x,h,z,.91,.13,.81,wet?0x595068:0x814736);
    if(i%5===0)lit(x,h+.085,z,.25,.06,.13,wet?0x76c7ce:0xf88932);
  }
  for(const s of [-1,1])for(let i=0;i<24;i++){
    const x=7+s*(2.15+rand()*3.01),z=7.19+rand()*1.55,h=.08+rand()**2*.42;
    if(shrimp)continue;
    if(wet){
      b(x,-.25,z,.46,.42,.42,0x806769);
      b(x,-.045,z,.41,.08,.36,0xffdeb2);
    }else{
      b(x,h/2-.18,z,.61,h+.35,.55,0x392534);
      b(x,h,z,.62,.052,.57,0x795047);
      if(site==="flute"){
        const d=.16+rand()*.54;
        b(x,h+d/2,z,.16,d,.16,0xb97048);
        b(x,h+d,z,.21,.08,.21,0xf2c994);
        b(x,h+d+.045,z,.12,.015,.12,0x392030);
      }else if(site==="drift"){
        b(x,h+.06,z,.75,.13,.19,i%3?0x905133:0x422736);
      }else b(x,h+.08,z,.13,.17,.13,0xe1762b);
    }
  }
  if(shrimp){
    const swarm=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),48*6);
    const m=new T.Matrix4();
    const animals=Array.from({length:48},(_,i)=>{
      const x=2.6+rand()*8.8,z=i%2?1.65+rand()*.93:7.61+rand()*.95;
      for(let k=0;k<6;k++)swarm.setColorAt(i*6+k,new T.Color(k===0?0xffefd9:k<4?0xff9971:0xe5b68f));
      return {x,z,phase:rand()*6};
    });
    group.add(swarm);swarm.frustumCulled=false;
    ticks.push(t=>{
      animals.forEach(({x,z,phase},i)=>{
        const a=t*1.35+phase,u=x+.37*Math.sin(a),w=z+.17*Math.cos(a),s=i%2?1:-1;
        for(let k=0;k<6;k++){
          const feeler=k>=4;
          swarm.setMatrixAt(i*6+k,m.makeScale(feeler?.22:.094,feeler?.022:.098,feeler?.02:.094)
            .setPosition(u+s*(feeler?.14:-k*.074),-.102+(k===3?.07:0),w+(feeler?(k===4?.06:-.06):.013*k*k)));
        }
      });
      swarm.instanceMatrix.needsUpdate=true;
    });
    for(let i=0;i<22;i++){
      const x=2.2+i*.45,z=1+.48*Math.sin(x);
      b(x,.06,z,.62,.64,.58,0x806052);
      for(let j=0;j<4;j++){
        const h=.33+rand()**2*1.32;
        b(x+j*.1,h/2+.32,z,.087,h,.13,0x42736c);
        lit(x+j*.1,h+.34,z,.1,.12,.14,0x92e7b0);
      }
    }
  }else if(pearl){
    for(let i=0;i<44;i++){
      const a=i*Math.PI/43,x=7+4.82*Math.cos(a),z=3.7-2.28*Math.sin(a);
      b(x,-.13,z,.49,.45,.47,0xb89f98);
      for(let k=-2;k<=2;k++)b(x+k*.063,.18,z,.059,.29-.056*Math.abs(k),.19,k%2?0xe0b9ae:0xffecd6);
    }
    for(let i=-9;i<=9;i++){
      const x=4.08+i*.148,h=1.91-.017*i*i;
      b(x,h*.5,1.29,.15,h,.42,i%2?0xc694af:0xffd5c6);
      b(x,h,1.29,.15,.16,.47,0xffeade);
      b(x,.12,2.12,.15,.27,2.12-.016*i*i,0xe6b4b3);
    }
    for(let i=-3;i<=3;i++)lit(4.08,.82+i*.16,2.17,1.16-i*i*.059,.17,1.16-i*i*.059,0xb7edff);
    const light=new T.PointLight(0x82cdff,5,5);light.position.set(4.08,1.65,2.86);group.add(light);
    ticks.push(t=>{light.intensity=8+3*Math.sin(t*1.78)});
    for(let i=0;i<72;i++)lit(2+rand()*10,.04,4+rand()*3,.046,.041,.059,0xa4edff);
  }else if(site==="flute"){
    for(let i=0;i<27;i++){
      const x=1.85+i*.39,z=1.35+.67*Math.sin(x*1.28),h=1.4+1.12*Math.cos(x*1.95)+rand()*1.72;
      if(onPath(x,z))continue;
      b(x,h*.5,z,.36,h,.41,i%2?0x845038:0xaa714e);
      for(let y=.21;y<h;y+=.72)b(x,y,z,.42,.084,.45,0xd69e62);
      b(x,h,z,.49,.19,.51,0xf1c68c);
      b(x,h+.101,z,.31,.028,.32,0x2e202a);
      b(x,h-.32,z+.213,.16,.21,.031,0x352033);
      const worm=new VoxelBuilder();
      worm.box(0,0,0,.143,.45,.14,0xffdeb0);
      for(let j=-1;j<=1;j++)worm.box(j*.064,.24,0,.06,.15,.11,0xe24d35);
      const tip=worm.toMesh();group.add(tip);
      ticks.push(t=>{tip.position.set(x,h+.14+.22*Math.sin(t*2+i*.49),z)});
    }
  }else if(site==="drift"){
    for(let i=-12;i<=12;i++){
      const x=7+i*.38,z=2.3-.009*i*i,y=.65+.009*i*i;
      for(let j=0;j<4;j++)b(x,y-j*.26,z-j*.14,.39,.244,.28,j%2?0x96533a:0x704033);
      b(x,y+.17,z,.39,.13,.35,0xbc8051);
      if(i%4===0){
        b(x,y-.18,z,.23,1.52,.61,0x472d2a);
        for(let j=0;j<3;j++)b(x,y+.31-j*.39,z+.32,.106,.1,.06,0x929192);
      }
    }
    b(4.84,1.89,1.31,.34,3.84,.38,0x78432c);
    b(4.84,3.21,1.32,3.34,.19,.26,0xa6653c);
    for(let i=0;i<14;i++){
      const h=.64+rand()*1.47;
      b(5.13+i*.17,3.12-h/2,1.39,.18,h,.087,i%4?0xdbc39a:0xb4533c);
    }
    b(9.66,.53,2.76,2.38,.56,.17,0x492a27);
    for(let i=0;i<15;i++)b(8.66+rand()*2,.36+rand()*.33,2.86,.21,.046,.022,0xa57958);
    for(let i=0;i<32;i++)b(10.6+.78*Math.cos(i*.196),1.39+.78*Math.sin(i*.196),2.09,.19,.19,.16,0x9c5b33);
    for(let i=-4;i<=4;i++){
      b(10.6+i*.225,1.39,2.09,.22,.1,.1,0xad6940);
      b(10.6,1.39+i*.225,2.09,.1,.22,.1,0xad6940);
    }
  }else{
    for(let i=0;i<36;i++){
      const x=8.18+i*.138,z=2+.51*Math.sin(i*.215),h=.18+i*.056;
      b(x,h*.5,z,.15,h,2.1,0x4c2a34);
      b(x,h,z,.15,.094,2.11,0x94503b);
      b(x,h+.061,z,.15,.054,.31,0xff8e24);
      if(i%3===0)b(x,h*.38,z+1.04,.46,h*.76,.46,0x673b33);
      b(1.65+i*.111,.051,2.21+.79*Math.sin(i*.21),.15,.063,.18,0xf58835);
    }
    const snail=new VoxelBuilder();
    snail.box(0,.16,0,1.48,.29,.53,0xc8753d);
    for(let i=0;i<43;i++){
      const a=i*.34,r=.59-i*.012;
      snail.box(r*Math.cos(a),.8+r*Math.sin(a),0,.18,.18,.69,i%7?0xb64325:0xfda641);
    }
    for(const s of [-1,1]){
      snail.box(.61,.51,s*.18,.067,.49,.06,0xdca558);
      snail.box(.61,.78,s*.18,.14,.14,.14,0xffd85e);
    }
    const shell=snail.toMesh();group.add(shell);
    ticks.push(t=>{const i=23+5*Math.sin(t*.48);shell.rotation.z=.36;shell.position.set(8.18+i*.138,.26+i*.056,2+.51*Math.sin(i*.215))});
  }
  const key=new T.PointLight(wet?0x6ddae2:0xff832d,17,7);
  key.position.set(6,2.64,3.16);
  group.add(key,v.toMesh(),gems.toMesh({emissive:wet?0x69cedb:0xff6313,emissiveIntensity:.42}));
  return (t:number)=>{for(const tick of ticks)tick(t)};
}
