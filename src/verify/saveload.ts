// ============================================================
// 存档 / 读档验证
//
// 验证点：
//   1. 存 → 读 → 状态完全一致
//   2. 读档后能继续跑，时间不错位
//   3. Map / Set 序列化正确还原
// ============================================================

import { makeWorld, starterBag } from "../data/init-world.ts";
import { GameWorld } from "../core/world.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { makeFarmerLLM } from "../ai/fake-llm.ts";
import { saveToFile, loadFromFile, serializeWorld, deserializeWorld } from "../core/save.ts";
import { formatTime } from "../core/time.ts";
import type { Persona } from "../types.ts";

const PERSONA: Persona = {
  name: "存档测试",
  background: "测试存档用",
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

/** 跑指定天数 */
async function runDays(world: ReturnType<typeof makeWorld>, days: number): Promise<GameWorld> {
  const gw = new GameWorld(world, {
    agent: makeAgentRunner({ llm: makeFarmerLLM() }),
    maxDay: days,
  });
  await gw.run();
  return gw;
}

async function main(): Promise<void> {
  console.log("─".repeat(60));
  console.log("  第一段：跑 2 天");
  console.log("─".repeat(60));

  const w1 = makeWorld({ botPersona: PERSONA });
  const bot1 = [...w1.bots.values()][0]!;
  bot1.bag = starterBag().bag;

  const gw1 = await runDays(w1, 2);
  console.log(`  时间 ${formatTime(gw1.time)} · 第 ${gw1.day} 天`);
  console.log(`  金币 ${bot1.wallet} · 背包 ${bot1.bag.length} 种`);

  // ---------- 序列化往返 ----------
  console.log("");
  console.log("─".repeat(60));
  console.log("  第二段：存 → 读 → 比对");
  console.log("─".repeat(60));

  const path = saveToFile(gw1, "verify");
  console.log(`  存档写到了 ${path}`);

  const restored = loadFromFile("verify");
  const rbot = [...restored.bots.values()][0]!;

  check("时间一致", restored.time === gw1.time, formatTime(restored.time));
  check("天数一致", restored.day === gw1.day);
  check("金币一致", rbot.wallet === bot1.wallet);
  check("体力一致", Math.round(rbot.energy) === Math.round(bot1.energy));
  check("背包大小一致", rbot.bag.length === bot1.bag.length);
  check("地块数一致", restored.farm.plots.length === gw1.farm.plots.length);

  const tilledOrig = gw1.farm.plots.filter((p) => p.tilled).length;
  const tilledNew = restored.farm.plots.filter((p) => p.tilled).length;
  check("已耕格数一致", tilledOrig === tilledNew, `${tilledOrig} vs ${tilledNew}`);

  // Map / Set 还原
  check("relationships 是 Map", rbot.relationships instanceof Map);
  check("knowledge 是 Set", rbot.knowledge instanceof Set);
  check("farm.tools 是 Map", restored.farm.tools instanceof Map);
  check("bots 是 Map", restored.bots instanceof Map);
  check("tools 内容完整", restored.farm.tools.size === gw1.farm.tools.size);

  // 深比对：序列化两次应完全一样（除 savedAt）
  const a = serializeWorld(gw1);
  const b = serializeWorld(restored);
  const sameWorld = JSON.stringify({ ...a.world, queue: [] }) === JSON.stringify({ ...b.world, queue: [] });
  check("世界上半部分深度一致", sameWorld);

  // ---------- 读档后继续跑 ----------
  console.log("");
  console.log("─".repeat(60));
  console.log("  第三段：读档后继续跑 1 天");
  console.log("─".repeat(60));

  const gw2 = await runDays(restored, 3);
  console.log(`  时间 ${formatTime(gw2.time)} · 第 ${gw2.day} 天`);

  check("时间继续推进了", gw2.time > gw1.time, `${formatTime(gw1.time)} → ${formatTime(gw2.time)}`);
  check("天数增加了", gw2.day > gw1.day, `${gw1.day} → ${gw2.day}`);
  check("没有时间倒流", gw2.time >= gw1.time);

  const rbot2 = [...gw2.bots.values()][0]!;
  check("bot 还在", rbot2 !== undefined);
  check("记忆没丢", rbot2.memory.length > 0, `${rbot2.memory.length} 条`);

  console.log("");
  if (failures === 0) {
    console.log("✅ 存档系统通过。");
  } else {
    console.log(`❌ ${failures} 项不通过。`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("验证失败：", err);
  process.exitCode = 1;
});
