import { MINE_MONSTERS } from "./mine.ts";
import type { Site, Shallow } from "./shallow.ts";
import type { Bot } from "../types.ts";
import {catalogItem} from "../data/items.ts";
import {WORLD_TREE_MONSTERS} from "./world-tree.ts";

type Kind="温和"|"领地"|"敌对"|"守卫"|"精英";
function species(base:string,site:Site,kind:Kind,note:string,name?:string,drop?:string){
  const m=MINE_MONSTERS.find(x=>x.id===base)!;
  const dragon=name==="黑曜海龙";
  return {site,kind,note,monster:{...m,name:name??m.name,id:name?site+"_wild":m.id,
    isBoss:kind==="守卫",dropId:drop??m.dropId,dropCount:kind==="守卫"?m.dropCount:dragon?3:1,
    ...(dragon?{hp:150,atk:36}: {})}};
}
export const fauna=[
  species("cave_slime","fork","温和","它把两粒碎石裹在肚子里，滚起来像一只拨浪鼓。"),
  species("rock_beetle","west","领地","铜甲刮过岩壁，留下两道并排的浅沟。",undefined,"hard_carapace"),
  species("cave_slime","bend","敌对","灯一晃，岩顶的黑伞便一把接一把地打开了。","矿洞蝙蝠","monster_wing"),
  species("rock_beetle","copper","温和","它只把没用的碎石推到洞外。跟着新土走，常能找到铜。","掘地鼹鼠","copper_ore"),
  species("rock_beetle","ford","领地","它往石堆里一坐，只有两颗眼睛还在转。","碎石精","quartz"),
  species("cave_slime","camp","温和","它把亮闪闪的东西埋在旧饭盒底下。","黄金史莱姆","monster_essence"),
  species("boss_crystal_golem","nest","守卫","每迈一步，肩上的晶簇便齐声作响。"),
  species("azure_jelly","quay","温和","触须擦亮了水下的旧船缆。"),
  species("frost_spider","ledge","敌对","栈道上绷着细线。落下一滴水，整张网都颤起来。"),
  species("azure_jelly","falls","温和","它追着矿灯飞，翅尖的粉末留在灯罩上。","晶翼蛾","monster_wing"),
  species("frost_spider","ice","温和","它在冰下停住，隔着一掌厚的冰跟人对望。","寒潭螈","glow_gland"),
  species("frost_spider","geode","领地","一只寄居蟹背着茶杯爬过，杯柄上还挂着半截茶包线。","冰壳寄居蟹","hard_carapace"),
  species("azure_jelly","mirror","温和","水面有两轮月亮，其中一轮正在慢慢游近。","月光水母","crystal_shard"),
  species("boss_frost_crab","crab","守卫","钳尖敲响冰面，水帘后传来低沉的回声。"),
  species("magma_wisp","steam","敌对","白汽散尽，有一小团火还停在半空。"),
  species("obsidian_guard","gold","领地","镐尖才碰到矿石，管口便齐刷刷朝这边转了过来。"),
  species("obsidian_guard","arch","温和","爬过的石面像刚上过釉，凉了才好捡。","熔岩螺","obsidian_core"),
  species("magma_wisp","reef","温和","脚步停下，盲虾也停下。轻敲两下，沙里探出一排须。","深海盲虾","glow_gland"),
  species("magma_wisp","tide","敌对","潮水未退，它已经在盐线上等着了。","蒸汽蜥蜴","hard_carapace"),
  species("boss_core_wyrm","chimney","领地","那条黑色的山脊翻了个身。过了好久，尾巴才游过去。","黑曜海龙","monster_essence"),
  species("boss_core_wyrm","eel","守卫","根须间传来第二道脉搏，比泉水慢了一拍。"),
];
type Species=typeof fauna[number];
export type Journal=Record<string,{first:string;day:number;level:number;visits:Record<string,number>;wins:number}>;
export function animal(z:Shallow,site:Site){
  const f=fauna.find(x=>x.site===site);
  if(!f)return;
  const start=site==="chimney"?z.depths!.vent.start!:z.start;
  if((site==="camp"||site==="chimney")&&((Math.imul(z.seed^Math.imul(start,2654435761),1664525)+site.length*1013904223)>>>0)>=4294967296/5)return;
  return f;
}
export function logAnimal(z:Shallow,b:Bot,f:Species,level:number,win=false){
  const book:Journal=z.journal??={};
  const entry=book[f.monster.id]??={first:b.name,day:z.day,level,visits:{},wins:0} as Journal[string];
  entry.level=Math.max(entry.level,level);
  if(level===1)entry.visits[b.id]=(entry.visits[b.id]??0)+1;
  if(win)entry.wins++;
}
export function fieldGuide(z:Shallow,id:string){
  return fauna.flatMap(({monster:m,note,kind})=>{
    const e=z.journal?.[m.id];
    return e?[{id:m.id,名称:m.name,区域:m.zone,类型:kind,首见:[e.first,e.day],本人目击:e.visits[id]??0,战胜:e.wins,
      习性:e.level>=2?note:undefined,素材:e.level>=3?catalogItem(m.dropId)?.name:undefined,
      战力:e.level>=3&&kind!=="温和"?[m.hp,m.atk,m.def,m.agi]:undefined}]:[];
  });
}

export function dreamGuide(book:Journal|undefined,id:string){
  return WORLD_TREE_MONSTERS.flatMap(m=>{
    const e=book?.[m.id];
    const kind:Kind=m.isBoss?"守卫":["sun_hawk","hollow_doll"].includes(m.id)?"精英":"敌对";
    return e?[{id:m.id,名称:m.name,区域:m.zone,类型:kind,首见:[e.first,e.day],本人目击:e.visits[id]??0,战胜:e.wins,
      习性:m.skillDesc,素材:e.wins&&!m.isBoss?catalogItem(m.dropId)?.name:undefined,
      战力:e.wins?[m.hp,m.atk,m.def,m.agi]:undefined}]:[];
  });
}
