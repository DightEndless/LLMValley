import type {VoxelBuilder} from "../../engine/voxel-builder.ts";

// Rows are read from the ground up after reversal. Merge runs into solid beams.
const shapes={
 lift:"..ooooo../.wwwww w../wwwwwwwww/w.g...g.w/wgggggggw/wgkakakgw/wgkakakgw/wgkakakgw/wgggggggw/wwwwwwwww",
 sign:"....w..../.aaaaaaa./aaaaaaaaa/.aaaaaaa./....w..../gggggggg./.gggggggg/gggggggg./....w..../....w....",
 tent:"....g..../...aga.../..aaaag../..agkaa../.aagkkaa./.agkkkga./aagkkkgaa/gggkkkggg",
 bat:"k.......k/kk.....kk/kkk.k.kkk/.kkkkkkk./..krrrk../...kkk.../...k.k...",
 shard:"....g..../...gaa.../..gaaak../a.gaaak.g/gaaaaakga/kaaaaagaa/kaaaaaaak/kkkaakakk",
 gate:"..gaaaag../.gggggggg./ggkkkkkkgg/ggk.k..kgg/ggk.k..kgg/ggk.k..kgg/ggk.k..kgg/ggkkkkkkgg/gggggggggg",
 cart:"...oo..../..oogo.../.ogooooo./ggggggggg/.gwgwgwg./.ggggggg./..k...k../.kkk.kkk.",
 pump:"..gggg.../.ggkkgg../.gg..gg../.gg.aaaa./.gg.agga./.gg.arr a./.gg.aaaa./wggwwggww",
 wheel:"..wwwww../.wg.w.gw./wg..w..gw/w.g.w.g.w/wwwwgwwww/w.g.w.g.w/wg..w..gw/.wg.w.gw./..wwwww..",
 falls:"wwgggggww/wgaagaaaw/wgaagagaw/.gaagaga./.agagaga./.agagaga./.agagaga./gggagaggg/ggggggggg",
 boat:"....w..../....wg.../....wgg../....wggg./....wgggg/....w..../wwwwwwwww/.awwwwwa./..wwwww..",
 bell:"wwwwwwwww/w...g...w/w..aaa..w/w.aaaaa.w/w.aaaga.w/waaaaaaaw/wgggggggw/w...o...w/w.......w",
 vent:"...g...g./..g...g../...g...g./..aaa.aa./..kok.kk./a.kkk.kk./k.kkk.kkk/kkkkkkkkk/kkokkkokk",
 steam:"...g.g.../..g...g../...g.g.../..g.g..g./...g.g.../.g..g.g../.ggggggg./.wwwwwww./wwkkkkkww",
 ribs:"..ggggg../.gg...gg./gg.....gg/g.g...g.g/g.g...g.g/g..g.g..g/g..g.g..g/g.......g",
 coral:"....a..../.r..a...g/.r..a.g.g/.rr.a.ggg/g.raa.g../g..aaag../gggaaa..a/...aaaaaa/..aaaaa..",
 arch:"..aaaaa../.aggggga./ag..o..ga/ag..g..ga/ga.....ag/ga.....ag/ga.....ag/gg.....gg/aaa...aaa",
 root:"...ww..w./.w.wwwww./.wwwww.../..wwww.a./...wwwaa./.a.wwww../.awwwww../.www.www./wwww..www",
 mushroom:"....ggg../...gaaga./...aaaaa./..aaggaaa/.g...gg../aga..gg../aaa..gg../.g...gg../.g..gggg.",
 stall:"....o..../.wwwwwww./aaggaagga/aaggaagga/w.......w/w..o.aa.w/wwwwwwwww/wgggggggw/wwwwwwwww",
 crown:"g...g...g/aa.aaa.aa/gaaaga aag/.aaaaaaa./.ggggggg./....g..../...ggg.../..ggggg../.aaaaaaa.",
 antler:"g.......g/g.g...g.g/ggg...ggg/..g...g../..gg.gg../...aaa.../..agaga../...aaa.../....g..../..wwwww..",
 star:"....g..../...gag.../..gaaag../ggaaaaagg/.gaaaaag./..gaaag../.gag.gag./.gg...gg.",
 bolt:"....aaaa./...aaaa../..aaaa.../.aaaaaaa./....aaa../...aaa.../..aaa..../..aa...../.a.......",
 flower:"...aaa.../.aag ggaa./.aggggga./.aag ggaa./...aaa.../....w..../.ww.w.ww./..wwwww../....w....",
 wind:"gg.....gg/.gg...gg./..gg.gg../...gag.../..ggagg../.gg.w.gg./gg..w..gg/...www.../..wwwww..",
 hive:"...www.../..aaaaa../.ggggggg./aaaaaaaaa/ggggggggg/aaakkkaaa/.ggkkkgg./..aaaaa..",
 tower:"..aaaaa../.aaaaaaa./ggggggggg/.wgggggw./.wgggggw./.wwwwwww./.w.w.w.w./.wwwwwww./.w.w.w.w."
};
type Shape=keyof typeof shapes;
const styles:Record<string,[Shape,number]>={
 station:["lift",0xd99339],fork:["sign",0xf1933a],camp:["tent",0xe15935],bend:["bat",0x825398],
 copper:["cart",0xd57842],ford:["ribs",0x8e7451],west:["shard",0xf38632],nest:["shard",0x52ccff],
 pool:["falls",0x4bbcd7],cart:["cart",0xa76342],post:["tower",0xc14625],moss:["mushroom",0x95d541],wind:["wind",0x87b39b],
 blue:["lift",0x3e9bdb],ice:["shard",0x89e3ff],pump:["pump",0xc26833],wheel:["wheel",0xeba547],ledge:["sign",0x78cdfa],
 geode:["shard",0x955dea],quay:["boat",0x479dd6],falls:["falls",0x409ffd],shoal:["coral",0xf68363],mirror:["arch",0x59b7ae],
 silk:["mushroom",0x98b9ff],bell:["bell",0xd89638],moth:["tower",0x8671df],raft:["boat",0xc37332],reed:["flower",0x66c683],
 shell:["ribs",0xffb1ab],crab:["crown",0x36b0ec],
 vent:["lift",0xec6133],bath:["steam",0x5ddcc5],tide:["gate",0xc65324],steam:["steam",0xff6d37],ridge:["sign",0xe97634],
 chimney:["vent",0xff5623],arch:["ribs",0xefd894],shelf:["tower",0xcf6848],reef:["coral",0xff475f],shrimp:["coral",0xff995c],
 snail:["wheel",0xf38439],flute:["vent",0xfba541],drift:["boat",0xeca550],pearl:["arch",0xed8fbb],gold:["flower",0xffc120],eel:["ribs",0xc85a33],
 树洞入口:["arch",0x668d37],盘根大厅:["root",0x84bb3c],树液瀑布:["falls",0xffa425],荧菌花园:["mushroom",0x54e8d8],
 松针小铺:["stall",0xda5537],潮根王庭:["crown",0x45c6c6],蜂巢小径:["hive",0xf7991c],年轮圣堂:["arch",0xe9a649],
 无影园丁:["flower",0xa886de],古鹿圣坛:["antler",0xe6a34c],初晴台:["wind",0xffab34],雨庭:["falls",0x62c2ff],
 雷鸣岛:["bolt",0xffc331],星落岛:["star",0xffb931],风铃岛:["bell",0x4bbdae],漂流遗迹:["arch",0xb59c89],
 倒悬风道:["wind",0x906ac6],天穹之巅:["crown",0xffb621],提灯浅湾:["tower",0x89cf9d],断枝长桥:["root",0xca7b41],
 空壳剧院:["arch",0xcd6075],琥珀回廊:["shard",0xff9124],灯蛾巢:["hive",0xb292df],滴翠石床:["shard",0x40ce86],
 听雨根廊:["falls",0x488cae],雪下暖穴:["tent",0x80cfff],眠云牧场:["wind",0xfda06e],虹镜回廊:["arch",0xdf86da],
 追日峰:["star",0xff7327],花粉浮洲:["flower",0xff76ba],星砂浅滩:["star",0x76daff],镜湖悬庭:["falls",0x9c9df7],向阳花市:["stall",0xf4a334]
};
export function landmark(mesh:VoxelBuilder,id:string,x:number,z:number){
  const [shape,accent]=styles[id]??["sign",0xc28236];
  const colors:Record<string,number>={a:accent,w:0x85452a,k:0x2f2536,o:0xff9826,r:0xff4145,g:0xffe5a4};
  if(shape==="falls"||shape==="shard"||shape==="steam")colors.g=0xe3ffff;
  if(shape==="lift"||shape==="pump"||shape==="gate")colors.g=0x97b5bd;
  const rows=shapes[shape].split("/").reverse();
  rows.forEach((line,j)=>{
    const row=line.replaceAll(" ","");
    for(let i=0;i<row.length;){
      const tile=row[i]!;
      let end=i+1;
      while(row[end]===tile)end++;
      if(tile!=="."){
        const depth=shape==="tent"?2.2:tile==="g"?.82:tile==="w"?.7:1.05;
        mesh.box(x+(i+end-row.length)*.19,j*.39+.195,z,(end-i)*.38,.39,depth,colors[tile]!);
      }
      i=end;
    }
  });
}
