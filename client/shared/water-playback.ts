export interface WaterStep {
  type: string; startedAt: number; until: number;
  tiles?: Array<{x:number;y:number;map?:string;at:number}>;
}
interface WaterActor {map?:string;timeline?:WaterStep[]}
interface WaterPlot {map?:string;x:number;y:number;watered:boolean}
/** Planning mutates water state early. Hide only explicitly queued future work; historical wet soil stays wet. */
export function waterRevealAt(step: WaterStep, index: number): number {
  const tiles = step.tiles!;
  const tile = tiles[index]!;
  const span = (step.until - step.startedAt) / tiles.length;
  return tile.at + (index > 0 ? span * 0.35 : 0);
}
export function visibleWaterPlots<T extends WaterPlot>(plots: T[], bots: WaterActor[], time: number): T[] {
  const future = new Set<string>();
  for (const bot of bots) for (const step of bot.timeline ?? []) {
    if (step.type !== "water" || time >= step.until) continue;
    for (const [i,tile] of (step.tiles ?? []).entries()) {
      if (time < waterRevealAt(step,i)) future.add(`${tile.map ?? bot.map ?? "farm"}:${tile.x},${tile.y}`);
    }
  }
  return plots.map(p => p.watered && future.has(`${p.map ?? "farm"}:${p.x},${p.y}`) ? {...p,watered:false} : p);
}
