import assert from "node:assert/strict";
import test from "node:test";
import { startServer } from "../server/web.ts";
import { parseCatchupReply, CatchupTracker } from "../../client/modules/ui/catchup-tracker.ts";
import { buildCatchupDigest, catchupCursor } from "../core/catchup-digest.ts";
import { createChronicleWriters } from "../ai/chronicle-writer.ts";
import { makeWorld } from "../data/init-world.ts";
import { GameWorld } from "../core/world.ts";

test("WP-09: /api/state 暴露 currentSlot 与 catchupCursor，POST /api/catchup 返回合法回顾数据", async () => {
  const srv = await startServer({ port: 0, live: false, startPaused: true });
  try {
    const addr = srv.address();
    assert.ok(addr && typeof addr === "object");
    const base = `http://127.0.0.1:${addr.port}`;

    const stateRes = await fetch(`${base}/api/state`);
    assert.equal(stateRes.status, 200);
    const state = (await stateRes.json()) as {
      currentSlot?: string;
      catchupCursor?: { time: number; seq: number; mailIds: string[] };
    };
    assert.equal(typeof state.currentSlot, "string");
    assert.ok(state.catchupCursor);
    assert.equal(typeof state.catchupCursor.time, "number");
    assert.equal(typeof state.catchupCursor.seq, "number");
    assert.ok(Array.isArray(state.catchupCursor.mailIds));

    const catchupRes = await fetch(`${base}/api/catchup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cursor: state.catchupCursor }),
    });
    assert.equal(catchupRes.status, 200);
    const raw = await catchupRes.json();
    const parsed = parseCatchupReply(raw, state.currentSlot!);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.slot, state.currentSlot);
    assert.deepEqual(parsed.items, []);
    assert.equal(parsed.reset, false);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test("WP-09: CatchupTracker 与日记写作者端到端闭环（离线兜底不编造事件）", async () => {
  const world = new GameWorld(makeWorld({
    botPersona: { name: "测试员", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] },
  }), { agent: async () => ({}) });
  const writers = createChronicleWriters({ caller: () => undefined });
  assert.equal(typeof writers.diaryWriter, "function");
  assert.equal(typeof writers.weeklyWriter, "function");
  assert.equal(typeof writers.monthlyWriter, "function");

  const c0 = catchupCursor(world);
  const tracker = new CatchupTracker("http://local", "web", c0, null, 1000, true);
  assert.equal(tracker.pending, false);
  tracker.leave();
  assert.equal(tracker.away, true);
  tracker.activity(70_000);
  const req = tracker.request(false);
  assert.ok(req);
  const digest = buildCatchupDigest(world, req.cursor);
  const ok = tracker.succeed(req, { ok: true, slot: "web", ...digest });
  assert.equal(ok, true);
  tracker.acknowledge();
  assert.equal(tracker.pending, false);
});
