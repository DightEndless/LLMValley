import type { Item } from "../types.ts";

export type ItemShop = "shop_general" | "shop_tavern" | "shop_flower";
export type FishingBait = "bait_worm" | "bait_sea_lure" | "wild_berry";

interface CatalogItem extends Omit<Item, "count"> {
  buyPrice?: number;
  shop?: ItemShop;
  sellPrice: number;
  hungerGain?: number;
  energyGain?: number;
  hpGain?: number;
  homemade?: boolean;
  aliases?: readonly string[];
}

const food = (shop: ItemShop, id: string, name: string, buyPrice: number, hungerGain: number,
  energyGain?: number): CatalogItem => ({
    shop, id, name, kind: "food", buyPrice, sellPrice: Math.floor(buyPrice / 2), hungerGain, energyGain,
  });

export const BREAD = { id: "bread", name: "面包", price: 20 } as const;

import { kitchenShows } from "./kitchen-shows.ts";
export const ITEMS: readonly CatalogItem[] = [
  { id:"pea_shoot", name:"豌豆苗", kind:"crop", sellPrice:8, hungerGain:10, energyGain:5 },
  { id:"water_spinach", name:"空心菜", kind:"crop", sellPrice:12, hungerGain:14, energyGain:8 },
  { id:"lettuce", name:"生菜", kind:"crop", sellPrice:12, hungerGain:16, energyGain:6 },
  { id:"clam", name:"蛤蜊", kind:"material", sellPrice:16, aliases:["花蛤"] },
  { id:"sea_crab", name:"海蟹", kind:"material", sellPrice:32, aliases:["螃蟹"] },
  { id:"steamed_clams", name:"清蒸蛤蜊", kind:"food", sellPrice:42, hungerGain:38, energyGain:24, hpGain:12, homemade:true },
  { id:"steamed_crab", name:"清蒸海蟹", kind:"food", sellPrice:48, hungerGain:42, energyGain:28, hpGain:18, homemade:true },
  { id:"stir_greens", name:"清炒时蔬", kind:"food", sellPrice:24, hungerGain:36, energyGain:18, hpGain:8, homemade:true },
  { id:"egg_drop_soup", name:"鲜蔬蛋花汤", kind:"food", sellPrice:60, hungerGain:52, energyGain:26, hpGain:22, homemade:true },
  ...kitchenShows.map(({id,name,sellPrice,hungerGain,energyGain,hpGain})=>({
    id,name,sellPrice,hungerGain,energyGain,hpGain,kind:"food" as const,homemade:true
  })),
  { id: "keepsake_toby", name: "托比手绘的面包店地图", kind: "material", sellPrice: 0 },
  { id: "keepsake_belle", name: "贝儿的月牙纹贝壳", kind: "material", sellPrice: 0 },
  { id: "wendy_herbal_pack", name: "温蒂的草药包", kind: "food", sellPrice: 20, hungerGain: 0, energyGain: 0, hpGain: 15 },
  food("shop_general", BREAD.id, BREAD.name, BREAD.price, 38, 10),
  food("shop_general", "salt_croissant", "海盐可颂", 28, 42, 15),
  food("shop_general", "garlic_baguette", "蒜香法棍", 32, 46, 16),
  food("shop_general", "berry_scone", "浆果司康", 36, 36, 25),
  food("shop_general", "veggie_pie", "土豆蔬菜咸派", 42, 58, 22),
  food("shop_general", "pumpkin_pie", "南瓜奶油派", 55, 50, 32),
  food("shop_general", "strawberry_tart", "草莓奶油挞", 60, 40, 40),
  { shop: "shop_general", id: "bait_worm", name: "通用鱼饵", kind: "bait", buyPrice: 8, sellPrice: 4 },
  { shop: "shop_general", id: "bait_sea_lure", name: "海钓拟饵", kind: "bait", buyPrice: 18, sellPrice: 9 },
  food("shop_tavern", "malt_drink", "蜂蜜麦芽饮", 26, 18, 20),
  food("shop_tavern", "herb_tea", "海湾热茶", 30, 8, 28),
  food("shop_tavern", "grilled_silverside", "碳烤银汉鱼", 38, 55, 20),
  food("shop_tavern", "garlic_potato", "香蒜烤土豆", 40, 60, 18),
  food("shop_tavern", "seafood_chowder", "海湾海鲜浓汤", 58, 70, 30),
  food("shop_tavern", "roast_sea_bream", "招牌烤海鲷", 72, 80, 40),
  { shop: "shop_flower", id: "flower_bouquet", name: "鲜花束", kind: "forage", buyPrice: 40, sellPrice: 10 },
  { shop: "shop_flower", id: "dried_flowers", name: "干花挂饰", kind: "forage", buyPrice: 55, sellPrice: 25 },
  food("shop_flower", "chamomile_tea", "洋甘菊花茶", 34, 10, 25),
  { id: "wild_fern", name: "蕨菜", kind: "forage", sellPrice: 8, hungerGain: 18, energyGain: 10, aliases: ["嫩蕨"] },
  { id: "wild_mushroom", name: "野蘑菇", kind: "forage", sellPrice: 14, hungerGain: 12, energyGain: 8, aliases: ["woodland_mushroom", "林地菇"] },
  { id: "wild_berry", name: "野浆果", kind: "forage", sellPrice: 10, hungerGain: 12, energyGain: 6 },
  { id: "wood", name: "木材", kind: "material", sellPrice: 6 },
  { id: "stone", name: "石头", kind: "material", sellPrice: 4 },
  { id: "pine_cone", name: "松果树种", kind: "seed", sellPrice: 5, aliases: ["松树种", "松果", "pine_seed"] },
  { id: "acorn_seed", name: "橡子树种", kind: "seed", sellPrice: 5, aliases: ["橡树种", "橡子", "oak_seed"] },
  { id: "clay", name: "黏土", kind: "material", sellPrice: 12, aliases: ["泥土", "粘土"] },
  { id: "red_brick", name: "红砖", kind: "material", sellPrice: 68, aliases: ["砖块", "烧制红砖"] },
  { id: "copper_ore", name: "铜矿石", kind: "mineral", sellPrice: 18, aliases: ["铜矿"] },
  { id: "iron_ore", name: "铁矿石", kind: "mineral", sellPrice: 28, aliases: ["铁矿"] },
  { id: "gold_ore", name: "金矿石", kind: "mineral", sellPrice: 75, aliases: ["金矿"] },
  { id: "deep_sea_ore", name: "深海原矿", kind: "mineral", sellPrice: 85, aliases: ["深海矿"] },
  { id: "obsidian_ore", name: "黑曜石", kind: "mineral", sellPrice: 140, aliases: ["黑曜石矿", "T5矿"] },
  { id: "lumen_ore", name: "辉石", kind: "mineral", sellPrice: 240, aliases: ["辉石矿", "T6矿"] },
  { id: "quartz", name: "石英", kind: "mineral", sellPrice: 42 },
  // 加工机器成品（不设 shop 字段，避免影响商店菜单）
  { id: "copper_bar", name: "铜锭", kind: "material", sellPrice: 115 },
  { id: "iron_bar", name: "铁锭", kind: "material", sellPrice: 175 },
  { id: "gold_bar", name: "金锭", kind: "material", sellPrice: 425 },
  { id: "pressurized_copper_bar", name: "高压铜锭", kind: "material", sellPrice: 360, aliases: ["高压铜"] },
  { id: "obsidian_alloy", name: "黑曜合金", kind: "material", sellPrice: 680, aliases: ["黑曜合金锭"] },
  { id: "lumen_gold_bar", name: "辉金锭", kind: "material", sellPrice: 1200, aliases: ["辉石金锭"] },
  { id: "fish_roe", name: "鲜鱼子", kind: "material", sellPrice: 120, aliases: ["鱼子", "鱼卵"] },
  { id: "fruit_jam", name: "果酱", kind: "food", sellPrice: 95, hungerGain: 25, energyGain: 15, hpGain: 12 },
  { id: "pickled_veggie", name: "腌菜罐", kind: "food", sellPrice: 80, hungerGain: 22, energyGain: 10, hpGain: 10 },
  { id: "dried_mushroom", name: "风干菌菇", kind: "food", sellPrice: 60, hungerGain: 24, energyGain: 28, hpGain: 60 },
  { id: "dried_fern", name: "风干蕨菜", kind: "food", sellPrice: 52, hungerGain: 24, energyGain: 28, hpGain: 60 },
  { id: "dried_fish", name: "鱼干", kind: "food", sellPrice: 85, hungerGain: 30, energyGain: 32, hpGain: 65, aliases: ["风干海鱼", "海风熟成鱼干"] },
  { id: "dried_fruit", name: "果干", kind: "food", sellPrice: 75, hungerGain: 28, energyGain: 30, hpGain: 60, aliases: ["风干果脆"] },
  { id: "dried_veggie", name: "蔬菜干", kind: "food", sellPrice: 65, hungerGain: 28, energyGain: 30, hpGain: 60, aliases: ["脱水蔬菜脆片"] },
  { id: "cold_pressed_juice", name: "果汁", kind: "food", sellPrice: 120, hungerGain: 18, energyGain: 22, hpGain: 16, aliases: ["冷榨果汁"] },
  { id: "veggie_juice", name: "蔬菜汁", kind: "food", sellPrice: 105, hungerGain: 16, energyGain: 20, hpGain: 14, aliases: ["蔬果汁"] },
  { id: "pressed_oil", name: "压榨油", kind: "food", sellPrice: 105, hungerGain: 18, energyGain: 14, hpGain: 12, aliases: ["植物油", "冷榨植物纯油", "冷榨油"] },
  { id: "floral_oil", name: "花香精油", kind: "material", sellPrice: 105 },
  { id: "refined_fish_oil", name: "鱼油", kind: "material", sellPrice: 130, aliases: ["精炼鱼油"] },
  { id: "simmered_fruit_syrup", name: "浓缩果浆", kind: "food", sellPrice: 240, hungerGain: 32, energyGain: 24, hpGain: 25, aliases: ["果浆", "浓缩蜜炼果浆", "蜜炼果浆"] },
  { id: "simmered_veggie_sauce", name: "菜酱", kind: "food", sellPrice: 200, hungerGain: 30, energyGain: 22, hpGain: 22, aliases: ["欧式料理菜酱", "料理菜酱", "浓酱"] },
  { id: "simmered_stock_jelly", name: "高汤冻", kind: "food", sellPrice: 220, hungerGain: 34, energyGain: 26, hpGain: 28, aliases: ["浓缩高汤冻", "肉冻"] },
  { id: "caviar", name: "鱼子酱", kind: "food", sellPrice: 500, hungerGain: 35, energyGain: 25, hpGain: 30, aliases: ["黑金鱼子酱"] },
  // 自制灶台料理（高回血 + homemade 标签）
  { id: "veggie_stew", name: "田园蔬菜炖锅", kind: "food", sellPrice: 75, hungerGain: 60, energyGain: 28, hpGain: 35, homemade: true },
  { id: "fried_egg", name: "煎蛋", kind: "food", sellPrice: 55, hungerGain: 42, energyGain: 20, hpGain: 18, homemade: true },
  { id: "pan_fried_fish", name: "香煎鲜鱼", kind: "food", sellPrice: 90, hungerGain: 60, energyGain: 32, hpGain: 40, homemade: true },
  { id: "mushroom_soup", name: "林地蘑菇浓汤", kind: "food", sellPrice: 85, hungerGain: 55, energyGain: 32, hpGain: 45, homemade: true },
  { id: "berry_porridge", name: "浆果麦片粥", kind: "food", sellPrice: 65, hungerGain: 50, energyGain: 25, hpGain: 30, homemade: true, aliases: ["浆果燕麦粥", "浆果粥"] },
  { id: "hearty_feast", name: "山谷丰收大餐", kind: "food", sellPrice: 420, hungerGain: 80, energyGain: 60, hpGain: 70, homemade: true },
  // 巴克正餐扩展料理
  { id: "garlic_mayo_potato", name: "蒜香蛋黄酱烤土豆", kind: "food", sellPrice: 155, hungerGain: 58, energyGain: 36, hpGain: 42, homemade: true },
  { id: "sweet_sour_meat", name: "酸甜辣子炒肉", kind: "food", sellPrice: 480, hungerGain: 70, energyGain: 48, hpGain: 58, homemade: true },
  { id: "braised_beef", name: "高汤慢炖牛腩", kind: "food", sellPrice: 580, hungerGain: 82, energyGain: 58, hpGain: 72, homemade: true },
  // 麦琪烘焙与甜品
  { id: "caramel_pudding", name: "焦糖布丁", kind: "food", sellPrice: 120, hungerGain: 35, energyGain: 38, hpGain: 26, homemade: true },
  { id: "french_toast_sandwich", name: "法式吐司三明治", kind: "food", sellPrice: 185, hungerGain: 60, energyGain: 44, hpGain: 34, homemade: true },
  { id: "peach_fruit_pie", name: "蜜桃鲜果派", kind: "food", sellPrice: 320, hungerGain: 40, energyGain: 40, hpGain: 40, homemade: true },
  { id: "goose_egg_souffle", name: "鹅蛋芝士舒芙蕾", kind: "food", sellPrice: 310, hungerGain: 38, energyGain: 40, hpGain: 38, homemade: true },
  { id: "croissant_syrup_tart", name: "可颂果浆塔", kind: "food", sellPrice: 380, hungerGain: 40, energyGain: 40, hpGain: 45, homemade: true },
  { id: "caviar_butter_toast", name: "鱼子酱黄油脆吐司", kind: "food", sellPrice: 680, hungerGain: 78, energyGain: 62, hpGain: 52, homemade: true },
  // 菲娅特调饮品与四季限定（独立饮料槽）
  { id: "pour_over_coffee", name: "手冲黑咖啡", kind: "food", sellPrice: 95, hungerGain: 8, energyGain: 34, hpGain: 8, homemade: true },
  { id: "fresh_veggie_fruit_drink", name: "鲜榨果蔬轻饮", kind: "food", sellPrice: 145, hungerGain: 18, energyGain: 30, hpGain: 18, homemade: true },
  { id: "basil_sea_breeze", name: "罗勒海风特调", kind: "food", sellPrice: 195, hungerGain: 16, energyGain: 28, hpGain: 20, homemade: true },
  { id: "iced_cheese_americano", name: "奶盖冰美式", kind: "food", sellPrice: 175, hungerGain: 10, energyGain: 40, hpGain: 14, homemade: true },
  { id: "syrup_sparkling_drink", name: "蜜炼果浆气泡饮", kind: "food", sellPrice: 340, hungerGain: 20, energyGain: 30, hpGain: 26, homemade: true },
  { id: "red_brick_fruit_wine", name: "红砖秘酿果酒", kind: "food", sellPrice: 440, hungerGain: 18, energyGain: 30, hpGain: 32, homemade: true },
  { id: "spring_floral_tea", name: "花香蜜茶", kind: "food", sellPrice: 115, hungerGain: 18, energyGain: 30, hpGain: 16, homemade: true },
  { id: "summer_melon_slush", name: "甜瓜冰沙", kind: "food", sellPrice: 145, hungerGain: 20, energyGain: 30, hpGain: 18, homemade: true },
  { id: "autumn_cranberry_malt", name: "蔓越莓热麦饮", kind: "food", sellPrice: 140, hungerGain: 18, energyGain: 28, hpGain: 20, homemade: true },
  { id: "winter_snowdrop_milk", name: "雪莲暖奶", kind: "food", sellPrice: 165, hungerGain: 20, energyGain: 30, hpGain: 30, homemade: true },
  // 温蒂诊所代配药剂（不占食物/饮料槽）
  { id: "gel_salve", name: "凝胶创伤膏", kind: "food", sellPrice: 60, hungerGain: 0, energyGain: 0, hpGain: 55 },
  { id: "fish_oil_tonic", name: "鱼油调理剂", kind: "food", sellPrice: 160, hungerGain: 0, energyGain: 45, hpGain: 40 },
  { id: "frost_clarity_dew", name: "寒晶清心露", kind: "food", sellPrice: 220, hungerGain: 0, energyGain: 65, hpGain: 15 },
  { id: "thermal_guard_powder", name: "热泉护体散", kind: "food", sellPrice: 290, hungerGain: 0, energyGain: 15, hpGain: 25 },
  { id: "root_regen_elixir", name: "根露再生药", kind: "food", sellPrice: 360, hungerGain: 0, energyGain: 20, hpGain: 100 },
  { id: "resin_iron_balm", name: "树脂铁壁膏", kind: "food", sellPrice: 420, hungerGain: 0, energyGain: 15, hpGain: 30 },
  { id: "lumen_revive_elixir", name: "辉羽复苏剂", kind: "material", sellPrice: 520, aliases: ["复苏晶瓶"] },
  // 农田洒水装置
  { id: "sprinkler_basic", name: "基础洒水器", kind: "material", sellPrice: 45 },
  { id: "sprinkler_quality", name: "高级洒水器", kind: "material", sellPrice: 95 },
  // 畜牧产物、牧草、加工与料理（不设 shop 字段，避免影响常驻商店菜单）
  { id: "hay", name: "牧草饲料", kind: "material", sellPrice: 4, aliases: ["牧草", "干草", "饲料"] },
  { id: "egg", name: "农场鸡蛋", kind: "food", sellPrice: 45, hungerGain: 18, energyGain: 10, aliases: ["鸡蛋"] },
  { id: "large_egg", name: "特大鸡蛋", kind: "food", sellPrice: 75, hungerGain: 24, energyGain: 15, aliases: ["大鸡蛋"] },
  { id: "milk", name: "鲜牛奶", kind: "food", sellPrice: 70, hungerGain: 18, energyGain: 16, hpGain: 8, aliases: ["牛奶"] },
  { id: "large_milk", name: "醇香大瓶奶", kind: "food", sellPrice: 115, hungerGain: 20, energyGain: 22, hpGain: 15, aliases: ["大瓶奶", "优质牛奶"] },
  { id: "mayonnaise", name: "鲜蛋黄酱", kind: "food", sellPrice: 120, hungerGain: 26, energyGain: 16, hpGain: 12, aliases: ["蛋黄酱"] },
  { id: "artisan_cheese", name: "手工奶酪", kind: "food", sellPrice: 185, hungerGain: 38, energyGain: 24, hpGain: 20, aliases: ["奶酪"] },
  { id: "omelette", name: "农家煎蛋卷", kind: "food", sellPrice: 110, hungerGain: 50, energyGain: 34, hpGain: 42, homemade: true, aliases: ["煎蛋卷"] },
  { id: "cheese_gratin", name: "奶酪焗时蔬", kind: "food", sellPrice: 145, hungerGain: 62, energyGain: 42, hpGain: 52, homemade: true },
  { id: "cream_fish_soup", name: "奶香海鲜浓汤", kind: "food", sellPrice: 170, hungerGain: 72, energyGain: 50, hpGain: 60, homemade: true },
  // 矿洞魔物战利品与底层 BOSS 线索物（不设 shop 字段，避免影响商店菜单）
  { id: "hard_carapace", name: "坚硬甲壳", kind: "material", sellPrice: 32 },
  { id: "monster_wing", name: "魔物薄翼", kind: "material", sellPrice: 38 },
  { id: "glow_gland", name: "发光腺体", kind: "material", sellPrice: 48 },
  { id: "monster_essence", name: "魔物精华", kind: "material", sellPrice: 180 },
  { id: "repellent_incense", name: "驱兽香", kind: "material", sellPrice: 30 },
  { id: "return_rope", name: "回程绳", kind: "material", sellPrice: 50 },
  { id: "rock_breaker_pack", name: "破岩包", kind: "material", sellPrice: 40 },
  { id: "agility_tonic", name: "轻身药剂", kind: "food", sellPrice: 75, hungerGain: 0, energyGain: 0, hpGain: 0 },
  { id: "slime_gel", name: "矿洞凝胶", kind: "material", sellPrice: 24 },
  { id: "crystal_shard", name: "寒晶碎片", kind: "mineral", sellPrice: 55 },
  { id: "obsidian_core", name: "热泉矿核", kind: "mineral", sellPrice: 120, aliases: ["黑曜石核"] },
  { id: "strange_seed", name: "奇异种子", kind: "forage", sellPrice: 0 },
  // 白石铁艺锻造的自动化硬件核心件（不设 shop 字段）
  { id: "flour", name: "面粉", kind: "material", sellPrice: 36, aliases: ["小麦粉"] },
  { id: "gear_assembly", name: "精工齿轮组", kind: "material", sellPrice: 90 },
  { id: "pressure_valve", name: "稳压阀芯", kind: "material", sellPrice: 160 },
  // 肥料与自种牧草种子（不设 shop 字段，避免影响常驻商店 menus 断言）
  { id: "fert_quality_basic", name: "基础沃土肥", kind: "material", sellPrice: 18, aliases: ["沃土肥", "基础品质肥"] },
  { id: "fert_speed_basic", name: "基础催熟肥", kind: "material", sellPrice: 20, aliases: ["催熟肥", "基础加速肥"] },
  { id: "fert_quality_high", name: "高级沃土肥", kind: "material", sellPrice: 55, aliases: ["高级品质肥"] },
  { id: "fert_speed_high", name: "高级催熟肥", kind: "material", sellPrice: 65, aliases: ["高级加速肥"] },
  { id: "fodder_grass", name: "牧草种子", kind: "seed", sellPrice: 5 },
  // 8 种果树苗与跨季果树产出（不设 shop 字段，避免影响常驻商店 menus 断言）
  { id: "sapling_apricot", name: "杏树苗", kind: "seed", sellPrice: 200 },
  { id: "sapling_cherry", name: "樱桃树苗", kind: "seed", sellPrice: 200 },
  { id: "sapling_peach", name: "桃树苗", kind: "seed", sellPrice: 200 },
  { id: "sapling_orange", name: "橙树苗", kind: "seed", sellPrice: 200 },
  { id: "sapling_apple", name: "苹果树苗", kind: "seed", sellPrice: 200 },
  { id: "sapling_pomegranate", name: "石榴树苗", kind: "seed", sellPrice: 200 },
  { id: "sapling_pear", name: "梨树苗", kind: "seed", sellPrice: 200 },
  { id: "sapling_tangerine", name: "柑橘树苗", kind: "seed", sellPrice: 200 },
  { id: "apricot", name: "杏", kind: "crop", sellPrice: 90, hungerGain: 18, energyGain: 12 },
  { id: "cherry", name: "樱桃", kind: "crop", sellPrice: 95, hungerGain: 18, energyGain: 12 },
  { id: "peach", name: "桃", kind: "crop", sellPrice: 105, hungerGain: 20, energyGain: 14 },
  { id: "orange", name: "橙", kind: "crop", sellPrice: 100, hungerGain: 20, energyGain: 14 },
  { id: "apple", name: "苹果", kind: "crop", sellPrice: 100, hungerGain: 20, energyGain: 14 },
  { id: "pomegranate", name: "石榴", kind: "crop", sellPrice: 115, hungerGain: 22, energyGain: 15 },
  { id: "pear", name: "梨", kind: "crop", sellPrice: 95, hungerGain: 18, energyGain: 12 },
  { id: "tangerine", name: "柑橘", kind: "crop", sellPrice: 92, hungerGain: 18, energyGain: 12 },
  // 树木专属肥料与世界树怪物掉落素材（待世界树中空塔补齐获取途径）
  { id: "root_dew", name: "树根润露", kind: "material", sellPrice: 75, aliases: ["根窟润露"] },
  { id: "world_tree_resin", name: "世界树树脂", kind: "material", sellPrice: 95, aliases: ["树灵树脂", "世界树素材"] },
  { id: "meteor_wish", name: "流星之愿", kind: "material", sellPrice: 0 },
  { id: "lumen_feather", name: "辉光晶羽", kind: "material", sellPrice: 150, aliases: ["辉光羽核"] },
  { id: "world_tree_catalyst", name: "树灵培育剂", kind: "material", sellPrice: 250, aliases: ["魔法培育素材", "世界树培育剂", "培育剂"] },
  { id: "tree_fert_basic", name: "初级树肥", kind: "material", sellPrice: 60 },
  { id: "tree_fert_high", name: "高级树肥", kind: "material", sellPrice: 140 },
  // 畜牧新增日常产出、冷鲜屠宰肉骨皮脂与肉干
  { id: "goose_egg", name: "鹅蛋", kind: "food", sellPrice: 85, hungerGain: 26, energyGain: 16 },
  { id: "goose_down", name: "鹅绒", kind: "material", sellPrice: 130 },
  { id: "wool", name: "羊毛", kind: "material", sellPrice: 120 },
  { id: "wool_cloth", name: "毛呢布", kind: "material", sellPrice: 280, aliases: ["羊毛布", "布料"] },
  { id: "down_cloth", name: "羽绒布", kind: "material", sellPrice: 310, aliases: ["鹅绒布"] },
  { id: "fresh_chicken", name: "鲜鸡肉", kind: "food", sellPrice: 100, hungerGain: 20, energyGain: 8 },
  { id: "chicken_bone", name: "鸡骨料", kind: "material", sellPrice: 35 },
  { id: "fresh_goose", name: "鲜鹅肉", kind: "food", sellPrice: 120, hungerGain: 22, energyGain: 8 },
  { id: "goose_fat", name: "鹅脂", kind: "material", sellPrice: 70 },
  { id: "fresh_mutton", name: "鲜羊肉", kind: "food", sellPrice: 130, hungerGain: 24, energyGain: 8 },
  { id: "sheepskin", name: "羊皮", kind: "material", sellPrice: 160 },
  { id: "fresh_beef", name: "鲜牛肉", kind: "food", sellPrice: 150, hungerGain: 24, energyGain: 8 },
  { id: "cowhide", name: "牛皮", kind: "material", sellPrice: 180 },
  { id: "beef_bone", name: "牛骨料", kind: "material", sellPrice: 60 },
  { id: "jerky", name: "肉干", kind: "food", sellPrice: 150, hungerGain: 32, energyGain: 35, hpGain: 70, aliases: ["风干肉干"] },
  { id: "bay_town_trophy", name: "海湾镇荣誉奖杯", kind: "material", sellPrice: 0, nonSellable: true, aliases: ["荣誉奖杯", "海湾镇奖杯"] },
];

export function catalogItem(id: string, kind?: Item["kind"]): CatalogItem | undefined {
  return ITEMS.find((entry) => (!kind || entry.kind === kind) && (entry.id === id || entry.aliases?.includes(id)));
}

export function itemStack({ id, name, kind }: Pick<Item, "id" | "name" | "kind">, count: number): Item {
  return { id, name, kind, count };
}

export function resourceItem(id: string, count: number) {
  const entry = catalogItem(id)!;
  return { item: itemStack(entry, count), sellPrice: entry.sellPrice };
}

export function shopMenu(shop: ItemShop) {
  return ITEMS.filter((entry): entry is CatalogItem & { buyPrice: number } =>
    entry.shop === shop && entry.buyPrice !== undefined);
}

export function fishingBait(id: string): FishingBait | undefined {
  if (id === "bait_worm" || id === "bait_sea_lure" || id === "wild_berry") return id;
}

export const BAIT_BITE_BONUS: Record<FishingBait, number> = {
  bait_worm: 0.12, bait_sea_lure: 0.18, wild_berry: 0.06,
};
