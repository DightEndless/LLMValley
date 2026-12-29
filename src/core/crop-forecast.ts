import type { Plot } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { cropById } from "../data/game-data.ts";
import { FODDER_GRASS_DEF, effectiveGrowDays } from "./fertilizer.ts";
import { trained } from "./talent-effects.ts";
import { DAYS_PER_SEASON, seasonForDay } from "./time.ts";
import { SEASON_LABEL } from "./day-prefix.ts";

type Bed = Pick<Plot,"map"|"fertilizer"|"crop">;
export function growthThreshold(world: GameWorld, base: number, bed: Bed, day: number) {
  const days = effectiveGrowDays(base,bed,day);
  return bed.map === "farm_greenhouse" && (world.townProjects?.farmGreenhouse?.tier ?? 0) >= 3
    ? Math.max(1, Math.round(days * 0.75)) : days;
}

export function outdoorHarvestCountInSeason(world: GameWorld, id: string): number {
  const def = id === FODDER_GRASS_DEF.id ? FODDER_GRASS_DEF : cropById(id);
  if (!def || !def.seasons.includes(world.season)) return 0;
  const step = trained(world, "farming_ranch", "sprout") ? 1.25 : 1;
  const regrow = "regrowDays" in def ? def.regrowDays : null;
  let harvests = 0;
  let growth = 0;
  for (let day = world.day + 1; ; day++) {
    const season = seasonForDay(day, world.townProfile?.initialSeason);
    if (!def.seasons.includes(season)) break;
    growth += step;
    const needed = harvests === 0 ? def.growDays : regrow;
    if (!needed) break;
    if (growth >= growthThreshold(world, needed, {}, day)) {
      harvests++;
      if (!regrow) break;
      growth = 0;
    }
  }
  return harvests;
}

export function harvestForecast(world: GameWorld, id: string, bed: Bed = {}) {
  const def = id === FODDER_GRASS_DEF.id ? FODDER_GRASS_DEF : cropById(id);
  if (!def) return "生长期未知";
  if (bed.crop?.stage === 4) return "已成熟";
  const outside = bed.map !== "farm_greenhouse";
  if (outside && !def.seasons.includes(world.season)) return "本季露天不适种";
  const step = trained(world,"farming_ranch","sprout") ? 1.25 : 1;
  let growth = bed.crop?.daysWatered ?? 0;
  for (let day = world.day + 1; day <= world.day + def.growDays + 1; day++) {
    const season = seasonForDay(day,world.townProfile?.initialSeason);
    if (outside && !def.seasons.includes(season)) return "来不及成熟，换季时会枯萎";
    growth += step;
    if (growth >= growthThreshold(world,def.growDays,bed,day))
      return `按每天浇水，预计${SEASON_LABEL[season]}${(day-1)%DAYS_PER_SEASON+1}日成熟`;
  }
  return "生长期未知";
}
