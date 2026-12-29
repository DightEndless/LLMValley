import { VoxelBuilder, pick, seededRand } from "../../engine/voxel-builder.ts";
import { COMMON_COLORS as wood, getSeasonPalette } from "../../engine/palette.ts";
import { appendBroadleafTree, appendPineTree } from "../props/trees.ts";
import { appendRock, appendTuft } from "../props/understory.ts";
import type { TownBlueprint, TownPropSpec, TownTileSpec } from "../town/blocks.ts";
import { pierFrame } from "../town/renovations.ts";

type Ground = (x:number,z:number)=>TownTileSpec["kind"]|undefined;
const local=(x:number,z:number)=>seededRand(Math.imul(x,73856093)^Math.imul(z,19349663)^17171);

/** Bend the painted trail within its logical cells; meet bridges and forks squarely. */
export function forestTrail(vb:VoxelBuilder,x:number,z:number,at:Ground,season:string){
  const path=(u:number,v:number)=>at(u,v)==="road_dirt";
  const across=path(x-1,z)&&path(x+1,z);
  const along=path(x,z-1)&&path(x,z+1);
  if(across===along || (across?(path(x,z+1)||path(x,z-1)):(path(x-1,z)||path(x+1,z))))return false;
  const clear=(u:number,v:number)=>across
    ? at(u,v-1)==="forest_floor"&&at(u,v+1)==="forest_floor"
    : at(u-1,v)==="forest_floor"&&at(u+1,v)==="forest_floor";
  if(!clear(x,z))return false;
  const rand=local(x,z),pal=getSeasonPalette(season);
  vb.block(x,-.06,z,1,.08,1,season==="winter"?0x91a498:season==="autumn"?0x74834a:0x537c45,{topOnly:true});
  const fade=(i:number)=>across?clear(x+i,z)&&path(x+i,z):clear(x,z+i)&&path(x,z+i);
  for(let i=0;i<4;i++){
    const p=(i+.5)/4;
    const t=(across?x:z)+p;
    const weight=Math.min(fade(-1)?1:p,fade(1)?1:1-p);
    const offset=(Math.sin(t*.69)+.31*Math.sin(t*1.67))*.32*weight;
    const width=.89+.11*Math.cos(t*1.4)+.10*rand();
    const u=x+(across?p:.5+offset), v=z+(across ? .5+offset : p);
    vb.box(u,.026,v,across ? .25 : width,.028,across ? width : .25,pick(pal.dirt,rand()),{skipBottom:true});
    const edge=(rand()<.5?-1:1)*width*.5;
    vb.box(u+(across?0:edge),.038,v+(across?edge:0),.18,.028,.18,pick(pal.dirt,rand()));
    if(rand()<.12)vb.box(u,.052,v,.18,.032,.11,pick(wood.cobble,rand()));
  }
  return true;
}

function willow(vb:VoxelBuilder,x:number,z:number,season:string){
  const rand=local(x*2,z*2), pal=getSeasonPalette(season);
  const light=season==="spring"?0xa5ce55:pal.foliageLight[0]!;
  vb.box(x,.22,z,.76,.44,.65,wood.timberDark);
  vb.box(x,1.13,z,.46,2.25,.43,wood.timberMid);
  for(const s of [-1,1]){
    vb.box(x+s*.49,1.9+s*.18,z,1,.32,.34,wood.timberDark);
    vb.box(x+s*.93,2.28+s*.18,z,.31,.99,.31,wood.timberMid);
  }
  vb.box(x,2.89,z,2.92,.78,2.56,pal.foliageDark[0]!);
  vb.box(x-.22,3.42,z,2.42,.65,2.18,light);
  vb.box(x-.36,3.83,z-.09,1.43,.32,1.52,pal.foliageLight[1]!);
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8, dx=Math.cos(a), dz=Math.sin(a);
    const h=2.78+.4*rand();
    vb.box(x+dx*1.42,h,z+dz*1.22,.88,.69,.85,pick(pal.foliageLight,rand()));
    const drop=(season==="winter" ? .5 : 1)*(.82+rand()*1.4);
    vb.box(x+dx*1.69,h-drop/2,z+dz*1.52,.28,drop,.25,light);
    vb.box(x+dx*1.64-.14*dz,h-drop*.3,z+dz*1.53+.14*dx,.21,drop*.7,.21,pal.foliageDark[0]!);
  }
}

function parasol(vb:VoxelBuilder,x:number,z:number,color:number){
  vb.box(x,1.16,z,.12,2.32,.12,wood.timberMid);
  // Eight alternating canvas panels, three rings and a scalloped hem.
  for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
    const r=Math.hypot(i,j);
    if(r>4.5)continue;
    const accent=Math.floor((Math.atan2(j,i)+Math.PI/8)*4/Math.PI)%2===0;
    const y=2.37-.13*Math.floor(r);
    const hem=r>3.6 ? .15 : 0;
    vb.box(x+i*.32,y-hem/2,z+j*.32,.32,.17+hem,.32,accent?color:0xfff4d9);
  }
  vb.box(x,2.51,z,.16,.19,.16,0xffdc84);
  for(const s of [-1,1]){
    vb.box(x+s*.87,.046,z+1.19,.77,.045,1.68,s>0?color:0xfffaf0);
    for(const t of [-.62,.62])vb.box(x+s*.87,.074,z+1.19+t,.77,.018,.095,s>0?0xfffaf0:color);
  }
}

function meadow(vb:VoxelBuilder,x:number,z:number,season:string,sand=false){
  const rand=local(x,z),pal=getSeasonPalette(season);
  const snow=season==="winter";
  const leaf=sand?(snow?0xb3bba7:0x98ad60):pal.foliageDark[0]!;
  const tip=sand?0xcdc078:pal.foliageLight[1]!;
  const flower=season==="autumn"?0xffb549:pick([0xffeac0,0xc6baff,0xff9f95],rand());
  for(let i=0;i<4;i++){
    const u=x+.14+rand()*.72,v=z+.14+rand()*.72,h=.12+rand()*.23;
    vb.box(u,h/2,v,.19,h,.18,leaf,{skipBottom:true});
    vb.box(u+.11,h*.52,v-.09,.11,h*.84,.13,tip,{skipBottom:true});
    if(!snow&&rand()<.42)vb.box(u,h+.036,v,sand ? .07 : .155,sand ? .16 : .09,.12,sand?0xe9d69a:flower);
  }
}

function lily(vb:VoxelBuilder,x:number,z:number){
  const rand=local(x,z);
  for(let i=0;i<2;i++){
    const u=x+.17+i*.40+rand()*.15,v=z+.17+rand()*.65,s=.31+rand()*.31;
    vb.box(u,-.08,v,s,.074,s*.7,0x418753);
    vb.box(u,-.072,v,s*.64,.076,s,0x72b951);
    if(i===1&&rand()<.56){
      vb.box(u,.014,v,.28,.1,.15,0xff99ac);
      vb.box(u,.022,v,.16,.12,.26,0xffd2d8);
      vb.box(u,.10,v,.084,.058,.084,0xffdc65);
    }
  }
}

/** Coastal headland beyond the playable sand, opening into the two exit paths. */
function headland(vb:VoxelBuilder,bp:TownBlueprint,season:string){
  const rand=seededRand(1732);
  const snow=season==="winter";
  const exits=Object.values(bp.exits??{});
  for(let x=-13;x<bp.width+13;x+=2){
    if(exits.some(p=>p.y===0&&Math.abs(x+1-p.x-.5)<3.2))continue;
    const height=2.9+Math.sin(x*.23)*1.22+rand()*1.38;
    const z=-6+rand()*1.5;
    vb.block(x,0,z-8,2.08,height,8,0x998570,{skipBottom:true});
    vb.block(x,height,z-8,2.09,.31,8,snow?0xe2ebeb:0x98ac56);
    if(rand()<.82)appendPineTree(vb,x+1,height+.28,z-1.5,.84+rand()*.54,rand,season);
    if(rand()<.56)appendPineTree(vb,x+.15,height+.22,z-4,1.1+rand()*.53,rand,season);
    for(let i=0;i<2;i++){
      const u=x+rand()*2, v=-2.6+rand()*2.6;
      vb.box(u,.12,v,1.62,.26+rand()*.31,1.6,snow?0xdcd4c8:0xe6ca89);
      if(i===1&&rand()<.5)appendRock(vb,u,v,.78+rand(),season,x*91);
      else vb.box(u,.41,v,.86,.52,.75,snow?0xa8beb1:0x849a4b);
    }
  }
}

function trailPost(vb:VoxelBuilder,x:number,z:number,h:number){
  vb.box(x,h+.81,z,.18,1.62,.18,wood.timberDark);
  vb.box(x,h+1.63,z,.42,.085,.42,0x454753);
  vb.box(x,h+1.84,z,.33,.37,.33,0xffd37a);
  vb.box(x,h+2.07,z,.52,.12,.52,0x494650);
  vb.box(x,h+2.18,z,.28,.13,.28,0x665447);
}

function mineTrack(vb:VoxelBuilder,bp:TownBlueprint,at:Ground){
  const mine=bp.buildings.find(b=>b.type==="mine_entrance");
  if(!mine)return;
  // Continue the two short rails built into the entrance (frontZ + 1.41).
  const x=mine.x+mine.w/2, z=mine.y+mine.h+.70;
  for(let i=0;i<9;i++){
    const v=z+i*.5;
    if(at(Math.floor(x),Math.floor(v))==="cliff_ledge")break;
    const y=at(Math.floor(x),Math.floor(v+.25))==="road_stone" ? .11 : .038;
    vb.box(x,y,v+.25,1.53,.065,.18,i%2?wood.timberMid:wood.timberDark);
    for(const s of [-1,1]){
      vb.box(x+s*.43,y+.05,v+.25,.105,.086,.5,0x595960);
      vb.box(x+s*.43,y+.099,v+.25,.113,.018,.5,0xa7aba7);
    }
  }
}

/** Dress only the render layer. Tall silhouettes reuse solid props or cliff cells. */
export function dressWilds(vb:VoxelBuilder,bp:TownBlueprint,at:Ground,season:string):TownPropSpec[]{
  const {id,width,height}=bp;
  if(id!=="forest"&&id!=="mountain"&&id!=="lake"&&id!=="beach")return bp.props;
  const keep:TownPropSpec[]=[];
  const protectedCells=new Set<string>();
  function reserve(x:number,z:number,r:number){
    for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++)protectedCells.add((x+i)+","+(z+j));
  }
  for(const b of bp.buildings)for(let i=0;i<b.w;i++)for(let j=0;j<=b.h;j++)reserve(b.x+i,b.y+j,1);
  for(const p of [...(bp.fishingSpots??[]),...Object.values(bp.exits??{})])reserve(p.x,p.y,2);
  if(id==="lake"){
    for(const tile of bp.tiles){
      if(tile.kind!=="pier_wood")continue;
      for(const side of [-1,1]){
        if(at(tile.x,tile.y+side)==="pier_wood")continue;
        const z=tile.y+.5+side*.485,x=tile.x+.5;
        vb.box(x,.066,z,1,.14,.078,0x593e2e);
        if(tile.x%3===1){
          vb.box(x,.18,z,.16,.69,.16,0x73533e);
          for(const y of [.36,.41])vb.box(x,y,z,.19,.042,.19,0xdac39c);
          vb.box(x,.54,z,.175,.05,.175,season==="winter"?0xeeeeff:0xaa8054);
        }
      }
    }
  }
  if(id==="forest"){reserve(35,27,5);reserve(27,27,2)}
  if(id==="beach"){
    headland(vb,bp,season);
    reserve(24,18,4);
    const pier=pierFrame(bp);
    // Signal pennants hang above the approach, well before the renovation gantry.
    if(pier){
      const {x:middle,half,start}=pier, span=half+.10;
      reserve(Math.floor(middle),start+6,4);
      for(const x of [middle-span,middle+span])vb.box(x,1.71,start+1,.16,3.46,.16,wood.timberMid);
      for(let i=0;i<14;i++){
        const x=middle-span+(i+.5)*span/7,y=3.33-.31*Math.sin(Math.PI*(i+.5)/14);
        vb.box(x,y,start+1,span/7,.09,.08,0x866147);
        if(i%2===0){
          const hue=[0xe8563f,0xffc94e,0x2799bc,0xfff4dc][i/2%4];
          vb.box(x,y-.17,start+1,.31,.28,.075,hue);
          vb.box(x,y-.36,start+1,.16,.13,.075,hue);
        }
      }
      // Mooring posts sit outside the pier deck, clear of the renovation gantry.
      for(const s of [-1,1])for(let i=0;i<=4;i++){
        const u=middle+s*span,v=start+1+i*3;
        if(v>=pier.end)break;
        vb.box(u,.29,v,.26,1.18,.28,wood.timberDark);
        vb.box(u,.74,v,.32,.16,.34,0xe5bc80);
        vb.box(u,.92,v,.29,.11,.31,wood.timberLight);
        if(i>=2)continue;
        for(let j=0;j<6;j++)vb.box(u,.69-.16*Math.sin((j+.5)*Math.PI/6),v+.25+.5*j,.074,.105,.5,0xe2c397);
      }
    }
  }
  if(id==="mountain")mineTrack(vb,bp,at);
  if(id==="lake"){reserve(28,18,4);reserve(19,17,2)}
  const pal=getSeasonPalette(season);
  for(const p of bp.props){
    const {x,y:z}=p;
    reserve(x,z,1);
    if(id==="beach"&&season!=="winter"&&p.type==="rock"&&(x===7||x===63)){
      parasol(vb,x+.5,z+.5,x===7?0xf26143:0x299cb3);
      vb.box(x+.5,.17,z+.5,.58,.32,.58,wood.timberMid);
      vb.box(x+.5,.36,z+.5,.66,.08,.66,wood.timberLight);
    }else if(id==="lake"&&p.type==="wild_tree"&&[7,27,36,14].includes(x)&&z!==31){
      willow(vb,x+.5,z+.5,season);
    }else if(id==="forest"&&p.type==="wild_tree"&&bp.buildings.some(b=>
      x>=b.x-1&&x<=b.x+b.w&&z>=b.y+b.h&&z<=b.y+b.h+3)){
      // The two pines immediately in front of the cabin used to hide its door.
      appendPineTree(vb,x+.38,0,z+.5,.46,local(x,z),season);
    }else if(id==="forest"&&p.type==="wild_tree"&&
      [at(x-1,z),at(x+1,z),at(x,z-1),at(x,z+1)].includes("road_dirt")){
      const dx=at(x-1,z)==="road_dirt" ? .25 : at(x+1,z)==="road_dirt" ? -.25 : 0;
      const dz=at(x,z-1)==="road_dirt" ? .25 : at(x,z+1)==="road_dirt" ? -.25 : 0;
      const plant=p.variant==="pine"?appendPineTree:appendBroadleafTree;
      plant(vb,x+.5+dx,0,z+.5+dz,.70,local(x,z),season);
    }else{
      keep.push(p);
      if(id==="forest"&&p.type==="wild_tree"){
        // Low pockets of fern and moss, not a uniform ring around each trunk.
        for(const side of [-1,1]){
          if(at(x+side,z)!=="forest_floor")continue;
          vb.box(x+.5+side*.69,.21,z+.56,.65,.44,.69,pal.foliageDark[0]!);
          vb.box(x+.5+side*.78,.44,z+.51,.51,.24,.49,pal.foliageLight[1]!);
        }
      }
    }
  }
  for(let z=0;z<height;z++)for(let x=0;x<width;x++){
    const kind=at(x,z),rand=local(x,z);
    const patch=Math.sin(x*.63+z*.19)+Math.cos(z*.82-x*.25)+.55*Math.sin(z*.53+x*.76);
    if(id==="mountain"&&kind==="cliff_ledge"&&z>=5){
      const h=.33+rand()*.72+.38*Math.sin(x*.73);
      const wall=Math.max(.18,h);
      vb.block(x,.65,z,1,wall,1,pick(wood.cliffRock,rand()));
      vb.block(x+.02,.64+wall,z+.02,.96,.13,.96,season==="winter"?0xdfe6e4:0x938b79);
      if(at(x,z+1)!=="cliff_ledge"){
        for(let band=0;band<3;band++){
          const y=.65+wall*(.17+.29*band);
          vb.box(x+.5,y,z+1,.98,.04,.04,band===1?0x938577:0x645f59);
          if(rand()<.5)vb.box(x+.3+rand()*.4,y+.04,z+1,.36,.05,.055,0xb7a48a);
        }
        vb.box(x+.50,.47+wall*.36,z+1,.98,.11,.08,0xa88b70);
        if(at(x-1,z)==="road_stone"||at(x+1,z)==="road_stone")trailPost(vb,x+.5,z+.5,wall+.77);
        else if(x%6===1)appendPineTree(vb,x+.5,wall+.75,z+.5,.5+rand()*.24,rand,season);
      }
      if(rand()<.33)vb.block(x+.08,.42,z+.91,.53,.22+wall*.45,.24,0x675e59);
      continue;
    }
    if(protectedCells.has(x+","+z))continue;
    if(id==="forest"&&kind==="forest_floor"){
      const trailEdge=at(x-1,z)==="road_dirt"||at(x+1,z)==="road_dirt"||
        at(x,z-1)==="road_dirt"||at(x,z+1)==="road_dirt";
      if(trailEdge && patch>.1){
        for(let n=0;n<5;n++){
          const u=x+.25+rand()*.5,v=z+.25+rand()*.5;
          vb.box(u,.054,v,.26,.065,.18,season==="winter"?0xc3d5d6:pal.foliageDark[1]!);
          if(n<2 && patch>1 && season!=="winter"){
            vb.box(u,.13,v,.045,.14,.045,0xe6c888);
            vb.box(u,.206,v,.13,.062,.12,n?0xb65b34:0xe49852);
          }
        }
      }
      if(patch>.78 && rand()<.72)meadow(vb,x,z,season);
      else if(patch<-.9&&rand()<.5){
        const leaf=season==="winter"?0xc6d7dc:season==="autumn"?0xd68832:0x9b9550;
        for(let i=0;i<4;i++)vb.box(x+rand(),.045,z+rand(),.19,.045,.11,leaf);
      }
    }else if(id==="lake"){
      if(kind==="grass"&&[at(x+1,z),at(x-1,z),at(x,z+1),at(x,z-1)].includes("shallow_water") && patch>0){
        for(let n=0;n<6;n++){
          const u=x+.2+rand()*.6,v=z+.2+rand()*.6,h=.12+rand()*.29;
          vb.box(u,h/2,v,.04,h,.045,season==="winter"?0xa79363:0x748444);
          if(n%3===0)vb.box(u,h,v,.066,.13,.066,0x855834);
        }
      }
      if(kind==="grass"&&patch>.86&&rand()<.69)meadow(vb,x,z,season);
      if((kind==="shallow_water"||kind==="deep_water")&&season!=="winter"&&patch>-.4&&
         [[7,14],[19,8],[11,26],[24,24],[5,19]].some(([u,v])=>Math.hypot(x-u,z-v)<1.7))lily(vb,x,z);
    }else if(id==="beach"&&(kind==="sand"||kind==="grass")){
      if(z<11&&patch>.47){
        vb.box(x+.5,.018,z+.5,.71+rand()*.36,.044,.63+rand()*.37,season==="winter"?0xddd4bf:0xe2c482);
        if(rand()<.72)meadow(vb,x,z,season,true);
      }else if(z>12&&rand()<.09){
        for(let i=0;i<3;i++)vb.box(x+rand(),.065,z+rand(),.17,.078,.13,pick([0xd3aa78,0xffe4bb,0xbca78a],rand()));
      }
    }else if(id==="mountain"&&kind==="rock_floor"&&patch>.61&&z<=26){
      vb.box(x+.5,.018,z+.5,.98,.036,.98,pick([0x968d82,0xa49a8e,0xb4a48d],rand()));
      if(rand()<.42)appendRock(vb,x+.5,z+.5,.19+rand()*.21,season,x*131+z);
      if(rand()<.24)appendTuft(vb,x+.28,z+.36,0x938b50,season);
    }
  }
  return keep;
}
