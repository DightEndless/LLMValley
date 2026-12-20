// ============================================================
// 地基验证 —— 跑完一整天，打印时间线，人工检查
//
// 这一关不过，不要做画面。
// ============================================================

import { makeWorld, starterBag } from "../data/init-world.ts";
import { GameWorld } from "../core/world.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { makeFarmerLLM, makeScriptedLLM, FARMER_DAY } from "../ai/fake-llm.ts";
import { formatTime } from "../core/time.ts";
import { buildContext } from "../agent/context.ts";
import type { Persona, SimEvent } from "../types.ts";

const PERSONA: Persona = {
  name: "测试 bot",
  background: "刚搬来海湾镇，有一座荒废的农场。",
  traits: ["安静"],
  speechStyle: "简短",
  likes: ["种地"],
  dislikes: ["吵闹"],
};

function line(s = ""): void {
  console.log(s);
}

function hr(title: string): void {
  line("");
  line("─".repeat(70));
  line(`  ${title}`);
  line("─".repeat(70));
}

let failures = 0;
function check(label: string, pass: boolean, detail = ""): void {
  console.log(`${pass ? "✅" : "❌"} ${label}${detail ? `  → ${detail}` : ""}`);
  if (!pass) failures++;
}

function describe(ev: SimEvent): string {
  switch (ev.type) {
    case "wakeup":
      return `叫醒 ${ev.bot}`;
    case "action_done":
      return `${ev.bot} 完成 ${ev.action.type}${ev.action.target ? `(${ev.action.target})` : ""}`;
    case "daily_tick":
      return `新的一天 → 第 ${ev.day} 天`;
    case "crop_ready":
      return `${ev.plot} 成熟`;
    case "crisis":
      return `${ev.bot}: ${ev.reason}`;
    case "npc_schedule":
      return `${ev.npc} → ${ev.slot.place}`;
    case "npc_arrive":
      return `${ev.npc} 抵达`;
    case "encounter":
      return `${ev.a} 遇见 ${ev.b}`;
    case "weather_change":
      return `天气 → ${ev.weather.type}`;
    default:
      return "";
  }
}

async function main(): Promise<void> {
  const timeline: string[] = [];
  const dayDurations: number[] = [];
  let dayStartedAt = 0;

  hr("1. 创建世界");
  const world = makeWorld({ botPersona: PERSONA });

  check("时间起点 = 360（第1天 06:00）", world.time === 360, formatTime(world.time));
  check("初始荒地无预设耕地且已生成树石障碍", world.farm.plots.length === 0 && (world.farm.obstacles?.length ?? 0) > 150,
    `${world.farm.plots.length} 格耕地，${world.farm.obstacles?.length ?? 0} 个树石障碍`);
  check("bot 数量 = 1", world.bots.size === 1);

  const bot = [...world.bots.values()][0]!;
  check("初始金币 = 500", bot.wallet === 500, `${bot.wallet} G`);

  hr("2. 开局背包（按 data/crops.json 真实定价）");
  const { bag, spent } = starterBag();
  bot.bag = bag;
  line(`  拿了 ${bag.length} 种种子，成本 ${spent} G（剩 ${500 - spent} G）`);
  for (const it of bag) line(`    · ${it.id.padEnd(6)} ${it.name}`);
  check("背包不为空", bag.length > 0);
  check("没超预算", spent <= 500, `${spent} / 500 G`);

  hr("3. 模型实际看到的上下文");
  const agent = makeAgentRunner({ llm: makeFarmerLLM() });
  const gw = new GameWorld(world, {
    agent,
    maxDay: 3,
    onEvent: (ev) => {
      if (ev.type === "daily_tick") {
        const now = performance.now();
        dayDurations.push(now - dayStartedAt);
        dayStartedAt = now;
      }
      timeline.push(`  ${formatTime(ev.at).padEnd(14)} ${ev.type.padEnd(14)} ${describe(ev)}`);
    },
  });
  line(buildContext(bot, gw));

  hr("4. 三天完整时间线");
  dayStartedAt = performance.now();
  await gw.run();
  dayDurations.push(performance.now() - dayStartedAt);
  for (const t of timeline) line(t);

  hr("5. 结果检查");
  check("世界时间推进了", gw.time > 360, formatTime(gw.time));
  check("至少跑完 3 天", gw.day >= 3, `第 ${gw.day} 天`);
  check("事件数合理（< 2000）", timeline.length < 2000, `${timeline.length} 个事件`);

  const tilled = gw.farm.plots.filter((p) => p.tilled).length;
  check("有地被开垦", tilled > 0, `${tilled} 格`);

  const planted = gw.farm.plots.filter((p) => p.crop).length;
  check("有作物种下", planted > 0, `${planted} 格`);

  check("bot 有记忆", bot.memory.length > 0, `${bot.memory.length} 条`);

  // ★ 时序正确性：动作不能越过 22:00 收工
  const overtime = timeline.filter((t) => /2[2-3]:\d\d/.test(t.split(/\s+/)[1] ?? ""));
  check("没有跨过收工时间（22:00）", overtime.length === 0, `${overtime.length} 条越界`);

  hr("6. bot 最终状态");
  line(`  位置：${bot.position.map} (${bot.position.x}, ${bot.position.y})`);
  line(`  体力 ${Math.round(bot.energy)} · 饱腹 ${Math.round(bot.hunger)} · 钱 ${bot.wallet} G`);
  line(`  背包：${bot.bag.map((i) => `${i.name}×${i.count}`).join(" · ") || "空"}`);
  line("");
  line("  记忆：");
  for (const m of bot.memory.slice(-10)) line(`    · [${formatTime(m.at)}] ${m.text}`);

  hr("7. 性能");
  const elapsed = dayDurations.reduce((sum, ms) => sum + ms, 0);
  line(`  三天模拟耗时 ${elapsed.toFixed(1)}ms · 事件 ${timeline.length} 个`);
  check("逐日性能样本覆盖三天", dayDurations.length === 3, `${dayDurations.length} 天`);
  check("每个单日模拟 < 1000ms", dayDurations.every((ms) => ms < 1000), dayDurations.map((ms) => `${ms.toFixed(1)}ms`).join(" / "));

  hr("结论");
  if (failures === 0) {
    line("  ✅ 地基通过，可以接真模型了。");
  } else {
    line(`  ❌ ${failures} 项不通过，先修。`);
    process.exitCode = 1;
  }
}

/** 检查 action_done 序列里，同一个 bot 的动作区间是否首尾相接而非重叠 */
function findOverlaps(timeline: string[]): number {
  // 用 startedAt/until 从世界状态反推不方便，这里用简化判断：
  // 时间线里 action_done 的 at 必须单调不减（同一个 bot）
  let last = -1;
  let bad = 0;
  for (const t of timeline) {
    if (!t.includes("action_done")) continue;
    const at = Number(t.trim().split(/\s+/)[0]?.replace(/[^\d]/g, "") ?? 0);
    if (at < last) bad++;
    last = at;
  }
  return bad;
}

main().catch((err) => {
  console.error("验证失败：", err);
  process.exitCode = 1;
});
