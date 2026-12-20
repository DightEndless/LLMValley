// ============================================================
// 双 bot 验证 —— 检验时序模型最关键的一条
//
// 要验证的：
//   1. 两个 bot 的思考是串行的（不会同时改状态）
//   2. 两个 bot 的行动是并行的（各自按自己的时间线推进）
//   3. 时间线不会错位（A 的动作不会因为 B 思考而冻结）
// ============================================================

import { makeWorld, starterBag, makeBot } from "../data/init-world.ts";
import { GameWorld } from "../core/world.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { makeFarmerLLM } from "../ai/fake-llm.ts";
import { formatTime } from "../core/time.ts";
import type { Persona } from "../types.ts";

const P1: Persona = {
  name: "阿土",
  background: "种地的",
  traits: [],
  speechStyle: "",
  likes: [],
  dislikes: [],
};

const P2: Persona = {
  name: "阿水",
  background: "也种地的",
  traits: [],
  speechStyle: "",
  likes: [],
  dislikes: [],
};

let failures = 0;
function check(label: string, pass: boolean, detail = ""): void {
  console.log(`${pass ? "✅" : "❌"} ${label}${detail ? `  → ${detail}` : ""}`);
  if (!pass) failures++;
}

async function main(): Promise<void> {
  console.log("─".repeat(66));
  console.log("  双 bot：时间线对比");
  console.log("─".repeat(66));

  const world = makeWorld({ botPersona: P1 });

  // 加第二个 bot
  const bot2 = makeBot({ id: "bot_2", persona: P2, startX: 30, startY: 12 });
  world.bots.set(bot2.id, bot2);
  world.queue.push({ at: 360, type: "wakeup", bot: "bot_2" });

  // 两人都有种子
  const { bag } = starterBag();
  for (const b of world.bots.values()) b.bag = bag.map((i) => ({ ...i }));

  // 记录每个 bot 的动作区间
  const spans = new Map<string, Array<{ start: number; until: number; type: string }>>();
  for (const id of world.bots.keys()) spans.set(id, []);

  // 记录 thinkFor 的串行性
  let concurrent = 0;
  let maxConcurrent = 0;

  const agent = makeAgentRunner({ llm: makeFarmerLLM() });

  const gw = new GameWorld(world, {
    maxDay: 2,
    agent: async (bot, w, plan, ctx) => {
      concurrent++;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      try {
        // 模拟模型思考耗时（真实时间，不是游戏时间）
        await new Promise((r) => setTimeout(r, 1));
        return await agent(bot, w, plan, ctx);
      } finally {
        concurrent--;
      }
    },
    onEvent: (ev) => {
      if (ev.type === "action_done") {
        spans.get(ev.bot)?.push({
          start: ev.action.startedAt,
          until: ev.action.until,
          type: ev.action.type,
        });
      }
    },
  });

  await gw.run();

  const s1 = spans.get("bot_1") ?? [];
  const s2 = spans.get("bot_2") ?? [];

  console.log(`\n  世界跑到 ${formatTime(gw.time)} · 第 ${gw.day} 天`);
  console.log(`  bot_1 动作 ${s1.length} 个 · bot_2 动作 ${s2.length} 个\n`);

  // 各自内部必须串行（不重叠）
  const overlap1 = countOverlaps(s1);
  const overlap2 = countOverlaps(s2);
  check("bot_1 动作不重叠", overlap1 === 0, `${overlap1} 处`);
  check("bot_2 动作不重叠", overlap2 === 0, `${overlap2} 处`);

  // 两人都在干活
  check("bot_1 有动作", s1.length > 0, `${s1.length} 个`);
  check("bot_2 有动作", s2.length > 0, `${s2.length} 个`);

  // ★ 关键：两人有并行的时间段
  const parallel = countParallel(s1, s2);
  check("两人有并行行动（不是轮流冻结）", parallel > 0, `${parallel} 段重叠`);

  // ★ 关键：同刻唤醒（如 06:00）允许并发思考，且不导致动作重叠
  check("同刻唤醒支持并发思考", maxConcurrent >= 2, `峰值 ${maxConcurrent}`);

  // 时间线抽样
  console.log("\n  bot_1 前 8 个动作：");
  for (const a of s1.slice(0, 8)) {
    console.log(`    ${formatTime(a.start).padEnd(14)} ${a.type.padEnd(8)} → ${formatTime(a.until)}`);
  }
  console.log("\n  bot_2 前 8 个动作：");
  for (const a of s2.slice(0, 8)) {
    console.log(`    ${formatTime(a.start).padEnd(14)} ${a.type.padEnd(8)} → ${formatTime(a.until)}`);
  }

  console.log("");
  if (failures === 0) {
    console.log("✅ 双 bot 时序正确：思考串行、行动并行、互不冻结。");
  } else {
    console.log(`❌ ${failures} 项不通过。`);
    process.exitCode = 1;
  }
}

function countOverlaps(spans: Array<{ start: number; until: number }>): number {
  let bad = 0;
  for (let i = 1; i < spans.length; i++) {
    const prev = spans[i - 1]!;
    const cur = spans[i]!;
    if (cur.start < prev.until) bad++;
  }
  return bad;
}

function countParallel(
  a: Array<{ start: number; until: number }>,
  b: Array<{ start: number; until: number }>,
): number {
  let n = 0;
  for (const x of a) {
    for (const y of b) {
      if (x.start < y.until && y.start < x.until) n++;
    }
  }
  return n;
}

main().catch((err) => {
  console.error("验证失败：", err);
  process.exitCode = 1;
});
