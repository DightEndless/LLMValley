import type {Item} from "../types.ts";
import {catalogItem} from "../data/items.ts";
import {cropById} from "../data/game-data.ts";
import {fishPrice} from "../data/fish.ts";
import {baseItemSellPrice} from "./inventory.ts";
import {isArtisanOutputId} from "./research.ts";

export const dreamNutrients = new Map<string,number>([
  ["deep_sea_ore",95], ["obsidian_ore",180], ["lumen_ore",320],
  ["root_dew",120], ["world_tree_resin",150], ["lumen_feather",240],
]);
const groups=["作物与水果","蛋奶肉与自制料理","水产","矿石与金属","加工制品"] as const;
const livestock=new Set(["egg","large_egg","goose_egg","milk","large_milk","fresh_chicken","fresh_goose","fresh_mutton","fresh_beef"]);
const seafood=new Set(["sea_crab","fish_roe"]);
const metals=new Set(["copper_bar","iron_bar","gold_bar","pressurized_copper_bar","obsidian_alloy","lumen_gold_bar"]);
const phase=(day:number)=>Math.floor((day-1)/5)%groups.length;

export function nutrientHint(day:number){
  const i=phase(day);
  return "世界树养分：第"+(Math.ceil(day/5)*5)+"天结束前，"+groups[i]+"双倍；下期"+groups[(i+1)%groups.length]+"。其余照常，梦境原料不翻倍。";
}

export function nutrientQuote(item:Item,day:number){
  const {id,kind}=item;
  const entry=catalogItem(id,kind);
  if(item.nonSellable||entry?.nonSellable||item.count<=0)return 0;
  let group=-1;
  if(kind==="crop"&&(entry||cropById(id)))group=0;
  else if(kind==="fish"&&fishPrice(id)!=null)group=2;
  else if(!entry)return 0;
  else if(dreamNutrients.has(id))group=-1;
  else if(isArtisanOutputId(id))group=4;
  else if(livestock.has(id)||entry.homemade)group=1;
  else if(seafood.has(id))group=2;
  else if(kind==="mineral"||metals.has(id))group=3;
  else if(kind!=="material"&&kind!=="forage")return 0;
  const base=item.unitPrice&&item.unitPrice>0?item.unitPrice:dreamNutrients.get(id)??baseItemSellPrice(item);
  return base*(group===phase(day)?2:1);
}
