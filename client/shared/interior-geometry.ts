/** Physical floor footprints shared with indoor rendering. Coordinates use x/z as x/y. */
export interface Rect {x:number;y:number;w:number;h:number}
interface Fixture extends Rect {id:string;type:string;blocking?:boolean}
interface Room {id:string;width:number;height:number;furniture:readonly Fixture[]}
export function usableWidth(bp:Room) {
  return (bp.id==="in_beach_hut" || bp.id==="in_forest_cabin") && bp.width===16 ? 15 : bp.width;
}
export function partitionLimits(f:Fixture,bp:Room) {
  const horizontal=f.w>=f.h, cx=f.x+f.w/2, cy=f.y+f.h/2;
  let lo=horizontal?f.x:f.y, hi=lo+(horizontal?f.w:f.h);
  if(lo<=1.05)lo=.12;
  const extent=horizontal?usableWidth(bp):bp.height;
  if(hi>=extent-1.05)hi=extent-.12;
  for(const op of bp.furniture.filter(p=>p.type==='partition'&&p.id!==f.id)) {
    if(horizontal) {
      if(op.h<=op.w||cy<op.y-.6||cy>op.y+op.h+.6)continue;
      if(Math.abs(op.x+op.w-f.x)<=.6)lo=Math.min(lo,op.x+op.w/2);
      if(Math.abs(op.x-(f.x+f.w))<=.6)hi=Math.max(hi,op.x+op.w/2);
    }else{
      if(op.w<op.h||cx<op.x-1.6||cx>op.x+op.w+1.6)continue;
      const c=op.y+op.h/2;
      if(Math.abs(c-hi)<=1.2)hi=c+.18;
      else if(Math.abs(c-lo)<=1.2)lo=c-.18;
    }
  }
  return {lo,hi};
}
/** Collinear partition gaps are formal framed doorways, shared by render and navigation. */
export function partitionDoorGaps(bp:Room):Array<Rect&{vertical:boolean}> {
  const out:Array<Rect&{vertical:boolean}>=[];
  const parts=bp.furniture.filter(f=>f.type==='partition');
  for(const a of parts)for(const b of parts) {
    const vertical=a.h>a.w;
    if(vertical!==(b.h>b.w))continue;
    if(vertical&&a.x===b.x){const lo=a.y+a.h,hi=b.y;if(hi-lo>=.75&&hi-lo<=2.05)out.push({x:a.x+.5,y:lo,w:.4,h:hi-lo,vertical});}
    if(!vertical&&a.y===b.y){const lo=a.x+a.w,hi=b.x;if(hi-lo>=.75&&hi-lo<=2.05)out.push({x:lo,y:a.y+.5,w:hi-lo,h:.4,vertical});}
  }
  return out;
}
export function tavernBarStools(bp:Room):Rect[] {
  const bar=bp.furniture.find(f=>f.type==='counter'&&f.w>f.h);
  if(bp.id!=='in_shop_tavern'||!bar)return [];
  return Array.from({length:Math.floor((bar.w-1)/1.15)+1},(_,i)=>({x:bar.x+.51+i*1.15,y:bar.y+.88,w:.42,h:.42}));
}
export function interiorVisualFootprints(bp:Room): Rect[] {
  const out:Rect[]=[];
  for(const f of bp.furniture) {
    if(f.blocking===false)continue;
    out.push(f);
    if(f.type!=='partition')continue;
    const {lo,hi}=partitionLimits(f,bp);
    if(f.w<f.h){out.push({x:f.x+f.w/2-.2,y:lo,w:.4,h:hi-lo});continue;}
    const cy=f.y+f.h/2;
    out.push({x:lo,y:cy-.2,w:hi-lo,h:.4});
    for(const op of bp.furniture.filter(p=>p.type==='partition'&&p.h>p.w)) {
      if(cy<op.y-.6||cy>op.y+op.h+.6)continue;
      const center=op.x+op.w/2;
      const gaps=[[hi,center-.18],[center+.18,lo]];
      for(const [left,right] of gaps) {
        const gap=right!-left!;
        if(gap<.75||gap>1.65)continue;
        const x0=left!+.025,x1=right!-.025,len=Math.min(.84,x1-x0-.24);
        out.push({x:x0,y:cy-.21,w:.11,h:.42},{x:x1-.11,y:cy-.21,w:.11,h:.42},
          {x:x0-.135,y:cy-.18-len,w:.135,h:len});
      }
    }
  }
  // Low or floor-reaching bespoke architecture, not represented by ordinary furniture.
  if(bp.id==='in_coast_light') {
    for(let i=0;i<=26;i++){
      const t=i/26,a=Math.PI*.92-t*Math.PI*1.04;
      const x=Math.min(bp.width-.1,Math.max(-.55,bp.width*.52-Math.cos(a)*bp.width*.56));
      const y=Math.min(bp.height-.1,Math.max(-.55,bp.height*.56-Math.sin(a)*bp.height*.60));
      out.push({x:x-.48,y:y-.48,w:.96,h:.96});
    }
    for(let i=0;i<11;i++){const t=i/10;out.push({x:1.21+Math.sin(t*Math.PI*.65)*1.45,y:6-t*4.4-.36,w:1.12,h:.72});}
    out.push({x:12,y:7.07,w:.72,h:.31});
  }
  out.push(...tavernBarStools(bp));
  for(const g of partitionDoorGaps(bp))out.push(...(g.vertical
    ?[{x:g.x-.22,y:g.y,w:.44,h:.10},{x:g.x-.22,y:g.y+g.h-.10,w:.44,h:.10}]
    :[{x:g.x,y:g.y-.22,w:.10,h:.44},{x:g.x+g.w-.10,y:g.y-.22,w:.10,h:.44}]));
  if(bp.id==='in_library') out.push({x:10.35,y:3.3,w:.36,h:.36},
    {x:bp.width*.72-.05,y:1.9,w:.7,h:.2},
    {x:5.8,y:bp.height-1.1,w:.48,h:.48},{x:10.2,y:bp.height-1.1,w:.48,h:.48});
  if(bp.id==='in_watermill')out.push({x:.45,y:.45,w:.85,h:.85});
  if(bp.id==='house')out.push({x:12.15,y:1.05,w:.7,h:.65});
  return out;
}
export const NPC_BODY_RADIUS=.30;
export function intersectsFootprint(x:number,y:number,r:Rect,radius=NPC_BODY_RADIUS):boolean {
  return x+.5+radius>r.x && x+.5-radius<r.x+r.w && y+.5+radius>r.y && y+.5-radius<r.y+r.h;
}
export function interiorVisualBlockedCells(bp:Room):Rect[] {
  const shapes=interiorVisualFootprints(bp), cells:Rect[]=[];
  for(let y=1;y<bp.height-1;y++)for(let x=1;x<bp.width-1;x++)
    if(shapes.some(r=>intersectsFootprint(x,y,r)))cells.push({x,y,w:1,h:1});
  // Doorways remain traversable; interiorDoorwayCells excludes them as stations.
  return cells;
}

/** Door gaps stay traversable but are not waiting/working stations. */
export function interiorDoorwayCells(bp:Room):Array<{x:number;y:number}> {
  const cells:Array<{x:number;y:number}>=[];
  for(const f of bp.furniture.filter(f=>f.type==='partition'&&f.w>=f.h)) {
    const {lo,hi}=partitionLimits(f,bp), cy=f.y+f.h/2;
    for(const op of bp.furniture.filter(f=>f.type==='partition'&&f.h>f.w)) {
      if(cy<op.y-.6||cy>op.y+op.h+.6)continue;
      const c=op.x+op.w/2;
      for(const [left,right] of [[hi,c-.18],[c+.18,lo]]) {
        if(right!-left!<.75||right!-left!>1.65)continue;
        for(let x=Math.floor(left!);x<right!;x++)if(x+.5>left!&&x+.5<right!)cells.push({x,y:Math.floor(cy)});
      }
    }
  }
  for(const g of partitionDoorGaps(bp)) {
    if(g.vertical)for(let y=Math.floor(g.y);y<g.y+g.h;y++)cells.push({x:Math.floor(g.x),y});
    else for(let x=Math.floor(g.x);x<g.x+g.w;x++)cells.push({x,y:Math.floor(g.y)});
  }
  return cells;
}
