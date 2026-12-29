import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand} from "../../engine/voxel-builder.ts";

export function driftingStair(group:T.Group){
  const stone=new VoxelBuilder(),b=stone.box.bind(stone),rand=seededRand(164);
  const tiles=[0xd5b691,0xe4c8a2,0xc9ae93,0xe7cfae];
  for(let i=-10;i<=10;i++)for(let j=-8;j<=8;j++){
    const x=7+i*.77,z=5+j*.74,r=Math.max(Math.abs(i)/10,Math.abs(j)/8,(Math.abs(i)+Math.abs(j))/15);
    if(r>1||r===1&&rand()<.31)continue;
    const h=1+rand()*.8+(1-r)*2.8;
    b(x,-h/2-.1,z,.77,h,.74,0x81676a);
    b(x,-.41,z,.77,.27,.74,0xab856a);
    b(x,-.1,z,.75,.2,.72,tiles[Math.floor(rand()*4)]);
    if(r>.72&&rand()<.54){
      b(x,.026,z,.71,.064,.69,0x97a357);
      if(j>5||j< -4)for(let n=0;n<4;n++){
        const a=x+rand()*.48,h=.17+rand()*.38;
        b(a,h/2,z,.039,h,.041,0x788138);
        b(a,h,z,.083,.075,.08,0xad8340);
      }
    }
  }
  for(const [x,z,h] of [[1.4,2,3.4],[1.5,7.8,1],[11.7,1.1,4.83],[13.4,3,1.65],[12,8.8,.67]]){
    b(x,.23,z,1.31,.49,1.3,0x957060);
    const courses=Math.ceil((h-.34)/.53),step=(h-.34)/courses;
    for(let k=0;k<courses;k++){
      const y=.49+(k+.5)*step;
      b(x,y,z,.88,step,.88,k%3?0xe2c6a3:0xc8a481);
      for(const s of [-1,1]){
        b(x+s*.32,y,z+.45,.12,step-.016,.1,0xf2d8ae);
        b(x+s*.46,y,z-.26,.09,step-.016,.16,0xd5b18f);
      }
    }
    for(const y of [.57,h+.08])b(x,y,z,1.03,.13,1.04,0xbd8346);
    if(h>2){
      for(let k=0;k<7;k++){
        const w=.12*(4-Math.abs(k-3));
        b(x,h-.87+k*.114,z+.47,w,.12,.06,0x99734c);
        if(k>1&&k<5)b(x,h-.87+k*.114,z+.51,w*.46,.118,.04,0xffca64);
      }
      for(let k=0;k<11;k++){
        const a=x+.41*Math.cos(k*.59);
        b(a,h+.4-k*.22,z+.57,.14,.26,.1,0x607239);
        b(a+.13,h+.44-k*.22,z+.58,.21,.16,.14,k%2?0x8ea83c:0xb1bd58);
      }
    }
    b(x,h+.26,z,1.19,.23,1.19,0x906a54);
    b(x,h+.42,z,1.32,.14,1.32,0xa3ae54);
    for(let n=0;n<3;n++)for(let k=0;k<3+n*2;k++)
      b(x-.48+n*.33,h+.35-k*.17,z+.68,.14,.19,.12,k%2?0x618542:0x92a743);
  }
  for(let k=0;k<13;k++){
    const x=3.28+k*.53,y=.15+k*.32,z=2.71-k*.24;
    b(x,y-.29,z,.58,.82,2.08,0x9a735e);
    b(x,y+.17,z,.61,.17,2.22,0xf4d5a0);
    b(x,y-.25,z+1.05,.49,.08,.046,0xe5ad51);
    if(k<5)b(x,y/2-.21,z,.54,y+.42,2,0xb48e79);
  }
  b(10,4.02,-.17,1.43,.44,2.23,0xf5d8ad);
  for(const z of [-.5,.17]){
    b(10,4.31,z,.89,.14,.47,0x994338);
    b(10.19,4.45,z,.43,.19,.46,0xea6144);
    b(10.06,4.55,z,.068,.05,.48,0xffcc72);
  }
  const flakes=new VoxelBuilder();
  for(let i=0;i<24;i++)flakes.box(rand()*12,.3+rand()*4,rand()*4,.09,.086,.07,0xfffee1);
  const seeds=flakes.toMesh();
  group.add(stone.toMesh({receiveShadow:true}),seeds);
  return (t:number)=>{seeds.position.set(Math.sin(t*.39),.31*Math.sin(t),0)};
}

export function updraft(group:T.Group){
  const vine=new VoxelBuilder(),b=vine.box.bind(vine),rand=seededRand(171);
  for(let i=-17;i<=17;i++)for(let j=-13;j<=13;j++){
    const angle=Math.atan2(j,i),spiral=angle*3+Math.hypot(i,j)*.23;
    const r=Math.hypot(i/17,j/13)+.047*Math.cos(i*.7+j*.33)+.093*Math.sin(spiral);
    if(r>1)continue;
    const x=7+i*.5,z=5+j*.5,h=1.6+Math.sin(i*.65+j*.23)*.55;
    b(x,-h/2-.12,z,.5,h,.5,0x38656b);
    b(x,-.28,z,.5,.54,.5,r>.8?0x539e83:0x91c79e);
    const band=Math.sin(11*r+angle*2);
    b(x,.006,z,.5,.042,.5,band>.81?0xd7ecc0:band>0?0x98d2a7:0x79bba2);
    if(r>.72&&Math.abs(j)>6){
      const d=.12+(.5+.5*Math.cos(spiral))*Math.min(1,(r-.72)*5)*(j<0?1.7:.5);
      b(x,d/2,z,.5,d,.5,0x318979);
      b(x,d,z,.5,.12,.5,0x80c590);
      if(rand()<.44)for(let k=0;k<4;k++){
        b(x+.076*k,d+.11+k*.115,z,.14,.17,.15,k===3?0xffefac:0xbee986);
      }
      b(x,-.62,z,.52,.17,.52,0x66b298);
    }
  }
  for(const s of [-1,1])for(let strand=0;strand<3;strand++)for(let k=0;k<58;k++){
    const t=k/57,a=t*10+strand*2.094,x=7+s*(4.86-2.16*t*t+.53*Math.sin(a)),z=2+.55*Math.cos(a),y=t*6.26;
    const d=.54-.34*t;
    b(x,y,z,d,.23,d,[0x24594c,0x518532,0x96b736][strand]);
    if(k%14===strand*3){
      for(let j=0;j<6;j++){
        const w=.13+.35*Math.sin(j*.61);
        b(x+s*.12*j,y+.16*j,z,w,.23,w,j===5?0xcdeb63:0x77b834);
      }
    }
  }
  const currents=Array.from({length:3},(_,i)=>{
    const strand=new VoxelBuilder();
    for(let j=0;j<36;j++){
      const a=i*2.094+j*.091;
      strand.box(7+Math.cos(a)*2.7,j*.108,2.12+Math.sin(a)*1.46,.24,.057,.116,0xc2fff4);
    }
    const trail=strand.toMesh({emissive:0x9dffff,emissiveIntensity:.37});
    group.add(trail);
    return trail;
  });
  const feathers=Array.from({length:7},(_,i)=>{
    const v=new VoxelBuilder();
    for(let j=0;j<13;j++){
      const w=.09+.34*Math.sin(j*Math.PI/12);
      v.box(j*j*.0016,j*.104,0,.041,.14,.09,0xffce65);
      if(j>1)for(const s of [-1,1])if(j!==6||s>0)
        v.box(j*j*.0016+s*w*.45,j*.104,0,w*.84,.106,.061,s>0?0xfffee6:0xa9edff);
    }
    const feather=v.toMesh({emissive:0xb6ebff,emissiveIntensity:.33});
    group.add(feather);
    return feather;
  });
  group.add(vine.toMesh({receiveShadow:true}));
  return (t:number)=>{
    currents.forEach((m,i)=>{
      const p=(t*.31+i/3)%1;
      m.position.y=6*p-2;
      m.scale.y=Math.min(1,(1-p)*5);
      m.visible=p<.97;
    });
    feathers.forEach((m,i)=>{
      const p=(t*.154+i/7)%1;
      m.position.set(i?1.6+i*1.41+.53*Math.sin(t+i):6.46,p*8.6-1.55,2.9+Math.sin(i*4));
      m.rotation.z=Math.PI+.36*Math.sin(i+t*1.3);
      m.scale.setScalar((i===0?1.15:.43+i*.055)*Math.min(1,(1-p)*8));
    });
  };
}

export function starBeach(group:T.Group){
  const sand=new VoxelBuilder(),light=new VoxelBuilder(),rand=seededRand(141);
  const b=sand.box.bind(sand);
  const tide=Array.from({length:5},()=>new VoxelBuilder());
  for(let i=-21;i<=21;i++)for(let j=-16;j<=16;j++){
    const x=7+i*.4,z=5+j*.4,r=Math.hypot(i/21,j/16)+.034*Math.sin(i*.91+j*.37);
    if(r>1.02)continue;
    const shore=z-8.5-1.48*Math.sin(x*.56)-.36*Math.cos(x*1.53);
    const h=1.3+2.2*(1-r)+.42*rand();
    b(x,-h/2-.11,z,.401,h,.401,0xb07c62);
    b(x,-.48,z,.402,.56,.402,0xd89d6b);
    if(shore>0){
      b(x,-.074,z,.4,.19,.4,shore<1?0x95e6dd:0x54bdcd);
      if(shore<.4){
        const wave=tide[Math.floor((i+21)/9)];
        wave.box(x,.047,z,.401,.026,.47,0x8ee1dd);
        wave.box(x,.084,z-.23,.401,.07,.19,0xffffff);
        wave.box(x-.12,.077,z-.37,.126,.058,.13,0xfff5d8);
        if(i%3)wave.box(x,.052,z+.42,.29,.022,.064,0xe7ffff);
      }
      if(rand()<.21)b(x,.039,z,.37,.025,.06,0xd8ffff);
    }else{
      const dune=Math.max(0,1.15-z+.39*Math.sin(x*.87+z*.72));
      const y=.038+Math.round(12*(1-Math.exp(-dune*dune*.58))*(.65+.27*Math.cos(x*1.04)))/10;
      b(x,(y-.24)/2,z,.4,.24+y,.4,shore>-.6?0xe8b16f:y>.32?0xffe5aa:rand()<.78?0xffdb93:0xfad08b);
      if(y>.16&&i%3!==0)b(x,y+.009,z+.14,.36,.02,.056,0xffefc9);
      if(rand()<.135)b(x,y+.012,z,.16,.022,.075,0xffefbf);
    }
  }
  for(let i=0;i<35;i++){
    const x=.8+rand()*12,z=7.9+1.48*Math.sin(x*.56)+.36*Math.cos(x*1.53)-rand()*.55;
    b(x,.066,z,.21,.073,.135,i%3?0xfff0bb:0xfb9d82);
  }
  // Three warm impact rings, with the last one just short of the shell.
  for(const [x,r] of [[3,.79],[5.9,.53],[7.85,.35]]){
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12;
      b(x+r*Math.cos(a),.04,2.8+r*Math.sin(a),.21,.11+rand()*.1,.22,0xdf9856);
      light.box(x+r*.72*Math.cos(a),.066,2.8+r*.72*Math.sin(a),.16,.06,.16,0xffbf51);
    }
  }
  for(let i=-9;i<=9;i++){
    const w=Math.sqrt(1-i*i/87),x=9.7+i*.17;
    const pink=i%3===0?0xf49289:0xffb3a2;
    b(x,.18,2.68,.18,.32,2.41*w,pink);
    b(x,.36,2.68,.18,.12,2.16*w,0xffebcf);
    for(let k=0;k<15;k++){
      const t=k/14;
      b(9.7+i*.17*(.44+.56*t),.31+2.28*w*t,1.73-.66*t,.19,.2,.3,
        k===14?0xffeee0:i%3===0?0xffcda9:k<6?0xdc7080:pink);
    }
  }
  function sparkle(v:VoxelBuilder,x:number,y:number,z:number,s:number){
    for(let i=-4;i<=4;i++){
      const n=[10,5,3,1,1][Math.abs(i)];
      v.box(x+i*s,y,z,s,n*s,2*s,Math.abs(i)<2?0xfff49f:0xffbd43);
    }
  }
  for(const [x,z,s] of [[1,6,.09],[12,6.7,.08],[11.8,2.4,.12],[1.3,3,.14],[4,7,.06],[8.8,6.1,.05]]){
    sparkle(light,x,s*2,z,s);
    for(let i=0;i<7;i++)light.box(x+rand()*1.48-.74,.06,z+rand()*.74,.12,.12,.12,0xffda72);
  }
  const star=new VoxelBuilder();
  sparkle(star,0,0,0,.132);
  const comet=star.toMesh({emissive:0xffcf3b,emissiveIntensity:.87});
  const foam=tide.map(v=>v.toMesh({emissive:0xabecff,emissiveIntensity:.29}));
  group.add(...foam);
  group.add(sand.toMesh({receiveShadow:true}),light.toMesh({emissive:0xffac33,emissiveIntensity:.48}),comet);
  const times=[0,.82,1.57,2.11,2.48],xs=[.7,3,5.9,7.85,8.97];
  return (t:number)=>{
    const u=t%8;
    foam.forEach((m,i)=>{m.position.z=.24*Math.sin(1.63*t-i*.47)-.07});
    const k=times.findIndex(end=>end>u)-1;
    if(k>=0){
      const p=(u-times[k])/(times[k+1]-times[k]);
      comet.position.set(xs[k]+p*(xs[k+1]-xs[k]),.49+(k===0?5*(1-p*p):4*p*(1-p)*[0,2.6,1.31,.69][k]),2.8);
    }else{
      const p=Math.min(1,(u-2.48)*1.9);
      comet.position.set(8.97+.73*p,.49+.57*Math.sin(p*Math.PI/2),2.8);
    }
    comet.rotation.z=-Math.min(u,3)*Math.PI;
    comet.scale.setScalar(Math.min(1,(8-u)*3));
  };
}

export function windBells(group:T.Group){
  const tree=new VoxelBuilder(),rand=seededRand(151),b=tree.box.bind(tree);
  for(let i=-21;i<=21;i++)for(let j=-15;j<=15;j++){
    const x=7+i*.4,z=5+j*.4,r=Math.hypot((i-2*Math.sin(j*.45))/20,j/15);
    if(r>1)continue;
    const h=1.34+3*(1-r)+rand()*.53;
    b(x,-h/2-.15,z,.402,h,.402,0x75432f);
    const meadow=Math.sin(x*1.35-z*.76)+Math.cos(z*2+x*.45)+rand()*.54;
    b(x,-.29,z,.4,.58,.4,r>.86?0x76954a:meadow<-.62?0x93b451:meadow>.97?0xc4d46a:0xacc458);
    if(r>.58&&rand()<.28){
      for(let k=0;k<3;k++)b(x+k*.095,.046+k*.052,z,.14,.09,.07,k===2?0xe2df85:0x7c9e38);
      if(rand()<.26)b(x+.25,.22,z,.135,.12,.13,0xfff7ca);
    }
    if(Math.abs(j)>8&&rand()<.53){
      const n=2+Math.floor(rand()*4);
      for(let a=0;a<n;a++)b(x+a*.09,.05+a*.079,z,.15,.126,.095,a===n-1?0xffda72:0x809939);
    }
  }
  function branch(x:number,y:number,z:number,dx:number,dy:number,w:number){
    for(let j=0;j<=36;j++){
      const t=j/36,d=w*(1-.65*t),a=x+t*dx,h=y+t*dy+.25*Math.sin(t*Math.PI*2);
      b(a,h,z,d+.14,d+.11,d,0x623527);
      b(a,h+d*.12,z+d*.48,d*.46+.1,d*.31,.1,0x985334);
      if(d>.44&&dy>dx){
        b(a-d*.29,h,z+d*.51,.13,d*.47,.076,0x442728);
        if(j%9<6)b(a+d*.25,h,z+d*.51,.11,.23,.08,0xc4733e);
      }
    }
  }
  branch(1.34,0,1.76,3.92,5.45,1.28);
  branch(3.63,3,1.76,8.39,1.68,.78);
  branch(5,5.31,1.76,4.56,.69,.62);
  branch(9.14,4.05,1.76,1.65,1.5,.41);
  for(const [x,y] of [[5,5.75],[7.2,6.26],[10.64,5.68],[12,4.92],[2.82,4.9]]){
    for(let i=0;i<28;i++){
      const t=rand(),z=1.72+rand()*1.9-.95,h=y+rand()*.65;
      b(x+t*2.53,h,z,1.55-t,.53,.63,h-y>.4?0xf6b444:t>.67?0xd96824:0xb94520);
    }
  }
  for(const [cx,cy,cz,w] of [[3.9,5.68,2,1.95],[6,6.51,1.42,2.44],[8.6,6.83,1.48,2.68],[10.8,6.14,2,2.24],[12.8,5.34,1.72,2.07]]){
    for(let i=-6;i<=6;i++)for(let j=-3;j<=3;j++){
      const r=1-(i/6.5)**2-(j/3.6)**2+.13*Math.cos(i*2.2+j+cx);
      if(r<0)continue;
      const x=cx+i*w/6,y=cy-i*.052,z=cz+j*.46,h=.15+Math.round((r*.88+rand()*.24)*5)/5;
      const fringe=.12*Math.sin(i*1.83+j+cx);
      b(x,y-.14+fringe,z,w/6+.01,.48,.47,0xa43b1c);
      b(x,y+h/2-.06,z,w/6+.01,h+.12,.47,j>1?0xdc571b:0xef8120);
      if(j===3&&i%3!==0)b(x+.17,y+.08+fringe,z+.31,.52,.32,.29,i%2?0xffad29:0xe6711b);
      b(x,y+h,z,w/6+.012,.14,.48,r>.59?0xffcf4f:rand()<.5?0xffad23:0xff9525);
    }
  }
  for(const dx of [-1.4,1.15,2.7])for(let i=0;i<19;i++){
    const t=i/18,d=.63*(1-t)+.1;
    b(1.38+dx*t,.25*(1-t),1.76+t*1.68,d,d,d,0x74402b);
  }
  const leaves=new VoxelBuilder();
  for(let i=0;i<32;i++){
    const x=rand()*11,z=2.8+rand()*5;
    b(x,.035,z,.2,.064,.095,i%2?0xf7ab24:0xdf6726);
    if(i%4===0)leaves.box(x,rand()*2.6,z,.22,.083,.14,0xffae2b);
  }
  const drifting=leaves.toMesh();
  group.add(drifting);
  const bells:T.Mesh[]=[];
  for(const [x,y,len,s] of [[4.5,3.38,.44,.68],[6,3.75,.82,.93],[7.55,3.89,.39,.74],[9.38,3.97,.66,1.53],[11.65,4.59,1.02,.8]]){
    const bell=new VoxelBuilder(),v=bell.box.bind(bell),big=s>1;
    v(0,-len/2,0,.055,len,.055,0x9b3928);
    for(let i=0;i<7;i++){
      const w=s*[.23,.52,.71,.78,.81,.85,1.07][i],h=-len-i*.14*s;
      const c=i===6||i===1?0xffc657:i===4?0x874521:0xc47b2e;
      if(big&&i>2){
        v(0,h,-.27*s,w,.15*s,.26*s,0x663b27);
        for(const side of [-1,1])v(side*(w/2-.08*s),h,0,.16*s,.15*s,.72*s,c);
      }else if(x===6&&i===6)v(-.13,h,0,w-.26,.15*s,w,c);
      else v(0,h,0,w,.15*s,w,c);
    }
    if(big){
      const h=-len-.87*s;
      v(0,h,.24,1.28,.23,.93,0x8d4b23);
      for(let j=0;j<8;j++)v(-.56+j*.16,h+.09+rand()*.09,.71,.19,.09,.12,0xd89343);
      for(const a of [-.28,.23]){
        v(a,h+.31,.34,.38,.36,.41,0xffefae);
        v(a,h+.28,.59,.15,.1,.16,0xf28c31);
        for(const side of [-1,1])v(a+side*.112,h+.37,.55,.052,.068,.04,0x372635);
      }
    }else{
      v(0,-len-s,0,.13,.33,.13,0x5a3523);
      for(let j=0;j<10;j++)v(j*.111,-len-s-.16-.055*j+.09*Math.sin(j*.64),0,.15,.19,.06,x===6?0x2ea2a1:0xe85532);
    }
    const mesh=bell.toMesh();
    mesh.position.set(x,y,1.94);
    group.add(mesh);bells.push(mesh);
  }
  group.add(tree.toMesh({receiveShadow:true}));
  return (t:number)=>{
    const wind=Math.max(0,Math.sin(t*.82)+.42);
    const p=t*.82%(2*Math.PI);
    drifting.visible=p<Math.PI;
    drifting.position.set(.45+1.35*(1-Math.cos(p)),.04+.44*Math.sin(p)**2,0);
    drifting.scale.y=Math.max(.01,Math.sin(p));
    bells.forEach((m,i)=>{m.rotation.z=i===3?0:(i===1?.11:0)*Math.sin(4*t)+wind*(.21+.1*Math.sin(t*3-i))});
  };
}
