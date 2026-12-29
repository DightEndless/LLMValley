import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { summarizeUsageFromLogs } from "../server/usage-stats.ts";
import { translateReasoning } from "../server/translator.ts";
import { getState, startServer } from "../server/web.ts";

test("在线翻译失败时不跨服务转发，中文不发出请求", async t => {
  const destinations: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    destinations.push(new URL(url).hostname);
    throw new Error("offline");
  });
  await translateReasoning("今天该收菜了");
  assert.equal(destinations.length, 0);
  assert.equal((await translateReasoning("I will check the crops this morning.")).ok, false);
  assert.deepEqual(destinations, ["cn.bing.com"]);
});

test("WP-14: summarizeUsageFromLogs 准确汇总居民与模型 Token、缓存命中率及估算费用，且容忍坏行", () => {
  const dir = mkdtempSync(join(tmpdir(), "lv-wp14-usage-"));
  try {
    const logPath = join(dir, "session-2026-12-03T12-00-00.jsonl");
    const lines = [
      JSON.stringify({
        type: "llm_call",
        slot: "farm", ts: "2026-12-10T00:00:00Z",
        botId: "bot_1",
        botName: "阿策",
        model: "deepseek-chat",
        response: { usage: { promptTokens: 1_000_000, cachedPromptTokens: 900_000, completionTokens: 100_000 } },
      }),
      "{broken-json-line",
      JSON.stringify({
        type: "npc_dialogue",
        botId: "npc",
        botName: "NPC 对话",
        model: "deepseek-chat",
        response: { usage: { promptTokens: 500_000, cachedPromptTokens: 400_000, completionTokens: 50_000 } },
      }),
    ];
    writeFileSync(logPath, lines.join("\n"), "utf8");

    assert.equal(summarizeUsageFromLogs(dir, "deepseek_standard", 20, undefined, {slot:"farm"}).total.calls, 1);
    assert.equal(summarizeUsageFromLogs(dir, "deepseek_standard", 20, undefined, {since:Date.UTC(2026,11,11)}).total.calls, 0);
    const std = summarizeUsageFromLogs(dir, "deepseek_standard");
    assert.equal(std.ok, true);
    assert.equal(std.total.calls, 2);
    assert.equal(std.total.promptTokens, 1_500_000);
    assert.equal(std.total.cachedPromptTokens, 1_300_000);
    assert.equal(std.total.uncachedPromptTokens, 200_000);
    assert.equal(std.total.completionTokens, 150_000);
    // 0.2M * 2 + 1.3M * 0.5 + 0.15M * 8 = 0.4 + 0.65 + 1.2 = 2.25 RMB
    assert.equal(std.total.estimatedCost, 2.25);
    assert.equal(std.byResident.length, 2);
    assert.equal(std.byResident[0]!.botName, "阿策");

    const off = summarizeUsageFromLogs(dir, "deepseek_offpeak");
    assert.equal(off.total.estimatedCost, 1.125);

    const custom = summarizeUsageFromLogs(dir, "custom", 20, {
      symbol: "$",
      inputPerM: 5,
      cachedInputPerM: 1,
      outputPerM: 10,
    });
    assert.equal(custom.preset.id, "custom");
    assert.equal(custom.preset.symbol, "$");
    // 0.2M * 5 + 1.3M * 1 + 0.15M * 10 = 1.0 + 1.3 + 1.5 = 3.8
    assert.equal(custom.total.estimatedCost, 3.8);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("用量覆盖区分零值、未回报、外部返回，排除失败和重复快照", () => {
  const dir = mkdtempSync(join(tmpdir(), "lv-coverage-"));
  try {
    const rows = [
      {type:"llm_call", botId:"a", model:"demo", response:{}},
      {type:"llm_call", botId:"b", model:"demo", response:{usage:{promptTokens:0, completionTokens:0}}},
      {type:"driver_result", botId:"c", model:"agent", ok:true},
      {type:"driver_result", botId:"c", model:"agent", ok:false},
      {type:"usage_totals", totals:{calls:1}},
    ];
    writeFileSync(join(dir,"session-demo.jsonl"), rows.map(r=>JSON.stringify(r)).join("\n"));
    const report = summarizeUsageFromLogs(dir);
    assert.equal(report.total.calls,1);
    assert.equal(report.total.missingUsage,1);
    assert.equal(report.total.externalResults,1);
    assert.equal(report.byResident.find(r=>r.botId==="a")?.missingUsage,1);
    assert.equal(report.byModel.find(r=>r.model==="demo")?.calls,1);
    assert.equal(report.sessions[0]?.externalResults,1);
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});

test("WP-14: GET /api/usage 与 POST /api/control/shutdown 接口端到端可用", async () => {
  const srv = await startServer({ port: 0, live: false, startPaused: true });
  const addr = srv.address();
  assert.ok(addr && typeof addr === "object");
  const base = `http://127.0.0.1:${addr.port}`;

  const usageRes = await fetch(`${base}/api/usage?pricing=deepseek_offpeak`);
  assert.equal(usageRes.status, 200);
  const usageData = (await usageRes.json()) as { ok: boolean; preset: { id: string }; presets: unknown[] };
  assert.equal(usageData.ok, true);
  assert.equal(usageData.preset.id, "deepseek_offpeak");
  assert.equal(usageData.presets.length, 3);

  const customRes = await fetch(`${base}/api/usage?pricing=custom&symbol=$&in=3&cached=0.5&out=12`);
  assert.equal(customRes.status, 200);
  const customData = (await customRes.json()) as {
    ok: boolean;
    preset: { id: string; symbol: string; inputPerM: number; cachedInputPerM: number; outputPerM: number };
  };
  assert.equal(customData.ok, true);
  assert.equal(customData.preset.id, "custom");
  assert.equal(customData.preset.symbol, "$");
  assert.equal(customData.preset.inputPerM, 3);
  assert.equal(customData.preset.cachedInputPerM, 0.5);
  assert.equal(customData.preset.outputPerM, 12);

  const session = getState()!;
  const limit = (calls: number | null, slot = session.currentSlot) =>
    fetch(base+"/api/usage/allowance", {method:"POST", body: JSON.stringify({slot,calls})});
  assert.equal((await limit(1)).status, 409);
  session.started = true;
  try {
    assert.equal((await limit(1, "different-slot")).status, 409);
    assert.equal((await limit(-1)).status, 400);
    assert.ok((await limit(1)).ok);
    let count = 0;
    session.llmConfig.mode = "live";
    session.llmConfig.npcAiDialogue = false;
    session.activeCallerRef.current = async () => {
      count++;
      return {content:null, toolCalls:[{id:"limit",name:"look",arguments:{}}]};
    };
    session.running = true;
    await session.world.thinkFor(session.bot.id);
    assert.equal(count, 1);
    assert.equal(session.callAllowance, 0);
    assert.equal(session.running, false);
    assert.equal((await fetch(base+"/api/resume",{method:"POST"})).status, 409);
    assert.ok((await limit(null)).ok);
    assert.equal(session.callAllowance, undefined);
  } finally {
    session.started = false;
    session.running = false;
    session.llmConfig.mode = "fake";
  }

  const shutRes = await fetch(`${base}/api/control/shutdown`, { method: "POST" });
  assert.equal(shutRes.status, 200);
  const shutData = (await shutRes.json()) as { ok: boolean; message: string };
  assert.equal(shutData.ok, true);
  assert.match(shutData.message, /关闭/);

  // Wait briefly for server.close() triggered by requestShutdown
  await new Promise((r) => setTimeout(r, 300));
});
