import type { GameWorld } from "./world.ts";
import type { Item } from "../types.ts";

export function seedIssued(w: GameWorld): boolean {
  const has = (x: Item) => x.id === "strange_seed" && x.count > 0;
  const t = w.townProjects;
  return !!(t.strangeSeedIssued || t.worldTree?.planted || t.libraryAppraisals?.includes("strange_seed")
    || [...w.bots.values()].some(b=>b.bag.some(has)) || w.farm.chest?.some(has)
    || w.mailbox.some(m=>!m.claimed && m.items?.some(has)));
}
