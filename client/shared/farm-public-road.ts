/** Shared by the authoritative map, 3D terrain and 2D snapshots. Existing coordinates stay fixed. */
export function isFarmPublicRoad(x: number, y: number): boolean {
  return (y === 38 && x >= 0 && x <= 49)
    || (x === 49 && y >= 10 && y <= 38)
    || (x === 0 && y >= 0 && y <= 38)
    || (y === 0 && x >= 0 && x <= 35)
    || (x === 25 && y === 39);
}
export const FARM_PUBLIC_ROAD = Array.from({length: 2000}, (_,i) => ({x:i % 50,y:Math.floor(i / 50)}))
  .filter(p => isFarmPublicRoad(p.x,p.y));
