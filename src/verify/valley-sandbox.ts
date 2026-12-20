import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createTown } from "../core/new-town.ts";
import { GameWorld } from "../core/world.ts";
import { executeTool } from "../agent/tools.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";

// The host owns the world. Each transport only gets a temporary seat.
export function sandbox() {
  const town = createTown({ initialFields: "planted", driverMode: "fake",
    residents: [{ name: "小深" }, { name: "小青" }] });
  if (!town.ok) throw Error(town.error);
  town.world.weather.type = "sunny";
  const start = JSON.stringify(serializeWorld(town.world));
  let ticket = randomUUID();
  let running = false;
  let finishAt = Infinity;
  let peerTurns = 0;
  function load() {
    return new GameWorld(deserializeWorld(JSON.parse(start)), {
      lookaheadMinutes: 0,
      agent: async (bot) => {
        if (bot.id !== "bot_1") peerTurns++;
        else throw Error("内置模型抢占外部居民");
        return { nextWakeIn: 30 };
      },
    });
  }
  let world = load();
  function observe() {
    const bot = world.bots.get("bot_1")!;
    return { name: bot.name, ticket, minute: world.time, energy: bot.energy,
      watered: world.farm.plots.filter(p => p.wateredToday).length };
  }
  function connect() {
    const id = Symbol();
    let lease: symbol | undefined;
    const server = new McpServer({ name: "valley-offline", version: "0.1.0" });
    const reply = (value: unknown, isError = false) => ({
      content: [{ type: "text" as const, text: JSON.stringify(value) }], isError,
    });
    server.server.onclose = () => {
      if (lease && world.releaseResident("bot_1", lease)) ticket = randomUUID();
    };
    server.registerTool("valley_observe", { description: "查看小深的体力、浇水进度和本次行动票据。" }, () => {
      if (running) return reply("居民忙碌中", true);
      const next = world.claimResident("bot_1", id);
      if (!next) return reply("居民忙碌中", true);
      if (lease !== next) ticket = randomUUID();
      lease = next;
      return reply(observe());
    });
    server.registerTool("valley_water", { description: "用本次票据给一块田浇水。",
      inputSchema: z.strictObject({ ticket: z.string() }) }, async input => {
      if (!lease || input.ticket !== ticket || running) return reply("请重新观察", true);
      if (!world.queueResidentTurn("bot_1", lease, (bot, plan) => {
        const result = executeTool({ bot, world, plan }, "water",
          { area: world.farm.plots[0]!.area, count: 1 });
        if (!result.ok) throw Error(JSON.stringify(result));
        finishAt = plan.cursor;
        return { nextWakeIn: 30 };
      })) return reply("请重新观察", true);
      running = true;
      ticket = randomUUID();
      finishAt = Infinity;
      const before = observe();
      try {
        for (let i = 0; i < 300 && world.time < before.minute + 120; i++) {
          await world.step();
          if (world.time >= finishAt && observe().watered > before.watered &&
            !world.queue.some(e => e.type === "action_done" && e.bot === "bot_1" && e.at <= finishAt)) {
            return reply(observe());
          }
        }
        return reply("未完成浇水，请重新观察", true);
      } finally {
        running = false;
      }
    });
    return server;
  }
  return { connect, observe, peerTurns: () => peerTurns, rewind() {
    if (running) throw Error("行动尚未结束");
    world.retireControls();
    world = load();
    ticket = randomUUID();
    peerTurns = 0;
  } };
}

if (import.meta.main) {
  await sandbox().connect().connect(new StdioServerTransport());
}
