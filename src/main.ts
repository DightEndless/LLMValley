// ============================================================
// 主入口 —— 跑一个真实的世界
//
// 用法：
//   node src/main.ts                 用假 LLM 跑（不花钱）
//   node src/main.ts --live          用真 LLM 跑（要 apiKey）
//   node src/main.ts --live --days 5 跑 5 天
// ============================================================

import { loadConfig, ensureConfigTemplate } from "./config.ts";
import { makeWorld, starterBag } from "./data/init-world.ts";
import { GameWorld, DAY_END } from "./core/world.ts";
import { makeAgentRunner } from "./agent/loop.ts";
import { makeFarmerLLM } from "./ai/fake-llm.ts";
import { makeLLMCaller } from "./ai/llm.ts";
import { makeNpcDialogueCaller } from "./ai/npc-dialogue.ts";
import { makeHybridLLM } from "./ai/hybrid-llm.ts";
import { formatTime, formatClock } from "./core/time.ts";
import { saveToFile, saveExists } from "./core/save.ts";
import type { Persona } from "./types.ts";

// ---------- 参数 ----------

const args = process.argv.slice(2);
const requestLive = args.includes("--live");
const daysArg = args.indexOf("--days");
const days = daysArg >= 0 ? Number(args[daysArg + 1]) : null;

// ---------- 人格（占位，用户自己换） ----------

const PERSONA: Persona = {
  name: "居民1",
  background:
    "从城里搬来海湾镇，用全部积蓄买下了这座荒了很久的农场。种过一年阳台，没种过地。",
  traits: ["有点轴", "不爱多说话"],
  speechStyle: "短句，偶尔自嘲",
  likes: ["清早的空气", "把地收拾整齐"],
  dislikes: ["被人催"],
};

async function main(): Promise<void> {
  const config = loadConfig();
  const live = requestLive && config.llm.mode !== "fake";
  const maxDay = days ?? config.world.maxDay;

  const world = makeWorld({ botPersona: PERSONA });
  const bot = [...world.bots.values()][0]!;
  const { bag, spent } = starterBag();
  bot.bag = bag;

  console.log("═".repeat(72));
  console.log("  AI 农场小镇");
  console.log("═".repeat(72));
  console.log(`  bot：${bot.name}  ·  开局 ${bot.wallet} G，买了 ${spent} G 的种子`);
  console.log(`  种子：${bag.map((i) => i.name).join(" · ")}`);
  console.log(`  模式：${live ? `真模型（${config.llm.model}）` : "假 LLM（不花钱，测时序）"}`);
  console.log(`  跑 ${maxDay} 天`);
  console.log("═".repeat(72));
  console.log("");

  let llm;
  if (live) {
    if (!config.llm.apiKey || config.llm.apiKey.includes("在这里填")) {
      const p = ensureConfigTemplate();
      console.error(`❌ 还没填 apiKey。`);
      console.error(`   打开 ${p}，把 apiKey 换成你自己的。`);
      process.exitCode = 1;
      return;
    }
    llm = makeLLMCaller(config.llm);
    if (config.llm.mode === "hybrid") llm = makeHybridLLM({ llm, fallback: makeFarmerLLM() });
    console.log("  ⚠️  真模型模式，会消耗 token\n");
  } else {
    llm = makeFarmerLLM();
  }

  const agent = makeAgentRunner({
    llm,
    visionEnabled: () => live && config.llm.vision === true,
    npcDialogueLlm: live && config.llm.npcAiDialogue ? makeNpcDialogueCaller(config.llm) : undefined,
    onTurn: live
      ? ({ turn, response, results }) => {
          for (const r of results) {
            const mark = r.result.ok ? "✓" : "✗";
            const extra = r.result.ok ? "" : `（${String(r.result.error ?? "")}）`;
            console.log(`    ${mark} ${r.name} ${extra}`);
          }
          if (response.toolCalls.length === 0 && response.content) {
            console.log(`    💭 ${response.content}`);
          }
        }
      : undefined,
  });

  let lastDay = 0;

  const gw = new GameWorld(world, {
    agent,
    maxDay,
    onEvent: (ev) => {
      if (ev.type === "daily_tick") {
        console.log("");
        console.log(`┌─ 第 ${ev.day} 天 ─────────────────────────────────────`);
        lastDay = ev.day;
      }
      if (ev.type === "day_end") {
        console.log(`└─ 第 ${ev.day} 天收工`);
        console.log("");
      }
      if (ev.type === "action_done") {
        const a = ev.action;
        console.log(
          `  ${formatClock(a.startedAt)}-${formatClock(a.until)}  ${pad(a.type, 7)} ${a.desc ?? a.target ?? ""}`,
        );
      }
    },
  });

  const t0 = Date.now();
  try {
    await gw.run();
  } catch (err) {
    console.error("\n❌ 模拟中断：", err);
    process.exitCode = 1;
  }
  const elapsed = Date.now() - t0;

  // ---------- 收尾 ----------

  console.log("═".repeat(72));
  console.log(`  结束：${formatTime(gw.time)} · 第 ${gw.day} 天`);
  console.log(`  真实耗时 ${(elapsed / 1000).toFixed(1)}s`);
  console.log(`  金币 ${bot.wallet} G · 背包 ${bot.bag.map((i) => `${i.name}×${i.count}`).join(" ") || "空"}`);

  const planted = gw.farm.plots.filter((p) => p.crop).length;
  const tilled = gw.farm.plots.filter((p) => p.tilled).length;
  console.log(`  农田：${tilled} 格已耕，${planted} 格有作物`);
  console.log("═".repeat(72));

  // 自动存档
  const path = saveToFile(gw, "autosave");
  console.log(`  存档：${path}`);

  // 叙事日志
  console.log("");
  console.log("  最近发生：");
  for (const log of gw.logs.slice(-12)) {
    console.log(`    [${formatClock(log.at)}] ${log.text}`);
  }
}

function pad(s: string, n: number): string {
  return s.length >= n ? s : s + " ".repeat(n - s.length);
}

main().catch((err) => {
  console.error("启动失败：", err);
  process.exitCode = 1;
});
