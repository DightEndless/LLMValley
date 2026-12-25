import {apiUrl} from "../api-client.ts";
import type {RenderWorld} from "../../../src/render/export-state.ts";
export type Broadcast = NonNullable<RenderWorld["television"]>;
export function picture(canvas:HTMLCanvasElement,show?:Broadcast,loaded?:()=>void) {
  delete canvas.dataset.icon;
  canvas.width=144;canvas.height=84;
  const c=canvas.getContext("2d")!;
  const box=(x:number,y:number,w:number,h:number,color:string)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
  if(!show){box(0,0,144,84,"#17292c");box(4,4,136,3,"#324448");return}
  const dusk=show.channel==="nature";
  box(0,0,144,84,dusk?"#9377aa":"#72cde1");
  box(0,24,144,32,dusk?"#faa886":"#a3e1db");
  box(0,39,144,16,dusk?"#ffce9a":"#d0f2d9");
  for(let j=-9;j<=9;j++){
    const h=Math.floor(Math.sqrt(86-j*j));
    box(109-h,21+j,2*h,1,"#fff3aa");
  }
  for(const [x,y] of [[10,21],[67,9],[116,31]]){
    box(x,y,23,3,"#fff9ec");box(x+6,y-4,9,5,"#fff9ec");box(x+12,y-2,7,3,"#fff9ec");
  }
  for(let x=0;x<144;x+=2){
    const y=44+2*Math.floor(Math.sin(x/11)*4+Math.sin(x/7)*2);
    box(x,y,2,64-y,dusk?"#716088":"#70af93");
    const z=56+2*Math.floor(Math.sin(x/14)*3);
    box(x,z,2,70-z,dusk?"#453b68":"#368574");
  }
  box(0,62,144,22,dusk?"#756698":"#5abacd");
  for(let i=0;i<16;i++)box(93+(i*19)%33,63+i,3+i%8,1,"#ffe9a4");
  for(const x of [1,16,26,135,145]){
    const y=x===16?35:46;
    for(let i=0;i<10;i++)box(x-i,y+i*3,2*i+1,4,dusk?"#372e53":"#205856");
    box(x-1,y+30,3,7,"#493544");
  }
  if(show.icon && /^[a-z0-9_]+$/.test(show.icon)){
    box(49,15,46,55,"#805235");box(46,18,52,49,"#805235");
    box(50,17,44,50,"#fff0bd");box(48,20,48,44,"#fff0bd");
    const img=new Image();
    const key=show.icon;
    canvas.dataset.icon=key;
    img.onload=()=>{if(canvas.dataset.icon===key){c.imageSmoothingEnabled=false;c.drawImage(img,50,20,44,44);loaded?.()}};
    img.src=apiUrl("/assets/items/"+key+".png");
  }else if(show.forecast){
    const sky=show.forecast;
    if(sky!=="sunny"){
      const color=sky==="storm"?"#555171":sky==="rain"?"#7788a9":"#fff9ec";
      box(48,24,53,13,color);box(54,18,40,9,color);box(62,12,18,10,color);
      if(sky!=="cloudy")for(let i=0;i<10;i++){
        const x=51+9*(i%5),y=40+Math.floor(i/5)*10;
        if(sky==="snow"){box(x,y,5,1,"white");box(x+2,y-2,1,5,"white")}
        else {box(x,y,2,4,"#3263aa");box(x-1,y+3,2,3,"#3263aa")}
      }
    }
    c.fillStyle="#2d334a";c.font="bold 12px sans-serif";c.textAlign="center";
    box(48,61,50,17,"#fff0bd");c.fillText(({sunny:"晴",cloudy:"多云",rain:"雨",storm:"暴雨",snow:"雪"} as Record<string,string>)[sky]??"",73,74);
  }else if(show.title==="芦苇荡的黄昏"){
    for(const x of [45,65,82]) {
      box(x,61,10,4,"#fff4d9");box(x+7,57,5,6,"#fff4d9");box(x+12,60,3,1,"#ff953a");box(x+10,58,1,1,"#332330");
    }
  }
}
export function mountTelevision(){
  const dialog=document.createElement("dialog");
  dialog.className="tv-companion";
  dialog.setAttribute("aria-label","陪看电视");
  dialog.innerHTML='<header><span></span><button aria-label="关闭电视浮窗">×</button></header><div class="tv-glass"><canvas></canvas></div><h2></h2><p></p><footer></footer>';
  document.body.appendChild(dialog);
  dialog.querySelector("button")!.onclick=()=>dialog.close();
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
  let key="";
  const update=(s?:Broadcast)=>{
    if(!dialog.open)return;
    if(!s){dialog.querySelector("footer")!.textContent="本期播映结束";return}
    if(s.body!==key){
      key=s.body;
      picture(dialog.querySelector("canvas")!,s);
      dialog.querySelector("header span")!.textContent="●　"+s.station;
      dialog.querySelector("h2")!.textContent=s.title;
      dialog.querySelector("p")!.textContent=s.body;
    }
    const clock=[Math.floor(s.until/60)%24,s.until%60].map(n=>String(n).padStart(2,"0")).join(":");
    dialog.querySelector("footer")!.textContent=s.viewers.join("、")+(s.viewers.length>1?" 一起看":" 在看")+" · "+clock+" 播完";
  };
  return {update,close:()=>dialog.close(),open:(s:Broadcast)=>{if(!dialog.open)dialog.showModal();update(s)}};
}
