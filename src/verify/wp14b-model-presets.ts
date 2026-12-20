import assert from "node:assert/strict";
import test from "node:test";
import type { AgentCaller } from "../agent/loop.ts";
import { parseLLMConfig, publicLLMConfig, type RuntimeLLMConfig } from "../server/llm-config.ts";
import { resolveBotCaller, startServer } from "../server/web.ts";

function baseConfig(): RuntimeLLMConfig {
  return {
    protocol: "openai-compatible",
    baseURL: "https://api.deepseek.com/v1",
    apiKey: "sk-main-secret-1234",
    model: "deepseek-chat",
    temperature: 0.8,
    maxTokens: 2048,
    reasoningEffort: "low",
    mode: "live",
    vision: false,
    npcAiDialogue: true,
    proactiveChat: true,
    npcLlmMode: "follow",
    presets: [],
    npcPresetId: "",
    residentModels: {},
  };
}

test("模型预设：创建、脱敏、留空保留原 Key、删除预设时自动清理悬空绑定", () => {
  const cur = baseConfig();
  const created = parseLLMConfig(
    {
      persist: false,
      presets: [
        {
          id: "fast_ds",
          name: "DeepSeek 快速",
          protocol: "openai-compatible",
          baseURL: "https://api.deepseek.com/v1",
          apiKey: "sk-preset-secret-9876",
          model: "deepseek-chat",
        },
        {
          id: "reasoner",
          name: "DeepSeek 思考",
          protocol: "openai-compatible",
          baseURL: "https://api.deepseek.com/v1",
          apiKey: "sk-reason-secret-4321",
          model: "deepseek-reasoner",
        },
      ],
      npcPresetId: "fast_ds",
      residentModels: { bot_1: "reasoner", bot_2: "fast_ds" },
    },
    cur,
  );
  assert.ok(!("error" in created));
  assert.equal(created.config.presets?.length, 2);
  assert.equal(created.config.npcPresetId, "fast_ds");
  assert.deepEqual(created.config.residentModels, { bot_1: "reasoner", bot_2: "fast_ds" });

  // publicLLMConfig 绝不泄露原始 Key
  const pub = publicLLMConfig(created.config);
  assert.equal(pub.presets[0]!.hasApiKey, true);
  assert.equal(pub.presets[0]!.apiKeyMasked, "****9876");
  assert.equal("apiKey" in pub.presets[0]!, false);

  // 更新名称时留空 apiKey 应保留原 Key
  const updated = parseLLMConfig(
    {
      persist: false,
      presets: [
        {
          id: "fast_ds",
          name: "DeepSeek 极速版",
          protocol: "openai-compatible",
          baseURL: "https://api.deepseek.com/v1",
          model: "deepseek-chat",
        },
      ],
    },
    created.config,
  );
  assert.ok(!("error" in updated));
  assert.equal(updated.config.presets?.length, 1);
  assert.equal(updated.config.presets?.[0]!.apiKey, "sk-preset-secret-9876");
  // reasoner 被删后，bot_1 绑定应自动清理，bot_2 仍保留 fast_ds
  assert.deepEqual(updated.config.residentModels, { bot_2: "fast_ds" });
  assert.equal(updated.config.npcPresetId, "fast_ds");
});

test("多居民模型路由：resolveBotCaller 按居民独立绑定切换模型，未绑定则跟随主模型", () => {
  const cfg: RuntimeLLMConfig = {
    ...baseConfig(),
    presets: [
      {
        id: "r1",
        name: "推理模型",
        protocol: "openai-compatible",
        baseURL: "https://api.deepseek.com/v1",
        apiKey: "sk-r1-1111",
        model: "deepseek-reasoner",
      },
    ],
    residentModels: { bot_2: "r1" },
  };
  const defaultCaller: AgentCaller = async () => ({ content: "default", toolCalls: [] });

  const b1 = resolveBotCaller(cfg, { id: "bot_1", modelPresetId: "r1" }, defaultCaller);
  assert.equal(b1.model, "deepseek-reasoner");
  assert.equal(b1.presetId, "r1");
  assert.notEqual(b1.caller, defaultCaller);

  const b2 = resolveBotCaller(cfg, { id: "bot_2" }, defaultCaller);
  assert.equal(b2.model, "deepseek-reasoner");
  assert.equal(b2.presetId, "r1");

  const b3 = resolveBotCaller(cfg, { id: "bot_3" }, defaultCaller);
  assert.equal(b3.model, "deepseek-chat");
  assert.equal(b3.presetId, "");
  assert.equal(b3.caller, defaultCaller);
});

test("HTTP 接口：/api/config/llm 支持返回当前居民并热更新预设与分配（persist=false）", async () => {
  const srv = await startServer({ port: 0, live: false, startPaused: true });
  const addr = srv.address();
  assert.ok(addr && typeof addr === "object");
  const base = `http://127.0.0.1:${addr.port}`;
  try {
    const getRes = await fetch(`${base}/api/config/llm`);
    assert.equal(getRes.status, 200);
    const initial = (await getRes.json()) as {
      ok: boolean;
      residents: Array<{ id: string; name: string; modelPresetId: string }>;
    };
    assert.equal(initial.ok, true);
    assert.ok(Array.isArray(initial.residents) && initial.residents.length >= 1);
    const botId = initial.residents[0]!.id;

    const postRes = await fetch(`${base}/api/config/llm`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        persist: false,
        presets: [
          {
            id: "test_p1",
            name: "测试预设",
            protocol: "openai-compatible",
            baseURL: "https://api.deepseek.com/v1",
            apiKey: "sk-test-0000",
            model: "deepseek-reasoner",
          },
        ],
        npcPresetId: "test_p1",
        residentModels: { [botId]: "test_p1" },
      }),
    });
    assert.equal(postRes.status, 200);
    const saved = (await postRes.json()) as {
      ok: boolean;
      npcPresetId: string;
      presets: Array<{ id: string; apiKeyMasked: string; apiKey?: string }>;
      residents: Array<{ id: string; modelPresetId: string }>;
    };
    assert.equal(saved.ok, true);
    assert.equal(saved.npcPresetId, "test_p1");
    assert.equal(saved.presets[0]!.apiKeyMasked, "****0000");
    assert.equal(saved.presets[0]!.apiKey, undefined);
    assert.equal(saved.residents.find((r) => r.id === botId)?.modelPresetId, "test_p1");
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});
