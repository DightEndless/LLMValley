import { readFileSync } from "node:fs";
import { normalizeAppearance, validateAppearance } from "../character/appearance.ts";
import { festivalNpcSlotOverride } from "../core/calendar.ts";
import { weekdayForDay } from "../core/time.ts";
import { gridPosition, MAP_LANDING, withinWalkingSteps } from "../core/navigation.ts";
import { INTERIORS, interiorForBuilding, isSafeInteriorStation } from "./interiors.ts";
import { DAY_START, MINUTES_PER_DAY } from "../types.ts";
import type { MapId, NpcAwayState, NpcDefinition, NpcPlace, NpcScheduleSlot, NpcState, Position, World, Facing } from "../types.ts";
import { FARM_BUILDINGS, FARM_HOUSE_DOOR, FIELD_BOUNDS } from "./farm-map.ts";
import { LANDMARKS } from "./town-life.ts";
import { buildingDoorPoint, buildTownBlueprint, townPlaces } from "./town.ts";
import { RESOURCE_NODES, UPLANDS } from "./uplands.ts";
import { FISHING_SPOTS, WATERFRONTS } from "./waterfront.ts";

export const NPC_SCHEDULE_REVISION = 5;
export const NPC_ZONE_IDS = ["wash","counter","kitchen","dining","bed","rest","work","display","seating","hearth","yard","entrance","water","notice","fountain","forage","watch"] as const;
const places = new Map<string, Position>();
function register(map: MapId, id: string, point: { x: number; y: number }) {
  places.set(`${map}:${id}`, gridPosition({ map, x: point.x, y: point.y }));
}
for (const [map, entry] of Object.entries(MAP_LANDING)) register(entry.map, map, entry);
const town = buildTownBlueprint();
for (const building of town.buildings) register("town", building.id, buildingDoorPoint(building));
for (const shop of townPlaces()) register("town", shop.id, shop.door);
for (const landmark of LANDMARKS) register(landmark.position.map, landmark.id, landmark.position);
const fountain = town.props.find((prop) => prop.id === "plaza_fountain")!;
register("town", "plaza_fountain", { x: fountain.x, y: fountain.y + 1 });
for (const map of [...Object.values(WATERFRONTS), ...Object.values(UPLANDS)]) {
  for (const building of map.buildings) register(map.id, building.id, buildingDoorPoint(building));
}
for (const point of [...FISHING_SPOTS, ...RESOURCE_NODES]) register(point.map, point.id, point);
for (const building of FARM_BUILDINGS) {
  register("farm", building.id, { x: building.x + Math.floor(building.w / 2), y: Math.ceil(building.y + building.h) });
}
register("farm", "house", FARM_HOUSE_DOOR);
for (const [index, id] of ["north_field", "east_field", "south_field"].entries()) {
  const field = FIELD_BOUNDS[index]!;
  register("farm", id, { x: field.x + field.w / 2, y: field.y + field.h / 2 });
}

export const OUTDOOR_SPOTS: Readonly<Record<string, readonly { x: number; y: number }[]>> = {
  "town:shop_general:yard": [{x:15,y:21}],
  "town:plaza_notice_board": [
    { x: 34, y: 22 }, { x: 32, y: 22 }, { x: 36, y: 22 }, { x: 33, y: 24 },
    { x: 35, y: 24 }, { x: 31, y: 24 }, { x: 37, y: 24 }, { x: 34, y: 26 },
  ],
  "town:plaza_fountain": [
    { x: 25, y: 23 }, { x: 31, y: 23 }, { x: 26, y: 25 }, { x: 29, y: 25 },
    { x: 32, y: 25 }, { x: 23, y: 22 }, { x: 23, y: 25 }, { x: 35, y: 24 },
    { x: 37, y: 24 }, { x: 25, y: 19 }, { x: 31, y: 19 }, { x: 34, y: 26 },
    { x: 28, y: 27 }, { x: 24, y: 27 }, { x: 31, y: 27 }, { x: 36, y: 27 },
    { x: 22, y: 24 }, { x: 38, y: 26 },
  ],
  "beach:sea_pier": [
    { x: 32, y: 27 }, { x: 31, y: 25 }, { x: 34, y: 25 }, { x: 32, y: 23 }, { x: 34, y: 27 },
  ],
  "beach:tidal_rocks": [
    { x: 57, y: 15 }, { x: 56, y: 14 }, { x: 58, y: 14 }, { x: 58, y: 13 },
  ],
  "lake:lake_pier": [
    { x: 25, y: 18 }, { x: 27, y: 18 }, { x: 29, y: 17 }, { x: 31, y: 19 }, { x: 32, y: 18 },
  ],
  "lake:north_bank": [
    { x: 16, y: 5 }, { x: 18, y: 5 }, { x: 20, y: 5 }, { x: 22, y: 5 },
  ],
  ...Object.fromEntries(town.buildings.filter(b=>['house_west_2','shop_blacksmith','shop_carpenter','watermill','shop_flower'].includes(b.id)).flatMap(b=>{
    const door=buildingDoorPoint(b);
    const yard=b.id==='house_west_2'?{x:Math.round(b.x+b.w/2),y:Math.floor(b.y)-1}:door;
    return [[`town:${b.id}:yard`,[{x:yard.x-2,y:yard.y},{x:yard.x+2,y:yard.y},{x:yard.x,y:yard.y+1}]],
      [`town:${b.id}:entrance`,[{x:door.x-2,y:door.y},{x:door.x+2,y:door.y}]]];
  })),
  "forest:berry_thicket": [
    { x: 33, y: 14 }, { x: 31, y: 14 }, { x: 34, y: 16 }, { x: 32, y: 16 },
  ],
};

type Station = Position & {facing:Facing};
type PlaceIntent = NpcPlace & {activity?:string};
const stationsByNpc = new Map<string,Station>();
const indoorOwners = new Map<string,string>();
const outdoorOwners = new Map<string,string>();
const outdoorAssignments = new Map<string,Station>();
let stationsInitialized = false;

function allScheduleSlots(schedule: NpcDefinition["schedule"]): NpcScheduleSlot[] {
  return [schedule.default,schedule.rain,schedule.spring,schedule.summer,schedule.autumn,schedule.winter,schedule.dayOff].flatMap(s=>s ?? []);
}
const DOMESTIC_ZONES = new Set(["wash", "bed", "dining", "rest"]);
function innerHomeFor(roomId: string) {
  return Object.values(INTERIORS).find((r) => r.parentInterior === roomId && r.theme === "home");
}
function indoorForIntent(place:PlaceIntent) {
  const room=interiorForBuilding(place.place);
  if(place.zone==='yard'||place.zone==='entrance'||room?.parentMap!==place.map)return undefined;
  const homeRoom=innerHomeFor(room.id);
  if(homeRoom){
    const zone=place.zone ?? npcIntentZone(place);
    const keepDiningDownstairs = room.id === "in_shop_tavern" && zone === "dining";
    if(!keepDiningDownstairs && (DOMESTIC_ZONES.has(zone)||(zone==='kitchen'&&!room.semanticSpots.kitchen)))return homeRoom;
  }
  return room;
}
export function npcIntentZone(place:PlaceIntent):string {
  if(place.zone){if(!(NPC_ZONE_IDS as readonly string[]).includes(place.zone))throw new Error(`没有定义的 NPC 语义区：${place.zone}`);return place.zone;}
  const room=interiorForBuilding(place.place),a=place.activity ?? '';
  if(room?.parentMap===place.map){
    if(/洗漱|冲凉|沐浴|洗脸|刷牙/.test(a))return 'wash';
    if(/入睡|睡懒觉|赖床|昏睡/.test(a))return 'bed';
    if(/用餐|吃|午饭|晚饭/.test(a))return 'dining';
    if(/烘烤|揉面|烤炉|后厨|备菜/.test(a)&&room.semanticSpots.kitchen)return 'kitchen';
    if(/吧台|看店|算账/.test(a)&&room.semanticSpots.counter)return 'counter';
    if(/工作|铁砧|打铁|图纸|坐诊/.test(a)&&room.semanticSpots.work)return 'work';
    return Object.hasOwn(room.semanticSpots,'counter')?'counter':Object.hasOwn(room.semanticSpots,'work')?'work':'rest';
  }
  return /钓|抛竿/.test(a)?'water':'watch';
}
function allocateIndoor(place:PlaceIntent,npcId:string):Station {
  const room=indoorForIntent(place)!;const zone=npcIntentZone(place),key=`${room.id}:${npcId}:${zone}`;
  const assigned=stationsByNpc.get(key);if(assigned)return assigned;
  const pool=room.semanticSpots[zone];
  if(!pool)throw new Error(`${room.name}没有 ${zone} 语义区域：${npcId}`);
  const spot=pool.find(p=>isSafeInteriorStation(room,p)&&(!indoorOwners.has(`${room.id}:${p.x},${p.y}`)||indoorOwners.get(`${room.id}:${p.x},${p.y}`)===npcId));
  if(!spot)throw new Error(`${room.name}/${zone}没有 ${npcId} 的安全空位：${pool.map(p=>`${p.x},${p.y}=${indoorOwners.get(`${room.id}:${p.x},${p.y}`)}`).join(";")}`);
  const result={map:room.id,x:spot.x,y:spot.y,facing:spot.facing};
  indoorOwners.set(`${room.id}:${spot.x},${spot.y}`,npcId);stationsByNpc.set(key,result);return result;
}
function assignStations(roster:NpcDefinition[]):void {
  for(const room of Object.values(INTERIORS)){
    const regulars=roster.filter(n=>[n.home,n.workplace].some(p=>{const b=interiorForBuilding(p.place);return b===room||(room.parentInterior&&b?.id===room.parentInterior);}));
    const occupants=[...regulars,...roster.filter(n=>!regulars.includes(n))];
    for(const n of occupants)for(const p of allScheduleSlots(n.schedule))
      if(indoorForIntent(p)===room&&p.zone==='wash')allocateIndoor(p,n.id);
    for(const n of occupants){
      const intents=[n.workplace,n.home,...allScheduleSlots(n.schedule)];
      for(const p of intents)if(indoorForIntent(p)===room)allocateIndoor(p,n.id);
    }
  }
}
function isBlockedOutdoorProp(p: Position): boolean {
  // 喷泉 3D 水池本体覆盖中心 (28,21) 周围 3×3 格，禁止 NPC 站进池水里
  if (p.map === "town" && Math.abs(p.x - fountain.x) <= 1 && Math.abs(p.y - fountain.y) <= 1) {
    return true;
  }
  return false;
}

const outdoorCandidateCache = new Map<string,Position[]>();
function outdoorCandidates(place:PlaceIntent):Position[]{
  const profileKey=`${place.map}:${place.place}${place.zone==='yard'||place.zone==='entrance'?`:${place.zone}`:''}`;
  const cacheKey=profileKey;
  const cached=outdoorCandidateCache.get(cacheKey);if(cached)return cached;
  const room=interiorForBuilding(place.place);
  const anchor=room?.parentMap===place.map?room.outsideDoor:places.get(`${place.map}:${place.place}`);
  if(!anchor)throw new Error(`未知 NPC 室外地标：${place.map}:${place.place}`);
  const coords=[...(OUTDOOR_SPOTS[profileKey] ?? OUTDOOR_SPOTS[`${place.map}:${place.place}`] ?? [])];
  for(let radius=0;radius<=8;radius++)for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
    if(Math.max(Math.abs(dx),Math.abs(dy))!==radius)continue;
    const p=gridPosition({map:place.map,x:anchor.x+dx,y:anchor.y+dy});
    if(room&&Math.abs(p.x-anchor.x)+Math.abs(p.y-anchor.y)<2)continue;
    if(withinWalkingSteps(p,p,0)&&withinWalkingSteps(anchor,p,20))coords.push(p);
  }
  const result=[...new Map(coords.map(p=>[`${p.x},${p.y}`,{map:place.map,x:p.x,y:p.y}])).values()]
    .filter(p=>withinWalkingSteps(p,p,0)&&!isBlockedOutdoorProp(p));
  outdoorCandidateCache.set(cacheKey,result);return result;
}
function outdoorFacing(place:PlaceIntent,point:Position):Facing {
  if (place.place==="shop_general" && place.zone==="yard") return "up";
  let target=places.get(`${place.map}:${place.place}`);
  if(place.zone==='water'||/钓|抛竿/.test(place.activity ?? '')){
    const map=Object.values(WATERFRONTS).find(m=>m.id===place.map);
    const waters=map?.tiles.filter(t=>t.kind==='water').toSorted((a,b)=>Math.hypot(a.x-point.x,a.y-point.y)-Math.hypot(b.x-point.x,b.y-point.y));
    if(!waters?.length)throw new Error(`垂钓站位缺少水面：${place.map}:${place.place}`);
    target={map:place.map,...waters[0]!};
  }
  const room=interiorForBuilding(place.place);if(room?.parentMap===place.map)target=room.outsideDoor;
  if(!target)throw new Error(`室外站位缺少朝向目标：${place.map}:${place.place}`);
  const dx=target.x-point.x,dy=target.y-point.y;
  return Math.abs(dx)>Math.abs(dy)?(dx>0?'right':'left'):(dy>=0?'down':'up');
}
function hasNearbyOutdoorOwner(p: Position, npcId: string, minDist: number): boolean {
  for (const [coordKey, ownerId] of outdoorOwners) {
    if (ownerId === npcId) continue;
    const colon = coordKey.indexOf(":");
    if (coordKey.slice(0, colon) !== p.map) continue;
    const [ox, oy] = coordKey.slice(colon + 1).split(",").map(Number);
    if (Math.max(Math.abs((ox ?? 0) - p.x), Math.abs((oy ?? 0) - p.y)) < minDist) return true;
  }
  return false;
}

function allocateOutdoor(place:PlaceIntent,npcId:string):Station {
  const key=`${place.map}:${place.place}:${npcId}:${npcIntentZone(place)}`;
  const existing=outdoorAssignments.get(key);if(existing)return existing;
  const candidates=outdoorCandidates(place);
  const free=(p:Position)=>!outdoorOwners.has(`${p.map}:${p.x},${p.y}`)||outdoorOwners.get(`${p.map}:${p.x},${p.y}`)===npcId;
  // 优先挑与其他 NPC 室外站位切比雪夫距离 ≥ 2 格的空位，避免肩并肩穿模与气泡叠字
  const spot=candidates.find(p=>free(p)&&!hasNearbyOutdoorOwner(p,npcId,2))
    ?? candidates.find(free);
  if(!spot)throw new Error(`${place.map}:${place.place}没有 ${npcId} 的安全室外站位`);
  const result={...spot,facing:outdoorFacing(place,spot)};
  outdoorOwners.set(`${spot.map}:${spot.x},${spot.y}`,npcId);outdoorAssignments.set(key,result);return result;
}
function initializeStations():void {
  if(stationsInitialized)return;
  assignStations(loadNpcRoster());stationsInitialized=true;
}
export function resolveNpcStation(place:PlaceIntent,npcId?:string):Station {
  const indoor=indoorForIntent(place);
  if(npcId){initializeStations();return {...(indoor?allocateIndoor(place,npcId):allocateOutdoor(place,npcId))};}
  if(indoor){
    const zone=npcIntentZone(place),spot=indoor.semanticSpots[zone]?.[0];
    if(!spot)throw new Error(`${indoor.name}没有可达的 ${zone} 站位`);
    return {map:indoor.id,x:spot.x,y:spot.y,facing:spot.facing};
  }
  const point=outdoorCandidates(place)[0];
  if(!point)throw new Error(`不可步行的 NPC 地点：${place.map}:${place.place}`);
  return {...point,facing:outdoorFacing(place,point)};
}
export function resolveNpcPlace(place:PlaceIntent,npcId?:string):Position {
  const {map,x,y}=resolveNpcStation(place,npcId);return {map,x,y};
}

const ages = ["child", "youth", "adult", "middle", "elder"] as const;
const tiers = ["stranger", "known", "familiar", "friend", "close"] as const;
const tastes = ["loved", "liked", "disliked"] as const;
const specials = ["first_visit", "absent_5_days", "visit_count_10", "visit_count_30", "player_broke", "board_completed"] as const;

type RecordValue = Record<string, unknown>;
function invalid(path: string): never {
  throw new Error(`data/npcs/roster.json：${path} 无效`);
}
function object(value: unknown, path: string): RecordValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid(path);
  return value as RecordValue;
}
function array<T>(value: unknown, path: string, read: (entry: unknown, path: string) => T): T[] {
  if (!Array.isArray(value)) return invalid(path);
  return value.map((entry, index) => read(entry, `${path}[${index}]`));
}
function label(value: unknown, path: string): string {
  if (typeof value !== "string" || !value.trim()) return invalid(path);
  return value.trim();
}
function labels(value: unknown, path: string): string[] {
  return array(value, path, label);
}
function choice<const T extends string>(value: unknown, choices: readonly T[], path: string): T {
  if (typeof value !== "string" || !choices.includes(value as T)) return invalid(path);
  return value as T;
}
function integer(value: unknown, min: number, max: number, path: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) return invalid(path);
  return value;
}
function pools<const T extends string>(raw: unknown, keys: readonly T[], path: string): Record<T, string[]> {
  const data = object(raw, path);
  return Object.fromEntries(keys.map((key) => [key, labels(data[key], `${path}.${key}`)])) as Record<T, string[]>;
}
function place(value: unknown, path: string): NpcPlace {
  const data = object(value, path);
  const map = choice(data.map, ["farm", "town", "beach", "lake", "forest", "mountain"], `${path}.map`);
  const destination: NpcPlace = { map, place: label(data.place, `${path}.place`), ...(data.zone===undefined?{}:{zone:choice(data.zone,NPC_ZONE_IDS, `${path}.zone`)}) };
  try { resolveNpcPlace(destination); }
  catch { invalid(`${path} (${map}:${destination.place})`); }
  return destination;
}
function slots(value: unknown, path: string): NpcScheduleSlot[] {
  const entries = array(value, path, (entry, at) => {
    const data = object(entry, at);
    const from = integer(data.from, DAY_START, MINUTES_PER_DAY - 1, `${at}.from`);
    return { ...place(data, at), from, to: integer(data.to, from + 1, MINUTES_PER_DAY, `${at}.to`),
      activity: label(data.activity, `${at}.activity`) };
  }).sort((a, b) => a.from - b.from);
  if (entries.some((slot, index) => index > 0 && slot.from < entries[index - 1]!.to)) invalid(`${path}（时段重叠）`);
  return entries;
}

const outfits = {
  child: { height: 1.42, top: "tshirt", bottom: "shorts", colors: ["#dc8851", "#6a9eb7"] },
  youth: { height: 1.72, top: "tshirt", bottom: "pants", colors: ["#719784", "#b77d99", "#647ea8"] },
  adult: { height: 1.87, top: "plaid_shirt", bottom: "pants", colors: ["#985e51", "#5b8293"] },
  middle: { height: 1.81, top: "plaid_shirt", bottom: "cargo_pants", colors: ["#88724a", "#786481"] },
  elder: { height: 1.76, top: "plaid_shirt", bottom: "pants", colors: ["#58697d"] },
} satisfies Record<NpcDefinition["ageGroup"], { height: number; top: string; bottom: string; colors: string[] }>;

function appearance(raw: unknown, id: string, age: NpcDefinition["ageGroup"], gender: NpcDefinition["gender"], path: string) {
  const data = raw === undefined ? {} : object(raw, path);
  const { preset, outfit, ...fields } = data;
  if (preset !== undefined && typeof preset !== "string") object(preset, `${path}.preset`);
  if (fields.exclusiveTags !== undefined) fields.exclusiveTags = labels(fields.exclusiveTags, `${path}.exclusiveTags`);
  const overrides = typeof preset === "object" && preset !== null ? object(preset, `${path}.preset`) : {};
  const style = outfits[age];
  const seed = [...id].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 0);
  const result = {
    gender, worldHeight: style.height + (age === "child" ? 0 : ((seed % 5) - 2) / 100),
    ...(typeof preset === "string" && preset.trim() && !preset.startsWith("【待定") ? { preset } : {}),
    ...overrides, ...fields,
    outfit: {
      innerwear: gender === "male" ? "male_trunks" : "female_set",
      hairColor: age === "elder" ? "#a7a19a" : ["#463936", "#624739", "#382d31"][seed % 3],
      top: style.top, bottom: style.bottom, shoes: "boots",
      topColor: style.colors[seed % style.colors.length], bottomColor: "#49566b",
      ...(overrides.outfit === undefined ? {} : object(overrides.outfit, `${path}.preset.outfit`)),
      ...(outfit === undefined ? {} : object(outfit, `${path}.outfit`)),
    },
  };
  const validation = validateAppearance(result);
  if (!validation.ok) invalid(`${path}.${validation.issues[0]!.path}`);
  return normalizeAppearance(result);
}

export function loadNpcRoster(raw: unknown = JSON.parse(readFileSync(new URL("../../data/npcs/roster.json", import.meta.url), "utf8"))): NpcDefinition[] {
  const roster = array(raw, "roster", (entry, path): NpcDefinition => {
    const n = object(entry, path);
    const id = label(n.id, `${path}.id`);
    const ageGroup = choice(n.ageGroup, ages, `${id}.ageGroup`);
    const gender = choice(n.gender, ["male", "female"], `${id}.gender`);
    const birthday = object(n.birthday, `${id}.birthday`);
    const persona = object(n.personaCard, `${id}.personaCard`);
    const schedule = object(n.schedule, `${id}.schedule`);
    const defaults = slots(schedule.default, `${id}.schedule.default`);
    if (!defaults.length) invalid(`${id}.schedule.default`);
    const d = object(n.dialogue, `${id}.dialogue`);
    let alternateAppearances: NpcDefinition["alternateAppearances"];
    if (n.alternateAppearances !== undefined) {
      const altRaw = object(n.alternateAppearances, `${id}.alternateAppearances`);
      const parsed: NonNullable<NpcDefinition["alternateAppearances"]> = {};
      for (const [key, val] of Object.entries(altRaw)) {
        const entry = object(val, `${id}.alternateAppearances.${key}`);
        parsed[key] = {
          ...(typeof entry.label === "string" && entry.label.trim() ? { label: entry.label.trim() } : {}),
          ...(typeof entry.visualDescription === "string" && entry.visualDescription.trim()
            ? { visualDescription: entry.visualDescription.trim() }
            : {}),
          appearance: appearance(entry.appearance, id, ageGroup, gender, `${id}.alternateAppearances.${key}.appearance`),
        };
      }
      if (Object.keys(parsed).length > 0) alternateAppearances = parsed;
    }
    const dossierStages = Array.isArray(n.dossierStages)
      ? n.dossierStages
          .filter((s): s is RecordValue => Boolean(s && typeof s === "object"))
          .map((s) => ({
            minAffinity: typeof s.minAffinity === "number" ? s.minAffinity : 0,
            title: String(s.title ?? "").trim(),
            body: String(s.body ?? "").trim(),
          }))
          .filter((s) => s.title && s.body)
      : undefined;
    const tutorialHints = Array.isArray(n.tutorialHints)
      ? n.tutorialHints
          .filter((h): h is RecordValue => Boolean(h && typeof h === "object"))
          .map((h) => ({
            id: String(h.id ?? "").trim(),
            condition: String(h.condition ?? "").trim(),
            line: String(h.line ?? "").trim(),
            systemHint: String(h.systemHint ?? "").trim(),
          }))
          .filter((h) => h.id && h.line)
      : undefined;
    return {
      id, name: label(n.name, `${id}.name`), role: label(n.role, `${id}.role`), ageGroup, gender,
      birthday: { season: choice(birthday.season, ["spring", "summer", "autumn", "winter"], `${id}.birthday.season`),
        day: integer(birthday.day, 1, 28, `${id}.birthday.day`) },
      home: place(n.home, `${id}.home`), workplace: place(n.workplace, `${id}.workplace`),
      relations: array(n.relations, `${id}.relations`, (entry, at) => {
        const r = object(entry, at);
        return { targetId: label(r.targetId, `${at}.targetId`), label: label(r.label, `${at}.label`) };
      }),
      personaCard: { summary: label(persona.summary, `${id}.personaCard.summary`),
        speechStyle: label(persona.speechStyle, `${id}.personaCard.speechStyle`), avoids: labels(persona.avoids, `${id}.personaCard.avoids`) },
      secrets: array(n.secrets, `${id}.secrets`, (entry, at) => {
        const s = object(entry, at);
        return { id: label(s.id, `${at}.id`), unlockLevel: choice(s.unlockLevel, ["friend", "close"], `${at}.unlockLevel`),
          summary: label(s.summary, `${at}.summary`), lines: labels(s.lines, `${at}.lines`) };
      }),
      giftTastes: pools(n.giftTastes, tastes, `${id}.giftTastes`),
      schedule: {
        default: defaults,
        ...(schedule.rain === undefined ? {} : { rain: slots(schedule.rain, `${id}.schedule.rain`) }),
        ...(schedule.spring === undefined ? {} : { spring: slots(schedule.spring, `${id}.schedule.spring`) }),
        ...(schedule.summer === undefined ? {} : { summer: slots(schedule.summer, `${id}.schedule.summer`) }),
        ...(schedule.autumn === undefined ? {} : { autumn: slots(schedule.autumn, `${id}.schedule.autumn`) }),
        ...(schedule.winter === undefined ? {} : { winter: slots(schedule.winter, `${id}.schedule.winter`) }),
        ...(schedule.dayOff === undefined ? {} : { dayOff: slots(schedule.dayOff, `${id}.schedule.dayOff`) }),
        ...(typeof schedule.dayOffWeekday === "number" ? { dayOffWeekday: schedule.dayOffWeekday } : {}),
      },
      ...(typeof n.visualDescription === "string" && n.visualDescription.trim()
        ? { visualDescription: n.visualDescription.trim() }
        : {}),
      ...(dossierStages?.length ? { dossierStages } : {}),
      ...(tutorialHints?.length ? { tutorialHints } : {}),
      appearance: appearance(n.appearance, id, ageGroup, gender, `${id}.appearance`),
      ...(alternateAppearances ? { alternateAppearances } : {}),
      dialogue: {
        greeting: pools(d.greeting, tiers, `${id}.dialogue.greeting`),
        giftReaction: pools(d.giftReaction, [...tastes, "neutral", "birthday"], `${id}.dialogue.giftReaction`),
        context: Object.fromEntries(Object.entries(object(d.context, `${id}.dialogue.context`))
          .map(([key, value]) => [key, labels(value, `${id}.dialogue.context.${key}`)])),
        smalltalk: labels(d.smalltalk, `${id}.dialogue.smalltalk`),
        special: array(d.special, `${id}.dialogue.special`, (entry, at) => {
          const s = object(entry, at);
          return { condition: choice(s.condition, specials, `${at}.condition`), line: label(s.line, `${at}.line`) };
        }),
      },
    };
  });
  const ids = new Set(roster.map((n) => n.id));
  if (ids.size !== roster.length) invalid("NPC id 重复");
  for (const n of roster) {
    if (n.relations.some((r) => !ids.has(r.targetId))) invalid(`${n.id}.relations.targetId`);
    if (new Set(n.secrets.map((s) => s.id)).size !== n.secrets.length) invalid(`${n.id}.secrets.id 重复`);
  }
  return roster;
}

const FINN_AQUACULTURE_SLOTS: readonly NpcScheduleSlot[] = [
  { from: 360, to: 450, map: "beach", place: "beach_hut", activity: "清晨备饵出海" },
  { from: 450, to: 690, map: "beach", place: "sea_pier", activity: "巡查海产浮排网箱" },
  { from: 690, to: 810, map: "town", place: "plaza_fountain", activity: "广场午休聊鱼情" },
  { from: 810, to: 1020, map: "lake", place: "north_bank", activity: "检查湖区淡水网箱" },
  { from: 1020, to: 1320, map: "beach", place: "beach_hut", activity: "整理养殖账本与休息" },
];

export function npcSlots(
  npc: NpcDefinition,
  weather: World["weather"]["type"],
  finnAquacultureActive = false,
  season?: World["season"],
  day?: number,
): NpcScheduleSlot[] {
  if (finnAquacultureActive && npc.id === "npc_15") {
    return [...FINN_AQUACULTURE_SLOTS];
  }
  if ((weather === "rain" || weather === "storm") && npc.schedule.rain?.length) {
    return npc.schedule.rain;
  }
  if (day !== undefined && npc.schedule.dayOff?.length && npc.schedule.dayOffWeekday && weekdayForDay(day) === npc.schedule.dayOffWeekday) {
    return npc.schedule.dayOff;
  }
  if (season && npc.schedule[season]?.length) {
    return npc.schedule[season]!;
  }
  return npc.schedule.default;
}

/** 将常驻晴雨/四季/公休日程与当日节日/周末集市覆盖时段合并，裁剪重叠边界避免时段冲突 */
export function npcSlotsForDay(
  npc: NpcDefinition,
  weather: World["weather"]["type"],
  day?: number,
  finnAquacultureActive = false,
  season?: World["season"],
  initialSeason: World["season"] = "spring",
): NpcScheduleSlot[] {
  const base = npcSlots(npc, weather, finnAquacultureActive, season, day);
  if (day === undefined) return base;
  const override = festivalNpcSlotOverride(npc.id, day, initialSeason);
  if (!override) return base;
  const merged: NpcScheduleSlot[] = [];
  for (const slot of base) {
    if (slot.to <= override.from || slot.from >= override.to) {
      merged.push(slot);
      continue;
    }
    if (slot.from < override.from) {
      merged.push({ ...slot, to: override.from });
    }
    if (slot.to > override.to) {
      merged.push({ ...slot, from: override.to });
    }
  }
  merged.push(override);
  return merged.sort((a, b) => a.from - b.from);
}

export function npcAwayForDay(npcId: string, day: number): NpcAwayState | undefined {
  // 海克每 9 天为一个周期：第 1-3 天回港在镇，第 4-9 天出海远航离镇
  if (npcId === "npc_09") {
    const phase = (day - 1) % 9;
    if (phase >= 3) {
      return { reason: "出海远航", returnDay: day + (9 - phase) };
    }
  }
  return undefined;
}

export function awayActivity(away: NpcAwayState, day: number): string {
  const days = Math.max(1, away.returnDay - day);
  return `${away.reason}（预计 ${days} 天后归港）`;
}

export function makeNpcs(
  time: number,
  weather: World["weather"]["type"],
  day = Math.floor(time / MINUTES_PER_DAY) + 1,
  season?: World["season"],
  initialSeason: World["season"] = "spring",
): World["npcs"] {
  const minute = time % MINUTES_PER_DAY;
  const roster = loadNpcRoster();
  initializeStations();
  return new Map(roster.map((n): [string, NpcState] => {
    const away = npcAwayForDay(n.id, day);
    const slot = npcSlotsForDay(n, weather, day, false, season, initialSeason).findLast((s) => s.from <= minute);
    const station=resolveNpcStation(away ? n.home : (slot ?? n.home), n.id);
    return [n.id, {
      ...n,
      position: {map:station.map,x:station.x,y:station.y},
      facing: station.facing,
      activity: away ? awayActivity(away, day) : (slot?.activity ?? "在家休息"),
      ...(away ? { away } : {}),
      friendship: {},
      memoryCounters: {},
      recentLines: [],
    }];
  }));
}
