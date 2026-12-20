// ============================================================
// 外观存档验证
//
// 验证的不是「前端画得对不对」，而是「存档会不会丢/崩」：
//   1. 默认外观能建出来
//   2. 存 → 读 → 完全一致（含嵌套的 stretch / outfit / features）
//   3. 旧存档（没有 appearance）能读出默认值
//   4. 坏数据能被修正而不是让存档崩掉
//   5. 前端加新字段，后端原样保留
// ============================================================

import {
  defaultAppearance,
  validateAppearance,
  normalizeAppearance,
  migrateAppearance,
  APPEARANCE_VERSION,
  type StoredAppearance,
} from "../character/appearance.ts";
import { makeWorld, starterBag } from "../data/init-world.ts";
import { GameWorld } from "../core/world.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { makeFarmerLLM } from "../ai/fake-llm.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import type { Persona } from "../types.ts";

const PERSONA: Persona = {
  name: "小鱼",
  background: "测试",
  traits: [],
  speechStyle: "",
  likes: [],
  dislikes: [],
  gender: "female",
};

let failures = 0;
function check(label: string, pass: boolean, detail = ""): void {
  console.log(`${pass ? "✅" : "❌"} ${label}${detail ? `  → ${detail}` : ""}`);
  if (!pass) failures++;
}

async function main(): Promise<void> {
  console.log("─".repeat(70));
  console.log("  一、默认外观与校验");
  console.log("─".repeat(70));

  const def = defaultAppearance();
  check("默认外观有版本号", def.__version === APPEARANCE_VERSION, `v${def.__version}`);
  check("默认外观是 human", def.body === "human");
  check("默认外观能通过校验", validateAppearance(def).ok);

  // ---------- 坏数据 ----------
  console.log("");
  console.log("  坏数据处理：");

  const bad1 = validateAppearance(null);
  check("null 被拒绝", !bad1.ok, bad1.issues[0]?.message ?? "");

  const bad2 = validateAppearance({ body: "dragon" });
  check("未知 body 被拒绝", !bad2.ok, bad2.issues[0]?.message ?? "");

  const bad3 = validateAppearance({ stretch: { height: 999 } });
  check("拉伸超范围被拒绝", !bad3.ok, bad3.issues[0]?.message ?? "");

  const bad4 = validateAppearance({ skin: "not-a-color" });
  check("非法颜色被拒绝", !bad4.ok, bad4.issues[0]?.message ?? "");

  // ---------- 归一化 ----------
  console.log("");
  console.log("  归一化：");

  const partial = normalizeAppearance({ skin: "#ff0000" });
  check("只传 skin 也能补全", partial.body === "human" && partial.skin === "#ff0000", "补了 body");
  check("归一化后 stretch 完整", Object.keys(partial.stretch as object).length === 9);

  const partialStretch = normalizeAppearance({ stretch: { height: 1.2 } });
  const ps = partialStretch.stretch as Record<string, number>;
  check(
    "只传一个拉伸项，其余用默认",
    ps.height === 1.2 && ps.shoulder === 1 && ps.legLength === 1,
    `height=${ps.height}`,
  );

  const badClamp = normalizeAppearance({ stretch: { height: 99 } });
  check(
    "超范围的拉伸被夹紧",
    (badClamp.stretch as Record<string, number>).height === 2,
    "99 → 2",
  );

  // ---------- 前向兼容 ----------
  const futureField = normalizeAppearance({
    ...def,
    futureSlot: "new_hat_2027",
    neckAcc: ["scarf", "medal"],
  });
  check(
    "未来字段原样保留",
    (futureField as Record<string, unknown>).futureSlot === "new_hat_2027",
  );
  check(
    "多选配饰数组保留",
    Array.isArray((futureField as Record<string, unknown>).neckAcc),
  );

  // ---------- 版本迁移 ----------
  console.log("");
  console.log("  版本迁移：");

  const v0 = migrateAppearance({ body: "human", skin: "#123456" });
  check("无版本号的旧数据被升到 v1", v0.__version === 1);
  check("旧数据的字段保留", v0.skin === "#123456");

  const v0empty = migrateAppearance(undefined);
  check("undefined 迁移成默认外观", v0empty.__version === 1 && v0empty.body === "human");

  // ============================================================
  // 二、存档往返
  // ============================================================
  console.log("");
  console.log("─".repeat(70));
  console.log("  二、存档往返");
  console.log("─".repeat(70));

  const customAppearance: StoredAppearance = {
    ...defaultAppearance(),
    gender: "machine",
    body: "orca",
    worldHeight: 1.4,
    skin: "#8ecae6",
    outfit: {
      hairStyle: "whale_short",
      hairColor: "#1d4e89",
      neckAcc: ["scarf"],
    },
  };

  const world = makeWorld({
    botPersona: PERSONA,
    botAppearance: customAppearance,
  });
  const bot = [...world.bots.values()][0]!;
  bot.bag = starterBag().bag;

  check("世界创建时外观生效", bot.appearance.body === "orca", String(bot.appearance.body));
  check("性别标签生效", bot.persona.gender === "machine", String(bot.persona.gender));

  // 跑一天
  const gw = new GameWorld(world, {
    agent: makeAgentRunner({ llm: makeFarmerLLM() }),
    maxDay: 1,
  });
  await gw.run();

  // 序列化往返
  const payload = serializeWorld(gw);
  const restored = deserializeWorld(payload);
  const rbot = [...restored.bots.values()][0]!;

  check("外观存下来了", rbot.appearance !== undefined);
  check("body 一致", rbot.appearance.body === "orca", String(rbot.appearance.body));
  check("gender 一致", rbot.appearance.gender === "machine");
  check("worldHeight 一致", rbot.appearance.worldHeight === 1.4, String(rbot.appearance.worldHeight));
  check("skin 一致", rbot.appearance.skin === "#8ecae6");

  const rOutfit = rbot.appearance.outfit as Record<string, unknown>;
  check("outfit.hairStyle 一致", rOutfit.hairStyle === "whale_short");
  check("outfit.hairColor 一致", rOutfit.hairColor === "#1d4e89");
  check("outfit 多选数组一致", Array.isArray(rOutfit.neckAcc));

  // 深度比对
  const before = JSON.stringify(bot.appearance);
  const after = JSON.stringify(rbot.appearance);
  check("外观深度完全一致", before === after);

  // ============================================================
  // 三、旧存档兼容
  // ============================================================
  console.log("");
  console.log("─".repeat(70));
  console.log("  三、旧存档（没有 appearance 字段）");
  console.log("─".repeat(70));

  const oldPayload = structuredClone(payload);
  for (const b of oldPayload.world.bots) {
    Reflect.deleteProperty(b, "appearance");
  }

  const oldRestored = deserializeWorld(oldPayload);
  const oldBot = [...oldRestored.bots.values()][0]!;

  check("旧存档能读出来", oldBot !== undefined);
  check("旧存档自动补默认外观", oldBot.appearance !== undefined && oldBot.appearance.body === "human");
  check("补的外观有版本号", oldBot.appearance.__version === 1);

  // ============================================================
  // 四、损坏数据不会让存档崩
  // ============================================================
  console.log("");
  console.log("─".repeat(70));
  console.log("  四、损坏数据容错");
  console.log("─".repeat(70));

  const brokenPayload = structuredClone(payload);
  for (const b of brokenPayload.world.bots) {
    Object.assign(b, { appearance: { body: 12345, stretch: "garbage" } });
  }

  let crash = false;
  let brokenBot: unknown = null;
  try {
    const br = deserializeWorld(brokenPayload);
    brokenBot = [...br.bots.values()][0];
  } catch {
    crash = true;
  }

  check("损坏外观不会让读档崩溃", !crash);
  check(
    "损坏外观被修成默认值",
    brokenBot !== null && (brokenBot as { appearance: StoredAppearance }).appearance.body === "human",
  );

  // ============================================================
  console.log("");
  console.log("─".repeat(70));
  if (failures === 0) {
    console.log("  ✅ 外观存档系统通过。");
  } else {
    console.log(`  ❌ ${failures} 项不通过。`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
