import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { INTERIORS } from "../data/interiors.ts";
import { formatPostcardCaption } from "../../client/modules/ui/photo-mode.ts";

test("WP-13: 23 间室内视觉美学巡检——无前景高家具挡床/沙发、无 1x1 横向短隔墙、无马桶堵淋浴", () => {
  const rooms = Object.values(INTERIORS);
  assert.equal(rooms.length, 23);

  for (const room of rooms) {
    // 1. 禁止 1x1 隔断短墙（会被引擎判为横墙）
    for (const p of room.furniture.filter((f) => f.type === "partition")) {
      assert.ok(!(p.w === 1 && p.h === 1), `${room.id}/${p.id} 不应出现 1×1 隔断短墙`);
    }

    // 2. 无前景高家具（wardrobe / bookshelf）直接挡在床或沙发正南侧
    const lowFocal = room.furniture.filter((f) => f.type === "bed" || f.type === "sofa");
    const tallBlockers = room.furniture.filter((f) => f.type === "wardrobe" || f.type === "bookshelf");
    for (const low of lowFocal) {
      for (const tall of tallBlockers) {
        const xOverlap = tall.x < low.x + low.w && tall.x + tall.w > low.x;
        const directlySouth = tall.y >= low.y + low.h && tall.y <= low.y + low.h + 1;
        assert.ok(!(xOverlap && directlySouth), `${room.id}: 高家具 ${tall.id} 不应挡在 ${low.id} 正南侧`);
      }
    }

    // 3. 卫生间内马桶绝不放在淋浴正南侧堵门
    const showers = room.furniture.filter((f) => f.type === "shower");
    const toilets = room.furniture.filter((f) => f.type === "toilet");
    for (const s of showers) {
      for (const t of toilets) {
        const blocksShowerFront = t.x === s.x && t.y > s.y && t.y <= s.y + 2;
        assert.ok(!blocksShowerFront, `${room.id}: 马桶 ${t.id} 不应堵在淋浴 ${s.id} 正前方`);
      }
    }
  }
});

test("WP-13: architecture.ts 中的 3D 展示小物均落在对应房间的桌面/柜台范围内（不浮空）", () => {
  const src = readFileSync("client/modules/interior/architecture.ts", "utf8");
  const caseRegex = /case "(in_[a-z0-9_]+)":([\s\S]*?)return \{/g;
  let checkedCount = 0;
  let m: RegExpExecArray | null;
  while ((m = caseRegex.exec(src)) !== null) {
    const roomId = m[1]! as keyof typeof INTERIORS;
    const body = m[2]!;
    const room = INTERIORS[roomId];
    if (!room) continue;
    const itemRegex = /\{\s*id:\s*"([^"]+)",\s*x:\s*([0-9.]+),\s*y:\s*([0-9.]+),\s*z:\s*([0-9.]+)/g;
    let im: RegExpExecArray | null;
    while ((im = itemRegex.exec(body)) !== null) {
      checkedCount++;
      const itemId = im[1]!;
      const ix = Number(im[2]!);
      const iz = Number(im[4]!);
      const onSurface = room.furniture.some(
        (f) =>
          (f.type === "table" || f.type === "counter" || f.type === "desk" || f.type === "workbench") &&
          ix >= f.x - 0.1 &&
          ix <= f.x + f.w + 0.1 &&
          iz >= f.y - 0.1 &&
          iz <= f.y + f.h + 0.1,
      );
      assert.ok(onSurface, `${roomId} 的展示道具 ${itemId} (${ix}, ${iz}) 必须落在真实桌面/柜台范围内`);
    }
  }
  assert.ok(checkedCount >= 10, `应至少校验 10 个室内展示小物，实际 ${checkedCount}`);
});

test("WP-13: 明信片标题与文件名格式化正确", () => {
  const cap = formatPostcardCaption({
    townName: "拉拉米山谷",
    day: 5,
    season: "autumn",
    weather: "sunny",
    locationLabel: "麦金百货（室内）",
  });
  assert.equal(cap.title, "拉拉米山谷 · LLM Valley");
  assert.equal(cap.subtitle, "第 5 天 · 秋 · 晴朗 · 麦金百货（室内）");
  assert.equal(cap.filename, "llm-valley-day5-postcard.png");
});
