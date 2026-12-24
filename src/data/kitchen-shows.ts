// Fixed premiere day since settlement, independent of the starting season.
export interface KitchenShow {
  id:string;name:string;day:number;hungerGain:number;energyGain:number;sellPrice:number;hpGain?:number;season?:"spring"|"summer"|"autumn";
  ingredients:string[][];seasonings?:Partial<Record<"oil"|"salt"|"sugar"|"vinegar",number>>;tip:string;
}
function dish(id:string,name:string,day:number,hungerGain:number,energyGain:number,sellPrice:number,ingredients:string[][],tip:string,seasonings?:KitchenShow["seasonings"]):KitchenShow{
  return {id,name,day,hungerGain,energyGain,sellPrice,ingredients,tip,seasonings};
}
export const kitchenShows:KitchenShow[]=[
  {...dish("garlic_clams","蒜香蛤蜊",8,58,38,82,[["clam"],["clam"],["clam"],["garlic"]],"蒜末用油煸成金黄，倒入蛤蜊，盖锅焖到开口。",{oil:1}),hpGain:25,season:"summer"},
  {...dish("crab_congee","蟹肉粥",8,72,42,98,[["sea_crab"],["rice"]],"先把粥熬稠，再拆入蟹肉煮透，加盐调味。",{salt:1}),hpGain:35,season:"autumn"},
  dish("steamed_rice","白米饭",1,38,9,24,[["rice"]],"米淘好，添水没过米面。收干后别急着揭盖，焖一会儿更香。"),
  dish("garlic_beans","蒜香四季豆",4,42,13,56,[["green_bean"],["garlic"]],"豆角掐去两端，焖到完全熟透，再拌入蒜末。",{oil:1}),
  dish("garden_salad","田园什锦沙拉",7,36,16,55,[["kale","red_cabbage","lettuce"],["radish","cucumber","pea_shoot"]],"菜叶沥干水，根菜切薄片，端上桌前再拌醋。",{vinegar:1}),
  dish("jam_toast","果酱面包",10,56,14,72,[["bread"],["fruit_jam"]],"先把面包烘出脆边，趁热抹一层果酱。"),
  dish("corn_chowder","玉米浓汤",14,52,18,78,[["corn"],["milk","large_milk"]],"一半玉米捣成泥，一半留整粒，倒入牛奶小火煮。",{salt:1}),
  dish("fried_squash","香煎西葫芦",18,38,12,52,[["summer_squash"]],"厚切后擦去水分，两面煎出金边。",{oil:1}),
  dish("orchard_cup","夏日水果沙拉",22,30,22,58,[["apricot","pear","pomegranate"]],"杏、梨或石榴，选手头最熟的，切块或剥粒，凉一凉再吃。"),
  dish("fish_onigiri","鱼干饭团",25,58,18,85,[["steamed_rice"],["dried_fish"]],"鱼干拆碎，包进温热的米饭里，轻轻捏成三角。"),
  dish("sauced_eggplant","酱烧茄子",29,48,16,96,[["eggplant"],["simmered_veggie_sauce"]],"茄子焖软后再裹菜酱，收汁就好。"),
  dish("yam_congee","山药粥",33,51,14,71,[["rice"],["yam"]],"米粒煮开花，再下山药丁，煨到绵软。"),
  dish("baked_artichoke","奶酪焗洋蓟",37,55,20,112,[["artichoke"],["artisan_cheese"]],"洋蓟去硬叶，铺上奶酪焗到微焦。"),
  dish("woodland_rice","山野杂菜饭",41,60,16,105,[["steamed_rice"],["dried_mushroom","dried_fern","dried_veggie"]],"先泡软干菜，煮熟后拌入饭里，最后焖上片刻。"),
  dish("radish_goose","萝卜炖鹅",45,72,24,156,[["winter_turnip"],["fresh_goose"],["simmered_stock_jelly"]],"高汤冻化开，先炖鹅肉，再下冬萝卜吸足汤汁。"),
  dish("winter_hotpot","冬日暖锅",49,68,22,132,[["winter_cabbage","bok_choy"],["snow_pea"],["simmered_stock_jelly"]],"一块高汤冻煮出汤底，菜梗先下，叶片和雪豌豆随后。"),
  dish("jerky_rice","腌菜肉干炒饭",53,66,19,118,[["steamed_rice"],["pickled_veggie"],["jerky"]],"腌菜沥干切碎，肉干切丁，和米饭一起炒散。"),
  dish("fruit_oats","果干麦片粥",57,55,17,89,[["wheat"],["dried_fruit"],["milk","large_milk"]],"麦粒压碎，小火煮软。牛奶和果干最后放，果香才留得住。"),
  {...dish("garlic_shoots","蒜香豌豆苗",3,48,28,52,[["pea_shoot"],["pea_shoot"],["garlic"]],"蒜末炒香后再放豆苗，翻两下便出锅。"),hpGain:16,season:"spring"},
  {...dish("chili_spinach","凉拌空心菜",31,46,32,62,[["water_spinach"],["water_spinach"],["hot_pepper"]],"空心菜焯熟沥干，拌入辣椒碎和醋。",{vinegar:1}),hpGain:15,season:"summer"},
  {...dish("garden_sandwich","田园三明治",59,65,30,78,[["lettuce"],["bread"],["egg","large_egg","goose_egg"]],"生菜擦干水，夹上切片的熟蛋，面包才不会发软。"),hpGain:25,season:"autumn"},
];
