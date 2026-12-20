// Shared by town creation, the workshop and the AI wardrobe. Keep this module browser-safe.
export interface WardrobeCatalogItem {
  id: string;
  name: string;
  color: string;
  slot?: string;
  tag?: string;
}

export const HAIR_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "spiky", name: "基础碎发", color: "#f4c444" },
  { id: "none", name: "无发素体", color: "#b8bcc4" },
  { id: "bob", name: "波波头", color: "#42587a" },
  { id: "twintails", name: "双马尾", color: "#e8c068" },
  { id: "long", name: "披肩长发", color: "#5a56e8" },
  { id: "short", name: "利落短发", color: "#6e4736" },
  { id: "whale_short", name: "少年碎发", color: "#2c55d8" },
  { id: "art_long", name: "三七艺术长发", color: "#d9622b" },
  { id: "noble_long", name: "偏分长卷发", color: "#dc642a" },
  { id: "dragon_long", name: "轻盈分叉长发", color: "#dce2ec" },
  { id: "wild_spiky", name: "狂野碎发", color: "#e8c068" },
  { id: "atelier_whale_f", name: "潮汐长发", color: "#305adc" },
  { id: "atelier_whale_m", name: "深蓝偏分", color: "#2853c0" },
  { id: "atelier_noble_f", name: "橘蜜侧卷", color: "#e57232" },
  { id: "atelier_noble_m", name: "琥珀长卷", color: "#df642b" },
  { id: "atelier_starcat_f", name: "星云双漩", color: "#8762dd" },
  { id: "atelier_starcat_m", name: "日芒碎发", color: "#f1bb3e" },
  { id: "atelier_dragon_f", name: "雾雪流苏", color: "#f6f3ff" },
  { id: "atelier_dragon_m", name: "银霜剑锋", color: "#d1dbee" },
  { id: "atelier_night_f", name: "曜金双卷", color: "#f3c15e" },
  { id: "atelier_night_m", name: "麦金乱翘", color: "#eab552" },
  { id: "atelier_fox_f", name: "墨眠姬切", color: "#2a2c43" },
  { id: "atelier_fox_m", name: "午夜乱发", color: "#24273a" },
  { id: "atelier_moon_f", name: "月光长卷", color: "#dde3f7" },
  { id: "atelier_moon_m", name: "夜空碎发", color: "#f4f6ff" },
  { id: "atelier_porcelain_f", name: "青瓷垂髻", color: "#7789e3" },
  { id: "atelier_porcelain_m", name: "流云高束", color: "#5365c6" },
  { id: "guofeng_long", name: "古风小生发", color: "#6e7ee0" },
];

export const TOP_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "none", name: "无", color: "#c8ccd4" },
  { id: "tshirt", name: "纯色T恤", color: "#e6ece8" },
  { id: "overalls", name: "农夫背带装", color: "#4d72a6" },
  { id: "hoodie", name: "连帽卫衣", color: "#5e859c" },
  { id: "denim_jacket", name: "牛仔外套", color: "#4a6c9c" },
  { id: "plaid_shirt", name: "格子衬衫", color: "#b8584a" },
  { id: "track_jacket", name: "运动外套", color: "#3d7a6e" },
  { id: "casual_suit", name: "休闲小西装", color: "#5c6270" },
  { id: "sweater", name: "学院毛衣", color: "#b89668" },
  { id: "dress", name: "蓬蓬连衣裙", color: "#e496ad" },
  { id: "maid_dress", name: "蓝白女仆装", color: "#3a62c4" },
  { id: "butler_vest", name: "执事马甲", color: "#2f3d63" },
  { id: "cardigan", name: "学院开衫", color: "#8c6852" },
  { id: "noble_suit", name: "白金礼服", color: "#ebe5d8" },
  { id: "noble_gown", name: "贵族长裙", color: "#d4753a" },
  { id: "star_cat_dress", name: "星云魔术猫裙", color: "#7e6bf5" },
  { id: "star_magician_coat", name: "灿阳魔术短装", color: "#f4c444" },
  { id: "velvet_blazer", name: "黑粉西装裙", color: "#4a3346" },
  { id: "magician_coat", name: "黑燕尾礼服", color: "#292b36" },
  { id: "cloud_gown", name: "浮云纱衣", color: "#f6f4ff" },
  { id: "dragon_armor_f", name: "白银女轻甲", color: "#cfd8eb" },
  { id: "dragon_armor_m", name: "圣殿男轻甲", color: "#bcc8e0" },
  { id: "gothic_dress", name: "黑红哥特裙", color: "#4d1f2b" },
  { id: "gothic_coat", name: "暗夜哥特衣", color: "#2d222c" },
  { id: "biker_jacket", name: "机车皮夹克", color: "#2d3038" },
  { id: "fox_scholar_dress", name: "黑狐学者裙", color: "#34394a" },
  { id: "lab_coat", name: "科研白大褂", color: "#e8edf5" },
  { id: "night_cape_coat", name: "暗夜披肩风衣", color: "#313647" },
  { id: "moon_piano_dress", name: "月影琴键裙", color: "#6c76b8" },
  { id: "star_moon_hoodie", name: "星月连帽夹克", color: "#3b4470" },
  { id: "porcelain_hanfu", name: "青花中式长裙", color: "#6878e0" },
  { id: "porcelain_robe", name: "青花盘扣长衫", color: "#5e6ecc" },
  { id: "white_gown", name: "蛋糕长裙", color: "#f5efe6" },
  { id: "knight_coat", name: "翡翠礼服", color: "#2e7d63" },
];

export const BOTTOM_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "none", name: "无", color: "#c8ccd4" },
  { id: "shorts", name: "牛仔短裤", color: "#4f72a0" },
  { id: "sport_shorts", name: "运动短裤", color: "#3a4559" },
  { id: "jeans", name: "水洗牛仔裤", color: "#4d6d96" },
  { id: "cargo_pants", name: "卡其工装裤", color: "#a68b60" },
  { id: "pants", name: "修身长裤", color: "#3f4654" },
  { id: "star_shorts", name: "灿阳灯笼短裤", color: "#f4c444" },
  { id: "butler_pants", name: "执事西裤", color: "#2b3248" },
  { id: "white_pants", name: "白西装裤", color: "#ebeef2" },
  { id: "gothic_pants", name: "墨黑皮裤", color: "#23252b" },
  { id: "biker_jeans", name: "机车链条裤", color: "#323845" },
  { id: "piano_pants", name: "星空琴键裤", color: "#384066" },
  { id: "skirt", name: "百褶裙", color: "#6e5c8a" },
];

export const SHOES_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "none", name: "无", color: "#c8ccd4" },
  { id: "boots", name: "小短靴", color: "#7a5338" },
  { id: "sneakers", name: "小白鞋", color: "#eef0f2" },
  { id: "canvas_shoes", name: "高帮帆布鞋", color: "#475878" },
  { id: "sandals", name: "夏日凉鞋", color: "#c49862" },
  { id: "slippers", name: "居家拖鞋", color: "#d6a89c" },
  { id: "mary_janes", name: "玛丽珍鞋", color: "#33477d" },
  { id: "dress_shoes", name: "亮面皮鞋", color: "#262830" },
  { id: "laced_heels", name: "系带白靴", color: "#edeae2" },
  { id: "legwarmers", name: "星云堆堆袜", color: "#7e6bf5" },
  { id: "star_boots", name: "灿阳星彩短靴", color: "#f4c444" },
  { id: "gothic_heels", name: "黑丝高跟鞋", color: "#361e26" },
  { id: "biker_boots", name: "重机马丁靴", color: "#2b2c30" },
  { id: "duo_laced_boots", name: "黑白系带靴", color: "#3b3e4a" },
  { id: "cloud_heels", name: "流云白履", color: "#f6f4ff" },
  { id: "knight_boots", name: "白银胫甲靴", color: "#c5cde0" },
  { id: "moon_heels", name: "白丝月影鞋", color: "#808cc9" },
  { id: "porcelain_heels", name: "青花绣花鞋", color: "#6878e0" },
];

export const HEADWEAR_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "none", name: "无", color: "#c8ccd4" },
  { id: "straw_hat", name: "草帽", color: "#dfc078" },
  { id: "cat_ears", name: "猫耳", color: "#5a56e8" },
  { id: "beret", name: "贝雷帽", color: "#9c4b4b" },
  { id: "maid_cap", name: "女仆帽", color: "#eef2f8" },
  { id: "whale_fins", name: "鲸鱼耳鳍", color: "#2c55d8" },
  { id: "noble_bow", name: "贵族发饰", color: "#dc642a" },
  { id: "star_clip", name: "四色星发夹", color: "#f5b82e" },
  { id: "top_hat", name: "星彩礼帽", color: "#353375" },
  { id: "dragon_horns", name: "大白龙角", color: "#e6ecf8" },
  { id: "gothic_crown", name: "哥特皇冠", color: "#4d202e" },
  { id: "fox_ears", name: "毛绒狐耳", color: "#292d38" },
  { id: "sleep_mask", name: "蕾丝睡眼罩", color: "#4e5670" },
  { id: "moon_prism", name: "月影三棱镜", color: "#808cc9" },
  { id: "moon_bandana", name: "星月额带", color: "#465082" },
  { id: "porcelain_beret", name: "青花小礼帽", color: "#6878e0" },
  { id: "jade_hairpin", name: "青玉发冠簪", color: "#5ba392" },
];

export const FACE_ACC_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "glasses", name: "圆框眼镜", color: "#525866", slot: "faceAcc" },
  { id: "bandaid", name: "创可贴", color: "#e8c4a6", slot: "faceAcc" },
];

export const NECK_ACC_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "scarf", name: "暖红围巾", color: "#c44b4b", slot: "neckAcc" },
  { id: "bowtie", name: "小领结", color: "#3d5085", slot: "neckAcc" },
  { id: "choker", name: "黑皮项圈", color: "#2b2c33", slot: "neckAcc" },
  { id: "dog_tag", name: "银牌项链", color: "#b8c0cc", slot: "neckAcc" },
  { id: "moon_pendant", name: "银月叠链", color: "#808cc9", slot: "neckAcc" },
];

export const BACK_ACC_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "backpack", name: "双肩书包", color: "#7a5e48", slot: "backAcc" },
  { id: "wings", name: "小翅膀", color: "#e8eef8", slot: "backAcc" },
  { id: "dragon_f_wings", name: "霞羽龙翼", color: "#dce2ec", slot: "backAcc" },
  { id: "dragon_m_wings", name: "霜锋龙翼", color: "#dce2ec", slot: "backAcc" },
  { id: "dragon_wings", name: "白龙翼", color: "#cfd8eb", slot: "backAcc" },
];

export const WAIST_ACC_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "pouch", name: "小腰包", color: "#8c6848", slot: "waistAcc" },
];

export const TAIL_ACC_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "none", name: "无尾巴", color: "#c8ccd4", slot: "tailAcc" },
  { id: "cat_tail", name: "小猫尾", color: "#5a56e8", slot: "tailAcc" },
  { id: "whale_tail", name: "大鲸鱼尾", color: "#2c55d8", slot: "tailAcc" },
  { id: "dragon_f_tail", name: "霞羽龙尾", color: "#dce2ec", slot: "tailAcc" },
  { id: "dragon_m_tail", name: "霜锋龙尾", color: "#dce2ec", slot: "tailAcc" },
  { id: "dragon_tail", name: "白龙尾", color: "#dce2ec", slot: "tailAcc" },
  { id: "fox_tail", name: "蓬松大狐尾", color: "#292d38", slot: "tailAcc" },
];

export const WRIST_ACC_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "none", name: "无腕饰", color: "#c8ccd4", slot: "wristAcc" },
  { id: "watch", name: "复古小腕表", color: "#8c6b48", slot: "wristAcc" },
  { id: "jade_bangle", name: "青白玉镯", color: "#7bc4b0", slot: "wristAcc" },
  { id: "studded_band", name: "铆钉皮护腕", color: "#2c2e36", slot: "wristAcc" },
  { id: "ribbon_cuff", name: "蝴蝶结腕带", color: "#d67a96", slot: "wristAcc" },
];

export const HAND_ACC_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "none", name: "无手持", color: "#c8ccd4", slot: "handAcc" },
  { id: "lantern", name: "小提灯", color: "#e8b44c", slot: "handAcc" },
  { id: "rice_bowl", name: "白米饭碗", color: "#edf0f5", slot: "handAcc" },
  { id: "book", name: "精装厚书", color: "#8a523b", slot: "handAcc" },
  { id: "wine_glass", name: "红酒杯", color: "#8f2838", slot: "handAcc" },
  { id: "magic_cards", name: "四色扑克", color: "#5a56e8", slot: "handAcc" },
  { id: "longsword", name: "圣殿长剑", color: "#cfd8eb", slot: "handAcc" },
  { id: "obsidian_axe", name: "黑金双刃斧", color: "#3d2f36", slot: "handAcc" },
  { id: "silver_grimoire", name: "黑银典籍", color: "#3a4054", slot: "handAcc" },
  { id: "coffee_cup", name: "续命咖啡杯", color: "#78523a", slot: "handAcc" },
  { id: "milk_tea", name: "珍珠奶茶杯", color: "#d9b082", slot: "handAcc" },
  { id: "blue_takeout", name: "蓝色外卖袋", color: "#3a78c4", slot: "handAcc" },
  { id: "silver_flute", name: "银月长笛", color: "#c8d2e6", slot: "handAcc" },
  { id: "star_guitar", name: "星月电吉他", color: "#4e5aa6", slot: "handAcc" },
  { id: "cloud", name: "小蓝云", color: "#a7c9ff", slot: "handAcc" },
  { id: "folding_fan", name: "青花折扇", color: "#6878e0", slot: "handAcc" },
];

export const INNER_ITEMS = [
  { id: "none", name: "无" },
  { id: "male_trunks", name: "男款平角" },
  { id: "briefs", name: "男款三角" },
  { id: "female_set", name: "女款配套" },
  { id: "bikini_f", name: "女款比基尼" },
  { id: "bikini_m", name: "男款比基尼" },
  { id: "swim_onepiece", name: "连体泳衣" },
  { id: "sport_set", name: "运动套装" },
] as const;
