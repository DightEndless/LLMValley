export const charms = ["岩甲胸针","风羽吊坠","萤光坠饰","矿工徽章","温泉护符","守望者徽记"] as const;
export type Charm = typeof charms[number];
export interface KitRecipe {
  name: string;
  price: number;
  materials: Record<string,number>;
  effect: string;
  plan?: string;
  consumable?: string;
}
export const kitRecipes: KitRecipe[] = [
  {name:"岩甲胸针",price:300,materials:{hard_carapace:4,copper_bar:2},effect:"环境伤害降低30%"},
  {name:"风羽吊坠",price:400,materials:{monster_wing:4,iron_bar:1},effect:"步行耗时降低15%"},
  {name:"萤光坠饰",price:600,materials:{glow_gland:3,crystal_shard:2},effect:"每趟提示一次遗漏线索",plan:"观察水母"},
  {name:"矿工徽章",price:500,materials:{quartz:3,iron_bar:2},effect:"采矿增产15%",plan:"修好营地"},
  {name:"温泉护符",price:900,materials:{obsidian_core:3,slime_gel:4},effect:"营地额外恢复15健康",plan:"发现热泉"},
  {name:"守望者徽记",price:1200,materials:{monster_essence:3,hard_carapace:5},effect:"全队初始护盾+4，不叠加",plan:"击败守关者"},
  {name:"萤光矿灯",price:350,materials:{glow_gland:3,copper_bar:2},effect:"照亮暗道",plan:"领旧矿灯"},
  {name:"攀岩绳",price:300,materials:{},effect:"从竖井抄近路"},
  {name:"探矿罗盘",price:800,materials:{iron_bar:3,quartz:3},effect:"显示邻路矿种",plan:"修通矿车道"},
  {name:"破岩包",price:100,materials:{},effect:"炸开碎岩，有噪声",consumable:"rock_breaker_pack"},
  {name:"回程绳",price:120,materials:{},effect:"直接返回值班室",consumable:"return_rope"},
];

interface BenchRecipe {
  name:string;
  id:string;
  ingredients:Record<string,number>;
  desc:string;
}
export const mineBench: BenchRecipe[] = [
  {name:"驱兽香",id:"repellent_incense",ingredients:{slime_gel:1,monster_wing:1},desc:"接下来两个新地点较少遇袭"},
  {name:"腺体驱兽香",id:"repellent_incense",ingredients:{slime_gel:1,glow_gland:1},desc:"用发光腺体替代薄翼"},
  {name:"甲壳树肥",id:"tree_fert_basic",ingredients:{hard_carapace:2,crystal_shard:1},desc:"用甲壳替代凝胶，制成初级树肥"},
  {name:"精华树肥",id:"tree_fert_basic",ingredients:{monster_essence:1},desc:"应急配方，制成初级树肥"},
];
