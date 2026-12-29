type Site={x:number;z:number;rx:number;rz:number;r:{site:string}};

// Approximate depth inside the shore, in district tiles. Only the visual
// terrain follows these curves; the expedition graph stays authoritative.
export function riverCourse(sites:Site[]){
  const points=new Map(sites.map(c=>[c.r.site,c]));
  const depths=new Map<string,number>();
  function pool(x:number,z:number,w:number,h:number){
    for(let i=Math.floor(x-w);i<=x+w;i++)for(let j=Math.floor(z-h);j<=z+h;j++){
      const fold=.64*Math.sin(i*.49+j*.26)+.39*Math.sin(j*.81-i*.39);
      const d=(1-Math.hypot((i-x)/w,(j-z)/h))*Math.min(w,h)+fold*Math.min(1,h*.18);
      const key=i+":"+j;
      if(d>(depths.get(key)??0))depths.set(key,d);
    }
  }
  function reach(a:Site,b:Site,width:number,bow:number){
    const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    if(!len)return;
    for(let i=0;i<=Math.ceil(len*2);i++){
      const t=i/Math.ceil(len*2),wave=Math.sin(Math.PI*t)*(bow+2.1*Math.sin(t*6+a.x));
      const x=a.x+dx*t-wave*dz/len;
      const z=a.z+dz*t+a.rz+(b.rz-a.rz)*t+(width>3?4:1)+wave*dx/len;
      const w=width*(1+.16*Math.cos(x*.41+z*.23));
      pool(x,z,w,w);
    }
  }
  const main=["blue","ice","quay","falls","crab"].flatMap(id=>points.get(id)??[]);
  for(let i=1;i<main.length;i++)reach(main[i-1]!,main[i]!,5.6,i%2?4:-1);
  for(const c of sites){
    const site=c.r.site;
    const lake=site==="mirror",bay=["blue","quay","wheel","reed","shoal","shell"].includes(site);
    if(lake||bay){
      const side=Math.sin(c.x+c.z)>0?1:-1;
      pool(c.x,c.z+c.rz+1,lake?11:7.5,lake?8:5.1);
      pool(c.x+side*c.rx,c.z+c.rz+3,lake?7:4.6,lake?5.4:3.7);
    }
    if(main.includes(c)||(!lake&&!bay&&site!=="pump"&&site!=="raft"))continue;
    const target=main.reduce<Site|undefined>((best,p)=>!best||
      Math.hypot(c.x-p.x,c.z-p.z)<Math.hypot(c.x-best.x,c.z-best.z)?p:best,undefined);
    if(target)reach(c,target,2.27,Math.cos(c.z)*6);
  }
  // Split around rock outcrops where a channel meets a solid chamber.
  for(const c of sites){
    const w=c.rx+2,h=c.rz+2;
    const across=(s:number)=>Array.from({length:2*h+1},(_,i)=>depths.has((c.x+s*w)+":"+(c.z-h+i))).some(Boolean);
    const vertical=(s:number)=>Array.from({length:2*w+1},(_,i)=>depths.has((c.x-w+i)+":"+(c.z+s*h))).some(Boolean);
    const down=vertical(1)&&vertical(-1);
    if(!down&&!(across(-1)&&across(1)))continue;
    for(let j=0;j<=28;j++){
      const a=j*Math.PI/28-(down?Math.PI/2:0);
      pool(c.x+(w+1)*Math.cos(a),c.z+(h+1)*Math.sin(a),2.35,2.15);
    }
  }
  return depths;
}
