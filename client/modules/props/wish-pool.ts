import * as T from "../../vendor/three.module.min.js";

export function wishPool(parent:T.Group,flowers:boolean[],changed:boolean[]=[]){
  const pool=new T.Group();
  pool.position.set(38.5,0,29.7);
  parent.add(pool);
  function mesh(g:T.BufferGeometry,c:number,x:number,y:number,z:number,light=false){
    const m=new T.Mesh(g,light?new T.MeshBasicMaterial({color:c}):new T.MeshStandardMaterial({color:c}));
    pool.add(m);m.position.set(x,y,z);return m;
  }
  const tau=2*Math.PI;
  for(const [i,c] of [0x376667,0x86e0bc,0x38b5ab,0x22858b,0x185770].entries())
    mesh(new T.CylinderGeometry(1.28-i*.18,1.34-i*.18,i? .012:.18,24),c,0,i?.18+i*.008:.09,0,i>0);
  for(let i=0;i<24;i++){
    const a=tau*i/24,x=Math.sin(a),z=Math.cos(a);
    const h=.21+.09*Math.cos(i*3)-.08*z;
    mesh(new T.BoxGeometry(.39,h+.1,.29),[0x827662,0x746552,0x9b8c6e][i%3]!,1.3*x,h/2,1.3*z).rotation.y=a;
    if(i%3===0)mesh(new T.OctahedronGeometry(.16),0xa4ffe0,1.29*x,h+.08,1.29*z,true).scale.y=1.7;
    if(i%2===0||flowers.every(Boolean)){
      mesh(new T.OctahedronGeometry(.22),0x609f65,x*1.46,.17,z*1.46).scale.y=.46;
      if(flowers.every(Boolean))mesh(new T.OctahedronGeometry(.09),0xffdfa3,x*1.46,.28,z*1.46,true);
    }
  }
  for(const side of [-1,1]){
    const path=new T.CatmullRomCurve3([[-2.7,-2.3],[-1.6,-1.45],[side*1.19,-.88],[side*1.44,.06],[side*.9,1.13]].map(([x,z],i)=>new T.Vector3(x!,[.05,.27,.4,.26,.1][i]!,z!)));
    mesh(new T.TubeGeometry(path,22,.14,6,false),0x75513c,0,0,0);
  }
  const blooms=flowers.map((open,i)=>{
    const a=tau*i/6,x=.79*Math.sin(a),z=.79*Math.cos(a);
    const leaf=mesh(new T.OctahedronGeometry(.17),open?0xffcb55:0xffdd74,x,.51,z,true);
    leaf.rotation.set(.39,a+.5,.38);
    if(!open){
      leaf.scale.set(.68,.36,1.62);
      leaf.material.transparent=true;leaf.material.opacity=.86;
    }
    else for(let j=0;j<5;j++){
      const b=tau*j/5;
      const petal=mesh(new T.OctahedronGeometry(.15),j%2?0xffb8af:0xfff2d3,0,0,0,true);
      leaf.add(petal);petal.position.set(.17*Math.sin(b),.02,.17*Math.cos(b));petal.scale.set(.7,.48,1.1);petal.rotation.y=b;
    }
    return leaf;
  });
  const stars=Array.from({length:26},(_,i)=>{
    const r=.19+.88*((i*17)%26)/26;
    return mesh(new T.OctahedronGeometry(.027),0xfffbd6,r*Math.sin(i*2.4),.23,r*Math.cos(i*2.4),true);
  });
  const ring=mesh(new T.RingGeometry(.97,1,36),0xb9fff1,0,.222,0,true);
  ring.rotation.x=-Math.PI/2;ring.material.transparent=true;
  let start:number|undefined;
  return (t:number)=>{
    start??=t;
    const u=(t-start)%4/4;
    ring.scale.setScalar(.1+u);ring.material.opacity=.8*(1-u);
    const pulse=Math.sin(Math.PI*Math.min(1,(t-start)/2));
    blooms.forEach((m,i)=>{
      m.position.y=.49+.07*Math.sin(t*1.4+i)+(changed[i]?.33*pulse:0);
      m.rotation.y=t*.24+i;
      if(changed[i])m.material.color.setHex(flowers[i]?0xffcb55:0xffdd74).lerp(new T.Color(0xfffede),pulse);
    });
    stars.forEach((m,i)=>{m.scale.setScalar(.8+.55*Math.sin(t*2+i));m.position.y=.23+(i%4===0?((u+i*.17)%1)*.8:0);});
  };
}
