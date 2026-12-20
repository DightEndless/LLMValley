import {slots,type Garment,type CustomSlot} from "./pattern.ts";
import {parts} from "./atelier-parts.ts";

export const samples:Record<CustomSlot,Garment>={
  layer:{name:"松林邮差短披肩",slot:"layer",color:"#288674",boxes:[
    ["deep",0,7.2,-2.95,8.3,2.4,1.1],["base",0,5,-3.4,9,3,1],
    ["shade",0,2.9,-3.7,9.8,1.4,1],["#ffca69",0,2.15,-3.7,10,.32,1.12],
    ["base",3.58,7.32,0,1.42,2.1,6.62,"mirror"],["light",2.66,7.32,3.36,2.2,1.48,.86,"mirror"],
    ["base",1.47,6.68,3.54,1.57,1.28,.86,"mirror"],["deep",0,6.27,3.59,2.3,1.16,.81],
    ["#ffce69",0,6.38,4.02,1.2,1.23,.46],["#fff2bf",-.2,6.62,4.28,.44,.42,.19],
    ["#ffc468",.55,5.3,3.66,.31,1.2,.4,"mirror"]
  ],sleeves:[["base",0,-.8,0,4.5,2.4,4.94],["shade",0,-2.17,0,4.76,.65,5.1],["#ffca69",0,-2.6,0,4.83,.3,5.24]]},
  hair:{name:"栗子短发",slot:"hair",color:"#a75839",boxes:[
    ["base",0,9,0,11,2.6,10.3],["shade",0,5,-4.56,11,7.2,1.44],
    ["base",5.09,5.88,0,1.26,5.18,9.66,"mirror"],["light",0,7.69,4.68,9.6,1.94,1.15],
    ["base",-2.96,6.71,4.93,3.52,1.33,1],["base",.36,6.46,5,1.9,1.8,.9]]},
  fins:{name:"金叶耳坠",slot:"fins",color:"#f4af47",boxes:[
    ["base",5.67,3.46,2.54,1.36,1.07,2,"mirror"],["light",6.44,4.12,2.44,.68,1.43,1.26,"mirror"],
    ["#fff3bb",5.99,2.11,3,.38,1.94,.42,"mirror"],["base",6,1,3,.87,.86,.91,"mirror"]]},
  mantle:{name:"苔绿小书包",slot:"mantle",color:"#538a63",boxes:[
    ["shade",0,4,-4.2,6.7,6,3.4],["base",0,5.33,-6,6.85,3,.68],
    ["#ffd780",0,3.96,-6.38,1.42,1.18,.51],["deep",2,3.14,-6.03,.61,3.6,.3,"mirror"]]}
};
const guides={
  layer:"外搭叠在底装上。胯中心原点，躯干宽7高9.2深4.4，前襟z=3至4，脚底y=-9.9。可加 sleeves 数组(两臂复用，肩原点，手腕y=-7，臂宽2.05深2.25)及 drape 数组(袖垂片，原点为肩下6.2，保持下垂)，各最多48行。",
  hair:"假发隐藏原发，保留头饰。头底原点，头宽10高9.6深9；眼睛在x=±2.3,y=4.2,z=4.6，勿遮眼。",
  fins:"耳饰跟随头部，替换鲸鱼耳鳍。头底原点，头宽10高9.6深9，耳根在x=±5,y=3.5。",
  mantle:"背饰跟随躯干，胯中心原点，躯干宽7高9.2深4.4，背面z=-2.2，脚底y=-9.9。"
};
// Reuse the published blueprints, not copies that drift from the wardrobe.
const studies:Record<CustomSlot,[RegExp,string,string][]> = {
  layer:[
    [/水袖|汉服|古风|青花/,"porcelain_hanfu","袖身随臂，袖口窄边呼应交领"],
    [/纱|飘逸|轻盈/,"cloud_gown","用薄片错开内外裙边，留出腿部负空间"],
    [/铠|甲/,"dragon_armor_m","肩片逐级外扩，用深缝隔开亮边"],
    [/裙|晚礼/,"noble_gown","收腰后分层放宽裙摆，让腰饰成为焦点"],
    [/夹克|皮衣|机车/,"biker_jacket","领片向前凸出，用少量金属色点亮暗面"],
    [/风衣|连帽|卫衣/,"star_moon_hoodie","用深浅色分出内搭和外套，袖口收束"],
    [/长衫|长袍/,"porcelain_robe","用细缘勾出交领与前襟"],
    [/外套|白袍|制服/,"lab_coat","前襟分开，袖子单独跟随手臂"]
  ],
  hair:[
    [/卷|波浪/,"atelier_noble_f","侧卷分段改变宽度和落点"],
    [/髻|盘发|古风/,"atelier_porcelain_f","束发与长鬓构成高低差"],
    [/长发|披发/,"atelier_whale_f","后发分束，侧面从耳后向下延伸"],
    [/短|碎发|少年/,"atelier_moon_m","错开碎刘海的宽度与尖端高度"]
  ],
  fins:[[/鳍|海|鲸|羽/,"whale_fins","耳根厚、外缘薄，分段渐收，亮纹沿外缘走"]],
  mantle:[
    [/尾/,"dragon_f_tail","尾节逐段偏移、收细，绕开腿后"],
    [/翼|翅|羽/,"dragon_f_wings","从背根向外展开，用深色骨架衬浅色翼面"]
  ]
};
export function study(slot:CustomSlot,idea:string){
  const match=studies[slot].find(([pattern])=>pattern.test(idea));
  return match?{piece:parts[match[1]],tip:match[2]}:{piece:samples[slot],tip:"先看大形和连接点，再看局部色块"};
}
const craft={
  layer:"后背和侧缝也要收口。衣领、腰线、下摆选一处做视觉重点；不要把袖子焊在躯干上。短腿试走时露出鞋尖，抬臂不盖手。",
  hair:"头顶贴合方头，分出刘海、鬓角和后发。高光顺发束错落，不贴两块对称亮片。给帽檐、耳饰和背包让位。",
  fins:"从耳根向外接出，侧看有厚薄，正看避开眼尾；考虑头发和帽檐。照影耳鳍可能与耳饰共存。",
  mantle:"先接牢背根，再向外分层。背看主形完整，侧看与后发有间距；绕开尾根和摆臂，最低点留离地余量。"
};
export const proofLabels=["正面","斜前","侧面","背面","迈步","浇水","平视","娇小 · 迈步","高挑 · 斜后"];
export function brief(slot:CustomSlot,idea:string){
  const {piece,tip}=study(slot,idea);
  return ["为《拉拉米山谷》的方头三头身体素小人设计一件原创"+slots[slot]+"："+(idea.trim()||"自由发挥，主轮廓清晰，细节适量。"),
    "只返回一个可直接导入的 UTF-8 JSON 对象，不加注释、代码或解释。slot 固定为 "+slot+"，name 为1至32字，color 为 #RRGGBB。"+guides[slot],
    "boxes 为1到240行。每行 [颜色,中心x,中心y,中心z,宽,高,深]，可追加第8项 \"mirror\" 自动左右镜像。面对角色时向右、上、朝观众为正轴。坐标绝对值≤24，尺寸0.1到24。所有数组用相同格式。总文件≤64KiB。",
    "先让缩小后的剪影可辨，再用薄片错层做包边和接缝。颜色用 deep/shade/base/light/shine 从暗到亮，随主色染色；暗色压在内侧，固定色 #RRGGBB 留给少量扣件或纹样。避免共面闪烁和悬空。",
    craft[slot],"参考「"+piece.name+"」："+tip+"。只借鉴工艺，按需求重新设计并命名，不复制原稿：",JSON.stringify(piece)].join("\n");
}
