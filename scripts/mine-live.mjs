import { nativeMine } from "../src/server/native-mine.mjs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
for (const kind of process.argv.slice(2)) {
  assert(["agy", "codex"].includes(kind));
  const client = nativeMine(
    kind,
    kind + ".exe",
    kind === "agy" ? "gemini-4-hydrogen-low" : "gpt-6-luna",
  );
  const mark = randomUUID().slice(0, 8);
  try {
    for (const [choice, 目标] of [
      ["fork", "记住矿灯编号" + mark],
      ["copper", "去采铜"],
      ["mark", "mark只填首轮矿灯编号"],
    ]) {
      const start = Date.now();
      const r = await client.ask(
        { 目标, choices: [{ id: choice }] },
        AbortSignal.timeout(60000),
      );
      assert.equal(r.choice, choice);
      if (choice === "mark") assert.equal(r.mark, mark);
      console.log(kind, choice, Date.now() - start);
    }
  } catch (e) {
    console.error(kind, e.message);
    process.exitCode = 1;
  } finally {
    client.close();
  }
}
