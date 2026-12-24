import type {Item, Season} from "../types.ts";
import type {Area} from "../core/outings.ts";

// Each line is one observation. Prefixes restrict the scene to real conditions or loot.
export const stories={
 beach:`一枚紫贝壳放回沙里，下一道浪又把它送了回来。
沙上两行小脚印，走到半截忽然变成了一道翅膀印。
一只寄居蟹挨个试了三间新房，还是穿回了旧的。
退潮的水洼里还有一道小小的浪。
海草缠住了锄头，解了半天，另一头什么也没拴。
一块白石头上全是小孔，浪一过就咕噜噜地响。
沙里埋着半座城堡，只剩城门还立着。
一串小气泡追着鞋尖跑。
锄头挖出来的水沟拐了个弯，流回了原来的坑。
一只小蟹把刚挖的坑当成了新家。
贝壳里面还藏着一粒圆溜溜的沙。
礁石上两只海鸟吵了半天，最后一起飞走了。
海风把一片细长的叶子吹得像艘小船。
一条银色的小鱼从这个水洼跳到了隔壁。
rain 雨点落在潮池里，圆圈挤着圆圈。
summer 沙子表面发烫，挖下去一指深就凉了。
winter 风把干沙推成了一排细细的雪脊。
late 水洼里的月亮被钳子夹碎了。
clam:3 沙下接连冒泡，顺着挖出了一窝蛤蜊。
clam:2 两枚蛤蜊紧紧靠着，一大一小。
clay 一锄下去沉甸甸的，黏土上还印着贝纹。
clay 湿泥捏起来像面团，拇指印留得清清楚楚。
bait_worm 翻开海草，底下的鱼饵差点全钻回沙里。
bait_worm 这回没带鱼竿，倒先给下回备好了饵。
sea_crab 抓到的海蟹一直钳着锄柄，不肯换地方。
sea_crab 刚抓住海蟹，它就顺势夹走了一截水草。
sea_crab 海蟹举着一大一小两只钳子，大的那只还沾着沙。
rare 沙滩上有只橘红色的螃蟹，长得有点眼熟。刚靠近，它就举起两只钳子，像是准备跟谁讲道理。
rare 远处的小虎鲸跃出水面，翻了个身，只留下两圈白浪。
rare 一群小鱼同时跃过浪尖，海面上闪过一道银线。`,
 forest:`树洞里整整齐齐码着一排松果。
一只蜗牛正在横穿蘑菇顶，已经走到一半。
落叶底下的溪水声比路边还响。
有两棵树的根绕在了一起，已经分不出哪条是谁的了。
松鼠扔下一颗空果壳，探头往下看。
一片叶子卡在蛛网上，悬在半空转圈。
脚边的枯枝咔嚓一响，四面八方都安静了一下。
一截树桩的年轮长得偏心，像被谁推了一把。
树皮裂缝里长了座指甲盖大的苔藓花园。
小鸟衔着比自己还长的草茎，几次卡在树杈上。
溪边有一串脚印，去的时候深，回来时浅。
斧背一敲，空树干里传来一声闷响。
一只甲虫翻不过身，搭了根草梗就爬走了。
rain 风吹松针，树下的雨比树外还大。
spring 新蕨卷着尖，像一排问号。
summer 蝉声停了一瞬，另一棵树上接着唱了起来。
autumn 一片红叶落在斧头上，跟着走了好远。
winter 雪地上两排脚印在树根旁消失了。
wild_mushroom:2 倒木背后长着一圈菇，只采了最大的几朵。
wild_mushroom 菌盖里藏了一只小虫，轻轻敲了两下才走。
wild_mushroom 蘑菇顶着一片落叶，连叶子一起被摘了起来。
wild_berry:2 枝条被果子压弯了，摘完一下弹了回去。
wild_berry 野浆果在指尖印了一枚小小的红章。
wild_berry 一只鸟吃掉了最高那颗，下面的正好够得着。
wild_fern 蕨菜藏在溪边的大叶子下，摸起来冰凉。
wild_fern:2 拨开一丛蕨菜，后面还有一丛。
wood:4 一截枯木顺着纹路裂开，正好分成几捆。
rare 一只白鹿从林间穿过，隔着溪水回了一次头。
rare 老树洞里露出三只小脑袋，最矮的那只踮着脚。
rare 山风吹过，整片树冠翻出了颜色更浅的叶背。`,
 mountain:`敲击声绕过山壁，停手之后远处又响了一下。
石缝里开着一朵小黄花，根边几乎没有泥。
一块圆石稳稳立在斜坡上，底下只垫了颗小石子。
路边有人用碎石垒了个小塔，顶上压着片叶子。
镐尖碰到一条白线，顺着能一直找到路的另一边。
一块石头有两面，迎风那面光滑得像瓷。
山坳里没什么风，头顶的草却倒向同一边。
一只蜥蜴把尾巴留在石头外面，藏得不太成功。
碎石滚了好几下，最后掉进一小丛草里。
山上看过去，田埂细得像用笔画的。
风穿过两块石头，吹出一声很低的哨音。
岩壁上的苔藓刚好沿着一道裂缝长。
山鸟在空中兜了三个圈，一次翅膀也没扇。
rain 湿透的岩层显出了深浅不同的条带。
spring 细小的嫩芽从碎石间顶出一条绿线。
summer 背阴的石头摸起来像刚从井里捞出来。
autumn 一片枯叶打着旋，竟被风送回了山顶。
winter 呼出的白气在镐柄上凝了一层细水珠。
quartz 敲开的石头里藏着透明晶簇，转过一个角度，露出一道很窄的彩虹。
quartz 石英有个小缺口，恰好能透过它看见远山。
iron_ore 看着不大的一块铁矿，掂在手里格外沉。
iron_ore 沿着锈色的细线敲下去，果然见了铁矿。
copper_ore:2 碎岩滚到脚边，翻过来又找到一块铜矿。
copper_ore 铜矿混在碎石里，断面透出一点青绿。
clay 石层下面夹着薄薄一层黏土，像糕点的馅。
clay 新挖的黏土里有一片完整的叶印。
stone:6 沿裂缝敲了一下，整块岩石齐齐散成几片。
rare 小白龙小缇听见镐声，赶紧把石英往身后藏。尾巴尖还在外头摇。
rare 两面岩壁之间架着一块天然石桥，桥上只有一棵松树。
rare 山壁上嵌着一枚螺旋形的海螺印，这里离海可真远。`
};

export function sighting(area:Area,items:Item[],recent:string[],season:Season,rain:boolean,time:number,random=Math.random,bonus=0){
  const draw=random();
  if(draw>=.35+bonus)return "";
  const roll=random(), group=draw>=.35?"loot":roll<.03?"rare":roll<.38?"loot":"daily";
  const choices={daily:[] as string[],loot:[] as string[],rare:[] as string[]};
  for(const line of stories[area].split("\n")){
    const space=line.indexOf(" "), key=line.slice(0,space), text=line.slice(space+1);
    if(recent.includes(text))continue;
    if(space<0 || key===season || (rain&&key==="rain") || (time>=1200&&key==="late"&&!rain))choices.daily.push(text);
    else if(key==="rare")choices.rare.push(text);
    else {
      const [id,min="1"]=key.split(":");
      if(items.some(i=>i.id===id&&i.count>=Number(min)))choices.loot.push(text);
    }
  }
  const pool=choices[group].length?choices[group]:choices.daily;
  return pool[Math.floor(random()*pool.length)]??"";
}
