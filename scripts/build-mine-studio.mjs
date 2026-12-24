import {execFileSync} from "node:child_process";
import {writeFileSync,mkdirSync} from "node:fs";
import {createShallow,mineDistrict} from "../src/core/shallow.ts";
import {routes} from "../src/core/tree-dream.ts";
import {district} from "../src/core/expedition-map.ts";
const z=createShallow(33,6,3);
const rows=[["树洞入口"],...routes(3,5,33,"sunny").map(row=>row.map(r=>r.name))];
const tree=district(33,3,rows[0][0],rows.flatMap((row,i)=>row.map(id=>({id,links:rows[i+1]??[]}))));
for(const r of tree.rooms){
  const layer=rows.findIndex(row=>row.includes(r.id));
  r.act=layer>5?"树冠":layer>2?"树心":"根窟";
}
const tours=[
  ["浅岩铜脉",mineDistrict(z),["station","fork","camp","bend","west","nest"],"boss_crystal_golem"],
  ["幽蓝矿渊",mineDistrict(z,"blue"),["blue","ice","pump","quay","falls","crab"],"boss_frost_crab","blue"],
  ["海底热泉",mineDistrict(z,"vent"),["vent","tide","gold","steam","chimney","eel"],"boss_core_wyrm","vent"],
  ["世界树内",tree,rows.slice(0,6).map(r=>r[0]),"boss_ancient_stag","dream"],
  ["云冠浮岛",tree,rows.slice(5).map(r=>r[0]),"boss_canopy_spirit","dream"]
];
for(const [,map,path] of tours)for(const [i,a] of path.slice(0,-1).entries()){
  if(!map.paths.some(e=>[e.a,e.b].includes(a)&&[e.a,e.b].includes(path[i+1])))throw Error("断路 "+a);
}
const code=execFileSync(process.platform==="win32"?"npm.cmd":"npm",["exec","--offline","--yes","--package=esbuild@0.25.12","--","esbuild","scripts/mine-studio.mjs","--bundle","--minify","--format=iife"],{shell:process.platform==="win32",encoding:"utf8",maxBuffer:20000000});
mkdirSync("tmp",{recursive:true});
writeFileSync("tmp/矿洞预览台.html",`<!doctype html><html lang="zh-CN"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>山谷 · 矿洞预览台</title>
<script>window.tours=${JSON.stringify(tours)}</script>
<style>
select[hidden]{display:none}#caption{background:#101927ce;padding:6px;width:fit-content;margin:auto}
body{margin:0;background:#152130;color:#fff4d5;font:15px system-ui}#stage{position:fixed;inset:0}header,footer{position:fixed;left:0;right:0;display:flex;align-items:center;justify-content:center;gap:10px;padding:14px;background:#101927ee}header{top:0;flex-wrap:wrap}footer{bottom:0}b{color:#ffca75;margin-right:10px}select,button{border:1px solid #527776;background:#203c40;color:#fffae3;border-radius:5px;height:38px;padding:0 10px;cursor:pointer;font:inherit}button{width:42px}button:hover,select:hover{background:#386063}input{accent-color:#ffbd66;width:min(40vw,500px);min-width:45px}output{font-variant-numeric:tabular-nums;font-size:13px;white-space:nowrap}#caption{position:fixed;bottom:82px;text-align:center;left:0;right:0;text-shadow:0 1px 4px black}@media(max-width:650px){b{width:100%;text-align:center}header,footer{padding:10px 4px;gap:5px}select{padding:0 4px;font-size:14px}input{width:28vw}}
</style><div id=stage></div><header><b>山谷 · 矿洞预览台</b><select id=room aria-label=地点></select><select id=mode aria-label=情景><option value=idle>自由观察</option><option value=walk>穿过岔路</option><option value=dig>采矿</option><option value=bridge>修桥</option><option value=win>伏击反击</option><option value=save selected>队友拉绳</option><option value=lose>战败撤离</option><option value=rescue>塌方救援</option></select><select id=count aria-label=人数><option value=1>单人</option><option value=2 selected>双人</option><option value=3>三人</option></select></header>
<div id=caption></div><footer><button id=again title=重播>↺</button><button id=pause title=暂停>Ⅱ</button><input aria-label=时间轴 id=time type=range min=0 max=8 step=.02><output id=clock></output><select id=speed aria-label=速度><option value=.25>¼×</option><option value=.5>½×</option><option value=1 selected>1×</option><option value=2>2×</option></select></footer><script>${code.replaceAll("</script","<\\/script")}</script></html>`);
