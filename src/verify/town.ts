import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTownBlueprint, buildingDoorPoint, townPlaces, TOWN_CENTER } from "../data/town.ts";
import { startServer } from "../server/web.ts";
import { requestLocal } from "./http.ts";

const bp = buildTownBlueprint();
type Point = { x: number; y: number };
type Rect = Point & { w: number; h: number };
const key = ({ x, y }: Point) => `${Math.floor(x)},${Math.floor(y)}`;
const inBounds = ({ x, y }: Point) => x >= 0 && x < bp.width && y >= 0 && y < bp.height;
const tiles = new Map(bp.tiles.map((tile) => [key(tile), tile.kind]));
const kindAt = (p: Point) => tiles.get(key(p)) ?? bp.defaultGround;

function* cells({ x, y, w, h }: Rect) {
  for (let row = Math.floor(y); row < y + h; row++) {
    for (let col = Math.floor(x); col < x + w; col++) yield { x: col, y: row };
  }
}

const buildings = new Set(bp.buildings.flatMap((b) => [...cells(b)].map(key)));
const propSizes = {
  hedgerow: [1,1], picket: [1,1], vine_post: [1,1], crop_bed: [1,1], garden_lantern: [1,1],
  fountain: [3, 3],
  stall: [2, 1.5],
  bench: [1.5, 0.72],
  lamp: [1, 1],
  tree_planter: [1.6, 1.6],
  signpost: [1.2, 1],
  notice_board: [1.76, 0.76],
  outdoor_table: [1.8, 1.7],
  flower_bed: [2, 1.2],
  crates: [1.4, 0.8],
  anvil: [1.58, 1],
  stone_wall: [2, 1],
  arch_gate: [1, 1],
} as const;

function propCells(p: (typeof bp.props)[number]) {
  // 镇口石拱门跨路架空，不占路面阻挡
  if (p.type === "arch_gate") return [];
  const [rawW, rawH] = propSizes[p.type];
  const vertical = p.type === "stone_wall" && (p.rot === 1 || p.rot === 3);
  const w = vertical ? rawH : rawW;
  const h = vertical ? rawW : rawH;
  return [...cells({ x: p.x, y: p.y - (p.type === "outdoor_table" ? 0.15 : 0), w, h })];
}

function reachable(bridgeIds: string[]) {
  const open = new Set(bp.bridges.filter((b) => bridgeIds.includes(b.id)).flatMap((b) => [...cells(b)].map(key)));
  const furniture = new Set(bp.props.flatMap((p) => propCells(p).map(key)));
  const walkable = (p: Point) => {
    const kind = kindAt(p);
    return (
      inBounds(p) &&
      kind !== "water" &&
      kind !== "grass" &&
      (kind !== "bridge_stone" || open.has(key(p))) &&
      !buildings.has(key(p)) &&
      !furniture.has(key(p))
    );
  };
  assert.ok(walkable(bp.entrance), "西口必须可通行");
  const visited = new Set([key(bp.entrance)]);
  const queue = [bp.entrance];
  for (let i = 0; i < queue.length; i++) {
    const { x, y } = queue[i]!;
    for (const next of [
      { x: x - 1, y },
      { x: x + 1, y },
      { x, y: y - 1 },
      { x, y: y + 1 },
    ]) {
      if (!walkable(next) || visited.has(key(next))) continue;
      visited.add(key(next));
      queue.push(next);
    }
  }
  return visited;
}

test("72×54 五片区蓝图确定生成，建筑、高地、小品在界内且不重叠压水", () => {
  assert.deepEqual([bp.width, bp.height], [72, 54]);
  assert.deepEqual(bp.exits, { west: { x: 0, y: 25 }, east: { x: 71, y: 25 }, south: { x: 34, y: 53 } });
  assert.deepEqual(bp.entrance, bp.exits.west);
  assert.deepEqual(bp.tiles, [...bp.tiles].sort((a, b) => a.y - b.y || a.x - b.x));
  assert.deepEqual(buildTownBlueprint(), bp);
  assert.equal(tiles.size, bp.tiles.length, "每格只发布最终材质");
  for (const tile of bp.tiles) {
    assert.ok(Number.isInteger(tile.x) && Number.isInteger(tile.y) && inBounds(tile), key(tile));
  }
  assert.equal(new Set(bp.buildings.map((b) => b.id)).size, bp.buildings.length);

  const occupied = new Set<string>();
  function claim(p: Point, label: string) {
    assert.ok(inBounds(p), `${label} 越界：${key(p)}`);
    assert.ok(!occupied.has(key(p)), `${label} 占地重叠：${key(p)}`);
    assert.ok(!["water", "bridge_stone"].includes(kindAt(p)), `${label} 压河道：${key(p)}`);
    occupied.add(key(p));
  }
  for (const b of bp.buildings) {
    assert.ok([b.x, b.y, b.w, b.h].every(Number.isInteger) && b.w > 0 && b.h > 0, b.id);
    const expectedGround = b.elevation === 1 ? "terrace" : "grass";
    for (const p of cells(b)) {
      claim(p, b.id);
      assert.equal(kindAt(p), expectedGround, `${b.id} 基底材质应为 ${expectedGround}：${key(p)}`);
    }
  }
  for (const prop of bp.props) {
    for (const p of propCells(prop)) claim(p, prop.id ?? prop.type);
  }
});

test("五片区地标、高地石阶、多朝向与三口石拱门齐全，所有门口与出口全连通", () => {
  const byId = new Map(bp.buildings.map((b) => [b.id, b]));
  assert.deepEqual(Object.fromEntries(bp.buildings.map((b) => [b.id, b.type])), {
    town_hall: "clock_hall",
    library: "library",
    watermill: "mill_forge",
    shop_general: "market",
    shop_tavern: "tavern",
    shop_flower: "greenhouse",
    shop_clinic: "clinic",
    shop_blacksmith: "mill_forge",
    shop_carpenter: "mill_forge",
    house_west_1: "town_house",
    house_west_2: "town_house",
    house_east_1: "town_house",
    house_east_2: "town_house",
  });
  assert.equal(bp.props.find((p) => p.id === "plaza_notice_board")?.type, "notice_board");
  assert.equal(bp.props.filter((p) => p.type === "arch_gate").length, 3, "西/东/南三口石拱门");
  assert.ok(bp.tiles.some((t) => t.kind === "terrace"), "包含北高地石台");
  assert.ok(bp.tiles.some((t) => t.kind === "stairs_stone"), "包含高地石阶");
  assert.ok(bp.buildings.some((b) => b.facing === "east"), "包含朝东围合广场的建筑");
  assert.ok(bp.buildings.some((b) => b.facing === "west"), "包含朝西临河/临巷的建筑");

  const places = townPlaces();
  assert.deepEqual(Object.fromEntries(places.map((p) => [p.id, p.kind])), {
    shop_general: "seeds",
    shop_flower: "flower",
    shop_tavern: "social",
    shop_blacksmith: "tools",
    shop_carpenter: "build",
    shop_clinic: "heal",
  });

  const visited = reachable(bp.bridges.map((b) => b.id));
  assert.ok(visited.has(key(TOWN_CENTER)), "中心广场可达");
  for (const [side, exit] of Object.entries(bp.exits)) {
    assert.ok(visited.has(key(exit)), `${side} 口可达`);
  }
  for (const b of bp.buildings) {
    const door = buildingDoorPoint(b);
    assert.ok(visited.has(key(door)), `${b.id} 正门(${key(door)})可达`);
  }
  for (const place of places) {
    const b = byId.get(place.id)!;
    assert.equal(place.facing, b.facing);
    assert.ok(visited.has(key(place.door)), `${place.id} 服务门前可达`);
  }
});

test("河道穿镇、两座石拱桥各自独立连通两岸", () => {
  assert.ok(!bp.tiles.some((t) => t.kind === "bridge_wood"));
  assert.equal(new Set(bp.bridges.map((b) => b.id)).size, 2);
  const bridgeCells = new Set(bp.bridges.flatMap((b) => [...cells(b)].map(key)));
  assert.deepEqual(new Set(bp.tiles.filter((t) => t.kind === "bridge_stone").map(key)), bridgeCells);
  for (let y = 0; y < bp.height; y++) {
    const crossSection = bp.tiles.filter((t) => t.y === y && (t.kind === "water" || t.kind === "bridge_stone"));
    assert.equal(crossSection.length, 4, `河道第 ${y} 行`);
    const xs = crossSection.map((t) => t.x).sort((a, b) => a - b);
    assert.equal(xs[3]! - xs[0]!, 3);
  }
  for (const b of bp.bridges) {
    assert.equal(b.variant, "stone_arch");
    assert.ok(reachable([b.id]).has(key(bp.exits.east)), `${b.id} 独立通往东岸`);
  }
  assert.ok(!reachable([]).has(key(bp.exits.east)));
});

test("静态 HTTP 蓝图可独立缓存，不随世界暂停而变", { timeout: 8000 }, async (t) => {
  const server = await startServer({ port: 0, live: false });
  t.after(() => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const get = (path: string, method?: string) => requestLocal(address.port, path, method);

  const town = await get("/api/town");
  assert.equal(town.status, 200);
  assert.equal(town.headers["content-type"], "application/json; charset=utf-8");
  assert.equal(town.headers["cache-control"], "public, max-age=300");
  assert.deepEqual(JSON.parse(town.body), bp);
  const before = JSON.parse((await get("/api/state")).body);
  assert.equal(before.running, true);
  const mapTown = await get("/api/map/town");
  assert.equal(mapTown.status, 200);
  assert.equal(mapTown.body, town.body);
  await get("/api/pause", "POST");
  const after = await get("/api/state");
  assert.equal(after.headers["cache-control"], "no-store");
  assert.equal(JSON.parse(after.body).running, false);
  assert.equal((await get("/api/town")).body, town.body);

  const head = await get("/api/town", "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.headers["content-length"], String(Buffer.byteLength(town.body)));
  assert.equal(head.headers["cache-control"], town.headers["cache-control"]);
  assert.equal(head.body, "");
  const post = await get("/api/town", "POST");
  assert.equal(post.status, 405);
  assert.equal(post.headers.allow, "GET, HEAD");
});
