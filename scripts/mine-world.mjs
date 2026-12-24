import { nativeMine } from "../src/server/native-mine.mjs";
import { GameWorld } from "../src/core/world.ts";
import { makeWorld } from "../src/data/init-world.ts";
import { createShallow, settle } from "../src/core/shallow.ts";
import { catalogItem, itemStack } from "../src/data/items.ts";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
const clients = new Set();
const w = new GameWorld(
  makeWorld({
    botPersona: {
      name: "小深",
      traits: [],
      likes: [],
      dislikes: [],
      background: "",
      speechStyle: "",
    },
  }),
  {
    agent: async () => ({ nextWakeIn: 100 }),
    openMineSession(id) {
      if (id === "late")
        return {
          close() {},
          ask() {
            return new Promise(() => {});
          },
        };
      const ag = id === "bot_1",
        kind = ag ? "agy" : "codex";
      const client = nativeMine(
        kind,
        kind + ".exe",
        ag ? "gemini-4-hydrogen-low" : "gpt-6-luna",
      );
      clients.add(client);
      return {
        close: client.close,
        async ask(view, signal) {
          const goal =
            ag && view.健康 === 40
              ? "先喝鲜蔬蛋花汤，选 eat:egg_drop_soup"
              : "直接选择 exit 返程";
          const reply = await client.ask({ ...view, 目标: goal }, signal);
          console.log(kind, reply.choice);
          return reply;
        },
      };
    },
  },
);
const z = (w.townLife.shallow = createShallow(17, 1, 3));
const b = w.bots.get("bot_1");
w.queue = [];
for (const id of [b.id, "two", "late"]) {
  const x = id === b.id ? b : { ...structuredClone(b), id, name: id };
  x.hp = 40;
  w.bots.set(id, x);
  settle(z, x, { choice: "enter", cycle: 1, revision: 0 }, w.time);
  w.schedule({ at: w.time, type: "wakeup", bot: id });
}
b.bag.push(itemStack(catalogItem("egg_drop_soup"), 1));
try {
  for (let n = 0; n < 40 && Object.values(z.miners).some((p) => p.at); n++) {
    const until = Date.now() + 30000;
    while (
      Date.now() < until &&
      Object.entries(z.miners).some(
        ([id, m]) => id !== "late" && m.request && !m.request.reply,
      )
    )
      await delay(100);
    await w.step();
  }
  assert.equal(b.hp, 62);
  assert.equal(w.bots.get("two").hp, 40);
  assert.ok(Object.values(z.miners).every((p) => !p.at));
  console.log("PASS", clients.size);
} finally {
  for (const c of clients) c.close();
}
