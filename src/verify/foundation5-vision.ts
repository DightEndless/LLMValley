import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { test } from "node:test";
import { makeAgentRunner } from "../agent/loop.ts";
import { executeTool } from "../agent/tools.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { makeLLMCaller, makeOpenAICaller, type ChatMessage, type LLMProtocol } from "../ai/llm.ts";
import { loadConfig } from "../config.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { MAP_LANDING } from "../core/navigation.ts";
import { buildTownBlueprint } from "../data/town.ts";
import { describeSceneOverview, renderScenePng, renderSceneSvg } from "../render/scene-snapshot.ts";
import { getState, startServer } from "../server/web.ts";

const idle = async () => ({ nextWakeIn: 120 });
function fixture() {
  const world = new GameWorld(makeWorld({ botPersona: {
    name: "小满", background: "", traits: [], speechStyle: "", likes: [], dislikes: [],
  } }), { agent: idle });
  return { world, bot: world.bots.values().next().value! };
}

function assertPng(png: Buffer) {
  assert.deepEqual(png.subarray(0, 8), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  assert.ok(png.length > 2048);
  assert.equal(png.readUInt32BE(16), 768);
  assert.ok([576, 718].includes(png.readUInt32BE(20)));
}

test("六张室外地图及农舍：PNG 尺寸、实际地标、农田状态、资源和居民", () => {
  const { world, bot } = fixture();
  world.farm.plots = [
    { id: "p0", area: "north_field", x: 20, y: 12, tilled: false, wateredToday: false },
    { id: "p1", area: "north_field", x: 21, y: 12, tilled: true, wateredToday: false },
    { id: "p2", area: "north_field", x: 22, y: 12, tilled: true, wateredToday: true },
    { id: "p3", area: "north_field", x: 23, y: 12, tilled: true, wateredToday: false, crop: { id: "parsnip", plantedAt: 360, stage: 2, daysWatered: 2 } },
    { id: "p4", area: "north_field", x: 24, y: 12, tilled: true, wateredToday: false, crop: { id: "parsnip", plantedAt: 360, stage: 4, daysWatered: 4 } },
  ];
  world.usedResourceNodes.add("fern_glade");
  const landmarks = {
    farm: ["农舍", "出货箱", "北侧小屋", "池塘"], town: ["麦金百货", "温蒂诊所", "语花", "广场喷泉", "公告栏"],
    beach: ["灯塔", "渔夫小屋", "海钓码头"], lake: ["渔夫小屋", "林荫栈桥"],
    forest: ["森林木屋", "蕨叶空地", "浆果灌丛"], mountain: ["矿洞入口", "铁矿山脊"], house: ["农舍（室内）", "床铺", "出门回农场"],
  } as const;
  for (const [map, names] of Object.entries(landmarks)) {
    bot.position = { ...MAP_LANDING[map as keyof typeof MAP_LANDING] };
    assertPng(renderScenePng(world, bot));
    const svg = renderSceneSvg(world, bot);
    assert.match(svg, /★ 小满/);
    for (const name of names) assert.ok(svg.includes(name), `${map}: ${name}`);
    if (map === "town") {
      const town = buildTownBlueprint();
      assert.equal((svg.match(/data-building=/g) ?? []).length, 13);
      for (const { name } of town.buildings) if (name) assert.ok(svg.includes(name));
      assert.doesNotMatch(svg, /data-marker="npc_18"/);
    }
    if (map === "farm") {
      assert.equal((svg.match(/data-plot=/g) ?? []).length, 5);
      for (const state of ["untilled", "tilled", "watered", "growing", "ready"]) assert.ok(svg.includes(`data-state="${state}"`));
      assert.match(describeSceneOverview(world, bot), /5 格，2 格有作物.*1 格成熟/);
    }
    if (map === "house") {
      assert.doesNotMatch(svg, /data-plot=/);
      assert.match(describeSceneOverview(world, bot), /室内有.*床铺.*出口.*农场/);
    }
    if (map === "forest") assert.match(describeSceneOverview(world, bot), /蕨叶空地（已采）.*浆果灌丛（可采）/);
  }
  const other = { ...bot, id: "other", name: "新居民<&" };
  world.bots.set(other.id, other);
  assert.match(renderSceneSvg(world, bot), /新居民&lt;&amp;/);
  other.position = { ...MAP_LANDING.farm };
  assert.doesNotMatch(renderSceneSvg(world, bot), /新居民/);
});

test("see 只追加工具结果和可选图片；成本、计划、记忆与缓存前缀不变", async () => {
  for (const vision of [false, true]) {
    const { world, bot } = fixture();
    const plan = new ActionPlan(world.time);
    const energy = bot.energy;
    const memory = structuredClone(bot.memory);
    const turns: ChatMessage[][] = [];
    const see = TOOL_SCHEMAS.find(({ function: fn }) => fn.name === "see")!;
    assert.deepEqual(see.function.parameters, {
      type: "object",
      properties: {
        mode: {
          type: "string",
          enum: ["2d", "3d"],
          description: "视角模式：2d（默认，标注俯视图）或 3d（玩家同款 3D 实景风景图）",
        },
      },
      required: [],
    });
    const run = makeAgentRunner({ visionEnabled: () => vision, llm: async ({ messages, tools }) => {
      assert.deepEqual(tools, TOOL_SCHEMAS.filter(t => !["shared_activity", "joint_plan", "resolve_intent", "reflect_relationship"].includes(t.function.name)));
      turns.push(structuredClone(messages));
      return { content: null, toolCalls: turns.length === 1 ? [
        { id: "see", name: "see", arguments: {} },
        { id: "look", name: "look", arguments: {} },
      ] : [] };
    } });
    await run(bot, world, plan, {});
    assert.equal(turns.length, 3);
    const [first, next, nudged] = turns;
    assert.deepEqual(nudged!.slice(0, -2), next);
    assert.match(nudged!.at(-1)!.content!, /请直接调用工具行动/);
    assert.equal(first!.length, 2);
    assert.equal(first!.some((message) => message.images), false);
    assert.deepEqual(next!.slice(0, 2), first);
    const result = JSON.parse(next![3]!.content!);
    assert.equal(result.ok, true);
    assert.equal(result.map, "farm");
    assert.equal(result.time_cost_minutes, 0);
    assert.equal(result.attachedImage, vision);
    assert.equal(plan.cursor, world.time);
    assert.equal(plan.elapsed, 0);
    assert.deepEqual(plan.actions, []);
    assert.equal(bot.energy, energy);
    assert.deepEqual(bot.memory, memory);
    assert.equal(next![4]!.toolCallId, "look");
    if (vision) {
      assert.match(result.caption, /农场/);
      assert.equal(next!.length, 6);
      const tail = next!.at(-1)!;
      assert.equal(tail.role, "user");
      assert.match(tail.content!, /刚才 see/);
      assert.equal(tail.images?.length, 1);
      assert.equal(tail.images?.[0]?.mimeType, "image/png");
      const bytes = tail.images![0]!.data;
      assert.ok(bytes instanceof Uint8Array);
      assertPng(Buffer.from(bytes));
    } else {
      assert.match(result.note, /未开启视觉/);
      assert.match(result.overview, /农场/);
      assert.equal(next!.length, 5);
      assert.ok(next!.every((message) => !message.images));
    }
  }
});

const routes = {
  "openai-compatible": "/v1/chat/completions",
  openai: "/v1/responses",
  anthropic: "/v1/messages",
  google: "/v1/models/town-test:generateContent",
} satisfies Record<LLMProtocol, string>;

function reply(protocol: LLMProtocol, see: boolean) {
  if (protocol === "openai-compatible") return {
    choices: [{
      finish_reason: see ? "tool_calls" : "stop",
      message: see ? { content: null, tool_calls: [
        { id: "see_1", type: "function", function: { name: "see", arguments: "{}" } },
      ] } : { content: "OK" },
    }], usage: { prompt_tokens: 12, completion_tokens: 3 },
  };
  if (protocol === "openai") return {
    id: "resp_1", created_at: 123, model: "town-test", status: "completed",
    output: [{ type: "message", id: "msg_1", role: "assistant", content: [{ type: "output_text", text: "OK", annotations: [] }] }],
    usage: { input_tokens: 12, output_tokens: 3, total_tokens: 15 },
  };
  if (protocol === "anthropic") return {
    id: "msg_1", type: "message", role: "assistant", model: "town-test", stop_reason: "end_turn",
    content: [{ type: "text", text: "OK" }], usage: { input_tokens: 12, output_tokens: 3 },
  };
  return { candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text: "OK" }] } }],
    usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3, totalTokenCount: 15 } };
}

function base(server: Server) {
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return `http://127.0.0.1:${address.port}`;
}

async function mockProvider(takeSnapshot = false) {
  const requests: Array<{ path: string; body: any }> = [];
  const server = createServer(async (req, res) => {
    const path = (req.url ?? "").replace(":streamGenerateContent?alt=sse",":generateContent");
    const protocol = (Object.keys(routes) as LLMProtocol[]).find((name) => routes[name] === path);
    if (!protocol) return void res.writeHead(404).end();
    req.setEncoding("utf8");
    let payload = "";
    for await (const chunk of req) payload += chunk;
    const body = JSON.parse(payload);
    requests.push({ path, body });
    const see = takeSnapshot && !body.messages.some((m: ChatMessage) => m.role === "tool");
    if(body.stream&&(protocol==="openai"||protocol==="anthropic")){
      const item={type:"message",role:"assistant",id:"msg_1",content:[]};
      const events=protocol==="openai"?[
        {type:"response.created",response:{id:"r",model:"town-test",created_at:1}},
        {type:"response.output_item.added",output_index:0,item},
        {type:"response.output_text.delta",output_index:0,item_id:item.id,content_index:0,delta:"OK",logprobs:[]},
        {type:"response.output_item.done",output_index:0,item:{...item,content:[{type:"output_text",text:"OK",annotations:[]}]}},
        {type:"response.completed",response:{...reply(protocol,false),incomplete_details:null}}
      ]:[
        {type:"message_start",message:{...reply(protocol,false),content:[],stop_reason:null}},
        {type:"content_block_start",index:0,content_block:{type:"text",text:""}},
        {type:"content_block_delta",index:0,delta:{type:"text_delta",text:"OK"}},
        {type:"content_block_stop",index:0},
        {type:"message_delta",delta:{stop_reason:"end_turn",stop_sequence:null},usage:{output_tokens:3}},
        {type:"message_stop"}
      ];
      res.writeHead(200,{"content-type":"text/event-stream"}).end(events.map(e=>"data: "+JSON.stringify(e)+"\n\n").join(""));
      return;
    }
    if(protocol==="openai-compatible"&&body.stream){
      const delta=see?{tool_calls:[{index:0,id:"see_1",type:"function",function:{name:"see",arguments:"{}"}}]}:{content:"OK"};
      const chunk={choices:[{index:0,delta,finish_reason:see?"tool_calls":"stop"}]};
      res.writeHead(200,{"content-type":"text/event-stream"}).end("data: "+JSON.stringify(chunk)+"\n\ndata: [DONE]\n\n");
      return;
    }
    if(protocol==="google"&&req.url?.includes("streamGenerateContent")){
      res.writeHead(200,{"content-type":"text/event-stream"}).end("data: "+JSON.stringify(reply(protocol,false))+"\n\n");
      return;
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(reply(protocol, see)));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { server, requests, baseURL: base(server) + "/v1", apiKey: "offline-key", model: "town-test" };
}

async function stop(server: Server) {
  await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
}

test("两种数据表示：AI SDK 四协议和原生 OpenAI 兼容请求发送同一张图", async () => {
  const { world, bot } = fixture();
  const png = renderScenePng(world, bot);
  const b64 = png.toString("base64");
  const dataURL = `data:image/png;base64,${b64}`;
  const local = await mockProvider();
  try {
    const messages: ChatMessage[] = [
      { role: "system", content: "Town rules" },
      { role: "user", content: "Where are you?" },
      { role: "assistant", content: null, toolCalls: [{ id: "see_1", name: "see", arguments: {} }] },
      { role: "tool", toolCallId: "see_1", content: '{"ok":true,"attachedImage":true}' },
      { role: "user", content: "Scene caption", images: [
        { mimeType: "image/png", data: new Uint8Array(png) },
        { mimeType: "image/png", data: b64 },
      ] }];
    for (const protocol of Object.keys(routes) as LLMProtocol[]) {
      const answer = await makeLLMCaller({ ...local, protocol })({ messages,
        tools: TOOL_SCHEMAS.filter(({ function: fn }) => fn.name === "see") });
      assert.equal(answer.content, "OK", protocol);
      const { path, body } = local.requests.at(-1)!;
      assert.equal(path, routes[protocol]);
      if (protocol === "openai-compatible") {
        assert.deepEqual(body.messages.at(-1).content, [{ type: "text", text: "Scene caption" },
          ...[dataURL, dataURL].map((url) => ({ type: "image_url", image_url: { url } }))]);
      } else if (protocol === "openai") {
        const parts = body.input.findLast((m: ChatMessage) => m.role === "user").content;
        assert.equal(parts[0].text, "Scene caption");
        assert.deepEqual(parts.slice(1).map((p: { type: string; image_url: string }) => [p.type, p.image_url]),
          [["input_image", dataURL], ["input_image", dataURL]]);
      } else if (protocol === "anthropic") {
        const parts = body.messages.at(-1).content.filter((p: { type: string }) => p.type !== "tool_result");
        assert.equal(parts[0].text, "Scene caption");
        assert.deepEqual(parts.slice(1), [b64, b64].map((data) => ({
          type: "image", source: { type: "base64", media_type: "image/png", data },
        })));
      } else {
        const parts = body.contents.at(-1).parts.filter((p: { functionResponse?: unknown }) => !p.functionResponse);
        assert.equal(parts[0].text, "Scene caption");
        assert.deepEqual(parts.slice(1), [b64, b64].map((data) => ({ inlineData: { mimeType: "image/png", data } })));
      }
    }
    assert.equal((await makeOpenAICaller(local)({ messages, tools: [] })).content, "OK");
    const legacy = local.requests.at(-1)!.body.messages.at(-1).content;
    assert.deepEqual(legacy.slice(1), [dataURL, dataURL].map((url) => ({ type: "image_url", image_url: { url } })));
    assert.equal(local.requests.length, 5);
  } finally {
    await stop(local.server);
  }
});

test("鉴权快照、CORS、配置布尔校验及下一次唤醒热切换", async () => {
  const local = await mockProvider(true);
  const prior = process.env.LLM_VISION;
  process.env.LLM_VISION = "0";
  const token = "foundation5-local";
  const origin = "http://town.test";
  let server: Server | undefined;
  try {
    assert.equal(loadConfig().llm.vision, false);
    for (const value of ["1", "true"]) {
      process.env.LLM_VISION = value;
      assert.equal(loadConfig().llm.vision, true);
    }
    process.env.LLM_VISION = "0";
    server = await startServer({ port: 0, live: false, token, corsOrigin: origin });
    const url = base(server);
    const headers = { Authorization: `Bearer ${token}` };
    const api = (path: string, init?: RequestInit) => fetch(url + path, { ...init, headers: { ...headers, ...init?.headers } });
    await (await api("/api/pause", { method: "POST" })).json();
    const { world, bot } = getState()!;
    const denied = await fetch(url + "/api/snapshot");
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get("access-control-allow-origin"), origin);
    await denied.json();
    const png = await api("/api/snapshot", { headers: { Origin: origin } });
    assert.equal(png.status, 200);
    assert.equal(png.headers.get("content-type"), "image/png");
    assert.equal(png.headers.get("cache-control"), "no-store");
    assert.equal(png.headers.get("access-control-allow-origin"), origin);
    assertPng(Buffer.from(await png.arrayBuffer()));
    const svg = await fetch(url + `/api/snapshot?format=svg&botId=${encodeURIComponent(bot.id)}&token=${token}`);
    assert.equal(svg.status, 200);
    assert.equal(svg.headers.get("content-type"), "image/svg+xml; charset=utf-8");
    assert.equal(svg.headers.get("cache-control"), "no-store");
    assert.match(await svg.text(), /<svg .+width="768"/);
    const missing = await api("/api/snapshot?botId=missing");
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).ok, false);

    const config = "/api/config/llm";
    const patch = (body: object) => api(config, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, persist: false }) });
    assert.equal((await (await api(config)).json()).vision, false);
    const invalid = await patch({ vision: "true" });
    assert.equal(invalid.status, 400);
    await invalid.json();
    const init = await patch({ protocol: "openai-compatible", mode: "live",
      baseURL: local.baseURL, apiKey: local.apiKey, model: local.model });
    assert.equal(init.status, 200);
    await init.json();
    for (const vision of [false, true, false]) {
      const update = await patch({ vision });
      assert.equal(update.status, 200);
      assert.equal((await update.json()).vision, vision);
      assert.equal((await (await api(config)).json()).vision, vision);
      const before = local.requests.length;
      await world.thinkFor(bot.id);
      assert.equal(local.requests.length, before + 3);
      const messages = local.requests.at(-1)!.body.messages;
      assert.equal(messages.some((m: { content: unknown }) => Array.isArray(m.content)), vision);
      const result = JSON.parse(messages.find((m: ChatMessage) => m.role === "tool").content);
      assert.equal(result.attachedImage, vision);
    }
  } finally {
    if (prior === undefined) delete process.env.LLM_VISION;
    else process.env.LLM_VISION = prior;
    if (server) await stop(server);
    await stop(local.server);
  }
});

test("地名自洽守门：go 返回的周末集市与镇上商铺全称均被 visit 识别", () => {
  const { world, bot } = fixture();
  world.day = 6; // 周六，周末集市营业日
  world.time = 6 * 1440 + 600; // 10:00
  bot.position = { ...MAP_LANDING.town };
  const marketGo = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "go", { place: "周末集市" });
  assert.equal(marketGo.ok, true, JSON.stringify(marketGo));
  const marketLabel = String(marketGo.到达);
  assert.equal(marketLabel, "海湾镇广场周末集市");
  const marketVisit = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "visit", { place: marketLabel, action: "browse" });
  assert.equal(marketVisit.ok, true, JSON.stringify(marketVisit));
  for (const shopName of ["麦金百货", "白石铁艺", "红砖酒馆", "语花花店", "诊所", "图书馆"]) {
    const g = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "go", { place: shopName });
    assert.equal(g.ok, true, `${shopName}: ${JSON.stringify(g)}`);
    const label = String(g.到达 ?? g.已到达);
    const v = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "visit", { place: label, action: "browse" });
    assert.doesNotMatch(String(v.error ?? ""), /镇上没有/, `${label}: ${JSON.stringify(v)}`);
  }
});

test("规划跨图移动后立刻 see 返回目标地图布局图与预计到达说明", () => {
  const { world, bot } = fixture();
  bot.position = { ...MAP_LANDING.town };
  const plan = new ActionPlan(world.time);
  const goRes = executeTool({ world, bot, plan }, "go", { place: "farm" });
  assert.equal(goRes.ok, true, JSON.stringify(goRes));
  assert.ok(typeof goRes.预计到达 === "string");
  let attached: Buffer | undefined;
  const seeRes = executeTool({ world, bot, plan }, "see", {}, (png) => { attached = png; });
  assert.equal(seeRes.ok, true, JSON.stringify(seeRes));
  assert.equal(seeRes.map, "farm");
  assert.match(String(seeRes.caption), /计划前往.*农场/);
  assertPng(attached!);
});
