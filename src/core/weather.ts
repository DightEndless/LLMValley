import type { Season, Weather } from "../types.ts";

const CLIMATE = {
  spring: { sunny: 0.50, dry: 0.70, lo: 13, hi: 19 },
  summer: { sunny: 0.60, dry: 0.75, lo: 24, hi: 31 },
  autumn: { sunny: 0.45, dry: 0.70, lo: 10, hi: 17 },
  winter: { sunny: 0.40, dry: 0.65, lo: -2, hi: 5 },
} satisfies Record<Season, { sunny: number; dry: number; lo: number; hi: number }>;

function dailyRandom(season: Season, day: number): () => number {
  let seed = day * 4 + Object.keys(CLIMATE).indexOf(season);
  return () => {
    // Mulberry32: mix consecutive day seeds before drawing from them.
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), seed | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 0x100000000;
  };
}

export function rollDailyWeather(season: Season, day: number, rng = dailyRandom(season, day)): Weather {
  const { sunny, dry, lo, hi } = CLIMATE[season];
  const roll = rng();
  // 开局前 3 天保护：第 1 天固定晴天，第 2–3 天仅晴/多云（不下雨/下雪）
  let type: Weather["type"];
  if (day <= 1) {
    type = "sunny";
  } else if (day <= 3) {
    type = roll < sunny / dry ? "sunny" : "cloudy";
  } else {
    type = roll < sunny ? "sunny" : roll < dry ? "cloudy" : season === "winter" ? "snow" : "rain";
  }
  return { type, temp: lo + Math.floor(rng() * (hi - lo + 1)) };
}
