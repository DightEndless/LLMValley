import * as T from "../../vendor/three.module.min.js";
const themes={
  copper:["#181525","#604052","#493040","#312436","#221d2c","#ffae64"],
  blue:["#0e1733","#3988a0","#285577","#183759","#12233c","#7afaff"],
  vent:["#112137","#965050","#633849","#342439","#211e32","#ff9145"],
  wood:["#102632","#679072","#406450","#244540","#142f32","#ffe784"],
  sky:["#4879bc","#ffc6a1","#948dbe","#696fa5","#494d80","#fff5cd"]
};
const cache=new Map<string,T.Texture>();
export function backdrop(key:keyof typeof themes){
  const cached=cache.get(key);
  if(cached)return cached;
  const c=document.createElement("canvas");
  c.width=480;c.height=270;
  const g=c.getContext("2d")!,p=themes[key];
  let seed=732;
  const rand=(n:number)=>Math.floor(((seed=seed*16807%2147483647)/2147483647)*n);
  const wash=g.createLinearGradient(0,0,0,210);
  wash.addColorStop(0,p[0]!);wash.addColorStop(1,p[1]!);
  g.fillStyle=wash;g.fillRect(0,0,480,270);
  if(key==="sky"){
    for(let i=0;i<30;i++){
      const x=rand(480),y=rand(155);
      g.fillStyle="#fff6e563";
      for(let k=0;k<4;k++)g.fillRect(x+k*5,y-k*3,50-k*11,3);
    }
  }else for(let x=-20;x<480;x+=12+rand(24)){
    g.fillStyle=p[3]!;
    const h=35+rand(80);
    for(let j=0;j<5;j++)g.fillRect(x+j*3,0,30-j*6,h+j*9);
    if(key==="wood")g.fillRect(x+10,0,5+rand(10),270);
  }
  for(let k=0;k<3;k++){
    for(let x=-24;x<480;x+=9+rand(14)){
      const y=134+k*48+rand(36)-Math.round(Math.cos(x*.04)*18);
      g.fillStyle=p[k+2]!;
      for(let j=0;j<6;j++)g.fillRect(x+j*3,y-j*6,36-j*6,200);
      if(key==="wood")g.fillRect(x,y-26,36,15);
      if(key!=="sky"&&!rand(3)){
        g.fillStyle=p[5]!;
        g.fillRect(x+16,y-33,2,4);
      }
    }
  }
  g.fillStyle=p[5]!;
  for(let i=0;i<95;i++)g.fillRect(rand(480),rand(270),1,1);
  const texture=new T.CanvasTexture(c);
  texture.colorSpace=T.SRGBColorSpace;
  texture.magFilter=T.NearestFilter;
  cache.set(key,texture);
  return texture;
}
