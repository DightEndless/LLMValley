// ============================================================
// Plan A 专项验证：独立 NPC 模型配置 + 农场自由开垦与四连通动态田块
// ============================================================

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { test } from "node:test";
import { buildLiveContext, formatFarm } from "../agent/context.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { executeTool } from "../agent/tools.ts";
import type { ChatMessage } from "../ai/llm.ts";
import { loadConfig } from "../config.ts";
import {
  computeFarmPatches,
  isFarmTillable,
  resolveFieldPlots,
  selectNewPatchCoords,
  ensurePlotsAt,
  setPatchName,
} from "../core/farm-patches.ts";
import { archiveSaveToTrash, deserializeWorld, loadFromFile, saveExists, saveToFile, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type AgentRunner } from "../core/world.ts";
import { FARM_BUILDINGS, FARM_EXITS, FARM_HOUSE_DOOR, FARM_POND, FIELD_BOUNDS, TREES } from "../data/farm-map.ts";
import { cropById } from "../data/game-data.ts";
import { makeWorld } from "../data/init-world.ts";
import { COTTAGES } from "../data/town-life.ts";
import { getState, startServer } from "../server/web.ts";

const idle: AgentRunner = async () => ({ nextWakeIn: 120 });
const persona = {
  name: "小满",
  background: "刚搬来海湾镇",
  speechStyle: "简短",
  traits: [],
  likes: [],
  dislikes: [],
};

function setupWorld(agent = idle) {
  const raw = makeWorld({ botPersona: persona });
  raw.queue = [];
  const world = new GameWorld(raw, { agent });
  const bot = world.bots.get("bot_1")!;
  return { world, bot };
}

test("新田优先整畦，雨天一次播种32格并保留余种", () => {
  const { world, bot } = setupWorld();
  world.farm.plots = [];
  world.weather.type = "rain";
  for (const n of [8, 12, 16, 32]) {
    const coords = selectNewPatchCoords(world, { x: 15, y: 15 }, n);
    assert.equal(coords.length, n);
    const w = new Set(coords.map(p => p.x)).size;
    const h = new Set(coords.map(p => p.y)).size;
    assert.equal(w * h, n);
    assert.equal(Math.min(w,h), Math.min(4,n / 4));
    if (n !== 32) continue;
    for (const p of ensurePlotsAt(world, coords)) p.tilled = true;
    bot.position = { map: "farm", ...coords[16]! };
  }
  bot.bag = [{ id: "parsnip", name: "防风草种子", count: 35, kind: "seed" }];
  const plan = new ActionPlan(world.time);
  const result = executeTool({ world, bot, plan }, "plant", { area: "1号田", seed: "防风草", count: 32 });
  assert.ok(result.ok, String(result.error));
  assert.equal(bot.bag[0]?.count, 3);
  assert.equal(plan.cursor - world.time, 32);
  const saved = deserializeWorld(serializeWorld(world));
  assert.equal(saved.farm.plots.filter(p => p.crop?.id === "parsnip" && p.wateredToday).length, 32);
});

function serverBase(server: Server): string {
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  return `http://127.0.0.1:${addr.port}`;
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
}

type CapturedRequest = {
  headers: IncomingHttpHeaders;
  body: {
    model?: string;
    tools?: unknown[];
    messages?: ChatMessage[];
    max_tokens?: number;
    reasoning_effort?: string;
  };
};

test("1. 独立 NPC 模型配置：follow/custom 读写与探测、空白保留掩码密钥、NPC 对白路由至独立模型", async () => {
  const configPath = new URL("../../config.json", import.meta.url);
  const originalConfig = existsSync(configPath) ? readFileSync(configPath) : null;
  const prevEnvMode = process.env.LLM_NPC_MODE;
  const prevEnvDialogue = process.env.LLM_NPC_DIALOGUE;
  delete process.env.LLM_NPC_MODE;
  delete process.env.LLM_NPC_DIALOGUE;

  const mainRequests: CapturedRequest[] = [];
  const npcRequests: CapturedRequest[] = [];

  const mainMock = createServer(async (req, res) => {
    let raw = "";
    req.setEncoding("utf8");
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    mainRequests.push({ headers: req.headers, body });
    const hasTools = Array.isArray(body.tools) && body.tools.length > 0;
    const toolCalls = [
      { id: "c_talk", type: "function", function: { name: "talk", arguments: JSON.stringify({ to: ["金斯利"], text: "早上好" }) } },
      { id: "c_done", type: "function", function: { name: "done", arguments: JSON.stringify({ summary: "打完招呼" }) } },
    ];
    res.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        choices: [
          {
            finish_reason: hasTools ? "tool_calls" : "stop",
            message: hasTools ? { content: null, tool_calls: toolCalls } : { content: "主模型对白：早安呀。" },
          },
        ],
      }),
    );
  });

  const npcMock = createServer(async (req, res) => {
    let raw = "";
    req.setEncoding("utf8");
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    npcRequests.push({ headers: req.headers, body });
    if (body.stream) {
      const chunk = {choices:[{index:0,delta:{role:"assistant",content:"独立NPC模型：今天杂货铺新到了春茶。"},finish_reason:"stop"}]};
      res.writeHead(200,{"content-type":"text/event-stream"}).end("data: "+JSON.stringify(chunk)+"\n\ndata: [DONE]\n\n");
      return;
    }
    res.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: { content: "独立NPC模型：今天杂货铺新到了春茶。" },
          },
        ],
      }),
    );
  });

  mainMock.listen(0, "127.0.0.1");
  npcMock.listen(0, "127.0.0.1");
  await Promise.all([once(mainMock, "listening"), once(npcMock, "listening")]);

  const token = "plan-a-npc-token";
  const mainKey = "sk-main-secret-1111";
  const npcKey = "sk-npc-secret-9876";
  let webServer: Server | undefined;

  try {
    const origLog = console.log;
    console.log = () => {};
    try {
      webServer = await startServer({ port: 0, live: false, token });
    } finally {
      console.log = origLog;
    }
    const url = serverBase(webServer);
    const api = async (path: string, method: "GET" | "POST" = "GET", payload?: Record<string, unknown>) => {
      const res = await fetch(url + path, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: payload ? JSON.stringify(payload) : undefined,
      });
      return { status: res.status, body: await res.json() };
    };

    await api("/api/pause", "POST", {});
    const state = getState()!;
    const { world, bot } = state;
    const npc = world.npcs.get("npc_01")!;

    // 初始 GET /api/config/llm 包含 npcLlmMode 与脱敏 npcLlm
    const initial = await api("/api/config/llm");
    assert.equal(initial.status, 200);
    assert.equal(initial.body.npcLlmMode, "follow");
    assert.ok(initial.body.npcLlm && typeof initial.body.npcLlm === "object");
    assert.equal("apiKey" in initial.body.npcLlm, false);

    // 配置主模型并启用 npcAiDialogue（默认 follow）
    const setMain = await api("/api/config/llm", "POST", {
      protocol: "openai-compatible",
      mode: "live",
      baseURL: `${serverBase(mainMock)}/v1`,
      apiKey: mainKey,
      model: "main-model-v1",
      network:{proxy:"",stream:false,first:10,idle:10,total:30},
      npcAiDialogue: true,
      npcLlmMode: "follow",
      persist: false,
    });
    assert.equal(setMain.status, 200);
    assert.equal(setMain.body.npcLlmMode, "follow");

    // target="npc" 在 follow 模式下探测主模型，tools 为空、maxTokens=512
    const probeFollow = await api("/api/config/llm/test", "POST", { target: "npc" });
    assert.equal(probeFollow.status, 200);
    assert.equal(probeFollow.body.ok, true);
    assert.equal(typeof probeFollow.body.latencyMs, "number");
    assert.equal(probeFollow.body.reply, "主模型对白：早安呀。");
    assert.equal(mainRequests.length, 1);
    assert.equal(npcRequests.length, 0);
    assert.equal(mainRequests[0]!.body.tools, undefined);
    assert.equal(mainRequests[0]!.body.max_tokens, 512);

    // follow 模式下实际唤醒交谈：主模型处理 Agent 决策与 NPC 对白
    bot.position = { ...npc.position };
    bot.asleep = false;
    await world.thinkFor(bot.id);
    assert.equal(mainRequests.length, 3);
    assert.equal(npcRequests.length, 0);
    assert.equal(world.recentDialogues.at(-1)?.text, "主模型对白：早安呀。");

    // target="npc" 探测候选 custom NPC 模型（不污染运行态）
    const probeCustom = await api("/api/config/llm/test", "POST", {
      target: "npc",
      npcLlmMode: "custom",
      npcLlm: {
        protocol: "openai-compatible",
        baseURL: `${serverBase(npcMock)}/v1`,
        apiKey: npcKey,
        model: "npc-fast-v1",
        reasoningEffort: "low",
      },
    });
    assert.equal(probeCustom.status, 200);
    assert.equal(probeCustom.body.ok, true);
    assert.equal(probeCustom.body.reply, "独立NPC模型：今天杂货铺新到了春茶。");
    assert.equal(npcRequests.length, 1);
    assert.equal(npcRequests[0]!.headers.authorization, `Bearer ${npcKey}`);
    assert.equal(npcRequests[0]!.body.tools, undefined);
    assert.equal(npcRequests[0]!.body.max_tokens, 512);
    assert.equal((await api("/api/config/llm")).body.npcLlmMode, "follow", "探测接口不应改动运行态配置");

    // 保存 custom NPC 模型配置并持久化到 config.json
    const saveCustom = await api("/api/config/llm", "POST", {
      npcAiDialogue: true,
      npcLlmMode: "custom",
      npcLlm: {
        protocol: "openai-compatible",
        baseURL: `${serverBase(npcMock)}/v1`,
        apiKey: npcKey,
        model: "npc-fast-v1",
        reasoningEffort: "low",
        maxTokens: 420,
      },
      persist: true,
    });
    assert.equal(saveCustom.status, 200);
    assert.equal(saveCustom.body.npcLlmMode, "custom");
    assert.deepEqual(saveCustom.body.npcLlm, {
      protocol: "openai-compatible",
      baseURL: `${serverBase(npcMock)}/v1`,
      model: "npc-fast-v1",
      hasApiKey: true,
      apiKeyMasked: "****9876",
      reasoningEffort: "low",
      maxTokens: 420,
    });
    assert.equal("apiKey" in saveCustom.body.npcLlm, false);
    assert.ok(!JSON.stringify(saveCustom.body).includes(npcKey));

    // 验证 loadConfig 读取 config.json 与 LLM_NPC_MODE 环境变量覆盖
    const loadedDisk = loadConfig();
    assert.equal(loadedDisk.llm.npcLlmMode, "custom");
    assert.equal(loadedDisk.llm.npcLlm?.apiKey, npcKey);
    process.env.LLM_NPC_MODE = "follow";
    assert.equal(loadConfig().llm.npcLlmMode, "follow");
    delete process.env.LLM_NPC_MODE;

    // 传入空串或省略 npcLlm.apiKey 时，必须保留已保存的 NPC 密钥
    for (const npcPatch of [
      { model: "npc-fast-v2", apiKey: "" },
      { reasoningEffort: "medium" },
    ]) {
      const updated = await api("/api/config/llm", "POST", {
        npcLlmMode: "custom",
        npcLlm: npcPatch,
        persist: true,
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.npcLlm.hasApiKey, true);
      assert.equal(updated.body.npcLlm.apiKeyMasked, "****9876");
      assert.equal(updated.body.npcLlm.model, "npc-fast-v2");
      assert.equal("apiKey" in updated.body.npcLlm, false);
      const getCheck = await api("/api/config/llm");
      assert.equal(getCheck.body.npcLlm.hasApiKey, true);
      assert.equal(getCheck.body.npcLlm.apiKeyMasked, "****9876");
      assert.ok(!JSON.stringify(getCheck.body).includes(npcKey));
    }

    // 推进超过相遇冷却窗口，验证 custom 模式下 Agent 走主模型、NPC 对白走独立模型
    world.time += 65;
    bot.position = { ...npc.position };
    bot.asleep = false;
    const mainBefore = mainRequests.length;
    const npcBefore = npcRequests.length;
    await world.thinkFor(bot.id);
    assert.equal(mainRequests.length - mainBefore, 1, "主模型仅执行 Agent 工具决策");
    assert.equal(npcRequests.length - npcBefore, 1, "NPC 对白路由到独立 custom 模型");
    const lastNpcReq = npcRequests.at(-1)!;
    assert.equal(lastNpcReq.headers.authorization, `Bearer ${npcKey}`);
    assert.equal(lastNpcReq.body.model, "npc-fast-v2");
    assert.equal(lastNpcReq.body.tools, undefined);
    assert.equal(lastNpcReq.body.max_tokens, 420);
    assert.equal(world.recentDialogues.at(-1)?.text, "独立NPC模型：今天杂货铺新到了春茶。");
  } finally {
    if (prevEnvMode === undefined) delete process.env.LLM_NPC_MODE;
    else process.env.LLM_NPC_MODE = prevEnvMode;
    if (prevEnvDialogue === undefined) delete process.env.LLM_NPC_DIALOGUE;
    else process.env.LLM_NPC_DIALOGUE = prevEnvDialogue;
    if (originalConfig === null) {
      if (existsSync(configPath)) unlinkSync(configPath);
    } else {
      writeFileSync(configPath, originalConfig);
    }
    if (webServer) await closeServer(webServer);
    await Promise.all([closeServer(mainMock), closeServer(npcMock)]);
  }
});

test("2 & 3. 自由开垦、障碍禁耕、多田块编号与方位区分、按田名与编号播种/浇水/收获", () => {
  // 校验工具 schema 已开放自由字符串与 till.name
  for (const toolName of ["till", "plant", "water", "harvest"]) {
    const schema = TOOL_SCHEMAS.find((s) => s.function.name === toolName)!.function;
    const areaProp = schema.parameters.properties.area as { type?: string; enum?: unknown };
    assert.equal(areaProp.type, "string");
    assert.equal(areaProp.enum, undefined, `${toolName}.area 不应再限制为固定 3 值 enum`);
  }
  const tillSchema = TOOL_SCHEMAS.find((s) => s.function.name === "till")!.function;
  assert.equal(tillSchema.parameters.properties.name?.type, "string");

  const { world, bot } = setupWorld();
  assert.equal(world.farm.plots.length, 0);
  world.farm.obstacles = [];

  const inPresetBounds = (x: number, y: number) =>
    FIELD_BOUNDS.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);

  // 验证建筑、门口 1 格净空、池塘、树木、出入口均不可开垦
  const blockedSamples = [
    { label: "农舍建筑", x: FARM_BUILDINGS[0]!.x + 1, y: FARM_BUILDINGS[0]!.y + 1 },
    { label: "出货箱占地", x: Math.floor(FARM_BUILDINGS[1]!.x), y: Math.floor(FARM_BUILDINGS[1]!.y) },
    { label: "农舍门口", x: FARM_HOUSE_DOOR.x, y: FARM_HOUSE_DOOR.y },
    { label: "农舍门前1格净空", x: FARM_HOUSE_DOOR.x, y: FARM_HOUSE_DOOR.y + 1 },
    { label: "北侧小屋门口", x: COTTAGES[0]!.position.x, y: COTTAGES[0]!.position.y },
    { label: "池塘水域", x: FARM_POND.x + 2, y: FARM_POND.y + 2 },
    { label: "树木", x: TREES[0]!.x, y: TREES[0]!.y },
    { label: "西出入口", x: FARM_EXITS.west.x, y: FARM_EXITS.west.y },
    { label: "地图边缘", x: 1, y: 10 },
  ];
  for (const pt of blockedSamples) {
    assert.equal(isFarmTillable(world, pt.x, pt.y), false, `${pt.label} (${pt.x},${pt.y}) 不应允许开垦`);
    bot.position = { map: "farm", x: pt.x, y: pt.y };
    const refused = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "till", {
      area: "here",
      count: 2,
      name: "违建田",
    });
    assert.equal(refused.ok, false, `站在${pt.label}原地开垦应当被拒绝`);
  }
  assert.equal(world.farm.plots.length, 0, "被拒绝的开垦不应新增任何地块");
  assert.equal(computeFarmPatches(world).length, 0);

  // 在预设 330 格之外的西侧空草地 (7, 14) 自由开垦 4 格并命名为「草莓圃」
  assert.equal(inPresetBounds(7, 14), false);
  assert.equal(isFarmTillable(world, 7, 14), true);
  bot.position = { map: "farm", x: 7, y: 14 };
  const tillFirst = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "till", {
    area: "here",
    count: 4,
    name: "草莓圃",
  });
  assert.equal(tillFirst.ok, true, String(tillFirst.error));
  assert.equal(world.farm.plots.length, 4);

  const freePlots1 = world.farm.plots.filter((p) => p.area === "free");
  assert.equal(freePlots1.length, 4);
  for (const p of freePlots1) {
    assert.equal(p.tilled, true);
    assert.equal(inPresetBounds(p.x, p.y), false, `(${p.x},${p.y}) 应位于预设 330 格之外`);
    assert.equal(isFarmTillable(world, p.x, p.y), true);
  }

  let patches = computeFarmPatches(world);
  assert.equal(patches.length, 1);
  assert.equal(patches[0]!.idLabel, "1号田");
  assert.equal(patches[0]!.customName, "草莓圃");
  assert.equal(patches[0]!.displayName, "1号田「草莓圃」");
  assert.equal(patches[0]!.plots.length, 4);

  // 在另一处独立空草地（池塘西侧 31, 32，同样在预设 330 格之外）开垦第二片田
  assert.equal(inPresetBounds(31, 32), false);
  assert.equal(isFarmTillable(world, 31, 32), true);
  bot.position = { map: "farm", x: 31, y: 32 };
  const tillSecond = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "till", {
    area: "here",
    count: 4,
  });
  assert.equal(tillSecond.ok, true, String(tillSecond.error));
  assert.equal(world.farm.plots.length, 8);

  patches = computeFarmPatches(world);
  assert.equal(patches.length, 2);
  assert.equal(patches[0]!.idLabel, "1号田");
  assert.equal(patches[0]!.customName, "草莓圃");
  assert.equal(patches[1]!.idLabel, "2号田");
  assert.equal(patches[1]!.customName, undefined);
  assert.ok(patches[0]!.landmarkLabel.length > 0 && patches[1]!.landmarkLabel.length > 0);
  assert.notEqual(patches[0]!.landmarkLabel, patches[1]!.landmarkLabel, "两处独立田块应有区分度清晰的方位标签");

  // 按自定义名称「草莓圃」与田块编号「2号田」分别执行 plant / water / harvest
  const strawberry = cropById("strawberry")!;
  const parsnip = cropById("parsnip")!;
  bot.bag = [
    { id: strawberry.id, name: strawberry.seedName, count: 4, kind: "seed" },
    { id: parsnip.id, name: parsnip.seedName, count: 4, kind: "seed" },
  ];
  bot.energy = 100;

  const plant1 = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "plant", {
    area: "草莓圃",
    seed: strawberry.seedName,
    count: 4,
  });
  assert.equal(plant1.ok, true, String(plant1.error));
  assert.equal(plant1.种下了, `${strawberry.name} ×4`);

  const water1 = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "water", {
    area: "草莓圃",
  });
  assert.equal(water1.ok, true, String(water1.error));
  assert.ok(patches[0]!.plots.every((p) => p.crop?.id === strawberry.id && p.wateredToday));

  bot.energy = 100;
  const plant2 = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "plant", {
    area: "2号田",
    seed: parsnip.seedName,
    count: 4,
  });
  assert.equal(plant2.ok, true, String(plant2.error));
  assert.equal(plant2.种下了, `${parsnip.name} ×4`);

  // 上下文 formatFarm 清晰展示编号、自定义名、方位标签、待浇与已耕统计
  const farmContext = formatFarm(world);
  assert.match(farmContext, /1号田「草莓圃」（.+）：已开垦 4 格（空地 0 \/ 生长中 4 \/ 成熟 0 \/ 今日待浇 0）/);
  assert.match(farmContext, /2号田（.+）：已开垦 4 格（空地 0 \/ 生长中 4 \/ 成熟 0 \/ 今日待浇 4）.*4格没浇水/);
  assert.ok(!buildLiveContext(bot, world).includes(farmContext));
  world.time = Math.max(world.time, ...world.resourceTimeline.map(c => c.effectiveAt));
  assert.ok(buildLiveContext(bot, world).includes(farmContext));

  const water2 = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "water", {
    area: "2号田",
  });
  assert.equal(water2.ok, true, String(water2.error));
  assert.ok(patches[1]!.plots.every((p) => p.crop?.id === parsnip.id && p.wateredToday));

  // 作物成熟后分别按「草莓圃」与「2号田」收获
  for (const p of [...patches[0]!.plots, ...patches[1]!.plots]) {
    p.crop!.stage = 4;
    p.crop!.daysWatered = 10;
  }
  bot.energy = 100;
  const harvest1 = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "harvest", {
    area: "草莓圃",
  });
  assert.equal(harvest1.ok, true, String(harvest1.error));
  assert.ok(bot.bag.some((i) => i.id === strawberry.id && i.kind === "crop" && i.count >= 4));

  const harvest2 = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "harvest", {
    area: "2号田",
  });
  assert.equal(harvest2.ok, true, String(harvest2.error));
  assert.ok(bot.bag.some((i) => i.id === parsnip.id && i.kind === "crop" && i.count >= 4));

  // 按田名继续邻接扩垦，连通块保持同一田名并扩增为 6 格
  bot.energy = 100;
  const expand = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "till", {
    area: "草莓圃",
    count: 2,
  });
  assert.equal(expand.ok, true, String(expand.error));
  const afterExpand = computeFarmPatches(world);
  assert.equal(afterExpand.length, 2);
  assert.equal(afterExpand[0]!.customName, "草莓圃");
  assert.equal(afterExpand[0]!.plots.length, 6);

  // 从室内调用 till(area="new", count=4, name="晨露菜畦") 自动走出农舍找空草地新开第三片田
  bot.position = { map: "house", x: 10, y: 7 };
  bot.energy = 100;
  const fromHouse = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "till", {
    area: "new",
    count: 4,
    name: "晨露菜畦",
  });
  assert.equal(fromHouse.ok, true, String(fromHouse.error));
  const threePatches = computeFarmPatches(world);
  assert.equal(threePatches.length, 3);
  assert.ok(threePatches.some((p) => p.customName === "晨露菜畦" && p.plots.length === 4));
});

test("4. 存档与读档往返完整保留动态自由地块、作物状态与 fieldNames 自定义田名", () => {
  const { world, bot } = setupWorld();
  bot.position = { map: "farm", x: 8, y: 15 };
  assert.ok(
    executeTool({ world, bot, plan: new ActionPlan(world.time) }, "till", {
      area: "here",
      count: 4,
      name: "草莓圃",
    }).ok,
  );
  bot.position = { map: "farm", x: 31, y: 33 };
  assert.ok(
    executeTool({ world, bot, plan: new ActionPlan(world.time) }, "till", {
      area: "here",
      count: 3,
    }).ok,
  );
  const patchesBefore = computeFarmPatches(world);
  setPatchName(world, patchesBefore[1]!, "晚风菜畦");

  const parsnip = cropById("parsnip")!;
  bot.bag = [{ id: parsnip.id, name: parsnip.seedName, count: 3, kind: "seed" }];
  assert.ok(
    executeTool({ world, bot, plan: new ActionPlan(world.time) }, "plant", {
      area: "晚风菜畦",
      seed: parsnip.seedName,
      count: 3,
    }).ok,
  );

  // 内存序列化 + 磁盘槽位读写双验证
  const memRestored = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world))));
  assert.deepEqual(memRestored.farm.fieldNames, world.farm.fieldNames);

  const slot = `plan-a-${randomUUID().slice(0, 8)}`;
  try {
    saveToFile(world, slot);
    const loaded = new GameWorld(loadFromFile(slot), { agent: idle });
    const loadedBot = loaded.bots.get("bot_1")!;

    assert.equal(loaded.farm.plots.length, 7);
    assert.equal(loaded.farm.plots.filter((p) => p.area === "free").length, 7);
    assert.deepEqual(loaded.farm.fieldNames, world.farm.fieldNames);

    const loadedPatches = computeFarmPatches(loaded);
    assert.equal(loadedPatches.length, 2);
    assert.equal(loadedPatches[0]!.displayName, "1号田「草莓圃」");
    assert.equal(loadedPatches[0]!.plots.length, 4);
    assert.equal(loadedPatches[1]!.displayName, "2号田「晚风菜畦」");
    assert.equal(loadedPatches[1]!.plots.length, 3);
    assert.ok(loadedPatches[1]!.plots.every((p) => p.crop?.id === parsnip.id));

    // 读档后仍可按自定义田名直接浇水
    const waterLoaded = executeTool({ world: loaded, bot: loadedBot, plan: new ActionPlan(loaded.time) }, "water", {
      area: "晚风菜畦",
    });
    assert.equal(waterLoaded.ok, true, String(waterLoaded.error));
    assert.ok(loadedPatches[1]!.plots.every((p) => p.wateredToday));

    assert.ok(resolveFieldPlots(loaded, loadedBot, "草莓圃"));
    assert.ok(resolveFieldPlots(loaded, loadedBot, "2号田"));
  } finally {
    if (saveExists(slot)) archiveSaveToTrash(slot);
  }
});
