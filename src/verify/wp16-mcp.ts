import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { sandbox } from "./valley-sandbox.ts";
import { createTown } from "../core/new-town.ts";
import { GameWorld } from "../core/world.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { buildLiveContext } from "../agent/context.ts";

test("随身便笺按居民隔离，保留、截断、清空与读档", async () => {
  const town = createTown({ driverMode:"fake", residents:[{name:"小深"}, {name:"小克"}] });
  if (!town.ok) throw Error(town.error);
  let update: { pocketNote?:string } = { pocketNote:"留条鱼给小克" };
  const agent = async () => ({ nextWakeIn:5, ...update });
  const world = new GameWorld(town.world, { agent });
  const id = "bot_1";
  await world.thinkFor(id);
  update = {};
  await world.thinkFor(id);
  const saved = JSON.parse(JSON.stringify(serializeWorld(world)));
  assert.doesNotMatch(buildLiveContext(world.bots.get("bot_2")!, world), /留条鱼给小克/);
  update = { pocketNote:"鱼".repeat(151) };
  await world.thinkFor(id);
  assert.equal(world.bots.get(id)?.pocketNote, "鱼".repeat(150));
  update = { pocketNote:"" };
  await world.thinkFor(id);
  assert.equal(world.bots.get(id)?.pocketNote, undefined);
  const restored = new GameWorld(deserializeWorld(saved), { agent });
  assert.match(buildLiveContext(restored.bots.get(id)!, restored), /留条鱼给小克/);
});

test("handover waits for a live internal turn and cancels unstarted commands", async () => {
  const town = createTown({ driverMode: "fake", residents: [{ name: "小深" }] });
  if (!town.ok) throw Error(town.error);
  const gate = Promise.withResolvers<void>();
  const world = new GameWorld(town.world, { agent: async () => {
    await gate.promise;
    return { nextWakeIn: 10 };
  } });
  const id = "bot_1", connection = Symbol();
  const pending = world.thinkFor(id);
  assert.equal(world.claimResident(id, connection), undefined);
  gate.resolve();
  await pending;
  const lease = world.claimResident(id, connection)!;
  assert.ok(lease);
  assert.ok(world.queueResidentTurn(id, lease, () => assert.fail("released command")));
  assert.ok(world.releaseResident(id, lease));
  assert.ok(world.claimResident(id, Symbol()));
  await world.thinkFor(id);
});

test("lease renewal, expiry, waiting and timeline isolation", async t => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const town = createTown({ driverMode: "fake", residents: [{ name: "小深" }] });
  if (!town.ok) throw Error(town.error);
  let calls = 0;
  const agent = async () => { calls++; return { nextWakeIn: 10 }; };
  const world = new GameWorld(town.world, { agent });
  const id = "bot_1", connection = Symbol();
  const lease = world.claimResident(id, connection)!;
  assert.ok(lease);
  now += 80_000;
  assert.equal(world.claimResident(id, connection), lease);
  now += 20_000;
  assert.equal(world.claimResident(id, Symbol()), undefined);
  const stale = () => assert.fail("stale turn");
  assert.ok(world.queueResidentTurn(id, lease, stale));
  assert.equal(world.queueResidentTurn(id, lease, stale), false);
  world.deliverUserMessage(id, { text: "早上好" });
  assert.equal(world.startBackgroundChat(id), false);
  assert.equal(await world.chatFor(id), false);
  now += 91_000;
  await world.thinkFor(id);
  assert.equal(calls, 1);
  const fresh = world.claimResident(id, connection)!;
  assert.notEqual(fresh, lease);
  assert.equal(world.releaseResident(id, lease), false);
  world.bots.get(id)!.waitForAssistant = true;
  const saved = JSON.parse(JSON.stringify(serializeWorld(world)));
  world.retireControls();
  assert.equal(world.claimResident(id, connection), undefined);
  const restored = new GameWorld(deserializeWorld(saved), { agent });
  assert.equal(restored.queueResidentTurn(id, fresh, stale), false);
  await restored.thinkFor(id);
  assert.equal(calls, 1);
  assert.ok(restored.claimResident(id, Symbol()));
});

const client = () => new Client({ name: "offline-player", version: "1" });
async function read(c: Client) {
  const result = await c.callTool({ name: "valley_observe" });
  assert.ok(!result.isError);
  return JSON.parse((result.content as {text:string}[])[0]!.text);
}
const water = (c: Client, ticket: string) => c.callTool({ name: "valley_water", arguments: { ticket } });

test("stdio: discover, observe, water, reject replay", async t => {
  const c = client();
  t.after(() => c.close());
  await c.connect(new StdioClientTransport({ command: process.execPath, args: ["src/verify/valley-sandbox.ts"] }));
  assert.deepEqual((await c.listTools()).tools.map(tool => tool.name).sort(), ["valley_observe", "valley_water"]);
  const before = await read(c);
  const result = await water(c, before.ticket);
  assert.ok(!result.isError, JSON.stringify(result.content));
  const after = await read(c);
  console.log(before.energy, after.energy, before.minute, after.minute, after.watered);
  assert.equal(after.watered, before.watered + 1);
  assert.ok(after.energy < before.energy);
  assert.ok(after.minute > before.minute);
  assert.equal((await water(c, before.ticket)).isError, true);
  assert.deepEqual(await read(c), after);
});

test("exclusive control, disconnect, reconnect, restore", async t => {
  const host = sandbox();
  async function join() {
    const [local, remote] = InMemoryTransport.createLinkedPair();
    const c = client();
    t.after(() => c.close());
    await host.connect().connect(remote);
    await c.connect(local);
    return c;
  }
  const a = await join(), b = await join();
  const first = await read(a);
  assert.equal((await b.callTool({ name: "valley_observe" })).isError, true);
  assert.equal((await water(b, first.ticket)).isError, true);
  assert.ok(!(await water(a, first.ticket)).isError);
  assert.ok(host.peerTurns() > 0);
  const last = await read(a);
  await a.close();
  const resumed = await read(b);
  assert.notEqual(resumed.ticket, last.ticket);
  assert.deepEqual(resumed, { ...last, ticket: resumed.ticket });
  assert.equal((await water(b, last.ticket)).isError, true);
  host.rewind();
  const restored = await read(b);
  assert.equal(restored.energy, first.energy);
  assert.equal(restored.watered, first.watered);
  assert.equal((await water(b, resumed.ticket)).isError, true);
  assert.deepEqual(host.observe(), restored);
});
test("外部居民提交计划后，下一轮才重新开放委派", async () => {
  const town = createTown({ driverMode:"fake", residents:[{ name:"小深" }] });
  if (!town.ok) throw Error(town.error);
  const world = new GameWorld(town.world, { agent:async () => assert.fail("unexpected internal agent") });
  const id = "bot_1";
  world.setAssistantWaiting(id, true);
  await world.thinkFor(id);
  assert.ok(world.takeAssistantWake(id));
  const lease = world.claimResident(id, Symbol())!;
  assert.ok(world.queueResidentTurn(id, lease, () => ({ nextWakeIn:10, pocketNote:"下午去看海" })));
  await world.thinkFor(id);
  world.releaseResident(id, lease);
  assert.equal(world.takeAssistantWake(id), false);
  const due = world.bots.get(id)!.nextWakeAt;
  for (let i = 0; i < 100 && world.bots.get(id)!.nextWakeAt === due; i++) await world.step();
  assert.equal(world.time, due);
  assert.equal(world.bots.get(id)?.pocketNote, "下午去看海");
  assert.ok(world.takeAssistantWake(id));
  assert.equal(world.takeAssistantWake(id), false);
});
