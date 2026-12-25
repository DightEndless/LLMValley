import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { join } from "node:path";
import { test } from "node:test";
import { makeLLMCaller, type ChatMessage, type LLMProtocol } from "../ai/llm.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { defaultAppearance } from "../character/appearance.ts";
import { archiveSaveToTrash, saveExists, serializeWorld } from "../core/save.ts";
import { starterBag } from "../data/init-world.ts";
import { getState, startServer } from "../server/web.ts";
import { requestLocal, subscribeTimeline } from "./http.ts";

const token = "foundation4-web-token";
const key = "foundation4-provider-test-key";
const auth = { Authorization: `Bearer ${token}` };
import { userData } from "../user-data.ts";
const configPath = join(userData,"config.json");
const tools = [TOOL_SCHEMAS[0]!];
const messages: ChatMessage[] = [{ role: "system", content: "Town rules" }, { role: "user", content: "Look around" }];

function port(server: Server): number {
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return address.port;
}

function close(server: Server) {
  return new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
}

function api(server: Server) {
  return async (path: string, method = "GET", body?: unknown) => {
    const reply = await requestLocal(port(server), path, method, body, auth);
    return { status: reply.status, body: JSON.parse(reply.body) };
  };
}

test("多存档：创建、自定义居民、拒绝忙时切换、保存/加载、SSE、兼容端点与归档", async () => {
  const suffix = randomUUID().slice(0, 8);
  const slot = `春日-${suffix}`;
  const copy = `副本-${suffix}`;
  const corrupt = `bad-${suffix}`;
  const gate = Promise.withResolvers<void>();
  const server = await startServer({ port: 0, live: false, token, agent: async () => {
    await gate.promise;
    return { nextWakeIn: 60 };
  } });
  const call = api(server);
  const state = getState()!;
  const stream = subscribeTimeline(port(server), `/api/timeline?token=${token}`);
  try {
    assert.equal((await requestLocal(port(server), "/api/saves")).status, 401);
    await stream.next((frame) => frame.thinking === true);
    assert.equal((await call("/api/saves/save", "POST", { slot: "../evil" })).status, 400);
    for (const action of ["save", "new", "load"]) {
      assert.equal((await call(`/api/saves/${action}`, "POST", { slot })).status, 409);
    }
    await call("/api/pause", "POST");
    gate.resolve();
    await stream.next((frame) => frame.thinking === false && frame.running === false);
    assert.equal((await call("/api/saves", "GET")).body.currentSlot, "web");
    assert.equal((await call("/api/saves/load", "POST", { slot })).status, 404);

    mkdirSync(join(userData,"saves"),{recursive:true});
    writeFileSync(join(userData,"saves",corrupt+".json"), "{", { flag: "wx" });
    const appearance = { ...defaultAppearance(), gender: "machine" as const };
    assert.deepEqual(await call("/api/saves/new", "POST", {
      slot, residentName: "阿禾", background: "镇上长大", traits: ["好奇"], speechStyle: "简短",
      likes: ["春天"], dislikes: ["下雨"], appearance,
    }), { status: 200, body: { ok: true, slot, day: 1, season: "spring" } });
    assert.equal((await call("/api/saves/new", "POST", { slot })).status, 409);
    const list = (await call("/api/saves")).body;
    assert.equal(list.currentSlot, slot);
    assert.deepEqual(list.saves.find((entry: { slot: string }) => entry.slot === slot)?.bots, ["阿禾"]);
    assert.ok(!list.saves.some((entry: { slot: string }) => entry.slot === corrupt));
    assert.equal((await call("/api/saves/load", "POST", { slot: corrupt })).status, 422);
    assert.deepEqual(state.bot.bag, starterBag().bag);
    assert.equal(state.bot.persona.gender, "machine");
    assert.equal(state.bot.persona.speechStyle, "简短");
    await stream.next((frame) => frame.time === state.world.time);

    state.world.time += 7;
    state.bot.wallet = 731;
    state.world.farm.plots = [{ id: "nf_0", area: "north_field", x: 20, y: 12, tilled: true, wateredToday: false }];
    const saved = await call("/api/saves/save", "POST", { slot: copy });
    assert.equal(saved.status, 200);
    const expected = JSON.parse(readFileSync(saved.body.path, "utf8")).world;
    assert.equal((await call("/api/saves")).body.saves.find((entry: { slot: string }) => entry.slot === copy)?.savedAt, saved.body.savedAt);
    assert.ok((await call("/api/save", "POST")).body.path.endsWith(join("saves", `${copy}.json`)));
    state.world.time += 5;
    state.bot.wallet = 1;
    state.recentActions.push({ at: 360, botId: state.bot.id, type: "water", desc: "old" });
    assert.equal((await call("/api/saves/load", "POST", { slot: copy })).status, 200);
    assert.deepEqual(JSON.parse(JSON.stringify(serializeWorld(state.world).world)), expected);
    assert.equal(state.bot, state.world.bots.get(state.bot.id));
    assert.equal(state.recentActions.length, 0);
    await stream.next((frame) => frame.time === expected.time && frame.running === false);

    const removed = await call("/api/saves/delete", "POST", { slot: copy });
    assert.equal(removed.status, 200);
    assert.match(removed.body.archivedTo, /废纸篓[/\\]\d{4}-\d{2}-\d{2}-save-delete[/\\]/);
    assert.ok(existsSync(removed.body.archivedTo));
    assert.equal(saveExists(copy), false);
    assert.equal((await call("/api/saves/delete", "POST", { slot: copy })).status, 404);
  } finally {
    gate.resolve();
    stream.close();
    await close(server);
    for (const name of [slot, copy, corrupt]) if (saveExists(name)) archiveSaveToTrash(name);
  }
});

type ModelRequest = { path: string; headers: IncomingHttpHeaders; body: Record<string, any> };
const protocols = ["openai-compatible", "anthropic", "google", "openai"] as const;
const paths: Record<LLMProtocol, string> = {
  "openai-compatible": "/v1/chat/completions",
  anthropic: "/v1/messages",
  google: "/v1/models/town-test:generateContent",
  openai: "/v1/responses",
};
const args = { area: "farm" };
const resultText = '{"ok":true,"field":"spring"}';

function modelReply(protocol: LLMProtocol, useTool: boolean, text: string) {
  switch (protocol) {
    case "openai-compatible":
      return { choices: [{ finish_reason: useTool ? "tool_calls" : "stop",
        message: { content: text, ...(useTool ? { tool_calls: [{ id: "call_1", type: "function",
          function: { name: "look", arguments: JSON.stringify(args) } }] } : {}) } }],
        usage: { prompt_tokens: 12, completion_tokens: 3 } };
    case "anthropic":
      return { type: "message", id: "msg_1", model: "town-test", stop_reason: useTool ? "tool_use" : "end_turn",
        content: [{ type: "text", text }, ...(useTool ? [{ type: "tool_use", id: "call_1", name: "look", input: args }] : [])],
        usage: { input_tokens: 12, output_tokens: 3 } };
    case "google":
      return { candidates: [{ finishReason: "STOP", content: { role: "model", parts: [
        { text }, ...(useTool ? [{ functionCall: { name: "look", args }, thoughtSignature: "local-signature" }] : []),
      ] } }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3, totalTokenCount: 15 } };
    case "openai":
      return { id: "resp_1", created_at: 123, model: "town-test", status: "completed",
        output: [
          { type: "message", id: "msg_1", role: "assistant", content: [{ type: "output_text", text, annotations: [] }] },
          ...(useTool ? [{ type: "function_call", id: "fc_1", call_id: "call_1", name: "look", arguments: JSON.stringify(args) }] : []),
        ],
        usage: { input_tokens: 12, output_tokens: 3, total_tokens: 15 } };
  }
}

async function mockModel() {
  const requests: ModelRequest[] = [];
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const path = req.url ?? "";
    requests.push({ path, body, headers: req.headers });
    const protocol = protocols.find((name) => paths[name] === path);
    if (!protocol) return void res.writeHead(404).end();
    if (body.model === "reject-me") {
      return void res.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ error: { message: key } }));
    }
    const serialized = JSON.stringify(body);
    const useTool = serialized.includes("Look around") && !serialized.includes("spring");
    res.writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify(modelReply(protocol, useTool, useTool ? "Checking" : "OK")));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, requests, baseURL: `http://127.0.0.1:${port(server)}/v1` };
}

function assertProviderRequest(req: ModelRequest, protocol: LLMProtocol) {
  assert.equal(req.path, paths[protocol]);
  if (protocol === "google") assert.equal(req.headers["x-goog-api-key"], key);
  else if (protocol === "anthropic") {
    assert.equal(req.headers["x-api-key"], key);
    assert.ok(req.headers["anthropic-version"]);
  } else assert.equal(req.headers.authorization, `Bearer ${key}`);
  if (protocol !== "google") assert.equal(req.body.model, "town-test");
}

test("AI SDK 四协议离线往返：请求头、工具 schema、文本、用量和工具结果续轮", async () => {
  const { server, baseURL, requests } = await mockModel();
  try {
    for (const protocol of protocols) {
      const caller = makeLLMCaller({ protocol, baseURL, apiKey: key, model: "town-test", network:{proxy:"",stream:false,first:10,idle:10,total:30}, });
      const first = await caller({ messages, tools });
      assert.equal(first.content, "Checking", protocol);
      assert.deepEqual([first.usage?.promptTokens,first.usage?.completionTokens],[12,3],protocol);
      const [toolCall] = first.toolCalls;
      assert.ok(toolCall?.id, protocol);
      assert.deepEqual({ name: toolCall.name, arguments: toolCall.arguments }, { name: "look", arguments: args }, protocol);
      const request = requests.at(-1)!;
      assertProviderRequest(request, protocol);
      assert.match(JSON.stringify(request.body.tools), /"name":"look"/);
      if (protocol === "anthropic") assert.deepEqual(request.body.system[0].cache_control, { type: "ephemeral" });
      const second = await caller({ messages: [...messages, { role: "assistant", content: first.content, toolCalls: first.toolCalls },
        { role: "tool", content: resultText, toolCallId: toolCall.id }], tools });
      assert.equal(second.content, "OK", protocol);
      assert.deepEqual(second.toolCalls, [], protocol);
      const last = requests.at(-1)!;
      assert.match(JSON.stringify(last.body), /spring/);
      if (protocol === "google") assert.match(JSON.stringify(last.body), /local-signature/);
    }
    assert.equal(requests.length, 8, "每次生成只调用模型一次，SDK 不执行 DES 工具");
  } finally {
    await close(server);
  }
});

test("运行时热切换：保留密钥、探测不提交、下一次唤醒走新模型", async () => {
  const { server: model, baseURL, requests } = await mockModel();
  const original = existsSync(configPath) ? readFileSync(configPath) : null;
  const server = await startServer({ port: 0, live: false, token });
  const call = api(server);
  try {
    await call("/api/pause", "POST");
    const state = getState()!;
    const world = state.world;
    assert.equal((await requestLocal(port(server), "/api/config/llm")).status, 401);
    assert.equal((await call("/api/config/llm")).body.mode, "fake");
    assert.equal((await call("/api/config/llm/test", "POST")).body.reply, "OK");
    assert.equal(requests.length, 0);
    for (const [i, protocol] of protocols.entries()) {
      const mode = i % 2 === 0 ? "live" : "hybrid";
      const update = await call("/api/config/llm", "POST", {
        protocol, mode, baseURL, model: "town-test", apiKey: i === 0 ? key : "", persist: false,
        maxTokens: 8192 + i, reasoningEffort: "medium",
        network:{proxy:"",stream:false,first:10,idle:10,total:30},
      });
      assert.equal(update.status, 200);
      assert.equal(update.body.protocol, protocol);
      assert.equal(update.body.mode, mode);
      assert.equal(update.body.maxTokens, 8192 + i);
      assert.equal(update.body.reasoningEffort, "medium");
      const running = (await call("/api/config/llm")).body;
      assert.equal(running.maxTokens, 8192 + i);
      assert.equal(running.reasoningEffort, "medium");
      assert.equal(state.live, true);
      assert.equal(state.world, world);
      assert.equal(update.body.hasApiKey, true);
      assert.equal(update.body.apiKeyMasked, "****-key");
      assert.equal("apiKey" in update.body, false);
      const probe = await call("/api/config/llm/test", "POST", { maxTokens: 2000, reasoningEffort: "low" });
      assert.equal(probe.body.ok, true, protocol+":"+JSON.stringify(probe.body));
      assert.equal(probe.body.reply, "OK");
      const request = requests.at(-1)!;
      assertProviderRequest(request, protocol);
      assert.ok(!Object.hasOwn(request.body, "tools"));
      assert.equal(request.body.max_tokens ?? request.body.max_output_tokens ?? request.body.generationConfig?.maxOutputTokens, 1024);
      if (protocol === "openai-compatible") assert.equal(request.body.reasoning_effort, "low");
      if (protocol === "google") assert.equal(request.body.generationConfig.thinkingConfig.thinkingBudget, 256);
      const afterProbe = (await call("/api/config/llm")).body;
      assert.equal(afterProbe.maxTokens, running.maxTokens);
      assert.equal(afterProbe.reasoningEffort, running.reasoningEffort);
    }
    assert.equal((await call("/api/config/llm", "POST", { mode: "full" })).status, 400);
    assert.equal((await call("/api/config/llm/test", "POST", { protocol: "wrong" })).status, 400);
    for (const endpoint of ["/api/config/llm", "/api/config/llm/test"]) {
      for (const patch of [{ maxTokens: 63 }, { maxTokens: 131073 }, { maxTokens: 1024.5 }, { reasoningEffort: "extreme" }]) {
        assert.equal((await call(endpoint, "POST", patch)).status, 400);
      }
    }
    const failed = await call("/api/config/llm/test", "POST", { protocol: "anthropic", model: "reject-me" });
    assert.equal(failed.status, 200);
    assert.equal(failed.body.ok, false);
    assert.ok(!JSON.stringify(failed.body).includes(key));
    assert.equal((await call("/api/config/llm")).body.protocol, "openai");
    assert.equal((await call("/api/config/llm")).body.model, "town-test");

    const before = requests.length;
    world.schedule({ at: world.time, type: "wakeup", bot: state.bot.id, recovery: true });
    await world.step();
    assert.equal(requests.length, before + 2, "只回文本时补问一次");
    assertProviderRequest(requests.at(-1)!, "openai");
    assert.match(JSON.stringify(requests.at(-1)!.body.tools), /"name":"look"/);
    assert.equal(requests.at(-1)!.body.max_output_tokens, 8195);
    const updated = await call("/api/config/llm", "POST", { mode: "fake", persist: false });
    assert.equal(updated.body.mode, "fake");
    assert.equal(state.live, false);
    assert.equal(state.world, world);
    assert.ok(JSON.stringify((await call("/api/config/llm")).body).includes("apiKeyMasked"));
    assert.ok(!JSON.stringify((await call("/api/config/llm")).body).includes(key));
    const after = existsSync(configPath) ? readFileSync(configPath) : null;
    assert.ok(original && after ? original.equals(after) : original === after, "persist:false 未写入 config.json");
  } finally {
    await close(server);
    await close(model);
  }
});
