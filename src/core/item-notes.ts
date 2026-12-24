import { ITEMS } from "../data/items.ts";
import { crops } from "../data/game-data.ts";
import { FISH } from "../data/fish.ts";
import { CULINARY_RECIPES, formatCulinaryIngredients, WENDY_MEDICINES } from "./culinary.ts";
import { kitRecipes,mineBench } from "./mine-kit.ts";
import { MACHINE_RECIPES } from "./crafting.ts";

export function itemNotes(){
  const notes:Record<string,string>={};
  const seasons={spring:"春",summer:"夏",autumn:"秋",winter:"冬"};
  const uses=(id:string)=>{
    const recipes=[...CULINARY_RECIPES,...MACHINE_RECIPES].filter(r=>r.ingredients.some(i=>
      i.kind==="item"?i.id===id:i.kind==="anyOf"&&i.ids.includes(id)));
    const names=[...recipes,...kitRecipes.filter(r=>Object.hasOwn(r.materials,id)),...mineBench.filter(r=>Object.hasOwn(r.ingredients,id))].map(r=>r.name);
    return names.length?"可制作："+names.slice(0,4).join("、")+"。":"";
  };
  for(const item of ITEMS){
    const recipe=CULINARY_RECIPES.find(r=>r.id===item.id);
    const gains=[["饱食",item.hungerGain],["体力",item.energyGain],["健康",item.hpGain]]
      .filter(([,v])=>v).map(([k,v])=>k+" +"+v).join(" · ");
    const source=recipe?"用料："+formatCulinaryIngredients(recipe)+"。":kitRecipes.find(r=>r.consumable===item.id)?.effect??mineBench.find(r=>r.id===item.id)?.desc;
    notes[item.id]=[WENDY_MEDICINES.find(m=>m.id===item.id)?.desc??source,uses(item.id),gains].filter(Boolean).join("\n");
  }
  for(const c of crops()){
    const when=c.seasons.map(s=>seasons[s]).join("、");
    notes["seed:"+c.id]=when+"季可播种，"+c.growDays+" 天成熟。"+(c.regrowDays?"此后每 "+c.regrowDays+" 天可再收获。":"");
    notes[c.id]=when+"季作物。"+(notes[c.id]||uses(c.id));
  }
  for(const f of FISH)notes[f.id]=(f.water==="lake"?"湖泊":"海滩")+(f.depth==="deep"?"深水":"浅水")+"鱼。"+
    (f.seasons?f.seasons.map(s=>seasons[s]).join("、")+"季出没。":"")+(f.requiresBait?"需要鱼饵。":"")+uses(f.id);
  const specific:Record<string,string>={
    bait_worm:"深水垂钓用的蚯蚓饵。",bait_sea_lure:"出海垂钓时使用的拟饵。",flower_bouquet:"扎好的花束，可以送给镇民。",dried_flowers:"晾干后仍保留花色的花材。",
    clay:"在熔炉里烧成砖。",iron_ore:"用熔炉冶炼成铁锭。",gold_ore:"用熔炉冶炼成金锭。",
    deep_sea_ore:"深部矿物，用于冶炼高压铜锭。",obsidian_ore:"用于冶炼黑曜合金。",lumen_ore:"用于冶炼辉金锭。",
    fish_roe:"鱼类产出的鱼卵。",floral_oil:"从花材中提炼的芳香油脂。",refined_fish_oil:"精炼后的鱼类油脂。",lumen_revive_elixir:"放在背包里，濒死时自动消耗一瓶。动态矿洞恢复至 30 健康，年轮之梦恢复至 50 健康。",
    hay:"供畜舍里的动物进食。",fodder_grass:"在农场播种，长成后收割牧草。",
    strange_seed:"世界树的种子，带去翻新后的图书馆鉴定。",
    root_dew:"从梦中树根带回的露水，世界树升三阶时要用。和在梦里花的梦露不同。",
    world_tree_resin:"来自年轮之梦的树心。世界树升四阶、开启云冠浮岛时要用。",
    lumen_feather:"从云冠浮岛带回的晶羽。世界树升五阶、六阶时要用。",
    meteor_wish:"再次击败辉灵后获得。晴天 19:00 起可在户外放飞，全镇每晚一次。",
    world_tree_catalyst:"培育世界树时消耗的催化剂。",
    goose_down:"可加工成羽绒布。",wool:"可以织成毛呢布。",wool_cloth:"用羊毛织出的厚布。",down_cloth:"以鹅绒加工的保暖布料。",chicken_bone:"处理鲜鸡肉时留下的骨料。",goose_fat:"处理鹅肉时取得的油脂。",sheepskin:"畜牧生产得到的羊皮。",cowhide:"畜牧生产得到的牛皮。",beef_bone:"处理牛肉时留下的骨料。",bay_town_trophy:"海湾镇的纪念奖杯，不可出售。",
  };
  for(const item of ITEMS)if(!notes[item.id]){
    const id=item.id;
    notes[id]=specific[id]??(id.startsWith("keepsake_")?"镇民送给你的纪念品。":
      item.kind==="seed"?"在农场栽种，长成树木。":id.startsWith("sprinkler_")?"自动浇灌附近的农田。":
      id.startsWith("tree_fert")?"用于培育树木。":id.startsWith("fert_speed")?"施在田里，加快作物成熟。":
      id.startsWith("fert_quality")?"施在田里，改善收成品质。":
      ["pressurized_copper_bar","obsidian_alloy","lumen_gold_bar"].includes(id)?"熔炉冶炼的高级金属，可用于装备升级。":"");
  }
  return notes;
}
