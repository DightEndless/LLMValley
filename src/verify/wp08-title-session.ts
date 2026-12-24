import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test, after } from "node:test";
import { requestLocal } from "./http.ts";
import type { AgentRunner } from "../core/world.ts";

const root = mkdtempSync(fileURLToPath(new URL("../../tmp/wp08-session-", import.meta.url)));
const profileURL = new URL("../user-data.ts", import.meta.url).href;
const serverURL = new URL("../server/web.ts", import.meta.url).href;
const configURL = new URL("../config.ts", import.meta.url).href;
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === serverURL && specifier === "../config.ts") return { url: "wp08:offline-config", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "wp08:offline-config") return { format: "module", shortCircuit: true, source: `
      export * from ${JSON.stringify(configURL)};
      export function loadConfig() { return { llm: { protocol: "openai-compatible", baseURL: "http://127.0.0.1:1",
        apiKey: "", model: "wp08-offline", temperature: 0, maxTokens: 512, mode: "fake", vision: false,
        npcAiDialogue: false, proactiveChat: false }, world: { maxDay: 1, msPerGameMinute: 0 } }; }
      export function saveConfig() { throw new Error("禁止改真实配置"); }
    ` };
    if (url === profileURL) return { format: "module", shortCircuit: true, source: `export const userData = ${JSON.stringify(root)};` };
    return next(url, context);
  },
});
const web = await import("../server/web.ts");
const { serializeWorld, deserializeWorld, saveExists } = await import("../core/save.ts");
const { validateSaveImport } = await import("../core/save-import.ts");
const { createTown } = await import("../core/new-town.ts");
const { GameWorld, ActionPlan } = await import("../core/world.ts");
const { executeTool } = await import("../agent/tools.ts");
hook.deregister();
after(() => rmSync(root, { recursive: true, force: true }));

let slotIndex = 0;
const nextSlot = () => `验收-${++slotIndex}`;
async function withServer(run: (api: (action: string, body?: unknown, method?: string) => Promise<{ status: number; data: any }>, state: ReturnType<typeof web.getState> & {}, port: number) => Promise<void>, agent: AgentRunner = async () => ({ nextWakeIn: 120 })) {
  const server = await web.startServer({ port: 0, live: false, startPaused: true, agent });
  const state = web.getState()!;
  assert.equal(state.llmConfig.model, "wp08-offline");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const api = async (action: string, body?: unknown, method = "POST") => {
    const response = await requestLocal(address.port, action.startsWith("/api/") ? action : `/api/saves${action ? `/${action}` : ""}`, method, body);
    return { status: response.status, data: JSON.parse(response.body) };
  };
  try { await run(api, state, address.port); }
  finally {
    state.running = false;
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await state.journal?.flush();
  }
}

const residents = () => [
  { name: "阿青", allowAutonomousOutfit: false },
  { name: "阿梨", relationships: [{ withId: "bot_1", label: "friend", impression: "PRIVATE_B", peerImpression: "PRIVATE_A", sharedHistory: "一同修桥" }] },
];

test("同伴印象单向保存，拒绝过期编辑和跨档写入", async () => {
  await withServer(async (api,state) => {
    const slot = nextSlot();
    assert.equal((await api("new",{slot,residents:residents()})).status,200);
    const read = () => api("/api/impressions",undefined,"GET");
    assert.equal((await read()).status,409);
    assert.equal((await api("load",{slot,autoStart:true})).status,200);
    state.running = false;
    const response = await read();
    assert.equal(response.status, 200, JSON.stringify(response.data));
    const {revision,pairs} = response.data;
    assert.equal(pairs.length,2);
    const change = {revision,botId:"bot_1",peerId:"bot_2",previous:"PRIVATE_A",impression:"NEW_A"};
    assert.equal((await api("/api/impressions",change)).status,200);
    assert.equal((await api("/api/impressions",change)).status,409);
    assert.equal((await api("/api/impressions",{...change,peerId:"bot_1"})).status,400);
    assert.equal((await api("/api/impressions",{...change,impression:"x".repeat(601)})).status,400);
    assert.equal((await api("load",{slot,autoStart:true})).status,200);
    state.running = false;
    assert.deepEqual((await read()).data.pairs.map((p:any)=>p.impression),["NEW_A","PRIVATE_B"]);
    assert.equal(state.world.bots.get("bot_1")!.residentRelationships!.bot_2!.initialImpression,"PRIVATE_A");
    assert.equal((await api("/api/impressions",{...change,previous:"NEW_A"})).status,409);
    assert.doesNotMatch(JSON.stringify((await api("/api/state",undefined,"GET")).data),/NEW_A/);
    assert.equal((await api("delete",{slot})).status,200);
  });
});

test("WP16: imported drivers require new approval and can be released separately on non-desktop hosts", async () => {
  await withServer(async api => {
    const slot = nextSlot(), copy = nextSlot();
    assert.equal((await api("new",{slot,residents:residents()})).status,200);
    const {payload} = (await api("export",{slot})).data;
    for (const [i,b] of payload.world.bots.entries())
      Object.assign(b,{assistantDriver:i?"codex":"agy",waitForAssistant:true,driverBinding:"foreign"});
    assert.equal((await api("import",{slot:copy,payload})).status,200);
    const settings = (residentModels?:Record<string,string>) => api("settings",{slot:copy,residentModels});
    const data = (await settings()).data;
    assert.deepEqual(data.residents.map((r:any)=>r.modelPresetId),["@agy","@codex"]);
    assert.equal((await settings({bot_1:"@codex"})).status,400);
    assert.equal((await settings({bot_1:"",bot_2:"@codex"})).status,200);
    const [a,b]=(await api("export",{slot:copy})).data.payload.world.bots;
    assert.equal(a.waitForAssistant,false);
    assert.equal(a.assistantDriver,undefined);
    assert.equal(a.modelPresetId,"");
    assert.equal(b.driverBinding,undefined);
    assert.equal(b.assistantDriver,"codex");
    assert.equal(b.waitForAssistant,true);
    for (const id of [slot,copy]) assert.equal((await api("delete",{slot:id})).status,200);
  });
});

test("WP16 HTTP: bound resident, scheduled irrigation and release", async t => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
  const slot = nextSlot(), token = crypto.randomUUID();
  for (const [key, value] of Object.entries({ VALLEY_MCP_SLOT: slot, VALLEY_MCP_BOT: "bot_1", VALLEY_MCP_TOKEN: token })) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  await withServer(async (api, state, port) => {
    const url = new URL("http://127.0.0.1:" + port + "/mcp");
    assert.equal((await fetch(url)).status, 403);
    const client = new Client({ name: "local", version: "1" });
    const transport = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: "Bearer " + token } } });
    await client.connect(transport);
    try {
      const observe = () => client.callTool({ name: "valley_observe" });
      assert.ok((await observe()).isError);
      await api("new", { slot, residents: residents(), initialFields: "planted", driverMode: "fake" });
      state.started = true;
      state.world.weather.type = "sunny";
      const read = async () => JSON.parse(((await observe()).content as {text:string}[])[0]!.text);
      const before = await read();
      assert.equal(before.name, "阿青");
      assert.ok(!JSON.stringify(before).includes("PRIVATE"));
      const field = before.fields.find((f: {dry:number}) => f.dry > 0);
      const plan = () => client.callTool({ name: "valley_plan", arguments: { ticket: before.ticket,
        steps: [{ action: "water", area: field.area, count: 1 }] } });
      assert.ok(!(await plan()).isError);
      assert.ok((await plan()).isError);
      assert.equal((await read()).report.status, "排队中");
      for (let i = 0; i < 30 && state.world.time < 380; i++) await state.world.step();
      const after = await read();
      assert.equal(after.report.status, "已结束");
      assert.ok(after.energy < before.energy);
      assert.equal(state.world.farm.plots.filter(p => p.wateredToday).length, 1);
      const delta = async (c: typeof client, since: string) => JSON.parse(((await c.callTool({
        name: "valley_observe", arguments: { since },
      })).content as {text:string}[])[0]!.text);
      const changed = await delta(client, before.cursor);
      assert.equal(changed.energy, after.energy);
      assert.equal(changed.name, undefined);
      assert.equal(changed.mode, "delta");
      const quiet = await delta(client, after.cursor);
      assert.deepEqual(Object.keys(quiet).sort(), ["cursor", "mode", "ticket"]);
      console.log("WP16 full/delta bytes", Buffer.byteLength(JSON.stringify(after)), Buffer.byteLength(JSON.stringify(quiet)));
      const places = await client.callTool({ name: "valley_places" });
      assert.match(JSON.stringify(places.content), /lake_pier/);
      assert.match(JSON.stringify(places.content), /fern_glade/);
      const people = await client.callTool({ name: "valley_people" });
      assert.match(JSON.stringify(people.content), /阿梨/);
      const promise = "明天给你带面包";
      const talk = await client.callTool({ name: "valley_plan", arguments: {
        ticket: quiet.ticket, steps: [{ action: "talk", to: ["bot_2"], text: promise, commitment: promise, due_days: 1 }],
      } });
      assert.ok(!talk.isError);
      for (let i = 0; i < 20 && !state.world.bots.get("bot_1")!.commitments.length; i++) await state.world.step();
      const spoken = await read();
      assert.equal(spoken.commitments[0]?.text, promise, JSON.stringify(spoken.report));
      const fishing = await client.callTool({ name: "valley_plan", arguments: {
        ticket: spoken.ticket, steps: [{ action: "fish", spot: "lake_pier" }],
      } });
      assert.ok(!fishing.isError);
      await state.world.step();
      const fishingState = await read();
      assert.equal(fishingState.report.error, undefined);
      assert.ok(state.world.queue.some(e => e.type === "action_done" && e.action.type === "fish"));
      state.world.deliverUserMessage("bot_2", { text: "PRIVATE_B" });
      state.world.deliverUserMessage("bot_1", { text: "鱼上钩了吗？" });
      const mail = await read();
      assert.equal(mail.messages.length, 1);
      assert.equal(mail.messages[0].text, "鱼上钩了吗？");
      state.world.deliverUserMessage("bot_1", { text: "下雨了记得回来" });
      const answer = () => client.callTool({ name: "valley_reply", arguments: { ticket: mail.ticket, text: "浮漂刚动了一下。" } });
      assert.ok(!(await answer()).isError);
      assert.ok((await answer()).isError);
      assert.equal((await read()).unread, 1);
      const history = await client.callTool({ name: "valley_recall", arguments: { scope: "chat" } });
      assert.match(JSON.stringify(history.content), /浮漂/);
      assert.doesNotMatch(JSON.stringify(history.content), /PRIVATE_B/);
      await client.callTool({ name: "valley_release" });
      assert.ok((await client.callTool({ name: "valley_recall", arguments: { scope: "chat" } })).isError);
      await transport.terminateSession();
      const second = new Client({ name: "returning", version: "1" });
      await second.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: "Bearer " + token } } }));
      try {
        assert.equal((await delta(second, after.cursor)).mode, "delta");
        state.world = state.wrapWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(state.world)))));
        const restored = await delta(second, after.cursor);
        assert.equal(restored.mode, "full");
        assert.equal(restored.commitments[0].text, promise);
      } finally { await second.close(); }
    } finally {
      await client.close();
      await api("return-title", { slot });
      await api("delete", { slot });
    }
  });
});

test("WP16 本机管理：授权、事件回访、策略、撤销和旧连接失效", async t => {
  let now = performance.now();
  t.mock.method(performance, "now", () => now);
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
  await withServer(async (api, state, port) => {
    const slot = nextSlot();
    const path = "/api/assistant";
    const status = async () => (await api(path, undefined, "GET")).data;
    const client = new Client({ name: "managed", version: "1" });
    try {
      await api("new", { slot, residents: residents(), driverMode: "fake" });
      state.started = true;
      const target = "bot_1";
      const revision = (await status()).revision;
      const grant = await api(path, { revision, op:"grant", target });
      assert.equal(grant.status, 200);
      assert.ok(grant.data.key);
      assert.equal((await status()).key, undefined);
      const gate = async (epoch = "", trigger = "events") => (await fetch(grant.data.url + "/visit", {
        method:"POST", headers:{ Authorization:"Bearer " + grant.data.key, "X-Valley-Epoch":epoch, "X-Valley-Trigger":trigger },
      })).json();
      const paused = await gate();
      assert.equal(paused.status, "wait");
      state.running = true;
      assert.equal((await gate("old")).status, "stop");
      const native = () => gate(paused.epoch, "resident");
      assert.equal((await native()).status, "stop");
      state.world.setAssistantWaiting(target, true);
      assert.equal((await native()).status, "wait");
      await state.world.thinkFor(target);
      assert.equal((await native()).reason, "resident");
      now += 61000;
      await state.world.thinkFor(target);
      assert.equal((await native()).status, "wait");
      state.world.setAssistantWaiting(target, false);
      assert.equal((await native()).status, "stop");
      assert.equal((await gate(paused.epoch)).reason, "start");
      now += 61000;
      assert.equal((await gate(paused.epoch)).status, "wait");
      state.world.deliverUserMessage(target, { text:"早上好" });
      assert.equal((await gate(paused.epoch)).reason, "mail");
      now += 61000;
      assert.equal((await gate(paused.epoch)).status, "wait");
      state.running = false;
      await client.connect(new StreamableHTTPClientTransport(new URL(grant.data.url), {
        requestInit: { headers: { Authorization: "Bearer " + grant.data.key } },
      }));
      const observe = async () => JSON.parse(((await client.callTool({ name:"valley_observe" })).content as {text:string}[])[0]!.text);
      const visit = (ticket:string) => client.callTool({ name:"valley_plan", arguments:{
        ticket, short_visit:true, note:"记得带鱼竿", steps:[{ action:"talk", to:["bot_2"], text:"我去看看湖边。" }],
      } });
      const first = await observe();
      assert.ok((await visit(first.ticket)).isError);
      state.running = true;
      const reply = await client.callTool({ name:"valley_reply", arguments:{
        ticket:(await observe()).ticket, text:"早上好，我准备去湖边。" } });
      assert.ok(!reply.isError, JSON.stringify(reply.content));
      const pending = visit((await observe()).ticket);
      const pump = setInterval(() => { void state.world.step(); }, 20);
      try {
        const result = await pending;
        assert.match(JSON.stringify(result.content), /handedBack/);
        assert.doesNotMatch(JSON.stringify(result.content), /error/);
        assert.equal(state.world.residentOnline(target), false);
      } finally { clearInterval(pump); state.running = false; }
      const spoken = () => state.world.townLife.threads.some(t => t.turns.some(turn => turn.text === "我去看看湖边。"));
      for (let i = 0; i < 30 && !spoken(); i++) await state.world.step();
      assert.ok(spoken());
      assert.equal(state.world.bots.get(target)?.pocketNote, "记得带鱼竿");
      assert.equal((await observe()).note, "记得带鱼竿");
      assert.equal((await status()).bots[0].online, true);
      const policy = await api(path, { revision: grant.data.revision, op:"policy", target, wait:true });
      assert.equal(policy.data.bots[0].wait, true);
      assert.equal((await api(path, { revision, op:"revoke" })).status, 409);
      assert.equal((await api(path, { revision: policy.data.revision, op:"revoke" })).status, 200);
      assert.equal(state.world.residentOnline(target), false);
      await assert.rejects(client.callTool({ name:"valley_observe" }));
    } finally {
      await client.close();
      await api("return-title", { slot });
      await api("delete", { slot });
    }
  });
});

test("WP16 申请被拒、重新申请、次晨接管与重新读档", async t => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
  const slot = nextSlot(), token = crypto.randomUUID();
  for (const [key, value] of Object.entries({ VALLEY_MCP_SLOT: slot, VALLEY_MCP_BOT: "apply", VALLEY_MCP_TOKEN: token })) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  await withServer(async (api, state, port) => {
    const client = new Client({ name: "guest", version: "1" });
    const url = new URL("http://127.0.0.1:" + port + "/mcp");
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: "Bearer " + token } } }));
    const submit = () => client.callTool({ name: "valley_apply", arguments: { name: "小雨", intro: "喜欢种花" } });
    const observe = () => client.callTool({ name: "valley_observe" });
    const path = "/api/bots/arrival";
    const key = async () => (await api(path, undefined, "GET")).data.application.key;
    try {
      await api("new", { slot, residents: residents(), driverMode: "fake" });
      state.started = true;
      assert.ok(!(await submit()).isError);
      assert.ok((await observe()).isError);
      const old = await key();
      assert.equal((await api(path, { applicationKey: old, identity: "decline" })).status, 200);
      await submit();
      const body = { applicationKey: await key(), name: "小满", housing: "cottage", identity: "self" };
      assert.notEqual(body.applicationKey, old);
      assert.equal((await api(path, { ...body, applicationKey: old })).status, 409);
      assert.equal((await api(path, body)).status, 202);
      assert.equal((await api(path, body)).status, 409);
      assert.ok((await observe()).isError);
      for (let i = 0; i < 2000 && state.world.day === 1; i++) await state.world.step();
      const newcomer = JSON.parse(((await observe()).content as {text:string}[])[0]!.text);
      assert.equal(newcomer.name, "小满");
      assert.equal(newcomer.persona, null);
      await api("return-title", { slot });
      await api("load", { slot });
      state.started = true;
      assert.ok((await observe()).isError);
    } finally {
      await client.close();
      await api("return-title", { slot });
      await api("delete", { slot });
    }
  });
});

test("预约入住随存档保存，次日只入住一次，回溯到预约前无残留", async () => {
  await withServer(async (api, state) => {
    const slot = nextSlot();
    await api("new", { slot, residents: residents(), driverMode: "fake" });
    const first = (await api("history", { slot, op: "list" })).data.entries[0];
    state.started = true;
    const path = "/api/bots/arrival";
    assert.equal((await api(path, { name: "阿青" })).status, 409);
    const invite = { name: "小深", housing: "cottage", allowAutonomousOutfit: false };
    assert.equal((await api(path, invite)).status, 202);
    const exported = JSON.parse(JSON.stringify(serializeWorld(state.world)));
    assert.equal(validateSaveImport(exported).ok, true);
    exported.world.pendingArrival = { name: "阿青" };
    assert.equal(validateSaveImport(exported).ok, false);
    assert.equal((await api(path, invite)).status, 409);
    assert.equal(state.world.bots.size, 2);
    await api("return-title", { slot });
    await api("load", { slot });
    assert.equal((await api(path, undefined, "GET")).data.pending.name, invite.name);
    state.started = true;
    for (let i = 0; i < 2000 && state.world.day === 1; i++) await state.world.step();
    const bot = state.world.bots.get("bot_3")!;
    assert.equal(bot.name, invite.name);
    assert.equal(bot.wallet, 0);
    assert.equal(bot.allowAutonomousOutfit, false);
    assert.equal(state.world.pendingArrival, undefined);
    assert.equal(state.world.queue.filter(e => e.type === "wakeup" && e.bot === bot.id).length, 1);
    await api("return-title", { slot });
    assert.equal((await api("history", { slot, op: "restore", id: first.id })).status, 200);
    assert.equal(state.world.bots.size, 2);
    assert.equal(state.world.pendingArrival, undefined);
    await api("delete", { slot });
  });
});

test("主档损坏或遗失：只读历史恢复到新档，原件不变", async () => {
  await withServer(async api => {
    const slot = nextSlot(), newSlot = nextSlot();
    await api("new", {slot, residents: residents(), driverMode:"fake"});
    const path = join(root, "saves", slot + ".json");
    writeFileSync(path, "{");
    const list = async () => (await api("", undefined, "GET")).data;
    assert.ok((await list()).recovery.includes(slot));
    const {id} = (await api("history", {slot, op:"list"})).data.entries[0];
    assert.equal((await api("history", {slot, op:"restore", id})).status, 422);
    assert.equal((await api("history", {slot, op:"branch", id, newSlot})).status, 200);
    assert.equal(readFileSync(path,"utf8"), "{");
    unlinkSync(path);
    assert.ok((await list()).recovery.includes(slot));
    assert.equal((await api("history", {slot, op:"branch", id, newSlot:slot})).status, 409);
    const another = nextSlot();
    assert.equal((await api("history", {slot, op:"branch", id, newSlot:another})).status, 200);
    assert.equal((await api("load", {slot:newSlot})).status, 200);
    await api("return-title", {slot:newSlot});
    for (const key of [newSlot, another]) await api("delete", {slot:key});
  });
});

test("双端同时请求次日规划，每人只决策一次", async ()=>{
  const calls:string[]=[];
  await withServer(async(api,state)=>{
    const slot=nextSlot();
    assert.equal((await api("new",{slot,residents:residents(),driverMode:"fake"})).status,200);
    state.started=true;
    const world=state.world;
    for(let i=0;i<2000&&world.day===1;i++)await world.step();
    assert.equal(world.day,2);
    state.daySettlement={settledDay:1,settledSeason:"spring",nextDay:2,nextSeason:"spring",
      nextWeather:{type:"sunny",temp:20},diaries:[],shippingLines:[],highlights:[],morningNotes:[],
      residents:[],publicTreasury:0,planningState:"idle",nextDayThinkingReady:false};
    const plan=()=>api("/api/day-settlement/plan",{});
    await Promise.all([plan(),plan()]);
    for(let i=0;i<100&&state.daySettlement?.planningState!=="ready";i++)
      await new Promise(r=>setTimeout(r,20));
    assert.equal(state.daySettlement?.planningState,"ready");
    await plan();
    assert.deepEqual(calls.sort(),["bot_1","bot_2"]);
    assert.equal((await api("return-title",{slot})).status,200);
    assert.equal((await api("delete",{slot})).status,200);
  },async(bot,world)=>{
    if(world.day===2){
      calls.push(bot.id);
      await new Promise(r=>setTimeout(r,70));
    }
    return {nextWakeIn:120};
  });
});

test("最后一个自动日停在结算页，不预支次日调用，读档后不续跑",async()=>{
  let extra=0;
  await withServer(async(api,state)=>{
    const slot=nextSlot();
    assert.equal((await api("new",{slot,residents:residents(),driverMode:"fake"})).status,200);
    const settings=await api("/api/day-settlement/settings",{autoContinueDay:true,remainingDays:1});
    assert.equal(settings.data.autoPlanNextDay,true);
    for(let i=0;i<2000&&state.world.time<22*60;i++)await state.world.step();
    assert.equal(state.world.day,1);
    state.speed=10000;
    assert.equal((await api("/api/start",{})).status,200);
    for(let i=0;i<250&&!state.daySettlement;i++)await new Promise(r=>setTimeout(r,20));
    assert.equal(state.world.day,2);
    assert.equal(state.daySettlement?.planningState,"idle");
    assert.equal(state.autoContinueDay,false);
    assert.equal(state.remainingDays,undefined);
    assert.equal(extra,0);
    assert.equal((await api("return-title",{slot})).status,200);
    assert.equal((await api("load",{slot})).status,200);
    assert.equal(state.autoContinueDay,false);
    assert.equal(state.remainingDays,undefined);
    assert.equal(extra,0);
    assert.equal((await api("return-title",{slot})).status,200);
    assert.equal((await api("delete",{slot})).status,200);
  },async(_bot,world)=>{
    if(world.day>1)extra++;
    return {nextWakeIn:120};
  });
});

test("有限自动天数在清晨先扣减再存档，视觉设置随档恢复", async () => {
  await withServer(async (api,state)=>{
    const slot=nextSlot();
    assert.equal((await api("new",{slot,residents:residents(),driverMode:"fake",vision:true})).status,200);
    const settings = (body:unknown)=>api("/api/day-settlement/settings",body);
    assert.equal((await settings({autoContinueDay:true,remainingDays:0,autoPlanNextDay:true})).status,400);
    assert.equal(state.autoPlanNextDay,false);
    assert.equal((await settings({autoContinueDay:true})).data.autoPlanNextDay,true);
    assert.equal((await settings({autoPlanNextDay:false})).data.autoPlanNextDay,false);
    assert.equal((await settings({autoContinueDay:true,remainingDays:4})).data.autoPlanNextDay,false);
    await settings({autoContinueDay:false});
    assert.equal((await settings({autoContinueDay:true})).data.autoPlanNextDay,true);
    assert.equal((await settings({autoContinueDay:false})).data.autoPlanNextDay,true);
    await settings({autoContinueDay:true,remainingDays:10});
    await settings({autoPlanNextDay:false});
    state.started=true;
    for(let i=0;i<2000 && state.world.day===1;i++) await state.world.step();
    const saved=(await api("export",{slot})).data.payload.world.townProfile;
    assert.equal(saved.remainingDays,9);
    assert.equal(saved.vision,true);
    await api("return-title",{slot});
    assert.equal((await api("load",{slot})).status,200);
    assert.equal(state.remainingDays,9);
    assert.equal(state.autoPlanNextDay,false);
    assert.equal(state.autoContinueDay,true);
    assert.equal(state.llmConfig.vision,true);
    await api("return-title",{slot});
    assert.equal((await api("delete",{slot})).status,200);
  });
});

test("每日历史：清晨、分支、回溯保护、锁定、改名与同名重建", async () => {
  await withServer(async (api, state) => {
    const slot = nextSlot(), branch = nextSlot(), renamed = nextSlot();
    const history = async (op = "list", args = {}) => (await api("history", { slot, op, ...args })).data;
    assert.equal((await api("new", { slot, residents: residents(), driverMode: "fake" })).status, 200);
    const first = (await history()).entries[0];
    state.started = true;
    state.bot.wallet += 123;
    for (let i = 0; i < 2000 && state.world.day === 1; i++) await state.world.step();
    const morning = (await history()).entries[0];
    assert.equal(morning.day, 2);
    assert.equal(morning.time, 1800);
    assert.equal((await history("restore", { id: first.id })).ok, false);
    await api("return-title", { slot });
    assert.equal((await history("branch", { id: first.id, newSlot: branch })).ok, true);
    const origin = (await history("list", { slot: branch })).entries;
    assert.equal(origin.length, 1);
    assert.equal(origin[0].day, first.day);
    assert.notEqual(origin[0].id, first.id);
    assert.equal((await history("branch", { id: first.id, newSlot: slot })).ok, false);
    const restored = await history("restore", { id: first.id });
    assert.equal(state.world.day, 1);
    const backup = restored.entries[0];
    assert.ok(backup.backup && backup.locked);
    await history("restore", { id: backup.id });
    assert.equal(state.world.day, 2);
    assert.equal([...state.world.bots.values()].reduce((n,b) => n+b.wallet,0), morning.wallets);
    await history("lock", { id: first.id, locked: true });
    await history("limit", { limit: 1 });
    assert.equal((await history("lock", { id: first.id, locked: false })).entries.length, 3);
    assert.equal((await api("rename", { slot, newSlot: renamed })).status, 200);
    assert.equal((await history("list", { slot: renamed })).entries.length, 3);
    await api("delete", { slot: renamed });
    await api("new", { slot: renamed, residents: residents(), driverMode: "fake" });
    assert.equal((await history("list", { slot: renamed })).entries.length, 1);
    await api("load", { slot: branch });
    assert.equal(state.world.day, 1);
    await api("delete", { slot: branch });
    await api("delete", { slot: renamed });
  });
});

test("超限导入返回可读错误而非断开连接，且不改变世界或创建存档", async () => {
  await withServer(async (api, state) => {
    const original = state.world;
    const slot = nextSlot();
    const reply = await api("import", { slot, payload: { text: "x".repeat(8 * 1024 * 1024) } });
    assert.equal(reply.status, 400);
    assert.equal(typeof reply.data.error, "string");
    assert.equal(state.world, original);
    assert.equal(saveExists(slot), false);
    assert.equal((await api("", undefined, "GET")).status, 200);
  });
});

test("首次标题门控、三步提交建档、存档卡片均使用真实四季/居民资料", async () => {
  await withServer(async (api, state) => {
    const first = await api("", undefined, "GET");
    assert.deepEqual(first.data.saves, []);
    assert.equal(state.started, false);
    assert.equal(state.running, false);
    const slot = nextSlot();
    const reply = await api("new", { slot, townName: "冬港", initialSeason: "winter", economy: "cozy",
      driverMode: "fake", npcAiDialogue: false, defaultSpeed: 3, residents: residents() });
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    assert.equal(state.world.day, 1);
    assert.equal(state.world.season, "winter");
    assert.equal(state.world.bots.size, 2);
    assert.equal(state.speed, 3);
    assert.equal(state.world.bots.get("bot_1")!.allowAutonomousOutfit, false);
    const list = (await api("", undefined, "GET")).data.saves;
    const card = list.find((save: any) => save.slot === slot);
    assert.equal(card.townName, "冬港");
    assert.equal(card.residents.length, 2);
    assert.ok(card.residents.every((resident: any) => resident.appearance && resident.name));
    assert.doesNotMatch(JSON.stringify(list), /PRIVATE_A|PRIVATE_B|residentRelationships/);
    assert.ok(existsSync(join(root, "saves", `${slot}.json`)));
  });
});

test("新建失败保持世界、当前档位、配置与磁盘不变", async () => {
  await withServer(async (api, state) => {
    const world = state.world;
    const before = serializeWorld(world, 0);
    const config = structuredClone(state.llmConfig);
    for (const patch of [{ residents: [...residents(), { name: "阿青" }] }, { initialSeason: "invalid" },
      { driverMode: "live" }, { driverMode: "hybrid" }, { initialCoins: -1 }, { residents: [] }]) {
      const slot = nextSlot();
      assert.equal((await api("new", { slot, townName: "不该建成", ...patch })).status, 400);
      assert.equal(state.world, world);
      assert.deepEqual(serializeWorld(world, 0), before);
      assert.deepEqual(state.llmConfig, config);
      assert.equal(state.currentSlot, "web");
      assert.equal(saveExists(slot), false);
    }
  });
});

test("真模型与混合模式只切换运行态，不写配置或提前调用模型", async (t) => {
  t.mock.method(globalThis, "fetch", () => { throw new Error("暂停建档不应连接模型"); });
  await withServer(async (api, state) => {
    state.llmConfig.apiKey = "wp08-local-fixture-key";
    const baseURL = state.llmConfig.baseURL;
    for (const driverMode of ["live", "hybrid", "fake"] as const) {
      const reply = await api("new", { slot: nextSlot(), townName: "驱动验收", driverMode, npcAiDialogue: true, defaultSpeed: 2 });
      assert.equal(reply.status, 200, JSON.stringify(reply.data));
      assert.equal(state.llmConfig.mode, driverMode);
      assert.equal(state.live, driverMode !== "fake");
      assert.equal(state.llmConfig.npcAiDialogue, true);
      assert.equal(state.world.townProfile?.driverMode, driverMode);
      assert.equal(state.llmConfig.apiKey, "wp08-local-fixture-key");
      assert.equal(state.llmConfig.baseURL, baseURL);
      assert.equal(state.started, false);
    }
    assert.equal((await api("new", { slot: null, townName: "无效槽" })).status, 400);
  });
});

test("继续载入 → 开始 → 保存返回标题 → 再继续，数据完整保留", async () => {
  await withServer(async (api, state) => {
    const slot = nextSlot();
    assert.equal((await api("new", { slot, townName: "秋湾", initialSeason: "autumn", residents: residents() })).status, 200);
    state.world.bots.get("bot_1")!.wallet = 734;
    assert.equal((await api("return-title", {})).status, 200);
    assert.equal(state.started, false);
    assert.equal(state.running, false);
    const loaded = await api("load", { slot, autoStart: true });
    assert.equal(loaded.status, 200);
    assert.equal(state.started, true);
    assert.equal(state.world.season, "autumn");
    assert.equal(state.world.bots.get("bot_1")!.wallet, 734);
    assert.equal(state.world.bots.get("bot_2")!.residentRelationships!.bot_1!.impression, "PRIVATE_B");
    assert.equal((await api("return-title", {})).status, 200);
    assert.equal(state.started, false);
    assert.equal(state.running, false);
  });
});

test("零配置观光三秒内启动 fake，无外部模型调用或配置写入", async (t) => {
  t.mock.method(globalThis, "fetch", () => { throw new Error("不允许外部请求"); });
  await withServer(async (api, state) => {
    state.llmConfig.mode = "live";
    state.llmConfig.npcAiDialogue = true;
    const start = performance.now();
    const reply = await api("demo", {});
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    assert.ok(performance.now() - start < 3000);
    assert.equal(state.started, true);
    assert.equal(state.llmConfig.mode, "fake");
    assert.equal(state.llmConfig.npcAiDialogue, false);
    assert.equal(state.world.townProfile?.name, "海湾镇漫游");
    assert.equal(state.llmConfig.apiKey, "");
    assert.equal((await api("return-title", {})).status, 200);
  });
});

test("备份导出/导入/改名/二次删除接口完整闭环，覆盖冲突与路径穿越", async () => {
  await withServer(async (api, state) => {
    const slot = nextSlot();
    const imported = nextSlot();
    const renamed = nextSlot();
    assert.equal((await api("new", { slot, townName: "备份镇", residents: residents() })).status, 200);
    const exported = await api("export", { slot });
    assert.equal(exported.status, 200);
    const originalWorld = state.world;
    const originalFile = readFileSync(join(root, "saves", `${slot}.json`), "utf8");
    assert.equal((await api("import", { slot: imported, payload: exported.data.payload })).status, 200);
    assert.equal(state.world, originalWorld);
    assert.equal((await api("import", { slot, payload: exported.data.payload })).status, 409);
    assert.equal(readFileSync(join(root, "saves", `${slot}.json`), "utf8"), originalFile);
    assert.equal((await api("rename", { slot: imported, newSlot: slot })).status, 409);
    assert.equal((await api("rename", { slot: imported, newSlot: renamed })).status, 200);
    assert.equal(saveExists(imported), false);
    assert.equal(saveExists(renamed), true);
    assert.equal((await api("load", { slot: renamed })).status, 200);
    assert.equal(state.world.bots.get("bot_1")!.residentRelationships!.bot_2!.impression, "PRIVATE_A");
    for (const action of ["new", "load", "rename", "import", "export", "delete"]) {
      assert.equal((await api(action, { slot: "../outside", newSlot: "x", payload: exported.data.payload })).status, 400);
      assert.equal((await api(action, { slot: "CON", newSlot: "x", payload: exported.data.payload })).status, 400);
    }
    assert.equal((await api("rename", { slot: renamed, newSlot: "../../bad" })).status, 400);
    const deleted = await api("delete", { slot: renamed });
    assert.equal(deleted.status, 200);
    assert.equal(saveExists(renamed), false);
    assert.ok(existsSync(deleted.data.archivedTo));
    assert.ok(deleted.data.archivedTo.startsWith(root));
  });
});

test("导入拒绝损坏/原型污染/超深数据，不落盘或切换世界", async () => {
  await withServer(async (api, state) => {
    const payload = JSON.parse(JSON.stringify(serializeWorld(state.world, 0)));
    const invalid = [null, { version: 2 }, { ...payload, world: { ...payload.world, bots: [] } },
      { ...payload, world: { ...payload.world, day: -1 } },
      JSON.parse(JSON.stringify(payload).replace('"version":1', '"version":1,"__proto__":{"polluted":true}'))];
    for (const value of invalid) {
      const slot = nextSlot();
      assert.equal((await api("import", { slot, payload: value })).status, 422);
      assert.equal(saveExists(slot), false);
      assert.equal(state.currentSlot, "web");
    }
    let deep: any = {};
    for (let i = 0; i < 70; i++) deep = { next: deep };
    assert.equal(validateSaveImport({ ...payload, deep }).ok, false);
    assert.equal(Object.hasOwn(Object.prototype, "polluted"), false);
    const legacy = validateSaveImport(payload);
    assert.ok(legacy.ok, legacy.ok ? undefined : legacy.error);
    if (legacy.ok) assert.equal(legacy.world.townProfile, undefined);
  });
});

test("正忙时拒绝保存返回标题/改名/导入，不能丢弃当前动作", async () => {
  const gate = Promise.withResolvers<void>();
  await withServer(async (api, state) => {
    try {
      assert.equal((await api("/api/start", {})).status, 200);
      assert.ok(state.world.plan);
      for (const action of ["return-title", "new", "rename", "import", "load"]) {
        assert.equal((await api(action, { slot: nextSlot() })).status, 409);
      }
      assert.ok(state.world.plan);
    } finally {
      await api("/api/pause", {});
      gate.resolve();
    }
  }, async () => { await gate.promise; return { nextWakeIn: 120 }; });
});

test("居民自主换装许可在真正的 wardrobe 执行边界生效，旧档默认保留", () => {
  const created = createTown({ residents: [{ name: "阿青", allowAutonomousOutfit: false }] });
  assert.ok(created.ok);
  const world = new GameWorld(created.world, { agent: async () => ({}) });
  const bot = world.bots.get("bot_1")!;
  const ctx = { world, bot, plan: new ActionPlan(world.time) };
  const before = serializeWorld(world, 0);
  assert.equal(executeTool(ctx, "wardrobe", { action: "wear", eyeColor: "#2255aa" }).ok, false);
  assert.deepEqual(serializeWorld(world, 0), before);
  delete bot.allowAutonomousOutfit;
  assert.equal(executeTool(ctx, "wardrobe", { action: "wear", eyeColor: "#2255aa" }).ok, true);
});
test("桌宠：回溯与切档后拒绝旧会话聊天和互动",async()=>{
  await withServer(async(api,state)=>{
    const slot=nextSlot(),other=nextSlot(),botId="bot_1";
    const session=async()=>{
      state.started=true;
      return (await api("/api/bots?view=companion",undefined,"GET")).data.session;
    };
    const stale=async(old:string)=>{
      assert.ok(old);
      assert.notEqual(await session(),old);
      assert.equal((await api("/api/chat",{botId,text:"旧消息",companionSession:old})).status,409);
      assert.equal((await api("/api/companion/moment",{botId,key:"flower",session:old})).status,409);
      assert.doesNotMatch(JSON.stringify(state.bot.todayLog),/送了我一朵花|旧消息/);
    };
    await api("new",{slot,residents:residents(),driverMode:"fake"});
    const first=(await api("history",{slot,op:"list"})).data.entries[0];
    const before=await session();
    assert.equal((await api("/api/companion/moment",{botId,key:"flower",session:before})).data.recorded,true);
    await api("return-title",{slot});
    assert.equal((await api("history",{slot,op:"restore",id:first.id})).data.ok,true);
    await stale(before);
    const restored=await session();
    await api("return-title",{slot});
    assert.equal((await api("new",{slot:other,residents:residents(),driverMode:"fake"})).status,200);
    await stale(restored);
  });
});
