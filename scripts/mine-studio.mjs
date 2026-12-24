import {VoxelFarmRenderer} from "../client/renderer.ts";
import {district,itinerary,field} from "../src/core/expedition-map.ts";
import {defaultAppearance} from "../client/modules/character/skeleton.ts";
import {RESIDENT_PRESETS} from "../client/modules/character/resident-presets.ts";
const $=id=>document.getElementById(id);
const tours=window.tours;
tours.forEach(([name],i)=>$("mode").add(new Option("全程 · "+name,"tour"+i),i));
const tour=()=>$("mode").value.startsWith("tour")?tours[Number($("mode").value.slice(4))]:null;
const fights={party:["小队迎战","bend","bend_wild"],golem:["魔像震地","nest","boss_crystal_golem"],crab:["晶蟹横扫","crab","boss_frost_crab"],wyrm:["海沟突袭","eel","boss_core_wyrm"],repel:["驱退海龙","chimney","chimney_wild"]};
$("mode").add(new Option("穿行铜矿","gallery"));
$("mode").add(new Option("世界树","canopy"));
for(const [id,[title]] of Object.entries(fights))$("mode").add(new Option(title,id));
for(const [id,name] of Object.entries({dragon:"黑曜海龙",soak:"暖石泡汤",surge:"潮水倒灌",steam:"灼汽喷发"}))$("mode").add(new Option(name,id));
const weapon=document.createElement("select");
weapon.id="weapon";
weapon.setAttribute("aria-label","武器");
for(const name of ["长剑","双刃","战锤","长枪"])weapon.add(new Option(name,name));
$("count").after(weapon);
const v=new VoxelFarmRenderer($("stage")), scene=v.mineScene;
v.setViewMode("mine");
const names={station:"升降梯",fork:"岔路口",copper:"赤纹铜脉",camp:"旧营地",bend:"蝙蝠弯道",ford:"暗河断口",west:"西侧富脉",nest:"晶簇石厅",pool:"水潭",cart:"翻斗车",post:"哨站",moss:"苔地",wind:"风口"};
const blue={blue:"幽蓝河站",ice:"冰湖矿床",pump:"沉井泵房",wheel:"西岸水轮",ledge:"霜白栈道",geode:"蓝晶富脉",quay:"旧渡口",falls:"帘后长廊",shoal:"浅滩石阶",mirror:"镜湖",silk:"银丝洞",bell:"空钟窟",moth:"冰灯坡",raft:"搁浅木排",reed:"冰芦湾",shell:"白螺滩",crab:"水帘石庭"};
const vent={vent:"海底热泉站",bath:"暖石汤池",tide:"潮汐闸",steam:"白汽喷口",ridge:"背风岩脊",chimney:"黑烟富脉",arch:"鲸骨拱门",shelf:"高岸盐阶",reef:"热泉礁盘",shrimp:"盲虾湾",snail:"熔痕坡",flute:"鸣管林",drift:"浮木龛",pearl:"月白沙洲",gold:"硫金花园",eel:"海沟根室"};
for(const [label,sites] of [["浅岩铜脉",names],["幽蓝矿渊",blue],["海底热泉",vent]]){
 const group=document.createElement("optgroup");
 group.label=label;
 for(const [id,name] of Object.entries(sites))group.append(new Option(name,id));
 $("room").append(group);
}
Object.assign(names,blue,vent);
const bots=["小深","小言","小星"].map((name,i)=>{
 const appearance=defaultAppearance();
 const {skin,faceShape,eyeStyle,eyeColor,mouthStyle,blush,...outfit}=RESIDENT_PRESETS.find(p=>p.id===["whale_f","fox_f","starcat_f"][i]);
 Object.assign(appearance,{skin,faceShape,features:{eyeStyle,eyeColor,mouthStyle,blush}});
 Object.assign(appearance.outfit,outfit,{handAcc:"none"});
 return {id:name,name,appearance};
});
let t=0,playing=true,prev=performance.now(),key="";
let length=8;
function travel(dt,[label,map,path,enemy,zone]){
 const id=bots[0].id;
 const leg=Math.min(path.length-1,Math.floor(t/4));
 const site=path[leg],next=path[leg+1];
 const state=label+leg;
 scene.worldMinute=t;
 if(key!==state){
   key=state;
   const seen=new Set(map.rooms.map(r=>r.id));
   const journey=itinerary(map,site,id,leg*4,leg*4+4,next);
   const rooms=map.rooms.map(r=>({site:r.id,name:names[r.id]??r.id,zone,
     act:r.act,
     field:field(map,r.id,seen),links:[],stage:r.id==="camp"?2:0,remaining:0,capacity:0,
     nodes:["copper","geode","chimney"].includes(r.id)?[2,2,3]:[],
     people:r.id===site?[{id,hp:100,weapon:weapon.value,choice:"",leaving:!!next,journey}]:[]}));
   scene.observeDistrict(rooms.find(r=>r.site===site),rooms,bots,id);
   if(!next)scene.surround(enemy,[{botId:id,totalHpLost:8}],true);
 }
 scene.update(dt,t);
 v.cameraCtrl.update(dt);
 $("stage").dataset.actor=JSON.stringify(scene.actors[0].pos);
 $("stage").dataset.enemy=scene.monsterRoot?.visible?enemy:"";
 $("clock").textContent=t.toFixed(1)+" / "+length+" s";
 $("time").value=t;
 $("caption").textContent=(leg+1)+" / "+path.length+"　"+(names[site]??site)+(next?" → "+(names[next]??next):t<leg*4+5.1?" · 首领战":" · 已击败首领");
}
function frame(dt){
 if(tour())return travel(dt,tour());
 if(["gallery","canopy"].includes($("mode").value)){
   const tree=$("mode").value==="canopy";
   const id=bots[2].id;
   const dig=t>=4,done=t>=7;
   const ids=tree?["初晴台","雨庭","雷鸣岛"]:["fork","copper","camp"];
   const map=district(42,1,ids[0],ids.map((id,i)=>({id,links:i?[]:ids.slice(1)})));
   const track=dig?itinerary(map,ids[1],id,4,7,undefined,tree||done?undefined:2,done&&!tree?2:undefined):
    itinerary(map,ids[0],id,0,4,ids[1]);
   scene.worldMinute=t;
   const rooms=ids.map((site,i)=>({site,name:site,zone:tree?"dream":undefined,act:tree?"树冠":undefined,
     field:field(map,site,new Set(ids)),nodes:tree?[]:i===1?done?[3,3,0,2]:[3,3,3,3]:[1,1,0,0],
     links:[],people:i===Number(dig)?[{id,hp:100,choice:done||tree?"":dig?"dig":"copper",leaving:!dig,journey:track}]:[],remaining:done?8:12,capacity:12,stage:0}));
   scene.observeDistrict(rooms[Number(dig)],rooms,bots,id);
   scene.update(dt,t);
   $("stage").dataset.actor=JSON.stringify(scene.actors[0].pos);
   v.cameraCtrl.update(dt);
   $("clock").textContent=t.toFixed(1)+" s";
   $("caption").textContent=tree?(dig?"雨庭":"初晴台 → 雨庭"):done?"铜矿石 ×4 · 余矿 8":dig?"赤纹铜脉 · 开采":"旧铁轨岔口 → 赤纹铜脉";
   $("time").value=t;
   return;
 }
 const mode=$("mode").value, battle=["win","lose","save"].includes(mode);
 const site=$("room").value;
 const team=bots.slice(0,+$("count").value);
 const trapped=mode==="rescue"&&t>=2&&t<6;
 const people=team.map(({id},i)=>({id,hp:100,label:id,choice:i===0&&mode==="dig"?"dig":mode==="bridge"&&i===0&&t<6?"bridge":trapped&&i===1?"ev:dig":"",departure:1,leaving:mode==="walk"&&t>4.35+[.3,.8,0][i]}));
 if(mode==="walk")people[0].toCopper=true;
 if(mode==="soak"&&t<6.4)for(const person of people.slice(0,2))person.choice="soak";
 people.forEach((person,i)=>person.weapon=fights[mode]?weapon.options[(weapon.selectedIndex+i)%4].value:weapon.value);
 const zone=site in blue?"blue":site in vent?"vent":undefined;
 const room={site,zone,drained:site==="pump"&&t>=4,lowered:site==="wheel"&&t>=4,name:names[site],people,links:[],east:true,remaining:16,capacity:20,stage:mode==="bridge"?Math.floor(t/3):2,trapped};
 if(mode==="lose"&&t>6.7)people.shift();
 const k=[mode,site,room.drained,room.lowered,people.length,room.stage,room.trapped,...people.map(p=>p.leaving)].join();
 const state=k+people[0]?.choice;
 if(key!==state){scene.observe(room,team);key=state}
 if(mode==="dragon"&&t===0)scene.dragon(false);
 if(fights[mode]&&t>=1.85&&t-dt<1.85)scene.surround(fights[mode][2],people.slice(0,mode==="repel"?1:people.length).map(p=>({botId:p.id,totalHpLost:8})),true);
 if((mode==="surge"||mode==="steam")&&t>=3&&t-dt<3)scene.hazard("小深",mode);
 if(battle&&t>=2&&t-dt<2)scene.incident("小深","bend_wild",mode,mode==="save"?"小言":undefined);
 scene.update(dt,t);
 v.cameraCtrl.update(dt);
 $("clock").textContent=t.toFixed(1)+" / 8 s";
 $("time").value=t;
 $("caption").textContent=names[site]+"　·　"+(mode==="rescue"?(t<2?"进入支道":t<6?"塌方 · 同伴合挖":"通道恢复"):battle?(t<2?"岩顶传来振翅声":t<4.8?"蝙蝠伏击":({win:"击退蝙蝠",save:"安全绳掩护",lose:"负伤撤离"})[mode]):$("mode").selectedOptions[0].text);
}
function seek(to){
 key="";scene.loadReport({zone:"浅岩铜脉区",floor:0,playback:[{kind:"enter",label:""}],encounters:[],gained:[],hpBefore:100,passage:{site:"station"}},undefined);
 if(tour()){
   t=Math.min(Math.floor(to/4)*4,length-7);
   frame(0);
   while(t<to){const dt=Math.min(1/30,to-t);t+=dt;frame(dt)}
   return;
 }
 t=0;frame(0);
 while(t<to){const dt=Math.min(1/30,to-t);t+=dt;frame(dt)}
}
function toggle(on){playing=on;$("pause").textContent=on?"Ⅱ":"▶";$("pause").title=on?"暂停":"播放"}
function start(){
 const m=$("mode").value;
 length=tour()?(tour()[2].length-1)*4+7:8;
 $("time").max=length;
 $("count").hidden=!!tour();
 $("room").disabled=$("count").disabled=["gallery","canopy"].includes(m);
 if($("room").disabled){$("room").value="fork";$("count").value="1"}
 $("room").hidden=m==="canopy"||!!tour();
 weapon.disabled=!tour()&&!fights[m]&&!["win","lose","save"].includes(m);
 $("room").value=({dragon:"chimney",soak:"bath",surge:"quay",steam:"steam",win:"bend",save:"bend",lose:"bend",dig:"copper",bridge:"ford",rescue:"fork",walk:"fork"})[m]||$("room").value;
 if(["save","rescue"].includes(m)&&+$("count").value<2)$("count").value=2;
 if(fights[m])$("room").value=fights[m][1];
 seek(0);toggle(true);
}
$("room").onchange=()=>{$("mode").value="idle";start()};
$("mode").onchange=start;
$("count").onchange=()=>{if($("count").value==="1"&&["save","rescue"].includes($("mode").value))$("mode").value="idle";start()};
$("pause").onclick=()=>toggle(!playing);
$("again").onclick=start;
$("time").oninput=e=>{toggle(false);seek(+e.target.value)};
onresize=()=>v.onResize($("stage"));
weapon.onchange=()=>seek(t);
$("mode").value="tour0";
$("count").value="3";
onresize();start();
function animate(now){
 const dt=Math.max(0,Math.min(.08,(now-prev)/1000))*Number($("speed").value);prev=now;
 if(playing){if(t+dt>=length)seek(0);else{t+=dt;frame(dt)}}
 v.render(0,t);
 requestAnimationFrame(animate)
}
requestAnimationFrame(animate);
