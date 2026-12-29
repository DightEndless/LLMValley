import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import type { GameWorld } from "../core/world.ts";
import { SEASON_LABEL, WEATHER_LABEL } from "../core/day-prefix.ts";
import { MAP_LABEL, MAP_LINKS } from "../core/navigation.ts";
import { npcPose } from "../core/npcs.ts";
import { formatClock } from "../core/time.ts";
import { FARM_BUILDINGS, FARM_H, FARM_POND, FARM_W, TREES, FARM_PUBLIC_ROAD } from "../data/farm-map.ts";
import { INTERIORS, interiorWalls, isInteriorMap, type InteriorBlueprint, type InteriorFurnitureType } from "../data/interiors.ts";
import { cropById } from "../data/game-data.ts";
import { buildTownBlueprint } from "../data/town.ts";
import { UPLANDS } from "../data/uplands.ts";
import { WATERFRONTS } from "../data/waterfront.ts";
import type { Bot, Plot, Position, Season } from "../types.ts";
import { describeAppearance, extractVisualAppearance, readActorPortraitPng } from "../character/wardrobe-catalog.ts";
import { renderPose } from "./action-timeline.ts";

import { userData as ROOT_DIR } from "../user-data.ts";
export const SCENE_SNAPSHOT_DIR = join(ROOT_DIR, "assets", "scene-snapshots");

type Point = { x: number; y: number };
type Rect = Point & { w: number; h: number };
type Feature = Point & { id: string; name: string; kind: "building" | "landmark" | "fish" | "resource" | "used" };

// Navigation and snapshots share the same geometry.
const maps = {
  farm: { width: FARM_W, height: FARM_H, defaultGround: "grass", tiles: FARM_PUBLIC_ROAD.map(p => ({...p, kind: "road_dirt"})), buildings: FARM_BUILDINGS, props: [] },
  town: buildTownBlueprint(),
  ...WATERFRONTS,
  ...UPLANDS,
};
const buildings: Record<string, string> = {
  house: "农舍", shipping_bin: "出货箱", cottage_north: "北侧小屋", cottage_west: "西侧小屋",
  house_west_1: "西北民居", house_west_2: "西南民居", house_east_1: "东北民居", house_east_2: "东坡民居",
  lighthouse: "灯塔", lake_boathouse: "湖边废屋（不可进入）", fish_hut: "渔夫小屋", forest_cabin: "森林木屋", mine_entrance: "矿洞入口",
};
const ground: Record<string, string> = {
  grass: "#b8ce99", forest_floor: "#a5c296", plaza: "#ead8b7", cobble: "#c7c1ae",
  brick: "#d4aa8e", wood_deck: "#c09464", water: "#71afc3", terrace: "#b6b0a4",
  road_stone: "#d8ccaf", road_dirt: "#c7ad7f", road_cobble: "#d7c9b1", stairs_stone: "#9e978a",
  bridge_wood: "#ac7547", bridge_stone: "#a8977e", sand: "#e8d29d", path: "#cfa96d",
  boardwalk: "#c09464", rock_floor: "#cbcbc0", shallow_water: "#8bbdcc", cliff_ledge: "#898d88",
};
const roof: Record<string, string> = {
  red: "#a85e49", blue: "#537d90", green: "#608462", ochre: "#ac794c", slate: "#626779",
};
const crops = {
  untilled: { name: "未耕", color: "#c6ac7a" },
  tilled: { name: "已耕", color: "#956b4f" },
  watered: { name: "已浇", color: "#634b54" },
  growing: { name: "生长", color: "#578745" },
  ready: { name: "成熟", color: "#e8b34d" },
};
const plotState = (p: Plot) => p.crop ? p.crop.stage >= 4 ? "ready" : "growing"
  : p.wateredToday ? "watered" : p.tilled ? "tilled" : "untilled";
const personColors = { npc: "#973f5b", bot: "#27548a", viewer: "#254e56" };
const featureColors = { building: "#774830", landmark: "#555b43", fish: "#155b78", resource: "#465e25", used: "#666a71" };
const floors = { wood: "#d9af82", stone: "#c3bfb1", tile: "#e2dfcc", planks: "#c99b70" };
const fixtures: Record<InteriorFurnitureType, [string, string]> = {
  counter: ["柜台", "#9d5e38"], table: ["餐桌", "#a37049"], chair: ["座椅", "#a66349"],
  bed: ["床铺", "#a97470"], bookshelf: ["书架", "#926043"], stove: ["炉灶", "#625950"],
  anvil: ["铁砧", "#51616b"], workbench: ["工作台", "#aa7954"], planter: ["花槽", "#5f8459"],
  clinic_bed: ["诊疗床", "#779890"], crate: ["木箱", "#b58759"], rug: ["地毯", "#ae6558"],
  tv_wall: ["电视", "#356975"], fireplace: ["壁炉", "#7f5a55"], desk: ["书桌", "#886350"], barrel: ["木桶", "#8a603e"],
  partition: ["隔断墙", "#7b5e46"],
  washstand: ["盥洗台", "#91bfc2"], tea_stove: ["茶水炉", "#dbcba5"],
  toilet: ["马桶", "#e4ecec"], shower: ["淋浴间", "#9ad0d6"],
  wardrobe: ["衣柜", "#7d5333"], sofa: ["沙发", "#a86452"], potted_plant: ["盆栽", "#5b9e56"],
};
const layouts: Record<keyof typeof maps, string> = {
  farm: "农舍在北侧，出货箱在农舍东旁，东南是池塘，其余空地分布着待清理的荒地树石与已开垦农田",
  town: "北边是市政高地，中部是喷泉广场，西边是商业街；东岸工坊与西岸由两座石桥连通",
  beach: "北边是沙岸和小路，南边是海，中部栈道通向海钓码头",
  lake: "湖面偏西，东岸小径通往北岸与林荫栈桥",
  forest: "溪流南北纵贯林地，两座木桥连通东西小径",
  mountain: "山脊横在中北部，石径从南边入口通往洞口和露天矿点",
};
const fontStack = "Microsoft YaHei, PingFang SC, Noto Sans CJK SC, sans-serif";

// Escape all dynamic SVG text/attributes, including user-supplied resident names.
const xml = (s: string) => s.replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
const rect = ({ x, y, w, h }: Rect, style: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${style}/>`;
const circle = ({ x, y }: Point, r: number, style: string) => `<circle cx="${x}" cy="${y}" r="${r}" ${style}/>`;
const text = ({ x, y }: Point, value: string, style = "") =>
  `<text x="${x}" y="${y}" ${style}>${xml(value)}</text>`;
const center = ({ x, y, w, h }: Rect) => ({ x: x + w / 2, y: y + h / 2 });

function scene(world: GameWorld, bot: Bot, overridePose?: Position) {
  const pose = overridePose ?? renderPose(world, bot);
  const mapId = pose.map;
  const interior = isInteriorMap(mapId) ? INTERIORS[mapId] : undefined;
  const blueprint = mapId in maps ? maps[mapId as keyof typeof maps] : undefined;
  const people = [
    ...[...world.npcs.values()].map((npc) => ({
      ...npcPose(npc, world.time),
      id: npc.id,
      name: npc.name,
      kind: "npc" as const,
      appearance: npc.appearance,
    })),
    ...[...world.bots.values()].filter((other) => other.id !== bot.id)
      .map((other) => ({
        ...renderPose(world, other),
        id: other.id,
        name: other.name,
        kind: "bot" as const,
        appearance: other.appearance,
      })),
  ].filter((person) => person.map === mapId);
  const features: Feature[] = [];
  const namedBuildings = (blueprint?.buildings ?? []).map((b) => ({
    ...b, name: ("name" in b && typeof b.name === "string" && b.name) || buildings[b.id] || buildings[b.type] || b.id,
    color: "roof" in b && typeof b.roof === "string" ? roof[b.roof]! : roof[b.type === "forest_cabin" ? "green" : "ochre"]!,
  }));
  for (const b of namedBuildings) features.push({ ...center(b), id: b.id, name: b.name, kind: "building" });
  if (mapId === "farm") features.push({ ...center(FARM_POND), id: "farm_pond", name: "池塘", kind: "landmark" });
  if (mapId === "town") {
    for (const p of maps.town.props) {
      if (p.type === "fountain" || p.type === "notice_board") features.push({
        ...p, id: p.id!, name: p.type === "fountain" ? "广场喷泉" : "公告栏", kind: "landmark",
      });
    }
  }
  if (blueprint && "fishingSpots" in blueprint) {
    features.push(...blueprint.fishingSpots.map((spot) => ({ ...spot, kind: "fish" as const })));
  }
  if (blueprint && "resourceNodes" in blueprint) {
    for (const node of blueprint.resourceNodes) features.push({
      ...node, kind: world.usedResourceNodes.has(node.id) ? "used" : "resource",
    });
  }
  return { mapId, blueprint, interior, position: pose, people, features, namedBuildings };
}

export function describeSceneOverview(world: GameWorld, bot: Bot, overridePose?: Position): string {
  const { mapId, position, people, features, interior } = scene(world, bot, overridePose);
  const distance = (p: Point) => Math.abs(position.x - p.x) + Math.abs(position.y - p.y);
  const byDistance = (a: Point, b: Point) => distance(a) - distance(b);
  const location = (p: Point) => `(${Math.round(p.x)},${Math.round(p.y)})`;
  const closest = features.toSorted(byDistance).slice(0, 6).map((f) =>
    `${f.name}${f.kind === "used" ? "（已采）" : f.kind === "resource" ? "（可采）" : ""}${location(f)}`);
  const residents = people.toSorted(byDistance).map((p) => `${p.name}${location(p)}`);
  const parts = [`你在${MAP_LABEL[mapId]}${location(position)}`];
  if (interior) {
    const furnishings = [...new Set(interior.furniture.map((f) => fixtures[f.type][0]))];
    const inner = interior.innerDoors?.length
      ? `；北侧连通门通往${interior.innerDoors.map((d) => MAP_LABEL[d.targetMap]).join("、")}`
      : "";
    parts.push(`室内有${furnishings.join("、")}；南侧出口${location(interior.door)}通往${MAP_LABEL[interior.outsideDoor.map]}${inner}`);
  }
  if (mapId in layouts) parts.push(layouts[mapId as keyof typeof maps]);
  if (closest.length) parts.push(`附近地标：${closest.join("、")}`);
  if (mapId === "farm") {
    const planted = world.farm.plots.filter((p) => p.crop);
    const ready = planted.filter((p) => plotState(p) === "ready");
    const names = [...new Set(planted.flatMap(({ crop }) => crop ? [cropById(crop.id)?.name ?? crop.id] : []))];
    parts.push(`农田：${world.farm.plots.length} 格，${planted.length} 格有作物${names.length ? `（${names.join("、")}）` : ""}，${ready.length} 格成熟，${world.farm.plots.filter((p) => p.wateredToday).length} 格今日已浇`);
  }
  parts.push(`同图居民：${residents.join("、") || "无其他人"}`);
  parts.push(`当前穿搭：${describeAppearance(bot.appearance)}`);
  return parts.join("；") + "。";
}

type Label = { at: Point; value: string; color: string; leader?: boolean };
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w + 2 && b.x < a.x + a.w + 2 &&
  a.y < b.y + b.h + 2 && b.y < a.y + a.h + 2;

function renderLabels(labels: Label[], bounds: Rect, occupied: Rect[]): string {
  return labels.map(({ at, value, color, leader }) => {
    const h = 16;
    // CJK full-width glyphs and Latin half-width glyphs; keep room for the pill edges.
    const w = [...value].reduce((width, ch) => width + (/^[\x00-\x7F]$/.test(ch) ? 7 : 12), 10);
    const clampBox = (dx: number, dy: number): Rect => ({
      x: Math.max(bounds.x, Math.min(bounds.x + bounds.w - w, at.x + dx)),
      y: Math.max(bounds.y, Math.min(bounds.y + bounds.h - h, at.y + dy)), w, h,
    });
    const offsets = [[8, -8], [-w - 8, -8], [-w / 2, -25], [-w / 2, 9]];
    for (const step of [17, 34, 51, 68]) offsets.push([8, -8 - step], [-w - 8, -8 + step], [8, -8 + step], [-w - 8, -8 - step]);
    const options = offsets.map(([dx, dy]) => clampBox(dx!, dy!));
    const box = options.find((p) => !occupied.some((q) => overlaps(p, q))) ?? options[0]!;
    occupied.push(box);
    const link = leader ? `<path d="M ${at.x} ${at.y} L ${Math.max(box.x, Math.min(box.x + w, at.x))} ${box.y + h / 2}" stroke="${color}" stroke-opacity=".74"/>` : "";
    return link + rect(box, `rx="4" fill="#fffaf0" stroke="${color}" stroke-opacity=".55"`) +
      text({ x: box.x + 5, y: box.y + 12 }, value, `font-size="11" fill="${color}"`);
  }).join("");
}

const viewport = { x: 20, y: 72, w: 728, h: 448 };
const rowText = 'font-size="11" fill="#e8ebdc"';

function renderRoom(room: InteriorBlueprint): string {
  const { width, height, door, floor, wallColor, furniture } = room;
  const wood = floor === "wood" || floor === "planks";
  const walls = interiorWalls(room).map((wall) => rect(wall,
    `fill="${wallColor}" stroke="#614c39" stroke-opacity=".55" stroke-width=".08"`)).join("");
  const fittings = furniture.toSorted((a, b) => Number(a.blocking !== false) - Number(b.blocking !== false))
    .map(({ id, type, x, y, w, h, blocking }) => {
      const bounds = { x: x + .08, y: y + .08, w: w - .16, h: h - .16 };
      const [name, paint] = fixtures[type];
      const base = rect(bounds, `rx=".14" fill="${paint}" stroke="#4b3429" stroke-width=".07"`);
      const detail = type === "bed" || type === "clinic_bed"
        ? rect({ x: x + .19, y: y + .18, w: w - .38, h: .39 }, 'rx=".09" fill="#f7e8d6"') +
          `<path d="M ${x + .14} ${y + .7} h ${w - .28}" stroke="#fff1d8" stroke-opacity=".65" stroke-width=".07"/>`
        : type === "barrel"
        ? `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2 - .23}" ry="${h / 2 - .23}" fill="#aa7b4e" stroke="#eed2a3" stroke-width=".08"/>`
        : type === "fireplace"
        ? rect({ x: x + w / 4, y: y + .22, w: w / 2, h: h - .44 }, 'rx=".08" fill="#4e342d"') +
          `<path d="M ${x + w / 2 - .27} ${y + h - .33} q .12 -.10 .23 -.33 q .22 .16 .30 .33 Z" fill="#f8a45c"/>`
        : blocking === false
        ? rect({ x: x + .26, y: y + .26, w: w - .52, h: h - .52 }, 'rx=".12" fill="none" stroke="#f1c490" stroke-width=".09"')
        : `<path d="M ${x + .23} ${y + .28} h ${w - .46}" stroke="#fff1d8" stroke-opacity=".65" stroke-width=".1"/>`;
      return `<g data-furniture="${id}" data-type="${type}"><title>${name}</title>${base}${detail}</g>`;
    }).join("");
  return `<g data-interior="${room.id}">
<defs><pattern id="room-floor" width="${wood ? 4 : 1}" height="${wood ? 2 : 1}" patternUnits="userSpaceOnUse">
<path d="${wood ? "M0 0H4 M0 1H4 M1 0V1 M3 1V2" : "M0 1V0H1"}" fill="none" stroke="#654f42" stroke-width=".055" stroke-opacity=".37"/>
</pattern></defs>
${rect({ x: 0, y: 0, w: width, h: height }, `fill="${floors[floor]}"`)}
${rect({ x: 0, y: 0, w: width, h: height }, 'fill="url(#room-floor)"')}
${walls}${fittings}
${rect({ ...door, w: 1, h: 1 }, 'data-door="true" rx=".12" fill="#467a69" stroke="#fff0c3" stroke-width=".08"')}
</g>`;
}

export function renderSceneSvg(world: GameWorld, bot: Bot, overridePose?: Position): string {
  const { mapId, blueprint, interior, position, people, features, namedBuildings } = scene(world, bot, overridePose);
  const sceneW = interior?.width ?? blueprint?.width ?? 24;
  const sceneH = interior?.height ?? blueprint?.height ?? 18;
  const scale = Math.min(viewport.w / sceneW, viewport.h / sceneH);
  const left = viewport.x + (viewport.w - scale * sceneW) / 2;
  const top = viewport.y + (viewport.h - scale * sceneH) / 2;
  const atPixel = ({ x, y }: Point, offset = 0.5) => ({ x: left + (x + offset) * scale, y: top + (y + offset) * scale });
  const terrain = [rect({ x: 0, y: 0, w: sceneW, h: sceneH }, `fill="${ground[blueprint?.defaultGround ?? "grass"]}"`)];
  // Run-length group neighboring tiles in each row to avoid seams and keep the SVG small.
  const tiles = (blueprint?.tiles ?? []).toSorted((a, b) => a.y - b.y || a.x - b.x);
  for (let i = 0; i < tiles.length;) {
    const first = tiles[i++]!;
    let w = 1;
    while (tiles[i]?.y === first.y && tiles[i]?.kind === first.kind && tiles[i]?.x === first.x + w) {
      w++; i++;
    }
    terrain.push(rect({ ...first, w, h: 1 }, `fill="${ground[first.kind]}"`));
  }
  terrain.push(rect({ x: 0, y: 0, w: sceneW, h: sceneH }, 'fill="url(#grid)"'));
  if (mapId === "farm") {
    terrain.push(rect(FARM_POND, `rx=".9" fill="${ground.water}" stroke="#679992" stroke-width=".18"`));
    for (const p of world.farm.plots) terrain.push(rect({ x: p.x + .06, y: p.y + .06, w: .88, h: .88 },
      `rx=".09" fill="${crops[plotState(p)].color}" data-plot="${xml(p.id)}" data-state="${plotState(p)}"`));
    for (const obs of world.farm.obstacles ?? []) {
      const pt = { x: obs.x + .5, y: obs.y + .5 };
      if (obs.kind === "rock") {
        terrain.push(rect({ x: obs.x + .18, y: obs.y + .22, w: .64, h: .56 },
          'rx=".18" fill="#8b877e" stroke="#f5efe2" stroke-opacity=".45" stroke-width=".08"'));
      } else {
        const isMature = (obs.stage ?? 3) >= 3;
        const r = isMature ? .42 : (obs.stage ?? 0) >= 2 ? .32 : .22;
        const fill = obs.species === "pine" ? (isMature ? "#3f6a47" : "#5e8b59") : (isMature ? "#567d46" : "#769c5b");
        terrain.push(circle(pt, r, `fill="${fill}" stroke="#f5efe2" stroke-opacity=".35" stroke-width=".07"`));
      }
    }
  }
  const props = mapId === "farm" ? TREES.map((p) => ({ ...p, type: "tree" })) : blueprint?.props ?? [];
  for (const p of props) {
    const pt = { x: p.x + .5, y: p.y + .5 };
    const tree = ["tree", "pine", "wild_tree", "tree_planter"].includes(p.type);
    terrain.push(circle(pt, tree ? .66 : p.type === "fountain" ? .9 : .36,
      `fill="${tree ? "#527d55" : p.type === "fountain" ? "#4d94b4" : "#827d69"}" stroke="#fffaf0" stroke-opacity=".55" stroke-width=".11"`));
  }
  for (const b of namedBuildings) {
    terrain.push(`<g data-building="${xml(b.id)}">` +
      rect({ ...b, x: b.x + .18, y: b.y + .22 }, 'rx=".25" fill="#243931" opacity=".20"') +
      rect(b, `rx=".25" fill="${b.color}" stroke="#fff0dc" stroke-width=".14"`) +
      `<path d="M ${b.x + .25} ${b.y + b.h / 2} h ${b.w - .5}" stroke="#fff0dc" opacity=".5" stroke-width=".12"/></g>`);
  }

  const markers: string[] = [];
  const occupied: Rect[] = [];
  const labels: Label[] = [];
  const positions = new Map<string, number>();
  const tileKey = (p: Point) => `${p.x},${p.y}`;
  const mark = (at: Point, color: string, radius: number, id: string, viewer = false) => {
    occupied.push({ x: at.x - radius, y: at.y - radius, w: radius * 2, h: radius * 2 });
    markers.push(`<g data-marker="${xml(id)}">` +
      circle(at, radius, `fill="${color}" stroke="${viewer ? "#ffe26b" : "#fffaf0"}" stroke-width="${viewer ? 3 : 1.3}"`) + "</g>");
  };

  for (const feature of features) {
    const at = atPixel(feature, feature.kind === "building" ? 0 : .5);
    const color = featureColors[feature.kind];
    if (feature.kind !== "building") {
      mark(at, color, 4, feature.id);
      positions.set(tileKey(feature), 1);
    }
    labels.push({ at, color, value: feature.name, leader: true });
  }
  const connections = MAP_LINKS.flatMap<readonly [Position, Position]>(([a, b]) => a.map === mapId ? [[a, b] as const] : b.map === mapId ? [[b, a] as const] : []);
  for (const [exit, destination] of connections) {
    // The same buildings are already labeled on exterior snapshots.
    if (isInteriorMap(destination.map)) continue;
    const at = atPixel(exit);
    if (!interior) {
      mark(at, "#344838", 4, `exit_${destination.map}`);
      positions.set(tileKey(exit), 1);
    }
    labels.push({ at, color: "#344838", value: `${interior ? "出门回" : "往"}${MAP_LABEL[destination.map]}`, leader: true });
  }
  const markCharacter = (
    at: Point,
    kind: "viewer" | "bot" | "npc",
    id: string,
    appearance: unknown,
  ) => {
    const viewer = kind === "viewer";
    const r = viewer ? 8.5 : 6.8;
    const vis = extractVisualAppearance(appearance);
    const ringColor = viewer ? "#ffe26b" : kind === "bot" ? "#89c2ff" : "#fffaf0";
    const ringWidth = viewer ? 2.6 : 1.4;
    occupied.push({ x: at.x - r, y: at.y - r, w: r * 2, h: r * 2 });

    let bodySvg = "";
    if (vis.body === "orca") {
      bodySvg =
        circle(at, r, `fill="#1d2738" stroke="${ringColor}" stroke-width="${ringWidth}"`) +
        `<ellipse cx="${at.x}" cy="${at.y + r * 0.25}" rx="${r * 0.58}" ry="${r * 0.34}" fill="#eef4fb"/>` +
        `<circle cx="${at.x - r * 0.3}" cy="${at.y - r * 0.15}" r="${r * 0.14}" fill="#eef4fb"/>`;
    } else if (vis.body === "crab") {
      bodySvg =
        circle(at, r * 0.92, `fill="#d9523b" stroke="${ringColor}" stroke-width="${ringWidth}"`) +
        `<circle cx="${at.x - r * 0.78}" cy="${at.y - r * 0.38}" r="${r * 0.3}" fill="#e66b52"/>` +
        `<circle cx="${at.x + r * 0.78}" cy="${at.y - r * 0.38}" r="${r * 0.3}" fill="#e66b52"/>`;
    } else {
      const torsoR = r * 0.88;
      const headR = r * 0.52;
      const headY = at.y - r * 0.14;
      bodySvg =
        circle(at, r, `fill="${xml(vis.topColor)}" stroke="${ringColor}" stroke-width="${ringWidth}"`) +
        `<path d="M ${at.x - torsoR * 0.72} ${at.y + r * 0.52} Q ${at.x} ${at.y + r * 0.12} ${at.x + torsoR * 0.72} ${at.y + r * 0.52}" fill="none" stroke="#ffffff" stroke-opacity=".28" stroke-width="1"/>` +
        circle({ x: at.x, y: headY }, headR, `fill="${xml(vis.skinColor)}" stroke="#3b3532" stroke-width=".6"`) +
        `<path d="M ${at.x - headR} ${headY} A ${headR} ${headR} 0 0 1 ${at.x + headR} ${headY} Z" fill="${xml(vis.hairColor)}"/>` +
        (vis.hasHeadwear
          ? `<circle cx="${at.x}" cy="${headY - headR * 0.78}" r="${r * 0.22}" fill="#ffd76a" stroke="#4a3d28" stroke-width=".5"/>`
          : "");
    }
    markers.push(`<g data-marker="${xml(id)}" data-body="${vis.body}">${bodySvg}</g>`);
  };

  const characters = [...people, { ...position, id: bot.id, name: bot.name, kind: "viewer" as const, appearance: bot.appearance }];
  const characterLabels = characters.map((p) => {
    const at = atPixel(p);
    // Offset co-located characters so none is hidden, including grouped indoor residents.
    const key = tileKey(p);
    const stack = positions.get(key) ?? 0;
    positions.set(key, stack + 1);
    const shifted = { x: at.x + (stack % 2 ? 1 : -1) * Math.ceil(stack / 2) * 11, y: at.y };
    const color = personColors[p.kind];
    markCharacter(shifted, p.kind, p.id, p.appearance);
    return { at: shifted, color, value: (p.kind === "viewer" ? "★ " : "") + p.name, leader: true };
  });
  const legend = [
    { name: "你", color: "#ffe26b" }, { name: "居民 Bot", color: personColors.bot },
    { name: "镇民 NPC", color: personColors.npc },
    ...(interior ? [{ name: "家具", color: fixtures.table[1] }, { name: "出口", color: "#467a69" }]
      : mapId === "farm" ? Object.values(crops) : [
      { name: "水域", color: ground.water! }, { name: "建筑", color: roof.ochre! },
      ...(mapId === "beach" || mapId === "lake" ? [{ name: "钓点", color: featureColors.fish }] : []),
      ...(mapId === "forest" || mapId === "mountain"
        ? [{ name: "可采", color: featureColors.resource }, { name: "已采", color: featureColors.used }] : []),
    ]),
  ];
  const title = `海湾镇 · ${MAP_LABEL[mapId]} · 第 ${world.day} 天 ${SEASON_LABEL[world.season]} ${formatClock(world.time)} · ${WEATHER_LABEL[world.weather.type]}`;

  // 同图角色（自己 + 附近 NPC / 其他居民）3D 全身定妆照栏（有缓存时自动拼接在底部）
  const distToViewer = (p: Point) => Math.abs(position.x - p.x) + Math.abs(position.y - p.y);
  const portraitCandidates = [
    { id: bot.id, name: `★ ${bot.name}`, kind: "viewer" as const },
    ...people
      .toSorted((a, b) => distToViewer(a) - distToViewer(b))
      .map((p) => ({ id: p.id, name: p.name, kind: p.kind })),
  ];
  const portraitEntries: Array<{ id: string; name: string; kind: "viewer" | "bot" | "npc"; dataUrl: string }> = [];
  for (const c of portraitCandidates) {
    if (portraitEntries.length >= 6) break;
    const png = readActorPortraitPng(c.id);
    if (png) {
      portraitEntries.push({ ...c, dataUrl: `data:image/png;base64,${png.toString("base64")}` });
    }
  }
  const hasPortraits = portraitEntries.length > 0;
  const svgH = hasPortraits ? 718 : 576;
  const portraitStrip = hasPortraits
    ? `<g data-portrait-strip="true">
<rect y="576" width="768" height="142" fill="#1e2c2a"/>
<rect y="576" width="768" height="2" fill="#d5b965"/>
${text({ x: 20, y: 596 }, "同图角色 3D 全身实拍", 'font-size="12" font-weight="bold" fill="#ffe6a5"')}
${portraitEntries.map((entry, idx) => {
  const cardW = 118;
  const cardH = 104;
  const gap = 8;
  const x = 16 + idx * (cardW + gap);
  const y = 604;
  const border = entry.kind === "viewer" ? "#ffe26b" : entry.kind === "bot" ? "#89c2ff" : "#c9bfa8";
  return `<g data-portrait="${xml(entry.id)}">` +
    rect({ x, y, w: cardW, h: cardH }, `rx="6" fill="#2b3642" stroke="${border}" stroke-width="${entry.kind === "viewer" ? 1.8 : 1}"`) +
    `<image href="${entry.dataUrl}" x="${x + 4}" y="${y + 4}" width="${cardW - 8}" height="78" preserveAspectRatio="xMidYMid meet"/>` +
    text({ x: x + cardW / 2, y: y + 97 }, entry.name, `font-size="11" text-anchor="middle" fill="${entry.kind === "viewer" ? "#ffe6a5" : "#eef2eb"}"`) +
    "</g>";
}).join("")}
</g>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="${svgH}" viewBox="0 0 768 ${svgH}" role="img" aria-labelledby="scene-title">
<title id="scene-title">${xml(title)}</title>
<defs><pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M0 1V0H1" fill="none" stroke="#42563c" stroke-opacity=".14" stroke-width=".08"/></pattern></defs>
<g font-family="${fontStack}">
<rect width="768" height="${svgH}" fill="#f3efdf"/>
<rect width="768" height="60" fill="#263f38"/>
<rect y="59" width="768" height="2" fill="#d5b965"/>
${text({ x: 22, y: 37 }, title, 'fill="#fff9e7" font-size="19" font-weight="bold"')}
<path d="M725 39V20m-5 6 5-6 5 6" stroke="#e9d392" stroke-width="1.5" fill="none"/>
${text({ x: 737, y: 35 }, "北", 'font-size="12" fill="#e9d392"')}
<g transform="translate(${left} ${top}) scale(${scale})">${interior ? renderRoom(interior) : terrain.join("")}</g>
${markers.join("")}
${renderLabels([...characterLabels.reverse(), ...labels], viewport, occupied)}
<rect y="532" width="768" height="44" fill="#263f38"/>
${text({ x: 22, y: 558 }, "图例", 'fill="#ffe6a5" font-size="12" font-weight="bold"')}
${legend.map(({ name, color }, i) => {
  const x = 78 + i * 81;
  return rect({ x, y: 548, w: 10, h: 10 }, `rx="2" fill="${color}"`) + text({ x: x + 16, y: 557 }, name, rowText);
}).join("")}
${portraitStrip}
</g></svg>`;
}

export function renderScenePng(world: GameWorld, bot: Bot, overridePose?: Position): Buffer {
  return new Resvg(renderSceneSvg(world, bot, overridePose), {
    fitTo: { mode: "width", value: 768 },
    font: { loadSystemFonts: true, defaultFontFamily: "Microsoft YaHei" },
  }).render().asPng();
}

const VALID_SEASONS = new Set<string>(["spring", "summer", "autumn", "winter"]);
const SEASONLESS_MAPS = new Set<string>(["house", "mine"]);

export function scene3dCacheKey(mapId: string, season?: string): string | null {
  const cleanMap = mapId.trim();
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(cleanMap)) return null;
  if (cleanMap.startsWith("in_") || SEASONLESS_MAPS.has(cleanMap)) {
    return cleanMap;
  }
  const cleanSeason = (season ?? "spring").trim().toLowerCase();
  if (!VALID_SEASONS.has(cleanSeason)) return null;
  return `${cleanMap}_${cleanSeason}`;
}

export function saveScene3dSnapshotPng(
  mapId: string,
  season: string | undefined,
  dataUrl: string,
): { ok: true; key: string; bytes: number } | { ok: false; error: string } {
  const key = scene3dCacheKey(mapId, season);
  if (!key) {
    return { ok: false, error: `非法的场景或季节标识（map=${mapId}, season=${season ?? ""}）` };
  }
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) {
    return { ok: false, error: "dataUrl 必须是合法的 image/png base64 数据" };
  }
  const buf = Buffer.from(match[1]!, "base64");
  if (buf.length < 64 || buf.length > 3 * 1024 * 1024) {
    return { ok: false, error: `PNG 大小超出允许范围（${buf.length} bytes）` };
  }
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    return { ok: false, error: "文件内容不是合法 PNG 头" };
  }
  mkdirSync(SCENE_SNAPSHOT_DIR, { recursive: true });
  writeFileSync(join(SCENE_SNAPSHOT_DIR, `${key}.png`), buf);
  return { ok: true, key, bytes: buf.length };
}

export function readScene3dSnapshotPng(mapId: string, season: Season): Buffer | null {
  const key = scene3dCacheKey(mapId, season);
  if (!key) return null;
  const p = join(SCENE_SNAPSHOT_DIR, `${key}.png`);
  if (!existsSync(p)) return null;
  try {
    const buf = readFileSync(p);
    if (buf.length > 64 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return buf;
    }
  } catch {
    return null;
  }
  return null;
}

export function listCachedScene3dKeys(): string[] {
  if (!existsSync(SCENE_SNAPSHOT_DIR)) return [];
  try {
    return readdirSync(SCENE_SNAPSHOT_DIR)
      .filter((f) => f.endsWith(".png"))
      .map((f) => f.slice(0, -4));
  } catch {
    return [];
  }
}

export type SceneSnapshotMode = "2d" | "3d";
export type SceneSnapshotResult = {
  png: Buffer;
  requestedMode: SceneSnapshotMode;
  actualMode: "2d" | "3d" | "2d_fallback";
  fallbackTo2d: boolean;
  cacheKey: string | null;
  warning?: string;
};

export function renderSceneSnapshot(
  world: GameWorld,
  bot: Bot,
  mode: SceneSnapshotMode = "2d",
  overridePose?: Position,
): SceneSnapshotResult {
  const pose = overridePose ?? renderPose(world, bot);
  const mapId = pose.map;
  const cacheKey = scene3dCacheKey(mapId, world.season);
  if (mode === "3d") {
    const cached = readScene3dSnapshotPng(mapId, world.season);
    if (cached) {
      return {
        png: cached,
        requestedMode: "3d",
        actualMode: "3d",
        fallbackTo2d: false,
        cacheKey,
      };
    }
    const mapName = MAP_LABEL[mapId] ?? mapId;
    const seasonName = SEASON_LABEL[world.season] ?? world.season;
    return {
      png: renderScenePng(world, bot, overridePose),
      requestedMode: "3d",
      actualMode: "2d_fallback",
      fallbackTo2d: true,
      cacheKey,
      warning: `当前场景「${mapName}（${seasonName}）」尚未缓存 3D 实景图，本次已临时回退为 2D 标注俯视图（并非 3D 实景实际画面）。待前端页面加载该场景并自动缓存后，再次调用 see(mode="3d") 即可看到真实 3D 实景。`,
    };
  }
  return {
    png: renderScenePng(world, bot, overridePose),
    requestedMode: "2d",
    actualMode: "2d",
    fallbackTo2d: false,
    cacheKey,
  };
}
