import {Resvg} from "@resvg/resvg-js";
import {mineRooms} from "../core/shallow.ts";
import {dreamRooms} from "./export-state.ts";
import type {GameWorld} from "../core/world.ts";
import type {Bot} from "../types.ts";
import type {MineRoom} from "../../client/modules/mine/scene.ts";
import {renderChamber} from "./render-chamber.ts";

export function expeditionView(w:GameWorld,b:Bot){
  const miner=w.townLife.shallow?.miners[b.id];
  const dream=w.townProjects?.worldTree?.dream;
  const asleep=dream?.day===w.day&&dream.run?.players[b.id];
  if(!asleep&&!miner?.at)return;
  const all:MineRoom[]=asleep?dreamRooms(w):mineRooms(w)??[];
  const here=all.find(r=>r.people.some(p=>p.id===b.id));
  if(!here)return;
  const known=new Set(asleep?b.dreamRoute?.filter(s=>s.day===w.day).map(s=>s.site):miner?.seen);
  known.add(here.site);
  const rooms=all.filter(r=>r.zone===here.zone&&known.has(r.site)).map(r=>({
    ...r,links:r.links.filter(id=>known.has(id)),
    field:{...r.field!,exits:r.field!.exits.filter(e=>known.has(e.a)&&known.has(e.b))},
    people:r.people.filter(p=>r===here||!asleep&&miner?.team&&w.townLife.shallow?.miners[p.id]?.team===miner.team)
      .map(p=>({...p,journey:undefined,track:undefined,preview:undefined,choice:"",leaving:false}))
  }));
  const current=rooms.find(r=>r.site===here.site)!;
  const name=(id:string)=>w.bots.get(id)?.name??id;
  const label=(r:MineRoom)=>r.name+(r.capacity?" · 余矿 "+r.remaining:"");
  const overview="当前位置："+label(current)+"。同处："+current.people.map(p=>name(p.id)).join("、")+
    "。已探索："+rooms.map(label).join("、")+"。已知相邻地点："+rooms.filter(r=>current.links.includes(r.site)).map(r=>r.name).join("、")+
    "。实际可选行动以当前探险选项为准。";
  return {map:asleep?"dream":"mine",overview,render(mode:"2d"|"3d"){
    if(mode==="3d")return renderChamber(w,b,current);
    const xs=rooms.map(r=>r.field.room.x),zs=rooms.map(r=>r.field.room.z);
    const left=Math.min(...xs),top=Math.min(...zs);
    const scale=Math.min(9,900/Math.max(1,Math.max(...xs)-left),640/Math.max(1,Math.max(...zs)-top));
    const width=Math.max(540,Math.ceil((Math.max(...xs)-left)*scale)+200);
    const height=Math.max(260,Math.ceil((Math.max(...zs)-top)*scale)+220);
    const point=(p:{x:number;z:number})=>[width/2+(p.x-(left+Math.max(...xs))/2)*scale,height/2+20+(p.z-(top+Math.max(...zs))/2)*scale];
    const esc=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
    const lines=rooms.flatMap(r=>r.field.exits.filter(e=>e.a===r.site).map(e=>
      '<polyline points="'+e.path.map(p=>point(p).join(",")).join(" ")+'" fill="none" stroke="#92baba" stroke-width="5"/>')).join("");
    const nodes=rooms.map(r=>{
      const [x,y]=point(r.field.room);
      const color=r===current?"#ffce72":"#ace4da";
      const who=r.people.map(p=>p.id===b.id?"我":name(p.id)).join("、");
      return '<g transform="translate('+x+' '+y+')"><rect x="-74" y="-28" width="148" height="56" rx="6" fill="#183441" stroke="'+color+'" stroke-width="2"/>'+
        '<text y="-4" fill="'+color+'">'+esc(r.name)+'</text><text y="18" font-size="14">'+esc(who+(r.capacity?"  矿 "+r.remaining:""))+'</text></g>';
    }).join("");
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" font-size="17" text-anchor="middle" fill="#ffffff"><rect width="100%" height="100%" fill="#10212d"/><text x="50%" y="34">'+(asleep?"年轮之梦":"矿区")+' · '+esc(b.name)+'的探索记录</text>'+lines+nodes+'</svg>';
    return new Resvg(svg,{font:{loadSystemFonts:true,defaultFontFamily:"Microsoft YaHei"}}).render().asPng();
  }};
}
