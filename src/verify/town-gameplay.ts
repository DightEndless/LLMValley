// ============================================================
// 城镇玩法验证
//
// 验证的不是「画得对不对」（那是前端的事），而是：
//   1. bot 能走到镇上
//   2. visit 工具能正确分派到 6 种店铺
//   3. 经济闭环在城镇里成立（卖作物→买种子）
//   4. 出门回头能回农场
// ============================================================

import { makeWorld, starterBag } from "../data/init-world.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { makeScriptedLLM, type ScriptedTurn } from "../ai/fake-llm.ts";
import { executeTool } from "../agent/tools.ts";
import { townPlaces, TOWN_ENTRANCE } from "../data/town.ts";
import { formatClock } from "../core/time.ts";
import type { Persona } from "../types.ts";

const PERSONA: Persona = {
  name: "测试 bot",
  background: "测试",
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

// ------------------------------------------------------------
// 第一部分：工具级测试（不跑世界，直接调工具）
// ------------------------------------------------------------
function testTools(): void {
  console.log("─".repeat(70));
  console.log("  一、visit 工具分派");
  console.log("─".repeat(70));

  const world = makeWorld({ botPersona: PERSONA });
  const bot = [...world.bots.values()][0]!;
  const gw = new GameWorld(world, { agent: makeAgentRunner({ llm: makeScriptedLLM([]) }) });

  // 逐项验证商店分派，不受单次唤醒预算限制；动作仍需有真实的起止时刻。
  const ctx = { world: gw, bot, plan: new ActionPlan(gw.time, Infinity) };

  // ---------- 跨图办事参数无效时，不先走过去 ----------
  bot.position = { map: "farm", x: 25, y: 20 };
  let r = executeTool(ctx, "visit", { place: "shop_general", action: "buy", item: "铁矿石", count: 1 });
  check("跨图 visit 买错商品时留在原地", !r.ok && bot.position.map === "farm", String(r.error ?? ""));

  // ---------- 走到镇上 ----------
  r = executeTool(ctx, "go", { place: "town" });
  check("能 go 到 town", r.ok, String(r.ok ? "到达小镇" : r.error));
  check("落地在城镇西口", bot.position.map === "town" &&
    bot.position.x === TOWN_ENTRANCE.x && bot.position.y === TOWN_ENTRANCE.y,
    `(${bot.position.x}, ${bot.position.y})`);

  // ---------- 6 种店铺都能访问 ----------
  const places = townPlaces();
  check("镇上有 6 个可交互地点", places.length === 6, `${places.length} 个`);

  // ---------- 杂货店买种子 ----------
  bot.wallet = 500;
  bot.bag = [];
  r = executeTool(ctx, "visit", {
    place: "shop_general",
    action: "buy",
    item: "Parsnip Seeds",
    count: 3,
  });
  const boughtSeeds = bot.bag.find((i) => i.id === "parsnip" && i.kind === "seed" && i.name === "防风草种子");
  check("杂货店能买种子", r.ok && boughtSeeds?.count === 3 && bot.wallet === 476, `${boughtSeeds?.count ?? 0} 个，剩 ${bot.wallet}G`);

  // ---------- 卖作物 ----------
  bot.bag.push({ id: "parsnip", name: "Parsnip", count: 5, kind: "crop" });
  const walletBefore = bot.wallet;
  r = executeTool(ctx, "visit", { place: "shop_general", action: "sell", item: "Parsnip", count: 5 });
  check("杂货店能卖作物", r.ok && bot.wallet > walletBefore, `+${bot.wallet - walletBefore}G`);

  // ---------- 百货兼售面包，旧入口仍指向同一家店 ----------
  r = executeTool(ctx, "visit", { place: "shop_bakery", action: "buy", item: "Bread", count: 2 });
  check("旧面包房 ID 可在麦金百货买面包", r.ok && r.在 === "麦金百货" && bot.bag.some((i) => i.id === "bread" && i.name === "面包" && i.count === 2), "2 个");

  r = executeTool(ctx, "visit", {
    place: "shop_bakery",
    action: "buy",
    item: "Parsnip Seeds",
    count: 1,
  });
  check("旧面包房 ID 也可在麦金百货买种子", r.ok && r.在 === "麦金百货" && boughtSeeds?.count === 4, String(r.error ?? ""));

  // ---------- 温蒂诊所（旧名仍可用） ----------
  bot.hp = 50;
  bot.wallet = 200;
  const hpBefore = bot.hp;
  r = executeTool(ctx, "visit", { place: "shop_clinic" });
  check("诊所 ID 在温蒂诊所看病回血", r.ok && bot.hp > hpBefore, `${hpBefore} → ${bot.hp}`);
  for (const place of ["草药屋", "诊所", "医院"]) {
    bot.hp = 50;
    bot.wallet = 200;
    r = executeTool(ctx, "visit", { place });
    check(`「${place}」进入治疗服务`, r.ok && bot.hp > 50, `HP ${bot.hp}`);
  }

  // ---------- 酒馆 ----------
  bot.wallet = 200;
  bot.hunger = 50;
  const hungerBefore = bot.hunger;
  r = executeTool(ctx, "visit", { place: "shop_tavern" });
  check("酒馆能坐一会儿", r.ok && bot.hunger > hungerBefore, `饱腹 ${hungerBefore} → ${bot.hunger}`);

  // ---------- 铁匠铺 / 木匠铺 ----------
  r = executeTool(ctx, "visit", { place: "shop_blacksmith" });
  check("铁匠铺可访问", r.ok, String(r.ok ? "看了看" : r.error));

  r = executeTool(ctx, "visit", { place: "shop_carpenter" });
  check("木匠铺可访问", r.ok, String(r.ok ? "聊了聊" : r.error));

  // ---------- 模糊匹配 ----------
  r = executeTool(ctx, "visit", { place: "杂货", action: "buy", item: "Parsnip Seeds", count: 1 });
  check("店名能模糊匹配", r.ok, String(r.ok ? "杂货 → 杂货店" : r.error));

  // ---------- 不存在的店 ----------
  r = executeTool(ctx, "visit", { place: "bank", action: "buy", item: "x", count: 1 });
  check("不存在的店报错", !r.ok && r.error === "镇上没有「bank」", String(r.error ?? ""));

  // ---------- 回农场 ----------
  r = executeTool(ctx, "go", { place: "farm" });
  check("能从镇上回农场", r.ok && bot.position.map === "farm", bot.position.map);
}

// ------------------------------------------------------------
// 第二部分：完整循环（跑世界，看 bot 会不会自己去镇上）
// ------------------------------------------------------------
async function testLoop(): Promise<void> {
  console.log("");
  console.log("─".repeat(70));
  console.log("  二、完整经济闭环（跑世界）");
  console.log("─".repeat(70));

  const world = makeWorld({ botPersona: PERSONA });
  const bot = [...world.bots.values()][0]!;

  // ★ 开局只给 60G，买不起几颗种子 —— 强迫它必须去镇上卖东西再买
  bot.wallet = 60;
  bot.bag = [{ id: "parsnip", name: "Parsnip", count: 8, kind: "crop" }];

  // 脚本：卖货 → 买种子 → 回农场
  const script: ScriptedTurn[] = [
    { toolCalls: [{ id: "t1", name: "go", arguments: { place: "town" } }] },
    {
      toolCalls: [
        {
          id: "t2",
          name: "visit",
          arguments: { place: "shop_general", action: "sell", item: "Parsnip", count: 8 },
        },
      ],
    },
    {
      toolCalls: [
        {
          id: "t3",
          name: "visit",
          arguments: { place: "shop_general", action: "buy", item: "Parsnip Seeds", count: 10 },
        },
      ],
    },
    { toolCalls: [{ id: "t4", name: "go", arguments: { place: "farm" } }] },
    {
      toolCalls: [
        { id: "t5", name: "done", arguments: { summary: "去镇上卖了货、买了种子", next_wake_in: 200 } },
      ],
    },
  ];

  const timeline: string[] = [];
  const gw = new GameWorld(world, {
    // ★ 只跑一轮就彻底结束（不让脚本循环重放）
    agent: makeAgentRunner({
      llm: (() => {
        let used = false;
        const inner = makeScriptedLLM(script);
        return async (req) => {
          if (used) {
            return {
              content: null,
              toolCalls: [{ id: "end", name: "done", arguments: { summary: "", next_wake_in: 720 } }],
            };
          }
          const res = await inner(req);
          // 脚本跑完（返回 done）后锁定
          if (res.toolCalls.some((c) => c.name === "done")) used = true;
          return res;
        };
      })(),
    }),
    maxDay: 1,
    onEvent: (ev) => {
      if (ev.type === "action_done") {
        timeline.push(`  ${formatClock(ev.action.startedAt)}-${formatClock(ev.action.until)}  ${ev.action.desc ?? ev.action.type}`);
      }
    },
  });

  const walletStart = bot.wallet;
  await gw.run();

  console.log("  时间线：");
  for (const t of timeline) console.log(t);

  console.log("");
  console.log(`  金币：${walletStart} → ${bot.wallet} G`);
  console.log(`  背包：${bot.bag.map((i) => `${i.name}×${i.count}`).join(", ") || "空"}`);
  console.log(`  位置：${bot.position.map}`);

  check("走完了完整循环", timeline.length >= 4, `${timeline.length} 个动作`);
  check("卖货赚到钱", bot.wallet > walletStart || bot.bag.some((i) => i.name.includes("Seeds")), "有交易");
  check("买到了种子", bot.bag.some((i) => i.name === "防风草种子"), "背包里有");
  check("回到了农舍", bot.position.map === "house", bot.position.map);
}

// ------------------------------------------------------------
async function main(): Promise<void> {
  testTools();
  await testLoop();

  console.log("");
  console.log("─".repeat(70));
  if (failures === 0) {
    console.log("  ✅ 城镇玩法闭环通过。");
  } else {
    console.log(`  ❌ ${failures} 项不通过。`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
