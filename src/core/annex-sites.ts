import type { Farm } from "../types.ts";
import { LIVESTOCK_PEN_DEPTH } from "./livestock.ts";

// Deed tiles remain in the save: they define ownership and the north edge.
export function annexSites(farm: Farm) {
  const owned = farm.plots.filter(p => p.map === "north_annex");
  const free = new Set(owned.filter(p => !p.tilled && !p.crop).map(p => p.x+","+p.y));
  const occupied = new Set<string>();
  for (const b of [...(farm.livestockBuildings ?? []), ...(farm.workshopSheds ?? [])]) {
    if (b.map !== "north_annex") continue;
    const height = b.h + ("kind" in b ? LIVESTOCK_PEN_DEPTH : 0);
    for (let x=b.x;x<b.x+b.w;x++) for(let y=b.y;y<b.y+height;y++) {
      occupied.add(x+","+y);
      free.delete(x+","+y);
    }
  }
  function fits(x:number,y:number,w:number,h:number) {
    if(!Number.isSafeInteger(x)||!Number.isSafeInteger(y))return false;
    for(let i=0;i<w;i++)for(let j=0;j<h;j++){
      if(!free.has((x+i)+","+(y+j)))return false;
    }
    return true;
  }
  function find(w:number,h:number) {
    const site=owned.find(p=>fits(p.x,p.y,w,h));
    return site && {x:site.x,y:site.y};
  }
  return {fits,find,occupied};
}
